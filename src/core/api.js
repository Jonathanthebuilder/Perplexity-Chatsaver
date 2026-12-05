const BASE_PARAMS = {
  with_parent_info: 'true',
  with_schematized_response: 'true',
  source: 'default',
  from_first: 'false',
  with_first_entry: 'true',
  with_latest_entry: 'false'
};

const MAX_PAGES = 5;
const PAGE_SIZE = 100;

export class ApiError extends Error {
  constructor(status, code, message, retryAfterMs = 0) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

export function classifyApiError(error) {
  if (!(error instanceof ApiError)) return 'unknown';
  if (error.code === 'timeout') return 'timeout';
  if (error.code === 'invalid-json') return 'invalid-json';
  if (error.code === 'network') return 'network';
  if (error.status === 401 || error.status === 403) return 'auth';
  if (error.status === 404 || error.status === 410) return 'expired';
  if (error.status === 429) return 'rate-limited';
  return 'http';
}

export function parseRetryAfter(value) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return 0;
}

export async function fetchThread(threadId, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new ApiError(0, 'network', 'fetch is unavailable');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const entries = [];
  let payload = null;
  let truncated = false;

  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const params = new URLSearchParams(BASE_PARAMS);
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(entries.length));

      let response;
      try {
        response = await fetchImpl(`/rest/thread/${encodeURIComponent(threadId)}?${params.toString()}`, {
          credentials: 'include',
          signal: controller.signal,
          headers: { Accept: 'application/json' }
        });
      } catch (error) {
        if (error?.name === 'AbortError') {
          if (entries.length > 0) {
            return { json: { ...(payload || {}), entries }, entries, truncated: true, failed: true, status: 0, code: 'timeout', retryAfterMs: 0 };
          }
          throw new ApiError(0, 'timeout', 'Request timed out');
        }
        if (entries.length > 0) {
          return { json: { ...(payload || {}), entries }, entries, truncated: true, failed: true, status: 0, code: 'network', retryAfterMs: 0 };
        }
        throw new ApiError(0, 'network', error?.message || 'Network error');
      }

      if (!response.ok) {
        const retryAfterMs = parseRetryAfter(response.headers?.get?.('Retry-After'));
        if (entries.length > 0) {
          return {
            json: { ...(payload || {}), entries },
            entries,
            truncated: true,
            failed: true,
            status: response.status,
            code: response.status === 429 ? 'rate-limited' : 'http',
            retryAfterMs
          };
        }
        const code = response.status === 429 ? 'rate-limited' : 'http';
        throw new ApiError(response.status, code, `HTTP ${response.status}`, retryAfterMs);
      }

      let data;
      try {
        data = await response.json();
      } catch {
        if (entries.length > 0) {
          return { json: { ...(payload || {}), entries }, entries, truncated: true, failed: true, status: response.status, code: 'invalid-json', retryAfterMs: 0 };
        }
        throw new ApiError(response.status, 'invalid-json', 'Invalid JSON response');
      }

      payload = data;
      const pageEntries = Array.isArray(data?.entries) ? data.entries : [];
      entries.push(...pageEntries);

      if (!data?.has_next_page || pageEntries.length === 0) break;
      if (page === MAX_PAGES - 1) truncated = true;
    }

    return {
      json: { ...(payload || {}), entries },
      entries,
      truncated
    };
  } finally {
    clearTimeout(timer);
  }
}
