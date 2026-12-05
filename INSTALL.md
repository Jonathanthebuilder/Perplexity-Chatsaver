# AI Chat Saver 安装指南

**版本 0.3.0 · 非 Perplexity / xAI 官方插件（原 Perplexity Memo）**

AI Chat Saver 会在你使用 **Perplexity**（`perplexity.ai`）和 **SuperGrok**（`grok.com`）时，自动把完整多轮对话保存到本机，支持 Perplexity Incognito（隐身）模式、Grok 思考过程（Thinking / DeepSearch）与内联引用保存。它提供一个支持平台筛选与轮次搜索的资料库，并支持导出 Markdown / JSON / 单文件 HTML。

![浮动标签](docs/overlay.png)

## 系统要求

- 电脑版 **Chrome** 或 **Edge**（Chromium 内核），版本 111 及以上。
- 不支持手机浏览器、Safari、Firefox。
- 需要一个解压工具（macOS 双击 zip 即可；Windows 右键「全部解压缩」）。

## 安装（Chrome）

1. 将下载的 ZIP 解压到单独的文件夹。
2. 找到直接包含 `manifest.json` 的文件夹。Chrome 安装包解压后可以直接看到该文件。带图文指南的完整包需要打开里面的 `extension/`。
3. 在地址栏输入 `chrome://extensions` 并回车。
4. 打开右上角的 **开发者模式 / Developer mode**。
5. 点击 **加载已解压的扩展程序 / Load unpacked**。
6. 选择第 2 步找到的文件夹。
7. 安装完成后，点击浏览器工具栏的拼图图标，把 **AI Chat Saver** 固定到工具栏。
8. 打开 <https://www.perplexity.ai/> 或 <https://grok.com/> 开始聊天。
9. 页面右下角会出现 `已保存 N 轮` 的浮动标签。

![资料库](docs/library.png)

## 安装（Edge）

1. 地址栏输入 `edge://extensions`。
2. 打开左侧或页面上的 **开发人员模式**。
3. 点击 **加载解压缩的扩展**。
4. 选择直接包含 `manifest.json` 的文件夹。
5. 其余步骤与 Chrome 相同。

## 第一次使用怎么验证

1. 打开 <https://grok.com/>（或开启「保存 Incognito 会话」后打开 Perplexity Incognito）。
2. 连续问两轮问题。
3. 右下角应显示 `已保存 2 轮`。
4. 点击浮动标签，可以展开当前对话。
5. 点击「打开资料库」，能看到这条会话（Grok 会话还会显示思考过程折叠块与平台徽章）。
6. 点击「导出 MD」，检查两轮问答都在文件里。

![弹窗](docs/popup.png)

## 0.3 验收清单（可照做）

按下面顺序验证 0.3 的关键能力。区分两种"隐身"：

- **Perplexity 网站 Incognito**：Perplexity 页面自身显示隐身状态。扩展不需要 Chrome 的无痕权限，只需在弹窗/资料库中开启"保存 Incognito 会话"。
- **Chrome 浏览器无痕窗口**：Chrome 自己的无痕窗口。只有在 `chrome://extensions` 为本扩展开启"在无痕模式下运行"后，扩展脚本才会在该窗口加载；普通模式不受影响。

1. **SuperGrok (`grok.com`) 捕获**
   - 打开 `https://grok.com/c/...` 对话，确认右下角显示 `已保存 N 轮`。
   - 若开启了思考模式（Thinking / DeepSearch），在资料库打开该会话应能展开查看思考过程；导出 MD / HTML 时可在设置里通过「导出思考过程」控制是否包含。
2. **隐身选择（Perplexity）**
   - 打开 Perplexity 的网站 Incognito 会话，连续问两轮。
   - 扩展弹窗中开启"保存 Incognito 会话"，确认右下角显示 `已保存 2 轮`。
   - 关闭该开关，刷新页面后应显示"未保存"，且本地库不新增记录。
