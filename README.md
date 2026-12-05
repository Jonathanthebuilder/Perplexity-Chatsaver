# AI Chat Saver

**English** | [简体中文](README.zh-CN.md)

AI Chat Saver **v0.3.0** (formerly Perplexity Memo) is a local-first Chrome extension for saving and reusing multi-turn conversations from **Perplexity** (`perplexity.ai`) and **SuperGrok** (`grok.com`). Search individual turns, thinking traces, and sources, build a Markdown research brief from selected turns, and back up or restore your library with JSON.

The page overlay shows what was saved, and the popup gives you quick access to the library. Incognito auto-save is opt-in. Conversation data stays on your machine.

> Unofficial. Not affiliated with Perplexity or xAI. The extension reads data from your own logged-in browser pages. Use it for personal backup only.

![Perplexity Memo v0.2.0 library showing a selected turn, sources, and a follow-up note](docs/library.png)

## Download

- [Download the Chrome installation ZIP](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.2.0/perplexity-memo-v0.2.0-unpacked.zip) · [SHA-256 checksum](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.2.0/perplexity-memo-v0.2.0-unpacked.zip.sha256)
- [Download the bundle with the illustrated guide](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.2.0/perplexity-memo-v0.2.0.zip) · [Release notes](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/tag/v0.2.0)

The Chrome installation ZIP has `manifest.json` at its root. In the bundle with the guide, it is inside `extension/`.

## Why this exists

- Perplexity Incognito sessions do not appear in history or the sidebar.
- Perplexity documents that Incognito sessions **expire within 24 hours and cannot be recovered**.
- The built-in export works on a single answer, not a full multi-turn transcript.
- Perplexity Memo saves after every completed turn, keeps a durable local copy, and exports the whole conversation as Markdown, JSON, or standalone HTML.

## Features

- **Multi-platform capture**: supports both **Perplexity** (`/session/<id>`) and **SuperGrok** (`grok.com/c/<id>`), including active branch reconstruction (`?rid=`), inline citations, and Thinking / DeepSearch traces.
- **Incremental auto-save**: saves each completed turn; reopening a session backfills anything missing.
- **Incognito-aware**: labels Incognito sessions and shows the server-side expiry countdown.
- **Complete transcripts**: questions, answers, model, timestamps, and structured sources (title / URL / domain / snippet).
- **Three export formats**: Markdown with frontmatter, normalized JSON, and standalone single-file HTML.
- **Turn-level search.** Search titles, questions, answers, and sources. Open a matching turn directly and return to it after refreshing the library.
- **Research briefs.** Select turns across conversations, add follow-up notes, and export them with source links as Markdown.
- **JSON backup and restore.** Export a full local backup or import an existing backup from the library settings.
- **DOM fallback**: if Perplexity's internal endpoint changes or fails, the extension saves what it can from the rendered page and marks the result as partial.
- **Settings**: separate toggles for normal and Incognito capture, auto-save, retention, overlay visibility, and export options.
- **Local-only**: no server, no account, no telemetry.

## v0.2.0 screenshots

The extension is shown with sample conversations.

| Page overlay | Popup |
| --- | --- |
| ![Page overlay with conversation capture status](docs/overlay-crop.png) | ![Popup with saved conversations](docs/popup.png) |

[Turn search and source matches](docs/library-search.png) · [JSON backup and restore settings](docs/library-backup.png)

## Install

### From the release (recommended)

