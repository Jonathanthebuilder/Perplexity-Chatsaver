---
query: "GitHub pionxzh chatgpt-exporter and similar AI conversation exporter projects: features, DOM selectors, export formats, incognito support"
kind: search
model_requested: best
model_actual: pplx_pro
substituted: false
date: 2026-12-01 09:24
source_count: 31
---

**pionxzh/chatgpt-exporter** is a ChatGPT-specific userscript with text, PNG, Markdown, HTML, and several JSON export variants, including bulk export. For similar projects, TheBluCoder’s AI Chat Exporter emphasizes multi-platform DOM extraction, ACE offers broader platform and format coverage, and Threadkeeper explicitly documents exporting Claude incognito/temporary chats. “Incognito support” needs two separate checks: browser-private-window operation and exporting a provider’s temporary conversations.[1][2][3][4]

## Project comparison

| GitHub project | Platforms and approach | Export formats | Distinctive features and limitations |
|---|---|---|---|
| `pionxzh/chatgpt-exporter` | ChatGPT userscript installed through Tampermonkey; structured exports use authenticated conversation data, while screenshots depend on the rendered page. | Copy as text, PNG, Markdown, HTML, JSON in OpenAI official, TavernAI/SillyTavern, and Ooba formats. | Export All; processing of official `conversations.json`; project-aware and bulk conversation operations are documented. PDF is not listed as a native export format. [1][5][6] |
| `TheBluCoder/AI-chat-exporter` | ChatGPT, Claude, Gemini; modular browser extension with platform-specific scraper configurations. | JSON, Markdown, PDF through the print flow. | Selected-message export; optional media embedding; ChatGPT virtualized-turn recovery; Gemini shared links and immersive documents; Claude artifact/preview extraction. Complex Claude artifacts remain a known edge case, and bulk export is listed as future work. [2] |
| `Covai-Labs/ace` | ChatGPT, Claude, Gemini, DeepSeek, Perplexity, and numerous other platforms; local DOM parsing through its shared `decant-core` engine. | Markdown, PDF, Word `.doc`, HTML, PNG, plain text, normalized JSON, Open-WebUI JSON. | Selective exports, themes, note-app integrations, rich clipboard, and cross-model continuation through a formatted handoff prompt. Its broad functionality comes with `<all_urls>` host permissions, which the README explains as supporting articles and embedded chat frames. [3] |
| `LogicalAbsurd/threadkeeper` | Firefox extension for ChatGPT, Claude, Gemini; internal JSON APIs for ordinary ChatGPT/Claude chats, DOM extraction for Gemini and Claude temporary-chat fallback. | Markdown and JSON. | Single, bulk, and selective export; optional Claude thinking blocks and inline artifacts. Claude incognito/temp chats are supported only as single-chat exports. Chrome and store distribution are described as planned. [4] |

These are repository-documented capabilities, not the results of a live browser compatibility test.

## DOM selectors and extraction architecture

The important distinction is whether selectors recover conversation content or merely integrate UI and produce screenshots.

### pionxzh/chatgpt-exporter

Its documented architecture uses ChatGPT’s authenticated backend data for structured conversation exports, so it should not be characterized as simply scraping message text from the page. Screenshot export is different: the indexed source documentation identifies this selector in `src/exporter/image.ts`:

```css
[data-testid^="conversation-turn-"]
```

That selector identifies conversation-turn elements for locating the screenshot target; it is not evidence that every export format uses the same DOM path. The screenshot implementation is documented as using `html2canvas`.[6][7]

Verification caveat: I could verify the repository README directly, but fetching the current `image.ts` file failed. Treat that exact selector as source-indexed documentation, not a freshly verified current-branch guarantee.

### TheBluCoder/AI-chat-exporter

This repository explicitly separates selectors/settings from platform implementations:

```text
src/scrapers/
├── config/
│   ├── chatgpt.config.js
│   ├── gemini.config.js
│   └── claude.config.js
├── platforms/
│   ├── ChatGPTScraper.js
│   ├── GeminiScraper.js
│   └── ClaudeScraper.js
└── base/
    └── BaseScraper.js
```

That makes it a useful reference for an exporter organized around per-platform extraction adapters. Its README also documents automatic scrolling and recovery sweeps for virtualized ChatGPT turns—handling missing or unloaded messages, rather than relying solely on one initial DOM query.[2]

The actual config-file retrieval failed, so I cannot responsibly supply its current literal ChatGPT, Claude, or Gemini selectors.

### ACE and Threadkeeper

- ACE centralizes parsing in `packages/decant-core` and documents fixture-based regression testing. Its README explicitly recognizes platform layout changes as a recurring cause of parser breakage.[3]
- Threadkeeper separates “list conversations,” “load conversation,” and “parse messages” from its formatters. Normal ChatGPT/Claude exports use internal APIs; Gemini uses DOM extraction with a lazy-load strategy. Claude temporary-chat exports fall back to rendered DOM and therefore have best-effort formatting.[4]

## Incognito support: two different meanings

### Browser Incognito or Private Browsing windows

The reviewed READMEs for pionxzh, TheBluCoder, and ACE do not establish tested browser-incognito compatibility. “Local-only” processing does not, by itself, establish that capability.[1][2][3]

Chrome’s extension documentation makes private-window behavior conditional on the extension being allowed to run there:

- `"spanning"` is the default extension mode.
- `"split"` separates regular and incognito extension processes.
- `"not_allowed"` prevents incognito enablement.
- `chrome.storage.local` and `chrome.storage.sync` remain shared between regular and incognito processes, even with split mode.[8]

Consequently, a reliable compatibility assessment needs the shipped manifest and a private-window test—not merely a privacy statement. For pionxzh’s userscript, Tampermonkey is also part of the execution chain because the project requires that userscript manager.[1][8]

