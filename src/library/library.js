import { platformLabel, STORAGE } from '../core/constants.js';
import { buildCombinedFilename, buildFilename } from '../core/export/filename.js';
import { threadToHtml } from '../core/export/html.js';
import { threadToJson, threadsToJson } from '../core/export/json.js';
import { threadToMarkdown, threadsToMarkdown } from '../core/export/markdown.js';
import { renderMarkdown } from '../core/markdown.js';
import { getSettings, saveSettings } from '../core/settings.js';
import { getAllThreads, getIndex, getThread } from '../core/storage.js';
import { validateBackup, importBackup } from '../core/backup.js';

const els = {
  count: document.getElementById('count'),
  search: document.getElementById('search'),
  platformFilters: document.getElementById('platformFilters'),
  filters: document.getElementById('filters'),
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  bulkBar: document.getElementById('bulkBar'),
  bulkCount: document.getElementById('bulkCount'),
  bulkExport: document.getElementById('bulkExport'),
  bulkDelete: document.getElementById('bulkDelete'),
  exportAllMd: document.getElementById('exportAllMd'),
  exportResearch: document.getElementById('exportResearch'),
  exportBackup: document.getElementById('exportBackup'),
  importBackup: document.getElementById('importBackup'),
  exportAllJson: document.getElementById('exportAllJson'),
  settingsButton: document.getElementById('settingsButton'),
  placeholder: document.getElementById('placeholder'),
  detail: document.getElementById('detail'),
  settingsPanel: document.getElementById('settingsPanel'),
  closeSettings: document.getElementById('closeSettings'),
  captureIncognito: document.getElementById('captureIncognito'),
  captureNormal: document.getElementById('captureNormal'),
  autoSave: document.getElementById('autoSave'),
  overlayEnabled: document.getElementById('overlayEnabled'),
  retention: document.getElementById('retention'),
  includeSources: document.getElementById('includeSources'),
  includeSnippets: document.getElementById('includeSnippets'),
  includeThinking: document.getElementById('includeThinking'),
  includeRaw: document.getElementById('includeRaw'),
  storageInfo: document.getElementById('storageInfo'),
  clearIncognito: document.getElementById('clearIncognito'),
  clearAll: document.getElementById('clearAll'),
  toast: document.getElementById('toast')
};

const state = {
  threads: [],
  platformFilter: 'all',
  filter: 'all',
  query: '',
  selectedId: '',
  selection: new Set(),
  settings: null,
  fullText: null,
  fullTextLoading: false,
  fullThreads: [],
  turnResults: [],
  selectedTurn: null,
  researchSelection: new Set(),
  researchNotes: {},
  researchDraft: ''
};

let toastTimer = null;

function loadResearchState() {
  try {
    const raw = sessionStorage.getItem('ppm:research');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.selection)) state.researchSelection = new Set(parsed.selection);
    if (parsed.notes && typeof parsed.notes === 'object') state.researchNotes = parsed.notes;
  } catch {}
}
function persistResearchState() {
  try {
    sessionStorage.setItem('ppm:research', JSON.stringify({
      selection: [...state.researchSelection],
      notes: state.researchNotes
    }));
  } catch {}
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function toast(text) {
  clearTimeout(toastTimer);
  els.toast.textContent = text;
  els.toast.classList.add('show');
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

function formatDate(value, short = false) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, short
    ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
  ).format(date);
}

function modeLabel(thread) {
  return thread.isIncognito ? 'Incognito' : '普通';
}

function safeHref(value) {
  const url = String(value || '');
  return /^https?:\/\//i.test(url) ? url : '';
}

async function ensureFullText() {
  if (state.fullText || state.fullTextLoading) return;
  state.fullTextLoading = true;
  try {
    const all = await getAllThreads();
    state.fullThreads = all;
    const map = new Map();
    for (const thread of all) {
      const parts = [thread.title || ''];
      for (const turn of thread.turns || []) {
        parts.push(turn.query || '', turn.thinkingMarkdown || '', turn.answerMarkdown || '');
        for (const source of turn.sources || []) parts.push(source.title || '', source.url || '', source.snippet || '', source.domain || '');
      }
      map.set(thread.id, parts.join('\n').toLowerCase());
    }
    state.fullText = map;
  } finally {
    state.fullTextLoading = false;
  }
}

