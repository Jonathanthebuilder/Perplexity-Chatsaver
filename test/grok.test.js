import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError, classifyApiError } from '../src/core/api.js';
import { validateBackup } from '../src/core/backup.js';
import { threadToHtml } from '../src/core/export/html.js';
import { threadToJson } from '../src/core/export/json.js';
import { threadToMarkdown } from '../src/core/export/markdown.js';
import { escapeHtml } from '../src/core/html-escape.js';
import { mergeThread, threadSignature } from '../src/core/merge.js';
import { parseRoute } from '../src/core/route.js';
import { summarizeThread } from '../src/core/storage.js';
import {
  cleanGrokReply,
  extractGrokThinking,
  fetchGrokThread,
  formatGrokUserMessage,
  normalizeGrokThread,
  resolveActiveBranch
} from '../src/platforms/grok.js';

const UUID = '0b2f7a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b';

function jsonResponse(body, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers[name] || headers[name.toLowerCase()] || null;
      }
    },
    async json() {
      return body;
    }
  };
}

test('parseRoute recognizes grok.com conversation URLs, legacy /chat/, language prefixes, and ?rid=', () => {
  const r1 = parseRoute(`https://grok.com/c/${UUID}`);
  assert.equal(r1.platform, 'grok');
  assert.equal(r1.externalId, UUID);
  assert.equal(r1.threadId, `grok:${UUID}`);
  assert.equal(r1.activeResponseId, null);

  const r2 = parseRoute(`https://grok.com/chat/${UUID}?rid=resp-42`);
  assert.equal(r2.platform, 'grok');
  assert.equal(r2.threadId, `grok:${UUID}`);
  assert.equal(r2.activeResponseId, 'resp-42');

  const r3 = parseRoute(`https://www.grok.com/en-US/c/${UUID}?rid=bad rid!`);
  assert.equal(r3.platform, 'grok');
  assert.equal(r3.threadId, `grok:${UUID}`);
  assert.equal(r3.activeResponseId, null);
});

test('parseRoute ignores non-conversation grok.com paths and invalid UUIDs', () => {
  assert.equal(parseRoute('https://grok.com/').threadId, null);
  assert.equal(parseRoute('https://grok.com/share-links').threadId, null);
  assert.equal(parseRoute('https://grok.com/c/not-a-uuid').threadId, null);
});

test('fetchGrokThread performs 2-step node fetch and 50-item batching', async () => {
  const ids = Array.from({ length: 120 }, (_, i) => `r${i + 1}`);
  const requests = [];

  const fetchImpl = async (url, init = {}) => {
    requests.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (url.includes('/response-node')) {
      return jsonResponse({ responseNodes: ids.map((id) => ({ responseId: id })) });
    }
    if (url.includes('/load-responses')) {
      const batch = JSON.parse(init.body).responseIds;
      return jsonResponse({
        responses: batch.map((id, idx) => ({
          responseId: id,
          sender: idx % 2 === 0 ? 'human' : 'assistant',
          message: `Msg ${id}`
        }))
      });
    }
    return jsonResponse({}, 404);
  };

  const result = await fetchGrokThread(UUID, { fetchImpl });
  assert.equal(requests.length, 4);
  assert.equal(requests[0].method, 'GET');
  assert.match(requests[0].url, /\/rest\/app-chat\/conversations\/.*\/response-node\?includeThreads=true/);
  assert.deepEqual(
    requests.slice(1).map((r) => r.body.responseIds.length),
    [50, 50, 20]
  );
  assert.equal(result.entries.length, 120);
  assert.equal(result.truncated, false);
});

test('fetchGrokThread classifies 401/403/404/429 and returns partial data on mid-pagination failure', async () => {
  await assert.rejects(
    () => fetchGrokThread(UUID, { fetchImpl: async () => jsonResponse({}, 401) }),
    (err) => err instanceof ApiError && classifyApiError(err) === 'auth'
  );

  await assert.rejects(
    () => fetchGrokThread(UUID, { fetchImpl: async () => jsonResponse({}, 404) }),
    (err) => err instanceof ApiError && classifyApiError(err) === 'expired'
  );

  await assert.rejects(
    () =>
      fetchGrokThread(UUID, {
        fetchImpl: async () => jsonResponse({}, 429, { 'Retry-After': '12' })
      }),
    (err) => err instanceof ApiError && classifyApiError(err) === 'rate-limited' && err.retryAfterMs === 12000
  );

  const ids = Array.from({ length: 60 }, (_, i) => `r${i + 1}`);
  let call = 0;
  const partialFetch = async (url, init = {}) => {
    call += 1;
    if (url.includes('/response-node')) {
      return jsonResponse({ responseNodes: ids.map((id) => ({ responseId: id })) });
    }
    if (call === 2) {
      return jsonResponse({
        responses: JSON.parse(init.body).responseIds.map((id) => ({ responseId: id, sender: 'human', message: id }))
      });
    }
    return jsonResponse({}, 429, { 'Retry-After': '5' });
  };

  const partial = await fetchGrokThread(UUID, { fetchImpl: partialFetch });
  assert.equal(partial.truncated, true);
  assert.equal(partial.failed, true);
  assert.equal(partial.status, 429);
  assert.equal(partial.retryAfterMs, 5000);
  assert.equal(partial.entries.length, 50);
});

