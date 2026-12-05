import { SCHEMA_VERSION, STORAGE } from './constants.js';
import { mergeThread, threadSignature } from './merge.js';

export function threadKey(id) {
  return `${STORAGE.threadPrefix}${id}`;
}

export function summarizeThread(thread) {
  const turns = thread.turns || [];
  const lastTurn = turns[turns.length - 1] || {};
  return {
    id: thread.id,
    platform: thread.platform || 'perplexity',
    title: thread.title || 'Untitled conversation',
    url: thread.url || '',
    isIncognito: Boolean(thread.isIncognito),
    chromeIncognito: Boolean(thread.chromeIncognito),
    privacyState: thread.privacyState || (thread.isIncognito || thread.chromeIncognito ? 'incognito' : 'normal'),
    model: thread.model || '',
    turnCount: turns.length,
    createdAt: thread.createdAt || '',
    updatedAt: thread.updatedAt || '',
    expiresAt: thread.expiresAt || '',
    preview: (lastTurn.query || turns[0]?.query || '').slice(0, 160),
    captureSource: thread.captureSource || 'api',
    hasPartial: turns.some((turn) => turn.completeness !== 'complete')
  };
}

function emptyIndex() {
  return { version: SCHEMA_VERSION, updatedAt: new Date().toISOString(), threads: [] };
}

function upsertSummary(threads, summary) {
  const next = threads.filter((item) => item.id !== summary.id);
  next.push(summary);
  next.sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')));
  return next;
}

export async function getThread(id) {
  const key = threadKey(id);
  return (await chrome.storage.local.get(key))[key] || null;
}

export async function getAllThreads() {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([key]) => key.startsWith(STORAGE.threadPrefix))
    .map(([, value]) => value)
    .filter(Boolean);
}

export async function getIndex() {
  const stored = (await chrome.storage.local.get(STORAGE.index))[STORAGE.index];
  if (stored && stored.version === SCHEMA_VERSION && Array.isArray(stored.threads)) {
    return stored;
  }
  return rebuildIndex();
}

export async function rebuildIndex() {
  const threads = (await getAllThreads())
    .map(summarizeThread)
    .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')));
  const index = { version: SCHEMA_VERSION, updatedAt: new Date().toISOString(), threads };
  await chrome.storage.local.set({ [STORAGE.index]: index });
  return index;
}

export async function saveThread(thread) {
  if (!thread?.id) throw new Error('Cannot save a thread without an id');

  const existing = await getThread(thread.id);
  const merged = mergeThread(existing, thread);
  if (existing && threadSignature(existing) === threadSignature(merged)) {
    return { changed: false, thread: existing };
  }

  const index = await getIndex();
  const threads = upsertSummary(index.threads, summarizeThread(merged));
  const nextIndex = { version: SCHEMA_VERSION, updatedAt: new Date().toISOString(), threads };

  await chrome.storage.local.set({
    [threadKey(merged.id)]: merged,
    [STORAGE.index]: nextIndex
  });

  return { changed: true, thread: merged };
}

export async function deleteThread(id) {
  const index = await getIndex();
  const threads = index.threads.filter((item) => item.id !== id);
  await chrome.storage.local.remove(threadKey(id));
  await chrome.storage.local.set({
    [STORAGE.index]: { version: SCHEMA_VERSION, updatedAt: new Date().toISOString(), threads }
  });
  await markDeleted([id]);
  return { deleted: true };
}

export async function clearAll({ incognitoOnly = false } = {}) {
  const threads = await getAllThreads();
  const targets = threads.filter((thread) => !incognitoOnly || thread.isIncognito || thread.chromeIncognito);
  if (targets.length) {
    await chrome.storage.local.remove(targets.map((thread) => threadKey(thread.id)));
    await markDeleted(targets.map((thread) => thread.id));
  }
  await rebuildIndex();
  return { deleted: targets.length };
}

export async function cleanupRetention(days) {
  if (!days || days <= 0) return { deleted: 0 };
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const threads = await getAllThreads();
  const targets = threads.filter((thread) => (thread.updatedAt || thread.createdAt || '') < cutoff);
  if (targets.length) {
    await chrome.storage.local.remove(targets.map((thread) => threadKey(thread.id)));
    await markDeleted(targets.map((thread) => thread.id));
    await rebuildIndex();
  }
  return { deleted: targets.length };
}


export async function getDeletedIds() {
  const stored = (await chrome.storage.local.get(STORAGE.deleted))[STORAGE.deleted];
  return Array.isArray(stored) ? stored.slice() : [];
}

export async function markDeleted(ids = []) {
  const current = new Set(await getDeletedIds());
  for (const id of ids) if (id) current.add(id);
  await chrome.storage.local.set({ [STORAGE.deleted]: [...current] });
  return [...current];
}

export async function unblockDeleted(ids = []) {
  const current = new Set(await getDeletedIds());
  for (const id of ids) current.delete(id);
  await chrome.storage.local.set({ [STORAGE.deleted]: [...current] });
  return [...current];
}

export async function isDeleted(id) {
  return (await getDeletedIds()).includes(id);
}

export function emptyIndexForTests() {
  return emptyIndex();
}

export { validateBackup, extractBackupThreads, importBackup, importThreads, restoreBackup, importJsonBackup, validateBackupPayload } from './backup.js';