function matches(thread) {
  const platform = thread.platform || 'perplexity';
  if (state.platformFilter !== 'all' && platform !== state.platformFilter) return false;
  if (state.filter === 'incognito' && !(thread.isIncognito || thread.chromeIncognito)) return false;
  if (state.filter === 'normal' && (thread.isIncognito || thread.chromeIncognito)) return false;
  if (!state.query) return true;

  const query = state.query.toLowerCase();
  const local = `${thread.title || ''} ${thread.preview || ''}`.toLowerCase();
  if (local.includes(query)) return true;
  return Boolean(state.fullText?.get(thread.id)?.includes(query));
}


function snippetFor(text, query) {
  const value = String(text || '');
  const lower = value.toLowerCase();
  const index = lower.indexOf(query);
  if (index < 0) return value.slice(0, 120);
  const start = Math.max(0, index - 60);
  const end = Math.min(value.length, index + query.length + 60);
  return `${start > 0 ? '…' : ''}${value.slice(start, end)}${end < value.length ? '…' : ''}`;
}

function threadMatchesFilter(thread) {
  const platform = thread.platform || 'perplexity';
  if (state.platformFilter !== 'all' && platform !== state.platformFilter) return false;
  if (state.filter === 'incognito' && !(thread.isIncognito || thread.chromeIncognito)) return false;
  if (state.filter === 'normal' && (thread.isIncognito || thread.chromeIncognito)) return false;
  return true;
}

function computeTurnResults(query) {
  const needle = query.toLowerCase();
  const results = [];
  for (const thread of state.fullThreads || []) {
    if (!threadMatchesFilter(thread)) continue;
    for (let index = 0; index < (thread.turns || []).length; index += 1) {
      const turn = thread.turns[index];
      const sourceHaystack = (turn.sources || []).flatMap((source) => [source.title || '', source.url || '', source.snippet || '', source.domain || '']);
      const haystack = [
        thread.title || '',
        turn.query || '',
        turn.thinkingMarkdown || '',
        turn.answerMarkdown || '',
        ...sourceHaystack
      ].join('\n');
      if (!haystack.toLowerCase().includes(needle)) continue;
      let snippetSource = turn.answerMarkdown || turn.thinkingMarkdown || turn.query || '';
      for (const source of turn.sources || []) {
        const fields = [source.title || '', source.url || '', source.snippet || '', source.domain || ''];
        if (fields.some((field) => String(field).toLowerCase().includes(needle))) {
          snippetSource = fields.find((field) => String(field).toLowerCase().includes(needle)) || snippetSource;
          break;
        }
      }
      results.push({
        threadId: thread.id,
        threadTitle: thread.title || 'Untitled conversation',
        turnNumber: index + 1,
        turnAnchor: turn.anchor || turn.id,
        turn,
        snippet: snippetFor(snippetSource, needle)
      });
    }
  }
  return results;
}

function renderTurnResults() {
  const results = computeTurnResults(state.query);
  state.turnResults = results;
  els.list.textContent = '';
  els.empty.textContent = results.length ? '没有匹配的轮次。' : '没有匹配的会话。';
  els.empty.classList.toggle('hidden', results.length > 0);

  for (const result of results) {
    const item = el('div', 'item turn-result');
    const main = el('div', 'item-main');
    main.append(el('div', 'item-title', `${result.threadTitle} · Turn ${result.turnNumber}`));
    const meta = el('div', 'item-meta');
    meta.append(el('span', '', (result.turn.query || '').slice(0, 80)));
    main.append(meta);
    const snippet = el('div', 'item-snippet', result.snippet);
    main.append(snippet);
    item.append(main);
    item.addEventListener('click', () => selectThread(result.threadId, result.turnAnchor));
    els.list.append(item);
  }
}

