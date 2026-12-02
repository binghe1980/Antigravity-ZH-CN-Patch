#!/usr/bin/env node
'use strict';

const readline = require('readline');
const { isAppRunningStrict, stopAntigravityProcesses } = require('../process-check');
const {
  inspectClientAndCloud,
  downloadAndVerifyReleasePatch,
  installVerifiedPatch,
  rollbackToOfficialBackup,
  resolveDefaultAppDir,
  resolveResourcesDir,
  launchAntigravityApp,
} = require('./cloud-updater');

function askLine(promptText) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(promptText, (ans) => {
      rl.close();
      resolve(String(ans || '').trim());
    });
  });
}

function renderProgressBar(percent, receivedBytes, totalBytes) {
  const width = 22;
  const filled = Math.round((percent / 100) * width);
  const bar = '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled));
  const mb = (n) => (n / (1024 * 1024)).toFixed(1);
  const sizeText = totalBytes > 0 ? `${mb(receivedBytes)} / ${mb(totalBytes)} MB` : `${mb(receivedBytes)} MB`;
  return `\r⬇️  正在拉取专属汉化包… [${bar}] ${String(percent).padStart(3, ' ')}% (${sizeText})`;
}

async function runInstallFlow(inspection, appDir, { autoConfirm = false } = {}) {
  const ver = inspection.clientVersion;
  const isSameVersionRefresh = inspection.reason === 'newer_release_for_same_version';

  if (isSameVersionRefresh) {
    console.log(`💡 检测到你本机的 Antigravity 是 v${ver}，GitHub 上已经发布了更新的 v${ver} 官方正式汉化包！`);
  } else {
    console.log(`🎉 检测到你的 Antigravity 是 v${ver}（目前是英文原版），好消息——我们这边已经做好 v${ver} 的专属汉化啦！`);
  }

  console.log('');
  console.log('贴心小提醒：');
  console.log('  • 整个过程大概只需要几秒钟，会先帮你把官方原版稳妥备份好（app.asar.bak）；');
  console.log('  • 替换时会短暂关闭并自动重启 Antigravity，记得先保存手头正在写的内容；');
  if (process.platform === 'darwin') {
    console.log('  • macOS 替换后会清除原签名，随时可以再次双击本图标一键还原官方英文原版。');
  }
  console.log('');

  if (!autoConfirm) {
    const ans = await askLine('准备好了吗？直接按【回车】就开始更新（输入 n 取消）：');
    if (ans && !['y', 'Y', 'yes', 'YES'].includes(ans)) {
      console.log('\n好哒，这次先不动你的软件，随时想更新再点我就行~');
      return 0;
    }
  }

  console.log('');
  const downloaded = await downloadAndVerifyReleasePatch({
    patchAsset: inspection.patchAsset,
    expectedSha256: inspection.expectedSha256,
    expectedVersion: ver,
    onProgress: ({ percent, receivedBytes, totalBytes }) => {
      if (process.stdout.isTTY) {
        process.stdout.write(renderProgressBar(percent, receivedBytes, totalBytes));
      }
    },
  });
  if (process.stdout.isTTY && !downloaded.fromCache) {
    process.stdout.write('\n');
  }
  if (downloaded.fromCache) {
    console.log(`⚡ 本地已经有核验通过的 v${ver} 汉化包，直接省去重复下载！`);
  } else {
    console.log('🔐 SHA-256 完整性与内部版本号核验全部通过，安全无误！');
  }

  console.log('🚀 正在安全替换汉化包，请稍等片刻…');
  const installed = await installVerifiedPatch({
    appDir,
    getResourcesDir: resolveResourcesDir,
    patchPath: downloaded.path,
    expectedVersion: ver,
    expectedSha256: inspection.expectedSha256,
    isAppRunning: isAppRunningStrict,
    stopProcesses: stopAntigravityProcesses,
  });

  if (installed.archivedOldBackup) {
    console.log(`📦 检测到你之前跨越了旧版本，已自动把旧备份归档，并用全新的 v${ver} 原版重建了安全备份。`);
  } else if (installed.backupCreated) {
    console.log(`💾 已帮你把 v${ver} 官方原版稳妥备份到 app.asar.bak。`);
  }

  console.log('');
  const opened = launchAntigravityApp(appDir);
  if (opened) {
    console.log(`🎊 搞定！Antigravity v${ver} 中文版正在为你自动打开，祝使用愉快~`);
  } else {
    console.log(`🎊 搞定！Antigravity v${ver} 汉化已完成，现在手动打开软件就可以愉快使用啦~`);
  }

  if (inspection.isClientOlderThanLatest && inspection.latestReleaseVersion) {
    console.log('');
    console.log(`💬 顺便提醒一句：官方现在已经出到 v${inspection.latestReleaseVersion} 了，你当前用的是 v${ver}。`);
    console.log('   以后升级完客户端，再双击一下桌面这个图标就能自动换上最新汉化哦！');
  }
  return 0;
}

