import assert from 'node:assert/strict';
import test from 'node:test';

import { CaptureController } from '../src/content/capture-controller.js';

const overlay = {
  setSettings() {},
  update() {},
  hide() {},
  showLoading() {}
};

function controller(capture) {
  return new CaptureController({
    overlay,
    settings: { capture, autoSave: true }
  });
}

test('captureModesToSkip respects the Incognito toggle', () => {
  const instance = controller({ normal: true, incognito: false });
  assert.equal(instance.captureModesToSkip({ isIncognito: true }), 'Incognito 保存已在设置中关闭');
  assert.equal(instance.captureModesToSkip({ isIncognito: false }), '');
});

test('captureModesToSkip respects the normal toggle', () => {
  const instance = controller({ normal: false, incognito: true });
  assert.equal(instance.captureModesToSkip({ isIncognito: false }), '普通会话保存已在设置中关闭');
  assert.equal(instance.captureModesToSkip({ isIncognito: true }), '');
});

test('captureModesToSkip allows both modes when enabled', () => {
  const instance = controller({ normal: true, incognito: true });
  assert.equal(instance.captureModesToSkip({ isIncognito: true }), '');
  assert.equal(instance.captureModesToSkip({ isIncognito: false }), '');
});
