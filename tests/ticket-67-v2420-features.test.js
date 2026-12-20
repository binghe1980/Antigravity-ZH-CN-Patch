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

console.log('=== 开始 Ticket-67 Antigravity v2.42.0 全量适配与特性专项测试 ===\n');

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
assert.ok(compareSemver(CURRENT_VERSION, '2.42.0') >= 0, `CURRENT_VERSION 应 >= 2.42.0，当前 ${CURRENT_VERSION}`);
assert.ok(compareSemver(RELEASE_VERSION, '2.42.0') >= 0, `RELEASE_VERSION 应 >= 2.42.0，当前 ${RELEASE_VERSION}`);

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extractedPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extracted', 'package.json'), 'utf8'));
assert.ok(compareSemver(rootPkg.version, '2.42.0') >= 0, `package.json version 应 >= 2.42.0，当前 ${rootPkg.version}`);
assert.ok(compareSemver(extractedPkg.version, '2.42.0') >= 0, `extracted/package.json version 应 >= 2.42.0，当前 ${extractedPkg.version}`);

const installMac = fs.readFileSync(path.join(ROOT, 'install_mac.sh'), 'utf8');
const expectedVerMatch = installMac.match(/EXPECTED_VERSION="([^"]+)"/);
assert.ok(expectedVerMatch && compareSemver(expectedVerMatch[1], '2.42.0') >= 0, 'install_mac.sh 预期版本应 >= 2.42.0');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlVerMatch = indexHtml.match(/控制中心\s*v([0-9.]+)/);
assert.ok(htmlVerMatch && compareSemver(htmlVerMatch[1], '2.42.0') >= 0, 'index.html 顶部版本号应 >= 2.42.0');

const changelogZh = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const changelogEn = fs.readFileSync(path.join(ROOT, 'CHANGELOG.en.md'), 'utf8');
assert.equal(extractChangelogSection(changelogZh, '2.42.0').matchedExact, true, 'CHANGELOG.md 必须精确包含 v2.42.0 章节');
assert.equal(extractChangelogSection(changelogEn, '2.42.0').matchedExact, true, 'CHANGELOG.en.md 必须精确包含 v2.42.0 章节');

const archZh = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.md'), 'utf8');
const archEn = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.en.md'), 'utf8');
assert.ok(archZh.includes('v2.42.0'), 'docs/architecture.md 应包含 v2.42.0 打包说明');
assert.ok(archEn.includes('v2.42.0'), 'docs/architecture.en.md 应包含 v2.42.0 打包说明');
console.log('[通过] 1. 全项目版本元数据、架构文档与 CHANGELOG 均 >= v2.42.0');

// 2. app.asar.ready 轻量解包头、v2.42.0 新增模块与剪贴板授权原生弹窗汉化验证
const readyPath = path.join(ROOT, 'app.asar.ready');
const readyStat = fs.statSync(readyPath);
assert.ok(compareSemver(readAsarPackageVersion(readyPath), '2.42.0') >= 0, 'app.asar.ready 内 package.json 必须 >= 2.42.0');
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
assert.ok(readyHeader.files?.dist?.files?.['scriptJailLockdown.js'], 'app.asar.ready 应包含 v2.42.0 新增的 dist/scriptJailLockdown.js');
assert.ok(readyHeader.files?.dist?.files?.computer?.files?.['browserDeniedNotice.js'], 'app.asar.ready 应包含 v2.42.0 新增的 dist/computer/browserDeniedNotice.js');
assert.ok(readyHeader.files?.dist?.files?.computerActuator?.files?.['intentFacade.js'], 'app.asar.ready 应包含 v2.42.0 新增的 dist/computerActuator/intentFacade.js');

const webviewBrowserJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'webviewBrowser.js'), 'utf8');
assert.ok(
  webviewBrowserJs.includes("title: '剪贴板访问权限'") &&
    webviewBrowserJs.includes("buttons: ['允许', '拦截']") &&
    webviewBrowserJs.includes('请求读取您的剪贴板'),
  'webviewBrowser.js 必须已完成 v2.42.0 剪贴板访问原生弹窗汉化'
);
console.log(`[通过] 2. app.asar.ready (${readyStat.size} bytes) 版本 2.42.0、新增核心模块、webviewBrowser 剪贴板弹窗汉化与官方双解包头全部一致`);

// 3. 词典零重复与 v2.42.0 静态词条验证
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
assert.ok(Object.keys(dictionary).length >= 5915, `词典总量应 >= 5915，当前 ${Object.keys(dictionary).length}`);
assert.ok(Object.keys(coreWords).length >= 122, 'coreWords 不应缩水');

const { translateString } = loadTranslatorSandbox();

