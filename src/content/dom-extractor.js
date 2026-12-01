import { hashString } from '../core/hash.js';

function visibleText(element) {
  return String(element?.innerText || '')
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

function topOf(element) {
  return element.getBoundingClientRect().top + window.scrollY;
}

function isIncognitoPage() {
  return /you[’']re incognito/i.test(document.body?.innerText || '');
}

function findAnswerRoot(button) {
  let node = button?.parentElement;
  for (let depth = 0; depth < 10 && node; depth += 1) {
    if (node.querySelector('div[data-message-bubble="right"]')) return null;
    const hasContent = node.querySelector('p, pre, ul, ol, blockquote, table');
    const text = visibleText(node);
    if (hasContent && text.length >= 20) return node;
    node = node.parentElement;
  }
  return null;
}

function stripChrome(text) {
  return text
    .replace(/^(?:Copy|Share|Helpful|Not helpful|More actions|Fork|Edit query|Copy query)\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sourcesFrom(root) {
  const seen = new Set();
  const sources = [];
  for (const anchor of root.querySelectorAll('a[href]')) {
    const url = anchor.href;
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    let domain = '';
    try {
      domain = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      // Ignore malformed anchors.
    }
    sources.push({
      title: visibleText(anchor) || domain || url,
      url,
      domain,
      snippet: '',
      publishedAt: '',
      trustLevel: null
    });
  }
  return sources;
}

export function extractDomThread({ threadId, url }) {
  const queryNodes = [...document.querySelectorAll('div[data-message-bubble="right"]')]
    .map((element) => ({ element, top: topOf(element), text: visibleText(element) }))
    .filter((item) => item.text)
    .sort((left, right) => left.top - right.top);

  const answerNodes = [...document.querySelectorAll('button[aria-label="Copy"]')]
    .map((button) => {
      const root = findAnswerRoot(button);
      if (!root) return null;
      const text = stripChrome(visibleText(root));
      if (!text) return null;
      return { root, top: topOf(root), text };
    })
    .filter(Boolean)
    .sort((left, right) => left.top - right.top);

  if (!queryNodes.length || !answerNodes.length) return null;

  const turns = [];
  for (let index = 0; index < queryNodes.length; index += 1) {
    const query = queryNodes[index];
    const nextTop = queryNodes[index + 1]?.top ?? Number.POSITIVE_INFINITY;
    let answer = answerNodes.find((item) => item.top >= query.top - 4 && item.top < nextTop - 4);
    if (!answer) answer = answerNodes[index];
    if (!answer) continue;

    turns.push({
      id: hashString(`${query.text}|${answer.text.slice(0, 80)}|${index}`),
      anchor: hashString(`${query.text}|${answer.text.slice(0, 80)}|${index}`),
      index: turns.length + 1,
      query: query.text,
      answerMarkdown: answer.text,
      status: 'DOM_FALLBACK',
      completeness: 'partial',
      captureSource: 'dom',
      model: '',
      createdAt: '',
      updatedAt: '',
      sources: sourcesFrom(answer.root),
      citations: []
    });
  }

  if (!turns.length) return null;

  const incognito = isIncognitoPage();
  return {
    schemaVersion: 1,
    id: threadId,
    platform: 'perplexity',
    title: turns[0].query.slice(0, 80),
    url,
    isIncognito: incognito,
    privacyState: incognito ? 'incognito' : 'unknown',
    model: '',
    mode: '',
    createdAt: '',
    updatedAt: new Date().toISOString(),
    expiresAt: '',
    threadStatus: '',
    captureSource: 'dom',
    lastSyncedAt: new Date().toISOString(),
    truncated: true,
    turns
  };
}