function renderList() {
  if (state.query) {
    ensureFullText().then(() => renderTurnResults()).catch(() => {});
    renderTurnResults();
    return;
  }
  const visible = state.threads.filter(matches);
  els.count.textContent = String(state.threads.length);
  els.list.textContent = '';
  els.empty.textContent = state.threads.length
    ? '没有匹配的会话。'
    : '还没有保存的会话。打开 Perplexity 或 SuperGrok (grok.com) 聊天后会自动保存。';
  els.empty.classList.toggle('hidden', visible.length > 0);
  updateBulk();

  for (const thread of visible) {
    const item = el('div', 'item');
    if (thread.id === state.selectedId) item.classList.add('active');

    const checkbox = el('input');
    checkbox.type = 'checkbox';
    checkbox.checked = state.selection.has(thread.id);
    checkbox.setAttribute('aria-label', `选择 ${thread.title || '会话'}`);
    checkbox.addEventListener('click', (event) => event.stopPropagation());
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) state.selection.add(thread.id);
      else state.selection.delete(thread.id);
      updateBulk();
    });
    item.append(checkbox);

    const main = el('div', 'item-main');
    main.append(el('div', 'item-title', thread.title || 'Untitled conversation'));

    const meta = el('div', 'item-meta');
    meta.append(el('span', 'badge platform', platformLabel(thread.platform || 'perplexity')));
    const badge = el('span', 'badge', modeLabel(thread));
    meta.append(badge);
    meta.append(el('span', '', `${thread.turnCount || 0} 轮`));
    const updated = formatDate(thread.updatedAt, true);
    if (updated) meta.append(el('span', '', updated));
    if (thread.hasPartial) meta.append(el('span', 'badge warn', '部分'));
    main.append(meta);

    item.append(main);
    item.addEventListener('click', () => selectThread(thread.id));
    els.list.append(item);
  }
}

function updateBulk() {
  const count = state.selection.size;
  els.bulkBar.classList.toggle('hidden', count === 0);
  els.bulkCount.textContent = `已选 ${count} 项`;
}

function findTurnNumber(thread, ref) {
  if (ref == null || !thread?.turns?.length) return null;
  const anchor = String(ref).trim();
  // Prefer stable IDs/anchors over legacy numeric positions.
  const idIndex = (thread.turns || []).findIndex((turn) =>
    String(turn.anchor || turn.id) === anchor || String(turn.id) === anchor
  );
  if (idIndex >= 0) return idIndex + 1;
  const numeric = Number(ref);
  if (Number.isFinite(numeric) && anchor !== '' && thread.turns?.[numeric - 1]) {
    return numeric;
  }
  return null;
}

async function selectThread(id, turnRef = null) {
  hideSettings();
  state.selectedId = id;
  state.selectedTurn = turnRef;
  renderList();
  els.detail.classList.remove('hidden');
  els.placeholder.classList.add('hidden');
  els.detail.textContent = '';
  const loading = el('div', 'placeholder');
  loading.innerHTML = '<div class="placeholder-card"><p>正在读取本地会话…</p></div>';
  els.detail.append(loading);

  try {
    const thread = await getThread(id);
    if (!thread) {
      els.detail.textContent = '';
      const missing = el('div', 'placeholder');
      missing.innerHTML = '<div class="placeholder-card"><h2>找不到这个会话</h2><p>它可能已被删除。</p></div>';
      els.detail.append(missing);
      return;
    }
    renderDetail(thread);
    const params = new URLSearchParams(window.location.search);
    params.set('thread', id);
    params.delete('export');
    params.delete('exportAll');
    const selectedNumber = findTurnNumber(thread, state.selectedTurn);
    const selectedTurn = selectedNumber ? thread.turns[selectedNumber - 1] : null;
    const turnParam = selectedTurn ? (selectedTurn.anchor || selectedTurn.id) : state.selectedTurn;
    if (turnParam) params.set('turn', String(turnParam));
    else params.delete('turn');
    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    document.querySelector('.main').scrollTop = 0;
  } catch (error) {
    els.detail.textContent = '';
    const failed = el('div', 'placeholder');
    failed.innerHTML = '<div class="placeholder-card"><h2>读取失败</h2><p>请重试或打开资料库。</p></div>';
    els.detail.append(failed);
    console.error(error);
  }
}

