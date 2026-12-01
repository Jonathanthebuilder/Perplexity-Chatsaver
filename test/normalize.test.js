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
