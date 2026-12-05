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

function normalizeQuery(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function turnAnchor(turn) {
  if (!turn) return '';
  if (turn.anchor) return turn.anchor;
  if (turn.id) return turn.id;
  return '';
}

function mergePrivacy(existing, incoming, existingIncognito, incomingIncognito) {
  if (existingIncognito || incomingIncognito || existing === 'incognito' || incoming === 'incognito') {
    return 'incognito';
  }
  if (existing && existing !== 'unknown') return existing;
  if (incoming && incoming !== 'unknown') return incoming;
  return existing || incoming || 'unknown';
}

function mergeTurnSource(previous, next) {
  if (!previous) return next.captureSource || 'api';
  if (previous.captureSource === 'api' || next.captureSource === 'api') return 'api';
  if (previous.captureSource === 'dom' && next.captureSource === 'dom') return 'dom';
  return 'mixed';
}

function contraryTiming(previousTime, nextTime) {
  return Boolean(previousTime && nextTime && nextTime < previousTime);
}

function mergeTurn(previous, next) {
  if (!previous) {
    return {
      ...next,
      anchor: next.anchor || next.id || turnAnchor(next)
    };
  }

  const previousComplete = previous.completeness === 'complete' && Boolean(previous.answerMarkdown);
  const nextComplete = next.completeness === 'complete' && Boolean(next.answerMarkdown);

  const previousTime = previous.updatedAt || previous.createdAt || '';
  const nextTime = next.updatedAt || next.createdAt || '';

  let useNext = false;
  if (next.answerMarkdown) {
    if (!previousComplete) useNext = true;
    else if (nextComplete) {
      if (!contraryTiming(previousTime, nextTime)) useNext = true;
    }
  }

  const sameText = Boolean(previous.answerMarkdown) && previous.answerMarkdown === next.answerMarkdown;
  const noContraryTiming = !contraryTiming(previousTime, nextTime);

  let answerMarkdown = previous.answerMarkdown || '';
  if (next.answerMarkdown) {
    if (useNext || !previous.answerMarkdown) {
      answerMarkdown = next.answerMarkdown;
    }
  }
  if (!answerMarkdown) answerMarkdown = next.answerMarkdown || previous.answerMarkdown || '';

  const nextId =
    next.captureSource === 'api' && next.id
      ? next.id
      : previous.id || next.id;
  const anchor = previous.anchor || next.anchor || turnAnchor(previous) || turnAnchor(next);

  let sources;
  let citations;
  let model;
  let status;
  let completeness;
  let answerType;
  let isPlan;
  let planOnly;
  let thinkingMarkdown;

  if (useNext) {
    // Replacing the answer means every piece of evidence follows the new version,
    // including empty source/citation arrays.
    sources = Array.isArray(next.sources) ? next.sources : (next.sources || []);
    citations = Array.isArray(next.citations) ? next.citations : (next.citations || []);
    model = next.model || previous.model;
    status = next.status || previous.status;
    completeness = next.completeness || (nextComplete ? 'complete' : 'partial');
    answerType = next.answerType || previous.answerType;
    isPlan = typeof next.isPlan === 'boolean' ? next.isPlan : previous.isPlan;
    planOnly = typeof next.planOnly === 'boolean' ? next.planOnly : previous.planOnly;
    thinkingMarkdown = typeof next.thinkingMarkdown === 'string' ? next.thinkingMarkdown : '';
  } else if (sameText && noContraryTiming) {
    // Same body: supplement missing evidence, but never downgrade existing evidence
    // with an older or contrary-timed version.
    sources = (next.sources?.length ? next.sources : (previous.sources || []));
    citations = (next.citations?.length ? next.citations : (previous.citations || []));
    model = next.model || previous.model;
    status = previous.status || next.status;
    completeness = previousComplete || nextComplete ? 'complete' : (previous.completeness || next.completeness || 'partial');
    answerType = previous.answerType || next.answerType;
    isPlan = typeof previous.isPlan === 'boolean' ? previous.isPlan : next.isPlan;
    planOnly = typeof previous.planOnly === 'boolean' ? previous.planOnly : next.planOnly;
    thinkingMarkdown = next.thinkingMarkdown || previous.thinkingMarkdown || '';
  } else {
    // Retain the previous answer and all evidence tied to it.
    sources = previous.sources || [];
    citations = previous.citations || [];
    model = previous.model || next.model;
    status = previous.status || next.status;
    completeness = previous.completeness || next.completeness || 'partial';
    answerType = previous.answerType || next.answerType;
    isPlan = typeof previous.isPlan === 'boolean' ? previous.isPlan : next.isPlan;
    planOnly = typeof previous.planOnly === 'boolean' ? previous.planOnly : next.planOnly;
    thinkingMarkdown = previous.thinkingMarkdown || '';
  }

  if (!(previousComplete || nextComplete)) completeness = 'partial';
  if (useNext && !nextComplete && !previousComplete) completeness = 'partial';

  return {
    ...previous,
    ...next,
    query: next.query || previous.query,
    answerMarkdown,
    thinkingMarkdown,
    sources,
    citations,
    status,
    completeness,
    captureSource: mergeTurnSource(previous, next),
    model,
    answerType,
    isPlan,
    planOnly,
    createdAt: earlier(previous.createdAt, next.createdAt),
    updatedAt: useNext ? (nextTime || previousTime) : (sameText && noContraryTiming ? later(previous.updatedAt, next.updatedAt) : (previous.updatedAt || previousTime)),
    id: nextId,
    anchor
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

function isDomSource(turn) {
  return turn?.captureSource === 'dom';
}

function findMatchingTurn(existingTurns, incomingTurn, used, incomingTurns) {
  if (incomingTurn.id && existingTurns.some((turn) => !used.has(turn) && turn.id === incomingTurn.id)) {
    return existingTurns.find((turn) => !used.has(turn) && turn.id === incomingTurn.id);
  }

  const incomingSourceDom = isDomSource(incomingTurn);
  const incomingQuery = normalizeQuery(incomingTurn.query);

  // Cross-source alignment only: one side DOM, the other not.
  if (incomingQuery) {
    const candidates = existingTurns.filter((turn) => {
      if (used.has(turn)) return false;
      if (isDomSource(turn) === incomingSourceDom) return false; // cross-source only
      if (normalizeQuery(turn.query) !== incomingQuery) return false;
      return true;
    });

    // Both sides unique.
    const incomingSameQueryCount = (incomingTurns || []).filter((turn) => normalizeQuery(turn.query) === incomingQuery).length;
    if (candidates.length === 1 && incomingSameQueryCount === 1) {
      return candidates[0];
    }
  }

  return null;
}

export function mergeThread(existing, incoming) {
  if (!incoming) return existing || null;
  if (!existing) {
    const turns = sortTurns((incoming.turns || []).map((turn) => ({ ...turn, anchor: turn.anchor || turn.id || turnAnchor(turn) })));
    return {
      ...incoming,
      turns,
      privacyState: incoming.privacyState || (incoming.isIncognito ? 'incognito' : 'normal'),
      captureSource: resolveThreadSource(turns)
    };
  }

  const existingTurns = (existing.turns || []).map((turn) => ({ ...turn, anchor: turn.anchor || turn.id || turnAnchor(turn) }));
  const incomingTurns = (incoming.turns || []).map((turn) => ({ ...turn, anchor: turn.anchor || turn.id || turnAnchor(turn) }));

  const mergedTurns = [...existingTurns];
  const used = new Set();

  for (const incomingTurn of incomingTurns) {
    const match = findMatchingTurn(existingTurns, incomingTurn, used, incomingTurns);
    if (match) {
      used.add(match);
      const index = mergedTurns.findIndex((turn) => turn === match);
      mergedTurns[index] = mergeTurn(match, incomingTurn);
    } else {
      mergedTurns.push(mergeTurn(null, incomingTurn));
    }
  }

  const turns = sortTurns(mergedTurns);
  const merged = {
    ...existing,
    ...incoming,
    id: incoming.id || existing.id,
    platform: incoming.platform || existing.platform || 'perplexity',
    externalId: incoming.externalId || existing.externalId || '',
    title:
      incoming.captureSource === 'dom' && existing.title
        ? existing.title
        : incoming.title || existing.title,
    url: incoming.url || existing.url,
    isIncognito: Boolean(existing.isIncognito || incoming.isIncognito),
    privacyState: mergePrivacy(existing.privacyState, incoming.privacyState, existing.isIncognito, incoming.isIncognito),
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
    const sourceMeta = (turn.sources || []).map((source) => `${source.title || ''}|${source.url || ''}|${source.domain || ''}|${source.snippet || ''}|${source.publishedAt || ''}|${source.trustLevel}`).join('||');
    const citationMeta = JSON.stringify(turn.citations || []);
    const anchor = turn.anchor || turn.id || '';
    return `${turn.id || ''}|${anchor}:${hashString(`${turn.query || ''}|${turn.answerMarkdown || ''}|${turn.thinkingMarkdown || ''}|${sourceMeta}|${citationMeta}|${turn.completeness || ''}|${turn.captureSource || ''}|${turn.model || ''}|${turn.status || ''}|${turn.answerType || ''}|${turn.isPlan ? '1' : '0'}|${turn.planOnly ? '1' : '0'}`)}`;
  });
  return [
    thread.id || '',
    thread.platform || 'perplexity',
    thread.title || '',
    thread.isIncognito ? '1' : '0',
    thread.privacyState || (thread.isIncognito ? 'incognito' : 'normal'),
    thread.expiresAt || '',
    thread.truncated ? '1' : '0',
    turns.length,
    thread.updatedAt || '',
    ...turnHashes
  ].join('|');
}
