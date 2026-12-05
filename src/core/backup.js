import { getAllThreads, getThread, saveThread, unblockDeleted, getDeletedIds } from './storage.js';
import { threadSignature } from './merge.js';
import { EXPORT_VERSION } from './constants.js';

const SUPPORTED_VERSIONS = new Set([1, 2, EXPORT_VERSION]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizePrivacyState(thread) {
  if (isPlainObject(thread) && ['normal', 'incognito', 'unknown'].includes(thread.privacyState)) {
    return thread.privacyState;
  }
  return thread?.isIncognito ? 'incognito' : 'normal';
}

function normalizeImportedThread(input) {
  if (!isPlainObject(input)) return null;
  const thread = structuredClone(input);
  if (!thread.platform) thread.platform = 'perplexity';
  if (!thread.privacyState) thread.privacyState = normalizePrivacyState(thread);
  if (typeof thread.isIncognito !== 'boolean') thread.isIncognito = thread.privacyState === 'incognito';
  if (thread.turns === undefined) thread.turns = [];
  if (!Array.isArray(thread.turns)) return null;
  thread.turns = thread.turns.map((turn, index) => {
    if (!isPlainObject(turn)) return null;
    const next = structuredClone(turn);
    if (!next.id) next.id = `imported-turn-${index + 1}`;
    if (!next.anchor) next.anchor = next.id;
    if (!Array.isArray(next.sources)) next.sources = [];
    if (!Array.isArray(next.citations)) next.citations = [];
    if (!next.completeness) next.completeness = next.answerMarkdown ? 'complete' : 'partial';
    if (!next.captureSource) next.captureSource = 'api';
    return next;
  }).filter(Boolean);
  if (!thread.id) return null;
  if (!thread.schemaVersion) thread.schemaVersion = 1;
  return thread;
}

export function extractBackupThreads(input) {
  if (Array.isArray(input)) return { ok: true, threads: input, version: null };
  if (!isPlainObject(input)) return { ok: false, error: '备份文件必须是 JSON 对象或数组' };

  if (Array.isArray(input.threads)) {
    return { ok: true, threads: input.threads, version: input.schemaVersion ?? input.version ?? null };
  }
  if (isPlainObject(input.thread)) {
    return { ok: true, threads: [input.thread], version: input.schemaVersion ?? input.version ?? null };
  }
  if (input.id && Array.isArray(input.turns)) {
    return { ok: true, threads: [input], version: input.schemaVersion ?? input.version ?? null };
  }
  if (isPlainObject(input.data)) {
    return extractBackupThreads(input.data);
  }
  return { ok: false, error: '备份文件中没有可导入的会话' };
}

export function validateBackup(input) {
  const extracted = extractBackupThreads(input);
  if (!extracted.ok) return { ok: false, errors: [extracted.error], threads: [] };

  if (extracted.version != null && !SUPPORTED_VERSIONS.has(Number(extracted.version))) {
    return { ok: false, errors: [`不支持的备份版本：${extracted.version}`], threads: [] };
  }

  const threads = [];
  const errors = [];
  const ids = new Set();
  for (let index = 0; index < extracted.threads.length; index += 1) {
    const normalized = normalizeImportedThread(extracted.threads[index]);
    if (!normalized) {
      errors.push(`第 ${index + 1} 个会话无效`);
      continue;
    }
    if (!normalized.id || typeof normalized.id !== 'string') {
      errors.push(`第 ${index + 1} 个会话缺少 id`);
      continue;
    }
    if (!Array.isArray(normalized.turns)) {
      errors.push(`第 ${index + 1} 个会话的 turns 必须是数组`);
      continue;
    }
    if (normalized.schemaVersion != null && !SUPPORTED_VERSIONS.has(Number(normalized.schemaVersion))) {
      errors.push(`第 ${index + 1} 个会话版本不受支持：${normalized.schemaVersion}`);
      continue;
    }
    if (ids.has(normalized.id)) {
      errors.push(`重复的会话 id：${normalized.id}`);
      continue;
    }
    ids.add(normalized.id);
    threads.push(normalized);
  }

  if (errors.length) return { ok: false, errors, threads: [] };
  return { ok: true, errors: [], threads, version: extracted.version };
}

export async function importBackup(input, options = {}) {
  const validation = validateBackup(input);
  if (!validation.ok) {
    return { ok: false, error: validation.errors.join('；'), errors: validation.errors };
  }

  const threads = validation.threads;
  const imported = [];
  const skipped = [];
  const errors = [];

  // Full validation before writing.
  const ids = new Set();
  for (const thread of threads) {
    if (ids.has(thread.id)) {
      errors.push(`重复的会话 id：${thread.id}`);
    }
    ids.add(thread.id);
  }
  if (errors.length) return { ok: false, error: errors.join('；'), errors };

  for (const thread of threads) {
    try {
      const existing = await getThread(thread.id);
      if (existing && threadSignature(existing) === threadSignature(thread)) {
        skipped.push(thread.id);
        continue;
      }
      await unblockDeleted([thread.id]);
      const result = await saveThread(thread);
      if (result.changed) imported.push(result.thread?.id || thread.id);
      else skipped.push(thread.id);
    } catch (error) {
      errors.push(`${thread.id}: ${error?.message || String(error)}`);
    }
  }

  if (errors.length) {
    return { ok: false, error: errors.join('；'), errors, imported, skipped };
  }
  return {
    ok: true,
    importedCount: imported.length,
    skippedCount: skipped.length,
    imported,
    skipped,
    threads
  };
}

export const importThreads = importBackup;
export const restoreBackup = importBackup;
export const importJsonBackup = importBackup;
export const validateBackupPayload = validateBackup;
