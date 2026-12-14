'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readAsarPackageVersion } = require('../asar-version');
const { loadTranslatorSandbox, compareSemver } = require('./helpers/translator-loader');
const { extractChangelogSection } = require('../release-assets/generate-release-assets');
const { dictionary, coreWords } = require('../src/dictionary');
const { CURRENT_VERSION, RELEASE_VERSION } = require('../localize');

const ROOT = path.resolve(__dirname, '..');

console.log('=== 开始 Ticket-65 Antigravity v2.40.0 全量适配与特性专项测试 ===\n');

function readAsarHeader(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const headerPrefix = Buffer.alloc(16);
    fs.readSync(fd, headerPrefix, 0, 16, 0);
    const jsonLen = headerPrefix.readUInt32LE(12);
    const jsonBuf = Buffer.alloc(jsonLen);
    fs.readSync(fd, jsonBuf, 0, jsonLen, 16);
    return JSON.parse(jsonBuf.toString('utf8'));
  } finally {
    fs.closeSync(fd);
  }
}

// 1. 版本元数据与文档同步检查
assert.ok(compareSemver(CURRENT_VERSION, '2.40.0') >= 0, `CURRENT_VERSION 应 >= 2.40.0，当前 ${CURRENT_VERSION}`);
assert.ok(compareSemver(RELEASE_VERSION, '2.40.0') >= 0, `RELEASE_VERSION 应 >= 2.40.0，当前 ${RELEASE_VERSION}`);

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extractedPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extracted', 'package.json'), 'utf8'));
assert.ok(compareSemver(rootPkg.version, '2.40.0') >= 0, `package.json version 应 >= 2.40.0，当前 ${rootPkg.version}`);
assert.ok(compareSemver(extractedPkg.version, '2.40.0') >= 0, `extracted/package.json version 应 >= 2.40.0，当前 ${extractedPkg.version}`);

const installMac = fs.readFileSync(path.join(ROOT, 'install_mac.sh'), 'utf8');
const expectedVerMatch = installMac.match(/EXPECTED_VERSION="([^"]+)"/);
assert.ok(expectedVerMatch && compareSemver(expectedVerMatch[1], '2.40.0') >= 0, 'install_mac.sh 预期版本应 >= 2.40.0');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlVerMatch = indexHtml.match(/控制中心\s*v([0-9.]+)/);
assert.ok(htmlVerMatch && compareSemver(htmlVerMatch[1], '2.40.0') >= 0, 'index.html 顶部版本号应 >= 2.40.0');

const changelogZh = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const changelogEn = fs.readFileSync(path.join(ROOT, 'CHANGELOG.en.md'), 'utf8');
assert.equal(extractChangelogSection(changelogZh, '2.40.0').matchedExact, true, 'CHANGELOG.md 必须精确包含 v2.40.0 章节');
assert.equal(extractChangelogSection(changelogEn, '2.40.0').matchedExact, true, 'CHANGELOG.en.md 必须精确包含 v2.40.0 章节');

const archZh = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.md'), 'utf8');
const archEn = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.en.md'), 'utf8');
assert.ok(archZh.includes('v2.40.0'), 'docs/architecture.md 应包含 v2.40.0 打包说明');
assert.ok(archEn.includes('v2.40.0'), 'docs/architecture.en.md 应包含 v2.40.0 打包说明');
console.log('[通过] 1. 全项目版本元数据、架构文档与 CHANGELOG 均 >= v2.40.0');

