import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright-core';

const root = process.cwd();
const extensionPath = process.env.PPM_EXTENSION_PATH
  ? path.resolve(process.env.PPM_EXTENSION_PATH)
  : path.join(root, 'dist');
const fixture = JSON.parse(await readFile(path.join(root, 'test/fixtures/thread-incognito.json'), 'utf8'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function retry(fn, { timeout = 20000, interval = 250, label = 'condition' } = {}) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

function htmlFor(body) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Mock Perplexity</title></head><body>${body}</body></html>`;
}

const apiHtml = htmlFor('<main><h1>You’re incognito</h1><div id="thread"></div></main>');

const domHtml = htmlFor(`
  <main>
    <h1>You’re incognito</h1>
    <div data-message-bubble="right"><p>DOM question one?</p></div>
    <div class="answer"><p>DOM answer one with enough content to be extracted by the fallback path.</p><button aria-label="Copy">Copy</button></div>
    <div data-message-bubble="right"><p>DOM question two?</p></div>
    <div class="answer"><p>DOM answer two with enough content to be extracted by the fallback path.</p><button aria-label="Copy">Copy</button></div>
  </main>
`);

const pagedEntries = [0, 1, 2, 3].map((index) => {
  const base = fixture.entries[index % fixture.entries.length];
  return {
    ...base,
    uuid: `page-${index}`,
    query_str: `Paged question ${index + 1}`,
    entry_created_datetime: `2026-12-01T08:1${index}:00.000+00:00`,
    entry_updated_datetime: `2026-12-01T08:1${index}:05.000+00:00`
  };
});

const pagedPayload = {
  ...fixture,
  thread_metadata: { ...fixture.thread_metadata, title: 'Paginated conversation' },
  entries: pagedEntries
};

const normalPayload = {
  ...fixture,
  privacy_state: 'NORMAL',
  thread_metadata: { ...fixture.thread_metadata, title: 'Mock Normal Conversation' },
  entries: fixture.entries.map((entry) => ({ ...entry, privacy_state: 'NORMAL' }))
};

const GROK_UUID = '0b2f7a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b';
const GROK_DOM_UUID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

const grokResponses = [
  {
    responseId: 'gh1',
    sender: 'human',
    createTime: '2026-12-01T09:00:00.000Z',
    message: 'Analyze Grok 4 reasoning'
  },
  {
    responseId: 'ga1-alt',
    sender: 'assistant',
    parentResponseId: 'gh1',
    createTime: '2026-12-01T09:00:05.000Z',
    model: 'grok-4',
    thinkingTrace: 'Checking alternate branch reasoning.',
    message: 'Alternate branch answer.'
  },
  {
    responseId: 'ga1',
    sender: 'assistant',
    parentResponseId: 'gh1',
    createTime: '2026-12-01T09:00:10.000Z',
    model: 'grok-4',
    thinkingTrace: 'Reviewing Grok 4 benchmarks and sources.',
    message: 'Grok 4 excels at reasoning <grok:render card_id="card-1" type="render_inline_citation">1</grok:render>.',
    cardAttachmentsJson: [
      JSON.stringify({ id: 'card-1', url: 'https://x.ai/blog/grok-4' })
    ],
    webSearchResults: [
      { url: 'https://x.ai/blog/grok-4', title: 'xAI Grok 4', snippet: 'Benchmark overview' }
    ]
  }
];

const grokDomHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Grok DOM Chat - Grok</title></head><body><main>
  <div id="response-u1" class="items-end"><div class="response-content-markdown"><p>Grok DOM question?</p></div></div>
  <div id="response-a1"><div class="response-content-markdown"><p>Grok DOM answer body.</p><div data-testid="code-block"><span>python</span><pre><code>print("ok")</code></pre></div><a href="https://x.ai">xAI</a></div></div>
</main></body></html>`;

function grokRouteHandler(route) {
  const request = route.request();
  const url = new URL(request.url());

  if (url.pathname === `/rest/app-chat/conversations/${GROK_UUID}/response-node`) {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        responseNodes: grokResponses.map(({ responseId, sender, parentResponseId }) => ({
          responseId,
          sender,
          parentResponseId
        }))
      })
    });
  }

  if (url.pathname === `/rest/app-chat/conversations/${GROK_UUID}/load-responses` && request.method() === 'POST') {
    const body = JSON.parse(request.postData() || '{}');
    const ids = Array.isArray(body.responseIds) ? body.responseIds : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        responses: grokResponses.filter((item) => ids.includes(item.responseId))
      })
    });
  }

  if (url.pathname.includes(`/rest/app-chat/conversations/${GROK_DOM_UUID}`)) {
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"mock"}' });
  }

  if (request.resourceType() === 'document') {
    const isDom = url.pathname.includes(GROK_DOM_UUID);
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: isDom
        ? grokDomHtml
        : '<!doctype html><html><head><meta charset="utf-8"><title>Grok 4 Reasoning - Grok</title></head><body><main><div id="grok-app"></div></main></body></html>'
    });
  }

  return route.fulfill({ status: 204, body: '' });
}