### Claude incognito/temporary conversations

Threadkeeper provides the clearest explicit support statement: it can export these from the currently open chat, one at a time. Its documentation says they do not appear in the server-side conversation API or bulk/selective lists, so it uses DOM extraction instead, with reduced formatting guarantees.[4]

That is a provider-level temporary-chat feature, not a claim about whether the browser itself is running in a private window.

## Which project best matches the use case?

- For ChatGPT backups, bulk export, and alternate JSON schemas: pionxzh is the closest fit, particularly when PNG and HTML are useful alongside structured formats.[1][5]
- For studying or extending multi-platform scraper architecture: TheBluCoder provides explicit platform config files, scraper subclasses, selection semantics, and long-chat recovery behavior.[2]
- For broad platform coverage, document/image exports, and note-taking workflows: ACE has the widest documented feature set among these examples. Its continuation feature transfers context as a prompt; it is not described as importing a provider-native conversation object.[3]
- For explicitly documented Claude temporary-chat export in Firefox: Threadkeeper is the most directly supported match, with the single-chat-only limitation.[4]

## Sources

1. [Covai-Labs/ace: ACE (AI Chat Exporter) - GitHub](https://github.com/Covai-Labs/ace)
2. [GitHub - pionxzh/chatgpt-exporter: Export and Share your ChatGPT ...](https://github.com/pionxzh/chatgpt-exporter)
3. [GitHub - TheBluCoder/AI-chat-exporter: Export conversations from AI ...](https://github.com/TheBluCoder/AI-chat-exporter)
4. [Pionxzh - GitHub](https://github.com/pionxzh)
5. [Export ChatGPT, Claude and Gemini Chats: One Extension](https://tidyleaf.github.io/ai-chat-exporter.html)
6. [pionxzh/chatgpt-exporter architecture diagram](https://gitdiagram.com/pionxzh/chatgpt-exporter)
7. [Features and Capabilities | pionxzh/chatgpt-exporter | DeepWiki](https://deepwiki.com/pionxzh/chatgpt-exporter/1.2-features-and-capabilities)
8. [AI Chat Exporter: Save ChatGPT, Gemini & AI Studio chats to PDF ...](https://ai-exporter.github.io/)
9. [ChatGPT Exporter - Greasy Fork](https://greasyfork.org/en/scripts/456055-chatgpt-exporter)
10. [ChatGPT conversation exporter · chatgpt-exporter · AI Companion Atlas](https://www.ailover-atlas.com/en/projects/chatgpt-exporter/)
11. [AI Chat Exporter - Chrome Web Store](https://chromewebstore.google.com/detail/ai-chat-exporter/jnllafelflonllnhccgofcakopbpjahf)
12. [pionxzh/chatgpt-exporter | DeepWiki](https://deepwiki.com/pionxzh/chatgpt-exporter)
13. [pionxzh/chatgpt-exporter — GitHub repository | Beeknoee](https://platform.beeknoee.com/github/pionxzh/chatgpt-exporter)
14. [Universal AI Exporter: ChatGPT Claude Gemini - Microsoft Edge Add …](https://microsoftedge.microsoft.com/addons/detail/universal-ai-exporter/mkmagoohhnhbpbaamhmkaibepliojhjb)
15. [pionxzh/chatgpt-exporter userscript-v2.36.0 on GitHub](https://newreleases.io/project/github/pionxzh/chatgpt-exporter/release/userscript-v2.36.0)
16. [GitHub - jsfaint/auto-incognito: Auto incognito the website ...](https://github.com/jsfaint/auto-incognito)
17. [replikativ/incognito: Safe transport of unknown record types in distributed ...](https://github.com/replikativ/incognito)
18. [lekandigital/chatgpt-claude-backup: Chrome extension that backs up ...](https://github.com/lekandigital/claude-export-hub)
19. [GitHub - filipstojakovic/open-in-incognito-chrome-extension](https://github.com/filipstojakovic/open-in-incognito-chrome-extension)
20. [GitHub - ez-it-solutions/ez-incognito-chrome-extension ...](https://github.com/ez-it-solutions/ez-incognito-chrome-extension)
21. [WindowsTuningScripts/Enable-ChromeExtensions.ps1 at main ...](https://github.com/WindowsSME/WindowsTuningScripts/blob/main/Enable-ChromeExtensions.ps1)
22. [GitHub - rensatsu/chrome-open-incognito: Chrome extension to ...](https://github.com/rensatsu/chrome-open-incognito)
23. [GitHub - kagisearch/chrome_extension_basic: Use Kagi as your ...](https://github.com/kagisearch/chrome_extension_basic)
24. [LogicalAbsurd/threadkeeper: Firefox extension to export AI chat ...](https://github.com/LogicalAbsurd/threadkeeper)
25. [GitHub - francoischalifour/incognito-link: Google Chrome ...](https://github.com/francoischalifour/incognito-link)
26. [bravebot/docs/website/docs/using/incognito.md at main](https://github.com/brave/bravebot/blob/main/docs/website/docs/using/incognito.md)
27. [\[FEATURE\] Add a True Isolated / Incognito Chat Mode with User- ...](https://github.com/anthropics/claude-code/issues/64141)
28. [Issue #6527 · openai/codex - Incognito mode](https://github.com/openai/codex/issues/6527)
29. [How to use Incognito Browser #1638](https://github.com/browser-use/browser-use/discussions/1638)
30. [\[bug\]: Login-as Incognito now disconnects the user on the main tab](https://github.com/tprouvot/Salesforce-Inspector-reloaded/issues/1239)
31. [Manifest - Incognito | Chrome Extensions | Chrome for Developers](https://developer.chrome.com/docs/extensions/reference/manifest/incognito)
