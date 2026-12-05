import { ApiError, parseRetryAfter } from '../core/api.js';
import { hashString } from '../core/hash.js';

const GROK_HOSTS = new Set(['grok.com', 'www.grok.com']);
const GROK_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GROK_PATH_RE = /^(?:\/[a-z]{2}(?:-[A-Za-z]{2,4})?)?\/(?:c|chat)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
const GROK_RID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const GROK_ASSETS_ORIGIN = 'https://assets.grok.com';
const BATCH_SIZE = 50;
const MAX_BATCHES = 20;

const GROK_RENDER_RE = /[ \t]*<grok:render\b([^>]*)>([\s\S]*?)<\/grok:render>/g;
const XAI_TAG_RE = /<xai:([\w-]+)\b[^>]*>[\s\S]*?<\/xai:\1>|<\/?xai:[\w-]+[^>]*>/g;

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function records(value) {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function clean(value, limit = Infinity) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, limit);
}

function isWebUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function parseTimestampMs(value) {
  if (typeof value !== 'string' || !value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function attribute(attributes, name) {
  const match = String(attributes || '').match(new RegExp(`\\b${name}="([^"]*)"`));
  return match ? match[1] : '';
}

function assetUrl(path) {
  const value = clean(path);
  if (!value) return null;
  try {
    const url = new URL(value.replace(/^\/+/, ''), `${GROK_ASSETS_ORIGIN}/`);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export function parseGrokRoute(urlValue) {
  let parsed;
  try {
    parsed = new URL(String(urlValue || ''));
  } catch {
    return null;
  }

  if (!GROK_HOSTS.has(parsed.hostname)) {
    return null;
  }

  const match = parsed.pathname.match(GROK_PATH_RE);
  const candidate = match?.[1] || '';
  const externalId = candidate && GROK_UUID_RE.test(candidate) ? candidate : null;
  const ridParam = parsed.searchParams.get('rid');
  const activeResponseId = ridParam && GROK_RID_RE.test(ridParam) ? ridParam : null;

  return {
    platform: 'grok',
    threadId: externalId ? `grok:${externalId}` : null,
    externalId,
    activeResponseId,
    url: parsed.href
  };
}

function partialResult(responseNodes, responses, status, code, retryAfterMs = 0) {
  return {
    json: { responseNodes, responses },
    entries: responses,
    truncated: true,
    failed: true,
    status,
    code,
    retryAfterMs
  };
}

export async function fetchGrokThread(conversationId, { fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new ApiError(0, 'network', 'fetch is unavailable');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let nodesResponse;
    try {
      nodesResponse = await fetchImpl(
        `/rest/app-chat/conversations/${encodeURIComponent(conversationId)}/response-node?includeThreads=true`,
        {
          credentials: 'include',
          signal: controller.signal,
          headers: { Accept: 'application/json' }
        }
      );
    } catch (error) {
      if (error?.name === 'AbortError') throw new ApiError(0, 'timeout', 'Request timed out');
      throw new ApiError(0, 'network', error?.message || 'Network error');
    }

    if (!nodesResponse.ok) {
      const retryAfterMs = parseRetryAfter(nodesResponse.headers?.get?.('Retry-After'));
      const code = nodesResponse.status === 429 ? 'rate-limited' : 'http';
      throw new ApiError(nodesResponse.status, code, `HTTP ${nodesResponse.status}`, retryAfterMs);
    }

    let nodesData;
    try {
      nodesData = await nodesResponse.json();
    } catch {
      throw new ApiError(nodesResponse.status, 'invalid-json', 'Invalid JSON response');
    }

    if (!isRecord(nodesData) || !Array.isArray(nodesData.responseNodes)) {
      throw new ApiError(nodesResponse.status, 'invalid-json', 'Unexpected Grok response-node format');
    }

    const responseNodes = nodesData.responseNodes;
    const allIds = [
      ...new Set(
        records(responseNodes)
          .map((node) => (typeof node.responseId === 'string' ? node.responseId.trim() : ''))
          .filter(Boolean)
      )
    ];

    if (!allIds.length) {
      return {
        json: { responseNodes, responses: [] },
        entries: [],
        truncated: false
      };
    }

    const maxNodes = BATCH_SIZE * MAX_BATCHES;
    let truncated = false;
    let targetIds = allIds;
    if (allIds.length > maxNodes) {
      targetIds = allIds.slice(0, maxNodes);
      truncated = true;
    }

    const responses = [];
    const loadPath = `/rest/app-chat/conversations/${encodeURIComponent(conversationId)}/load-responses`;

    for (let offset = 0; offset < targetIds.length; offset += BATCH_SIZE) {
      const batch = targetIds.slice(offset, offset + BATCH_SIZE);
      let loadResponse;
      try {
        loadResponse = await fetchImpl(loadPath, {
          method: 'POST',
          credentials: 'include',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({ responseIds: batch })
        });
      } catch (error) {
        const code = error?.name === 'AbortError' ? 'timeout' : 'network';
        if (responses.length > 0) {
          return partialResult(responseNodes, responses, 0, code, 0);
        }
        throw new ApiError(0, code, error?.message || (code === 'timeout' ? 'Request timed out' : 'Network error'));
      }

      if (!loadResponse.ok) {
        const retryAfterMs = parseRetryAfter(loadResponse.headers?.get?.('Retry-After'));
        const code = loadResponse.status === 429 ? 'rate-limited' : 'http';
        if (responses.length > 0) {
          return partialResult(responseNodes, responses, loadResponse.status, code, retryAfterMs);
        }
        throw new ApiError(loadResponse.status, code, `HTTP ${loadResponse.status}`, retryAfterMs);
      }

      let loadData;
      try {
        loadData = await loadResponse.json();
      } catch {
        if (responses.length > 0) {
          return partialResult(responseNodes, responses, loadResponse.status, 'invalid-json', 0);
        }
        throw new ApiError(loadResponse.status, 'invalid-json', 'Invalid JSON response');
      }

      if (!isRecord(loadData) || !Array.isArray(loadData.responses)) {
        if (responses.length > 0) {
          return partialResult(responseNodes, responses, loadResponse.status, 'invalid-json', 0);
        }
        throw new ApiError(loadResponse.status, 'invalid-json', 'Unexpected Grok load-responses format');
      }

      responses.push(...loadData.responses);
    }

    return {
      json: { responseNodes, responses },
      entries: responses,
      truncated
    };
  } finally {
    clearTimeout(timer);
  }
}

export function resolveActiveBranch(responses, activeResponseId = null) {
  const valid = records(responses);
  if (!valid.length) return [];

  const byId = new Map();
  for (const response of valid) {
    const id = clean(response.responseId);
    if (id) byId.set(id, response);
  }

  let currentId = activeResponseId && byId.has(activeResponseId) ? activeResponseId : '';

  if (!currentId) {
    const parents = new Set(valid.map((item) => clean(item.parentResponseId)).filter(Boolean));
    const leaves = valid.filter((item) => !parents.has(clean(item.responseId)));
    const candidates = (leaves.length ? leaves : valid).map((item, idx) => ({ item, idx }));
    candidates.sort((left, right) => {
      const diff = parseTimestampMs(left.item.createTime) - parseTimestampMs(right.item.createTime);
      return diff !== 0 ? diff : left.idx - right.idx;
    });
    currentId = clean(candidates[candidates.length - 1]?.item?.responseId);
  }

  const branch = [];
  const visited = new Set();
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const response = byId.get(currentId);
    if (!response) break;
    branch.push(response);
    currentId = clean(response.parentResponseId);
  }

  return branch.reverse();
}

function collectSearchMeta(response) {
  const metaByUrl = new Map();

  const addResults = (list) => {
    for (const item of records(list)) {
      const url = clean(item.url);
      if (!isWebUrl(url)) continue;
      const existing = metaByUrl.get(url);
      const title = clean(item.title, 300);
      const snippet = clean(item.snippet || item.preview || item.description, 800);
      const publishedAt = clean(item.publishedAt || item.date);
      if (!existing) {
        metaByUrl.set(url, {
          title: title || domainOf(url) || url,
          url,
          domain: domainOf(url),
          snippet,
          publishedAt,
          trustLevel: null
        });
      } else {
        if (!existing.title || existing.title === existing.url || existing.title === existing.domain) {
          if (title) existing.title = title;
        }
        if (!existing.snippet && snippet) existing.snippet = snippet;
        if (!existing.publishedAt && publishedAt) existing.publishedAt = publishedAt;
      }
    }
  };

  addResults(response.webSearchResults);
  addResults(response.citedWebSearchResults);

  for (const step of records(response.steps)) {
    addResults(step.webSearchResults);
    for (const usage of records(step.toolUsageResults)) {
      const results = isRecord(usage.webSearchResults)
        ? usage.webSearchResults.results
        : usage.webSearchResults;
      addResults(results);
    }
  }

  return metaByUrl;
}

function collectCitationCards(response) {
  const cards = new Map();
  const rawCards = Array.isArray(response.cardAttachmentsJson) ? response.cardAttachmentsJson : [];
  for (const entry of rawCards) {
    try {
      const card = typeof entry === 'string' ? JSON.parse(entry) : entry;
      if (isRecord(card) && clean(card.id) && isWebUrl(card.url)) {
        cards.set(clean(card.id), clean(card.url));
      }
    } catch {
      // Ignore malformed attachment JSON.
    }
  }
  return cards;
}

export function cleanGrokReply(response) {
  if (!isRecord(response)) {
    return { answerMarkdown: '', sources: [], citations: [] };
  }

  const cards = collectCitationCards(response);
  const searchMeta = collectSearchMeta(response);
  const sources = [];
  const sourceIndexByUrl = new Map();
  const citations = [];

  const registerSource = (url) => {
    if (!isWebUrl(url)) return null;
    if (sourceIndexByUrl.has(url)) {
      return sourceIndexByUrl.get(url);
    }
    const meta = searchMeta.get(url);
    const entry = meta
      ? { ...meta }
      : {
          title: domainOf(url) || url,
          url,
          domain: domainOf(url),
          snippet: '',
          publishedAt: '',
          trustLevel: null
        };
    sources.push(entry);
    const index = sources.length;
    sourceIndexByUrl.set(url, index);
    return index;
  };

  let text = typeof response.message === 'string' ? response.message : '';
  text = text
    .replace(GROK_RENDER_RE, (_match, attrs) => {
      if (attribute(attrs, 'type') !== 'render_inline_citation') return '';
      const url = cards.get(attribute(attrs, 'card_id'));
      if (!url) return '';
      const index = registerSource(url);
      const source = sources[index - 1];
      citations.push({
        index,
        url,
        title: source?.title || url
      });
      return ` [${index}](${url})`;
    })
    .replace(XAI_TAG_RE, '')
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd();

  for (const url of searchMeta.keys()) {
    registerSource(url);
  }

  const generatedImages = (Array.isArray(response.generatedImageUrls) ? response.generatedImageUrls : [])
    .map((path) => assetUrl(path))
    .filter(Boolean);

  if (generatedImages.length) {
    const imageLines = generatedImages.map((imgUrl) => `![Generated image](${imgUrl})`).join('\n\n');
    text = text ? `${text}\n\n${imageLines}` : imageLines;
  }

  return {
    answerMarkdown: text,
    sources,
    citations
  };
}

export function extractGrokThinking(response) {
  if (!isRecord(response)) return '';
  const trace = typeof response.thinkingTrace === 'string'
    ? response.thinkingTrace.replace(XAI_TAG_RE, '').trim()
    : '';
  if (trace) return trace;

  return records(response.steps)
    .filter((step) => {
      const tags = Array.isArray(step.tags) ? step.tags : [];
      return !tags.some((tag) => tag === 'tool_usage_card' || tag === 'raw_function_result');
    })
    .flatMap((step) => (Array.isArray(step.text) ? step.text : [step.text]))
    .map((chunk) => (typeof chunk === 'string' ? chunk.replace(XAI_TAG_RE, '').trim() : ''))
    .filter(Boolean)
    .join('\n\n');
}

export function formatGrokUserMessage(response) {
  if (!isRecord(response)) return '';
  const parts = [];

  for (const file of records(response.fileAttachmentsMetadata)) {
    const fileName = clean(file.fileName) || 'file';
    const mime = clean(file.fileMimeType);
    const url = mime.startsWith('image/') ? assetUrl(file.fileUri) : null;
    if (url) parts.push(`![${fileName}](${url})`);
    else parts.push(`[Attachment: ${fileName}]`);
  }

  for (const image of Array.isArray(response.imageAttachments) ? response.imageAttachments : []) {
    const url = isRecord(image) ? assetUrl(image.url ?? image.fileUri) : assetUrl(image);
    if (url) parts.push(`![image](${url})`);
  }

  const text = (typeof response.message === 'string' ? response.message : '')
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd();
  if (text) parts.push(text);

  return parts.join('\n\n');
}

function cleanPageTitle(rawTitle) {
  const cleaned = clean(rawTitle, 300).replace(/\s*[-–—|·]\s*Grok\s*$/i, '').trim();
  if (!cleaned || /^supergrok$/i.test(cleaned) || /^grok$/i.test(cleaned)) return '';
  return cleaned;
}

function mergeUniqueSources(list) {
  const seen = new Set();
  const result = [];
  for (const source of list) {
    if (!source?.url || seen.has(source.url)) continue;
    seen.add(source.url);
    result.push(source);
  }
  return result;
}

function mergeUniqueCitations(list) {
  const seen = new Set();
  const result = [];
  for (const citation of list) {
    const key = `${citation?.url || ''}|${citation?.index ?? ''}`;
    if (!citation?.url || seen.has(key)) continue;
    seen.add(key);
    result.push(citation);
  }
  return result;
}

export function normalizeGrokThread(
  payload,
  { threadId = '', externalId = '', activeResponseId = null, url = '', title: pageTitle = '', truncated = false } = {}
) {
  const branch = resolveActiveBranch(payload?.responses || [], activeResponseId);
  const rawTurns = [];

  for (const response of branch) {
    const sender = clean(response.sender).toLowerCase();
    const isUser = sender === 'human' || sender === 'user';
    if (isUser) {
      rawTurns.push({ human: response, assistants: [] });
    } else {
      if (!rawTurns.length) {
        rawTurns.push({ human: null, assistants: [] });
      }
      rawTurns[rawTurns.length - 1].assistants.push(response);
    }
  }

  const turns = [];
  for (let index = 0; index < rawTurns.length; index += 1) {
    const { human, assistants } = rawTurns[index];
    const query = human ? formatGrokUserMessage(human) : '';
    const cleanedReplies = assistants.map((assistant) => cleanGrokReply(assistant));
    const answerMarkdown = cleanedReplies
      .map((item) => item.answerMarkdown)
      .filter(Boolean)
      .join('\n\n');
    const thinkingMarkdown = assistants
      .map((assistant) => extractGrokThinking(assistant))
      .filter(Boolean)
      .join('\n\n');

    if (!query && !answerMarkdown && !thinkingMarkdown) continue;

    const lastAssistant = assistants[assistants.length - 1] || null;
    const anyPartial = assistants.some((assistant) => assistant.partial === true);
    const hasCompleteAnswer = Boolean(lastAssistant && answerMarkdown && !anyPartial);

    const id =
      clean(lastAssistant?.responseId) ||
      clean(human?.responseId) ||
      hashString(`${query}|${clean(human?.createTime)}|${index}`);

    const model =
      clean(lastAssistant?.model) ||
      clean(lastAssistant?.modelName) ||
      clean(human?.model) ||
      '';

    const createdAt = clean(human?.createTime) || clean(assistants[0]?.createTime);
    const updatedAt = clean(lastAssistant?.createTime) || createdAt;
    const sources = mergeUniqueSources(cleanedReplies.flatMap((item) => item.sources));
    const citations = mergeUniqueCitations(cleanedReplies.flatMap((item) => item.citations));

    turns.push({
      id,
      anchor: id,
      index: turns.length + 1,
      query,
      answerMarkdown,
      thinkingMarkdown,
      status: hasCompleteAnswer ? 'COMPLETED' : (lastAssistant ? 'STREAMING' : 'PENDING'),
      completeness: hasCompleteAnswer ? 'complete' : 'partial',
      answerType: answerMarkdown ? 'answer' : 'partial',
      isPlan: false,
      planOnly: false,
      captureSource: 'api',
      model,
      createdAt,
      updatedAt,
      sources,
      citations
    });
  }

  const firstTurn = turns[0] || {};
  const lastTurn = turns[turns.length - 1] || {};
  const resolvedExternalId = clean(externalId) || (threadId.startsWith('grok:') ? threadId.slice(5) : '');
  const resolvedThreadId = clean(threadId) || (resolvedExternalId ? `grok:${resolvedExternalId}` : '');
  const resolvedTitle =
    cleanPageTitle(pageTitle) ||
    clean(payload?.title, 300) ||
    clean(firstTurn.query, 300) ||
    'Untitled conversation';

  return {
    schemaVersion: 1,
    id: resolvedThreadId,
    externalId: resolvedExternalId,
    platform: 'grok',
    title: resolvedTitle,
    url: url || (resolvedExternalId ? `https://grok.com/c/${resolvedExternalId}` : ''),
    isIncognito: false,
    privacyState: 'normal',
    model: firstTurn.model || lastTurn.model || '',
    mode: '',
    createdAt: firstTurn.createdAt || '',
    updatedAt: lastTurn.updatedAt || firstTurn.createdAt || '',
    expiresAt: '',
    threadStatus: '',
    captureSource: 'api',
    lastSyncedAt: new Date().toISOString(),
    truncated: Boolean(truncated),
    turns
  };
}

function visibleText(element) {
  return String(element?.innerText || element?.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

function stripGrokChrome(text) {
  return String(text || '')
    .replace(/^(?:Copy|Collapse|Wrap|Run|Share|Regenerate|Edit|Like|Dislike|More)\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractNodeMarkdown(root) {
  const clone = root.cloneNode(true);
  for (const codeBlock of clone.querySelectorAll('div[data-testid="code-block"]')) {
    const pre = codeBlock.querySelector('pre code, pre');
    let lang = '';
    const langMatch = (pre?.className || '').match(/language-([A-Za-z0-9_+-]+)/);
    if (langMatch) {
      lang = langMatch[1];
    } else {
      const headerSpan = codeBlock.querySelector('span');
      const candidate = visibleText(headerSpan);
      if (candidate && candidate.length <= 24 && !/\s/.test(candidate)) {
        lang = candidate;
      }
    }
    let codeText = pre ? (pre.innerText || pre.textContent || '') : visibleText(codeBlock);
    if (!pre && lang && codeText.startsWith(lang)) {
      codeText = codeText.slice(lang.length);
    }
    codeText = codeText.replace(/^(?:Collapse|Run|Copy|Wrap)+/i, '').trim();
    const replacement = document.createElement('pre');
    replacement.textContent = `\n\`\`\`${lang}\n${codeText}\n\`\`\`\n`;
    codeBlock.replaceWith(replacement);
  }
  return stripGrokChrome(visibleText(clone));
}

function grokSourcesFrom(root) {
  const seen = new Set();
  const sources = [];
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.href;
    if (!isWebUrl(href) || seen.has(href)) continue;
    seen.add(href);
    const domain = domainOf(href);
    sources.push({
      title: visibleText(anchor) || domain || href,
      url: href,
      domain,
      snippet: '',
      publishedAt: '',
      trustLevel: null
    });
  }
  return sources;
}

function isUserDomNode(node) {
  if (!node) return false;
  if (node.matches?.('.items-end')) return true;
  const cls = typeof node.className === 'string' ? node.className : '';
  if (cls.includes('items-end')) return true;
  if (node.querySelector?.('.items-end') && !node.querySelector?.('.response-content-markdown')) return true;
  return false;
}

export function extractGrokDomThread({ threadId, externalId = '', url = '' } = {}) {
  const scope = document.querySelector('main') || document.body;
  if (!scope) return null;

  let nodes = [...scope.querySelectorAll('div[id^="response-"]')];
  if (!nodes.length) {
    nodes = [...scope.querySelectorAll('div.message-bubble')];
  }
  if (!nodes.length) return null;

  const items = [];
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const isUser = isUserDomNode(node);
    const contentEl = node.querySelector('.response-content-markdown') || node;
    const text = isUser ? stripGrokChrome(visibleText(contentEl)) : extractNodeMarkdown(contentEl);
    if (!text) continue;
    items.push({
      role: isUser ? 'user' : 'assistant',
      text,
      sources: isUser ? [] : grokSourcesFrom(contentEl),
      id: clean(node.id)
    });
  }

  if (!items.length) return null;

  const turns = [];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.role === 'user') {
      turns.push({
        id: item.id || hashString(`${item.text}|${index}`),
        anchor: item.id || hashString(`${item.text}|${index}`),
        index: turns.length + 1,
        query: item.text,
        answerMarkdown: '',
        thinkingMarkdown: '',
        status: 'DOM_FALLBACK',
        completeness: 'partial',
        captureSource: 'dom',
        model: '',
        createdAt: '',
        updatedAt: '',
        sources: [],
        citations: []
      });
      continue;
    }

    if (!turns.length || turns[turns.length - 1].answerMarkdown) {
      turns.push({
        id: item.id || hashString(`${item.text.slice(0, 80)}|${index}`),
        anchor: item.id || hashString(`${item.text.slice(0, 80)}|${index}`),
        index: turns.length + 1,
        query: '',
        answerMarkdown: item.text,
        thinkingMarkdown: '',
        status: 'DOM_FALLBACK',
        completeness: 'partial',
        captureSource: 'dom',
        model: '',
        createdAt: '',
        updatedAt: '',
        sources: item.sources,
        citations: []
      });
    } else {
      const current = turns[turns.length - 1];
      current.answerMarkdown = item.text;
      current.sources = item.sources;
      const anchor = item.id || hashString(`${current.query}|${item.text.slice(0, 80)}|${turns.length - 1}`);
      current.id = anchor;
      current.anchor = anchor;
    }
  }

  const validTurns = turns.filter((turn) => turn.query || turn.answerMarkdown);
  if (!validTurns.length) return null;

  const resolvedExternalId = clean(externalId) || (threadId?.startsWith('grok:') ? threadId.slice(5) : '');
  const resolvedTitle = cleanPageTitle(document.title) || validTurns[0].query.slice(0, 80) || 'Untitled conversation';

  return {
    schemaVersion: 1,
    id: threadId,
    externalId: resolvedExternalId,
    platform: 'grok',
    title: resolvedTitle,
    url,
    isIncognito: false,
    privacyState: resolvedExternalId ? 'normal' : 'unknown',
    model: '',
    mode: '',
    createdAt: '',
    updatedAt: new Date().toISOString(),
    expiresAt: '',
    threadStatus: '',
    captureSource: 'dom',
    lastSyncedAt: new Date().toISOString(),
    truncated: true,
    turns: validTurns
  };
}

export const grokAdapter = {
  id: 'grok',
  label: 'SuperGrok',
  hosts: ['grok.com', 'www.grok.com'],
  parseRoute: parseGrokRoute,
  fetchThread(route, options = {}) {
    return fetchGrokThread(route.externalId, options);
  },
  normalizeThread(payload, route, { truncated = false, title = '' } = {}) {
    return normalizeGrokThread(payload, {
      threadId: route.threadId,
      externalId: route.externalId,
      activeResponseId: route.activeResponseId,
      url: route.url,
      title,
      truncated
    });
  },
  extractDomThread(route) {
    return extractGrokDomThread({
      threadId: route.threadId,
      externalId: route.externalId,
      url: route.url
    });
  }
};
