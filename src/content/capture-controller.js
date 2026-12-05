import { ApiError, classifyApiError } from '../core/api.js';
import { threadSignature } from '../core/merge.js';
import { getPlatformAdapter, parsePlatformRoute } from '../platforms/index.js';

const MIN_FETCH_INTERVAL = 2000;
const SAFETY_INTERVAL = 15000;
const BACKOFF = [2000, 4000, 8000, 15000, 30000];

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(response);
    });
  });
}

export class CaptureController {
  constructor({ overlay, settings }) {
    this.overlay = overlay;
    this.settings = settings;
    this.route = { platform: null, threadId: null, externalId: null, activeResponseId: null, url: '' };
    this.currentUrl = '';
    this.thread = null;
    this.status = { state: 'idle' };
    this.inFlight = false;
    this.failures = 0;
    this.lastFetchAt = 0;
    this.lastSafetyAt = 0;
    this.debounceTimer = null;
    this.retryTimer = null;
    this.observer = null;
    this.lastSignature = '';
    this.generation = 0;
    this.pauseUntil = 0;
    this.lastSavedAt = '';
    this.lastSavedTurnCount = 0;
  }

  setSettings(settings) {
    this.settings = settings;
    this.overlay.setSettings(settings);
    this.pauseUntil = 0;
    if (this.route.threadId) this.scheduleSync(300, 'settings');
  }

  setRoute(url) {
    this.currentUrl = url;
    const route = parsePlatformRoute(url);

    if (route.threadId === this.route.threadId && route.activeResponseId === this.route.activeResponseId) {
      this.route.url = route.url;
      return;
    }

    this.generation += 1;
    this.route = route;
    this.thread = null;
    this.failures = 0;
    this.lastSignature = '';
    this.lastFetchAt = 0;
    this.pauseUntil = 0;
    this.inFlight = false;
    clearTimeout(this.debounceTimer);
    clearTimeout(this.retryTimer);
    this.debounceTimer = null;
    this.retryTimer = null;

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    if (!route.threadId) {
      this.setStatus({ state: 'idle', threadId: null, thread: null });
      this.overlay.hide();
      return;
    }

    this.overlay.showLoading(route.threadId);
    this.observeDom();
    this.scheduleSync(700, 'route');
  }

  observeDom() {
    if (!document.body) return;
    this.observer = new MutationObserver((mutations) => {
      if (!mutations.length) return;
      if (this.overlay?.host && mutations.every((mutation) => this.overlay.host.contains(mutation.target))) {
        return;
      }
      this.scheduleSync(1200, 'mutation');
    });
    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  scheduleSync(delay, reason) {
    if (!this.route.threadId) return;
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.sync(reason), delay);
  }

  safetySync() {
    if (!this.route.threadId || !this.settings.autoSave) return;
    if (Date.now() < this.pauseUntil) return;
    if (Date.now() - this.lastSafetyAt < SAFETY_INTERVAL) return;
    this.lastSafetyAt = Date.now();
    this.sync('safety');
  }

