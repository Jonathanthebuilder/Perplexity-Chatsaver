import assert from 'node:assert/strict';
import test from 'node:test';

import { mergeThread, threadSignature } from '../src/core/merge.js';

function turn(id, query, answer, overrides = {}) {
  return {
    id,
    index: 1,
    query,
    answerMarkdown: answer,
    status: 'COMPLETED',
    completeness: answer ? 'complete' : 'partial',
    captureSource: 'api',
    model: 'pplx_pro',
    createdAt: `2026-12-01T08:0${id}:00.000Z`,
    updatedAt: `2026-12-01T08:0${id}:05.000Z`,
    sources: [],
    ...overrides
  };
}

function thread(id, turns, overrides = {}) {
  return {
    schemaVersion: 1,
    id,
    platform: 'perplexity',
    title: 'Test conversation',
    url: `https://www.perplexity.ai/session/${id}`,
    isIncognito: true,
    model: 'pplx_pro',
    mode: 'COPILOT',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:10.000Z',
    expiresAt: '2026-12-02T08:00:00.000Z',
    captureSource: 'api',
    lastSyncedAt: '2026-12-01T08:00:10.000Z',
    truncated: false,
    turns,
    ...overrides
  };
}

test('mergeThread appends new turns and keeps existing ones', () => {
  const first = thread('t1', [turn('1', 'q1', 'a1')]);
  const second = thread('t1', [turn('1', 'q1', 'a1'), turn('2', 'q2', 'a2')]);

  const merged = mergeThread(first, second);
  assert.equal(merged.turns.length, 2);
  assert.deepEqual(merged.turns.map((item) => item.id), ['1', '2']);
  assert.equal(merged.turns[1].index, 2);
});

test('mergeThread never lets a partial answer overwrite a complete one', () => {
  const first = thread('t1', [turn('1', 'q1', 'complete answer')]);
  const partial = thread('t1', [turn('1', 'q1', '', { completeness: 'partial', captureSource: 'dom' })]);

  const merged = mergeThread(first, partial);
  assert.equal(merged.turns[0].answerMarkdown, 'complete answer');
  assert.equal(merged.turns[0].completeness, 'complete');
  assert.equal(merged.turns[0].captureSource, 'api');
});

test('mergeThread lets a complete API answer replace a partial DOM answer', () => {
  const dom = thread('t1', [
    turn('1', 'q1', 'partial text', { completeness: 'partial', captureSource: 'dom' })
  ], { captureSource: 'dom', truncated: true, title: 'First query' });
  const api = thread('t1', [turn('1', 'q1', 'full answer', { captureSource: 'api' })], {
    captureSource: 'api',
    truncated: false,
    title: 'Proper title'
  });

  const merged = mergeThread(dom, api);
  assert.equal(merged.turns[0].answerMarkdown, 'full answer');
  assert.equal(merged.turns[0].captureSource, 'api');
  assert.equal(merged.captureSource, 'api');
  assert.equal(merged.title, 'Proper title');
  assert.equal(merged.truncated, false);
});

test('mergeThread is idempotent', () => {
  const first = thread('t1', [turn('1', 'q1', 'a1')]);
  const merged = mergeThread(first, thread('t1', [turn('1', 'q1', 'a1')]));
  assert.equal(threadSignature(first), threadSignature(merged));
});

test('threadSignature changes when an answer changes', () => {
  const first = thread('t1', [turn('1', 'q1', 'a1')]);
  const changed = thread('t1', [turn('1', 'q1', 'a1 with more detail')]);
  assert.notEqual(threadSignature(first), threadSignature(changed));
});

test('mergeThread preserves earliest creation time and latest update time', () => {
  const first = thread('t1', [turn('1', 'q1', 'a1')], { createdAt: '2026-12-01T07:00:00.000Z' });
  const second = thread('t1', [turn('1', 'q1', 'a1 updated')], {
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z'
  });

  const merged = mergeThread(first, second);
  assert.equal(merged.createdAt, '2026-12-01T07:00:00.000Z');
  assert.equal(merged.updatedAt, '2026-12-01T10:00:00.000Z');
});

test('mergeThread keeps two different API UUIDs with the same query separate', () => {
  const first = thread('t1', [turn('A', 'same question', 'answer A')]);
  const second = thread('t1', [turn('B', 'same question', 'answer B')]);

  const merged = mergeThread(first, second);
  assert.equal(merged.turns.length, 2);
  assert.deepEqual(merged.turns.map((item) => item.id).sort(), ['A', 'B']);
});

test('mergeThread does not let an earlier complete answer overwrite a newer one', () => {
  const newer = thread('t1', [turn('1', 'q1', 'newer answer', { updatedAt: '2026-12-01T09:00:00.000Z' })], {
    updatedAt: '2026-12-01T09:00:00.000Z'
  });
  const older = thread('t1', [turn('1', 'q1', 'much longer older answer', { updatedAt: '2026-12-01T07:00:00.000Z', completeness: 'complete' })], {
    updatedAt: '2026-12-01T07:00:00.000Z'
  });

  const merged = mergeThread(newer, older);
  assert.equal(merged.turns[0].answerMarkdown, 'newer answer');
});

