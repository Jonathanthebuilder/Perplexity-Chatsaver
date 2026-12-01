---
query: "open source GitHub Chrome extension that saves or exports AI chat conversations (Perplexity, ChatGPT, Claude) to Markdown/JSON, architecture and Manifest V3"
kind: search
model_requested: best
model_actual: pplx_pro
substituted: false
date: 2026-12-01 09:24
source_count: 11
---

The closest match is **ChatVault Exporter**: an MIT-licensed Chrome extension that exports Perplexity, ChatGPT, and Claude conversations to both Markdown and JSON using Manifest V3. For a more modular development reference, ACE is worth examining alongside it.[1][2]

## Matching open-source projects

| Project | Platform and format coverage | Architecture / Manifest V3 | Best fit |
|---|---|---|---|
| [ChatVault Exporter](https://github.com/nathanspear/ChatVault-Exporter-Chrome-Extension) | Perplexity, ChatGPT, Claude, Gemini, Grok → Markdown, JSON, SDOC. Project/batch export for ChatGPT and Claude; Perplexity Spaces batch export explicitly unsupported. | MV3; popup, content script, background worker, offscreen document, bundled ZIP library. MIT license. | A compact, permissively licensed starting point matching all three requested platforms. [1] |
| [ACE — AI Chat Exporter](https://github.com/Covai-Labs/ace) | Perplexity, ChatGPT, Claude, and numerous other platforms → Markdown, JSON, HTML, PDF, and other formats. | WXT-based MV3 extension; shared `decant-core` parsing engine; DOMPurify and Turndown; normalized Export Schema v1. AGPL-3.0-only with a FOSS Linking Exception. | A larger, modular reference with structured exports and cross-platform parsing. [2] |
| [Inkpour](https://github.com/tronicum/inkpour) | ChatGPT and Claude listed as fully supported; Perplexity explicitly experimental. Markdown, JSON, DOCX, HTML, PDF, ZIP. | MV3; plain JavaScript popup, background service worker, DOM extraction, shared output builders. AGPL-3.0. | A readable DOM-to-Markdown implementation with citation handling and optional note-taking integrations. [3] |

These are repository-documented capabilities, not a claim that I installed or tested the extensions against the current live sites.

## Architecture worth studying

### ChatVault: compact extension with practical MV3 handling

Its repository separates the main concerns into:

- `popup.html` / `popup.js`: export controls and format selection.
- `content.js`: page-side conversation extraction.
- `background.js`: background coordination, including attachment handling.
- `offscreen.html` / `offscreen.js`: support for large file exports.
- `filename-builder.js` and `attachment-url-allowlist.js`: isolated filename and attachment-security logic.[1]

The offscreen component is a particularly useful MV3 detail: ChatVault documents moving large downloads through an offscreen document because `URL.createObjectURL` is unavailable in the MV3 service worker. Its release notes say this fixed project-export failures for files larger than 1.5 MB.[1]

Its documented permissions include `activeTab`, `downloads`, `scripting`, `storage`, `clipboardRead`, `tabs`, and `notifications`; its change history also records adding `offscreen`. Attachment URL probing is restricted to specified ChatGPT/OpenAI HTTPS origins rather than arbitrary hosts.[1]

### ACE: modular parsing and normalized output

ACE documents a clearer framework-based separation:

```text
WXT extension entrypoints
        ↓
Platform-specific parsing via decant-core
        ↓
Normalized conversation representation / Export Schema v1
        ↓
Markdown, JSON, HTML, document and image exports
```

The project uses DOMPurify for sanitization and Turndown for HTML-to-Markdown conversion. Its JSON schema is intended to preserve role trees, timestamps, model metadata, and reasoning traces. Chromium builds are emitted under `.output/chrome-mv3`.[2]

One permission difference matters for an audit: ACE documents `<all_urls>` host access to support generic article extraction and embedded chat frames. That scope is broader than an extension limited to the three AI sites in your query.[2]

### Inkpour: straightforward extraction and output builders

Inkpour documents this division:

```text
popup.js                 Export UI
background.js            Service worker: shortcuts, menus, webhook
src/content.js           DOM extraction and HTML → Markdown
src/utils.js             Markdown / DOCX / ZIP / filename builders
print.html + print.js    Browser-print PDF output
```

Its JSON envelope is explicitly described as:

```js
{
  exporter,
  version,
  title,
  platform,
  exportedAt,
  messages: []
}
```

For Perplexity, it documents converting citation superscripts into Markdown footnotes with a sources section. However, its Perplexity adapter remains experimental: the project distinguishes fixture-tested selectors from verified live-page accuracy.[3]

## Important limitations

- Virtualized conversations need more than a one-time DOM scrape. ChatVault documents scrolling through ChatGPT and Claude transcripts and flags incomplete extraction in some cases; Inkpour also auto-scrolls selected platforms to load older messages. Long-chat completeness is therefore a key behavior to test before trusting an archive.[1][3]
- Site changes can break adapters. ChatVault’s history records Perplexity fixes after changes to `data-testid` attributes and later class changes. Supporting Perplexity once does not establish continuing reliability.[1]
- Local export and external integrations are different operations. Inkpour says it makes no external requests unless GitHub, Notion, or webhook integrations are configured. ACE likewise distinguishes local processing from explicitly transferring a conversation to another AI platform.[2][3]

For your exact combination of platforms, formats, and a codebase to inspect or adapt, start with **ChatVault**. Use **ACE** as the comparison for modular parsers and normalized JSON, and Inkpour for DOM-to-Markdown conversion and Perplexity citation formatting—with its experimental-support caveat.[1][2][3]

## Sources

1. [tronicum/inkpour: Export AI chat conversations (ChatGPT, Claude, Gemini ...](https://github.com/tronicum/inkpour)
2. [ACE · Export Save Transfer · ChatGPT Claude Gemini · PDF Markdown PNG](https://chromewebstore.google.com/detail/ace-%C2%B7-export-save-transfe/cgakhbhkplndjjknhgegfcipffflcaoj)
3. [nathanspear/ChatVault-Exporter-Chrome-Extension ...](https://github.com/nathanspear/ChatVault-Exporter-Chrome-Extension)
4. [omvs077/ai-chat-to-word-and-pdf: Chrome extension (Manifest V3) that exports ...](https://github.com/omvs077/ai-chat-to-word-and-pdf)
5. [ai-chat-exporter](https://github.com/topics/ai-chat-exporter)
6. [infinitr0us/chat-md-exporter: No-build Chrome extension for ...](https://github.com/infinitr0us/chat-md-exporter)
7. [Save my Chatbot - AI Conversation Exporter - Chrome Web Store](https://chromewebstore.google.com/detail/save-my-chatbot-ai-conver/agklnagmfeooogcppjccdnoallkhgkod)
8. [TheBluCoder/AI-chat-exporter: Export conversations from AI platforms (Gemini, ...](https://github.com/TheBluCoder/AI-chat-exporter)
9. [ChatVault Exporter - Nathan Spear](https://www.nathanspear.com/tools/chatvault)
10. [I built an open-source browser extension to export and transfer AI conversations across ...](https://www.reddit.com/r/coolgithubprojects/comments/1xu1m5p/i_built_an_opensource_browser_extension_to_export/)
11. [GitHub - Covai-Labs/ace: ACE (AI Chat Exporter) · Privacy-focused opensource browser extension to export AI chats from ChatGPT, Claude, Gemini, DeepSeek, and more to Markdown, JSON, PDF, or PNG.](https://github.com/Covai-Labs/ace)
