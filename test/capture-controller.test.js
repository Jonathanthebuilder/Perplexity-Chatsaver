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

test('captureModesToSkip allows manual saves for unknown privacy', () => {
  const instance = controller({ normal: true, incognito: true });
  assert.equal(instance.captureModesToSkip({ privacyState: 'unknown' }, true), '');
  assert.equal(instance.captureModesToSkip({ privacyState: 'unknown' }, false), '隐私状态未知，未自动持久化');
});

test('captureModesToSkip treats chrome incognito as incognito', () => {
  // controller only sees thread privacy; service worker handles chrome flag separately.
  const instance = controller({ normal: true, incognito: false });
  assert.equal(instance.captureModesToSkip({ isIncognito: false, chromeIncognito: true }, false), 'Incognito 保存已在设置中关闭');
});

test('captureModesToSkip skips unknown privacy even for Chrome incognito tabs', () => {
  const instance = controller({ normal: true, incognito: true });
  assert.equal(
    instance.captureModesToSkip({ privacyState: 'unknown', chromeIncognito: true }, false),
    '隐私状态未知，未自动持久化'
  );
});

test('captureModesToSkip does not let normal toggle block an incognito Chrome tab', () => {
  const instance = controller({ normal: false, incognito: true });
  assert.equal(
    instance.captureModesToSkip({ privacyState: 'normal', chromeIncognito: true }, false),
    ''
  );
});

test('handleFailure turns a deleted-session block into a stable paused state', async () => {
  const instance = controller({ normal: true, incognito: true });
  instance.route = { threadId: 'deleted-thread' };
  instance.thread = null;
  await instance.handleFailure(new Error('该会话已被删除，自动捕获已阻止'));
  assert.equal(instance.status.state, 'paused');
  assert.equal(instance.status.message, '该会话已被删除，自动捕获已阻止');
});
