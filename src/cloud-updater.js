'use strict';

const https = require('https');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { readAsarPackageVersion } = require('../asar-version');
const { isLocalizedAsar, hashFile, checkClientStatus, normalizeVersion } = require('../auto-restore');
const { findValidOfficialBackup } = require('./backup-utils');

const DEFAULT_REPO = 'binghe1980/Antigravity-ZH-CN-Patch';
const USER_AGENT = 'Antigravity-ZH-OneClick-Updater';
const MAX_API_BYTES = 2 * 1024 * 1024;
const MAX_SUMS_BYTES = 256 * 1024;
const MAX_ASSET_BYTES = 128 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const MAX_CACHED_VERSIONS = 2;

const ALLOWED_ASSET_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

function compareVersions(v1, v2) {
  const parse = (v) => {
    const clean = String(v || '').trim().replace(/^[vV]/, '');
    const [core, prerelease = ''] = clean.split('-', 2);
    const nums = core.split('.').map((n) => parseInt(n, 10) || 0);
    return { nums, prerelease };
  };
  const p1 = parse(v1);
  const p2 = parse(v2);
  const maxLen = Math.max(p1.nums.length, p2.nums.length);
  for (let i = 0; i < maxLen; i++) {
    const a = p1.nums[i] || 0;
    const b = p2.nums[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  if (!p1.prerelease && p2.prerelease) return 1;
  if (p1.prerelease && !p2.prerelease) return -1;
  if (p1.prerelease && p2.prerelease && p1.prerelease !== p2.prerelease) {
    return p1.prerelease > p2.prerelease ? 1 : -1;
  }
  return 0;
}

function defaultCacheDir() {
  if (process.env.ANTIGRAVITY_ZH_CACHE_DIR && process.env.ANTIGRAVITY_ZH_CACHE_DIR.trim()) {
    return path.resolve(process.env.ANTIGRAVITY_ZH_CACHE_DIR.trim());
  }
  return path.join(os.homedir(), '.antigravity-zh-cache');
}

function validateGitHubUrl(input, { isApi = false, repo = DEFAULT_REPO } = {}) {
  let url;
  try {
    url = new URL(input);
  } catch (_) {
    throw new Error('下载地址格式无效');
  }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('仅允许使用安全的 HTTPS 地址');
  }
  if (isApi) {
    if (url.hostname !== 'api.github.com' || !url.pathname.startsWith(`/repos/${repo}/`)) {
      throw new Error('GitHub API 地址不属于官方指定汉化仓库');
    }
  } else if (!ALLOWED_ASSET_HOSTS.has(url.hostname)) {
    throw new Error(`拦截了不在白名单内的下载域名: ${url.hostname}`);
  }
  return url;
}

function openHttpsStream(inputUrl, { isApi = false, repo = DEFAULT_REPO, request = https.request, timeoutMs = 20000, redirects = 0, followRedirects = true, method = 'GET' } = {}) {
  const url = validateGitHubUrl(inputUrl, { isApi, repo });
  return new Promise((resolve, reject) => {
    let req;
    try {
      const headers = {
        'User-Agent': USER_AGENT,
        Accept: isApi ? 'application/vnd.github+json' : 'application/octet-stream',
      };
      if (isApi && process.env.GITHUB_TOKEN) {
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      }
      req = request(url, { method, headers, rejectUnauthorized: true }, (res) => {
        const code = res.statusCode || 0;
        if (followRedirects && [301, 302, 303, 307, 308].includes(code)) {
          res.on('error', () => {});
          res.resume();
          if (redirects >= MAX_REDIRECTS || !res.headers.location) {
            reject(new Error('GitHub 下载跳转次数过多'));
            return;
          }
          try {
            const nextUrl = new URL(res.headers.location, url).toString();
            resolve(openHttpsStream(nextUrl, { isApi, repo, request, timeoutMs, redirects: redirects + 1, followRedirects, method }));
          } catch (e) {
            reject(e);
          }
          return;
        }
        resolve(res);
      });
      req.once('error', (err) => reject(err));
      req.setTimeout(timeoutMs, () => req.destroy(new Error('连接 GitHub 超时')));
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function fetchJson(url, opts = {}) {
  const res = await openHttpsStream(url, { ...opts, isApi: true });
  const code = res.statusCode || 0;
  const chunks = [];
  let total = 0;
  for await (const chunk of res) {
    total += chunk.length;
    if (total > MAX_API_BYTES) {
      res.destroy();
      throw new Error('GitHub API 响应超出大小限制');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf-8');
  if (code === 404) {
    return { statusCode: 404, data: null };
  }
  if (code < 200 || code >= 300) {
    const err = new Error(`GitHub API 返回 HTTP ${code}`);
    err.statusCode = code;
    throw err;
  }
  return { statusCode: code, data: JSON.parse(text) };
}

async function fetchText(url, opts = {}) {
  const res = await openHttpsStream(url, { ...opts, isApi: false });
  const code = res.statusCode || 0;
  if (code < 200 || code >= 300) {
    res.resume();
    throw new Error(`下载校验文件失败 (HTTP ${code})`);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of res) {
    total += chunk.length;
    if (total > MAX_SUMS_BYTES) {
      res.destroy();
      throw new Error('校验文件体积异常');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf-8');
}

function parseSha256Sums(content) {
  const map = new Map();
  const lines = String(content || '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([a-f0-9]{64})\s+\*?(.+)$/i.exec(line);
    if (m) {
      const hash = m[1].toLowerCase();
      const name = path.basename(m[2].trim());
      map.set(name, hash);
    }
  }
  return map;
}

function normalizeAssetDigest(value) {
  const m = typeof value === 'string' && /^sha256:([a-f0-9]{64})$/i.exec(value.trim());
  return m ? m[1].toLowerCase() : null;
}

function selectReleaseAssets(release) {
  const assets = Array.isArray(release && release.assets) ? release.assets : [];
  const patchAsset =
    assets.find((a) => a && a.name === 'app.asar.ready') ||
    assets.find((a) => a && a.name === 'app.asar') ||
    null;
  const sumsAsset = assets.find((a) => a && a.name === 'SHA256SUMS.txt') || null;
  return { patchAsset, sumsAsset };
}

async function resolveExpectedSha256(release, patchAsset, sumsAsset, opts = {}) {
  const apiDigest = normalizeAssetDigest(patchAsset && patchAsset.digest);
  let sumsDigest = null;

  if (release && typeof release._prefetchedSumsText === 'string') {
    const parsed = parseSha256Sums(release._prefetchedSumsText);
    sumsDigest = parsed.get(patchAsset.name) || parsed.get('app.asar.ready') || parsed.get('app.asar') || null;
  } else if (sumsAsset && sumsAsset.browser_download_url) {
    const text = await fetchText(sumsAsset.browser_download_url, opts);
    const parsed = parseSha256Sums(text);
    sumsDigest = parsed.get(patchAsset.name) || parsed.get('app.asar.ready') || parsed.get('app.asar') || null;
  }

  if (apiDigest && sumsDigest && apiDigest !== sumsDigest) {
    throw new Error('GitHub 资产摘要与 SHA256SUMS.txt 不一致，已出于安全原因拒绝下载');
  }
  const finalHash = sumsDigest || apiDigest;
  if (!finalHash) {
    throw new Error('该 Release 缺少可信的 SHA-256 校验值，出于安全考虑已拒绝自动安装');
  }
  return finalHash;
}

function isRateLimitError(err) {
  return Boolean(err && (err.statusCode === 403 || err.statusCode === 429));
}

/**
 * Zero-rate-limit fallback via github.com/releases/download/<tag>/SHA256SUMS.txt.
 * Avoids api.github.com's 60 req/hr unauthenticated IP quota (commonly hit on shared proxy/NAT IPs)
 * while still strictly requiring a verified SHA-256 manifest from official github.com HTTPS hosts.
 */
async function fetchReleaseByVersionViaWeb(version, opts = {}) {
  const repo = opts.repo || DEFAULT_REPO;
  const norm = normalizeVersion(version);
  if (!norm) return null;

  for (const tag of [`v${norm}`, norm]) {
    const sumsUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/SHA256SUMS.txt`;
    const res = await openHttpsStream(sumsUrl, { ...opts, isApi: false });
    const code = res.statusCode || 0;
    if (code === 404) {
      res.resume();
      continue;
    }
    if (code < 200 || code >= 300) {
      res.resume();
      const err = new Error(`查询 GitHub 发布页失败 (HTTP ${code})`);
      err.statusCode = code;
      throw err;
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of res) {
      total += chunk.length;
      if (total > MAX_SUMS_BYTES) {
        res.destroy();
        throw new Error('校验文件体积异常');
      }
      chunks.push(chunk);
    }
    const text = Buffer.concat(chunks).toString('utf-8');
    const parsed = parseSha256Sums(text);
    const assetName = parsed.has('app.asar.ready')
      ? 'app.asar.ready'
      : parsed.has('app.asar')
        ? 'app.asar'
        : null;
    if (!assetName) {
      continue;
    }
    const hash = parsed.get(assetName);
    return {
      tag_name: tag,
      html_url: `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`,
      assets: [
        {
          name: assetName,
          browser_download_url: `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${assetName}`,
          digest: `sha256:${hash}`,
        },
        {
          name: 'SHA256SUMS.txt',
          browser_download_url: sumsUrl,
        },
      ],
      _prefetchedSumsText: text,
      _viaWebFallback: true,
    };
  }
  return null;
}

/**
 * Zero-rate-limit fallback via github.com/<repo>/releases/latest HTTP 302 Location header.
 */
async function fetchLatestReleaseViaWeb(opts = {}) {
  const repo = opts.repo || DEFAULT_REPO;
  const latestUrl = `https://github.com/${repo}/releases/latest`;
  const res = await openHttpsStream(latestUrl, { ...opts, isApi: false, followRedirects: false });
  const code = res.statusCode || 0;
  res.resume();
  if ([301, 302, 303, 307, 308].includes(code) && res.headers && res.headers.location) {
    const loc = new URL(res.headers.location, latestUrl);
    if (loc.hostname !== 'github.com') return null;
    const prefix = `/${repo}/releases/tag/`;
    if (!loc.pathname.startsWith(prefix)) return null;
    const tag = decodeURIComponent(loc.pathname.slice(prefix.length).replace(/\/+$/, ''));
    if (!tag) return null;
    return {
      tag_name: tag,
      html_url: loc.toString(),
      assets: [],
      _viaWebFallback: true,
    };
  }
  return null;
}

async function fetchReleaseByVersion(version, opts = {}) {
  const repo = opts.repo || DEFAULT_REPO;
  const norm = normalizeVersion(version);
  if (!norm) return null;

  try {
    for (const tag of [`v${norm}`, norm]) {
      const url = `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`;
      const res = await fetchJson(url, opts);
      if (res.statusCode === 200 && res.data) {
        return res.data;
      }
    }
    return null;
  } catch (err) {
    if (isRateLimitError(err)) {
      return fetchReleaseByVersionViaWeb(version, opts);
    }
    throw err;
  }
}

async function fetchLatestRelease(opts = {}) {
  const repo = opts.repo || DEFAULT_REPO;
  const url = `https://api.github.com/repos/${repo}/releases/latest`;
  try {
    const res = await fetchJson(url, opts);
    return res.statusCode === 200 ? res.data : null;
  } catch (err) {
    if (isRateLimitError(err)) {
      return fetchLatestReleaseViaWeb(opts);
    }
    throw err;
  }
}

/**
 * Inspect local Antigravity installation and match it precisely against GitHub Releases.
 * Pure read-only check — never modifies any installed file or kills any process.
 */
async function inspectClientAndCloud({
  appDir,
  getResourcesDir,
  repo = DEFAULT_REPO,
  request = https.request,
  timeoutMs = 20000,
} = {}) {
  const status = await checkClientStatus({ appDir, getResourcesDir });
  if (!status.isInstalled) {
    return {
      state: 'NOT_INSTALLED',
      status,
      clientVersion: null,
      latestReleaseVersion: null,
      matchedRelease: null,
    };
  }

  const clientVersion = normalizeVersion(status.appVersion);
  if (!clientVersion) {
    return {
      state: 'VERSION_UNKNOWN',
      status,
      clientVersion: null,
      latestReleaseVersion: null,
      matchedRelease: null,
    };
  }

  const netOpts = { repo, request, timeoutMs };
  let matchedRelease = null;
  let latestRelease = null;
  try {
    [matchedRelease, latestRelease] = await Promise.all([
      fetchReleaseByVersion(clientVersion, netOpts),
      fetchLatestRelease(netOpts).catch(() => null),
    ]);
  } catch (err) {
    return {
      state: 'NETWORK_ERROR',
      status,
      clientVersion,
      latestReleaseVersion: null,
      matchedRelease: null,
      error: err && err.message ? err.message : String(err),
    };
  }

  const latestReleaseVersion = latestRelease ? normalizeVersion(latestRelease.tag_name) : null;

  if (!matchedRelease) {
    if (latestReleaseVersion && compareVersions(clientVersion, latestReleaseVersion) > 0) {
      return {
        state: 'AWAITING_ADAPTATION',
        status,
        clientVersion,
        latestReleaseVersion,
        matchedRelease: null,
      };
    }
    if (latestReleaseVersion && compareVersions(clientVersion, latestReleaseVersion) < 0) {
      return {
        state: 'CLIENT_TOO_OLD',
        status,
        clientVersion,
        latestReleaseVersion,
        matchedRelease: null,
      };
    }
    return {
      state: 'AWAITING_ADAPTATION',
      status,
      clientVersion,
      latestReleaseVersion,
      matchedRelease: null,
    };
  }

  const { patchAsset, sumsAsset } = selectReleaseAssets(matchedRelease);
  if (!patchAsset || !patchAsset.browser_download_url) {
    return {
      state: 'AWAITING_ADAPTATION',
      status,
      clientVersion,
      latestReleaseVersion,
      matchedRelease,
    };
  }

  let expectedSha256 = null;
  try {
    expectedSha256 = await resolveExpectedSha256(matchedRelease, patchAsset, sumsAsset, netOpts);
  } catch (err) {
    return {
      state: 'NETWORK_ERROR',
      status,
      clientVersion,
      latestReleaseVersion,
      matchedRelease,
      error: err && err.message ? err.message : String(err),
    };
  }

  const localSha256 = await hashFile(status.asarPath);
  const isClientOlderThanLatest = Boolean(
    latestReleaseVersion && compareVersions(clientVersion, latestReleaseVersion) < 0
  );

  if (status.isLocalized && localSha256 === expectedSha256) {
    return {
      state: 'UP_TO_DATE',
      status,
      clientVersion,
      latestReleaseVersion,
      isClientOlderThanLatest,
      matchedRelease,
      patchAsset,
      expectedSha256,
      localSha256,
    };
  }

  return {
    state: 'READY_TO_UPDATE',
    reason: status.isLocalized ? 'newer_release_for_same_version' : 'official_unlocalized',
    status,
    clientVersion,
    latestReleaseVersion,
    isClientOlderThanLatest,
    matchedRelease,
    patchAsset,
    expectedSha256,
    localSha256,
  };
}

async function pruneOldCacheVersions(cacheRoot, keepVersion) {
  try {
    if (!fs.existsSync(cacheRoot)) return;
    const entries = await fsp.readdir(cacheRoot, { withFileTypes: true });
    const versionDirs = [];
    for (const ent of entries) {
      if (!ent.isDirectory() || !ent.name.startsWith('v')) continue;
      const fullPath = path.join(cacheRoot, ent.name);
      const stat = await fsp.stat(fullPath);
      versionDirs.push({ name: ent.name, fullPath, mtimeMs: stat.mtimeMs });
    }
    versionDirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const kept = new Set();
    if (keepVersion) kept.add(`v${normalizeVersion(keepVersion)}`);
    for (const d of versionDirs) {
      if (kept.size < MAX_CACHED_VERSIONS) {
        kept.add(d.name);
      } else if (!kept.has(d.name)) {
        await fsp.rm(d.fullPath, { recursive: true, force: true });
      }
    }
  } catch (_) {}
}

/**
 * Download (with cache hit + 3x retry + progress) and apply 3-gate verification on the patch archive:
 * 1. SHA-256 matches trusted manifest/digest;
 * 2. Embedded package.json version strictly equals expectedVersion;
 * 3. Archive carries verified localization markers.
 */
async function downloadAndVerifyReleasePatch({
  patchAsset,
  expectedSha256,
  expectedVersion,
  cacheDir = defaultCacheDir(),
  repo = DEFAULT_REPO,
  request = https.request,
  timeoutMs = 25000,
  retries = 3,
  onProgress = () => {},
} = {}) {
  const normVer = normalizeVersion(expectedVersion);
  if (!normVer) throw new Error('缺少有效的目标客户端版本号');
  if (!expectedSha256 || !/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    throw new Error('缺少有效的 SHA-256 校验值');
  }
  const targetSha = expectedSha256.toLowerCase();

  const verDir = path.join(cacheDir, `v${normVer}`);
  await fsp.mkdir(verDir, { recursive: true });
  const finalPath = path.join(verDir, 'app.asar.ready');

  // Cache hit check
  if (fs.existsSync(finalPath)) {
    try {
      const existingSha = await hashFile(finalPath);
      const existingVer = normalizeVersion(readAsarPackageVersion(finalPath));
      if (existingSha === targetSha && existingVer === normVer && isLocalizedAsar(finalPath)) {
        await pruneOldCacheVersions(cacheDir, normVer);
        return { path: finalPath, sha256: existingSha, fromCache: true };
      }
    } catch (_) {}
  }

  let lastError = null;
  for (let attempt = 1; attempt <= Math.max(1, retries); attempt++) {
    const tmpPath = path.join(verDir, `.download-${process.pid}-${Date.now()}-${attempt}.tmp`);
    try {
      const res = await openHttpsStream(patchAsset.browser_download_url, {
        isApi: false,
        repo,
        request,
        timeoutMs,
      });
      const code = res.statusCode || 0;
      if (code < 200 || code >= 300) {
        res.resume();
        throw new Error(`下载汉化包失败 (HTTP ${code})`);
      }

      const totalBytes = Number(res.headers['content-length']) || Number(patchAsset.size) || 0;
      if (totalBytes > MAX_ASSET_BYTES) {
        res.destroy();
        throw new Error('下载文件体积超出安全上限');
      }

      const hasher = crypto.createHash('sha256');
      const out = fs.createWriteStream(tmpPath);
      let receivedBytes = 0;

      await new Promise((resolve, reject) => {
        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_ASSET_BYTES) {
            res.destroy(new Error('下载文件体积超出安全上限'));
            return;
          }
          hasher.update(chunk);
          onProgress({
            receivedBytes,
            totalBytes,
            percent: totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0,
            attempt,
          });
        });
        res.on('error', reject);
        out.on('error', reject);
        out.on('finish', resolve);
        res.pipe(out);
      });

      const actualSha = hasher.digest('hex');
      if (actualSha !== targetSha) {
        throw new Error('文件 SHA-256 校验未通过（下载文件可能不完整）');
      }

      const downloadedVer = normalizeVersion(readAsarPackageVersion(tmpPath));
      if (downloadedVer !== normVer) {
        throw new Error(`下载包内部版本 (v${downloadedVer || '未知'}) 与本机客户端 (v${normVer}) 不一致，已拦截`);
      }

      if (!isLocalizedAsar(tmpPath)) {
        throw new Error('下载包未检测到汉化引擎标记，已拦截');
      }

      await fsp.rename(tmpPath, finalPath);
      await pruneOldCacheVersions(cacheDir, normVer);
      return { path: finalPath, sha256: actualSha, fromCache: false };
    } catch (err) {
      lastError = err;
      try {
        if (fs.existsSync(tmpPath)) await fsp.unlink(tmpPath);
      } catch (_) {}
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }

  throw lastError || new Error('下载汉化包失败');
}

async function waitForAppExit({ isAppRunning, stopProcesses, timeoutMs = 6000 } = {}) {
  if (typeof isAppRunning !== 'function') return;
  let running = Boolean(await isAppRunning());
  if (!running) return;
  if (typeof stopProcesses === 'function') {
    try {
      await stopProcesses();
    } catch (_) {}
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    running = Boolean(await isAppRunning());
    if (!running) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  if (Boolean(await isAppRunning())) {
    throw new Error('Antigravity 还在运行中，文件被占用，请先手动完全退出后再试一次');
  }
}

async function renameSafe(src, dest) {
  const maxAttempts = process.platform === 'win32' ? 6 : 1;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await fsp.rename(src, dest);
      return;
    } catch (err) {
      const retryable = err && ['EPERM', 'EBUSY', 'EACCES'].includes(err.code);
      if (!retryable || i === maxAttempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

/**
 * Safely backup official app.asar (archiving any stale older-version .bak on big version jumps)
 * and atomically deploy the verified patch archive.
 */
async function installVerifiedPatch({
  appDir,
  getResourcesDir,
  patchPath,
  expectedVersion,
  expectedSha256,
  isAppRunning,
  stopProcesses,
} = {}) {
  const normVer = normalizeVersion(expectedVersion);
  const status = await checkClientStatus({ appDir, getResourcesDir });
  if (!status.isInstalled) {
    throw new Error('未在系统中找到 Antigravity 客户端');
  }
  if (normalizeVersion(status.appVersion) !== normVer) {
    throw new Error(`客户端版本已变动 (v${status.appVersion || '未知'})，已安全中止安装`);
  }

  await waitForAppExit({ isAppRunning, stopProcesses });

  const { asarPath, resourcesDir } = status;
  const standardBackup = path.join(resourcesDir, 'app.asar.bak');
  let archivedOldBackup = null;
  let backupCreated = false;

  // Backup management: preserve pure official backup matching current version; archive stale old-version .bak
  const currentIsLocalized = isLocalizedAsar(asarPath);
  if (!currentIsLocalized) {
    const bakExists = fs.existsSync(standardBackup);
    const bakLocalized = bakExists && isLocalizedAsar(standardBackup);
    const bakVer = bakExists ? normalizeVersion(readAsarPackageVersion(standardBackup)) : null;
    const isStaleVersion = bakExists && bakVer && bakVer !== normVer;

    if (!bakExists || bakLocalized || isStaleVersion) {
      if (bakExists && !bakLocalized && isStaleVersion) {
        archivedOldBackup = path.join(resourcesDir, `app.asar.bak.${bakVer}.${Date.now().toString().slice(-6)}`);
        try {
          await fsp.copyFile(standardBackup, archivedOldBackup);
        } catch (_) {
          archivedOldBackup = null;
        }
      }
      await fsp.copyFile(asarPath, standardBackup);
      backupCreated = true;
    }
  }

  // Atomic staged write + double SHA-256 & version gate
  const stagePath = path.join(resourcesDir, `.app.asar.oneclick-${process.pid}-${Date.now()}.stage`);
  try {
    await fsp.copyFile(patchPath, stagePath);
    const stageSha = await hashFile(stagePath);
    if (expectedSha256 && stageSha !== expectedSha256.toLowerCase()) {
      throw new Error('写入前二次 SHA-256 校验不一致，已中止替换');
    }
    const stageVer = normalizeVersion(readAsarPackageVersion(stagePath));
    const targetVerNow = normalizeVersion(readAsarPackageVersion(asarPath));
    if (stageVer !== normVer || targetVerNow !== normVer) {
      throw new Error('写入前二次版本核验不一致，已中止替换');
    }
    await renameSafe(stagePath, asarPath);
    return {
      success: true,
      version: normVer,
      asarPath,
      backupPath: standardBackup,
      backupCreated,
      archivedOldBackup,
      sha256: stageSha,
    };
  } catch (err) {
    try {
      if (fs.existsSync(stagePath)) await fsp.unlink(stagePath);
    } catch (_) {}
    throw err;
  }
}

/**
 * Safe version-guarded rollback to the matching official English app.asar.bak.
 */
async function rollbackToOfficialBackup({
  appDir,
  getResourcesDir,
  isAppRunning,
  stopProcesses,
} = {}) {
  const status = await checkClientStatus({ appDir, getResourcesDir });
  if (!status.isInstalled) {
    throw new Error('未找到 Antigravity 客户端');
  }
  const currentVer = normalizeVersion(status.appVersion);
  const lookup = findValidOfficialBackup({
    resourcesDir: status.resourcesDir,
    targetVersion: currentVer,
    isLocalizedAsar,
  });

  if (!lookup.match) {
    if (lookup.staleBackups && lookup.staleBackups.length > 0) {
      const staleVer = lookup.staleBackups[0].version || '旧版本';
      throw new Error(
        `找到的备份是旧版本 (v${staleVer})，而你现在的客户端已经是 v${currentVer || '未知'}。为了防止还原出白屏，已自动拦截；如需恢复官方原版，直接重跑一次官方安装包即可 100% 复原。`
      );
    }
    throw new Error('没有找到匹配当前版本的官方原版备份 (app.asar.bak)。如需恢复英文原版，直接重新运行一次官方安装包即可。');
  }

  await waitForAppExit({ isAppRunning, stopProcesses });

  const stagePath = path.join(status.resourcesDir, `.app.asar.rollback-${process.pid}-${Date.now()}.stage`);
  try {
    await fsp.copyFile(lookup.match.path, stagePath);
    await renameSafe(stagePath, status.asarPath);
    return {
      success: true,
      version: currentVer,
      restoredFrom: lookup.match.path,
    };
  } catch (err) {
    try {
      if (fs.existsSync(stagePath)) await fsp.unlink(stagePath);
    } catch (_) {}
    throw err;
  }
}

function resolveDefaultAppDir({ platform = process.platform, env = process.env, homeDir = os.homedir() } = {}) {
  if (env.ANTIGRAVITY_APP && String(env.ANTIGRAVITY_APP).trim()) {
    const custom = path.resolve(String(env.ANTIGRAVITY_APP).trim());
    if (platform === 'darwin' && custom.endsWith('.app')) {
      return path.join(custom, 'Contents');
    }
    return custom;
  }
  if (platform === 'darwin') {
    return '/Applications/Antigravity.app/Contents';
  }
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
    const candidates = [
      path.join(localAppData, 'Programs', 'antigravity'),
      path.join(localAppData, 'Programs', 'Antigravity'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return candidates[0];
  }
  const linuxCandidates = [
    path.join(homeDir, 'Antigravity', 'Antigravity-x64'),
    '/opt/Antigravity',
    '/usr/share/antigravity',
  ];
  for (const c of linuxCandidates) {
    if (fs.existsSync(c)) return c;
  }
  return linuxCandidates[0];
}

function resolveResourcesDir(appDir) {
  const upperPath = path.join(appDir, 'Resources');
  const lowerPath = path.join(appDir, 'resources');
  if (fs.existsSync(upperPath)) return upperPath;
  if (fs.existsSync(lowerPath)) return lowerPath;
  return process.platform === 'darwin' ? upperPath : lowerPath;
}

function buildCleanLaunchEnv(baseEnv = process.env) {
  const clean = { ...(baseEnv || {}) };
  for (const k of Object.keys(clean)) {
    const up = k.toUpperCase();
    if (up === 'ELECTRON_RUN_AS_NODE' || up === 'ELECTRON_NO_ASAR') {
      delete clean[k];
    }
  }
  return clean;
}

function launchAntigravityApp(appDir) {
  try {
    const env = buildCleanLaunchEnv(process.env);
    if (process.platform === 'darwin') {
      const bundle = path.basename(appDir) === 'Contents' ? path.dirname(appDir) : '/Applications/Antigravity.app';
      const child = spawn('open', ['-a', bundle], { detached: true, stdio: 'ignore', env });
      child.unref();
      return true;
    }
    if (process.platform === 'win32') {
      const exePath = path.join(appDir, 'Antigravity.exe');
      if (fs.existsSync(exePath)) {
        const child = spawn(exePath, [], { detached: true, stdio: 'ignore', windowsHide: true, env });
        child.unref();
        return true;
      }
    }
  } catch (_) {}
  return false;
}

module.exports = {
  DEFAULT_REPO,
  compareVersions,
  parseSha256Sums,
  validateGitHubUrl,
  inspectClientAndCloud,
  downloadAndVerifyReleasePatch,
  installVerifiedPatch,
  rollbackToOfficialBackup,
  resolveDefaultAppDir,
  resolveResourcesDir,
  launchAntigravityApp,
};
