import { hashString } from './hash.js';

function normalizeQueryForAnchor(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function extractCitations(entry) {
  const citations = [];
  if (Array.isArray(entry?.citations)) {
    for (const citation of entry.citations) {
      if (citation && typeof citation === 'object') citations.push({ ...citation });
    }
  }
  if (Array.isArray(entry?.blocks)) {
    for (const block of entry.blocks) {
      if (Array.isArray(block?.citation_block?.citations)) {
        for (const citation of block.citation_block.citations) {
          if (citation && typeof citation === 'object') citations.push({ ...citation });
        }
      }
    }
  }
  return citations;
}

function clean(value, limit = Infinity) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, limit);
}

export function extractAnswer(blocks = []) {
  if (!Array.isArray(blocks)) return '';

  for (const block of blocks) {
    const markdown = block?.markdown_block;
    if (!markdown) continue;
    const answer = clean(markdown.answer);
    if (answer) return answer;
    if (Array.isArray(markdown.chunks)) {
      const joined = clean(markdown.chunks.join(''));
      if (joined) return joined;
    }
  }

  const workflowParts = [];
  for (const block of blocks) {
    const steps = block?.workflow_block?.steps;
    if (!Array.isArray(steps)) continue;
    for (const step of steps) {
      for (const item of step?.items || []) {
        const payload = item?.payload?.text_payload;
        if (item?.type === 'WORKFLOW_ITEM_TEXT' && payload?.variant === 'answer') {
          const text = clean(payload.text);
          if (text) workflowParts.push(text);
        }
      }
    }
  }
  if (workflowParts.length) return workflowParts.join('\n\n');

  const planParts = [];
  for (const block of blocks) {
    for (const goal of block?.plan_block?.goals || []) {
      const description = clean(goal?.description);
      if (description) planParts.push(description);
    }
  }
  return planParts.join('\n\n');
}


export function hasDirectAnswer(blocks = []) {
  if (!Array.isArray(blocks)) return false;
  for (const block of blocks) {
    const markdown = block?.markdown_block;
    if (markdown && (typeof markdown.answer === 'string' && markdown.answer.trim() || (Array.isArray(markdown.chunks) && markdown.chunks.join('').trim()))) {
      return true;
    }
  }
  for (const block of blocks) {
    const steps = block?.workflow_block?.steps;
    if (!Array.isArray(steps)) continue;
    for (const step of steps) {
      for (const item of step?.items || []) {
        const payload = item?.payload?.text_payload;
        if (item?.type === 'WORKFLOW_ITEM_TEXT' && payload?.variant === 'answer' && String(payload?.text || '').trim()) {
          return true;
        }
      }
    }
  }
  return false;
}

export function extractSources(blocks = []) {
  if (!Array.isArray(blocks)) return [];
  const seen = new Set();
  const sources = [];

  for (const block of blocks) {
    const results = block?.web_result_block?.web_results;
    if (!Array.isArray(results)) continue;
    for (const result of results) {
      const url = clean(result?.url);
      if (!url || seen.has(url) || result?.is_image === true) continue;
      seen.add(url);

      let domain = clean(result?.meta_data?.citation_domain_name);
      if (!domain) {
        try {
          domain = new URL(url).hostname.replace(/^www\./, '');
        } catch {
          domain = '';
        }
      }

      sources.push({
        title: clean(result?.name, 300) || domain || url,
        url,
        domain,
        snippet: clean(result?.snippet || result?.original_snippet, 800),
        publishedAt: clean(result?.timestamp),
        trustLevel: typeof result?.trust?.level === 'number' ? result.trust.level : null
      });
    }
  }

  return sources;
}

function timestampOf(entry) {
  return clean(entry?.entry_created_datetime) || clean(entry?.updated_datetime) || '';
}

function entryUpdatedAt(entry) {
  return clean(entry?.entry_updated_datetime) || clean(entry?.updated_datetime) || timestampOf(entry);
}

function betterAnswer(existing, incomingAnswer, incomingComplete, incomingUpdatedAt, existingUpdatedAt) {
  const existingComplete = Boolean(existing?.completeness === 'complete' && existing?.answerMarkdown);
  if (!incomingAnswer) return false;
  if (!existingComplete) return true;
  if (!incomingComplete) return false;
  const prevTime = existingUpdatedAt || '';
  const nextTime = incomingUpdatedAt || '';
  if (prevTime && nextTime && nextTime < prevTime) return false;
  return true;
}