test('resolveActiveBranch selects newest leaf by default and honors ?rid= branch', () => {
  const responses = [
    { responseId: 'h1', sender: 'human', createTime: '2026-10-01T10:00:00Z', message: 'Q1' },
    { responseId: 'a1-old', sender: 'assistant', parentResponseId: 'h1', createTime: '2026-10-01T10:00:05Z', message: 'Old A1' },
    { responseId: 'a1-new', sender: 'assistant', parentResponseId: 'h1', createTime: '2026-10-01T10:01:00Z', message: 'New A1' },
    { responseId: 'h2', sender: 'human', parentResponseId: 'a1-new', createTime: '2026-10-01T10:02:00Z', message: 'Q2' },
    { responseId: 'a2', sender: 'assistant', parentResponseId: 'h2', createTime: '2026-10-01T10:02:10Z', message: 'A2' }
  ];

  assert.deepEqual(
    resolveActiveBranch(responses, null).map((r) => r.responseId),
    ['h1', 'a1-new', 'h2', 'a2']
  );

  assert.deepEqual(
    resolveActiveBranch(responses, 'a1-old').map((r) => r.responseId),
    ['h1', 'a1-old']
  );
});

test('cleanGrokReply resolves inline citations, strips xai tags, collects search sources and generated images', () => {
  const cleaned = cleanGrokReply({
    message:
      'Grok 4 leads benchmarks <grok:render card_id="c1" type="render_inline_citation">1</grok:render>.' +
      '<xai:tool_usage_card>internal</xai:tool_usage_card>' +
      '<grok:render card_id="c2" type="render_chart">ignored</grok:render>',
    cardAttachmentsJson: [
      JSON.stringify({ id: 'c1', url: 'https://x.ai/blog/grok-4' })
    ],
    webSearchResults: [
      { url: 'https://x.ai/blog/grok-4', title: 'Grok 4 Release', snippet: 'Official blog' },
      { url: 'https://docs.x.ai/overview', title: 'xAI Docs', snippet: 'API overview' }
    ],
    generatedImageUrls: ['users/u1/generated/chart.png']
  });

  assert.equal(
    cleaned.answerMarkdown,
    'Grok 4 leads benchmarks [1](https://x.ai/blog/grok-4).\n\n![Generated image](https://assets.grok.com/users/u1/generated/chart.png)'
  );
  assert.equal(cleaned.sources.length, 2);
  assert.equal(cleaned.sources[0].title, 'Grok 4 Release');
  assert.equal(cleaned.sources[0].domain, 'x.ai');
  assert.equal(cleaned.sources[1].url, 'https://docs.x.ai/overview');
  assert.equal(cleaned.citations.length, 1);
  assert.equal(cleaned.citations[0].index, 1);
});

test('extractGrokThinking prefers thinkingTrace and falls back to non-tool steps', () => {
  assert.equal(
    extractGrokThinking({ thinkingTrace: 'Step 1: analyze <xai:internal>x</xai:internal>.' }),
    'Step 1: analyze .'
  );

  const fromSteps = extractGrokThinking({
    steps: [
      { tags: ['tool_usage_card'], text: 'hidden tool call' },
      { tags: ['reasoning'], text: ['First thought', 'Second thought'] },
      { tags: ['raw_function_result'], text: '{"raw":1}' },
      { text: 'Final reflection' }
    ]
  });
  assert.equal(fromSteps, 'First thought\n\nSecond thought\n\nFinal reflection');
});

test('formatGrokUserMessage formats image and non-image attachments', () => {
  const formatted = formatGrokUserMessage({
    fileAttachmentsMetadata: [
      { fileName: 'spec.pdf', fileMimeType: 'application/pdf', fileUri: 'users/u1/spec.pdf' },
      { fileName: 'diagram.png', fileMimeType: 'image/png', fileUri: 'users/u1/diagram.png' }
    ],
    message: 'Summarize these.'
  });
  assert.match(formatted, /\[Attachment: spec\.pdf\]/);
  assert.match(formatted, /!\[diagram\.png\]\(https:\/\/assets\.grok\.com\/users\/u1\/diagram\.png\)/);
  assert.match(formatted, /Summarize these\./);
});