// 2. app.asar.ready 轻量解包头、v2.40.0 新增模块与主进程重构点验证
const readyPath = path.join(ROOT, 'app.asar.ready');
const readyStat = fs.statSync(readyPath);
assert.ok(compareSemver(readAsarPackageVersion(readyPath), '2.40.0') >= 0, 'app.asar.ready 内 package.json 必须 >= 2.40.0');
assert.ok(readyStat.size < 10.5 * 1024 * 1024, `app.asar.ready 必须保持官方轻量规格 (<10.5 MiB)，实测 ${readyStat.size}`);
const readyHeader = readAsarHeader(readyPath);
assert.equal(
  Boolean(readyHeader.files?.['icon.ico']?.unpacked),
  true,
  'app.asar.ready 必须携带 --unpack "icon.ico" 解包标记'
);
assert.equal(
  Boolean(readyHeader.files?.node_modules?.files?.['chrome-devtools-mcp']?.files?.['package.json']?.unpacked),
  true,
  'app.asar.ready 必须携带 --unpack-dir "**/chrome-devtools-mcp" 解包标记'
);
assert.ok(readyHeader.files?.dist?.files?.['certTrust.js'], 'app.asar.ready 应包含 v2.40.0 新增的 dist/certTrust.js');
assert.ok(readyHeader.files?.dist?.files?.actuator?.files?.['rendererProxy.js'], 'app.asar.ready 应包含 v2.40.0 新增的 dist/actuator/rendererProxy.js');
assert.ok(readyHeader.files?.dist?.files?.desktopHost?.files?.['finalScreenshots.js'], 'app.asar.ready 应包含 v2.40.0 新增的 dist/desktopHost/finalScreenshots.js');

const disconnectedJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'remote', 'disconnectedPage.js'), 'utf8');
assert.ok(disconnectedJs.includes('const BODY_BUTTON_LABELS = {') && disconnectedJs.includes("'重新连接'") && disconnectedJs.includes("'停止服务端'"), 'disconnectedPage.js 必须适配 v2.40.0 BODY_BUTTON_LABELS 汉化');

const customControlsJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'customWindowControls.js'), 'utf8');
assert.ok(customControlsJs.includes("minimize: '最小化'") && customControlsJs.includes("maximize: '最大化'") && customControlsJs.includes("close: '关闭'"), 'customWindowControls.js 必须已完成共享无边框窗口按钮提示汉化');

const remoteManagerJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'remote', 'remoteManager.js'), 'utf8');
assert.ok(remoteManagerJs.includes('仍在运行较旧版本的 Antigravity 服务端'), 'remoteManager.js 必须完成 v2.40.0 SERVER_TOO_OLD 错误提示汉化');
console.log(`[通过] 2. app.asar.ready (${readyStat.size} bytes) 版本 2.40.0、3 个新增模块、disconnectedPage/customWindowControls/remoteManager 汉化与官方解包头全部一致`);

// 3. 词典零重复与 v2.40.0 静态词条验证
const dictSrc = fs.readFileSync(path.join(ROOT, 'src', 'dictionary.js'), 'utf8');
const dictBody = dictSrc.match(/const\s+dictionary\s*=\s*\{([\s\S]*?)\n\};/);
assert.ok(dictBody, '无法解析 src/dictionary.js dictionary 对象');
const rawKeys = [];
for (const line of dictBody[1].split('\n')) {
  const m = line.match(/^\s*"((?:\\.|[^"\\])*)"\s*:/);
  if (m) rawKeys.push(JSON.parse('"' + m[1] + '"'));
}
const seenKeys = new Set();
const dupKeys = [];
for (const k of rawKeys) {
  if (seenKeys.has(k)) dupKeys.push(k);
  seenKeys.add(k);
}
assert.equal(dupKeys.length, 0, `src/dictionary.js 存在重复键: ${dupKeys.join(', ')}`);
assert.equal(rawKeys.length, Object.keys(dictionary).length, '解析键数应等于运行时 dictionary 键数');
assert.ok(Object.keys(dictionary).length >= 5776, `词典总量应 >= 5776，当前 ${Object.keys(dictionary).length}`);
assert.ok(Object.keys(coreWords).length >= 122, 'coreWords 不应缩水');

const { translateString } = loadTranslatorSandbox();

