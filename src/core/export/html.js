import { GENERATOR, platformLabel } from '../constants.js';
import { escapeHtml } from '../html-escape.js';

function safeUrl(value) {
  const url = String(value || '');
  return /^https?:\/\//i.test(url) ? url : '#';
}

function plainRenderer(markdown) {
  return `<pre class="plain">${escapeHtml(markdown || '')}</pre>`;
}

function renderSources(turn, includeSnippets) {
  const sources = turn.sources || [];
  if (!sources.length) return '';
  const items = sources
    .map((source) => {
      const url = safeUrl(source.url);
      const domain = source.domain ? ` <span class="domain">${escapeHtml(source.domain)}</span>` : '';
      const snippet = includeSnippets && source.snippet ? `<div class="snippet">${escapeHtml(source.snippet)}</div>` : '';
      return `<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
        source.title || source.url
      )}</a>${domain}${snippet}</li>`;
    })
    .join('');
  return `<section class="sources"><h3>Sources</h3><ol>${items}</ol></section>`;
}

function renderThinking(turn, renderMarkdown, includeThinking) {
  if (includeThinking === false || !turn.thinkingMarkdown) return '';
  return `<details class="thinking"><summary>Thinking</summary><div class="thinking-body">${renderMarkdown(
    turn.thinkingMarkdown
  )}</div></details>`;
}

const STYLE = `
:root {
  color-scheme: light dark;
  --bg: #f6f5f1;
  --paper: #ffffff;
  --ink: #17171c;
  --muted: #6b6b76;
  --line: #e4e2dc;
  --accent: #5b5bd6;
  --accent-soft: #ececfb;
  --code-bg: #f2f1ec;
  --shadow: 0 18px 60px rgba(28, 27, 24, 0.08);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #101014;
    --paper: #17171d;
    --ink: #f0efe9;
    --muted: #a3a2ad;
    --line: #2b2b34;
    --accent: #a5a5ff;
    --accent-soft: #24243a;
    --code-bg: #202029;
    --shadow: 0 18px 60px rgba(0, 0, 0, 0.35);
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  line-height: 1.72;
}
.page { max-width: 880px; margin: 0 auto; padding: 48px 24px 72px; }
header { margin-bottom: 34px; }
.kicker { color: var(--accent); font-size: 12px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; }
h1 { font-size: clamp(28px, 5vw, 46px); line-height: 1.16; letter-spacing: -0.02em; margin: 12px 0 16px; }
h2 { font-size: 24px; line-height: 1.3; margin: 0 0 8px; }
h3 { font-size: 15px; margin: 24px 0 8px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; }
.meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; color: var(--muted); font-size: 13px; }
.badge { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 4px 10px; background: var(--accent-soft); color: var(--accent); font-weight: 650; }
.badge.incognito::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.turn { background: var(--paper); border: 1px solid var(--line); border-radius: 18px; padding: 24px; margin: 18px 0; box-shadow: var(--shadow); }
.turn-head { display: flex; justify-content: space-between; gap: 16px; color: var(--muted); font-size: 12px; margin-bottom: 20px; }
.turn-head strong { color: var(--ink); letter-spacing: 0.04em; text-transform: uppercase; }
.question { border-left: 3px solid var(--accent); padding: 2px 0 2px 16px; margin-bottom: 22px; }
.label { display: block; color: var(--muted); font-size: 11px; font-weight: 700; letter-spacing: 0.12em; margin-bottom: 4px; }
.question p { margin: 0; font-weight: 600; }
.thinking { margin: 0 0 18px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--code-bg); }
.thinking summary { cursor: pointer; font-size: 12px; font-weight: 700; color: var(--muted); letter-spacing: 0.06em; text-transform: uppercase; }
.thinking-body { margin-top: 10px; font-size: 0.94em; color: var(--muted); overflow-wrap: anywhere; }
.answer { overflow-wrap: anywhere; }
.answer p:first-child, .thinking-body p:first-child { margin-top: 0; }
.answer p:last-child, .thinking-body p:last-child { margin-bottom: 0; }
.answer code, .thinking-body code { background: var(--code-bg); border-radius: 5px; padding: 2px 5px; font-size: 0.92em; }
.answer pre, .thinking-body pre { background: var(--code-bg); border-radius: 12px; padding: 16px; overflow-x: auto; }
.answer pre code, .thinking-body pre code { background: transparent; padding: 0; }
.answer blockquote { border-left: 3px solid var(--line); margin-left: 0; padding-left: 16px; color: var(--muted); }
.answer table { border-collapse: collapse; width: 100%; }
.answer th, .answer td { border: 1px solid var(--line); padding: 8px 10px; text-align: left; }
.plain { white-space: pre-wrap; overflow-wrap: anywhere; }
.sources ol { margin: 0; padding-left: 22px; }
.sources li { margin: 6px 0; }
.sources a { color: var(--accent); text-decoration: none; }
.sources a:hover { text-decoration: underline; }
.domain { color: var(--muted); font-size: 12px; }
footer { color: var(--muted); font-size: 12px; margin-top: 40px; text-align: center; }
@media print {
  body { background: #fff; }
  .turn { box-shadow: none; break-inside: avoid; }
  .page { max-width: none; padding: 0; }
}
`;

export function threadToHtml(
  thread,
  { renderMarkdown = plainRenderer, includeSources = true, includeSnippets = false, includeThinking = true } = {}
) {
  const title = thread.title || 'AI conversation';
  const platform = platformLabel(thread.platform || 'perplexity');
  const mode = thread.isIncognito ? 'Incognito' : 'Normal';
  const meta = [
    `<span class="badge">${escapeHtml(platform)}</span>`,
    `<span class="badge${thread.isIncognito ? ' incognito' : ''}">${escapeHtml(mode)}</span>`,
    thread.model ? `<span>${escapeHtml(thread.model)}</span>` : '',
    thread.createdAt ? `<span>${escapeHtml(thread.createdAt)}</span>` : '',
    thread.url ? `<span>${escapeHtml(thread.url)}</span>` : ''
  ]
    .filter(Boolean)
    .join('');

  const turns = (thread.turns || [])
    .map((turn, index) => {
      const answer = turn.answerMarkdown
        ? renderMarkdown(turn.answerMarkdown)
        : '<p class="muted">No answer captured.</p>';
      return `
        <section class="turn">
          <div class="turn-head">
            <strong>Turn ${index + 1}</strong>
            <time>${escapeHtml(turn.createdAt || '')}</time>
          </div>
          <div class="question">
            <span class="label">Question</span>
            <p>${escapeHtml(turn.query || 'No question captured.')}</p>
          </div>
          ${renderThinking(turn, renderMarkdown, includeThinking)}
          <div class="answer">
            <span class="label">Answer</span>
            ${answer}
          </div>
          ${includeSources ? renderSources(turn, includeSnippets) : ''}
        </section>`;
    })
    .join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="generator" content="${escapeHtml(GENERATOR)}">
  <title>${escapeHtml(title)}</title>
  <style>${STYLE}</style>
</head>
<body>
  <main class="page">
    <header>
      <div class="kicker">${escapeHtml(GENERATOR)}</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">${meta}</div>
    </header>
    ${turns}
    <footer>Exported by ${escapeHtml(GENERATOR)} · ${escapeHtml(new Date().toISOString())}</footer>
  </main>
</body>
</html>`;
}
