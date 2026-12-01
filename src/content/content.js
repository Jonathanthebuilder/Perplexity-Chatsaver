import { STORAGE } from '../core/constants.js';
import { getSettings } from '../core/settings.js';
import { CaptureController } from './capture-controller.js';
import { Overlay } from './overlay.js';

async function main() {
  const settings = await getSettings();
  const overlay = new Overlay({ settings });
  const controller = new CaptureController({ overlay, settings });

  overlay.bind({
    onSaveNow: () => controller.sync('manual')
  });

  controller.setRoute(window.location.href);

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.data?.source !== 'ppm-page-bridge' || event.data?.type !== 'route') return;
    if (typeof event.data.url === 'string') controller.setRoute(event.data.url);
  });

  window.addEventListener('popstate', () => controller.setRoute(window.location.href));

  const poll = () => {
    if (window.location.href !== controller.currentUrl) {
      controller.setRoute(window.location.href);
    } else {
      controller.safetySync();
    }
  };
  setInterval(poll, 800);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) controller.safetySync();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STORAGE.settings]) return;
    getSettings()
      .then((next) => controller.setSettings(next))
      .catch(() => {});
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'getPageStatus') {
      sendResponse(controller.getStatus());
    }
  });
}

main().catch((error) => {
  console.error('[Perplexity Memo] content script failed', error);
});
