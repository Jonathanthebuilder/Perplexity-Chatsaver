# AI Chat Saver

[English](README.md) | **简体中文**

AI Chat Saver **v0.3.0**（原 Perplexity Memo）是一个本地优先的 Chrome 插件，用来自动保存和重用 **Perplexity**（`perplexity.ai`）与 **SuperGrok**（`grok.com`）的完整多轮对话。你可以按轮次搜索问答、思考过程和来源，跨会话整理 Markdown 研究简报，也可以用 JSON 备份和恢复资料库。

页面浮动标签显示保存进度，扩展弹窗可以快速打开资料库。Incognito 自动保存需要手动开启，对话数据只保存在本机。

> 非 Perplexity 或 xAI 官方产品。它读取的是你已登录会话页面里的同源数据，仅供个人备份使用。

## 下载

- [下载 Chrome 安装包](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.2.0/perplexity-memo-v0.2.0-unpacked.zip) · [SHA-256 校验文件](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.2.0/perplexity-memo-v0.2.0-unpacked.zip.sha256)
- [下载带图文指南的完整包](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.2.0/perplexity-memo-v0.2.0.zip) · [发布说明](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/tag/v0.2.0)

Chrome 安装包解压后即可在文件夹内看到 `manifest.json`。完整包内附有 `INSTALL.html` 图文指南。

![Perplexity Memo v0.2.0 资料库，显示勾选的问答、来源和待查项](docs/library.png)

## 为什么需要它

- Perplexity 的 Incognito 会话不进入历史记录，也不出现在侧边栏。
- 官方说明 Incognito 会话 **24 小时后过期且不可恢复**。
- 内置导出一次只处理单条回答，多轮对话很难完整备份。
- 本插件在每一轮回答完成后增量保存，越过 24 小时限制，并可导出 Markdown / JSON / 单文件 HTML。

## 功能

- **双平台支持**：同时支持 **Perplexity**（`/session/<id>`）与 **SuperGrok**（`grok.com/c/<id>`），支持对话分支还原（`?rid=`）、内联引用解析及思考过程（Thinking / DeepSearch）保存。
- **自动增量保存**：每轮问答完成后保存；打开会话页时自动补抓。
- **Incognito 识别**：资料库和浮动标签会标记 Incognito，并显示服务端过期倒计时。
- **完整多轮**：问答、模型、时间、结构化来源（标题 / URL / 域名 / 摘要）。
- **三种导出**：Markdown（带 frontmatter）、JSON（统一 schema）、单文件 HTML（内联样式，可打印成 PDF）。
- **按轮次搜索**。搜索标题、问题、回答和来源，点击结果直达原轮次，刷新资料库后仍能回到同一轮。
- **研究简报**。跨会话勾选问答，填写待查项，再把选中内容和来源整理成 Markdown。
- **JSON 备份与恢复**。在资料库设置里导出完整备份或导入已有备份。
- **DOM 兜底**：内部接口异常时，从页面可见内容尽力保存，并标记"可能不完整"。
- **设置**：普通 / Incognito 分别开关、自动保存、保留天数、悬浮标签、导出选项。
- **纯本地**：无服务器、无账号、无遥测。

## v0.2.0 截图

截图使用示例对话。

| 页面浮动标签 | 弹窗 |
| --- | --- |
| ![浮动标签与保存状态](docs/overlay-crop.png) | ![扩展弹窗与已保存会话](docs/popup.png) |

[按轮次搜索与来源命中](docs/library-search.png) · [JSON 备份与恢复设置](docs/library-backup.png)

## 安装

1. 把 Chrome 安装包解压到单独的文件夹。
2. 打开 `chrome://extensions`，开启**开发者模式**。
3. 点击**加载已解压的扩展程序**，选择直接包含 `manifest.json` 的文件夹。如果下载的是完整包，选择里面的 `extension/` 文件夹。

从源码安装时，运行以下命令，再加载生成的 `dist/` 文件夹。

```bash
npm install
npm run build
```

> 如果你想在 **Chrome 浏览器的无痕窗口**里使用，需要在扩展详情里手动开启「在无痕模式下运行」。Perplexity 自身的 Incognito 模式不需要这个设置。

## 分享给朋友

运行：

```bash
npm run package
```

会在 `release/` 生成：

- `perplexity-memo-v0.2.0-unpacked.zip`，Chrome 安装包，根目录包含 `manifest.json`。
- `perplexity-memo-v0.2.0.zip`，带图文指南的完整包。

