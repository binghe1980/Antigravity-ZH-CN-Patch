'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { EventEmitter } = require('events');
const { Readable } = require('stream');
const {
  inspectClientAndCloud,
  downloadAndVerifyReleasePatch,
  installVerifiedPatch,
  rollbackToOfficialBackup,
  validateGitHubUrl,
  parseSha256Sums,
  resolveDefaultAppDir,
} = require('../src/cloud-updater');
const { createDesktopShortcut, tryEnsureDesktopShortcut } = require('../src/create-shortcut');

console.log('=== 开始云端精准一键更新器与桌面快捷方式专项测试 ===\n');

let passed = 0;
let total = 0;

function check(desc, actual, expected) {
  total++;
  try {
    assert.deepStrictEqual(actual, expected);
    console.log(`PASS [${total}]: ${desc}`);
    passed++;
  } catch (err) {
    console.error(`FAIL [${total}]: ${desc}`);
    console.error('  期望:', expected);
    console.error('  实际:', actual);
  }
}

function makeAsar(tree, data = Buffer.alloc(0)) {
  const json = Buffer.from(JSON.stringify(tree), 'utf8');
  const headerSize = 8 + Math.ceil(json.length / 4) * 4;
  const header = Buffer.alloc(headerSize);
  header.writeUInt32LE(headerSize - 4, 0);
  header.writeInt32LE(json.length, 4);
  json.copy(header, 8);
  const prefix = Buffer.alloc(8);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(headerSize, 4);
  return Buffer.concat([prefix, header, data]);
}

function makeOfficialAsar(version) {
  const pkg = Buffer.from(JSON.stringify({ name: 'antigravity', version }));
  const body = Buffer.from(`official-body-${version}`);
  return makeAsar(
    { files: { 'body.bin': { offset: '0', size: body.length }, 'package.json': { offset: String(body.length), size: pkg.length } } },
    Buffer.concat([body, pkg])
  );
}