function actionButton(label, onClick, className = 'ghost') {
  const button = el('button', className, label);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

function renderDetail(thread) {
  els.detail.textContent = '';

  const head = el('header', 'detail-head');
  head.append(el('div', 'kicker', 'Conversation'));
  head.append(el('h1', '', thread.title || 'Untitled conversation'));

  const meta = el('div', 'detail-meta');
  meta.append(el('span', 'chip', platformLabel(thread.platform || 'perplexity')));
  meta.append(el('span', `chip${thread.isIncognito ? ' incognito' : ''}`, modeLabel(thread)));
  if (thread.model) meta.append(el('span', 'chip', thread.model));
  if (thread.createdAt) meta.append(el('span', 'chip', `创建 ${formatDate(thread.createdAt)}`));
  if (thread.updatedAt) meta.append(el('span', 'chip', `更新 ${formatDate(thread.updatedAt)}`));
  meta.append(el('span', 'chip', `${thread.turns?.length || 0} 轮`));
  if (thread.captureSource === 'dom' || thread.captureSource === 'mixed') {
    meta.append(el('span', 'chip', '页面兜底 · 可能不完整'));
  }
  if (thread.truncated) meta.append(el('span', 'chip', '长会话可能截断'));
  head.append(meta);

  const actions = el('div', 'detail-actions');
  actions.append(
    actionButton('复制 Markdown', async () => {
      try {
        await navigator.clipboard.writeText(threadToMarkdown(thread, { frontmatter: false, ...exportOptions() }));
        toast('已复制 Markdown');
      } catch {
        toast('复制失败');
      }
    }),
    actionButton('导出 MD', () => exportThread(thread, 'md'), 'primary'),
    actionButton('JSON', () => exportThread(thread, 'json')),
    actionButton('HTML', () => exportThread(thread, 'html')),
    actionButton('删除', () => deleteThreads([thread.id]), 'danger')
  );
  if (safeHref(thread.url)) {
    actions.append(actionButton('打开原会话', () => chrome.tabs.create({ url: thread.url })));
  }
  head.append(actions);

  const expiry = expiryInfo(thread.expiresAt);
  if (expiry) {
    const banner = el('div', `expiry-banner${expiry.expired ? ' expired' : ''}`, expiry.text);
    head.append(banner);
  }

  els.detail.append(head);

  const selectedNumber = findTurnNumber(thread, state.selectedTurn);
  const turns = el('div', 'turns');
  for (let index = 0; index < (thread.turns || []).length; index += 1) {
    turns.append(renderTurn(thread.turns[index], index, selectedNumber));
  }
  els.detail.append(turns);
  if (selectedNumber) {
    const target = els.detail.querySelector(`#turn-${selectedNumber}`);
    if (target) {
      target.scrollIntoView({ block: 'start' });
      target.classList.add('highlight');
    }
  }
}

function renderTurn(turn, index, selectedNumber = null) {
  const turnNumber = index + 1;
  const turnAnchor = turn.anchor || turn.id || String(turnNumber);
  const selectionKey = `${state.selectedId}::${turnAnchor}`;
  const section = el('section', 'turn');
  section.id = `turn-${turnNumber}`;
  section.dataset.turn = String(turnNumber);
  section.dataset.turnAnchor = String(turnAnchor);
  if (selectedNumber === turnNumber) section.classList.add('active-turn');

  const head = el('div', 'turn-head');
  const checkbox = el('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'turn-select';
  checkbox.checked = state.researchSelection.has(selectionKey);
  checkbox.addEventListener('change', () => {
    if (checkbox.checked) state.researchSelection.add(selectionKey);
    else state.researchSelection.delete(selectionKey);
    persistResearchState();
  });
  head.append(checkbox);
  head.append(el('strong', '', `Turn ${turnNumber}`));
  head.append(el('time', '', turn.createdAt ? formatDate(turn.createdAt) : ''));
  section.append(head);

  const question = el('div', 'question');
  question.append(el('span', 'label', 'Question'));
  const questionText = el('p', '', turn.query || '未捕获问题');
  question.append(questionText);
  section.append(question);

  if (turn.thinkingMarkdown) {
    const details = el('details', 'thinking-block');
    details.append(el('summary', '', '思考过程 / Thinking'));
    const body = el('div', 'thinking-body');
    body.innerHTML = renderMarkdown(turn.thinkingMarkdown);
    details.append(body);
    section.append(details);
  }

  const answer = el('div', 'answer');
  answer.append(el('span', 'label', 'Answer'));
  const answerBody = el('div');
  if (turn.answerMarkdown) {
    answerBody.innerHTML = renderMarkdown(turn.answerMarkdown);
  } else {
    answerBody.append(el('p', 'muted', '暂无回答。'));
  }
  answer.append(answerBody);
  section.append(answer);

  const sources = (turn.sources || []).filter((source) => safeHref(source.url));
  if (sources.length) {
    const sourceBox = el('section', 'sources');
    sourceBox.append(el('h3', '', 'Sources'));
    const list = el('ol');
    for (const source of sources) {
      const item = el('li');
      const link = el('a', '', source.title || source.url);
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      item.append(link);
      if (source.domain) item.append(el('span', 'domain', source.domain));
      if (source.snippet) item.append(el('div', 'snippet', source.snippet));
      list.append(item);
    }
    sourceBox.append(list);
    section.append(sourceBox);
  }

  if (turn.citations?.length) {
    const citationBox = el('section', 'citations');
    citationBox.append(el('h3', '', 'Citations'));
    const list = el('ol');
    for (const citation of turn.citations) {
      const item = el('li');
      if (safeHref(citation?.url)) {
        const link = el('a', '', citation.title || citation.url);
        link.href = citation.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        item.append(link);
      } else {
        item.append(el('span', '', citation?.title || citation?.url || ''));
      }
      if (citation?.snippet) item.append(el('div', 'snippet', citation.snippet));
      list.append(item);
    }
    citationBox.append(el('p', 'muted', '来源按整轮记录；引用链接仅在有明确 URL 时可用。'));
    citationBox.append(list);
    section.append(citationBox);
  }

  const noteBox = el('div', 'research-note-box');
  noteBox.append(el('label', '', '待查项'));
  const note = el('textarea', 'research-note');
  note.placeholder = '填写待查项…';
  note.value = state.researchNotes[selectionKey] || '';
  note.addEventListener('input', () => {
    state.researchNotes[selectionKey] = note.value;
    persistResearchState();
  });
  noteBox.append(note);
  section.append(noteBox);

  return section;
}

function expiryInfo(expiresAt) {
  if (!expiresAt) return null;
  const timestamp = new Date(expiresAt).getTime();
  if (!Number.isFinite(timestamp)) return null;
  const remaining = timestamp - Date.now();
  if (remaining <= 0) {
    return { expired: true, text: 'Perplexity 服务端已过期；本地副本仍然保留。' };
  }
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  return {
    expired: false,
    text: `Perplexity 服务端将在约 ${hours}h ${minutes}m 后过期；本地副本不受影响。`
  };
}

function exportOptions() {
  return {
    includeSources: state.settings?.export?.includeSources !== false,
    includeSnippets: Boolean(state.settings?.export?.includeSnippets),
    includeThinking: state.settings?.export?.includeThinking !== false
  };
}

function exportThread(thread, format) {
  const options = exportOptions();
  if (format === 'md') {
    downloadText(
      threadToMarkdown(thread, options),
      buildFilename(thread, 'md'),
      'text/markdown'
    );
    toast('已导出 Markdown');
    return;
  }
  if (format === 'json') {
    const includeRaw = Boolean(state.settings?.export?.includeRaw);
    downloadText(
      JSON.stringify(threadToJson(thread, { includeRaw, ...options }), null, 2),
      buildFilename(thread, 'json'),
      'application/json'
    );
    toast('已导出 JSON');
    return;
  }
  if (format === 'html') {
    downloadText(
      threadToHtml(thread, { renderMarkdown, ...options }),
      buildFilename(thread, 'html'),
      'text/html'
    );
    toast('已导出 HTML');
  }
}

async function exportAll(format) {
  const all = await getAllThreads();
  if (!all.length) {
    toast('还没有可导出的会话');
    return;
  }
  const options = exportOptions();
  if (format === 'json') {
    downloadText(
      JSON.stringify(threadsToJson(all, {
        includeRaw: Boolean(state.settings?.export?.includeRaw),
        ...options
      }), null, 2),
      buildCombinedFilename('json'),
      'application/json'
    );
    toast(`已导出 ${all.length} 个会话（JSON）`);
    return;
  }
  downloadText(
    threadsToMarkdown(all, options),
    buildCombinedFilename('md'),
    'text/markdown'
  );
  toast(`已导出 ${all.length} 个会话（Markdown）`);
}

async function exportSelected() {
  if (!state.selection.size) return;
  const all = await getAllThreads();
  const selected = all.filter((thread) => state.selection.has(thread.id));
  if (!selected.length) return;
  downloadText(
    threadsToMarkdown(selected, exportOptions()),
    buildCombinedFilename('md'),
    'text/markdown'
  );
  toast(`已导出 ${selected.length} 个会话`);
}

async function exportResearchBrief() {
  if (!state.researchSelection.size) {
    toast('请先选择要研究的轮次');
    return;
  }
  const all = await getAllThreads();
  const byId = new Map(all.map((thread) => [thread.id, thread]));
  const options = exportOptions();
  const lines = [
    '# 研究简报',
    '',
    `导出时间：${new Date().toISOString()}`,
    '',
    `共选中 ${state.researchSelection.size} 个轮次。`,
    ''
  ];

  for (const key of state.researchSelection) {
    const splitIndex = String(key).indexOf('::');
    const threadId = splitIndex >= 0 ? key.slice(0, splitIndex) : key;
    const turnAnchor = splitIndex >= 0 ? key.slice(splitIndex + 2) : '';
    const thread = byId.get(threadId);
    const turn = (thread?.turns || []).find((item) => String(item.anchor || item.id) === turnAnchor) || null;
    if (!thread || !turn) continue;
    const turnNumber = (thread.turns || []).indexOf(turn) + 1;

    lines.push(`## ${thread.title || 'Untitled conversation'} · Turn ${turnNumber}`, '');
    lines.push(`**原问题：** ${turn.query || '（未捕获问题）'}`, '');
    if (options.includeThinking !== false && turn.thinkingMarkdown) {
      lines.push('<details>', '<summary>Thinking</summary>', '', turn.thinkingMarkdown, '', '</details>', '');
    }
    lines.push(turn.answerMarkdown || '_No answer captured._', '');
    if (options.includeSources && turn.sources?.length) {
      lines.push('', '### 来源', '');
      for (const source of turn.sources) {
        if (!safeHref(source.url)) continue;
        const suffix = source.domain ? ` — ${source.domain}` : '';
        lines.push(`- [${source.title || source.url}](${source.url})${suffix}`);
        if (options.includeSnippets && source.snippet) lines.push(`  > ${String(source.snippet).replace(/\n+/g, ' ')}`);
      }
      lines.push('', '_来源按整轮记录；引用链接仅在有明确 URL 时可用。_');
    }
    if (options.includeSources && turn.citations?.length) {
      lines.push('', '### 明确引用', '');
      for (const citation of turn.citations) {
        if (safeHref(citation?.url)) lines.push(`- [${citation.title || citation.url}](${citation.url})`);
        else lines.push(`- ${citation?.title || citation?.url || ''}`);
      }
    }
    const jumpUrl = `chrome-extension://${chrome.runtime.id}/library.html?thread=${encodeURIComponent(thread.id)}&turn=${encodeURIComponent(turnAnchor)}`;
    lines.push('', `**回跳标识：** thread=${thread.id}, turn=${turnAnchor} · [在资料库中打开](${jumpUrl})`, '');
    const note = state.researchNotes[key];
    lines.push('**待查项：**', note ? note : '- [ ] ', '');
  }

  downloadText(
    `${lines.join('\n').trim()}\n`,
    buildCombinedFilename('md').replace('--all--', '--research--'),
    'text/markdown'
  );
  toast(`已导出 ${state.researchSelection.size} 个轮次的研究简报`);
}

async function exportBackup() {
  const all = await getAllThreads();
  if (!all.length) {
    toast('还没有可备份的会话');
    return;
  }
  const payload = threadsToJson(all, { includeRaw: true, includeSources: true, includeSnippets: true });
  downloadText(
    JSON.stringify(payload, null, 2),
    `ai-chat-saver--backup--${new Date().toISOString().slice(0, 10)}.json`,
    'application/json'
  );
  toast(`已导出 ${all.length} 个会话的备份`);
}

async function importBackupFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const result = await sendMessage({ type: 'importBackup', data });
    if (!result?.ok) {
      toast(`导入失败：${result?.error || '无效备份'}`);
      return;
    }
    await reload();
    toast(`已导入 ${result.importedCount || 0} 个会话，跳过 ${result.skippedCount || 0} 个`);
  } catch (error) {
    toast(`导入失败：${error?.message || '无效 JSON'}`);
  }
}

