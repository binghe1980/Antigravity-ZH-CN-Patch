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

console.log('=== 开始 Ticket-66 Antigravity v2.40.1 全量适配与特性专项测试 ===\n');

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
assert.ok(compareSemver(CURRENT_VERSION, '2.40.1') >= 0, `CURRENT_VERSION 应 >= 2.40.1，当前 ${CURRENT_VERSION}`);
assert.ok(compareSemver(RELEASE_VERSION, '2.40.1') >= 0, `RELEASE_VERSION 应 >= 2.40.1，当前 ${RELEASE_VERSION}`);

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extractedPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extracted', 'package.json'), 'utf8'));
assert.ok(compareSemver(rootPkg.version, '2.40.1') >= 0, `package.json version 应 >= 2.40.1，当前 ${rootPkg.version}`);
assert.ok(compareSemver(extractedPkg.version, '2.40.1') >= 0, `extracted/package.json version 应 >= 2.40.1，当前 ${extractedPkg.version}`);

const installMac = fs.readFileSync(path.join(ROOT, 'install_mac.sh'), 'utf8');
const expectedVerMatch = installMac.match(/EXPECTED_VERSION="([^"]+)"/);
assert.ok(expectedVerMatch && compareSemver(expectedVerMatch[1], '2.40.1') >= 0, 'install_mac.sh 预期版本应 >= 2.40.1');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlVerMatch = indexHtml.match(/控制中心\s*v([0-9.]+)/);
assert.ok(htmlVerMatch && compareSemver(htmlVerMatch[1], '2.40.1') >= 0, 'index.html 顶部版本号应 >= 2.40.1');

const changelogZh = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const changelogEn = fs.readFileSync(path.join(ROOT, 'CHANGELOG.en.md'), 'utf8');
assert.equal(extractChangelogSection(changelogZh, '2.40.1').matchedExact, true, 'CHANGELOG.md 必须精确包含 v2.40.1 章节');
assert.equal(extractChangelogSection(changelogEn, '2.40.1').matchedExact, true, 'CHANGELOG.en.md 必须精确包含 v2.40.1 章节');

const archZh = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.md'), 'utf8');
const archEn = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.en.md'), 'utf8');
assert.ok(archZh.includes('v2.40.1'), 'docs/architecture.md 应包含 v2.40.1 打包说明');
assert.ok(archEn.includes('v2.40.1'), 'docs/architecture.en.md 应包含 v2.40.1 打包说明');
console.log('[通过] 1. 全项目版本元数据、架构文档与 CHANGELOG 均 >= v2.40.1');

// 2. app.asar.ready 轻量解包头与 v2.40.1 版本对齐验证
const readyPath = path.join(ROOT, 'app.asar.ready');
const readyStat = fs.statSync(readyPath);
assert.ok(compareSemver(readAsarPackageVersion(readyPath), '2.40.1') >= 0, 'app.asar.ready 内 package.json 必须 >= 2.40.1');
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
console.log(`[通过] 2. app.asar.ready (${readyStat.size} bytes) 版本 2.40.1 与官方双解包头全部一致`);

// 3. 词典零重复与 v2.40.1 增量静态词条验证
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
assert.ok(Object.keys(dictionary).length >= 5801, `词典总量应 >= 5801，当前 ${Object.keys(dictionary).length}`);
assert.ok(Object.keys(coreWords).length >= 122, 'coreWords 不应缩水');

const { translateString } = loadTranslatorSandbox();

const staticCases = [
  ['Capture screen', '截取屏幕'],
  ['Move pointer', '移动指针'],
  ['Double-click', '双击'],
  ['Double-clicking', '正在双击'],
  ['Right-click', '右键点击'],
  ['Scroll up', '向上滚动'],
  ['Scroll down', '向下滚动'],
  ['Scroll left', '向左滚动'],
  ['Scroll right', '向右滚动'],
  ['Scrolling', '正在滚动'],
  ['Hovering', '正在悬停'],
  ['Going back', '正在返回'],
  ['Going forward', '正在前进'],
  ['Reloading page', '正在重新加载页面'],
  ['Switching tabs', '正在切换标签页'],
  ['Selecting option', '正在选择选项'],
  ['Select option', '选择选项'],
  ['Type text', '输入文本'],
  ['Pressing Space', '正在按下空格键'],
  ['Stopping...', '正在停止...'],
  ['Interrupted', '已中断'],
  ['Agent Access', '智能体访问权限'],
  ['Click the button in this window to choose.', '请点击此窗口中的按钮进行选择。'],
  ['Reveal in Finder', '在访达中显示'],
];

for (const [src, expected] of staticCases) {
  const actual = translateString(src);
  assert.equal(actual, expected, `静态翻译不匹配: "${src}" => "${actual}" (期望 "${expected}")`);
}
console.log(`[通过] 3. src/dictionary.js 零重复（总计 ${Object.keys(dictionary).length} 键），全部 ${staticCases.length} 项 v2.40.1 增量静态词条验证通过`);

// 4. v2.40.1 动态规则验证（含 $-安全与二次幂等性）
const dynamicCases = [
  ['More actions for MyTask $&', 'MyTask $& 的更多操作'],
  ['Recording shortcut for Toggle Panel $1', '正在录制快捷键：Toggle Panel $1'],
  ['Microphone access for devbox $&', 'devbox $& 的麦克风访问权限'],
  ['Authorization code for GitHub $1', 'GitHub $1 的授权码'],
  ['Image fetch failed (status 404)', '图片获取失败（状态码 404）'],
];

for (const [src, expected] of dynamicCases) {
  const once = translateString(src);
  assert.equal(once, expected, `动态规则不匹配: "${src}" => "${once}" (期望 "${expected}")`);
  const twice = translateString(once);
  assert.equal(twice, once, `动态规则二次翻译非幂等: "${once}" => "${twice}"`);
}
console.log(`[通过] 4. 全部 ${dynamicCases.length} 组 v2.40.1 动态规则（含 $&/$1 安全与幂等性）验证通过`);

console.log('\n🎉 Ticket-66 Antigravity v2.40.1 专项测试全部通过！');