function makeLocalizedAsar(version, revision = 'r1') {
  const pkg = Buffer.from(JSON.stringify({
    name: 'antigravity',
    version,
    description: `// Antigravity 2.0 Chinese Localization Engine (${revision})`,
  }));
  const body = Buffer.from(`localized-body-${version}-${revision}`);
  return makeAsar(
    { files: { 'body.bin': { offset: '0', size: body.length }, 'package.json': { offset: String(body.length), size: pkg.length } } },
    Buffer.concat([body, pkg])
  );
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function createMockHttpsRequest(routes) {
  return function mockRequest(urlObj, options, cb) {
    const urlStr = urlObj.toString();
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.destroy = (err) => { if (err) req.emit('error', err); };
    req.end = () => {
      const route = routes[urlStr];
      if (!route) {
        const res = Readable.from([Buffer.from('{"message":"Not Found"}')]);
        res.statusCode = 404;
        res.headers = {};
        process.nextTick(() => cb(res));
        return;
      }
      if (route.error) {
        process.nextTick(() => req.emit('error', new Error(route.error)));
        return;
      }
      if (route.redirect) {
        const res = Readable.from([]);
        res.statusCode = 302;
        res.headers = { location: route.redirect };
        process.nextTick(() => cb(res));
        return;
      }
      const payload = Buffer.isBuffer(route.body) ? route.body : Buffer.from(String(route.body || ''), 'utf-8');
      const res = Readable.from([payload]);
      res.statusCode = route.status || 200;
      res.headers = { 'content-length': String(payload.length), ...(route.headers || {}) };
      process.nextTick(() => cb(res));
    };
    return req;
  };
}

function makeReleaseJson(version, patchBuf) {
  const digest = sha256(patchBuf);
  return {
    tag_name: `v${version}`,
    assets: [
      {
        name: 'app.asar.ready',
        size: patchBuf.length,
        digest: `sha256:${digest}`,
        browser_download_url: `https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/download/v${version}/app.asar.ready`,
      },
      {
        name: 'SHA256SUMS.txt',
        size: 90,
        browser_download_url: `https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/download/v${version}/SHA256SUMS.txt`,
      },
    ],
  };
}

(async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cloud-updater-'));
  try {
    // 1. URL whitelist, SHA256SUMS parser & cross-platform default app path alignment
    check('白名单允许 GitHub 官方下载跳转域名', validateGitHubUrl('https://objects.githubusercontent.com/abc').hostname, 'objects.githubusercontent.com');
    let evilBlocked = false;
    try {
      validateGitHubUrl('https://evil.example.com/app.asar.ready');
    } catch (_) {
      evilBlocked = true;
    }
    check('白名单拦截非 GitHub 域名防止劫持', evilBlocked, true);
    const parsedSums = parseSha256Sums(`${'a'.repeat(64)}  app.asar.ready\n${'b'.repeat(64)} *app.asar\n`);
    check('SHA256SUMS.txt 解析准确提取文件名与哈希', parsedSums.get('app.asar.ready'), 'a'.repeat(64));

    const winDir = resolveDefaultAppDir({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local' }, homeDir: 'C:\\Users\\demo' });
    check('Windows 默认安装路径与 localize.js 对齐 (Programs/antigravity)', winDir.endsWith(path.join('Programs', 'antigravity')), true);
    const linuxDir = resolveDefaultAppDir({ platform: 'linux', env: {}, homeDir: '/home/demo' });
    check('Linux 默认安装路径与 localize.js 对齐 (Antigravity/Antigravity-x64)', linuxDir, path.join('/home/demo', 'Antigravity', 'Antigravity-x64'));

    const v2370Patch = makeLocalizedAsar('2.37.0', 'r1');
    const v2370Sha = sha256(v2370Patch);
    const v2352Patch = makeLocalizedAsar('2.35.2', 'r1');
    const v2352Sha = sha256(v2352Patch);

    const routes = {
      'https://api.github.com/repos/binghe1980/Antigravity-ZH-CN-Patch/releases/latest': {
        body: JSON.stringify(makeReleaseJson('2.37.0', v2370Patch)),
      },
      'https://api.github.com/repos/binghe1980/Antigravity-ZH-CN-Patch/releases/tags/v2.37.0': {
        body: JSON.stringify(makeReleaseJson('2.37.0', v2370Patch)),
      },
      'https://api.github.com/repos/binghe1980/Antigravity-ZH-CN-Patch/releases/tags/v2.35.2': {
        body: JSON.stringify(makeReleaseJson('2.35.2', v2352Patch)),
      },
      'https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/download/v2.37.0/SHA256SUMS.txt': {
        body: `${v2370Sha}  app.asar.ready\n`,
      },
      'https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/download/v2.37.0/app.asar.ready': {
        redirect: 'https://objects.githubusercontent.com/cdn/v2.37.0/app.asar.ready',
      },
      'https://objects.githubusercontent.com/cdn/v2.37.0/app.asar.ready': {
        body: v2370Patch,
      },
      'https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/download/v2.35.2/SHA256SUMS.txt': {
        body: `${v2352Sha}  app.asar.ready\n`,
      },
    };
    const mockReq = createMockHttpsRequest(routes);

    // 2. Scenario A: Unlocalized v2.37.0 -> READY_TO_UPDATE -> download (302) -> cache hit -> install with stale .bak archiving -> UP_TO_DATE -> rollback
    const app1 = path.join(tmpRoot, 'app-v2370');
    const res1 = path.join(app1, 'resources');
    const cacheDir = path.join(tmpRoot, 'cache');
    fs.mkdirSync(res1, { recursive: true });
    const official2370 = makeOfficialAsar('2.37.0');
    const stale2280Bak = makeOfficialAsar('2.28.0');
    fs.writeFileSync(path.join(res1, 'app.asar'), official2370);
    fs.writeFileSync(path.join(res1, 'app.asar.bak'), stale2280Bak);

    const ins1 = await inspectClientAndCloud({ appDir: app1, request: mockReq });
    check('官方原版 v2.37.0 精确匹配 GitHub Release 返回 READY_TO_UPDATE', ins1.state, 'READY_TO_UPDATE');
    check('精准匹配到 v2.37.0 预期 SHA-256', ins1.expectedSha256, v2370Sha);

    const dl1 = await downloadAndVerifyReleasePatch({
      patchAsset: ins1.patchAsset,
      expectedSha256: ins1.expectedSha256,
      expectedVersion: '2.37.0',
      cacheDir,
      request: mockReq,
    });
    check('首次经 302 重定向下载并通过四重门禁校验 (fromCache=false)', dl1.fromCache === false && dl1.sha256 === v2370Sha, true);

    const dl1Cached = await downloadAndVerifyReleasePatch({
      patchAsset: ins1.patchAsset,
      expectedSha256: ins1.expectedSha256,
      expectedVersion: '2.37.0',
      cacheDir,
      request: mockReq,
    });
    check('第二次同版本同哈希命中本地缓存免重复下载 (fromCache=true)', dl1Cached.fromCache, true);

    const deployed = await installVerifiedPatch({
      appDir: app1,
      patchPath: dl1.path,
      expectedVersion: '2.37.0',
      expectedSha256: ins1.expectedSha256,
      isAppRunning: async () => false,
    });
    check('跨大版本跳跃时自动归档旧 v2.28.0 备份并用新 v2.37.0 原版重建 app.asar.bak', Boolean(deployed.archivedOldBackup) && fs.readFileSync(path.join(res1, 'app.asar.bak')).equals(official2370), true);
    check('目标 app.asar 已原子更新为校验通过的 v2.37.0 汉化包', fs.readFileSync(path.join(res1, 'app.asar')).equals(v2370Patch), true);

    const ins1After = await inspectClientAndCloud({ appDir: app1, request: mockReq });
    check('安装完成后再次检查返回 UP_TO_DATE', ins1After.state, 'UP_TO_DATE');

    const rb = await rollbackToOfficialBackup({ appDir: app1, isAppRunning: async () => false });
    check('一键回滚精准还原为纯净 v2.37.0 官方原版', rb.success && fs.readFileSync(path.join(res1, 'app.asar')).equals(official2370), true);

    // 3. Scenario B: Client jumped ahead to v2.38.0 -> AWAITING_ADAPTATION
    const app2 = path.join(tmpRoot, 'app-v2380');
    fs.mkdirSync(path.join(app2, 'resources'), { recursive: true });
    fs.writeFileSync(path.join(app2, 'resources', 'app.asar'), makeOfficialAsar('2.38.0'));
    const ins2 = await inspectClientAndCloud({ appDir: app2, request: mockReq });
    check('客户端抢先升到 v2.38.0 时返回 AWAITING_ADAPTATION 且不覆盖', ins2.state === 'AWAITING_ADAPTATION' && ins2.latestReleaseVersion === '2.37.0', true);

    // 4. Scenario C: Older client v2.35.2 -> precisely matches historical tag v2.35.2
    const app3 = path.join(tmpRoot, 'app-v2352');
    fs.mkdirSync(path.join(app3, 'resources'), { recursive: true });
    fs.writeFileSync(path.join(app3, 'resources', 'app.asar'), makeOfficialAsar('2.35.2'));
    const ins3 = await inspectClientAndCloud({ appDir: app3, request: mockReq });
    check('旧客户端 v2.35.2 精准匹配历史 v2.35.2 Release 并标记可升级提醒', ins3.state === 'READY_TO_UPDATE' && ins3.expectedSha256 === v2352Sha && ins3.isClientOlderThanLatest === true, true);

    // 5. Scenario D: Very old client v2.10.0 -> CLIENT_TOO_OLD
    const app4 = path.join(tmpRoot, 'app-v2100');
    fs.mkdirSync(path.join(app4, 'resources'), { recursive: true });
    fs.writeFileSync(path.join(app4, 'resources', 'app.asar'), makeOfficialAsar('2.10.0'));
    const ins4 = await inspectClientAndCloud({ appDir: app4, request: mockReq });
    check('远古版本 v2.10.0 返回 CLIENT_TOO_OLD 引导先升级客户端', ins4.state === 'CLIENT_TOO_OLD' && ins4.latestReleaseVersion === '2.37.0', true);

    // 5b. Scenario E: GitHub API returns HTTP 403 (shared proxy/NAT IP rate limit) -> seamless zero-rate-limit Web fallback
    const rateLimitedRoutes = {
      'https://api.github.com/repos/binghe1980/Antigravity-ZH-CN-Patch/releases/tags/v2.37.0': {
        status: 403,
        body: '{"message":"API rate limit exceeded"}',
      },
      'https://api.github.com/repos/binghe1980/Antigravity-ZH-CN-Patch/releases/tags/v2.38.0': {
        status: 403,
        body: '{"message":"API rate limit exceeded"}',
      },
      'https://api.github.com/repos/binghe1980/Antigravity-ZH-CN-Patch/releases/latest': {
        status: 403,
        body: '{"message":"API rate limit exceeded"}',
      },
      'https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/latest': {
        redirect: 'https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/tag/v2.37.0',
      },
      'https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/download/v2.37.0/SHA256SUMS.txt': {
        body: `${v2370Sha}  app.asar.ready\n`,
      },
    };
    const rateLimitedReq = createMockHttpsRequest(rateLimitedRoutes);
    const ins403Match = await inspectClientAndCloud({ appDir: app1, request: rateLimitedReq });
    check(
      'GitHub API 遇 403 限流时自动切换免限流网页直连并精准命中 v2.37.0 汉化包',
      ins403Match.state === 'READY_TO_UPDATE' &&
        ins403Match.latestReleaseVersion === '2.37.0' &&
        ins403Match.expectedSha256 === v2370Sha &&
        Boolean(ins403Match.matchedRelease && ins403Match.matchedRelease._viaWebFallback),
      true
    );
    const ins403Ahead = await inspectClientAndCloud({ appDir: app2, request: rateLimitedReq });
    check(
      'GitHub API 遇 403 限流且客户端抢先升级时，免限流回退仍准确返回 AWAITING_ADAPTATION',
      ins403Ahead.state === 'AWAITING_ADAPTATION' && ins403Ahead.latestReleaseVersion === '2.37.0',
      true
    );

    // 6. Security gate: tampered download rejected
    const badRoutes = {
      'https://github.com/binghe1980/Antigravity-ZH-CN-Patch/releases/download/v2.37.0/app.asar.ready': {
        body: Buffer.from('corrupted-or-tampered-bytes'),
      },
    };
    let tamperRejected = false;
    try {
      await downloadAndVerifyReleasePatch({
        patchAsset: ins1.patchAsset,
        expectedSha256: v2370Sha,
        expectedVersion: '2.37.0',
        cacheDir: path.join(tmpRoot, 'cache-bad'),
        request: createMockHttpsRequest(badRoutes),
        retries: 1,
      });
    } catch (err) {
      tamperRejected = /SHA-256/.test(err.message);
    }
    check('下载内容被篡改或残缺时 SHA-256 门禁严格拦截', tamperRejected, true);

    // 7. Security gate: stale-only backup rollback blocked
    const appStale = path.join(tmpRoot, 'app-stale-rb');
    fs.mkdirSync(path.join(appStale, 'resources'), { recursive: true });
    fs.writeFileSync(path.join(appStale, 'resources', 'app.asar'), makeLocalizedAsar('2.37.0'));
    fs.writeFileSync(path.join(appStale, 'resources', 'app.asar.bak'), makeOfficialAsar('2.28.0'));
    let staleRbBlocked = false;
    try {
      await rollbackToOfficialBackup({ appDir: appStale, isAppRunning: async () => false });
    } catch (err) {
      staleRbBlocked = /旧版本/.test(err.message);
    }
    check('仅有旧版本 app.asar.bak 时回滚被安全拦截防止白屏', staleRbBlocked, true);

    // 8. Cross-platform Desktop shortcut generator & ANTIGRAVITY_NO_SHORTCUT guard
    const deskMac = path.join(tmpRoot, 'desk-mac');
    const deskWin = path.join(tmpRoot, 'desk-win');
    const deskLin = path.join(tmpRoot, 'desk-lin');
    const fakeRepo = path.join(tmpRoot, 'fake-repo');
    fs.mkdirSync(fakeRepo, { recursive: true });

    const macRes = createDesktopShortcut({ repoDir: fakeRepo, platform: 'darwin', desktopDir: deskMac });
    check('macOS 桌面快捷方式生成可执行 .command 脚本', fs.existsSync(macRes.shortcutPath) && fs.readFileSync(macRes.shortcutPath, 'utf-8').includes('one-click-cli.js'), true);

    let winPsCalled = false;
    const winRes = createDesktopShortcut({
      repoDir: fakeRepo,
      platform: 'win32',
      desktopDir: deskWin,
      runPowerShell: (exe, args) => {
        winPsCalled = exe === 'powershell.exe' && args.join(' ').includes('CreateShortcut');
      },
    });
    check('Windows 桌面快捷方式生成 .bat 与 PowerShell .lnk 调用', winPsCalled && fs.existsSync(winRes.launcherBatPath), true);

    const linRes = createDesktopShortcut({ repoDir: fakeRepo, platform: 'linux', desktopDir: deskLin });
    check('Linux 桌面快捷方式生成标准 .desktop 启动器', fs.existsSync(linRes.shortcutPath) && fs.readFileSync(linRes.shortcutPath, 'utf-8').includes('[Desktop Entry]'), true);

    const prevNoSc = process.env.ANTIGRAVITY_NO_SHORTCUT;
    process.env.ANTIGRAVITY_NO_SHORTCUT = '1';
    const skippedRes = tryEnsureDesktopShortcut({ repoDir: fakeRepo, desktopDir: path.join(tmpRoot, 'should-not-create') });
    if (prevNoSc === undefined) delete process.env.ANTIGRAVITY_NO_SHORTCUT;
    else process.env.ANTIGRAVITY_NO_SHORTCUT = prevNoSc;
    check('ANTIGRAVITY_NO_SHORTCUT=1 时自动跳过桌面写入保护测试环境', skippedRes.skipped, true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  console.log('\n======================================================');
  console.log(`cloud-updater 测试结果: ${passed}/${total} 断言全部通过！`);
  console.log('======================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
})();
