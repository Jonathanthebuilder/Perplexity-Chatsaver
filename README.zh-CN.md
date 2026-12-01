# Perplexity Memo

[English](README.md) | **简体中文**

一个专门给 Perplexity 用的 Chrome 插件：在你正常聊天时，自动把**完整多轮对话**保存到本机，尤其解决 **Incognito（隐身）模式**下对话难以留存、只能导出单条回答的问题。

产品形态参考 Chat Memo：页面浮动标签 + 扩展弹窗 + 可搜索的资料库。数据只存在本地，不上传、不统计。

> 非 Perplexity 官方产品。它读取的是你已登录会话页面里的同源数据，仅供个人备份使用。

## 下载

- **[最新 Release](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/latest)**
- **[直接下载 zip — v0.1.0](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.1.0/perplexity-memo-v0.1.0.zip)**（约 0.38 MB）
- [SHA256 校验文件](https://github.com/Jonathanthebuilder/Perplexity-Chatsaver/releases/download/v0.1.0/perplexity-memo-v0.1.0.zip.sha256)

下载解压后，打开包内的 `INSTALL.html` 按步骤安装，或直接看下面的快速安装。

![资料库](docs/library.png)

## 为什么需要它

- Perplexity 的 Incognito 会话不进入历史记录，也不出现在侧边栏。
- 官方说明 Incognito 会话 **24 小时后过期且不可恢复**。
- 内置导出一次只处理单条回答，多轮对话很难完整备份。
- 本插件在每一轮回答完成后增量保存，越过 24 小时限制，并可导出 Markdown / JSON / 单文件 HTML。

## 功能

- **自动增量保存**：每轮问答完成后保存；打开会话页时自动补抓。
- **Incognito 识别**：资料库和浮动标签会标记 Incognito，并显示服务端过期倒计时。
- **完整多轮**：问答、模型、时间、结构化来源（标题 / URL / 域名 / 摘要）。
- **三种导出**：Markdown（带 frontmatter）、JSON（统一 schema）、单文件 HTML（内联样式，可打印成 PDF）。
- **资料库**：搜索（标题 / 问题 / 回答）、筛选（全部 / Incognito / 普通）、批量导出 / 删除。
- **DOM 兜底**：内部接口异常时，从页面可见内容尽力保存，并标记"可能不完整"。
- **设置**：普通 / Incognito 分别开关、自动保存、保留天数、悬浮标签、导出选项。
- **纯本地**：无服务器、无账号、无遥测。

## 截图

| 页面浮动标签 | 资料库 | 弹窗 |
| --- | --- | --- |
| ![浮动标签](docs/overlay.png) | ![资料库](docs/library.png) | ![弹窗](docs/popup.png) |

## 安装

```bash
npm install
npm run build
```

然后：

1. 打开 `chrome://extensions`
2. 打开右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择本项目下的 `dist/` 目录

> 如果你想在 **Chrome 浏览器的无痕窗口**里使用，需要在扩展详情里手动开启「在无痕模式下运行」。Perplexity 自身的 Incognito 模式不需要这个设置。

## 分享给朋友

运行：

```bash
npm run package
```

会在 `release/` 生成：

- `perplexity-memo-v0.1.0.zip` — 可直接分享的安装包
- `perplexity-memo-v0.1.0.zip.sha256` — 校验文件

压缩包内包含 `extension/`（加载这个目录）、`INSTALL.html`（推荐发给朋友直接打开）、`INSTALL.md`、`README.md` / `README.zh-CN.md`、`docs/` 截图和 `VERSION.txt`。

## 使用

1. 打开 [Perplexity](https://www.perplexity.ai/)，正常聊天，或点击顶部的 Incognito 图标进入隐身模式。
2. 右下角会出现 `PM · 已保存 N 轮` 的浮动标签；点击展开当前会话、复制或导出。
3. 点击扩展图标打开弹窗，或点击「打开资料库」查看全部会话。
4. 在资料库里可以搜索、筛选、批量导出、删除，或调整保存设置。

## 数据与隐私

- 所有会话保存在 `chrome.storage.local`，只在本机。
- 不使用任何第三方服务，不上传对话，不注入远程代码。
- 内容脚本只访问 `www.perplexity.ai` 的同源接口；没有 `<all_urls>`、`webRequest`、`tabs` 等宽权限。
- 本地记录默认永久保留；可在设置里改为 30 / 90 天，或一键清空全部 / 仅 Incognito 记录。
- **注意**：Incognito 的本意是"不留痕"，本插件会把它持久化到本地。首次使用时请确认这符合你的预期。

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

- 主抓取使用 Perplexity 页面自身会调用的 `/rest/thread/<id>` 接口；实测在 Incognito 会话中返回全部轮次和结构化来源。
- 不依赖 SSE 流拦截；接口失败时降级到 DOM 抽取。
- 合并是单调的：完整答案不会被 partial / 空答案覆盖，旧轮次不会因为页面只显示部分内容而丢失。
- 导出在扩展页面（popup / library）里生成，避开 MV3 service worker 没有 `URL.createObjectURL` 的限制。

## 开发与测试

```bash
npm test          # 33 个单元测试：归一化、合并、导出、路由、文件名、存储、抓取开关
npm run build     # 构建到 dist/
npm run watch     # 开发监听
npm run test:e2e  # 端到端：启动带插件的 Chrome，mock Perplexity 页面
```

- E2E 使用 `playwright-core` + 本机 Chrome for Testing，会打开一个离屏窗口，覆盖：API 抓取、悬浮标签、资料库、MD/JSON/HTML 导出、导出全部、弹窗、DOM 兜底、Incognito / 普通会话开关、普通会话抓取、分页。
- 如果本机没有 Playwright Chromium：`npx playwright install chromium`。
- 单元测试与 E2E 均不接触真实 Perplexity 账号；真实接口契约另行用登录态验证过（4 轮 Incognito、10 条结构化来源）。

## 已知限制

- `/rest/thread/<id>` 是 Perplexity 的内部接口，不是公开契约；Perplexity 更新后可能需要调整解析。
- 来源只有在回答包含网页检索结果时才有；没有来源的回答会正常导出问答，只是 sources 为空。
- DOM 兜底只能读取页面上已渲染的内容；虚拟化长会话可能不完整，会标记"部分"。
- 目前只支持 Perplexity；ChatGPT / Claude 等平台不在 v1 范围。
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
