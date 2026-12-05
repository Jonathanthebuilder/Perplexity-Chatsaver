# AI Chat Saver

**English** | [简体中文](README.zh-CN.md)

AI Chat Saver **v0.3.0** (formerly Perplexity Memo) is a local-first Chrome extension for saving and reusing multi-turn conversations from **Perplexity** (`perplexity.ai`) and **SuperGrok** (`grok.com`). Search individual turns, thinking traces, and sources, build a Markdown research brief from selected turns, and back up or restore your library with JSON.

The page overlay shows what was saved, and the popup gives you quick access to the library. Incognito auto-save is opt-in. Conversation data stays on your machine.

> Unofficial. Not affiliated with Perplexity or xAI. The extension reads data from your own logged-in browser pages. Use it for personal backup only.

![AI Chat Saver library showing a selected turn, sources, and a follow-up note](docs/library.png)

## Download

- [Download the Chrome installation ZIP](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.3.0/ai-chat-saver-v0.3.0-unpacked.zip) · [SHA-256 checksum](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.3.0/ai-chat-saver-v0.3.0-unpacked.zip.sha256)
- [Download the bundle with the illustrated guide](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.3.0/ai-chat-saver-v0.3.0.zip) · [Release notes](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/tag/v0.3.0)

The Chrome installation ZIP has `manifest.json` at its root. In the bundle with the guide, it is inside `extension/`.

## Why this exists

- **SuperGrok (`grok.com`)** has no built-in single-conversation export for full transcripts with thinking traces and structured citations.
- **Perplexity** Incognito sessions do not appear in history or the sidebar, and **expire within 24 hours and cannot be recovered**.
- Built-in Perplexity export works on a single answer, not a full multi-turn transcript.
- AI Chat Saver saves after every completed turn, keeps a durable local copy, and exports the whole conversation as Markdown, JSON, or standalone HTML.

## Features

- **Multi-platform capture**: supports both **Perplexity** (`/session/<id>`) and **SuperGrok** (`grok.com/c/<id>`), including active branch reconstruction (`?rid=`), inline citations, and Thinking / DeepSearch traces.
- **Incremental auto-save**: saves each completed turn; reopening a session backfills anything missing.
- **Thinking trace export**: captures Grok Thinking / DeepSearch reasoning and renders collapsible `<details>` blocks in the library, Markdown, and HTML exports (with a settings toggle).
- **Incognito-aware**: labels Perplexity Incognito sessions and shows the server-side expiry countdown.
- **Complete transcripts**: questions, thinking traces, answers, model, timestamps, and structured sources (title / URL / domain / snippet).
- **Three export formats**: Markdown with frontmatter, normalized JSON, and standalone single-file HTML.
- **Turn-level search & platform filters**: filter by platform (`All` / `Perplexity` / `SuperGrok`) or privacy mode; search titles, questions, thinking traces, answers, and sources. Open a matching turn directly and return to it after refreshing the library.
- **Research briefs**: select turns across Perplexity and SuperGrok conversations, add follow-up notes, and export them with source links as Markdown.
- **JSON backup and restore**: export a full local backup or import an existing backup (v1/v2 compatible) from the library settings.
- **DOM fallback**: if Perplexity's or Grok's internal endpoint changes or fails, the extension saves what it can from the rendered page and marks the result as partial.
- **Settings**: separate toggles for normal and Incognito capture, auto-save, retention, overlay visibility, and export options (sources, snippets, thinking, raw blocks).
- **Local-only**: no server, no account, no telemetry.