function downloadText(text, filename, mime) {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({ url, filename, saveAs: false }, () => {
    if (chrome.runtime.lastError) {
      toast(`导出失败：${chrome.runtime.lastError.message}`);
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
}

function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(response || { ok: false });
    });
  });
}

async function deleteThreads(ids) {
  if (!ids.length) return;
  if (!window.confirm(`确定永久删除 ${ids.length} 个本地会话？删除后自动捕获不会恢复它们，需手动重新保存。`)) return;
  for (const id of ids) {
    const response = await sendMessage({ type: 'deleteThread', id });
    if (!response?.ok) {
      toast('删除失败');
      await reload();
      return;
    }
    state.selection.delete(id);
    for (const key of [...state.researchSelection]) {
      if (key.startsWith(`${id}::`)) state.researchSelection.delete(key);
    }
    persistResearchState();
  }
  if (ids.includes(state.selectedId)) {
    state.selectedId = '';
    showPlaceholder();
  }
  await reload();
  toast(`已删除 ${ids.length} 个会话`);
}

async function clearAllData(incognitoOnly) {
  const label = incognitoOnly ? '所有隐身/无痕本地记录' : '全部本地记录';
  if (!window.confirm(`确定清空${label}？此操作不可恢复，已删除记录不会被自动捕获复活。`)) return;
  const response = await sendMessage({ type: 'clearAll', incognitoOnly });
  if (!response?.ok) {
    toast('清空失败');
    return;
  }
  state.selection.clear();
  state.selectedId = '';
  showPlaceholder();
  await reload();
  toast(`已清空 ${response.deleted || 0} 个会话`);
}

