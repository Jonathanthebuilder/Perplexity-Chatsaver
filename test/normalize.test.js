import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { extractAnswer, extractSources, normalizeThread } from '../src/core/normalize.js';

const fixture = JSON.parse(
  await readFile(new URL('./fixtures/thread-incognito.json', import.meta.url), 'utf8')
);
const planOnly = JSON.parse(
  await readFile(new URL('./fixtures/thread-plan-only.json', import.meta.url), 'utf8')
);

test('normalizeThread extracts every turn in order', () => {
  const thread = normalizeThread(fixture, {
    threadId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    url: 'https://www.perplexity.ai/session/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  });

  assert.equal(thread.turns.length, 3);
  assert.equal(thread.title, 'Mock Incognito Conversation');
  assert.equal(thread.isIncognito, true);
  assert.equal(thread.model, 'pplx_pro');
  assert.equal(thread.expiresAt, '2026-12-02T08:30:34.140596');
  assert.deepEqual(
    thread.turns.map((turn) => turn.query),
    [
      '第一轮问题：什么是二分查找？',
      '第二轮问题：写一个 Python 例子',
      '第三轮问题：2025 年图灵奖得主是谁？'
    ]
  );
  assert.equal(thread.turns[0].completeness, 'complete');
  assert.match(thread.turns[0].answerMarkdown, /二分查找/);
  assert.match(thread.turns[1].answerMarkdown, /def binary_search/);
  assert.match(thread.turns[2].answerMarkdown, /Bennett/);
});

test('normalizeThread prefers markdown answers over the plan duplicate', () => {
  const thread = normalizeThread(fixture, { threadId: 'thread-1' });
  assert.equal(
    thread.turns[0].answerMarkdown,
    '二分查找是在有序数组中查找目标值的算法，每次比较后丢弃一半区间，时间复杂度 O(log n)。'
  );
});

test('normalizeThread extracts, filters and deduplicates sources', () => {
  const thread = normalizeThread(fixture, { threadId: 'thread-1' });
  const sources = thread.turns[2].sources;
  assert.equal(sources.length, 2);
  assert.equal(sources[0].title, 'ACM Announces 2025 A.M. Turing Award Recipients');
  assert.equal(sources[0].domain, 'acm');
  assert.equal(sources[1].domain, 'amturing.acm.org');
  assert.ok(!sources.some((source) => source.url.endsWith('.jpg')));
});

test('normalizeThread falls back to plan goals when no answer block exists', () => {
  const thread = normalizeThread(planOnly, { threadId: 'thread-plan' });
  assert.equal(thread.turns.length, 1);
  assert.equal(thread.turns[0].answerMarkdown, 'This answer only exists in the plan block.');
});

test('extractAnswer prefers workflow answer items', () => {
  const blocks = [
    {
      workflow_block: {
        steps: [
          {
            items: [
              { type: 'WORKFLOW_ITEM_TEXT', payload: { text_payload: { variant: 'answer', text: 'workflow answer' } } },
              { type: 'WORKFLOW_ITEM_TEXT', payload: { text_payload: { variant: 'thought', text: 'ignore me' } } }
            ]
          }
        ]
      }
    }
  ];
  assert.equal(extractAnswer(blocks), 'workflow answer');
});

test('extractAnswer joins markdown chunks when answer is empty', () => {
  const blocks = [{ markdown_block: { answer: '', chunks: ['hello ', 'world'] } }];
  assert.equal(extractAnswer(blocks), 'hello world');
});

test('extractSources tolerates malformed results', () => {
  const sources = extractSources([
    { web_result_block: { web_results: [null, { name: 'x', url: '' }, { name: 'ok', url: 'https://example.com/a' }] } }
  ]);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].url, 'https://example.com/a');
  assert.equal(sources[0].domain, 'example.com');
});

test('normalizeThread deduplicates repeated entry ids and fills missing answers', () => {
  const emptyEntry = { ...fixture.entries[0], blocks: [] };
  const thread = normalizeThread(
    { thread_metadata: fixture.thread_metadata, entries: [emptyEntry, fixture.entries[0]] },
    { threadId: 'duplicate' }
  );
  assert.equal(thread.turns.length, 1);
  assert.match(thread.turns[0].answerMarkdown, /二分查找/);
  assert.equal(thread.turns[0].completeness, 'complete');
});