## Screenshots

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
6. Pin **AI Chat Saver** from the browser toolbar.
7. Open [Perplexity](https://www.perplexity.ai/) or [SuperGrok](https://grok.com/) and start chatting. A pill appears in the bottom-right corner; `已保存 N 轮` means "N turns saved" (the extension UI is currently in Chinese).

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
2. Open **AI Chat Saver → Details**.
3. Enable **Allow in incognito**.

Perplexity's own Incognito mode does **not** require this setting.

## Usage

1. Open Perplexity or SuperGrok (`grok.com`) and start a conversation. To auto-save Perplexity Incognito conversations, first enable Incognito capture in the extension popup.
2. Use the floating pill to inspect the current transcript, copy Markdown, or export.
3. In the library, filter by platform, search for a turn, or select turns across platforms and export a research brief.
4. Use **Export JSON backup** in library settings before uninstalling or moving your archive. Restore it with **Import backup**.

## Privacy

- All conversations are stored in `chrome.storage.local` on your machine (existing `ppm:*` storage keys are preserved when upgrading from Perplexity Memo).
- No third-party services, no uploads, no remote code, no telemetry.
- The content script only accesses same-origin endpoints on `www.perplexity.ai` / `perplexity.ai` and `grok.com` / `www.grok.com`. The extension does not request `<all_urls>`, `webRequest`, or `tabs`.
- Local records are kept forever by default. You can switch to 30 / 90 days, or clear all / only Incognito records from settings.
- Incognito auto-save is off by default. Enable it in the popup if you want these conversations stored locally.

## How it works

```
Perplexity / SuperGrok page
  └─ content script + platform adapters (src/platforms/)
        ├─ route watcher
        │    ├─ Perplexity: /session/<id> → GET /rest/thread/<id>
        │    └─ SuperGrok:  /c/<id>[?rid=] → GET .../response-node + batched POST .../load-responses
        ├─ normalize Q/A, thinking traces, inline citations & structured sources
        └─ Shadow DOM floating pill
              │ chrome.runtime.sendMessage
              ▼
        background service worker (single writer)
              ├─ platform & route verification
              ├─ idempotent merge by turn id
              ├─ index maintenance & retention cleanup
              │ chrome.storage.local
              ▼
        popup / library pages (filter, search, read, export)
```

Key points:

- Primary capture uses each platform's own same-origin endpoints (`GET /rest/thread/<id>` on Perplexity; `GET /rest/app-chat/conversations/<id>/response-node?includeThreads=true` + 50-item batched `POST .../load-responses` on `grok.com`).
- Grok responses with regenerated/edited branches are reconstructed cleanly along `parentResponseId` using `?rid=` when present or the newest leaf otherwise.
- No SSE interception is required. If an endpoint fails or changes shape, the extension falls back to platform-specific DOM extraction.
- Merging is monotonic: a complete answer is never overwritten by a partial or empty one, and older turns are not dropped because the page renders only part of the transcript.
- Exports are generated in extension pages (popup / library), avoiding the MV3 service worker limitation around `URL.createObjectURL`.

## Development

```bash
npm test          # unit tests for Perplexity + Grok capture, normalization, merging, backup, and export
npm run build     # build to dist/
npm run watch     # rebuild on change
npm run test:e2e  # end-to-end: launch Chrome with the extension against mock Perplexity and Grok pages
npm run package   # build a shareable zip in release/
```

- E2E uses `playwright-core` and runs Chrome for Testing headlessly by default. Set `PPM_HEADED=1` to run it with a visible window.
- Install the test browser with `npx playwright-core install chromium`.
- The browser suite uses mock Perplexity and `grok.com` responses.

## Known limitations

- Currently supports **Perplexity** (`perplexity.ai`) and **SuperGrok** (`grok.com` web app; `x.com/i/grok` is not included yet).
- Both `/rest/thread/<id>` (Perplexity) and `/rest/app-chat/conversations/...` (Grok) are internal web endpoints, not public contracts; platform updates may require adapter updates.
- Grok temporary/private chats without a persistent `/c/<uuid>` path cannot be fetched via API and rely on DOM fallback.
- Sources are only available when an answer includes web search results or inline citations. Answers without sources still export normally.
- DOM fallback can only read what is rendered. Virtualized long conversations may be incomplete and are marked as partial.
- No PDF / Word export, binary image attachment download, or cloud sync yet.

## Project structure

```
src/
  background/service-worker.js   messages, source validation, merge writer, index, cleanup
  platforms/
    index.js                     platform registry & multi-platform route parser
    perplexity.js                Perplexity adapter
    grok.js                      SuperGrok (grok.com) API, branch, citation, thinking & DOM adapter
  content/
    content.js                   entry: routing, settings, state
    page-bridge.js               MAIN world: SPA route changes
    capture-controller.js        capture state machine, single-flight, backoff, DOM fallback
    dom-extractor.js             Perplexity rendered-page fallback
    overlay.js                   Shadow DOM floating pill + drawer
  core/
    api.js  normalize.js  merge.js  storage.js  settings.js  route.js
    markdown.js  html-escape.js
    export/{markdown,json,html,filename}.js
  popup/  library/
test/                            unit tests (incl. grok.test.js), E2E, fixtures
scripts/make_icons.py            generates 16/48/128 icons
scripts/package.mjs              builds the shareable release zip
```

## Links

- [Releases](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases)
- [Installation guide (Chinese, Markdown)](INSTALL.md)
- [Chinese README](README.zh-CN.md)

---

Unofficial project. Not affiliated with Perplexity or xAI. Use at your own discretion.
