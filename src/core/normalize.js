import { hashString } from './hash.js';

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
    const complete = status === 'COMPLETED' && Boolean(answer);
    const sources = extractSources(entry?.blocks);

    if (turnMap.has(id)) {
      const existing = turnMap.get(id);
      if (!existing.answerMarkdown && answer) {
        existing.answerMarkdown = answer;
        existing.completeness = complete ? 'complete' : existing.completeness;
        existing.status = status;
      }
      if (!existing.sources.length && sources.length) existing.sources = sources;
      continue;
    }

    turnMap.set(id, {
      id,
      index: turnMap.size + 1,
      query,
      answerMarkdown: answer,
      status,
      completeness: complete ? 'complete' : 'partial',
      captureSource: 'api',
      model: clean(entry?.display_model) || clean(entry?.user_selected_model),
      createdAt: timestampOf(entry),
      updatedAt: clean(entry?.entry_updated_datetime) || clean(entry?.updated_datetime) || timestampOf(entry),
      sources
    });
  }

  const turns = [...turnMap.values()].map((turn, index) => ({ ...turn, index: index + 1 }));

  const firstEntry = entries[0] || {};
  const lastEntry = entries[entries.length - 1] || {};
  const firstTurn = turns[0] || {};
  const incognito =
    entries.some((entry) => entry?.privacy_state === 'INCOGNITO') ||
    payload?.privacy_state === 'INCOGNITO';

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
    isIncognito: incognito,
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
