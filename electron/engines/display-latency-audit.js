const { execFile } = require('child_process');
const { promisify } = require('util');
const { resolveSystemBinary, parseLastJsonPayload } = require('./engine-utils');

const execFileAsync = promisify(execFile);

/**
 * Canonical single-source-of-truth allowlist of Windows Settings (`ms-settings:*`) deep links.
 * Reused by `electron/ipc-validator.js` and `scripts/verify-v35-contracts.mjs`.
 */
const MS_SETTINGS_ALLOWLIST = Object.freeze([
  'ms-settings:display',
  'ms-settings:display-advanced',
  'ms-settings:display-advancedgraphics',
  'ms-settings:display-hdr',
  'ms-settings:gaming-gamemode',
  'ms-settings:gaming-gamedvr',
  'ms-settings:mousetouchpad',
  'ms-settings:powersleep',
  'ms-settings:privacy-microphone',
  'ms-settings:privacy-webcam',
  'ms-settings:privacy-location',
  'ms-settings:sound',
  'ms-settings:bluetooth',
  'ms-settings:network-status',
  'ms-settings:windowsupdate',
  'ms-settings:backup',
  'ms-settings:about'
]);

const MS_SETTINGS_SET = new Set(MS_SETTINGS_ALLOWLIST);

function isAllowedMsSettingsUri(uri) {
  if (typeof uri !== 'string') return false;
  return MS_SETTINGS_SET.has(uri.trim().toLowerCase());
}

/**
 * Pure read-only analyzer for the Display, Input & Latency Stack checklist.
 * Never alters settings automatically and honestly marks hidden values as `null` / "Unavailable".
 * @param {Record<string, any>} [raw]
 */