3. **搜索跳转与平台筛选**
   - 在资料库顶部分别切换 `全部平台` / `Perplexity` / `SuperGrok` 验证筛选。
   - 搜索一个只出现在某一轮回答中的词，点击结果后应打开该会话并高亮该轮，刷新后仍保留高亮。
4. **研究简报**
   - 在不同会话中（可跨 Perplexity 与 SuperGrok）各选一个轮次，填写待查项。
   - 点击"导出研究简报"，文件应只包含选中的轮次和待查项。
5. **JSON 恢复**
   - 在资料库设置中导出 JSON 备份，清空测试数据，再导入该备份（兼容旧版 Perplexity Memo v1/v2 备份）。
   - 应恢复全部会话与轮次，平台与隐私状态保持不变。

## 浏览器无痕窗口（可选）

如果你要在 **Chrome 自己的无痕窗口**里使用：

1. 打开 `chrome://extensions`
2. 找到 **AI Chat Saver**，点击「详情」
3. 打开 **在无痕模式下运行 / Allow in incognito**

> Perplexity 网站自身的 Incognito 模式**不需要**这个设置。

## 数据与隐私

- 所有对话只保存在本机 `chrome.storage.local`，不上传、不统计（升级自旧版 Perplexity Memo 时保留原有本地数据）。
- 卸载扩展通常会把本地数据一起删除，**请先导出需要保留的资料**。
- 更新版本时，用新包里的 `extension` 文件夹替换旧文件夹，然后在 `chrome://extensions` 点击刷新。保持同一个文件夹路径，扩展 ID 和已有数据通常不变。
- 建议定期用「导出全部」做备份。

## 常见问题

### 「加载已解压的扩展程序」是灰色的

先打开右上角的「开发者模式」。

### 提示 “Manifest file is missing or unreadable”

确认 ZIP 已完整解压，然后选择直接包含 `manifest.json` 的文件夹。如果下载的是带图文指南的完整包，进入 `extension/` 后再选择。

### 页面右下角没有浮动标签

- 刷新 Perplexity 或 `grok.com` 页面。
- 确认扩展已启用。
- 在扩展弹窗或资料库设置里确认「显示页面浮动标签」已开启。
- 确认当前页面是会话页（Perplexity 为 `/session/...`，SuperGrok 为 `grok.com/c/...`）。
- 暂时禁用其他会修改对应页面的扩展，排除冲突。

### 有标签但没有保存

- 确认已登录对应平台账号。
- 刷新页面后重新发一轮。
- 检查设置里是否关闭了普通 / Incognito 保存，或关闭了自动保存。
- 平台更新页面结构或内部接口后，插件可能需要更新。

### 提示「部分」或保存不完整

接口异常时插件会从页面可见内容兜底保存，因此可能不完整。打开资料库检查；需要完整记录时，尽量保持会话页打开直到回答结束。

### 公司电脑提示被策略禁止

公司 Chrome 可能禁止开发者模式或侧载扩展，需要个人 Chrome 配置或联系管理员。

### 手机能用吗？

不能。Chrome 手机版不支持这种开发者模式扩展。

## 校验安装包

发布者会同时提供一个 `.sha256` 文件。校验方法：

macOS / Linux：

```bash
shasum -a 256 ai-chat-saver-v0.3.0.zip
```

Windows PowerShell：

```powershell
Get-FileHash .\ai-chat-saver-v0.3.0.zip -Algorithm SHA256
```

把输出与 `.sha256` 文件里的值对比，一致再安装。

## 安全提示

- 只安装可信来源的安装包，不要安装被修改过的版本。
- 插件仅在同源访问 `perplexity.ai` 与 `grok.com` 页面内容以保存对话；不向任何第三方服务器发送数据。
- 本插件不是 Perplexity 或 xAI 官方产品，仅供个人备份使用。

## 卸载

1. 打开 `chrome://extensions`
2. 找到 **AI Chat Saver**
3. 点击「移除」

卸载前请先导出需要保留的资料。