test('normalizeThread handles an empty payload', () => {
  const thread = normalizeThread({}, { threadId: 'empty' });
  assert.equal(thread.turns.length, 0);
  assert.equal(thread.title, 'Untitled conversation');
  assert.equal(thread.isIncognito, false);
});

test('normalizeThread marks plan-only turns as partial plans', () => {
  const thread = normalizeThread(planOnly, { threadId: 'thread-plan' });
  assert.equal(thread.turns[0].completeness, 'partial');
  assert.equal(thread.turns[0].isPlan, true);
  assert.equal(thread.turns[0].planOnly, true);
});

test('normalizeThread keeps known privacy state instead of unknown downgrade', () => {
  const payload = {
    ...fixture,
    privacy_state: 'NORMAL',
    entries: fixture.entries.map((entry) => ({ ...entry, privacy_state: 'UNKNOWN' }))
  };
  // Add one known normal entry to ensure known state wins.
  payload.entries[0] = { ...payload.entries[0], privacy_state: 'NORMAL' };
  const thread = normalizeThread(payload, { threadId: 'thread-privacy' });
  assert.equal(thread.privacyState, 'normal');
});

test('normalizeThread updates a repeated entry id with newer content', () => {
  const emptyEntry = { ...fixture.entries[0], blocks: [] };
  const richer = { ...fixture.entries[0], entry_updated_datetime: '2026-12-01T09:00:00+00:00' };
  const thread = normalizeThread(
    { thread_metadata: fixture.thread_metadata, entries: [emptyEntry, richer] },
    { threadId: 'duplicate-newer' }
  );
  assert.equal(thread.turns.length, 1);
  assert.match(thread.turns[0].answerMarkdown, /二分查找/);
});

test('normalizeThread replaces duplicate entry even when new sources and citations are empty', () => {
  const oldEntry = {
    ...fixture.entries[0],
    uuid: 'same-entry',
    entry_created_datetime: '2026-12-01T08:10:00.000+00:00',
    entry_updated_datetime: '2026-12-01T08:10:05.000+00:00',
    blocks: [
      { intended_usage: 'ask_text', markdown_block: { answer: 'old answer', chunks: ['old answer'] } },
      { intended_usage: 'pro_search_steps', web_result_block: { web_results: [{ name: 'Old source', url: 'https://old.example/source', snippet: 'old' }] } }
    ]
  };
  const newEntry = {
    ...fixture.entries[0],
    uuid: 'same-entry',
    entry_created_datetime: '2026-12-01T08:11:00.000+00:00',
    entry_updated_datetime: '2026-12-01T08:11:05.000+00:00',
    blocks: [
      { intended_usage: 'ask_text', markdown_block: { answer: 'new answer', chunks: ['new answer'] } }
    ]
  };
  const thread = normalizeThread(
    { thread_metadata: fixture.thread_metadata, entries: [oldEntry, newEntry] },
    { threadId: 'duplicate-empty-evidence' }
  );
  assert.equal(thread.turns.length, 1);
  assert.equal(thread.turns[0].answerMarkdown, 'new answer');
  assert.deepEqual(thread.turns[0].sources, []);
  assert.deepEqual(thread.turns[0].citations, []);
});

test('normalizeThread does not carry incoming evidence when retaining an older duplicate answer', () => {
  const oldEntry = {
    ...fixture.entries[0],
    uuid: 'same-entry',
    entry_created_datetime: '2026-12-01T08:12:00.000+00:00',
    entry_updated_datetime: '2026-12-01T08:12:05.000+00:00',
    blocks: [
      { intended_usage: 'ask_text', markdown_block: { answer: 'retained answer', chunks: ['retained answer'] } }
    ]
  };
  const incoming = {
    ...fixture.entries[0],
    uuid: 'same-entry',
    entry_created_datetime: '2026-12-01T08:10:00.000+00:00',
    entry_updated_datetime: '2026-12-01T08:10:05.000+00:00',
    blocks: [
      { intended_usage: 'ask_text', markdown_block: { answer: 'older incoming answer', chunks: ['older incoming answer'] } },
      { intended_usage: 'pro_search_steps', web_result_block: { web_results: [{ name: 'Incoming source', url: 'https://incoming.example/source' }] } }
    ]
  };
  const thread = normalizeThread(
    { thread_metadata: fixture.thread_metadata, entries: [oldEntry, incoming] },
    { threadId: 'duplicate-retained-evidence' }
  );
  assert.equal(thread.turns[0].answerMarkdown, 'retained answer');
  assert.deepEqual(thread.turns[0].sources, []);
});
