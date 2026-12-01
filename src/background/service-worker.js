import { DEFAULT_SETTINGS, STORAGE } from '../core/constants.js';
import { getSettings, resetSettings, saveSettings } from '../core/settings.js';
import {
  clearAll,
  cleanupRetention,
  deleteThread,
  getIndex,
  getThread,
  rebuildIndex,
  saveThread
} from '../core/storage.js';

const CLEANUP_ALARM = 'ppm-cleanup';
let writeChain = Promise.resolve();

function enqueue(task) {
  const run = writeChain.then(task, task);
  writeChain = run.catch(() => {});
  return run;
}

function respond(promise, sendResponse) {
  promise
    .then((data) => sendResponse({ ok: true, ...(data || {}) }))
    .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
  return true;
}

async function initialize() {
  const stored = await chrome.storage.local.get(STORAGE.settings);
  if (!stored[STORAGE.settings]) {
    await chrome.storage.local.set({ [STORAGE.settings]: structuredClone(DEFAULT_SETTINGS) });
  }
  await getIndex().catch(() => rebuildIndex());
  chrome.alarms.create(CLEANUP_ALARM, { periodInMinutes: 1440 });
  await runCleanup();
}

async function runCleanup() {
  const settings = await getSettings();
  return cleanupRetention(settings.retentionDays);
}

chrome.runtime.onInstalled.addListener(() => {
  initialize().catch((error) => console.error('[Perplexity Memo] init failed', error));
});

chrome.runtime.onStartup.addListener(() => {
  initialize().catch((error) => console.error('[Perplexity Memo] startup failed', error));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== CLEANUP_ALARM) return;
  runCleanup().catch((error) => console.error('[Perplexity Memo] cleanup failed', error));
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type;

  if (type === 'captureThread') {
    return respond(
      enqueue(async () => {
        const result = await saveThread(message.thread);
        return {
          changed: result.changed,
          thread: result.thread,
          turnCount: result.thread?.turns?.length || 0,
          isIncognito: Boolean(result.thread?.isIncognito)
        };
      }),
      sendResponse
    );
  }

  if (type === 'getThread') {
    return respond(getThread(message.id), sendResponse);
  }

  if (type === 'getIndex') {
    return respond(getIndex(), sendResponse);
  }

  if (type === 'deleteThread') {
    return respond(enqueue(() => deleteThread(message.id)), sendResponse);
  }

  if (type === 'clearAll') {
    return respond(enqueue(() => clearAll({ incognitoOnly: Boolean(message.incognitoOnly) })), sendResponse);
  }

  if (type === 'rebuildIndex') {
    return respond(enqueue(() => rebuildIndex()), sendResponse);
  }

  if (type === 'getSettings') {
    return respond(getSettings(), sendResponse);
  }

  if (type === 'setSettings') {
    return respond(saveSettings(message.patch || {}), sendResponse);
  }

  if (type === 'resetSettings') {
    return respond(resetSettings(), sendResponse);
  }

  if (type === 'openLibrary') {
    const params = new URLSearchParams();
    if (message.threadId) params.set('thread', message.threadId);
    if (message.exportFormat) params.set('export', message.exportFormat);
    if (message.exportAll) params.set('exportAll', message.exportAll);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const url = chrome.runtime.getURL(`library.html${suffix}`);
    return respond(
      (async () => {
        const tab = await chrome.tabs.create({ url });
        return { tabId: tab?.id };
      })(),
      sendResponse
    );
  }

  if (type === 'ping') {
    sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
    return false;
  }

  return false;
});