  async sync(reason = 'manual') {
    if (!this.route.threadId || this.inFlight) return;

    if (!this.settings.autoSave && reason !== 'manual') {
      this.setStatus({
        state: 'paused',
        threadId: this.route.threadId,
        message: '自动保存已关闭'
      });
      return;
    }

    if (reason !== 'manual' && Date.now() < this.pauseUntil) return;

    if (reason !== 'manual') {
      const wait = MIN_FETCH_INTERVAL - (Date.now() - this.lastFetchAt);
      if (wait > 0) {
        this.scheduleSync(wait, reason);
        return;
      }
    }

    const route = { ...this.route };
    const threadId = route.threadId;
    const adapter = getPlatformAdapter(route.platform);
    const generation = this.generation;
    const manual = reason === 'manual';
    this.lastManual = manual;
    this.inFlight = true;
    this.lastFetchAt = Date.now();
    this.setStatus({
      state: 'saving',
      platform: route.platform || '',
      threadId,
      thread: this.thread,
      message: '正在读取完整对话…'
    });

    try {
      const result = await adapter.fetchThread(route);
      if (this.route.threadId !== threadId) return;

      if (generation !== this.generation || this.route.threadId !== threadId) return;

      const truncated = Boolean(result?.truncated);
      const json = result?.json || result;
      const entryCount = Array.isArray(result?.entries) ? result.entries.length : (json?.entries?.length || 0);
      if (result?.failed && !entryCount) {
        throw new ApiError(result.status || 0, result.code || 'http', 'Request failed', result.retryAfterMs || 0);
      }

      const thread = adapter.normalizeThread(json, route, {
        truncated,
        title: typeof document !== 'undefined' ? document.title : ''
      });
      if (!thread.turns.length) throw new ApiError(0, 'empty', 'No completed turns yet');

      const skip = this.captureModesToSkip(thread, manual);
      if (skip) {
        this.thread = thread;
        this.pauseUntil = Date.now() + 30000;
        this.setStatus({
          state: 'paused',
          threadId,
          thread,
          turnCount: thread.turns.length,
          message: skip
        });
        return;
      }

      const signature = threadSignature(thread);
      if (signature === this.lastSignature && this.thread) {
        this.setStatus({
          state: 'saved',
          threadId,
          thread: this.thread,
          turnCount: this.thread.turns.length,
          message: '已是最新',
          lastSavedAt: this.lastSavedAt,
          lastSavedTurnCount: this.lastSavedTurnCount
        });
        return;
      }

      if (generation !== this.generation || this.route.threadId !== threadId) return;
      const response = await sendMessage({ type: "captureThread", thread, manual });
      if (generation !== this.generation || this.route.threadId !== threadId) return;
      if (!response?.ok) throw new Error(response?.error || '保存失败');

      this.lastSignature = signature;
      this.failures = 0;
      this.pauseUntil = 0;
      this.thread = response.thread || thread;
      this.lastSavedAt = new Date().toISOString();
      this.lastSavedTurnCount = this.thread?.turns?.length || thread.turns.length;
      this.setStatus({
        state: 'saved',
        threadId,
        thread: this.thread,
        turnCount: this.thread.turns.length,
        message: result?.failed ? '已保存（部分/限流后）' : '已保存到本地',
        lastSavedAt: this.lastSavedAt,
        lastSavedTurnCount: this.lastSavedTurnCount
      });

      if (result?.failed && result.status === 429) {
        const delay = result.retryAfterMs && result.retryAfterMs > 0 ? result.retryAfterMs : 30000;
        this.pauseUntil = Date.now() + delay;
        this.retry(delay);
      }
    } catch (error) {
      if (this.route.threadId !== threadId) return;
      await this.handleFailure(error);
    } finally {
      if (generation === this.generation) this.inFlight = false;
    }
  }

  captureModesToSkip(thread, manual = false) {
    const privacy = thread.privacyState || (thread.isIncognito ? 'incognito' : 'normal');
    const chromeIncognito = Boolean(thread.chromeIncognito);
    if (manual) return '';
    // Conservative: an unknown site privacy state is never auto-archived, even when
    // the Chrome tab itself is incognito. Manual saves can still proceed.
    if (privacy === 'unknown') {
      return '隐私状态未知，未自动持久化';
    }
    if ((privacy === 'incognito' || chromeIncognito) && !this.settings.capture.incognito) {
      return 'Incognito 保存已在设置中关闭';
    }
    // Normal site settings only gate the non-incognito path; an incognito Chrome
    // tab using a normal site is still governed by the incognito toggle.
    if (privacy === 'normal' && !chromeIncognito && !this.settings.capture.normal) {
      return '普通会话保存已在设置中关闭';
    }
    return '';
  }

