import { hashString } from './hash.js';

function later(left, right) {
  if (!left) return right || '';
  if (!right) return left;
  return left >= right ? left : right;
}

function earlier(left, right) {
  if (!left) return right || '';
  if (!right) return left;
  return left <= right ? left : right;
}

function mergeTurnSource(previous, next) {
  if (!previous) return next.captureSource || 'api';
  if (previous.captureSource === 'api' || next.captureSource === 'api') return 'api';
  if (previous.captureSource === 'dom' && next.captureSource === 'dom') return 'dom';
  return 'mixed';
}

function mergeTurn(previous, next) {
  if (!previous) return next;

  const previousComplete = previous.completeness === 'complete' && Boolean(previous.answerMarkdown);
  const nextComplete = next.completeness === 'complete' && Boolean(next.answerMarkdown);

  let answerMarkdown = next.answerMarkdown;
  if (!nextComplete && previousComplete) answerMarkdown = previous.answerMarkdown;
  if (!answerMarkdown) answerMarkdown = previous.answerMarkdown || '';

  const sources = next.sources?.length ? next.sources : previous.sources || [];

  return {
    ...previous,
    ...next,
    query: next.query || previous.query,
    answerMarkdown,
    sources,
    status: nextComplete ? next.status : previous.status || next.status,
    completeness: nextComplete || previousComplete ? 'complete' : 'partial',
    captureSource: mergeTurnSource(previous, next),
    model: next.model || previous.model,
    createdAt: earlier(previous.createdAt, next.createdAt),
    updatedAt: later(previous.updatedAt, next.updatedAt)
  };
}

function sortTurns(turns) {
  return turns
    .slice()
    .sort((left, right) => {
      const leftTime = left.createdAt || '';
      const rightTime = right.createdAt || '';
      if (leftTime && rightTime && leftTime !== rightTime) return leftTime.localeCompare(rightTime);
      return (left.index || 0) - (right.index || 0);
    })
    .map((turn, index) => ({ ...turn, index: index + 1 }));
}

function resolveThreadSource(turns) {
  if (!turns.length) return 'api';
  const sources = new Set(turns.map((turn) => turn.captureSource || 'api'));
  if (sources.size === 1) return sources.values().next().value;
  return 'mixed';
}

export function mergeThread(existing, incoming) {
  if (!incoming) return existing || null;
  if (!existing) {
    const turns = sortTurns(incoming.turns || []);
    return { ...incoming, turns, captureSource: resolveThreadSource(turns) };
  }

  const turnMap = new Map();
  for (const turn of existing.turns || []) turnMap.set(turn.id, turn);
  for (const turn of incoming.turns || []) {
    turnMap.set(turn.id, mergeTurn(turnMap.get(turn.id), turn));
  }

  const turns = sortTurns([...turnMap.values()]);
  const merged = {
    ...existing,
    ...incoming,
    id: incoming.id || existing.id,
    title:
      incoming.captureSource === 'dom' && existing.title
        ? existing.title
        : incoming.title || existing.title,
    url: incoming.url || existing.url,
    isIncognito: Boolean(existing.isIncognito || incoming.isIncognito),
    model: incoming.model || existing.model,
    mode: incoming.mode || existing.mode,
    createdAt: existing.createdAt || incoming.createdAt,
    updatedAt: later(existing.updatedAt, incoming.updatedAt),
    expiresAt: incoming.expiresAt || existing.expiresAt,
    threadStatus: incoming.threadStatus || existing.threadStatus,
    truncated: incoming.truncated ?? existing.truncated ?? false,
    lastSyncedAt: incoming.lastSyncedAt || existing.lastSyncedAt,
    turns
  };
  merged.captureSource = resolveThreadSource(turns);
  return merged;
}

export function threadSignature(thread) {
  if (!thread) return '';
  const turns = thread.turns || [];
  const turnHashes = turns.map((turn) => {
    const sourceUrls = (turn.sources || []).map((source) => source.url || '').join('|');
    return `${turn.id}:${hashString(`${turn.query || ''}|${turn.answerMarkdown || ''}|${sourceUrls}`)}`;
  });
  return [
    thread.title || '',
    thread.isIncognito ? '1' : '0',
    thread.expiresAt || '',
    turns.length,
    thread.updatedAt || '',
    ...turnHashes
  ].join('|');
}
