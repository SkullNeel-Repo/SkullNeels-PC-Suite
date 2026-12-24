const electronMod = require('electron');
const app = electronMod && typeof electronMod === 'object' ? electronMod.app : null;
const shell = electronMod && typeof electronMod === 'object' ? electronMod.shell : null;
const path = require('path');
const fs = require('fs');
const systemInfo = require('./engines/system-info');
const telemetryService = require('./engines/telemetry-service');
const { resolveAppIconPaths, getAppNativeIcon, getPreferredWindowIcon } = require('./hud-layout');

const APP_AUMID = 'com.skullneel.pcsuite';
const DEV_AUMID = 'com.skullneel.pcsuite.dev';
const RUNTIME_AUMID = (app && app.isPackaged) ? APP_AUMID : DEV_AUMID;
const APP_DISPLAY_NAME = "SkullNeel's PC Suite";

const escapePsSingle = systemInfo.escapePsSingle;

function applyMainWindowBranding(win) {
  if (!win || win.isDestroyed()) return;
  const { ico } = resolveAppIconPaths();
  const winIcon = getPreferredWindowIcon() || getAppNativeIcon();
  try {
    if (winIcon) win.setIcon(winIcon);
  } catch {}
  try {
    win.setSkipTaskbar(false);
  } catch {}
  if (process.platform === 'win32' && typeof win.setAppDetails === 'function') {
    try {
      const relaunchCmd = app.isPackaged
        ? `"${process.execPath}"`
        : `"${process.execPath}" "${path.resolve(__dirname, '..')}"`;
      const appIconPath = (ico && fs.existsSync(ico)) ? ico : process.execPath;
      win.setAppDetails({
        appId: RUNTIME_AUMID,
        appIconPath,
        appIconIndex: 0,
        relaunchDisplayName: APP_DISPLAY_NAME,
        relaunchCommand: relaunchCmd
      });
    } catch {}
  }
}

function getPreferredShortcutTarget() {
  if (app.isPackaged) {
    return {
      target: process.execPath,
      args: '',
      cwd: path.dirname(process.execPath)
    };
  }
  const repoRoot = path.resolve(__dirname, '..');
  const installedCandidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'skullneels-pc-suite', "SkullNeel's PC Suite.exe"),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'skullneels-pc-suite', "SkullNeel's PC Suite.exe")
  ];
  for (const candidate of installedCandidates) {
    if (candidate && fs.existsSync(candidate)) {
      return {
        target: candidate,
        args: '',
        cwd: path.dirname(candidate)
      };
    }
  }
  return {
    target: process.execPath,
    args: `"${repoRoot}"`,
    cwd: repoRoot
  };
}