export function normalizeThread(payload, { threadId, url, truncated = false } = {}) {
  const entries = Array.isArray(payload?.entries) ? payload.entries.slice() : [];
  entries.sort((left, right) => timestampOf(left).localeCompare(timestampOf(right)));

  const meta = payload?.thread_metadata || {};
  const turnMap = new Map();

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const query = clean(entry?.query_str);
    const answer = extractAnswer(entry?.blocks);
    if (!query && !answer) continue;

    const status = clean(entry?.status) || 'UNKNOWN';
    const id = clean(entry?.uuid) || hashString(`${query}|${timestampOf(entry)}|${index}`);
    const direct = hasDirectAnswer(entry?.blocks);
    const complete = status === 'COMPLETED' && Boolean(answer) && direct;
    const sources = extractSources(entry?.blocks);
    const citations = extractCitations(entry);
    const model = clean(entry?.display_model) || clean(entry?.user_selected_model);
    const createdAt = timestampOf(entry);
    const updatedAt = entryUpdatedAt(entry);
    const answerType = direct ? 'answer' : (answer ? 'plan' : 'partial');
    const isPlan = Boolean(answer) && !direct;

    if (turnMap.has(id)) {
      const existing = turnMap.get(id);
      const existingComplete = existing.completeness === 'complete' && Boolean(existing.answerMarkdown);
      const sameAnswer = Boolean(answer && answer === existing.answerMarkdown);
      const contraryTiming =
        Boolean(existing.updatedAt && updatedAt && updatedAt < existing.updatedAt);

      if (sameAnswer) {
        if (!contraryTiming) {
          // Same body with no contrary timing: supplement missing evidence only.
          if (sources.length && !existing.sources?.length) existing.sources = sources;
          // If incoming has evidence and existing lacks, fill. If incoming empty, keep existing.
          if (sources.length) existing.sources = sources.length ? sources : existing.sources;
          if (citations.length) existing.citations = citations;
          if (model && !existing.model) existing.model = model;
          existing.completeness = existingComplete || complete ? 'complete' : existing.completeness;
          if (status && !existing.status) existing.status = status;
          existing.answerType = existing.answerType || answerType;
          if (typeof existing.isPlan !== 'boolean') existing.isPlan = isPlan;
          if (typeof existing.planOnly !== 'boolean') existing.planOnly = isPlan;
        }
        if (updatedAt && (!existing.updatedAt || updatedAt > existing.updatedAt)) {
          existing.updatedAt = updatedAt;
        }
      } else if (betterAnswer(existing, answer, complete, updatedAt, existing.updatedAt)) {
        // Replacing the answer carries the new version's evidence, including
        // intentionally empty source/citation arrays.
        existing.answerMarkdown = answer;
        existing.completeness = complete ? 'complete' : existing.completeness;
        existing.status = status;
        existing.sources = sources;
        existing.citations = citations;
        existing.model = model || existing.model;
        existing.answerType = answerType;
        existing.isPlan = isPlan;
        existing.planOnly = isPlan;
        if (updatedAt && (!existing.updatedAt || updatedAt >= existing.updatedAt)) {
          existing.updatedAt = updatedAt;
        }
      } else {
        // Retain the existing version; do not attach incoming evidence.
        if (!existing.answerMarkdown && answer) {
          existing.answerMarkdown = answer;
          existing.completeness = complete ? 'complete' : existing.completeness;
          existing.status = status || existing.status;
          existing.sources = sources;
          existing.citations = citations;
          existing.model = model || existing.model;
          existing.answerType = answerType;
          existing.isPlan = isPlan;
          existing.planOnly = isPlan;
          if (updatedAt) existing.updatedAt = updatedAt;
        }
      }
      continue;
    }
    turnMap.set(id, {
      id,
      anchor: id,
      index: turnMap.size + 1,
      query,
      answerMarkdown: answer,
      status,
      completeness: complete ? 'complete' : 'partial',
      answerType,
      isPlan,
      planOnly: isPlan,
      captureSource: 'api',
      model,
      createdAt,
      updatedAt,
      sources,
      citations
    });
  }

  const turns = [...turnMap.values()].map((turn, index) => ({ ...turn, index: index + 1 }));

  const firstEntry = entries[0] || {};
  const lastEntry = entries[entries.length - 1] || {};
  const firstTurn = turns[0] || {};

  let hasIncognito = false;
  let hasUnknownPrivacy = false;
  let hasNormal = false;
  const privacyCandidates = [];
  if (payload?.privacy_state) privacyCandidates.push(payload.privacy_state);
  for (const entry of entries) if (entry?.privacy_state) privacyCandidates.push(entry.privacy_state);
  for (const state of privacyCandidates) {
    if (state === 'INCOGNITO') hasIncognito = true;
    else if (state === 'NORMAL') hasNormal = true;
    else hasUnknownPrivacy = true;
  }
  if (privacyCandidates.length === 0) hasUnknownPrivacy = true;
  const privacyState = hasIncognito
    ? 'incognito'
    : hasNormal
      ? 'normal'
      : hasUnknownPrivacy
        ? 'unknown'
        : 'normal';

  const createdAt =
    clean(meta.created_at) || firstTurn.createdAt || clean(firstEntry?.entry_created_datetime);
  const updatedAt =
    clean(meta.updated_at) ||
    clean(lastEntry?.entry_updated_datetime) ||
    clean(lastEntry?.updated_datetime) ||
    firstTurn.updatedAt ||
    createdAt;

  const title = clean(meta.title, 300) || firstTurn.query || clean(firstEntry?.thread_title) || 'Untitled conversation';

  return {
    schemaVersion: 1,
    id: clean(threadId) || clean(firstEntry?.thread_url_slug) || clean(firstEntry?.backend_uuid),
    platform: 'perplexity',
    title,
    url: url || (threadId ? `https://www.perplexity.ai/session/${threadId}` : ''),
    isIncognito: privacyState === 'incognito',
    privacyState,
    model: firstTurn.model || clean(firstEntry?.display_model),
    mode: clean(firstEntry?.mode),
    createdAt,
    updatedAt,
    expiresAt: clean(firstEntry?.expiry_time) || clean(lastEntry?.expiry_time),
    threadStatus: clean(meta.thread_status),
    captureSource: 'api',
    lastSyncedAt: new Date().toISOString(),
    truncated: Boolean(truncated),
    turns
  };
}