function routeHandler(route) {
  const request = route.request();
  const url = new URL(request.url());

  if (url.pathname.startsWith('/rest/thread/')) {
    const id = decodeURIComponent(url.pathname.split('/').pop());
    if (id === 'dom-thread') {
      return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"mock"}' });
    }
    if (id === 'paginated-thread') {
      const offset = Number(url.searchParams.get('offset') || 0);
      const entries = offset === 0 ? pagedEntries.slice(0, 2) : pagedEntries.slice(2);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...pagedPayload, entries, has_next_page: offset === 0 })
      });
    }
    if (id.startsWith('normal-')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(normalPayload)
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(fixture)
    });
  }

  if (request.resourceType() === 'document') {
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: url.pathname.includes('dom-thread') ? domHtml : apiHtml
    });
  }

  return route.fulfill({ status: 204, body: '' });
}

async function getRecord(page, id) {
  return page.evaluate(async (key) => (await chrome.storage.local.get(key))[key], `ppm:thread:v1:${id}`);
}

async function waitForRecord(page, id, expectedTurns, timeout = 25000) {
  return retry(
    async () => {
      const record = await getRecord(page, id);
      return record && record.turns?.length >= expectedTurns ? record : null;
    },
    { timeout, label: `thread ${id} with ${expectedTurns} turns` }
  );
}

async function clickAndWaitForDownload(page, locator, label) {
  const before = await page.evaluate(async () =>
    (await chrome.downloads.search({ limit: 100 })).map((item) => item.id)
  );
  const started = Date.now();
  await locator.click();

  const item = await retry(
    async () => {
      const items = await page.evaluate(async () =>
        chrome.downloads.search({ limit: 100, orderBy: ['-startTime'] })
      );
      const candidates = items.filter(
        (entry) => !before.includes(entry.id) && entry.state === 'complete'
      );
      const fresh = candidates.find(
        (entry) => new Date(entry.startTime).getTime() >= started - 3000
      );
      return fresh || null;
    },
    { timeout: 20000, label: `${label} download` }
  );

  const content = await readFile(item.filename, 'utf8');
  await rm(item.filename, { force: true });
  return { item, content };
}

async function setCapture(page, patch) {
  await page.evaluate(async (nextPatch) => {
    const key = 'ppm:settings:v1';
    const stored = (await chrome.storage.local.get(key))[key] || {};
    const capture = { normal: true, incognito: true, ...(stored.capture || {}), ...nextPatch };
    await chrome.storage.local.set({ [key]: { ...stored, capture } });
  }, patch);
}

async function resolveChromiumExecutable() {
  if (process.env.PPM_CHROMIUM_PATH && existsSync(process.env.PPM_CHROMIUM_PATH)) {
    return process.env.PPM_CHROMIUM_PATH;
  }
  const defaultPath = chromium.executablePath();
  if (defaultPath && existsSync(defaultPath)) return defaultPath;

  const cacheDir = path.join(homedir(), 'Library', 'Caches', 'ms-playwright');
  try {
    const entries = (await readdir(cacheDir))
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
    for (const dir of entries) {
      const candidate = path.join(
        cacheDir,
        dir,
        'chrome-mac-arm64',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing'
      );
      if (existsSync(candidate)) return candidate;
    }
  } catch {
    // Fall through to defaultPath.
  }
  return defaultPath;
}

