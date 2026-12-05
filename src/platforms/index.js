import { grokAdapter } from './grok.js';
import { perplexityAdapter } from './perplexity.js';

export const PLATFORMS = [perplexityAdapter, grokAdapter];

const ADAPTER_BY_ID = new Map(PLATFORMS.map((adapter) => [adapter.id, adapter]));

export function getPlatformAdapter(platformId) {
  return ADAPTER_BY_ID.get(platformId) || perplexityAdapter;
}

export function parsePlatformRoute(urlValue) {
  let parsed;
  try {
    parsed = new URL(String(urlValue || ''));
  } catch {
    return {
      platform: null,
      threadId: null,
      externalId: null,
      activeResponseId: null,
      url: String(urlValue || '')
    };
  }

  for (const adapter of PLATFORMS) {
    const route = adapter.parseRoute(parsed.href);
    if (route) return route;
  }

  return {
    platform: null,
    threadId: null,
    externalId: null,
    activeResponseId: null,
    url: parsed.href
  };
}

export function isSupportedPlatformUrl(urlValue) {
  return Boolean(parsePlatformRoute(urlValue).platform);
}