async function runRollbackFlow(appDir, { autoConfirm = false } = {}) {
  if (!autoConfirm) {
    const ans = await askLine('确定要还原回官方英文原版吗？会短暂重启软件（输入 y 确认，其他键取消）：');
    if (!['y', 'Y'].includes(ans)) {
      console.log('已取消还原，保持当前汉化不变~');
      return 0;
    }
  }
  console.log('🔄 正在帮你核对备份版本并无损还原官方英文原版…');
  const res = await rollbackToOfficialBackup({
    appDir,
    getResourcesDir: resolveResourcesDir,
    isAppRunning: isAppRunningStrict,
    stopProcesses: stopAntigravityProcesses,
  });
  launchAntigravityApp(appDir);
  console.log(`✅ 已经还原回纯净的官方英文原版 v${res.version}，正在重新打开 Antigravity！`);
  return 0;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has('--check-only');
  const autoYes = args.has('--yes');
  const wantRollback = args.has('--rollback');
  const appDir = resolveDefaultAppDir();

  console.log('');
  console.log('✨ Antigravity 一键汉化助手');
  console.log('=======================================================');

  if (wantRollback) {
    const code = await runRollbackFlow(appDir, { autoConfirm: autoYes });
    process.exit(code);
  }

  console.log('正在帮你看看本机的 Antigravity 版本和最新汉化进度，稍等两秒…\n');
  const inspection = await inspectClientAndCloud({ appDir, getResourcesDir: resolveResourcesDir });

  if (checkOnly) {
    console.log(JSON.stringify({
      state: inspection.state,
      clientVersion: inspection.clientVersion,
      latestReleaseVersion: inspection.latestReleaseVersion,
      isLocalized: Boolean(inspection.status && inspection.status.isLocalized),
      hasBackup: Boolean(inspection.status && inspection.status.hasBackup),
      isClientOlderThanLatest: Boolean(inspection.isClientOlderThanLatest),
      reason: inspection.reason || null,
      error: inspection.error || null,
    }, null, 2));
    process.exit(inspection.state === 'NETWORK_ERROR' || inspection.state === 'NOT_INSTALLED' ? 1 : 0);
  }

  switch (inspection.state) {
    case 'NOT_INSTALLED':
      console.log('😅 咦，没在默认位置找到 Antigravity 客户端呀。');
      console.log(`   我找的路径是：${appDir}`);
      console.log('   请先确认已经安装好 Antigravity，或检查一下安装目录后再试。');
      process.exit(1);
      break;

    case 'VERSION_UNKNOWN':
      console.log('🤔 没法读出本机 Antigravity 的版本号，为了安全这次先不动它。');
      console.log('   建议先确认客户端安装是否完整，或者重装一次官方客户端后再来点我。');
      process.exit(1);
      break;

    case 'NETWORK_ERROR':
      console.log('📡 刚才连接 GitHub 查汉化进度时卡住了（可能是网络波动或超时）。');
      console.log(`   详细原因：${inspection.error || '网络连接异常'}`);
      console.log('   没关系，你的软件一点没动——等网络顺畅后重新双击一下我就好啦~');
      process.exit(1);
      break;

    case 'AWAITING_ADAPTATION':
      console.log(`👏 你的 Antigravity 已经抢先升到 v${inspection.clientVersion} 啦！`);
      console.log('');
      if (inspection.latestReleaseVersion) {
        console.log(`   目前项目最新已验证的正式汉化是 v${inspection.latestReleaseVersion}，作者正在针对 v${inspection.clientVersion} 做逐项扫漏和适配。`);
      } else {
        console.log(`   作者正在针对 v${inspection.clientVersion} 做专项汉化与稳定性验证。`);
      }
      console.log('   为了保证绝对不崩溃、不白屏，这次先不强行覆盖，保持你现在的英文原版不动。');
      console.log('');
      console.log('💡 过阵子再双击一下桌面这个图标，v' + inspection.clientVersion + ' 适配一发布就会自动帮你拉取更新~');
      process.exit(0);
      break;

    case 'CLIENT_TOO_OLD':
      console.log(`🕰️ 检测到你的 Antigravity 版本是 v${inspection.clientVersion}，稍微有点老啦~`);
      console.log('');
      console.log(`   GitHub 上目前没有这个早期版本的专属汉化包（最新已经适配到 v${inspection.latestReleaseVersion}）。`);
      console.log('   为了避免跨版本覆盖把软件弄坏，建议你先升级一下官方 Antigravity 客户端，');
      console.log('   升完之后再双击桌面这个图标，就能一键用上最新满血中文版啦！');
      process.exit(0);
      break;

    case 'UP_TO_DATE': {
      console.log(`✅ 太棒了！你现在的 Antigravity v${inspection.clientVersion} 已经是最新一版汉化啦，直接放心用就行~`);
      if (inspection.isClientOlderThanLatest && inspection.latestReleaseVersion) {
        console.log(`💬 小提醒：官方现在已经出到 v${inspection.latestReleaseVersion} 了，升级客户端后再点我就能自动同步新版汉化。`);
      }
      console.log('');
      if (autoYes) {
        process.exit(0);
      }
      console.log('如果今天想顺手做点别的操作，也可以选：');
      console.log('  [r] 还原回 v' + inspection.clientVersion + ' 官方英文原版');
      console.log('  [f] 重新核验并覆盖安装一次');
      console.log('  [直接回车] 什么都不做，开心退出');
      console.log('');
      const choice = await askLine('请输入选项（直接回车退出）：');
      if (choice.toLowerCase() === 'r') {
        const code = await runRollbackFlow(appDir, { autoConfirm: false });
        process.exit(code);
      } else if (choice.toLowerCase() === 'f') {
        const code = await runInstallFlow(inspection, appDir, { autoConfirm: true });
        process.exit(code);
      } else {
        console.log('好哒，祝使用愉快~');
        process.exit(0);
      }
      break;
    }

    case 'READY_TO_UPDATE': {
      const code = await runInstallFlow(inspection, appDir, { autoConfirm: autoYes });
      process.exit(code);
      break;
    }

    default:
      console.log('遇到了未知状态，已安全退出，未改动任何文件。');
      process.exit(1);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\n😥 哎呀，执行过程中遇到了一个小意外：', err && err.message ? err.message : String(err));
    console.error('请放心，你的软件安全保护机制已就位；如果担心异常，随时可以重新双击选择还原原版。');
    process.exit(1);
  });
}

module.exports = { main };