async function registerWindowsAumidAndRefreshAsync(iconUri, commonLnk, userLnk, shouldNotifyShell) {
  if (process.platform !== 'win32') return { ok: false, skipped: true };
  const ps = `
$changed = ${shouldNotifyShell ? '$true' : '$false'}
foreach ($id in @('${APP_AUMID}', '${DEV_AUMID}')) {
  $aumidKey = "HKCU:\\Software\\Classes\\AppUserModelId\\$id"
  $notifKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\$id"
  $curProps = Get-ItemProperty -Path $aumidKey -ErrorAction SilentlyContinue
  if (-not $curProps -or $curProps.DisplayName -ne '${escapePsSingle(APP_DISPLAY_NAME)}' -or $curProps.IconUri -ne '${escapePsSingle(iconUri)}') {
    $changed = $true
  }
  New-Item -Path $aumidKey -Force | Out-Null
  New-ItemProperty -Path $aumidKey -Name 'DisplayName' -Value '${escapePsSingle(APP_DISPLAY_NAME)}' -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $aumidKey -Name 'IconUri' -Value '${escapePsSingle(iconUri)}' -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $aumidKey -Name 'IconBackgroundColor' -Value 'FF07090D' -PropertyType String -Force | Out-Null
  New-Item -Path $notifKey -Force | Out-Null
  New-ItemProperty -Path $notifKey -Name 'ShowInActionCenter' -Value 1 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $notifKey -Name 'Enabled' -Value 1 -PropertyType DWord -Force | Out-Null
}
foreach ($lnkPath in @('${escapePsSingle(commonLnk)}', '${escapePsSingle(userLnk)}')) {
  if ($lnkPath -and (Test-Path -LiteralPath $lnkPath)) {
    try {
      $attrs = [IO.File]::GetAttributes($lnkPath)
      if (($attrs -band [IO.FileAttributes]::NotContentIndexed) -ne 0) {
        [IO.File]::SetAttributes($lnkPath, ($attrs -band (-bnot [IO.FileAttributes]::NotContentIndexed)))
        $changed = $true
      }
    } catch {}
  }
}
Write-Output ("AUMID_OK changed=" + $changed)
`.trim();
  const psRes = await systemInfo.runPowerShell(ps, { timeoutMs: 8000 });
  const changed = Boolean(shouldNotifyShell) || /changed=True/i.test(psRes?.stdout || '');
  let shellNotified = false;
  if (changed) {
    const notifyRes = await telemetryService.runOneShot(['--notify-shell-change'], { timeoutMs: 8000 });
    shellNotified = Boolean(notifyRes && notifyRes.ok);
  }
  return { ...psRes, shellNotified };
}