function showPlaceholder() {
  els.detail.classList.add('hidden');
  els.settingsPanel.classList.add('hidden');
  els.placeholder.classList.remove('hidden');
}

function hideSettings() {
  els.settingsPanel.classList.add('hidden');
}

function openSettings() {
  els.placeholder.classList.add('hidden');
  els.detail.classList.add('hidden');
  els.settingsPanel.classList.remove('hidden');
  applySettingsToUI();
  updateStorageInfo();
  document.querySelector('.main').scrollTop = 0;
}

function applySettingsToUI() {
  if (!state.settings) return;
  els.captureIncognito.checked = state.settings.capture.incognito;
  els.captureNormal.checked = state.settings.capture.normal;
  els.autoSave.checked = state.settings.autoSave;
  els.overlayEnabled.checked = state.settings.overlay.enabled;
  els.retention.value = String(state.settings.retentionDays || 0);
  els.includeSources.checked = state.settings.export.includeSources !== false;
  els.includeSnippets.checked = Boolean(state.settings.export.includeSnippets);
  els.includeThinking.checked = state.settings.export.includeThinking !== false;
  els.includeRaw.checked = Boolean(state.settings.export.includeRaw);
}

async function updateSettings(patch) {
  try {
    const response = await sendMessage({ type: 'setSettings', patch });
    if (!response?.ok) throw new Error(response?.error || '保存失败');
    state.settings = response;
    applySettingsToUI();
    toast('设置已保存');
  } catch (error) {
    toast('设置保存失败');
    console.error(error);
  }
}

