import { platformLabel, STORAGE } from '../core/constants.js';
import { getSettings } from '../core/settings.js';
import { getIndex } from '../core/storage.js';

const els = {
  count: document.getElementById('count'),
  current: document.getElementById('current'),
  currentDot: document.getElementById('currentDot'),
  currentTitle: document.getElementById('currentTitle'),
  currentMeta: document.getElementById('currentMeta'),
  openCurrent: document.getElementById('openCurrent'),
  search: document.getElementById('search'),
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  openLibrary: document.getElementById('openLibrary'),
  exportAll: document.getElementById('exportAll'),
  captureIncognito: document.getElementById('captureIncognito'),
  captureNormal: document.getElementById('captureNormal'),
  autoSave: document.getElementById('autoSave'),
  overlayEnabled: document.getElementById('overlayEnabled'),
  retention: document.getElementById('retention'),
  incognitoWarning: document.getElementById('incognitoWarning')
};

let threads = [];
let settings = null;
let currentStatus = null;

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function applySettings() {
  if (!settings) return;
  els.captureIncognito.checked = settings.capture.incognito;
  els.captureNormal.checked = settings.capture.normal;
  els.autoSave.checked = settings.autoSave;
  els.overlayEnabled.checked = settings.overlay.enabled;
  els.retention.value = String(settings.retentionDays || 0);
}

function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(response || { ok: false });
    });
  });
}

async function updateSettings(patch) {
  try {
    const response = await sendMessage({ type: 'setSettings', patch });
    if (!response?.ok) throw new Error(response?.error || '保存失败');
    settings = response;
    applySettings();
  } catch (error) {
    console.error('[AI Chat Saver] settings update failed', error);
  }
}

function renderList(filter = '') {
  const query = filter.trim().toLowerCase();
  const visible = threads.filter((thread) => {
    if (!query) return true;
    return `${thread.title || ''} ${thread.preview || ''}`.toLowerCase().includes(query);
  });

  els.list.textContent = '';
  els.empty.textContent = threads.length
    ? '没有匹配的会话。'
    : '还没有保存的会话。打开 Perplexity 或 SuperGrok (grok.com) 聊天后会自动保存。';
  els.empty.classList.toggle('hidden', visible.length > 0);

  for (const thread of visible) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'item';

    const title = document.createElement('div');
    title.className = 'item-title';
    title.textContent = thread.title || 'Untitled conversation';
    button.append(title);

    const meta = document.createElement('div');
    meta.className = 'item-meta';
    const platformBadge = document.createElement('span');
    platformBadge.className = 'badge';
    platformBadge.textContent = platformLabel(thread.platform || 'perplexity');
    meta.append(platformBadge);
    if (thread.isIncognito) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'Incognito';
      meta.append(badge);
    }
    const turns = document.createElement('span');
    turns.textContent = `${thread.turnCount || 0} 轮`;
    meta.append(turns);

    const updated = document.createElement('span');
    updated.textContent = formatDate(thread.updatedAt);
    if (updated.textContent) meta.append(updated);

    button.append(meta);
    button.addEventListener('click', () => openThread(thread.id));
    els.list.append(button);
  }
}

function openThread(id) {
  const url = chrome.runtime.getURL(`library.html?thread=${encodeURIComponent(id)}`);
  chrome.tabs.create({ url });
  window.close();
}

function renderCurrent(status) {
  if (!status) {
    els.current.classList.add('hidden');
    return;
  }
  currentStatus = status;
  els.current.classList.remove('hidden');
  els.currentDot.className = `current-dot ${status.state || ''}`;
  els.currentTitle.textContent = status.title || `当前 ${platformLabel(status.platform || 'perplexity')} 会话`;
  const bits = [];
  if (status.platform) bits.push(platformLabel(status.platform));
  if (status.isIncognito) bits.push('Incognito');
  if (status.turnCount) bits.push(`${status.turnCount} 轮`);
  if (status.message) bits.push(status.message);
  els.currentMeta.textContent = bits.join(' · ');
}

async function loadCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { type: 'getPageStatus' }, (status) => {
      if (chrome.runtime.lastError) return;
      renderCurrent(status);
    });
  } catch {
    // The popup still works without a content-script status.
  }
}

function checkIncognitoAccess() {
  if (!chrome.extension?.isAllowedIncognitoAccess) return;
  chrome.extension.isAllowedIncognitoAccess((allowed) => {
    if (allowed) return;
    els.incognitoWarning.classList.remove('hidden');
    els.incognitoWarning.textContent =
      '若要在浏览器无痕窗口中使用，请在 chrome://extensions 的扩展详情里开启「在无痕模式下运行」。Perplexity 自身的 Incognito 模式不需要这个设置。';
  });
}

async function loadLibrary() {
  const index = await getIndex();
  threads = index.threads || [];
  els.count.textContent = String(threads.length);
  renderList(els.search.value);
}

async function init() {
  settings = await getSettings();
  applySettings();
  await loadLibrary();
  loadCurrentTab();
  checkIncognitoAccess();

  els.search.addEventListener('input', () => renderList(els.search.value));

  els.openLibrary.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('library.html') });
    window.close();
  });

  els.exportAll.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('library.html?exportAll=md') });
    window.close();
  });

  els.openCurrent.addEventListener('click', () => {
    if (currentStatus?.threadId) openThread(currentStatus.threadId);
  });

  els.captureIncognito.addEventListener('change', () =>
    updateSettings({ capture: { incognito: els.captureIncognito.checked } })
  );
  els.captureNormal.addEventListener('change', () =>
    updateSettings({ capture: { normal: els.captureNormal.checked } })
  );
  els.autoSave.addEventListener('change', () => updateSettings({ autoSave: els.autoSave.checked }));
  els.overlayEnabled.addEventListener('change', () =>
    updateSettings({ overlay: { enabled: els.overlayEnabled.checked } })
  );
  els.retention.addEventListener('change', () =>
    updateSettings({ retentionDays: Number(els.retention.value) })
  );

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STORAGE.index]) loadLibrary().catch(() => {});
  });
}

init().catch((error) => {
  console.error('[AI Chat Saver] popup failed', error);
});
