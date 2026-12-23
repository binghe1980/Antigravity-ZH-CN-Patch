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

console.log('=== 开始 Ticket-68 Antigravity v2.43.0 全量适配与特性专项测试 ===\n');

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
assert.ok(compareSemver(CURRENT_VERSION, '2.43.0') >= 0, `CURRENT_VERSION 应 >= 2.43.0，当前 ${CURRENT_VERSION}`);
assert.ok(compareSemver(RELEASE_VERSION, '2.43.0') >= 0, `RELEASE_VERSION 应 >= 2.43.0，当前 ${RELEASE_VERSION}`);

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extractedPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extracted', 'package.json'), 'utf8'));
assert.ok(compareSemver(rootPkg.version, '2.43.0') >= 0, `package.json version 应 >= 2.43.0，当前 ${rootPkg.version}`);
assert.ok(compareSemver(extractedPkg.version, '2.43.0') >= 0, `extracted/package.json version 应 >= 2.43.0，当前 ${extractedPkg.version}`);

const installMac = fs.readFileSync(path.join(ROOT, 'install_mac.sh'), 'utf8');
const expectedVerMatch = installMac.match(/EXPECTED_VERSION="([^"]+)"/);
assert.ok(expectedVerMatch && compareSemver(expectedVerMatch[1], '2.43.0') >= 0, 'install_mac.sh 预期版本应 >= 2.43.0');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlVerMatch = indexHtml.match(/控制中心\s*v([0-9.]+)/);
assert.ok(htmlVerMatch && compareSemver(htmlVerMatch[1], '2.43.0') >= 0, 'index.html 顶部版本号应 >= 2.43.0');

const changelogZh = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const changelogEn = fs.readFileSync(path.join(ROOT, 'CHANGELOG.en.md'), 'utf8');
assert.equal(extractChangelogSection(changelogZh, '2.43.0').matchedExact, true, 'CHANGELOG.md 必须精确包含 v2.43.0 章节');
assert.equal(extractChangelogSection(changelogEn, '2.43.0').matchedExact, true, 'CHANGELOG.en.md 必须精确包含 v2.43.0 章节');

const archZh = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.md'), 'utf8');
const archEn = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.en.md'), 'utf8');
assert.ok(archZh.includes('v2.43.0'), 'docs/architecture.md 应包含 v2.43.0 打包说明');
assert.ok(archEn.includes('v2.43.0'), 'docs/architecture.en.md 应包含 v2.43.0 打包说明');
console.log('[通过] 1. 全项目版本元数据、架构文档与 CHANGELOG 均 >= v2.43.0');

// 2. app.asar.ready 轻量解包头与 v2.43.0 新增模块验证
const readyPath = path.join(ROOT, 'app.asar.ready');
const readyStat = fs.statSync(readyPath);
assert.ok(compareSemver(readAsarPackageVersion(readyPath), '2.43.0') >= 0, 'app.asar.ready 内 package.json 必须 >= 2.43.0');
assert.ok(readyStat.size < 12 * 1024 * 1024, `app.asar.ready 必须保持官方轻量规格 (<12 MiB)，实测 ${readyStat.size}`);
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
assert.ok(readyHeader.files?.dist?.files?.computer?.files?.['hubWindowSpace.js'], 'app.asar.ready 应包含 v2.43.0 新增的 dist/computer/hubWindowSpace.js');
console.log(`[通过] 2. app.asar.ready (${readyStat.size} bytes) 版本 2.43.0、hubWindowSpace.js 与官方双解包头全部一致`);

// 3. 词典零重复与 v2.43.0 静态词条验证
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
assert.ok(Object.keys(dictionary).length >= 6015, `词典总量应 >= 6015，当前 ${Object.keys(dictionary).length}`);
assert.ok(Object.keys(coreWords).length >= 122, 'coreWords 不应缩水');

const { translateString } = loadTranslatorSandbox();

const staticCases = [
  ['Holiday reset gift', '假日配额重置礼赠'],
  ['A holiday reset, on us', '送您一次假日配额重置'],
  ['Your Gemini usage limits have been reset!', '您的 Gemini 使用额度已重置！'],
  ['Enjoy the reset! Happy holidays.', '尽情享用本次配额重置吧！祝您节日快乐。'],
  ['Hide holiday hat', '隐藏节日小帽'],
  ['Loading PDF viewer', '正在加载 PDF 查看器'],
  ['Unable to load PDF viewer.', '无法加载 PDF 查看器。'],
  ['Remote Computer Permissions', '远程电脑权限'],
  ['Change permissions on the remote computer', '在远程电脑上更改权限'],
  ['Computer access ready', '电脑访问权限已就绪'],
  ['Computer access required', '需要电脑访问权限'],
  ['Final result screenshot', '最终结果截图'],
  ['Open video', '打开视频'],
  ['Pause video', '暂停视频'],
  ['Mute audio', '音频静音'],
  ['Save audio', '保存音频'],
  ['Audio clip', '音频片段'],
  ['Plugins views', '插件视图'],
  ['Choose plugins environment', '选择插件环境'],
  ['Upload skill', '上传技能'],
  ['Workspaces (Archived)', '工作区（已归档）'],
  ['Gemini Enterprise Quota', 'Gemini Enterprise 配额'],
  ['Refresh plan and quota', '刷新方案与配额'],
  ['You are subscribed to the best plan.', '您当前已订阅最高级别方案。'],
  ['Signed in on this computer', '已在此电脑上登录'],
  ['Notification badge', '通知徽标'],
  ['Downloads, in progress', '正在下载'],
  ['Unable to load sandboxed HTML preview.', '无法加载沙盒 HTML 预览。'],
  ['Reading terminal:', '正在读取终端：'],
  ['Key is required.', '密钥不能为空。'],
];

for (const [src, expected] of staticCases) {
  const actual = translateString(src);
  assert.equal(actual, expected, `静态翻译不匹配: "${src}" => "${actual}" (期望 "${expected}")`);
}
console.log(`[通过] 3. src/dictionary.js 零重复（总计 ${Object.keys(dictionary).length} 键），全部 ${staticCases.length} 项 v2.43.0 静态词条验证通过`);

// 4. v2.43.0 动态规则验证（含 $-安全与二次幂等性）
const dynamicCases = [
  [
    'Billing is not enabled for your organization. Please ask your administrator to review billing in the Gemini Admin Console at https://admin.google.com/billing?$&.',
    '您的组织尚未启用计费。请联系管理员前往 Gemini 管理控制台 (https://admin.google.com/billing?$&) 检查计费设置。',
  ],
];

for (const [src, expected] of dynamicCases) {
  const once = translateString(src);
  assert.equal(once, expected, `动态规则不匹配: "${src}" => "${once}" (期望 "${expected}")`);
  const twice = translateString(once);
  assert.equal(twice, once, `动态规则二次翻译非幂等: "${once}" => "${twice}"`);
}
console.log(`[通过] 4. 全部 ${dynamicCases.length} 组 v2.43.0 动态规则（含 $& 安全与幂等性）验证通过`);

console.log('\n🎉 Ticket-68 Antigravity v2.43.0 专项测试全部通过！');