function updateStorageInfo() {
  chrome.storage.local.getBytesInUse(null, (bytes) => {
    if (chrome.runtime.lastError) {
      els.storageInfo.textContent = `${state.threads.length} 个会话已保存`;
      return;
    }
    const mb = bytes / (1024 * 1024);
    const size = mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
    els.storageInfo.textContent = `${state.threads.length} 个会话 · 本地占用 ${size}`;
  });
}

async function reload() {
  const index = await getIndex();
  state.threads = index.threads || [];
  state.fullText = null;
  state.selection = new Set([...state.selection].filter((id) => state.threads.some((thread) => thread.id === id)));
  renderList();
  updateStorageInfo();
  if (state.query.length >= 2) {
    ensureFullText().then(renderList).catch(() => {});
  }
}

async function handleQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const threadId = params.get('thread');
  const turnNumber = params.get('turn');
  const exportFormat = params.get('export');
  const exportAllFormat = params.get('exportAll');
  if (!threadId && !exportAllFormat) return;

  if (threadId) {
    await selectThread(threadId, turnNumber || null);
    if (exportFormat) {
      const thread = await getThread(threadId);
      if (thread) exportThread(thread, exportFormat);
    }
  }

  if (exportAllFormat) {
    await exportAll(exportAllFormat);
  }

  const cleanParams = new URLSearchParams(window.location.search);
  cleanParams.delete('export');
  cleanParams.delete('exportAll');
  const cleanQuery = cleanParams.toString();
  window.history.replaceState({}, '', cleanQuery ? `${window.location.pathname}?${cleanQuery}` : window.location.pathname);
}

