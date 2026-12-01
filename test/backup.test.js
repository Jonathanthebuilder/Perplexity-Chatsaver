import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

const memory = new Map();
const local = {
  async get(keys) {
    if (keys === null || keys === undefined) return Object.fromEntries(memory);
    if (typeof keys === 'string') return memory.has(keys) ? { [keys]: memory.get(keys) } : {};
    if (Array.isArray(keys)) return Object.fromEntries(keys.filter((key) => memory.has(key)).map((key) => [key, memory.get(key)]));
    if (typeof keys === 'object') return Object.fromEntries(Object.keys(keys).filter((key) => memory.has(key)).map((key) => [key, memory.get(key)]));
    return {};
  },
  async set(values) { for (const [key, value] of Object.entries(values)) memory.set(key, structuredClone(value)); },
  async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) memory.delete(key); },
  async getBytesInUse() { return 0; }
};
globalThis.chrome = { storage: { local } };

const backup = await import('../src/core/backup.js');

beforeEach(() => memory.clear());

test('validateBackup rejects invalid input', () => {
  const result = backup.validateBackup('not json');
  assert.equal(result.ok, false);
});

test('validateBackup accepts v1 single thread', () => {
  const thread = { id: 't1', title: 'T', isIncognito: false, turns: [{ id: 'turn-1', query: 'q', answerMarkdown: 'a' }] };
  const result = backup.validateBackup(thread);
  assert.equal(result.ok, true);
  assert.equal(result.threads.length, 1);
});

test('importBackup is idempotent', async () => {
  const thread = { id: 't1', title: 'T', isIncognito: false, turns: [{ id: 'turn-1', query: 'q', answerMarkdown: 'a' }] };
  const first = await backup.importBackup(thread);
  assert.equal(first.ok, true);
  const second = await backup.importBackup(thread);
  assert.equal(second.ok, true);
  assert.equal(second.skippedCount, 1);
});

test('validateBackup rejects malformed turns in batch', () => {
  const result = backup.validateBackup({ threads: [{ id: 'bad', turns: 'incorrect' }] });
  assert.equal(result.ok, false);
});

test('validateBackup accepts v2 backup', () => {
  const result = backup.validateBackup({ schemaVersion: 2, threads: [{ id: 't1', turns: [{ id: 'turn-1', query: 'q', answerMarkdown: 'a' }] }] });
  assert.equal(result.ok, true);
});

test('importBackup reports actual changes', async () => {
  const thread = { id: 't1', title: 'T', isIncognito: false, turns: [{ id: 'turn-1', query: 'q', answerMarkdown: 'a' }] };
  const first = await backup.importBackup(thread);
  assert.equal(first.importedCount, 1);
  const second = await backup.importBackup(thread);
  assert.equal(second.skippedCount, 1);
  assert.equal(second.importedCount, 0);
});