两个包都附有各自的 `.sha256` 校验文件。完整包内包含 `extension/`、`INSTALL.html`、`INSTALL.md`、中英文 README、截图和 `VERSION.txt`。

## 使用

1. 打开 [Perplexity](https://www.perplexity.ai/) 并开始聊天。要自动保存隐身会话，先在扩展弹窗开启「保存 Incognito 会话」。
2. 右下角会出现 `PM · 已保存 N 轮` 的浮动标签；点击展开当前会话、复制或导出。
3. 点击扩展图标打开弹窗，或点击「打开资料库」查看全部会话。
4. 在资料库搜索具体轮次，或勾选需要的轮次并导出研究简报。
5. 迁移或卸载扩展前，在资料库设置中使用「导出备份 JSON」。恢复时选择「导入备份」。

## 数据与隐私

- 所有会话保存在 `chrome.storage.local`，只在本机。
- 不使用任何第三方服务，不上传对话，不注入远程代码。
- 内容脚本只访问 `www.perplexity.ai` / `perplexity.ai` 和 `grok.com` / `www.grok.com` 的同源接口；没有 `<all_urls>`、`webRequest`、`tabs` 等宽权限。
- 本地记录默认永久保留；可在设置里改为 30 / 90 天，或一键清空全部 / 仅 Incognito 记录。
- Incognito 自动保存默认关闭。需要归档这类会话时，请在扩展弹窗开启保存。

## 工作原理

```
Perplexity 页面
  └─ content script
        ├─ 路由监听（/session/<id>）
        ├─ GET /rest/thread/<id>（同源、携带登录态）
        ├─ 归一化 Q/A + 来源
        └─ Shadow DOM 浮动标签
              │ chrome.runtime.sendMessage
              ▼
        background service worker（唯一写入方）
              ├─ 幂等合并（按 turn id）
              ├─ 维护索引
              └─ 保留策略清理
              │ chrome.storage.local
              ▼
        popup / library 页面（阅读、搜索、导出）
```

要点：

- 主抓取使用 Perplexity 页面自身会调用的 `/rest/thread/<id>` 接口读取对话数据。
- 不依赖 SSE 流拦截；接口失败时降级到 DOM 抽取。
- 合并是单调的：完整答案不会被 partial / 空答案覆盖，旧轮次不会因为页面只显示部分内容而丢失。
- 导出在扩展页面（popup / library）里生成，避开 MV3 service worker 没有 `URL.createObjectURL` 的限制。

## 开发与测试

```bash
npm test          # 采集、归一化、合并、备份与导出单测
npm run build     # 构建到 dist/
npm run watch     # 开发监听
npm run test:e2e  # 端到端：启动带插件的 Chrome，mock Perplexity 页面
```

- E2E 使用 `playwright-core` 和本机 Chrome for Testing，默认无界面运行。设置 `PPM_HEADED=1` 可显示浏览器窗口。
- 用 `npx playwright-core install chromium` 安装测试浏览器。
- 浏览器测试使用模拟 Perplexity 响应。

## 已知限制

- `/rest/thread/<id>` 是 Perplexity 的内部接口，不是公开契约；Perplexity 更新后可能需要调整解析。
- 来源只有在回答包含网页检索结果时才有；没有来源的回答会正常导出问答，只是 sources 为空。
- DOM 兜底只能读取页面上已渲染的内容；虚拟化长会话可能不完整，会标记"部分"。
- 插件目前支持 Perplexity。
- 暂不支持 PDF / Word 导出、图片附件下载、云同步。
- 普通（非 Incognito）会话复用同一接口；上线前建议用你自己的普通会话再验证一次。

## 目录结构

```
src/
  background/service-worker.js   消息、合并写入、索引、清理
  content/
    content.js                   入口：路由、设置、状态
    page-bridge.js               MAIN world：SPA 路由变化
    capture-controller.js        抓取状态机、单飞、退避、DOM 兜底
    dom-extractor.js             页面兜底抽取
    overlay.js                   Shadow DOM 浮动标签 + 抽屉
  core/
    api.js  normalize.js  merge.js  storage.js  settings.js  route.js
    markdown.js  html-escape.js
    export/{markdown,json,html,filename}.js
  popup/  library/
test/                             单元测试、E2E、fixtures
scripts/make_icons.py             生成 16/48/128 图标
```
