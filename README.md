![Google Antigravity 桌面客户端深度中文汉化补丁](docs/banner.jpg)

# Antigravity-ZH-CN-Patch

Google Antigravity 桌面客户端深度中文汉化补丁（已适配 **Antigravity v2.43.0+**，内置**桌面「一键汉化」自动同步助手**）。

[![GitHub release](https://img.shields.io/github/v/release/binghe1980/Antigravity-ZH-CN-Patch?style=flat&color=blue)](https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-blue)](https://github.com/binghe1980/Antigravity-ZH-CN-Patch)
[![Package Size](https://img.shields.io/badge/ASAR%20Size-~8.19%20MiB%20(Official%20Slim)-success)](https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases)
[![Node Runtime](https://img.shields.io/badge/Node.js-%3E%3D%2018.18.0-informational)](https://nodejs.org/)
[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-blue.svg)](./LICENSE)

**Antigravity-ZH-CN-Patch** 是一款专为 **Google Antigravity** 桌面客户端打造的深度中文汉化补丁。**首次安装一次后，系统会自动在桌面生成「Antigravity 一键汉化」快捷方式**；以后每次官方升级变回英文，**再也不用回 GitHub 手动下载，也不用再找 Agent 重装**——直接双击桌面图标，按一下【回车】几秒钟自动完成核验、备份、更新并重启！

- **桌面一键同步，彻底告别折腾**：首次安装自动生成跨平台桌面快捷方式（macOS / Windows / Linux）；以后双击即自动识别本机版本、直连 GitHub 精准匹配对应版本汉化包、四重安全门禁校验并自动重启；也内置**一键查看状态**与**一键还原英文原版**。
- **深度覆盖，体验自然**：内置 `6,015` 条零重复中文词条与动态规则，完整覆盖假日配额重置礼赠、PDF 查看器、远程电脑权限、音视频播放控件、远程控制设备配对（10 位配对码/二维码）、中断并立即发送 (`Stop & send`)、暂停环境媒体恢复、统一权限与域名设置、工作区信任与受限模式、桌面控制隐私遮罩/接管超时/操作步骤/应用权限与菜单栏状态、浏览器剪贴板授权与分屏/证书/设备提示、语音原生音频与听写报错、收件箱稍后提醒与唤醒 (`Snooze`/`Wake now`)、引导式模型选择、企业计费/备用配额重置 (`Banked Resets`)、Chrome Cookie 导入、MCP App 视图与远程 MCP、`Swarm` 多智能体与原生菜单，并保留模型名等专业术语英文原生。
- **四重防白屏门禁，随时无损还原**：物理级隔离代码编辑器、输入框、AI Markdown 正文与行内代码；强制核对 `SHA256SUMS.txt` 与包内真实版本号，遇共享 IP API 限流自动无感回退免限流官方直连，跨大版本跳跃时自动归档旧备份不污染，通过 **76/76 组**自动化回归测试。
- **纯粹透明，仅限显示层**：严格只作用于前端 UI 文案与本地原生菜单，不修改任何账号认证、网络通信、配额计费或后端服务逻辑。

> [最新 Release 下载](https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/latest) · [问题反馈 (Issues)](https://github.com/binghe1980/Antigravity-ZH-CN-Patch/issues) · [致谢上游社区](https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization)

---

## 小白两步上手指南（最省心用法）

整套使用流程只需要记住两件事：**第一步（只需做一次）装好汉化并自动生成桌面快捷方式；第二步（以后永久）只需双击桌面那一个图标！**

> 💡 **存放小建议**：首次下载或克隆本仓库时，建议放到电脑里一个**固定目录**（例如「文档」文件夹），不要放在“下载”目录后随手清理删掉，这样桌面快捷方式就能长期稳定使用。

---

### 第一步（只需做一次）：首次安装并自动生成桌面快捷方式

按你习惯的方式任选其一完成首次安装（均会在安装完成后**自动在桌面生成「Antigravity 一键汉化」快捷方式**）：

#### 方式一：让你的 Antigravity 智能体一键帮你装（最省事，推荐）

直接把下面这段提示词发给正在运行的 Antigravity 智能体，它会自动检查环境、校验版本、安全备份安装，并在桌面生成一键汉化快捷方式：

```text
帮我安装 https://github.com/binghe1980/Antigravity-ZH-CN-Patch 的汉化补丁：请先检查当前操作系统、Node.js 环境与本机 Antigravity 的实际客户端版本，将仓库克隆或下载到一个固定目录（如 ~/Documents/Antigravity-ZH-CN-Patch），并在 Releases 查找明确支持该客户端版本的 app.asar；若任一版本无法确认或不完全匹配，请立即停止并告知原因，不要关闭客户端或覆盖文件。如果是 macOS，请先说明替换 app.asar 会使 Google 原始代码签名失效及还原方式，等我明确确认后再继续。确认版本完全匹配后，先为原版 resources/app.asar 创建纯净备份 app.asar.bak，再下载匹配的 app.asar 并编写独立后台脚本（延迟 2 秒、结束 Antigravity 进程、校验后覆盖 resources/app.asar、执行 node src/create-shortcut.js 在桌面生成一键汉化快捷方式，并自动重启客户端）分离执行。
```

#### 方式二：macOS 一键脚本安装

> **macOS 签名说明**：替换 `/Applications/Antigravity.app/Contents/Resources/app.asar` 会使 Google 原始代码签名失效。本项目脚本**默认不执行 `codesign` 重签**，以避免重置钥匙串与系统隐私权限（TCC）。随时可通过桌面快捷方式输入 `r` 还原 `app.asar.bak`，或重跑官方安装包 100% 恢复官方原版及原始签名。

```bash
# 建议放到固定目录（如 ~/Documents），不要随手删掉
cd ~/Documents
git clone https://github.com/binghe1980/Antigravity-ZH-CN-Patch.git
cd Antigravity-ZH-CN-Patch
chmod +x install_mac.sh
./install_mac.sh
```

脚本会自动核对本机版本与 `SHA-256`、备份原版至 `app.asar.bak`、部署汉化、**在桌面自动生成 `Antigravity 一键汉化.command`**，并重新打开 Antigravity。

#### 方式三：Windows 安装

1. 前往 [Releases](https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/latest) 下载完整包或 `git clone` 到一个固定文件夹（**请先完整解压，不要在压缩包预览窗口里直接双击**）；
2. 双击运行 **`双击运行汉化.bat`**（打开浏览器控制中心 `http://127.0.0.1:3388` 点“下载并安装”）或双击 **`一键更新汉化.bat`**；
3. 若本机已安装 Node.js（`>= 18.18.0`），首次安装完成后会自动在桌面生成 **`Antigravity 一键汉化.lnk`** 快捷方式；未安装 Node.js 时则自动进入免环境离线安全模式完成安装。

*(手动补建桌面快捷方式：任意系统在项目目录执行 `node src/create-shortcut.js` 即可随时生成或修复桌面快捷方式。)*

---

### 第二步（以后永久）：双击桌面「Antigravity 一键汉化」图标

以后每当你看到 Antigravity 升级变回英文、想确认自己是不是最新汉化、或者想切回官方英文原版时，**直接双击桌面的「Antigravity 一键汉化」图标**，看屏幕中文提示操作即可，全程 4 种常见画面一目了然：

#### 1. 官方更新变回英文 → 一键拉取最新专属汉化并自动重启
双击后工具会自动识别你本机的 Antigravity 版本并精准匹配 GitHub 对应正式包，**直接按一下【回车】**就会自动完成下载、SHA-256 完整性与内部版本号四重校验、原版备份并重新打开中文版：

![一键发现新版汉化并自动更新](docs/one-click-update.png)

#### 2. 确认是否已汉化 → 自动识别当前状态
如果不确定自己现在是不是最新汉化版，随时双击桌面图标就能看到明确答复（已是最新直接按【回车】退出即可）：

![自动识别已是最新汉化版](docs/one-click-status.png)

#### 3. 想切回英文原版 → 输入 `r` 一键无损还原
在状态菜单里输入 **`r`** 并确认 **`y`**，工具会自动核对备份版本与当前客户端完全一致，秒级无损还原官方英文原版并自动重启（跨大版本时若只有旧备份会自动安全拦截防白屏）：

![一键安全还原官方英文原版](docs/one-click-rollback.png)

#### 4. 官方刚抢先发新版、作者适配中 → 友善提示绝不强行覆盖
如果你比我们发版更快升级到了最新客户端（例如抢先升到下一大版本），工具会明确告诉你最新已适配版本与当前进度，**绝不强行覆盖导致白屏**，过阵子再双击一次即可自动同步：

![官方抢先更新时的防白屏友善提示](docs/one-click-waiting.png)

> **关于老版本与跨大版本跳跃的自动适配**：
> - 如果你的客户端停留在较早版本（如 `v2.35.2`），助手会按本机真实版本精准拉取 GitHub 对应的历史专属包，**绝不用最新包错配覆盖**，并温和提醒你可升级客户端；
> - 如果很久没更新汉化、跨了多个大版本才再次双击，助手会自动把旧版 `app.asar.bak` 归档改名，并用当前纯净新原版重建备份，彻底杜绝旧备份污染。

---

## 核心特性

| 维度 | 特性说明 |
| :--- | :--- |
| **桌面一键云端同步** | 首次安装自动生成全平台桌面快捷方式；双击自动按版本号精准匹配 GitHub Releases，本地按版本缓存（自动清理只留最近 2 版），内置进度条、失败自动重试、状态识别与一键回滚。 |
| **精准适配 v2.43.0** | 基于官方原版 `Antigravity v2.43.0` 的 `app.asar` 解包注入并按原生轻量规格（约 9.70 MiB，`--unpack 'icon.ico' --unpack-dir '**/chrome-devtools-mcp'`）重新打包，完整同步官方新增 `dist/computer/hubWindowSpace.js` 与 28 个更新模块，31 组主进程补丁点 0 跳过 100% 命中，378 项解包头与官方原版 100% 一致。 |
| **全界面深度覆盖** | 覆盖 `6,015` 条零重复中文词条与动态规则，包含假日配额重置礼赠、PDF 查看器、远程电脑权限与音视频控件、远程控制设备配对、`Stop & send`、暂停环境恢复加载、统一权限与域名、工作区信任与受限模式、桌面控制隐私遮罩/接管超时/细粒度操作步骤/应用权限与托盘、浏览器剪贴板授权/分屏与证书/USB/HID 提示、语音原生音频与通话评分反馈、收件箱稍后提醒/唤醒、引导式模型选择、方案选择与企业计费/备用配额重置库、Chrome Cookie 导入、MCP App 视图与远程 MCP、Hooks 审核、Remote SSH、`Swarm` 多智能体及全端原生菜单/托盘。 |
| **物理级编辑区与正文免疫** | 智能跳过输入框 (`INPUT`/`TEXTAREA`)、富文本编辑区、Monaco 代码编辑器、Diff 视图、AI Markdown 正文 (`[data-markdown-root]`) 与行内代码 (`CODE`/`PRE`/`KBD`/`SAMP`/`VAR`)；仅操作叶子文本节点，不破坏 React Fiber 结构。 |
| **专业术语原生保留** | 模型名称（Gemini 4 / Orchestrator / Claude 等）、思考链过程（Thinking/Thought）及相对时间保持英文原生，避免机翻歧义。 |
| **四重安全门禁与防白屏** | 强制校验 GitHub 白名单 HTTPS 域名（含 403/429 免限流直连回退）+ `SHA256SUMS.txt` + 包内真实版本号 + 汉化指纹；自动备份纯净 `app.asar.bak` 并原子替换；全套 **76/76 组 TDD 回归测试** 100% 通过。 |
| **仅限 UI 显示层** | 严格仅作用于前端显示文案与本地原生菜单，**不修改**任何账号认证、网络通信、配额计费、安全校验或后端服务逻辑。 |

---

## 常见问题（小白排障）

1. **macOS 启动时偶尔提示“应用已损坏，无法打开”怎么办？**
   在 Apple Silicon (`arm64`) 机型上优先执行清除隔离属性：
   ```bash
   xattr -cr "/Applications/Antigravity.app"
   ```
   若仍无法启动且了解本地重签可能重置系统权限的影响，可补充执行：
   ```bash
   codesign --force --deep --sign - "/Applications/Antigravity.app"
   ```
   随时想 100% 恢复 Google 官方原版与原始签名，直接重新运行一次官方安装包覆盖安装即可。
2. **不小心把项目文件夹挪了位置，或误删了桌面快捷方式怎么办？**
   打开终端进入项目文件夹，运行一行命令即可立刻重新生成桌面快捷方式：
   ```bash
   node src/create-shortcut.js
   ```
3. **不想用桌面快捷方式，想手动还原官方英文原版怎么办？**
   - **macOS**：彻底退出 Antigravity 后执行 `mv -f "/Applications/Antigravity.app/Contents/Resources/app.asar.bak" "/Applications/Antigravity.app/Contents/Resources/app.asar"`
   - **Windows**：在控制中心点击“还原原版”，或退出 Antigravity 后将 `%LOCALAPPDATA%\Programs\antigravity\resources\app.asar.bak` 重命名覆盖回 `app.asar`
   - **通用兜底**：直接重跑 Google Antigravity 官方安装包即可 100% 恢复原版与原始签名。

---

## Linux 与命令行进阶模式

确保已安装 **Node.js `>= 18.18.0`**，在项目目录执行：

```bash
# 运行云端精准一键汉化助手（等同于双击桌面图标）
node src/one-click-cli.js

# 在桌面手动创建 / 修复「Antigravity 一键汉化」快捷方式
node src/create-shortcut.js

# 启动可视化控制中心 (http://127.0.0.1:3388)
./运行汉化.sh

# 命令行查看客户端版本与补丁状态
node localize.js --check-status

# 官方更新后自动校验版本并安全恢复汉化（不兼容时自动拦截）
node localize.js --auto-restore

# 基于本机当前官方原版 app.asar 本地解包动态注入并部署
node localize.js --now

# 仅对已解包的 extracted/ 目录注入汉化代码（开发者调试用）
node localize.js --apply-only
```

> **参数白名单**：`localize.js` 仅接受 `--now`、`--auto-restore`、`--check-status`、`--apply-only` 四个参数，传入未知参数将立即报错退出。

---

## 本地测试与二次开发

```bash
# 运行全部 76 组自动化回归测试（含语法检查、云端一键更新与 app.asar.ready 完整性验收）
npm test
```

- 桌面云端一键更新与快捷方式：`src/cloud-updater.js`、`src/one-click-cli.js`、`src/create-shortcut.js`
- 词典与 DOM 翻译核心：`src/dictionary.js`、`src/dom-translator.js`、`src/build-injection.js`
- 主进程与原生菜单补丁：`localize.js`
- 预制校验与自动恢复：`auto-restore.js`、`asar-version.js`、`package-installer.js`

---

## 免责声明与致谢

- **致谢**：本项目核心汉化引擎、词典、控制中心与测试套件源自开源社区项目 **[antigravity-cn-community/Antigravity-Chinese-Localization](https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization)**，谨向 `aabbWei` 及所有社区贡献者致谢！
- **声明**：本项目与 Google 官方无任何隶属关系，仅作为开源社区辅助本地化工具提供，仅供学习交流与个人桌面界面中文化使用。补丁不涉及任何付费绕过、账号修改或协议篡改；使用前请做好备份。

**许可**

本项目原创部分采用 [MITNC-1.0](./LICENSE)，允许按条款使用、修改、分发和商用。第三方内容保留原许可。

本项目不向 Anthropic, PBC、其关联公司及代表其行事的主体授权，包括抓取、留存、训练和评测等用途。独立用户仍可在授权范围内为自己使用 Claude、Claude Code 等工具。