async function init() {
  const settingsResponse = await sendMessage({ type: 'getSettings' });
  state.settings = settingsResponse?.ok ? settingsResponse : await getSettings();
  applySettingsToUI();
  loadResearchState();
  await reload();
  await handleQueryParams();

  if (!state.selectedId && state.threads.length) {
    const params = new URLSearchParams(window.location.search);
    if (!params.get('exportAll')) await selectThread(state.threads[0].id);
  }

  els.search.addEventListener('input', () => {
    state.query = els.search.value.trim();
    renderList();
    if (state.query.length >= 2) {
      ensureFullText().then(renderList).catch(() => {});
    }
  });

  els.platformFilters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-platform]');
    if (!button) return;
    state.platformFilter = button.dataset.platform;
    for (const item of els.platformFilters.querySelectorAll('[data-platform]')) {
      item.classList.toggle('active', item === button);
    }
    renderList();
  });

  els.filters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    state.filter = button.dataset.filter;
    for (const item of els.filters.querySelectorAll('[data-filter]')) {
      item.classList.toggle('active', item === button);
    }
    renderList();
  });

  els.exportAllMd.addEventListener('click', () => exportAll('md'));
  els.exportAllJson.addEventListener('click', () => exportAll('json'));
  els.bulkExport.addEventListener('click', exportSelected);
  els.bulkDelete.addEventListener('click', () => deleteThreads([...state.selection]));
  els.exportResearch.addEventListener('click', exportResearchBrief);
  els.exportBackup.addEventListener('click', exportBackup);
  els.importBackup.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    importBackupFile(file).finally(() => { event.target.value = ''; });
  });
  els.settingsButton.addEventListener('click', openSettings);
  els.closeSettings.addEventListener('click', () => {
    hideSettings();
    if (state.selectedId) selectThread(state.selectedId);
    else showPlaceholder();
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
  els.includeSources.addEventListener('change', () =>
    updateSettings({ export: { includeSources: els.includeSources.checked } })
  );
  els.includeSnippets.addEventListener('change', () =>
    updateSettings({ export: { includeSnippets: els.includeSnippets.checked } })
  );
  els.includeThinking.addEventListener('change', () =>
    updateSettings({ export: { includeThinking: els.includeThinking.checked } })
  );
  els.includeRaw.addEventListener('change', () =>
    updateSettings({ export: { includeRaw: els.includeRaw.checked } })
  );

  els.clearIncognito.addEventListener('click', () => clearAllData(true));
  els.clearAll.addEventListener('click', () => clearAllData(false));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideSettings();
      if (state.selectedId) selectThread(state.selectedId);
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE.index]) {
      reload().catch(() => {});
    }
  });
}

init().catch((error) => {
  console.error('[AI Chat Saver] library failed', error);
  els.toast.textContent = '资料库加载失败，请刷新重试。';
  els.toast.classList.add('show');
});
