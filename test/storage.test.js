import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

const memory = new Map();

const local = {
  async get(keys) {
    if (keys === null || keys === undefined) return Object.fromEntries(memory);
    if (typeof keys === 'string') {
      return memory.has(keys) ? { [keys]: memory.get(keys) } : {};
    }
    if (Array.isArray(keys)) {
      return Object.fromEntries(keys.filter((key) => memory.has(key)).map((key) => [key, memory.get(key)]));
    }
    if (typeof keys === 'object') {
      return Object.fromEntries(
        Object.keys(keys)
          .filter((key) => memory.has(key))
          .map((key) => [key, memory.get(key)])
      );
    }
    return {};
  },
  async set(values) {
    for (const [key, value] of Object.entries(values)) {
      memory.set(key, structuredClone(value));
    }
  },
  async remove(keys) {
    for (const key of Array.isArray(keys) ? keys : [keys]) memory.delete(key);
  },
  async getBytesInUse() {
    return 0;
  }
};

globalThis.chrome = { storage: { local } };

const storage = await import('../src/core/storage.js');
const settingsModule = await import('../src/core/settings.js');

function makeThread(id, { incognito = false, updatedAt = '2026-12-01T08:00:00.000Z', answer = 'answer' } = {}) {
  return {
    schemaVersion: 1,
    id,
    platform: 'perplexity',
    title: `Conversation ${id}`,
    url: `https://www.perplexity.ai/session/${id}`,
    isIncognito: incognito,
    model: 'pplx_pro',
    mode: 'COPILOT',
    createdAt: updatedAt,
    updatedAt,
    expiresAt: '2026-12-02T08:00:00.000Z',
    captureSource: 'api',
    lastSyncedAt: updatedAt,
    truncated: false,
    turns: [
      {
        id: `${id}-turn-1`,
        index: 1,
        query: 'question',
        answerMarkdown: answer,
        status: 'COMPLETED',
        completeness: 'complete',
        captureSource: 'api',
        model: 'pplx_pro',
        createdAt: updatedAt,
        updatedAt,
        sources: []
      }
    ]
  };
}

beforeEach(() => {
  memory.clear();
});

test('saveThread writes the record and index', async () => {
  const result = await storage.saveThread(makeThread('t1'));
  assert.equal(result.changed, true);

  const saved = await storage.getThread('t1');
  assert.equal(saved.title, 'Conversation t1');

  const index = await storage.getIndex();
  assert.equal(index.threads.length, 1);
  assert.equal(index.threads[0].turnCount, 1);

  const again = await storage.saveThread(makeThread('t1'));
  assert.equal(again.changed, false);
});

test('saveThread updates the index when an answer changes', async () => {
  await storage.saveThread(makeThread('t1'));
  const updated = makeThread('t1', { updatedAt: '2026-12-01T09:00:00.000Z', answer: 'better answer' });
  const result = await storage.saveThread(updated);
  assert.equal(result.changed, true);

  const saved = await storage.getThread('t1');
  assert.equal(saved.turns[0].answerMarkdown, 'better answer');
});

test('deleteThread removes the record and summary', async () => {
  await storage.saveThread(makeThread('t1'));
  await storage.deleteThread('t1');
  assert.equal(await storage.getThread('t1'), null);
  const index = await storage.getIndex();
  assert.equal(index.threads.length, 0);
});

test('clearAll can target only Incognito records', async () => {
  await storage.saveThread(makeThread('normal', { incognito: false }));
  await storage.saveThread(makeThread('incognito', { incognito: true }));

  const result = await storage.clearAll({ incognitoOnly: true });
  assert.equal(result.deleted, 1);
  assert.ok(await storage.getThread('normal'));
  assert.equal(await storage.getThread('incognito'), null);
});

test('cleanupRetention deletes old records', async () => {
  await storage.saveThread(makeThread('old', { updatedAt: '2020-01-01T00:00:00.000Z' }));
  await storage.saveThread(makeThread('new'));

  const result = await storage.cleanupRetention(30);
  assert.equal(result.deleted, 1);
  assert.equal(await storage.getThread('old'), null);
  assert.ok(await storage.getThread('new'));
});

test('getIndex rebuilds a missing index from thread records', async () => {
  await storage.saveThread(makeThread('t1'));
  memory.delete('ppm:index:v1');
  const index = await storage.getIndex();
  assert.equal(index.threads.length, 1);
  assert.equal(index.threads[0].id, 't1');
});

test('settings merge nested patches and reset to defaults', async () => {
  const defaults = await settingsModule.getSettings();
  assert.equal(defaults.capture.incognito, false);
  assert.equal(defaults.autoSave, true);

  const updated = await settingsModule.saveSettings({ capture: { incognito: false } });
  assert.equal(updated.capture.incognito, false);
  assert.equal(updated.capture.normal, true);

  const reset = await settingsModule.resetSettings();
  assert.equal(reset.capture.incognito, false);
});
