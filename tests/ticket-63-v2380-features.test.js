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

console.log('=== 开始 Ticket-63 Antigravity v2.38.0 全量适配与特性专项测试 ===\n');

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
assert.ok(compareSemver(CURRENT_VERSION, '2.38.0') >= 0, `CURRENT_VERSION 应 >= 2.38.0，当前 ${CURRENT_VERSION}`);
assert.ok(compareSemver(RELEASE_VERSION, '2.38.0') >= 0, `RELEASE_VERSION 应 >= 2.38.0，当前 ${RELEASE_VERSION}`);

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extractedPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extracted', 'package.json'), 'utf8'));
assert.ok(compareSemver(rootPkg.version, '2.38.0') >= 0, `package.json version 应 >= 2.38.0，当前 ${rootPkg.version}`);
assert.ok(compareSemver(extractedPkg.version, '2.38.0') >= 0, `extracted/package.json version 应 >= 2.38.0，当前 ${extractedPkg.version}`);

const installMac = fs.readFileSync(path.join(ROOT, 'install_mac.sh'), 'utf8');
const expectedVerMatch = installMac.match(/EXPECTED_VERSION="([^"]+)"/);
assert.ok(expectedVerMatch && compareSemver(expectedVerMatch[1], '2.38.0') >= 0, 'install_mac.sh 预期版本应 >= 2.38.0');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlVerMatch = indexHtml.match(/控制中心\s*v([0-9.]+)/);
assert.ok(htmlVerMatch && compareSemver(htmlVerMatch[1], '2.38.0') >= 0, 'index.html 顶部版本号应 >= 2.38.0');

const changelogZh = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
const changelogEn = fs.readFileSync(path.join(ROOT, 'CHANGELOG.en.md'), 'utf8');
assert.equal(extractChangelogSection(changelogZh, '2.38.0').matchedExact, true, 'CHANGELOG.md 必须精确包含 v2.38.0 章节');
assert.equal(extractChangelogSection(changelogEn, '2.38.0').matchedExact, true, 'CHANGELOG.en.md 必须精确包含 v2.38.0 章节');

const archZh = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.md'), 'utf8');
const archEn = fs.readFileSync(path.join(ROOT, 'docs', 'architecture.en.md'), 'utf8');
assert.ok(archZh.includes('v2.38.0'), 'docs/architecture.md 应包含 v2.38.0 打包说明');
assert.ok(archEn.includes('v2.38.0'), 'docs/architecture.en.md 应包含 v2.38.0 打包说明');
console.log('[通过] 1. 全项目版本元数据、架构文档与 CHANGELOG 均 >= v2.38.0');

// 2. app.asar.ready 轻量解包头、v2.38.0 新增模块与主进程汉化验证
const readyPath = path.join(ROOT, 'app.asar.ready');
const readyStat = fs.statSync(readyPath);
assert.ok(compareSemver(readAsarPackageVersion(readyPath), '2.38.0') >= 0, 'app.asar.ready 内 package.json 必须 >= 2.38.0');
assert.ok(readyStat.size < 10.5 * 1024 * 1024, `app.asar.ready 必须保持官方轻量规格 (<10.5 MiB)，实测 ${readyStat.size}`);
const readyHeader = readAsarHeader(readyPath);
assert.equal(
  Boolean(readyHeader.files?.node_modules?.files?.['chrome-devtools-mcp']?.files?.['package.json']?.unpacked),
  true,
  'app.asar.ready 必须携带 --unpack-dir "**/chrome-devtools-mcp" 解包标记'
);
assert.ok(readyHeader.files?.dist?.files?.['chromeCookieImporter.js'], 'app.asar.ready 应包含 v2.38.0 新增的 dist/chromeCookieImporter.js');
assert.ok(readyHeader.files?.dist?.files?.computer?.files?.['desktopTrayController.js'], 'app.asar.ready 应包含 v2.38.0 新增的 dist/computer/desktopTrayController.js');

const desktopTrayJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'computer', 'desktopTrayController.js'), 'utf8');
assert.ok(desktopTrayJs.includes("'需要确认'") && desktopTrayJs.includes("'在主界面查看'") && (desktopTrayJs.includes("'停止全部桌面智能体'") || desktopTrayJs.includes("'停止全部智能体'")), 'desktopTrayController.js 必须已完成中文菜单项汉化');
const computerTrayJs = fs.readFileSync(path.join(ROOT, 'extracted', 'dist', 'computer', 'computerTray.js'), 'utf8');
assert.ok(computerTrayJs.includes("'有智能体需要您的确认'") && computerTrayJs.includes("'有智能体需要您的权限'"), 'computerTray.js 必须已完成原生通知标题汉化');
console.log(`[通过] 2. app.asar.ready (${readyStat.size} bytes) 版本 2.38.0、新增模块、桌面控制托盘汉化与官方解包头全部一致`);

// 3. 词典零重复与 v2.38.0 静态词条验证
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
assert.ok(Object.keys(dictionary).length >= 5465, `词典总量应 >= 5465，当前 ${Object.keys(dictionary).length}`);
assert.ok(Object.keys(coreWords).length >= 122, 'coreWords 不应缩水');

const { translateString } = loadTranslatorSandbox();

const staticCases = [
  ['Import from Chrome', '从 Chrome 导入'],
  ['Select Chrome profile', '选择 Chrome 配置文件'],
  ['Import selected', '导入所选'],
  ['Copy Chrome remote debugging link', '复制 Chrome 远程调试链接'],
  ['Computer app access', '电脑应用访问权限'],
  ['Computer use: app permissions', '桌面控制：应用权限'],
  ['Sensitive action confirmation', '敏感操作确认'],
  ['Open to review and confirm', '打开以审核并确认'],
  ['Revoke all Always', '撤销全部“始终允许”'],
  ['Browser File Downloads', '浏览器文件下载'],
  ['Approved Sites', '已批准的网站'],
  ['Enable browser agent', '启用浏览器智能体'],
  ['Banked Resets', '备用配额重置'],
  ['Use reset', '使用重置'],
  ['Gemini quota restored to 100%!', 'Gemini 配额已恢复至 100%！'],
  ['API Keys', 'API 密钥'],
  ['Gemini API Key', 'Gemini API 密钥'],
  ['Hide name and email', '隐藏姓名和邮箱'],
  ['Hide Seasonal Touches', '隐藏节日装饰效果'],
  ['Personal Agents', '个人智能体'],
  ['Team Agents', '团队智能体'],
  ['Replace Skill', '替换技能'],
  ['Add Skill', '添加技能'],
  ['PDF attachment', 'PDF 附件'],
];

for (const [en, expectedZh] of staticCases) {
  assert.equal(translateString(en), expectedZh, `静态词条翻译异常: ${en}`);
  assert.equal(translateString(expectedZh), expectedZh, `静态词条二次翻译应保持幂等: ${expectedZh}`);
}
console.log(`[通过] 3. 词典零重复 (${Object.keys(dictionary).length} 键) 且全部 v2.38.0 新增静态词条命中并保持幂等`);

// 4. v2.38.0 动态规则与 $-安全验证
const dynamicCases = [
  ['Always allow Notes $1 (still asks before deleting or sending)', '始终允许 Notes $1（删除或发送前仍会询问）'],
  ['Never allow Mail $&', '永不允许 Mail $&'],
  ["Always isn't offered for Terminal $1: it can reach your messages, files or the web.", '不支持为 Terminal $1 设置“始终允许”：该应用可访问您的消息、文件或网络。'],
  ['Import cookies from Chrome (3)', '从 Chrome 导入 Cookie (3)'],
  ['Permission: download_url', '权限：download_url'],
  ['Select Sidebar Item 4', '选择侧边栏第 4 项'],
  ['2 available', '2 次可用'],
];

for (const [en, expectedZh] of dynamicCases) {
  assert.equal(translateString(en), expectedZh, `动态规则翻译异常: ${en}`);
  assert.equal(translateString(expectedZh), expectedZh, `动态规则二次翻译应保持幂等: ${expectedZh}`);
}
console.log('[通过] 4. v2.38.0 新增 7 组动态规则 100% $-安全且幂等');
console.log('\n🎉 Ticket-63 Antigravity v2.38.0 全量适配测试全部通过！');
