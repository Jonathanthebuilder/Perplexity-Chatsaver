import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { threadToHtml } from '../src/core/export/html.js';
import { threadToJson, threadsToJson } from '../src/core/export/json.js';
import { threadToMarkdown, threadsToMarkdown } from '../src/core/export/markdown.js';
import { buildCombinedFilename, buildFilename, slugify } from '../src/core/export/filename.js';
import { escapeHtml } from '../src/core/html-escape.js';
import { normalizeThread } from '../src/core/normalize.js';

const fixture = JSON.parse(
  await readFile(new URL('./fixtures/thread-incognito.json', import.meta.url), 'utf8')
);

const thread = normalizeThread(fixture, {
  threadId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  url: 'https://www.perplexity.ai/session/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
});

test('threadToMarkdown includes frontmatter, all turns and sources', () => {
  const markdown = threadToMarkdown(thread);
  assert.match(markdown, /^---/);
  assert.match(markdown, /title: "Mock Incognito Conversation"/);
  assert.match(markdown, /mode: "Incognito"/);
  assert.match(markdown, /## Turn 1/);
  assert.match(markdown, /## Turn 3/);
  assert.match(markdown, /第一轮问题/);
  assert.match(markdown, /Bennett/);
  assert.match(markdown, /### Sources/);
  assert.match(markdown, /acm\.org/);
  assert.ok(!markdown.includes('rawBlocks'));
});

test('threadsToMarkdown combines conversations', () => {
  const markdown = threadsToMarkdown([thread, thread]);
  assert.match(markdown, /Perplexity Memo export/);
  assert.equal((markdown.match(/Mock Incognito Conversation/g) || []).length >= 2, true);
});

test('threadToJson is valid JSON and honors includeRaw', () => {
  const withoutRaw = threadToJson(thread);
  assert.equal(JSON.parse(JSON.stringify(withoutRaw)).turns.length, 3);
  assert.ok(!('rawBlocks' in withoutRaw.turns[0]));

  const withRaw = threadToJson(
    { ...thread, turns: [{ ...thread.turns[0], rawBlocks: [{ test: true }] }] },
    { includeRaw: true }
  );
  assert.deepEqual(withRaw.turns[0].rawBlocks, [{ test: true }]);

  const all = threadsToJson([thread]);
  assert.equal(all.threads.length, 1);
  assert.equal(all.generator, 'Perplexity Memo');
});

test('threadToHtml escapes metadata and query content', () => {
  const dangerous = {
    ...thread,
    title: '<script>alert("title")</script>',
    turns: [
      {
        ...thread.turns[0],
        query: '"><img src=x onerror=alert(1)>',
        answerMarkdown: 'answer with <script>alert(2)</script>'
      }
    ],
    sources: [{ title: 'Bad', url: 'javascript:alert(3)', domain: 'bad' }]
  };

  const html = threadToHtml(dangerous, {
    renderMarkdown: (markdown) => `<p>${escapeHtml(markdown)}</p>`
  });

  assert.ok(html.includes('&lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>alert("title")</script>'));
  assert.ok(html.includes('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('&lt;script&gt;alert(2)&lt;/script&gt;'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.toLowerCase().includes('<script src='));
});

test('filename helpers sanitize titles and dates', () => {
  assert.equal(slugify('Hello, World!'), 'hello-world');
  assert.equal(slugify('中文 标题 / Test'), '中文-标题-test');
  assert.equal(slugify(''), 'conversation');
  assert.equal(slugify('a'.repeat(100)).length, 60);
  assert.equal(buildFilename(thread, 'md'), 'perplexity-memo--mock-incognito-conversation--2026-12-01.md');
  assert.match(buildCombinedFilename('json'), /^perplexity-memo--all--\d{4}-\d{2}-\d{2}\.json$/);
});
