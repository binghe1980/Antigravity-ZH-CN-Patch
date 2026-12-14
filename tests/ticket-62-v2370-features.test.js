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

console.log('=== 开始 Ticket-62 Antigravity v2.37.0 全量适配与特性专项测试 ===\n');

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

// 1. 版本元数据与文档同步检查（向后兼容后续版本迭代）
assert.ok(compareSemver(CURRENT_VERSION, '2.37.0') >= 0, `CURRENT_VERSION 应 >= 2.37.0，当前 ${CURRENT_VERSION}`);
assert.ok(compareSemver(RELEASE_VERSION, '2.37.0') >= 0, `RELEASE_VERSION 应 >= 2.37.0，当前 ${RELEASE_VERSION}`);

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extractedPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extracted', 'package.json'), 'utf8'));
assert.ok(compareSemver(rootPkg.version, '2.37.0') >= 0, `package.json version 应 >= 2.37.0，当前 ${rootPkg.version}`);
assert.ok(compareSemver(extractedPkg.version, '2.37.0') >= 0, `extracted/package.json version 应 >= 2.37.0，当前 ${extractedPkg.version}`);

const installMac = fs.readFileSync(path.join(ROOT, 'install_mac.sh'), 'utf8');
const expectedVerMatch = installMac.match(/EXPECTED_VERSION="([^"]+)"/);
assert.ok(expectedVerMatch && compareSemver(expectedVerMatch[1], '2.37.0') >= 0, 'install_mac.sh 预期版本应 >= 2.37.0');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlVerMatch = indexHtml.match(/控制中心\s*v([0-9.]+)/);
assert.ok(htmlVerMatch && compareSemver(htmlVerMatch[1], '2.37.0') >= 0, 'index.html 顶部版本号应 >= 2.37.0');

const changelogZh = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const changelogEn = fs.readFileSync(path.join(ROOT, 'CHANGELOG.en.md'), 'utf8');
assert.equal(extractChangelogSection(changelogZh, '2.37.0').matchedExact, true, 'CHANGELOG.md 必须精确包含 v2.37.0 章节');
assert.equal(extractChangelogSection(changelogEn, '2.37.0').matchedExact, true, 'CHANGELOG.en.md 必须精确包含 v2.37.0 章节');

const archZh = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.md'), 'utf8');
const archEn = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.en.md'), 'utf8');
assert.ok(archZh.includes('v2.37.0'), 'docs/architecture.md 应包含 v2.37.0 打包说明');
assert.ok(archEn.includes('v2.37.0'), 'docs/architecture.en.md 应包含 v2.37.0 打包说明');
console.log('[通过] 1. 全项目版本元数据、架构文档与 CHANGELOG 均 >= v2.37.0');

// 2. app.asar.ready 轻量解包头与版本验证
const readyPath = path.join(ROOT, 'app.asar.ready');
const readyStat = fs.statSync(readyPath);
assert.ok(compareSemver(readAsarPackageVersion(readyPath), '2.37.0') >= 0, 'app.asar.ready 内 package.json 必须 >= 2.37.0');
assert.ok(readyStat.size < 10 * 1024 * 1024, `app.asar.ready 必须保持官方轻量规格 (<10 MiB)，实测 ${readyStat.size}`);
const readyHeader = readAsarHeader(readyPath);
assert.equal(
  Boolean(readyHeader.files?.node_modules?.files?.['chrome-devtools-mcp']?.files?.['package.json']?.unpacked),
  true,
  'app.asar.ready 必须携带 --unpack-dir "**/chrome-devtools-mcp" 解包标记'
);
assert.ok(readyHeader.files?.dist?.files?.['mcpAppViews.js'], 'app.asar.ready 应包含 v2.37.0 新增的 dist/mcpAppViews.js');
assert.ok(readyHeader.files?.dist?.files?.['mcpAppViewPreload.js'], 'app.asar.ready 应包含 v2.37.0 新增的 dist/mcpAppViewPreload.js');
console.log(`[通过] 2. app.asar.ready (${readyStat.size} bytes) 版本 2.37.0、MCP App 模块与官方 chrome-devtools-mcp 解包头全部一致`);

// 3. 词典零重复与 v2.37.0 静态词条验证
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
assert.ok(Object.keys(dictionary).length >= 5357, `词典总量应 >= 5357，当前 ${Object.keys(dictionary).length}`);
assert.ok(Object.keys(coreWords).length >= 122, 'coreWords 不应缩水');

const { translateString } = loadTranslatorSandbox();