function analyzeDisplayLatencyStack(raw = {}) {
  /** @type {Record<string, any>} */
  const input = raw && typeof raw === 'object' ? raw : {};
  const items = [];

  const curHz = Number.isFinite(Number(input.currentHz)) && Number(input.currentHz) > 0 ? Number(input.currentHz) : null;
  const maxHz = Number.isFinite(Number(input.maxHz)) && Number(input.maxHz) > 0 ? Number(input.maxHz) : null;
  const refreshOptimal = (curHz !== null && maxHz !== null) ? (curHz >= maxHz - 1) : null;
  items.push({
    id: 'display-refresh-rate',
    category: 'Display',
    title: 'Monitor Refresh Rate',
    status: refreshOptimal === true ? 'optimal' : (refreshOptimal === false ? 'attention' : 'unavailable'),
    valueLabel: curHz !== null ? (maxHz !== null ? `${curHz} Hz / ${maxHz} Hz max` : `${curHz} Hz`) : 'Unavailable',
    guidance: refreshOptimal === false
      ? `Your monitor supports ${maxHz} Hz but is set to ${curHz} Hz. Raising it cuts motion blur and frame delivery latency.`
      : 'Confirm your display runs at its highest supported refresh rate.',
    msSettingsUri: 'ms-settings:display-advanced'
  });

  const vrrEnabled = typeof input.vrrEnabled === 'boolean' ? input.vrrEnabled : null;
  items.push({
    id: 'vrr-gsync-freesync',
    category: 'Display',
    title: 'VRR / G-Sync / FreeSync',
    status: vrrEnabled === true ? 'optimal' : (vrrEnabled === false ? 'info' : 'unavailable'),
    valueLabel: vrrEnabled === null ? 'Unavailable' : (vrrEnabled ? 'Enabled' : 'Disabled'),
    guidance: 'Variable Refresh Rate prevents tearing and reduces V-Sync stutter on compatible monitors.',
    msSettingsUri: 'ms-settings:display-advancedgraphics'
  });

  const gameMode = typeof input.gameModeEnabled === 'boolean' ? input.gameModeEnabled : null;
  items.push({
    id: 'windows-game-mode',
    category: 'Gaming',
    title: 'Windows Game Mode',
    status: gameMode === true ? 'optimal' : (gameMode === false ? 'attention' : 'unavailable'),
    valueLabel: gameMode === null ? 'Unavailable' : (gameMode ? 'On' : 'Off'),
    guidance: 'Game Mode tells Windows Update to hold restarts and prioritizes active game threads.',
    msSettingsUri: 'ms-settings:gaming-gamemode'
  });

  const hags = typeof input.hagsEnabled === 'boolean' ? input.hagsEnabled : null;
  items.push({
    id: 'hags',
    category: 'Graphics',
    title: 'Hardware-Accelerated GPU Scheduling (HAGS)',
    status: hags === true ? 'optimal' : (hags === false ? 'info' : 'unavailable'),
    valueLabel: hags === null ? 'Unavailable' : (hags ? 'On' : 'Off'),
    guidance: 'HAGS reduces CPU scheduling overhead on modern GPUs and is required for DLSS Frame Generation.',
    msSettingsUri: 'ms-settings:display-advancedgraphics'
  });

  const fsoHint = input.fsoMode ? String(input.fsoMode) : null;
  items.push({
    id: 'fullscreen-optimizations',
    category: 'Graphics',
    title: 'Fullscreen Optimizations (FSO)',
    status: fsoHint ? 'info' : 'unavailable',
    valueLabel: fsoHint || 'Unavailable',
    guidance: 'Modern borderless flip-model presentation works best with FSO enabled on Windows 11.',
    msSettingsUri: 'ms-settings:display-advancedgraphics'
  });

  const mouseAccelOff = (
    input.mouseSpeed !== null && input.mouseSpeed !== undefined &&
    String(input.mouseSpeed) === '0' &&
    String(input.mouseThreshold1 ?? '0') === '0' &&
    String(input.mouseThreshold2 ?? '0') === '0'
  );
  const hasMouse = input.mouseSpeed !== null && input.mouseSpeed !== undefined;
  items.push({
    id: 'mouse-acceleration',
    category: 'Input',
    title: 'Pointer Precision (Mouse Acceleration)',
    status: !hasMouse ? 'unavailable' : (mouseAccelOff ? 'optimal' : 'attention'),
    valueLabel: !hasMouse ? 'Unavailable' : (mouseAccelOff ? 'Off (1:1 Raw)' : 'On (Enhanced Pointer Precision)'),
    guidance: 'Turn off "Enhance pointer precision" for consistent 1:1 mouse aim in games and creative work.',
    msSettingsUri: 'ms-settings:mousetouchpad'
  });

  const usbNicPowerSave = typeof input.nicPowerSavingEnabled === 'boolean' ? input.nicPowerSavingEnabled : null;
  items.push({
    id: 'usb-nic-power-saving',
    category: 'Network & USB',
    title: 'NIC Energy-Efficient Ethernet / Power Saving',
    status: usbNicPowerSave === null ? 'unavailable' : (usbNicPowerSave ? 'info' : 'optimal'),
    valueLabel: usbNicPowerSave === null ? 'Unavailable' : (usbNicPowerSave ? 'Enabled (may add micro-latency)' : 'Disabled'),
    guidance: 'On desktop gaming PCs, Ethernet power saving can occasionally cause brief link wake spikes.',
    msSettingsUri: 'ms-settings:network-status'
  });

  const btHandsFree = typeof input.bluetoothHandsFreeActive === 'boolean' ? input.bluetoothHandsFreeActive : null;
  items.push({
    id: 'bluetooth-audio-profile',
    category: 'Audio',
    title: 'Bluetooth Audio Profile Hint',
    status: btHandsFree === null ? 'unavailable' : (btHandsFree ? 'warning' : 'optimal'),
    valueLabel: btHandsFree === null ? 'Unavailable' : (btHandsFree ? 'Hands-Free (lower quality / higher delay)' : 'Stereo / No conflict'),
    guidance: 'Using a Bluetooth headset mic can force low-bitrate Hands-Free audio mode. Prefer a dedicated mic when gaming.',
    msSettingsUri: 'ms-settings:sound'
  });

  const privacy = input.privacy || {};
  const micApps = Array.isArray(privacy.micAllowedApps) ? privacy.micAllowedApps : null;
  const camApps = Array.isArray(privacy.cameraAllowedApps) ? privacy.cameraAllowedApps : null;
  const locAllowed = typeof privacy.locationEnabled === 'boolean' ? privacy.locationEnabled : null;
  items.push({
    id: 'privacy-mic-cam-loc',
    category: 'Privacy',
    title: 'Mic, Camera & Location Access',
    status: (micApps || camApps || locAllowed !== null) ? 'info' : 'unavailable',
    valueLabel: (micApps || camApps)
      ? `Mic: ${micApps ? micApps.length : 'N/A'} app(s) · Cam: ${camApps ? camApps.length : 'N/A'} app(s)`
      : 'Unavailable',
    guidance: 'Review which apps hold microphone, camera, and location permissions in Windows Privacy settings.',
    msSettingsUri: 'ms-settings:privacy-microphone'
  });

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    sourceMode: 'user-mode-read-only',
    items,
    privacy: {
      micAllowedApps: micApps,
      cameraAllowedApps: camApps,
      locationEnabled: locAllowed,
      links: {
        microphone: 'ms-settings:privacy-microphone',
        camera: 'ms-settings:privacy-webcam',
        location: 'ms-settings:privacy-location'
      }
    },
    allowlist: [...MS_SETTINGS_ALLOWLIST]
  };
}

