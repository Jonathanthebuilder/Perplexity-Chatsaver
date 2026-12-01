(() => {
  if (window.__ppmPageBridgeInstalled) return;
  try {
    Object.defineProperty(window, '__ppmPageBridgeInstalled', { value: true });
  } catch {
    window.__ppmPageBridgeInstalled = true;
  }

  const notify = () => {
    try {
      window.postMessage(
        { source: 'ppm-page-bridge', type: 'route', url: window.location.href },
        window.location.origin
      );
    } catch {
      // Ignore cross-origin or detached-window failures.
    }
  };

  for (const method of ['pushState', 'replaceState']) {
    const original = window.history?.[method];
    if (typeof original !== 'function') continue;
    try {
      window.history[method] = function patchedHistoryMethod(...args) {
        const result = original.apply(this, args);
        notify();
        return result;
      };
    } catch {
      // Some pages freeze history; the content script still polls the URL.
    }
  }

  window.addEventListener('popstate', notify);
  window.addEventListener('hashchange', notify);
  document.addEventListener('DOMContentLoaded', notify, { once: true });
  notify();
})();