  async handleFailure(error) {
    const manual = Boolean(this.lastManual);
    const message = String(error?.message || '');
    // A deleted-session block is an intentional stable state, not an API failure
    // and not a reason to fall back to DOM scraping or retry.
    if (!manual && /已被删除/.test(message)) {
      this.pauseUntil = Number.POSITIVE_INFINITY;
      this.setStatus({
        state: 'paused',
        threadId: this.route.threadId,
        thread: this.thread,
        turnCount: this.thread?.turns?.length || 0,
        message
      });
      return;
    }
    const code = classifyApiError(error);

    if (code === 'auth') {
      const adapter = getPlatformAdapter(this.route.platform);
      this.pauseUntil = Date.now() + 60000;
      this.setStatus({
        state: 'error',
        code,
        threadId: this.route.threadId,
        message: `登录状态失效，请刷新 ${adapter.label} 后重试`
      });
      return;
    }

    if (code === 'expired') {
      this.pauseUntil = Date.now() + 60000;
      this.setStatus({
        state: 'error',
        code,
        threadId: this.route.threadId,
        message: '服务端会话已过期或删除；本地已保存的副本仍在'
      });
      return;
    }

    if (code === 'rate-limited') {
      const delay = error?.retryAfterMs && error.retryAfterMs > 0 ? error.retryAfterMs : 30000;
      this.pauseUntil = Date.now() + delay;
      this.setStatus({
        state: 'error',
        code,
        threadId: this.route.threadId,
        message: '请求过于频繁，稍后自动重试',
        lastSavedAt: this.lastSavedAt,
        lastSavedTurnCount: this.lastSavedTurnCount
      });
      this.retry(delay);
      return;
    }

    this.failures += 1;
    const shouldFallback =
      this.failures >= 3 ||
      error?.code === 'empty' ||
      error?.code === 'invalid-json' ||
      code === 'timeout';

    if (shouldFallback) {
      await this.tryDomFallback(error, manual);
      return;
    }

    this.setStatus({
      state: 'error',
      code: 'api',
      threadId: this.route.threadId,
      message: '抓取失败，正在重试…'
    });
    this.retry(BACKOFF[Math.min(this.failures - 1, BACKOFF.length - 1)]);
  }

  retry(delay) {
    const threadId = this.route.threadId;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      if (this.route.threadId === threadId) this.sync('retry');
    }, delay);
  }

  async tryDomFallback(cause, manual = false) {
    const route = { ...this.route };
    const threadId = route.threadId;
    const adapter = getPlatformAdapter(route.platform);

    try {
      const thread = adapter.extractDomThread(route);
      if (!thread || !thread.turns.length) {
        throw new Error('页面上没有可读取的问答');
      }

      const skip = this.captureModesToSkip(thread, manual);
      if (skip) {
        this.thread = thread;
        this.pauseUntil = Date.now() + 30000;
        this.setStatus({
          state: 'paused',
          threadId,
          thread,
          turnCount: thread.turns.length,
          message: skip
        });
        return;
      }

      if (this.route.threadId !== threadId) return;
      const response = await sendMessage({ type: "captureThread", thread, manual });
      if (this.route.threadId !== threadId) return;
      if (!response?.ok) throw new Error(response?.error || '保存失败');

      this.thread = response.thread || thread;
      this.lastSignature = threadSignature(thread);
      this.lastSavedAt = new Date().toISOString();
      this.lastSavedTurnCount = this.thread?.turns?.length || thread.turns.length;
      this.setStatus({
        state: 'fallback',
        threadId,
        thread: this.thread,
        turnCount: this.thread.turns.length,
        message: 'API 不可用，已用页面内容保存（可能不完整）',
        lastSavedAt: this.lastSavedAt,
        lastSavedTurnCount: this.lastSavedTurnCount
      });
    } catch (fallbackError) {
      this.setStatus({
        state: 'error',
        code: 'fallback',
        threadId,
        message: `抓取失败：${cause?.message || fallbackError?.message || '未知错误'}`
      });
      this.retry(30000);
    }
  }

  getStatus() {
    return {
      state: this.status.state,
      code: this.status.code || '',
      message: this.status.message || '',
      platform: this.route.platform || this.thread?.platform || '',
      threadId: this.route.threadId,
      title: this.thread?.title || '',
      turnCount: this.thread?.turns?.length || 0,
      isIncognito: Boolean(this.thread?.isIncognito),
      expiresAt: this.thread?.expiresAt || '',
      captureSource: this.thread?.captureSource || this.status.thread?.captureSource || '',
      truncated: Boolean(this.thread?.truncated),
      lastSavedAt: this.lastSavedAt || this.status.lastSavedAt || '',
      lastSuccessfulAt: this.lastSavedAt || this.status.lastSavedAt || '',
      lastSavedTurnCount: this.lastSavedTurnCount || this.status.lastSavedTurnCount || 0,
      lastSuccessfulTurnCount: this.lastSavedTurnCount || this.status.lastSavedTurnCount || 0
    };
  }

  setStatus(patch) {
    this.status = { ...this.status, ...patch };
    this.overlay.update(this.status);
  }
}
