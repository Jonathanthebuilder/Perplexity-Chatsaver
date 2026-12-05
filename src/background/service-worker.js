import { DEFAULT_SETTINGS, STORAGE } from '../core/constants.js';
import { getSettings, resetSettings, saveSettings } from '../core/settings.js';
import { parsePlatformRoute } from '../platforms/index.js';
import {
  clearAll,
  cleanupRetention,
  deleteThread,
  getIndex,
  getDeletedIds,
  getThread,
  rebuildIndex,
  saveThread,
  unblockDeleted
} from '../core/storage.js';
import { importBackup } from '../core/backup.js';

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
  enqueue(() => initialize()).catch((error) => console.error('[AI Chat Saver] init failed', error));
});

chrome.runtime.onStartup.addListener(() => {
  enqueue(() => initialize()).catch((error) => console.error('[AI Chat Saver] init failed', error));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== CLEANUP_ALARM) return;
  enqueue(() => runCleanup()).catch((error) => console.error('[AI Chat Saver] cleanup failed', error));
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;

  if (type === 'captureThread') {
    return respond(
      enqueue(async () => {
        const settings = await getSettings();
        const thread = message.thread;
        if (!thread?.id) throw new Error('Cannot capture a thread without an id');

        // Real source / sender checks: only content scripts on supported platforms may capture.
        const senderUrl = sender?.url || sender?.tab?.url || '';
        const route = parsePlatformRoute(senderUrl);
        if (!route.platform || !route.threadId || route.threadId !== thread.id) {
          throw new Error('Invalid capture source');
        }
        if ((thread.platform || 'perplexity') !== route.platform) {
          throw new Error('Invalid capture platform');
        }
        if (sender?.frameId !== 0) {
          throw new Error('Invalid capture frame');
        }
        if (!sender?.tab?.id) {
          throw new Error('Invalid capture tab');
        }

        const chromeIncognito = Boolean(sender?.tab?.incognito);
        const privacy = thread.privacyState || (thread.isIncognito ? 'incognito' : 'unknown');

        // Manual saves may bypass capture toggles and unknown-privacy auto-skip,
        // but they still need an explicit user action.
        const manual = Boolean(message.manual);
        if (!manual) {
          // Unknown site privacy is never auto-archived, including Chrome incognito tabs.
          if (privacy === 'unknown') throw new Error('隐私状态未知，未自动持久化');
          const incognitoCapture = privacy === 'incognito' || chromeIncognito;
          if (incognitoCapture && !settings.capture.incognito) throw new Error('Incognito 保存已在设置中关闭');
          // Normal-site settings only gate the non-incognito path.
          if (privacy === 'normal' && !chromeIncognito && !settings.capture.normal) throw new Error('普通会话保存已在设置中关闭');
        }
        if (!settings.autoSave && !manual) throw new Error('自动保存已关闭');

        // Deleted-session block: auto capture cannot recreate deleted threads.
        const deleted = await getDeletedIds();
        if (deleted.includes(thread.id) && !manual) {
          throw new Error('该会话已被删除，自动捕获已阻止');
        }
        if (manual && deleted.includes(thread.id)) {
          await unblockDeleted([thread.id]);
        }

        if (chromeIncognito) {
          thread.chromeIncognito = true;
        }

        const result = await saveThread(thread);
        return {
          changed: result.changed,
          thread: result.thread,
          turnCount: result.thread?.turns?.length || 0,
          isIncognito: Boolean(result.thread?.isIncognito),
          privacyState: result.thread?.privacyState || privacy,
          chromeIncognito: Boolean(result.thread?.chromeIncognito || chromeIncognito)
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
    return respond(enqueue(() => saveSettings(message.patch || {})), sendResponse);
  }

  if (type === 'resetSettings') {
    return respond(enqueue(() => resetSettings()), sendResponse);
  }

  if (type === 'importBackup') {
    return respond(enqueue(() => importBackup(message.data, message.options || {})), sendResponse);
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
