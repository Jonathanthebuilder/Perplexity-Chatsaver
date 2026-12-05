import { fetchThread as fetchPerplexityThread } from '../core/api.js';
import { normalizeThread as normalizePerplexityThread } from '../core/normalize.js';
import { extractDomThread as extractPerplexityDomThread } from '../content/dom-extractor.js';

const PERPLEXITY_HOSTS = new Set(['www.perplexity.ai', 'perplexity.ai']);

export function parsePerplexityRoute(urlValue) {
  let parsed;
  try {
    parsed = new URL(String(urlValue || ''));
  } catch {
    return null;
  }

  if (!PERPLEXITY_HOSTS.has(parsed.hostname)) {
    return null;
  }

  const match = parsed.pathname.match(/^\/session\/([^/?#]+)/);
  const threadId = match ? match[1] : null;
  return {
    platform: 'perplexity',
    threadId,
    externalId: threadId,
    activeResponseId: null,
    url: parsed.href
  };
}

export const perplexityAdapter = {
  id: 'perplexity',
  label: 'Perplexity',
  hosts: ['www.perplexity.ai', 'perplexity.ai'],
  parseRoute: parsePerplexityRoute,
  fetchThread(route, options = {}) {
    return fetchPerplexityThread(route.externalId || route.threadId, options);
  },
  normalizeThread(payload, route, { truncated = false } = {}) {
    return normalizePerplexityThread(payload, {
      threadId: route.threadId,
      url: route.url,
      truncated
    });
  },
  extractDomThread(route) {
    return extractPerplexityDomThread({
      threadId: route.threadId,
      url: route.url
    });
  }
};
