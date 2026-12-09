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

console.log('=== 开始 Ticket-64 Antigravity v2.39.0 全量适配与特性专项测试 ===\n');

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
assert.ok(compareSemver(CURRENT_VERSION, '2.39.0') >= 0, `CURRENT_VERSION 应 >= 2.39.0，当前 ${CURRENT_VERSION}`);
assert.ok(compareSemver(RELEASE_VERSION, '2.39.0') >= 0, `RELEASE_VERSION 应 >= 2.39.0，当前 ${RELEASE_VERSION}`);

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extractedPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extracted', 'package.json'), 'utf8'));
assert.ok(compareSemver(rootPkg.version, '2.39.0') >= 0, `package.json version 应 >= 2.39.0，当前 ${rootPkg.version}`);
assert.ok(compareSemver(extractedPkg.version, '2.39.0') >= 0, `extracted/package.json version 应 >= 2.39.0，当前 ${extractedPkg.version}`);

const installMac = fs.readFileSync(path.join(ROOT, 'install_mac.sh'), 'utf8');
const expectedVerMatch = installMac.match(/EXPECTED_VERSION="([^"]+)"/);
assert.ok(expectedVerMatch && compareSemver(expectedVerMatch[1], '2.39.0') >= 0, 'install_mac.sh 预期版本应 >= 2.39.0');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlVerMatch = indexHtml.match(/控制中心\s*v([0-9.]+)/);
assert.ok(htmlVerMatch && compareSemver(htmlVerMatch[1], '2.39.0') >= 0, 'index.html 顶部版本号应 >= 2.39.0');

const changelogZh = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const changelogEn = fs.readFileSync(path.join(ROOT, 'CHANGELOG.en.md'), 'utf8');
assert.equal(extractChangelogSection(changelogZh, '2.39.0').matchedExact, true, 'CHANGELOG.md 必须精确包含 v2.39.0 章节');
assert.equal(extractChangelogSection(changelogEn, '2.39.0').matchedExact, true, 'CHANGELOG.en.md 必须精确包含 v2.39.0 章节');

const archZh = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.md'), 'utf8');
const archEn = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.en.md'), 'utf8');
assert.ok(archZh.includes('v2.39.0'), 'docs/architecture.md 应包含 v2.39.0 打包说明');
assert.ok(archEn.includes('v2.39.0'), 'docs/architecture.en.md 应包含 v2.39.0 打包说明');
console.log('[通过] 1. 全项目版本元数据、架构文档与 CHANGELOG 均 >= v2.39.0');

// 2. app.asar.ready 轻量解包头（含 icon.ico + chrome-devtools-mcp）、v2.39.0 新增模块与主进程重构点验证
const readyPath = path.join(ROOT, 'app.asar.ready');
const readyStat = fs.statSync(readyPath);
assert.ok(compareSemver(readAsarPackageVersion(readyPath), '2.39.0') >= 0, 'app.asar.ready 内 package.json 必须 >= 2.39.0');
assert.ok(readyStat.size < 10.5 * 1024 * 1024, `app.asar.ready 必须保持官方轻量规格 (<10.5 MiB)，实测 ${readyStat.size}`);
const readyHeader = readAsarHeader(readyPath);
assert.equal(
  Boolean(readyHeader.files?.['icon.ico']?.unpacked),
  true,
  'app.asar.ready 必须携带 --unpack "icon.ico" 解包标记以对齐官方 v2.39.0 规格'
);
assert.equal(
  Boolean(readyHeader.files?.node_modules?.files?.['chrome-devtools-mcp']?.files?.['package.json']?.unpacked),
  true,
  'app.asar.ready 必须携带 --unpack-dir "**/chrome-devtools-mcp" 解包标记'
);
assert.ok(readyHeader.files?.dist?.files?.computer?.files?.['fgStage.js'], 'app.asar.ready 应包含 v2.39.0 新增的 dist/computer/fgStage.js');

const trayJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'tray.js'), 'utf8');
assert.ok(trayJs.includes('function formatRunningAgentsLabel(count)'), 'tray.js 应同步 v2.39.0 formatRunningAgentsLabel 结构');
assert.ok(trayJs.includes('个智能体运行中') && trayJs.includes('没有智能体在运行'), 'tray.js formatRunningAgentsLabel 必须已完成中文汉化');
assert.ok(trayJs.includes('连接到 WSL') && trayJs.includes('offset + position'), 'tray.js insertTrayMenuItem 必须保留 offset + position 并完成汉化');

const desktopTrayJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'computer', 'desktopTrayController.js'), 'utf8');
assert.ok(desktopTrayJs.includes("'停止全部桌面智能体'"), 'desktopTrayController.js 必须完成 v2.39.0 Stop all desktop agents 汉化');

const ipcJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'ipcHandlers.js'), 'utf8');
assert.ok(ipcJs.includes("'Wake now': '立即唤醒'") && ipcJs.includes("'Copy message link': '复制消息链接'"), 'ipcHandlers.js 原生上下文菜单必须包含 v2.39.0 新增条目');
console.log(`[通过] 2. app.asar.ready (${readyStat.size} bytes) 版本 2.39.0、fgStage.js、tray/desktopTrayController/ipcHandlers 汉化与 icon.ico + chrome-devtools-mcp 官方解包头全部一致`);

// 3. 词典零重复与 v2.39.0 静态词条验证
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
assert.ok(Object.keys(dictionary).length >= 5615, `词典总量应 >= 5615，当前 ${Object.keys(dictionary).length}`);
assert.ok(Object.keys(coreWords).length >= 122, 'coreWords 不应缩水');

const { translateString } = loadTranslatorSandbox();

const staticCases = [
  ['Snooze', '稍后提醒'],
  ['Snoozed', '已延后提醒'],
  ['Wake now', '立即唤醒'],
  ['In 1 hour', '1 小时后'],
  ['In 3 hours', '3 小时后'],
  ['Tomorrow', '明天'],
  ['Next week', '下周'],
  ['Guided model selection', '引导式模型选择'],
  ['Agent emotes', '智能体表情动画'],
  ['Seasonal touches', '节日装饰效果'],
  ['Rate call', '为通话评分'],
  ['Misheard me', '听错了我的话'],
  ['Clear answers', '回答清晰'],
  ['Fast replies', '回复迅速'],
  ['Select plan', '选择方案'],
  ['Your plans', '您的方案'],
  ['No plan found', '未找到可用方案'],
  ['Other plan options', '其他方案选项'],
  ['Organization prepaid AI credits are empty', '组织预付 AI 额度已用尽'],
  ['Pay-as-you-go usage is not enabled', '未启用按量付费'],
  ['Use 1 banked reset?', '使用 1 次备用配额重置？'],
  ['Reset Gemini usage', '重置 Gemini 额度'],
  ['Computer Use', '桌面控制'],
  ['Open Desktop Hub window required', '需要打开桌面主控窗口'],
  ['Window hidden for privacy', '为保护隐私已隐藏窗口'],
  ['Screen is locked', '屏幕已锁定'],
  ['Computer is working', '桌面控制运行中'],
  ['Copy message link', '复制消息链接'],
  ['Quote in reply', '引用回复'],
  ['Forked conversation ready', '派生对话已就绪'],
  ['Original conversation was deleted', '原始对话已被删除'],
  ['Same conversation each run', '每次运行沿用同一对话'],
  ['Customize Shortcuts', '自定义快捷键'],
  ['Your MCP servers', '您的 MCP 服务器'],
  ['Available Locally', '本地可用'],
  ['Available in Remote', '远程可用'],
];

for (const [src, expected] of staticCases) {
  const actual = translateString(src);
  assert.equal(actual, expected, `静态翻译不匹配: "${src}" => "${actual}" (期望 "${expected}")`);
}
console.log(`[通过] 3. src/dictionary.js 零重复（总计 ${Object.keys(dictionary).length} 键），全部 ${staticCases.length} 项 v2.39.0 静态词条验证通过`);

// 4. v2.39.0 动态规则验证（含 $-安全与二次幂等性）
const dynamicCases = [
  ['3 banked resets', '3 次备用配额重置'],
  [', expires Jan 15', '，有效期至 Jan 15'],
  ['Until Tomorrow, 9:00 AM.', '暂停提醒至明天 9:00 AM。'],
  ['Until Mon 9:00 AM.', '暂停提醒至 Mon 9:00 AM。'],
  ['Permission for Safari $&', 'Safari $& 的权限'],
  ['Finder $1 is minimized', 'Finder $1 已最小化'],
  [
    'Permanently delete your hosted $& conversations, projects, scheduled tasks, connected plugins and settings. Data in the desktop app and your Google account are not affected.',
    '永久删除您的 hosted $& 对话、项目、定时任务、已连接插件和设置。桌面客户端与您的 Google 账号中的数据不受影响。',
  ],
  ['Delete all Cloud $1 data', '删除全部 Cloud $1 数据'],
  ['Required to create: Prompt, Schedule', '执行“创建”所需的条件：Prompt, Schedule'],
  ['Required to continue: Workspace', '执行“继续”所需的条件：Workspace'],
  ['Required to save: Name $&', '执行“保存”所需的条件：Name $&'],
];

for (const [src, expected] of dynamicCases) {
  const once = translateString(src);
  assert.equal(once, expected, `动态规则不匹配: "${src}" => "${once}" (期望 "${expected}")`);
  const twice = translateString(once);
  assert.equal(twice, once, `动态规则二次翻译非幂等: "${once}" => "${twice}"`);
}
console.log(`[通过] 4. 全部 ${dynamicCases.length} 组 v2.39.0 动态规则（含 $&/$1 安全与幂等性）验证通过`);

console.log('\n🎉 Ticket-64 Antigravity v2.39.0 专项测试全部通过！');