const staticCases = [
  ['Set up remote automation in chat', '在对话中设置远程自动化'],
  ['Set up or change a remote automation in chat', '在对话中设置或修改远程自动化'],
  ['Set up in chat', '在对话中设置'],
  ['Edit in chat', '在对话中编辑'],
  ['Signed-in accounts', '已登录账户'],
  ['Unnamed MCP Server', '未命名 MCP 服务器'],
  ['Browse Connectors', '浏览连接器'],
  ['Starter Quota', '入门配额'],
  ['Higher limits on AI Pro', 'AI Pro 享有更高限额'],
  ['Higher limits on AI Ultra', 'AI Ultra 享有更高限额'],
  ['Start paid Pro for Argon & Neon', '开通付费 Pro 版以使用 Argon 与 Neon'],
  ['Upgrade for highest rate limits', '升级以获得最高速率限额'],
  ['Upgrade to AI Ultra', '升级至 AI Ultra'],
  ['Copy thread link', '复制话题链接'],
  ['Thread link copied', '话题链接已复制'],
  ['Cloning locally…', '正在本地克隆…'],
  ['Sidecar error', 'Sidecar 错误'],
  ['This sidecar failed to start.', '此 Sidecar 启动失败。'],
  ['Mention suggestions', '提及建议'],
  ['Unfold code block', '展开代码块'],
  ['Fullscreen (f)', '全屏 (f)'],
  ['Clicked in Browser', '已在浏览器中点击'],
  ['Typing into Browser', '正在浏览器中输入'],
  ['Taking Screenshot', '正在截图'],
  ['+ Add Hook', '+ 添加 Hook'],
];
for (const [en, expectedCn] of staticCases) {
  assert.equal(translateString(en), expectedCn, `静态词条翻译失配: ${en}`);
  assert.equal(translateString(expectedCn), expectedCn, `静态词条幂等性失败: ${expectedCn}`);
}
console.log(`[通过] 3. 词典零重复 (${rawKeys.length} 键) 及 v2.37.0 静态词条全部精确命中且幂等`);

// 4. v2.37.0 $-安全动态回调规则及幂等性验证
const dynamicCases = [
  ['App view for tool', '应用视图：工具'],
  ['App view for $1$&Chart', '应用视图：$1$&Chart'],
  ['MCP App: $1 Dashboard', 'MCP 应用：$1 Dashboard'],
  ['+3 attachments', '+3 个附件'],
  ['+1 attachment', '+1 个附件'],
  ['Running for 2m 15s', '已运行 2 分钟 15 秒'],
  ['Invalid embed: $1$&bad-uri', '无效嵌入：$1$&bad-uri'],
  ['⚠️ Failed to render LaTeX: $1 token', '⚠️ 渲染 LaTeX 失败：$1 token'],
  ['⚠️ Failed to render Mermaid diagram: $& syntax', '⚠️ 渲染 Mermaid 图表失败：$& syntax'],
];
for (const [en, expectedCn] of dynamicCases) {
  const actual = translateString(en);
  assert.equal(actual, expectedCn, `动态规则输出不符合预期:\n  输入: ${en}\n  期望: ${expectedCn}\n  实际: ${actual}`);
  assert.equal(translateString(actual), expectedCn, `动态规则二次翻译非幂等: ${actual}`);
}
console.log(`[通过] 4. ${dynamicCases.length} 组 v2.37.0 $-安全动态回调规则及幂等性全部通过`);

// 5. extracted/dist 主进程新模块与加载层窗口按钮汉化验证
assert.ok(fs.existsSync(path.join(ROOT, 'extracted', 'dist', 'mcpAppViews.js')), 'extracted/dist/mcpAppViews.js 应存在');
assert.ok(fs.existsSync(path.join(ROOT, 'extracted', 'dist', 'mcpAppViewPreload.js')), 'extracted/dist/mcpAppViewPreload.js 应存在');
const loadingOverlayContent = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'loadingOverlay.js'), 'utf8');
const customControlsPath = path.join(ROOT, 'extracted', 'dist', 'customWindowControls.js');
const windowControlsSource = fs.existsSync(customControlsPath)
  ? loadingOverlayContent + '\n' + fs.readFileSync(customControlsPath, 'utf8')
  : loadingOverlayContent;
assert.ok(windowControlsSource.includes("minimize: '最小化'"), '窗口控制按钮模块应已汉化最小化按钮提示');
assert.ok(windowControlsSource.includes("maximize: '最大化'"), '窗口控制按钮模块应已汉化最大化按钮提示');
assert.ok(windowControlsSource.includes("close: '关闭'"), '窗口控制按钮模块应已汉化关闭按钮提示');
const preloadContent = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'preload.js'), 'utf8');
const wizardPreloadContent = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'ideInstall', 'wizardPreload.js'), 'utf8');
assert.ok(preloadContent.includes('Set up remote automation in chat'), 'extracted/dist/preload.js 应已同步 v2.37.0 词典');
assert.ok(wizardPreloadContent.includes('Set up remote automation in chat'), 'extracted/dist/ideInstall/wizardPreload.js 应已同步 v2.37.0 词典');
console.log('[通过] 5. extracted/dist v2.37.0 新增模块、loadingOverlay 窗口按钮与预加载注入均已同步');

console.log('\n🎉 Ticket-62 全部 Antigravity v2.37.0 适配与增强测试通过！');