async function main() {
  const userDataDir = await mkdtemp(path.join(tmpdir(), 'ppm-e2e-'));
  let context;

  try {
    const headed = process.env.PPM_HEADED === '1' || process.env.HEADED === '1';
    const executablePath = await resolveChromiumExecutable();
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: !headed,
      executablePath,
      acceptDownloads: true,
      downloadsPath: path.join(userDataDir, 'downloads'),
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--window-position=-2200,-2200',
        '--window-size=1200,900'
      ]
    });

    await context.route('https://www.perplexity.ai/**', routeHandler);
    await context.route('https://grok.com/**', grokRouteHandler);

    let worker = context.serviceWorkers()[0];
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 20000 });
    const extensionId = new URL(worker.url()).host;
    assert.ok(extensionId, 'extension id');
    console.log('✓ extension loaded', extensionId);

    const settingsPage = await context.newPage();
    await settingsPage.goto(`chrome-extension://${extensionId}/popup.html`);
    await settingsPage.evaluate(async () => {
      const key = 'ppm:settings:v1';
      const stored = (await chrome.storage.local.get(key))[key] || {};
      await chrome.storage.local.set({
        [key]: { ...stored, version: 2, capture: { normal: true, incognito: true }, autoSave: true }
      });
    });
    await settingsPage.close();

    const page = await context.newPage();
    await page.goto('https://www.perplexity.ai/session/e2e-api');
    await page.waitForSelector('.ppm-pill-text', { timeout: 15000 });
    await retry(
      async () => (await page.locator('.ppm-pill-text').innerText()).includes('已保存'),
      { label: 'overlay saved state' }
    );

    await mkdir(path.join(root, 'test/artifacts'), { recursive: true });
    await page.locator('.ppm-pill').click();
    await page.waitForSelector('.ppm-drawer:not([hidden])', { timeout: 5000 });
    await page.screenshot({ path: path.join(root, 'test/artifacts/overlay.png') });

    const library = await context.newPage();
    await library.goto(`chrome-extension://${extensionId}/library.html`);

    const record = await waitForRecord(library, 'e2e-api', 3);
    assert.equal(record.title, 'Mock Incognito Conversation');
    assert.equal(record.isIncognito, true);
    assert.equal(record.turns.length, 3);
    assert.equal(record.turns[2].sources.length, 2);
    assert.match(record.turns[0].answerMarkdown, /二分查找/);
    console.log('✓ API capture: 3 turns + 2 structured sources');

    await library.goto(`chrome-extension://${extensionId}/library.html?thread=e2e-api`);
    await library.waitForSelector('.detail h1', { timeout: 15000 });
    assert.equal((await library.locator('.detail h1').innerText()).trim(), 'Mock Incognito Conversation');
    assert.equal(await library.locator('.turn').count(), 3);
    await library.screenshot({ path: path.join(root, 'test/artifacts/library-detail.png') });
    console.log('✓ library detail renders 3 turns');

    const turnAnchor = record.turns[1].anchor || record.turns[1].id;
    await library.goto(`chrome-extension://${extensionId}/library.html?thread=e2e-api&turn=${encodeURIComponent(turnAnchor)}`);
    await library.waitForSelector('#turn-2.active-turn', { timeout: 10000 });
    await library.reload();
    await library.waitForSelector('#turn-2.active-turn', { timeout: 10000 });
    console.log('✓ refresh keeps the selected turn highlighted');

    const md = await clickAndWaitForDownload(
      library,
      library.locator('.detail-actions').getByRole('button', { name: '导出 MD', exact: true }),
      'Markdown'
    );
    assert.match(md.content, /## Turn 1/);
    assert.match(md.content, /## Turn 3/);
    assert.match(md.content, /第一轮问题/);
    assert.match(md.content, /acm\.org/);

    const json = await clickAndWaitForDownload(
      library,
      library.locator('.detail-actions').getByRole('button', { name: 'JSON', exact: true }),
      'JSON'
    );
    const parsed = JSON.parse(json.content);
    assert.equal(parsed.turns.length, 3);
    assert.equal(parsed.turns[2].sources.length, 2);

    const html = await clickAndWaitForDownload(
      library,
      library.locator('.detail-actions').getByRole('button', { name: 'HTML', exact: true }),
      'HTML'
    );
    assert.match(html.content, /<!doctype html>/i);
    assert.match(html.content, /Mock Incognito Conversation/);
    assert.ok(!html.content.includes('<script>alert'));
    console.log('✓ exports: Markdown / JSON / HTML');

    const all = await clickAndWaitForDownload(
      library,
      library.locator('.list-toolbar').getByRole('button', { name: '导出全部 MD', exact: true }),
      'export all'
    );
    assert.match(all.content, /AI Chat Saver export/);
    assert.match(all.content, /第一轮问题/);
    assert.match(all.content, /第三轮问题/);
    console.log('✓ export all Markdown');

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.waitForSelector('.item-title', { timeout: 15000 });
    assert.ok((await popup.locator('#count').innerText()).trim() !== '0');
    assert.ok((await popup.locator('body').innerText()).includes('Mock Incognito Conversation'));
    await popup.locator('body').screenshot({ path: path.join(root, 'test/artifacts/popup.png') });
    console.log('✓ popup library list');

    const domPage = await context.newPage();
    await domPage.goto('https://www.perplexity.ai/session/dom-thread');
    const domRecord = await waitForRecord(library, 'dom-thread', 2, 30000);
    assert.equal(domRecord.captureSource, 'dom');
    assert.equal(domRecord.turns.length, 2);
    assert.match(domRecord.turns[0].answerMarkdown, /DOM answer one/);
    assert.equal(await domPage.locator('.ppm-pill-text').innerText(), '已保存 2 轮（页面）');
    console.log('✓ DOM fallback capture');

    await setCapture(library, { incognito: false });
    const skipPage = await context.newPage();
    await skipPage.goto('https://www.perplexity.ai/session/skip-thread');
    await skipPage.waitForTimeout(4500);
    const skipped = await getRecord(library, 'skip-thread');
    assert.equal(skipped, undefined);
    assert.equal((await skipPage.locator('.ppm-pill-text').innerText()).trim(), '未保存');
    await setCapture(library, { incognito: true });
    console.log('✓ capture toggle skips Incognito sessions');

    const pagedPage = await context.newPage();
    await pagedPage.goto('https://www.perplexity.ai/session/paginated-thread');
    const pagedRecord = await waitForRecord(library, 'paginated-thread', 4);
    assert.equal(pagedRecord.turns.length, 4);
    assert.equal(pagedRecord.title, 'Paginated conversation');
    console.log('✓ pagination merges 2 API pages into 4 turns');

    const normalPage = await context.newPage();
    await normalPage.goto('https://www.perplexity.ai/session/normal-thread');
    const normalRecord = await waitForRecord(library, 'normal-thread', 3);
    assert.equal(normalRecord.isIncognito, false);
    assert.equal(normalRecord.title, 'Mock Normal Conversation');
    assert.equal(await normalPage.locator('.ppm-pill-text').innerText(), '已保存 3 轮');
    console.log('✓ normal mode capture');

    await setCapture(library, { normal: false });
    const normalSkipPage = await context.newPage();
    await normalSkipPage.goto('https://www.perplexity.ai/session/normal-skip');
    await normalSkipPage.waitForTimeout(4500);
    assert.equal(await getRecord(library, 'normal-skip'), undefined);
    assert.equal((await normalSkipPage.locator('.ppm-pill-text').innerText()).trim(), '未保存');
    await setCapture(library, { normal: true });
    console.log('✓ capture toggle skips normal sessions');

    // --- SuperGrok (grok.com) E2E ---
    const grokPage = await context.newPage();
    await grokPage.goto(`https://grok.com/c/${GROK_UUID}`);
    await grokPage.waitForSelector('.ppm-pill-text', { timeout: 15000 });
    await retry(
      async () => (await grokPage.locator('.ppm-pill-text').innerText()).includes('已保存'),
      { label: 'Grok overlay saved state' }
    );

    const grokRecord = await waitForRecord(library, `grok:${GROK_UUID}`, 1);
    assert.equal(grokRecord.platform, 'grok');
    assert.equal(grokRecord.title, 'Grok 4 Reasoning');
    assert.equal(grokRecord.turns[0].thinkingMarkdown, 'Reviewing Grok 4 benchmarks and sources.');
    assert.match(grokRecord.turns[0].answerMarkdown, /https:\/\/x\.ai\/blog\/grok-4/);
    assert.equal(grokRecord.turns[0].sources[0].title, 'xAI Grok 4');
    console.log('✓ Grok API capture: branch, thinking trace, and inline citations');

    await library.goto(`chrome-extension://${extensionId}/library.html?thread=${encodeURIComponent(`grok:${GROK_UUID}`)}`);
    await library.waitForSelector('.detail h1', { timeout: 15000 });
    assert.equal((await library.locator('.detail h1').innerText()).trim(), 'Grok 4 Reasoning');
    assert.equal(await library.locator('.thinking-block').count(), 1);

    const grokMd = await clickAndWaitForDownload(
      library,
      library.locator('.detail-actions').getByRole('button', { name: '导出 MD', exact: true }),
      'Grok Markdown'
    );
    assert.match(grokMd.content, /platform: "grok"/);
    assert.match(grokMd.content, /<summary>Thinking<\/summary>/);
    assert.match(grokMd.content, /Reviewing Grok 4 benchmarks and sources\./);

    await library.locator('#platformFilters button[data-platform="grok"]').click();
    assert.equal(await library.locator('#list .item').count(), 1);
    await library.locator('#platformFilters button[data-platform="all"]').click();
    console.log('✓ Grok library filter, thinking UI, and Markdown export');

    const grokDomPage = await context.newPage();
    await grokDomPage.goto(`https://grok.com/c/${GROK_DOM_UUID}`);
    const grokDomRecord = await waitForRecord(library, `grok:${GROK_DOM_UUID}`, 1, 30000);
    assert.equal(grokDomRecord.captureSource, 'dom');
    assert.equal(grokDomRecord.platform, 'grok');
    assert.match(grokDomRecord.turns[0].answerMarkdown, /```python/);
    assert.match(grokDomRecord.turns[0].answerMarkdown, /print\("ok"\)/);
    console.log('✓ Grok DOM fallback capture');

    console.log('\nAll E2E checks passed.');
  } finally {
    if (context) await context.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('\nE2E failed:', error);
  process.exitCode = 1;
});
