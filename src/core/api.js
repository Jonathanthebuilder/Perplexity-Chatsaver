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
  constructor(status, code, message) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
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
        if (error?.name === 'AbortError') throw new ApiError(0, 'timeout', 'Request timed out');
        throw new ApiError(0, 'network', error?.message || 'Network error');
      }

      if (!response.ok) {
        throw new ApiError(response.status, 'http', `HTTP ${response.status}`);
      }

      let data;
      try {
        data = await response.json();
      } catch {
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
