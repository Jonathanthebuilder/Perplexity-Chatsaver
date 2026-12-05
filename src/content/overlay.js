import overlayCss from '../assets/overlay.css';
import { GENERATOR, STORAGE } from '../core/constants.js';
import { threadToMarkdown } from '../core/export/markdown.js';
import { escapeHtml } from '../core/html-escape.js';

function statusLabel(status, thread) {
  const count = thread?.turns?.length || status.turnCount || 0;
  switch (status.state) {
    case 'saving':
      return '保存中…';
    case 'saved':
      return `已保存 ${count} 轮`;
    case 'fallback':
      return `已保存 ${count} 轮（页面）`;
    case 'paused':
      return '未保存';
    case 'error':
      return '保存失败';
    default:
      return GENERATOR;
  }
}

function expiryLabel(expiresAt) {
  if (!expiresAt) return '';
  const timestamp = new Date(expiresAt).getTime();
  if (!Number.isFinite(timestamp)) return '';
  const remaining = timestamp - Date.now();
  if (remaining <= 0) return '服务端已过期 · 本地副本仍保留';
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  return `服务端约 ${hours}h ${minutes}m 后过期 · 本地已保存`;
}

function preview(markdown) {
  const raw = String(markdown || '').trim();
  if (!raw) return '';
  return raw
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/[#>*_`~[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

export class Overlay {
  constructor({ settings }) {
    this.settings = settings;
    this.visible = false;
    this.collapsed = true;
    this.thread = null;
    this.threadId = '';
    this.status = { state: 'idle' };
    this.callbacks = {};
    this.toastTimer = null;

    this.host = document.createElement('div');
    this.host.id = 'ppm-overlay-host';

    this.shadow = this.host.attachShadow({ mode: 'open' });
    if (typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(overlayCss);
      this.shadow.adoptedStyleSheets = [sheet];
    } else {
      const style = document.createElement('style');
      style.textContent = overlayCss;
      this.shadow.append(style);
    }

    const root = document.createElement('div');
    root.className = 'ppm-root';
    root.innerHTML = `
      <div class="ppm-pill" role="button" tabindex="0" data-action="toggle" aria-label="${GENERATOR} 保存状态">
        <span class="ppm-dot"></span>
        <span class="ppm-pill-text">${GENERATOR}</span>
        <span class="ppm-pill-count"></span>
      </div>
      <div class="ppm-drawer" hidden>
        <div class="ppm-head">
          <div class="ppm-title-wrap">
            <div class="ppm-kicker">${GENERATOR}</div>
            <div class="ppm-title">当前会话</div>
            <div class="ppm-meta">
              <span class="ppm-badge" hidden>Incognito</span>
              <span class="ppm-expiry"></span>
            </div>
          </div>
          <button class="ppm-icon" data-action="close" aria-label="收起面板" type="button">×</button>
        </div>
        <div class="ppm-status" aria-live="polite">正在读取…</div>
        <div class="ppm-turns">
          <div class="ppm-empty">正在读取对话…</div>
        </div>
        <div class="ppm-actions">
          <button data-action="copy" type="button">复制 Markdown</button>
          <button data-action="export-md" type="button">MD</button>
          <button data-action="export-json" type="button">JSON</button>
          <button data-action="export-html" type="button">HTML</button>
        </div>
        <div class="ppm-actions secondary">
          <button data-action="save-now" type="button">立即保存</button>
          <button data-action="open-library" type="button">打开资料库</button>
        </div>
      </div>
      <div class="ppm-toast" role="status"></div>
    `;

    this.shadow.append(root);
    document.documentElement.appendChild(this.host);

    this.root = root;
    this.pill = root.querySelector('.ppm-pill');
    this.pillText = root.querySelector('.ppm-pill-text');
    this.pillCount = root.querySelector('.ppm-pill-count');
    this.drawer = root.querySelector('.ppm-drawer');
    this.title = root.querySelector('.ppm-title');
    this.badge = root.querySelector('.ppm-badge');
    this.expiry = root.querySelector('.ppm-expiry');
    this.statusText = root.querySelector('.ppm-status');
    this.turns = root.querySelector('.ppm-turns');
    this.toastEl = root.querySelector('.ppm-toast');

    this.root.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
      if (!target) return;
      this.handleAction(target.getAttribute('data-action'));
    });

    this.pill.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.handleAction('toggle');
      }
    });

    this.restoreState();
    this.applySettings();
  }

  bind(callbacks = {}) {
    this.callbacks = callbacks;
  }

  setSettings(settings) {
    this.settings = settings;
    this.applySettings();
    this.render();
  }

  applySettings() {
    const enabled = this.settings?.overlay?.enabled !== false;
    this.host.classList.toggle('ppm-visible', this.visible && enabled);
  }

  async restoreState() {
    try {
      const stored = (await chrome.storage.local.get(STORAGE.overlay))[STORAGE.overlay];
      if (stored && typeof stored.collapsed === 'boolean') {
        this.collapsed = stored.collapsed;
        this.render();
      }
    } catch {
      // UI state is non-critical.
    }
  }

  persistState() {
    try {
      chrome.storage.local.set({ [STORAGE.overlay]: { collapsed: this.collapsed } });
    } catch {
      // UI state is non-critical.
    }
  }

  showLoading(threadId) {
    this.visible = true;
    this.threadId = threadId;
    this.thread = null;
    this.status = { state: 'saving', message: '正在读取完整对话…' };
    this.applySettings();
    this.render();
  }

  hide() {
    this.visible = false;
    this.applySettings();
  }

  update(status) {
    this.status = status || { state: 'idle' };
    if (status?.thread) this.thread = status.thread;
    if (status?.threadId) this.threadId = status.threadId;
    this.visible = true;
    this.applySettings();
    this.render();
  }

  render() {
    if (!this.visible) return;
    const enabled = this.settings?.overlay?.enabled !== false;
    this.host.classList.toggle('ppm-visible', enabled);
    if (!enabled) return;

    const state = this.status.state || 'idle';
    this.pill.className = `ppm-pill ppm-state-${state}`;
    this.pillText.textContent = statusLabel(this.status, this.thread);
    this.pillCount.textContent = this.thread?.isIncognito
      ? 'Incognito'
      : (this.thread?.platform === 'grok' ? 'SuperGrok' : '');
    this.drawer.hidden = this.collapsed;

    this.title.textContent = this.thread?.title || '当前会话';
    if (this.thread?.isIncognito) {
      this.badge.hidden = false;
      this.badge.textContent = 'Incognito';
    } else if (this.thread?.platform === 'grok') {
      this.badge.hidden = false;
      this.badge.textContent = 'SuperGrok';
    } else {
      this.badge.hidden = true;
    }
    const expiry = expiryLabel(this.thread?.expiresAt);
    this.expiry.textContent = expiry || (this.thread?.captureSource === 'dom' ? '页面兜底模式' : '');
    this.statusText.textContent = this.status.message || statusLabel(this.status, this.thread);

    const turns = this.thread?.turns || [];
    if (!turns.length) {
      this.turns.innerHTML = `<div class="ppm-empty">${escapeHtml(this.status.message || '正在读取对话…')}</div>`;
      this.setActionsEnabled(false);
      return;
    }

    this.turns.innerHTML = turns
      .slice(-6)
      .map(
        (turn, index) => `
        <div class="ppm-turn">
          <div class="ppm-turn-index">Turn ${turns.length - Math.min(6, turns.length) + index + 1}</div>
          <div class="ppm-turn-q">${escapeHtml(turn.query || '（未捕获问题）')}</div>
          <div class="ppm-turn-a">${escapeHtml(preview(turn.answerMarkdown) || '（暂无回答）')}</div>
        </div>`
      )
      .join('');
    this.setActionsEnabled(true);
  }

  setActionsEnabled(enabled) {
    for (const button of this.root.querySelectorAll('button[data-action]')) {
      if (button.dataset.action === 'close' || button.dataset.action === 'save-now') continue;
      button.disabled = !enabled;
    }
  }

  handleAction(action) {
    if (action === 'toggle' || action === 'close') {
      this.collapsed = action === 'close' ? true : !this.collapsed;
      this.persistState();
      this.render();
      return;
    }

    if (action === 'save-now') {
      this.callbacks.onSaveNow?.();
      this.toast('正在保存…');
      return;
    }

    if (action === 'copy') {
      this.copyMarkdown();
      return;
    }

    if (action === 'export-md') return this.openLibrary('md');
    if (action === 'export-json') return this.openLibrary('json');
    if (action === 'export-html') return this.openLibrary('html');
    if (action === 'open-library') return this.openLibrary();
  }

  async copyMarkdown() {
    if (!this.thread) return;
    try {
      const options = {
        frontmatter: false,
        includeSources: this.settings?.export?.includeSources !== false,
        includeSnippets: Boolean(this.settings?.export?.includeSnippets),
        includeThinking: this.settings?.export?.includeThinking !== false
      };
      await navigator.clipboard.writeText(threadToMarkdown(this.thread, options));
      this.toast('已复制 Markdown');
    } catch {
      this.toast('复制失败，请打开资料库');
    }
  }

  openLibrary(exportFormat) {
    const threadId = this.thread?.id || this.threadId;
    chrome.runtime.sendMessage(
      { type: 'openLibrary', threadId, exportFormat },
      (response) => {
        if (chrome.runtime.lastError || !response?.ok) this.toast('打开资料库失败');
      }
    );
  }

  toast(text) {
    clearTimeout(this.toastTimer);
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1800);
  }
}