async function ensureWindowsAppBrandingAndShortcuts() {
  if (process.platform !== 'win32') return { ok: false, skipped: true };
  try {
    const userPrograms = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const commonPrograms = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const userLnk = path.join(userPrograms, "SkullNeel's PC Suite.lnk");
    const commonLnk = path.join(commonPrograms, "SkullNeel's PC Suite.lnk");
    const { ico } = resolveAppIconPaths();
    const targetInfo = getPreferredShortcutTarget();
    const iconForAumid = (ico && fs.existsSync(ico)) ? ico : targetInfo.target;
    const targetIsElectron = /electron\.exe$/i.test(targetInfo.target);
    const shortcutIcon = targetIsElectron ? iconForAumid : targetInfo.target;

    const readLnk = (lnkPath) => {
      if (!fs.existsSync(lnkPath)) return null;
      try {
        const info = shell.readShortcutLink(lnkPath);
        if (!info || !info.target || !fs.existsSync(info.target)) return null;
        return info;
      } catch {
        return null;
      }
    };

    let touched = false;
    const removedLinks = [];

    // Purge any stale Electron.lnk (dev only) or duplicate Start Menu shortcut stealing this app's AUMID
    const exactRepoElectronExe = path.resolve(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe').toLowerCase();
    for (const scanDir of [userPrograms, path.dirname(userPrograms)]) {
      try {
        if (!fs.existsSync(scanDir)) continue;
        for (const entry of fs.readdirSync(scanDir, { withFileTypes: true })) {
          if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.lnk')) continue;
          const full = path.join(scanDir, entry.name);
          if (full.toLowerCase() === userLnk.toLowerCase()) continue;
          const info = readLnk(full);
          const resolvedTarget = info && info.target ? path.resolve(String(info.target)).toLowerCase() : '';
          const isDevElectronLnk = !app.isPackaged &&
            entry.name.toLowerCase() === 'electron.lnk' &&
            Boolean(info && resolvedTarget === exactRepoElectronExe);
          const stealsAumid = Boolean(info && (info.appUserModelId === APP_AUMID || info.appUserModelId === DEV_AUMID));
          if (stealsAumid || isDevElectronLnk) {
            try {
              fs.unlinkSync(full);
              removedLinks.push(full);
              touched = true;
            } catch {}
          }
        }
      } catch {}
    }

    const commonInfo = readLnk(commonLnk);
    const userInfo = readLnk(userLnk);
    const baseShortcutOpts = {
      target: targetInfo.target,
      ...(targetInfo.args ? { args: targetInfo.args } : {}),
      cwd: targetInfo.cwd,
      icon: shortcutIcon,
      iconIndex: 0,
      appUserModelId: APP_AUMID,
      description: APP_DISPLAY_NAME
    };
    let commonHealthy = false;

    if (commonInfo) {
      const needsCommonSync =
        commonInfo.appUserModelId !== APP_AUMID ||
        String(commonInfo.target || '').toLowerCase() !== targetInfo.target.toLowerCase() ||
        !commonInfo.icon ||
        !commonInfo.description;
      if (needsCommonSync) {
        try {
          shell.writeShortcutLink(commonLnk, 'replace', baseShortcutOpts);
          commonHealthy = true;
          touched = true;
        } catch {
          commonHealthy = false;
        }
      } else {
        try {
          const fd = fs.openSync(commonLnk, 'r+');
          fs.closeSync(fd);
          commonHealthy = true;
        } catch {
          commonHealthy = false;
        }
      }
    }

    // Keep per-user Start Menu shortcut healthy if commonLnk isn't writable/indexed OR already holds a toastActivatorClsid
    const keepUserLnkForToast = Boolean(userInfo && userInfo.toastActivatorClsid);
    if (commonHealthy && !keepUserLnkForToast) {
      if (fs.existsSync(userLnk)) {
        try {
          fs.unlinkSync(userLnk);
          touched = true;
        } catch {}
      }
    } else {
      const needsUserSync =
        !userInfo ||
        userInfo.appUserModelId !== APP_AUMID ||
        String(userInfo.target || '').toLowerCase() !== targetInfo.target.toLowerCase() ||
        String(userInfo.args || '') !== String(targetInfo.args || '') ||
        !userInfo.icon ||
        userInfo.description !== APP_DISPLAY_NAME;
      if (needsUserSync) {
        try {
          if (!fs.existsSync(userPrograms)) fs.mkdirSync(userPrograms, { recursive: true });
          const userOpts = {
            ...baseShortcutOpts,
            ...(userInfo?.toastActivatorClsid ? { toastActivatorClsid: userInfo.toastActivatorClsid } : {})
          };
          shell.writeShortcutLink(userLnk, fs.existsSync(userLnk) ? 'replace' : 'create', userOpts);
          touched = true;
        } catch {}
      }
    }

    const psRes = await registerWindowsAumidAndRefreshAsync(iconForAumid, commonLnk, userLnk, touched);
    return { ok: true, touched, removedLinks, userLnk, commonHealthy, psRes };
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}

function cleanupDevElectronShortcut() {
  if (process.platform !== 'win32' || app.isPackaged) return false;
  let removed = false;
  try {
    const userPrograms = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const exactRepoElectronExe = path.resolve(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe').toLowerCase();
    for (const dir of [userPrograms, path.dirname(userPrograms)]) {
      const candidate = path.join(dir, 'Electron.lnk');
      if (!fs.existsSync(candidate)) continue;
      try {
        const info = shell.readShortcutLink(candidate);
        const resolvedTarget = info && info.target ? path.resolve(String(info.target)).toLowerCase() : '';
        const matchesThisRepo = Boolean(info && (
          resolvedTarget === exactRepoElectronExe ||
          info.appUserModelId === APP_AUMID ||
          info.appUserModelId === DEV_AUMID
        ));
        if (matchesThisRepo) {
          fs.unlinkSync(candidate);
          removed = true;
        }
      } catch {}
    }
  } catch {}
  return removed;
}

module.exports = {
  APP_AUMID,
  DEV_AUMID,
  RUNTIME_AUMID,
  APP_DISPLAY_NAME,
  applyMainWindowBranding,
  ensureWindowsAppBrandingAndShortcuts,
  cleanupDevElectronShortcut,
  getPreferredShortcutTarget,
  registerWindowsAumidAndRefreshAsync
};