const staticCases = [
  ['This project is in Restricted Mode', '此项目正处于受限模式'],
  ['Trust folders in this project?', '信任此项目中的文件夹？'],
  ['Stay restricted', '保持受限'],
  ['Untrust', '取消信任'],
  ['Untrusted folders', '不受信任的文件夹'],
  ['Workspace Trust is not available', '工作区信任功能当前不可用'],
  ['A password or secure field is on screen', '屏幕上检测到密码或安全输入框'],
  ['Window title matches a privacy rule', '窗口标题命中隐私保护规则'],
  ['This app is excluded from computer view', '此应用已被排除在桌面视图之外'],
  ['Control went back to the agent: no input for two minutes.', '控制权已交还给智能体：连续两分钟无操作输入。'],
  ['Take control', '接管控制'],
  ['Watch live', '实时查看'],
  ['Computer steps', '桌面控制步骤'],
  ['Confirm action', '确认操作'],
  ['Browser is working', '浏览器运行中'],
  ['No active browser session', '当前没有活跃的浏览器会话'],
  ['Shared control', '共享控制'],
  ['Your Chrome tabs', '您的 Chrome 标签页'],
  ['The certificate has been revoked.', '该证书已被吊销。'],
  ['This page wants to connect to a USB device', '此页面请求连接到 USB 设备'],
  ['Daily voice dictation limit reached. Try again later.', '已达到每日语音听写上限，请稍后再试。'],
  ['Voice dictation timed out. Please try again.', '语音听写超时，请重试。'],
  ['Banked resets vault', '备用配额重置库'],
  ['Higher usage limits, billed through Google One', '更高使用额度，通过 Google One 计费'],
  ['Failed to reorder queued messages', '重新排序排队消息失败'],
  ['About thinking effort', '关于思考力度'],
  ['Automation backlog', '自动化待办队列'],
  ['Resolve / Return to Inbox', '标为已解决 / 移回收件箱'],
  ['Unread mention', '未读提及'],
  ['Group Chat', '群组对话'],
  ['Base branch for new worktree', '新建 Worktree 的基准分支'],
  ['Downloading Update', '正在下载更新'],
  ['Installing Update', '正在安装更新'],
  ['Relaunch', '重新启动'],
  ['Table of contents', '目录'],
  ['Scratchpad', '草稿本'],
];

for (const [src, expected] of staticCases) {
  const actual = translateString(src);
  assert.equal(actual, expected, `静态翻译不匹配: "${src}" => "${actual}" (期望 "${expected}")`);
}
console.log(`[通过] 3. src/dictionary.js 零重复（总计 ${Object.keys(dictionary).length} 键），全部 ${staticCases.length} 项 v2.40.0 静态词条验证通过`);

// 4. v2.40.0 动态规则验证（含 $-安全与二次幂等性）
const dynamicCases = [
  ['Trust folders in MyProject $&?', '信任 MyProject $& 中的文件夹？'],
  ['Requesting permission to grant administrator access for installer $1', '正在请求授予管理员权限：installer $1'],
  ['Switch environment (prod-box $&)', '切换环境 (prod-box $&)'],
  ['devbox $1 runs an older version of Antigravity.', 'devbox $1 运行的是较旧版本的 Antigravity。'],
  ['Update Antigravity on devbox $& to continue here.', '请先更新 devbox $& 上的 Antigravity 以在此继续。'],
  [
    'Pages load without iframe restrictions. Take control at any time to pause the agent, or open a Google Chrome tab when a site needs your personal sign-in or security key.',
    '页面加载不受 iframe 限制。您可以随时接管控制以暂停智能体，或在网站需要个人登录或安全密钥时打开 Google Chrome 标签页。',
  ],
  ['Total media size exceeds 20MB limit', '媒体总大小超过 20MB 上限'],
];

for (const [src, expected] of dynamicCases) {
  const once = translateString(src);
  assert.equal(once, expected, `动态规则不匹配: "${src}" => "${once}" (期望 "${expected}")`);
  const twice = translateString(once);
  assert.equal(twice, once, `动态规则二次翻译非幂等: "${once}" => "${twice}"`);
}
console.log(`[通过] 4. 全部 ${dynamicCases.length} 组 v2.40.0 动态规则（含 $&/$1 安全与幂等性）验证通过`);

console.log('\n🎉 Ticket-65 Antigravity v2.40.0 专项测试全部通过！');
