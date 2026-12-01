# Perplexity Memo 安装指南

**版本 0.2.0 · 非 Perplexity 官方插件**

Perplexity Memo 会在你使用 Perplexity 时，自动把完整多轮对话保存到本机，尤其适合 Incognito（隐身）模式。它提供一个可搜索的资料库，并支持导出 Markdown / JSON / 单文件 HTML。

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
7. 安装完成后，点击浏览器工具栏的拼图图标，把 **Perplexity Memo** 固定到工具栏。
8. 打开 <https://www.perplexity.ai/>，进入 Incognito 或普通会话开始聊天。
9. 页面右下角会出现 `已保存 N 轮` 的浮动标签。

![资料库](docs/library.png)

## 安装（Edge）

1. 地址栏输入 `edge://extensions`。
2. 打开左侧或页面上的 **开发人员模式**。
3. 点击 **加载解压缩的扩展**。
4. 选择直接包含 `manifest.json` 的文件夹。
5. 其余步骤与 Chrome 相同。

## 第一次使用怎么验证

1. 在扩展弹窗开启「保存 Incognito 会话」，再进入 Perplexity 的 Incognito 模式。
2. 连续问两轮问题。
3. 右下角应显示 `已保存 2 轮`。
4. 点击浮动标签，可以展开当前对话。
5. 点击「打开资料库」，能看到这条会话。
6. 点击「导出 MD」，检查两轮问答都在文件里。

![弹窗](docs/popup.png)

## 0.2 验收清单（可照做）

按下面顺序验证 0.2 的关键能力。区分两种“隐身”：

- **Perplexity 网站 Incognito**：Perplexity 页面自身显示隐身状态。扩展不需要 Chrome 的无痕权限，只需在弹窗/资料库中开启“保存 Incognito 会话”。
- **Chrome 浏览器无痕窗口**：Chrome 自己的无痕窗口。只有在 `chrome://extensions` 为本扩展开启“在无痕模式下运行”后，扩展脚本才会在该窗口加载；Perplexity 网站普通模式不受影响。

1. **隐身选择**
   - 打开 Perplexity 的网站 Incognito 会话，连续问两轮。
   - 扩展弹窗中开启“保存 Incognito 会话”，确认右下角显示 `已保存 2 轮`。
   - 关闭该开关，刷新页面后应显示“未保存”，且本地库不新增记录。
   - 如需在 Chrome 自己的无痕窗口中使用扩展，单独开启扩展详情里的“在无痕模式下运行”；这不是 Perplexity 网站 Incognito 的前提。

2. **搜索跳转**
   - 在资料库搜索一个只出现在某一轮回答中的词。
   - 应只列出对应轮次，点击后打开该会话并高亮该轮。
   - 刷新页面后，同一轮仍保持高亮，且地址栏中的 `thread` / `turn` 参数不会触发重复导出。

3. **研究简报**
   - 在两个不同会话中各选一个轮次，填写待查项。
   - 点击“导出研究简报”，文件应只包含选中的轮次和待查项。
   - 关闭“导出时包含来源”后，简报不应输出 Sources 或明确引用区；开启时应输出。

4. **JSON 恢复**
   - 在专门用于验收的浏览器配置中导出 JSON 备份，清空测试数据，再导入该备份。
   - 应恢复全部会话与轮次，隐私状态保持不变。
   - 导入非 JSON、不支持版本、损坏 turns 或无 threads 的文件时应失败，且不写入数据。

## 浏览器无痕窗口（可选）

如果你要在 **Chrome 自己的无痕窗口**里使用：

1. 打开 `chrome://extensions`
2. 找到 Perplexity Memo，点击「详情」
3. 打开 **在无痕模式下运行 / Allow in incognito**

> Perplexity 网站自身的 Incognito 模式**不需要**这个设置。

## 数据与隐私

- 所有对话只保存在本机 `chrome.storage.local`，不上传、不统计。
- 卸载扩展通常会把本地数据一起删除，**请先导出需要保留的资料**。
- 更新版本时，用新包里的 `extension` 文件夹替换旧文件夹，然后在 `chrome://extensions` 点击刷新。保持同一个文件夹路径，扩展 ID 和已有数据通常不变。
- 建议定期用「导出全部」做备份。

## 常见问题

### 「加载已解压的扩展程序」是灰色的

先打开右上角的「开发者模式」。

### 提示 “Manifest file is missing or unreadable”

确认 ZIP 已完整解压，然后选择直接包含 `manifest.json` 的文件夹。如果下载的是带图文指南的完整包，进入 `extension/` 后再选择。

### 页面右下角没有浮动标签

- 刷新 Perplexity 页面。
- 确认扩展已启用。
- 在扩展弹窗或资料库设置里确认「显示页面浮动标签」已开启。
- 确认当前页面是 Perplexity 的会话页（`/session/...`）。
- 暂时禁用其他会修改 Perplexity 页面的扩展，排除冲突。

### 有标签但没有保存

- 确认已登录 Perplexity。
- 刷新页面后重新发一轮。
- 检查设置里是否关闭了普通 / Incognito 保存，或关闭了自动保存。
- Perplexity 更新页面结构或内部接口后，插件可能需要更新。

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
shasum -a 256 perplexity-memo-v0.2.0.zip
```

Windows PowerShell：

```powershell
Get-FileHash .\perplexity-memo-v0.2.0.zip -Algorithm SHA256
```

把输出与 `.sha256` 文件里的值对比，一致再安装。

## 安全提示

- 只安装可信来源的安装包，不要安装被修改过的版本。
- 插件需要读取 Perplexity 页面内容，这是保存对话所必需的；本版本不向外部服务器发送数据。
- 本插件不是 Perplexity 官方产品，仅供个人备份使用。

## 卸载

1. 打开 `chrome://extensions`
2. 找到 Perplexity Memo
3. 点击「移除」

卸载前请先导出需要保留的资料。
