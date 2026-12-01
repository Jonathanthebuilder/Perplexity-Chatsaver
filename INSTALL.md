# Perplexity Memo 安装指南

**版本 0.1.0 · 非 Perplexity 官方插件**

Perplexity Memo 会在你使用 Perplexity 时，自动把完整多轮对话保存到本机，尤其适合 Incognito（隐身）模式。它提供一个可搜索的资料库，并支持导出 Markdown / JSON / 单文件 HTML。

![浮动标签](docs/overlay.png)

## 系统要求

- 电脑版 **Chrome** 或 **Edge**（Chromium 内核），版本 111 及以上。
- 不支持手机浏览器、Safari、Firefox。
- 需要一个解压工具（macOS 双击 zip 即可；Windows 右键「全部解压缩」）。

## 安装（Chrome）

1. 解压安装包，得到 `perplexity-memo-v0.1.0` 文件夹。
2. 打开里面的 `extension` 文件夹确认能看到 `manifest.json`。
3. 在地址栏输入 `chrome://extensions` 并回车。
4. 打开右上角的 **开发者模式 / Developer mode**。
5. 点击 **加载已解压的扩展程序 / Load unpacked**。
6. 选择 **`extension` 文件夹**（不是外层文件夹，也不是某个文件）。
7. 安装完成后，点击浏览器工具栏的拼图图标，把 **Perplexity Memo** 固定到工具栏。
8. 打开 <https://www.perplexity.ai/>，进入 Incognito 或普通会话开始聊天。
9. 页面右下角会出现 `已保存 N 轮` 的浮动标签。

![资料库](docs/library.png)

## 安装（Edge）

1. 地址栏输入 `edge://extensions`。
2. 打开左侧或页面上的 **开发人员模式**。
3. 点击 **加载解压缩的扩展**。
4. 选择 `extension` 文件夹。
5. 其余步骤与 Chrome 相同。

## 第一次使用怎么验证

1. 在 Perplexity 里进入 Incognito。
2. 连续问两轮问题。
3. 右下角应显示 `已保存 2 轮`。
4. 点击浮动标签，可以展开当前对话。
5. 点击「打开资料库」，能看到这条会话。
6. 点击「导出 MD」，检查两轮问答都在文件里。

![弹窗](docs/popup.png)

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

选错文件夹了。请选择包含 `manifest.json` 的 `extension` 文件夹。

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
shasum -a 256 perplexity-memo-v0.1.0.zip
```

Windows PowerShell：

```powershell
Get-FileHash .\perplexity-memo-v0.1.0.zip -Algorithm SHA256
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