async function runDisplayLatencyAudit(options = {}) {
  if (options.rawSnapshot && typeof options.rawSnapshot === 'object') {
    return analyzeDisplayLatencyStack(options.rawSnapshot);
  }
  if (process.platform !== 'win32') {
    return analyzeDisplayLatencyStack({});
  }

  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$allVc = @(Get-CimInstance Win32_VideoController | Where-Object { $_.Name -and $_.Name -notmatch 'Microsoft Basic' })
$vc = $allVc | Where-Object { $_.CurrentRefreshRate -gt 0 } | Sort-Object CurrentRefreshRate -Descending | Select-Object -First 1
if (-not $vc) { $vc = $allVc | Select-Object -First 1 }
$gb = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\GameBar'
$gm = if ($null -ne $gb.AutoGameModeEnabled) {
  [bool]($gb.AutoGameModeEnabled -eq 1)
} elseif ($null -ne $gb.AllowAutoGameMode) {
  [bool]($gb.AllowAutoGameMode -ne 0)
} else {
  $true
}
$gd = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers'
$hags = if ($null -ne $gd.HwSchMode) { [bool]($gd.HwSchMode -eq 2) } else { $null }
$gcs = Get-ItemProperty 'HKCU:\\System\\GameConfigStore'
$fso = if ($null -ne $gcs.GameDVR_FSEBehaviorMode) {
  if ($gcs.GameDVR_FSEBehaviorMode -eq 2) { 'Disabled globally' } else { 'Enabled (Flip Model)' }
} else { $null }
$mouse = Get-ItemProperty 'HKCU:\\Control Panel\\Mouse'
$micPackaged = @(Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone' -ErrorAction SilentlyContinue |
  Where-Object { $_.PSChildName -ne 'NonPackaged' -and (Get-ItemProperty $_.PSPath).Value -eq 'Allow' } | ForEach-Object { $_.PSChildName })
$micDesktop = @(Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone\\NonPackaged' -ErrorAction SilentlyContinue |
  Where-Object { (Get-ItemProperty $_.PSPath).Value -eq 'Allow' } | ForEach-Object { $_.PSChildName })
$micKeys = @($micPackaged + $micDesktop)
$camPackaged = @(Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam' -ErrorAction SilentlyContinue |
  Where-Object { $_.PSChildName -ne 'NonPackaged' -and (Get-ItemProperty $_.PSPath).Value -eq 'Allow' } | ForEach-Object { $_.PSChildName })
$camDesktop = @(Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam\\NonPackaged' -ErrorAction SilentlyContinue |
  Where-Object { (Get-ItemProperty $_.PSPath).Value -eq 'Allow' } | ForEach-Object { $_.PSChildName })
$camKeys = @($camPackaged + $camDesktop)
$dxPref = [string](Get-ItemProperty 'HKCU:\\Software\\Microsoft\\DirectX\\UserGpuPreferences').DirectXUserGlobalSettings
$vrr = if ($dxPref -match 'VRROptimizeEnable=1') {
  $true
} elseif ($dxPref -match 'VRROptimizeEnable=0') {
  $false
} else {
  $null
}
$upNics = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { $_.Name })
$nicPower = $null
if ($upNics.Count -gt 0) {
  $nicProps = @(Get-NetAdapterAdvancedProperty -Name $upNics -ErrorAction SilentlyContinue | Where-Object {
    $_.RegistryKeyword -match 'EEE|Green|PowerSav' -or $_.DisplayName -match 'Energy[- ]Efficient|Green Ethernet|Power Saving'
  } | Where-Object { $_.DisplayName -notmatch 'Max Support Speed' })
  if ($nicProps.Count -gt 0) {
    $hasEnabled = @($nicProps | Where-Object { [string]$_.DisplayValue -match '^(Enabled|On|1)$' -or (@($_.RegistryValue) -contains '1') }).Count -gt 0
    $nicPower = [bool]$hasEnabled
  }
}
$btChecked = $false
$btHfp = $null
try {
  $audioEnds = @(Get-PnpDevice -Class AudioEndpoint -Status OK -ErrorAction Stop)
  $btChecked = $true
  $btHfp = @($audioEnds | Where-Object { $_.FriendlyName -match 'Hands-Free|HFP|AG Audio' }).Count -gt 0
} catch {
  if (-not $btChecked) { $btHfp = $null }
}
$locVal = (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location').Value
[PSCustomObject]@{
  currentHz = if ($vc -and $vc.CurrentRefreshRate -gt 0) { [int]$vc.CurrentRefreshRate } else { $null }
  maxHz = if ($vc -and $vc.MaxRefreshRate -gt 0) { [int]$vc.MaxRefreshRate } else { $null }
  vrrEnabled = $vrr
  gameModeEnabled = $gm
  hagsEnabled = $hags
  fsoMode = $fso
  mouseSpeed = $mouse.MouseSpeed
  mouseThreshold1 = $mouse.MouseThreshold1
  mouseThreshold2 = $mouse.MouseThreshold2
  nicPowerSavingEnabled = $nicPower
  bluetoothHandsFreeActive = $btHfp
  privacy = @{
    micAllowedApps = $micKeys
    cameraAllowedApps = $camKeys
    locationEnabled = if ($locVal) { [bool]($locVal -eq 'Allow') } else { $null }
  }
} | ConvertTo-Json -Depth 4 -Compress
`;
  try {
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 10000, maxBuffer: 2 * 1024 * 1024, windowsHide: true }
    );
    const parsed = parseLastJsonPayload(String(stdout || ''), {});
    return analyzeDisplayLatencyStack(parsed || {});
  } catch (err) {
    return {
      ...analyzeDisplayLatencyStack({}),
      collectorWarning: err?.message || 'Unable to query display/latency settings.'
    };
  }
}

module.exports = {
  MS_SETTINGS_ALLOWLIST,
  isAllowedMsSettingsUri,
  analyzeDisplayLatencyStack,
  runDisplayLatencyAudit
};