test('normalizeGrokThread pairs turns, cleans title, handles partial streaming, and exports with thinking blocks', () => {
  const payload = {
    responses: [
      {
        responseId: 'h1',
        sender: 'human',
        createTime: '2026-11-01T08:00:00.000Z',
        message: 'Explain <script>alert(1)</script> quantum'
      },
      {
        responseId: 'a1',
        sender: 'assistant',
        parentResponseId: 'h1',
        createTime: '2026-11-01T08:00:10.000Z',
        model: 'grok-4',
        thinkingTrace: 'Thinking <script>xss</script> trace',
        message: 'Quantum explanation.',
        partial: false
      }
    ]
  };

  const thread = normalizeGrokThread(payload, {
    threadId: `grok:${UUID}`,
    externalId: UUID,
    url: `https://grok.com/c/${UUID}`,
    title: 'Quantum Basics - Grok'
  });

  assert.equal(thread.platform, 'grok');
  assert.equal(thread.id, `grok:${UUID}`);
  assert.equal(thread.title, 'Quantum Basics');
  assert.equal(thread.isIncognito, false);
  assert.equal(thread.privacyState, 'normal');
  assert.equal(thread.turns.length, 1);
  assert.equal(thread.turns[0].completeness, 'complete');
  assert.equal(thread.turns[0].thinkingMarkdown, 'Thinking <script>xss</script> trace');

  const mdWithThinking = threadToMarkdown(thread, { includeThinking: true });
  assert.match(mdWithThinking, /platform: "grok"/);
  assert.match(mdWithThinking, /<details>\n<summary>Thinking<\/summary>/);
  assert.match(mdWithThinking, /Thinking <script>xss<\/script> trace/);

  const mdWithoutThinking = threadToMarkdown(thread, { includeThinking: false });
  assert.ok(!mdWithoutThinking.includes('<summary>Thinking</summary>'));

  const html = threadToHtml(thread, {
    renderMarkdown: (md) => `<p>${escapeHtml(md)}</p>`,
    includeThinking: true
  });
  assert.match(html, /SuperGrok/);
  assert.match(html, /<details class="thinking"><summary>Thinking<\/summary>/);
  assert.ok(!html.includes('<script>xss</script>'));
  assert.ok(html.includes('&lt;script&gt;xss&lt;/script&gt;'));

  const jsonWithoutThinking = threadToJson(thread, { includeThinking: false });
  assert.equal(jsonWithoutThinking.platform, 'grok');
  assert.ok(!('thinkingMarkdown' in jsonWithoutThinking.turns[0]));
});

test('mergeThread upgrades partial Grok turn and preserves thinkingMarkdown', () => {
  const partial = normalizeGrokThread(
    {
      responses: [
        { responseId: 'h1', sender: 'human', createTime: '2026-11-01T08:00:00Z', message: 'Hi' },
        { responseId: 'a1', sender: 'assistant', parentResponseId: 'h1', createTime: '2026-11-01T08:00:02Z', message: 'He', partial: true }
      ]
    },
    { threadId: `grok:${UUID}`, externalId: UUID, title: 'Hi - Grok' }
  );
  assert.equal(partial.turns[0].completeness, 'partial');

  const complete = normalizeGrokThread(
    {
      responses: [
        { responseId: 'h1', sender: 'human', createTime: '2026-11-01T08:00:00Z', message: 'Hi' },
        {
          responseId: 'a1',
          sender: 'assistant',
          parentResponseId: 'h1',
          createTime: '2026-11-01T08:00:05Z',
          thinkingTrace: 'Thought about greeting',
          message: 'Hello there!',
          partial: false
        }
      ]
    },
    { threadId: `grok:${UUID}`, externalId: UUID, title: 'Hi - Grok' }
  );

  const merged = mergeThread(partial, complete);
  assert.equal(merged.turns[0].completeness, 'complete');
  assert.equal(merged.turns[0].answerMarkdown, 'Hello there!');
  assert.equal(merged.turns[0].thinkingMarkdown, 'Thought about greeting');
  assert.notEqual(threadSignature(partial), threadSignature(merged));
});

test('summarizeThread and validateBackup handle mixed Perplexity and Grok threads', () => {
  const legacySummary = summarizeThread({ id: 'old-pplx', turns: [] });
  assert.equal(legacySummary.platform, 'perplexity');

  const grokSummary = summarizeThread({ id: `grok:${UUID}`, platform: 'grok', turns: [] });
  assert.equal(grokSummary.platform, 'grok');

  const validation = validateBackup({
    schemaVersion: 2,
    threads: [
      { id: 'old-pplx', turns: [{ query: 'q1', answerMarkdown: 'a1' }] },
      { id: `grok:${UUID}`, platform: 'grok', turns: [{ query: 'q2', answerMarkdown: 'a2', thinkingMarkdown: 't2' }] }
    ]
  });
  assert.equal(validation.ok, true);
  assert.equal(validation.threads[0].platform, 'perplexity');
  assert.equal(validation.threads[1].platform, 'grok');
  assert.equal(validation.threads[1].turns[0].thinkingMarkdown, 't2');
});