test('threadSignature changes when source metadata changes', () => {
  const first = thread('t1', [turn('1', 'q1', 'a1', { sources: [{ title: 'x', url: 'https://example.com', snippet: 'old' }] })]);
  const changed = thread('t1', [turn('1', 'q1', 'a1', { sources: [{ title: 'x', url: 'https://example.com', snippet: 'new' }] })]);
  assert.notEqual(threadSignature(first), threadSignature(changed));
});

test('mergeThread aligns DOM and API turns with the same unique query', () => {
  const dom = thread('t1', [turn('dom-1', 'same question', 'partial', { completeness: 'partial', captureSource: 'dom' })], { captureSource: 'dom' });
  const api = thread('t1', [turn('api-1', 'same question', 'full', { captureSource: 'api' })], { captureSource: 'api' });

  const merged = mergeThread(dom, api);
  assert.equal(merged.turns.length, 1);
  assert.equal(merged.turns[0].answerMarkdown, 'full');
  assert.equal(merged.turns[0].anchor, 'dom-1');
});

test('mergeThread replaces a different answer even when the new evidence arrays are empty', () => {
  const oldTurn = turn('1', 'q1', 'old answer', {
    sources: [{ title: 'old', url: 'https://old.example', snippet: 'old snippet' }],
    citations: [{ title: 'old citation', url: 'https://old.example/cite' }],
    model: 'old-model',
    updatedAt: '2026-12-01T08:01:05.000Z'
  });
  const newTurn = turn('1', 'q1', 'new answer', {
    sources: [],
    citations: [],
    model: 'new-model',
    updatedAt: '2026-12-01T08:02:05.000Z'
  });

  const merged = mergeThread(thread('t1', [oldTurn]), thread('t1', [newTurn]));
  assert.equal(merged.turns[0].answerMarkdown, 'new answer');
  assert.deepEqual(merged.turns[0].sources, []);
  assert.deepEqual(merged.turns[0].citations, []);
  assert.equal(merged.turns[0].model, 'new-model');
});

test('mergeThread does not attach incoming evidence when retaining an older answer', () => {
  const oldTurn = turn('1', 'q1', 'retained answer', {
    sources: [{ title: 'retained', url: 'https://retained.example' }],
    citations: [{ title: 'retained citation', url: 'https://retained.example/cite' }],
    model: 'retained-model',
    completeness: 'complete',
    updatedAt: '2026-12-01T08:03:05.000Z'
  });
  const incoming = turn('1', 'q1', 'incoming partial answer', {
    completeness: 'partial',
    sources: [{ title: 'incoming', url: 'https://incoming.example' }],
    citations: [{ title: 'incoming citation', url: 'https://incoming.example/cite' }],
    model: 'incoming-model',
    updatedAt: '2026-12-01T08:02:05.000Z'
  });

  const merged = mergeThread(thread('t1', [oldTurn]), thread('t1', [incoming]));
  assert.equal(merged.turns[0].answerMarkdown, 'retained answer');
  assert.equal(merged.turns[0].sources[0].url, 'https://retained.example');
  assert.equal(merged.turns[0].citations[0].url, 'https://retained.example/cite');
  assert.equal(merged.turns[0].model, 'retained-model');
});

test('mergeThread supplements evidence only for the same body without contrary timing', () => {
  const oldTurn = turn('1', 'q1', 'same answer', {
    sources: [],
    citations: [],
    model: '',
    updatedAt: '2026-12-01T08:01:05.000Z'
  });
  const incoming = turn('1', 'q1', 'same answer', {
    sources: [{ title: 'added', url: 'https://added.example' }],
    citations: [{ title: 'added citation', url: 'https://added.example/cite' }],
    model: 'added-model',
    updatedAt: '2026-12-01T08:02:05.000Z'
  });

  const merged = mergeThread(thread('t1', [oldTurn]), thread('t1', [incoming]));
  assert.equal(merged.turns[0].sources[0].url, 'https://added.example');
  assert.equal(merged.turns[0].citations[0].url, 'https://added.example/cite');

  const contraryOld = turn('1', 'q1', 'same answer', {
    sources: [],
    citations: [],
    model: '',
    updatedAt: '2026-12-01T08:03:05.000Z'
  });
  const contraryIncoming = turn('1', 'q1', 'same answer', {
    sources: [{ title: 'should-not-apply', url: 'https://should-not-apply.example' }],
    citations: [],
    model: 'should-not-apply',
    updatedAt: '2026-12-01T08:01:05.000Z'
  });
  const retained = mergeThread(thread('t1', [contraryOld]), thread('t1', [contraryIncoming]));
  assert.deepEqual(retained.turns[0].sources, []);
});
