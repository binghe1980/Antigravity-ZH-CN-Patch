#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

function buildMacLauncherScript(repoDir) {
  const cliPath = path.join(repoDir, 'src', 'one-click-cli.js');
  return `#!/bin/bash
# Antigravity 一键汉化桌面快捷入口（macOS）
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

node_is_usable() {
  [ -n "$1" ] && [ -x "$1" ] && "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' >/dev/null 2>&1
}

NODE_BIN="$(command -v node 2>/dev/null)"
if ! node_is_usable "$NODE_BIN"; then
  NODE_BIN="$("\${SHELL:-/bin/zsh}" -lic 'printf "\\n__ANTIGRAVITY_NODE__=%s\\n" "$(command -v node)"' </dev/null 2>/dev/null | sed -n 's/^__ANTIGRAVITY_NODE__=//p' | tail -n 1)"
fi
if ! node_is_usable "$NODE_BIN"; then
  NODE_BIN="$(NVM_DIR="\${NVM_DIR:-$HOME/.nvm}" /bin/bash -c '
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" --no-use >/dev/null 2>&1 &&
    nvm use --silent default >/dev/null 2>&1 && command -v node
  ' </dev/null 2>/dev/null)"
fi

if ! node_is_usable "$NODE_BIN"; then
  echo '😅 没检测到 Node.js 18+ 环境，请先安装 Node.js 后再双击试试~'
  read -r -p '按回车关闭窗口…' _
  exit 1
fi

if [ ! -f "${cliPath}" ]; then
  echo "😅 找不到汉化助手脚本：${cliPath}"
  echo '   是不是把汉化项目文件夹挪地方或删掉啦？重新安装一次或执行 node src/create-shortcut.js 即可恢复快捷方式。'
  read -r -p '按回车关闭窗口…' _
  exit 1
fi

"$NODE_BIN" "${cliPath}" "$@"
EXIT_CODE=$?
echo ''
read -r -p '按回车关闭窗口…' _
exit "$EXIT_CODE"
`;
}

function buildWindowsLauncherBat(repoDir) {
  const cliPath = path.join(repoDir, 'src', 'one-click-cli.js');
  return `@echo off\r\nsetlocal EnableExtensions\r\nchcp 65001 >nul\r\ntitle Antigravity 一键汉化助手\r\nwhere node >nul 2>&1\r\nif errorlevel 1 (\r\n  echo 未检测到 Node.js 18+ 运行环境，请先安装 Node.js 后重试。\r\n  pause\r\n  exit /b 1\r\n)\r\nnode "${cliPath}" %*\r\nset "CODE=%errorlevel%"\r\necho.\r\npause\r\nexit /b %CODE%\r\n`;
}

function buildLinuxDesktopEntry(repoDir) {
  const cliPath = path.join(repoDir, 'src', 'one-click-cli.js');
  return `[Desktop Entry]
Type=Application
Name=Antigravity 一键汉化
Comment=自动检查 Antigravity 版本并精准同步最新中文汉化
Exec=bash -lc 'node "${cliPath}"; echo; read -r -p "按回车关闭窗口…"'
Terminal=true
Categories=Utility;Development;
`;
}

/**
 * Create a native one-click Desktop shortcut for macOS, Windows, or Linux.
 */
function createDesktopShortcut({
  repoDir = path.resolve(__dirname, '..'),
  platform = process.platform,
  desktopDir = path.join(os.homedir(), 'Desktop'),
  runPowerShell = execFileSync,
} = {}) {
  const resolvedRepo = path.resolve(repoDir);
  const resolvedDesktop = path.resolve(desktopDir);
  if (!fs.existsSync(resolvedDesktop)) {
    fs.mkdirSync(resolvedDesktop, { recursive: true });
  }

  if (platform === 'darwin') {
    const shortcutPath = path.join(resolvedDesktop, 'Antigravity 一键汉化.command');
    fs.writeFileSync(shortcutPath, buildMacLauncherScript(resolvedRepo), { encoding: 'utf-8', mode: 0o755 });
    fs.chmodSync(shortcutPath, 0o755);
    return { platform, shortcutPath, kind: 'macos-command' };
  }

  if (platform === 'win32') {
    const batPath = path.join(resolvedRepo, 'Antigravity一键汉化.bat');
    fs.writeFileSync(batPath, buildWindowsLauncherBat(resolvedRepo), 'utf-8');
    const lnkPath = path.join(resolvedDesktop, 'Antigravity 一键汉化.lnk');
    const psEscape = (s) => String(s).replace(/'/g, "''");
    const psScript = [
      '$WshShell = New-Object -ComObject WScript.Shell;',
      `$Shortcut = $WshShell.CreateShortcut('${psEscape(lnkPath)}');`,
      `$Shortcut.TargetPath = '${psEscape(batPath)}';`,
      `$Shortcut.WorkingDirectory = '${psEscape(resolvedRepo)}';`,
      "$Shortcut.Description = 'Antigravity 一键汉化助手';",
      '$Shortcut.Save();',
    ].join(' ');
    runPowerShell('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
      stdio: 'pipe',
      windowsHide: true,
    });
    return { platform, shortcutPath: lnkPath, launcherBatPath: batPath, kind: 'windows-lnk' };
  }

  const desktopFile = path.join(resolvedDesktop, 'antigravity-zh-update.desktop');
  fs.writeFileSync(desktopFile, buildLinuxDesktopEntry(resolvedRepo), { encoding: 'utf-8', mode: 0o755 });
  fs.chmodSync(desktopFile, 0o755);
  return { platform, shortcutPath: desktopFile, kind: 'linux-desktop' };
}

/**
 * Best-effort automatic Desktop shortcut creation invoked after first-time install.
 * Respects ANTIGRAVITY_NO_SHORTCUT=1 / NODE_ENV=test so automated tests never touch host Desktop.
 */
function tryEnsureDesktopShortcut(options = {}) {
  if (process.env.ANTIGRAVITY_NO_SHORTCUT === '1' || process.env.NODE_ENV === 'test') {
    return { created: false, skipped: true };
  }
  try {
    const res = createDesktopShortcut(options);
    return { created: true, ...res };
  } catch (err) {
    return { created: false, error: err && err.message ? err.message : String(err) };
  }
}

if (require.main === module) {
  const quiet = process.argv.includes('--quiet');
  try {
    const res = createDesktopShortcut();
    if (!quiet) {
      console.log(`✅ 已在桌面为你生成一键汉化快捷方式：${res.shortcutPath}`);
      console.log('   以后每次 Antigravity 官方更新变回英文后，直接双击桌面这个图标就行啦~');
    }
  } catch (err) {
    if (!quiet) {
      console.error('❌ 生成桌面快捷方式失败：', err && err.message ? err.message : String(err));
    }
    process.exit(1);
  }
}

module.exports = {
  buildMacLauncherScript,
  buildWindowsLauncherBat,
  buildLinuxDesktopEntry,
  createDesktopShortcut,
  tryEnsureDesktopShortcut,
};
