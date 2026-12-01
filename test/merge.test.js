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