const staticCases = [
  ['Checking Remote Control…', '正在检查远程控制…'],
  ['One-time Remote Control pairing link', '一次性远程控制配对链接'],
  ['Pair a new device', '配对新设备'],
  ['10-digit pairing code', '10 位配对码'],
  ['Pairing code expired', '配对码已过期'],
  ['Generate new code', '重新生成配对码'],
  ['Device unpaired.', '设备已取消配对。'],
  ['Stop & send', '停止并发送'],
  ['Stop current turn and send now', '停止当前回合并立即发送'],
  ['Click to resume', '点击恢复'],
  ['Resume to load', '恢复以加载'],
  ['Resume environment to load media', '恢复环境以加载媒体'],
  ['Permissions & domains', '权限与域名'],
  ['Back to Permissions', '返回权限设置'],
  ['Using computer', '正在使用电脑'],
  ['Using computer · Thinking…', '正在使用电脑 · 思考中…'],
  ['Using browser and computer', '正在同时使用浏览器和电脑'],
  ['No computer steps recorded', '未记录任何电脑操作步骤'],
  ['Browser Use suggestion', '浏览器使用建议'],
  ['High-stakes browser action', '高风险浏览器操作'],
  ['Controlled elsewhere', '已在别处控制'],
  ['Review hooks before enabling', '启用前请先审核 Hooks'],
  ['Accept suggestion (Tab)', '接受建议 (Tab)'],
  ['Code search is only available for local workspaces.', '代码搜索仅适用于本地工作区。'],
  ['Telemetry is disabled for enterprise and Google Cloud plans.', '企业版与 Google Cloud 方案已禁用遥测。'],
  ['Recents', '最近使用'],
  ['Expand table', '展开表格'],
  ['Manage API Key', '管理 API 密钥'],
  ['Trusted (inherited)', '已信任（继承）'],
  ['Open the Swarm UI', '打开 Swarm 界面'],
];

for (const [src, expected] of staticCases) {
  const actual = translateString(src);
  assert.equal(actual, expected, `静态翻译不匹配: "${src}" => "${actual}" (期望 "${expected}")`);
}
console.log(`[通过] 3. src/dictionary.js 零重复（总计 ${Object.keys(dictionary).length} 键），全部 ${staticCases.length} 项 v2.42.0 静态词条验证通过`);

// 4. v2.42.0 动态规则验证（含 $-安全与二次幂等性）
const dynamicCases = [
  ['Expires in 4:59', '将在 4:59 后过期'],
  ['Unpair iPhone 16 (abc123 $&)', '取消配对 iPhone 16 (abc123 $&)'],
  ['Resume environment to load image.png $1', '恢复环境以加载 image.png $1'],
  ['Resuming environment to load video.mp4 $&', '正在恢复环境以加载 video.mp4 $&'],
  ['Signed by Apple Inc. $1', '签名者：Apple Inc. $1'],
  ['Using computer (12s)', '正在使用电脑 (12秒)'],
  ['Using computer · Thinking (5s)…', '正在使用电脑 · 思考中 (5秒)…'],
  ['Using computer · Safari · Thinking (8s)…', '正在使用电脑 · Safari · 思考中 (8秒)…'],
  ['Using computer · Safari · Thinking…', '正在使用电脑 · Safari · 思考中…'],
  [
    "Always isn't offered for helper $&: it runs as a standalone executable without an app bundle.",
    '不支持为 helper $& 设置“始终允许”：该程序为无应用包结构的独立可执行文件。',
  ],
  [
    'Your network blocked voice dictation. Ask your admin to allow HTTP/2 to speech.googleapis.com and exempt it from TLS inspection.',
    '您的网络拦截了语音听写。请联系管理员放行到 speech.googleapis.com 的 HTTP/2 流量并将其排除在 TLS 检查之外。',
  ],
  [
    'Your network blocked voice dictation. Ask your admin to exempt speech.googleapis.com from TLS inspection.',
    '您的网络拦截了语音听写。请联系管理员将 speech.googleapis.com 排除在 TLS 检查之外。',
  ],
  [
    'Your network blocked voice dictation. Ask your admin to allow HTTP/2 to speech.googleapis.com.',
    '您的网络拦截了语音听写。请联系管理员放行到 speech.googleapis.com 的 HTTP/2 流量。',
  ],
  [
    "Your network's proxy blocked voice dictation. Ask your admin to allow connections to speech.googleapis.com.",
    '您的网络代理拦截了语音听写。请联系管理员允许连接到 speech.googleapis.com。',
  ],
  ["Always allow 'git status $&'", "始终允许 'git status $&'"],
  ["Couldn't import cookies for github.com. Try again.", '无法导入 github.com 的 Cookie，请重试。'],
];

for (const [src, expected] of dynamicCases) {
  const once = translateString(src);
  assert.equal(once, expected, `动态规则不匹配: "${src}" => "${once}" (期望 "${expected}")`);
  const twice = translateString(once);
  assert.equal(twice, once, `动态规则二次翻译非幂等: "${once}" => "${twice}"`);
}
console.log(`[通过] 4. 全部 ${dynamicCases.length} 组 v2.42.0 动态规则（含 $&/$1 安全与幂等性）验证通过`);

console.log('\n🎉 Ticket-67 Antigravity v2.42.0 专项测试全部通过！');