1. Extract the Chrome installation ZIP to its own folder.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Select the folder that directly contains `manifest.json`.
6. Pin **Perplexity Memo** from the browser toolbar.
7. Open [Perplexity](https://www.perplexity.ai/) and start chatting. A pill appears in the bottom-right corner; `已保存 N 轮` means "N turns saved" (the extension UI is currently in Chinese).

The bundle with the illustrated guide includes `INSTALL.html` in Chinese. From that bundle, select its `extension/` folder in step 5.

> Requires desktop Chrome or Edge **111+**. Mobile browsers cannot load this kind of unpacked extension.

### From source

```bash
npm install
npm run build
```

Then load the `dist/` folder via **Load unpacked** in `chrome://extensions`.

### Browser incognito windows (optional)

If you want to use the extension inside **Chrome's own incognito windows**:

1. Open `chrome://extensions`.
2. Open **Perplexity Memo → Details**.
3. Enable **Allow in incognito**.

Perplexity's own Incognito mode does **not** require this setting.

## Usage

1. Open Perplexity and start a conversation. To auto-save Incognito conversations, first enable Incognito capture in the extension popup.
2. Use the floating pill to inspect the current transcript, copy Markdown, or export.
3. In the library, search for a turn or select turns and export a research brief.
4. Use **Export JSON backup** in library settings before uninstalling or moving your archive. Restore it with **Import backup**.

## Privacy

- All conversations are stored in `chrome.storage.local` on your machine.
- No third-party services, no uploads, no remote code, no telemetry.
- The content script only accesses same-origin endpoints on `www.perplexity.ai` / `perplexity.ai` and `grok.com` / `www.grok.com`. The extension does not request `<all_urls>`, `webRequest`, or `tabs`.
- Local records are kept forever by default. You can switch to 30 / 90 days, or clear all / only Incognito records from settings.
- Incognito auto-save is off by default. Enable it in the popup if you want these conversations stored locally.

## How it works

```
Perplexity page
  └─ content script
        ├─ route watcher (/session/<id>)
        ├─ GET /rest/thread/<id> (same-origin, with login cookies)
        ├─ normalize Q/A + structured sources
        └─ Shadow DOM floating pill
              │ chrome.runtime.sendMessage
              ▼
        background service worker (single writer)
              ├─ idempotent merge by turn id
              ├─ index maintenance
              └─ retention cleanup
              │ chrome.storage.local
              ▼
        popup / library pages (read, search, export)
```

Key points:

- Capture uses the same `/rest/thread/<id>` endpoint that the Perplexity page calls for conversation data.
- No SSE interception is required. If the endpoint fails or changes shape, the extension falls back to DOM extraction.
- Merging is monotonic: a complete answer is never overwritten by a partial or empty one, and older turns are not dropped because the page renders only part of the transcript.
- Exports are generated in extension pages (popup / library), avoiding the MV3 service worker limitation around `URL.createObjectURL`.

## Development

```bash
npm test          # unit tests for capture, normalization, merging, backup, and export
npm run build     # build to dist/
npm run watch     # rebuild on change
npm run test:e2e  # end-to-end: launch Chrome with the extension against a mock Perplexity page
npm run package   # build a shareable zip in release/
```

- E2E uses `playwright-core` and runs Chrome for Testing headlessly by default. Set `PPM_HEADED=1` to run it with a visible window.
- Install the test browser with `npx playwright-core install chromium`.
- The browser suite uses mock Perplexity responses.

## Known limitations

- `/rest/thread/<id>` is an internal Perplexity endpoint, not a public contract. Perplexity changes may require updates.
- Sources are only available when an answer includes web search results. Answers without sources still export normally.
- DOM fallback can only read what is rendered. Virtualized long conversations may be incomplete and are marked as partial.
- The extension supports Perplexity.
- No PDF / Word export, image attachment download, or cloud sync yet.
- Normal-mode capture reuses the same adapter and is exercised in the mock E2E suite. If you rely on normal-mode backup, open one normal conversation and confirm it works with your account.

## Project structure

```
src/
  background/service-worker.js   messages, merge writer, index, cleanup
  content/
    content.js                   entry: routing, settings, state
    page-bridge.js               MAIN world: SPA route changes
    capture-controller.js        capture state machine, single-flight, backoff, DOM fallback
    dom-extractor.js             rendered-page fallback
    overlay.js                   Shadow DOM floating pill + drawer
  core/
    api.js  normalize.js  merge.js  storage.js  settings.js  route.js
    markdown.js  html-escape.js
    export/{markdown,json,html,filename}.js
  popup/  library/
test/                            unit tests, E2E, fixtures
scripts/make_icons.py            generates 16/48/128 icons
scripts/package.mjs              builds the shareable release zip
```

## Links

- [Releases](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases)
- [Installation guide (Chinese, Markdown)](INSTALL.md)
- [Chinese README](README.zh-CN.md)

---

Unofficial project. Not affiliated with Perplexity. Use at your own discretion.
