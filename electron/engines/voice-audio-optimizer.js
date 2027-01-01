/**
 * GPU-First Windows Mic & Audio Hygiene Engine (100% User-Mode, Zero External Links).
 *
 * - Reads & safely updates Windows Communications Ducking (`UserDuckingPreference`)
 *   under HKCU (no admin required, recorded in Config Ledger for independent revert).
 * - Checks Windows microphone privacy permission status under HKCU ConsentStore (read-only).
 * - Queries active audio input device name via read-only Windows CIM (`Win32_SoundDevice`) when available.
 * - Reports official installed GPU vendor audio drivers (NVIDIA, AMD, Intel) and local virtual audio
 *   endpoints purely via filesystem/hardware detection — zero external download links, zero third-party CPU tools.
 * - Provides pure helper logic to compute Discord Input Sensitivity (dB) from a
 *   measured noise-floor RMS reading inside the Voice Input Studio.
 */

const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const configLedger = require('./config-ledger');
const { resolveSystemBinary } = require('./engine-utils');

const execFileAsync = promisify(execFile);

const AUDIO_LEDGER_KIND = 'audio_setting';
const DUCKING_LEDGER_ID = `${AUDIO_LEDGER_KIND}:comms_ducking`;
const DUCKING_REG_KEY = 'HKCU\\Software\\Microsoft\\Multimedia\\Audio';
const DUCKING_REG_VALUE = 'UserDuckingPreference';
const DEFAULT_WINDOWS_DUCKING = 2; // Windows factory default: Reduce volume by 50%

const MIC_CONSENT_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone';
const MIC_NONPACKAGED_KEY = `${MIC_CONSENT_KEY}\\NonPackaged`;

// Windows UserDuckingPreference enum: 0 = Mute, 1 = Reduce 80%, 2 = Reduce 50%, 3 = Do nothing
const DUCKING_LABELS = Object.freeze({
  0: 'Mute all other sounds',
  1: 'Reduce volume by 80%',
  2: 'Reduce volume by 50% (Windows default)',
  3: 'Do nothing (recommended)'
});

const VOICE_TROUBLESHOOTING_CHECKLIST = Object.freeze([
  {
    id: 'robotic-choppy',
    symptom: 'Robotic or choppy voice',
    cause: 'Router mishandling DSCP QoS tags or sample-rate mismatch.',
    fix: 'Disable "Quality of Service High Packet Priority" in Discord → Voice & Video, and match your mic to 48 kHz in Windows Sound.'
  },
  {
    id: 'double-suppression',
    symptom: 'Words cut off or underwater sound',
    cause: 'Two noise suppressors stacked (e.g., Discord Krisp + NVIDIA Broadcast or AMD Noise Suppression).',
    fix: 'Run only one GPU noise suppressor at a time. Set Discord Noise Suppression to None when a GPU vendor mic driver is active.'
  },
  {
    id: 'too-quiet-hiss',
    symptom: 'Mic too quiet or loud background hiss',
    cause: 'Low Windows input slider paired with high analog Mic Boost (+20/+30 dB).',
    fix: 'Set Windows input level to 80–95% and keep Mic Boost at 0 dB before running noise suppression.'
  },
  {
    id: 'echo-leak',
    symptom: 'Friends hear game or call echo',
    cause: 'Open-back headphones or speakers bleeding into the mic, or headset crosstalk.',
    fix: 'Enable Echo Cancellation when using speakers; disable it with closed-back headphones for cleaner voice dynamics.'
  },
  {
    id: 'wrong-input',
    symptom: 'No audio in Discord or wrong mic',
    cause: 'Windows switched default communication device or blocked desktop mic access.',
    fix: 'Allow microphone access in Windows Privacy settings, then explicitly pick your mic (not "Default") in Discord.'
  }
]);

/**
 * Pure helper: classify GPU hardware capability for GPU-first noise suppression routing.
 * Detects discrete GPUs across NVIDIA (RTX/GTX/Quadro), AMD (RX/Radeon Pro), and Intel Arc.
 */
function classifyGpuHardware(gpuInfo = null) {
  const gpuName = String(gpuInfo?.name || '').trim();
  const isRtx = /\b(rtx\s*\d{4}|rtx\s+a\d{3,4}|quadro\s+rtx)\b/i.test(gpuName);
  const isNvidiaDiscrete = isRtx || /\b(gtx\s*\d{3,4}|titan|quadro|geforce)\b/i.test(gpuName);
  const isAmdRx = /\b(radeon\s+rx|rx\s*[6789]\d{3})/i.test(gpuName);
  const isAmdDiscrete = isAmdRx || /\b(radeon\s+rx|radeon\s+pro|rx\s*[45]\d{3})\b/i.test(gpuName);
  const isIntelArc = /\bintel.*arc\s*[ab]\d{3}/i.test(gpuName);
  const isDiscreteGpu = isNvidiaDiscrete || isAmdDiscrete || isIntelArc;

  let vendor = 'unknown';
  if (isNvidiaDiscrete) vendor = 'nvidia';
  else if (isAmdDiscrete) vendor = 'amd';
  else if (isIntelArc || /\bintel\b/i.test(gpuName)) vendor = 'intel';

  let preferredBackend = 'none';
  let backendLabel = 'No GPU Mic Driver';
  if (isRtx) {
    preferredBackend = 'cuda_tensor';
    backendLabel = 'NVIDIA CUDA / Tensor Cores';
  } else if (isAmdRx) {
    preferredBackend = 'amd_compute';
    backendLabel = 'AMD GPU Compute (Adrenalin)';
  } else if (isIntelArc) {
    preferredBackend = 'intel_gpu';
    backendLabel = 'Intel Arc / OpenVINO GPU';
  } else if (isDiscreteGpu) {
    preferredBackend = 'directml_vulkan';
    backendLabel = 'DirectML / Vulkan Discrete GPU';
  } else if (vendor === 'intel') {
    preferredBackend = 'intel_gpu';
    backendLabel = 'Intel GPU Driver';
  }

  return {
    gpuName: gpuName || 'Generic / Unknown GPU',
    vendor,
    isDiscreteGpu,
    isRtx,
    isAmdRx,
    isIntelArc,
    preferredBackend,
    backendLabel,
    supportsVendorOffload: isRtx || isAmdRx || isIntelArc
  };
}

/**
 * Pure helper: classify GPU vendor & return local-only GPU vendor audio driver readiness.
 * Zero external download links and zero third-party CPU-based suppression recommendations.
 */
function buildVoiceCompanionGuidance(gpuInfo = null, installedTools = {}) {
  const hw = classifyGpuHardware(gpuInfo);
  const gpuName = hw.gpuName;
  const isRtx = hw.isRtx;
  const isAmdRx = hw.isAmdRx;
  const isIntel = hw.vendor === 'intel';

  const options = [];

  if (isRtx || installedTools.nvidiaBroadcast) {
    options.push({
      id: 'nvidia_broadcast',
      title: 'NVIDIA Broadcast (CUDA / Tensor Cores)',
      tier: 'vendor',
      worksOn: 'NVIDIA GeForce RTX GPUs',
      installed: Boolean(installedTools.nvidiaBroadcast),
      officialUrl: '',
      summary: installedTools.nvidiaBroadcast
        ? 'Detected locally — dedicated Tensor Core mic noise suppression ready. Select Microphone (NVIDIA Broadcast) in Voice Input Studio and turn Discord Krisp Off.'
        : 'RTX GPU detected, but NVIDIA Broadcast is not currently installed on this PC. Voice Studio will stay strictly lightweight without claiming GPU denoising.'
    });
  }

  if (isAmdRx || installedTools.amdNoiseSuppression) {
    options.push({
      id: 'amd_noise_suppression',
      title: 'AMD Noise Suppression (Adrenalin GPU Compute)',
      tier: 'vendor',
      worksOn: 'AMD Radeon RX 6000+ / Adrenalin',
      installed: Boolean(installedTools.amdNoiseSuppression),
      officialUrl: '',
      summary: installedTools.amdNoiseSuppression
        ? 'AMD Software detected locally — enable Noise Suppression inside Adrenalin Audio & Video and select AMD Streaming Audio Device as your mic.'
        : 'AMD Radeon RX GPU detected, but AMD Software noise suppression driver is not currently detected on this PC. Voice Studio stays lightweight on RNNoise WASM without claiming GPU denoising.'
    });
  }

  if (isIntel || installedTools.intelAiAudio) {
    options.push({
      id: 'intel_ai_audio',
      title: 'Intel GPU / OpenVINO Audio Driver',
      tier: 'vendor',
      worksOn: 'Intel Arc / Core Ultra / Iris GPUs',
      installed: Boolean(installedTools.intelAiAudio),
      officialUrl: '',
      summary: installedTools.intelAiAudio
        ? 'Intel audio acceleration driver detected locally — route your mic through the Intel vendor audio endpoint for GPU-assisted cleanup.'
        : 'Intel GPU detected, with no Intel vendor noise-suppression audio endpoint installed. Voice Studio falls back cleanly to lightweight RNNoise WASM.'
    });
  }

  options.push({
    id: 'local_virtual_bridge',
    title: 'Local Virtual Audio Bridge',
    tier: 'routing',
    worksOn: 'Already-installed Windows virtual audio endpoints',
    installed: Boolean(installedTools.vbCable),
    vbCableInstalledOnDisk: Boolean(installedTools.vbCableInstalledOnDisk),
    voicemeeterInstalledOnDisk: Boolean(installedTools.voicemeeterInstalledOnDisk),
    officialUrl: '',
    summary: installedTools.vbCable
      ? 'Local virtual audio endpoint detected — select it in Voice Input Studio Routing and match the paired output inside Discord → Voice & Video.'
      : 'No local virtual audio bridge endpoint detected on this PC. Install VB-CABLE (direct wire) for cleaned Discord routing, or select your mic directly inside Discord.'
  });

  const hasVendorDriver = Boolean(
    installedTools.nvidiaBroadcast ||
    installedTools.amdNoiseSuppression ||
    installedTools.intelAiAudio
  );

  return {
    gpuName: gpuName || 'Generic / Unknown GPU',
    hasTensorCoreGpu: isRtx,
    hasAmdRx: isAmdRx,
    hasIntelGpu: isIntel,
    hasVendorDriver,
    gpuHardware: hw,
    options
  };
}

/**
 * Pure helper: convert measured room noise-floor & voice peak RMS into a recommended
 * Discord manual Input Sensitivity threshold (dB).
 */
function recommendDiscordSensitivityDb(noiseFloorDb = -65, speechPeakDb = -18) {
  const floor = Math.max(-90, Math.min(-20, Number(noiseFloorDb) || -65));
  const speech = Math.max(floor + 6, Math.min(0, Number(speechPeakDb) || -18));
  const margin = Math.max(6, Math.min(12, Math.round((speech - floor) * 0.28)));
  const recommendedDb = Math.max(-75, Math.min(-15, Math.round(floor + margin)));
  let noiseRating = 'Quiet room';
  if (floor >= -42) noiseRating = 'Loud background (fan / keyboard / AC)';
  else if (floor >= -55) noiseRating = 'Moderate background noise';
  return {
    noiseFloorDb: Math.round(floor),
    speechPeakDb: Math.round(speech),
    recommendedDb,
    noiseRating,
    advice: `Set Discord Input Sensitivity to ${recommendedDb} dB (about ${margin} dB above your room floor of ${Math.round(floor)} dB).`
  };
}

const VOICEMEETER_EXE_CANDIDATES = Object.freeze([
  'voicemeeter8.exe',
  'voicemeeterpro.exe',
  'voicemeeter.exe',
  'voicemeeter8x64.exe',
  'voicemeeterpro_x64.exe',
  'voicemeeter_x64.exe'
]);

const VOICEMEETER_PROCESS_RE = /^voicemeeter(?:pro|8)?(?:_?x64)?(?:\.exe)?$/i;

function findVoicemeeterExePath(env = process.env, fsMod = fs) {
  const pf = env.ProgramFiles || 'C:\\Program Files';
  const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const dirs = [
    path.join(pf, 'VB', 'Voicemeeter'),
    path.join(pf86, 'VB', 'Voicemeeter')
  ];
  for (const dir of dirs) {
    for (const exe of VOICEMEETER_EXE_CANDIDATES) {
      const candidate = path.join(dir, exe);
      try {
        if (fsMod.existsSync(candidate)) return candidate;
      } catch {}
    }
  }
  return '';
}

function detectInstalledAudioCompanions(env = process.env, fsMod = fs) {
  const pf = env.ProgramFiles || 'C:\\Program Files';
  const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const exists = (p) => {
    try { return Boolean(p && fsMod.existsSync(p)); } catch { return false; }
  };
  const vbCableInstalledOnDisk =
    exists(path.join(pf, 'VB', 'CABLE', 'VBCABLE_ControlPanel.exe')) ||
    exists(path.join(pf86, 'VB', 'CABLE', 'VBCABLE_ControlPanel.exe'));
  const voicemeeterInstalledOnDisk = Boolean(findVoicemeeterExePath(env, fsMod));
  return {
    nvidiaBroadcast: exists(path.join(pf, 'NVIDIA Corporation', 'NVIDIA Broadcast', 'NVIDIA Broadcast.exe')),
    amdNoiseSuppression: exists(path.join(pf, 'AMD', 'CNext', 'CNext', 'RadeonSoftware.exe')),
    intelAiAudio:
      exists(path.join(pf, 'Intel', 'Intel Audio', 'IntelAudioService.exe')) ||
      exists(path.join(pf, 'Intel', 'Arc Control', 'ArcControl.exe')) ||
      exists(path.join(pf, 'Intel', 'Intel Graphics Software', 'IntelGraphicsSoftware.exe')),
    vbCableInstalledOnDisk,
    voicemeeterInstalledOnDisk,
    vbCable: vbCableInstalledOnDisk || voicemeeterInstalledOnDisk
  };
}

async function detectVoicemeeterRunning(deps = {}) {
  if (typeof deps.detectVoicemeeterRunning === 'function') {
    return Boolean(await deps.detectVoicemeeterRunning());
  }
  if (typeof deps.listProcesses === 'function') {
    try {
      const raw = await deps.listProcesses();
      const names = Array.isArray(raw)
        ? raw.map((item) => String(item || '').trim())
        : String(raw || '').split(/\r?\n/).map((line) => {
            const trimmed = line.trim();
            const m = trimmed.match(/^"([^"]+)"/);
            return m ? m[1].trim() : trimmed.split(',')[0].trim();
          });
      return names.some((name) => name && VOICEMEETER_PROCESS_RE.test(name));
    } catch {
      return false;
    }
  }
  if (process.platform !== 'win32') return false;
  try {
    const tasklistExe = resolveSystemBinary('tasklist.exe');
    const { stdout } = await execFileAsync(tasklistExe, ['/FO', 'CSV', '/NH'], { timeout: 3000, windowsHide: true });
    const lines = String(stdout || '').split(/\r?\n/);
    for (const line of lines) {
      const m = line.trim().match(/^"([^"]+)"/);
      if (m && VOICEMEETER_PROCESS_RE.test(m[1].trim())) return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function launchVoicemeeter(deps = {}) {
  const spawnFn = deps.spawn || spawn;
  if (process.platform !== 'win32' && !deps.spawn) {
    return { ok: false, error: 'Voicemeeter launch is only supported on Windows.' };
  }
  const exePath = findVoicemeeterExePath(deps.env || process.env, deps.fs || fs);
  if (!exePath) {
    return { ok: false, error: 'Voicemeeter executable not found in Program Files.' };
  }
  try {
    const child = spawnFn(exePath, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    if (child && typeof child.on === 'function') {
      child.on('error', () => {});
    }
    if (child && typeof child.unref === 'function') {
      child.unref();
    }
    return { ok: true, error: '' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not launch Voicemeeter.' };
  }
}

async function queryRegString(key, valueName) {
  const regExe = resolveSystemBinary('reg.exe');
  const { stdout } = await execFileAsync(regExe, ['query', key, '/v', valueName], { timeout: 2500, windowsHide: true });
  const m = String(stdout || '').match(/REG_SZ\s+(.+)/i);
  return m ? m[1].trim() : '';
}

async function readMicPrivacyStatus(deps = {}) {
  if (typeof deps.readMicPrivacy === 'function') {
    return deps.readMicPrivacy();
  }
  if (process.platform !== 'win32') {
    return {
      status: 'unknown',
      appAccess: 'unknown',
      desktopAppAccess: 'unknown',
      label: 'Check in Privacy Settings',
      detail: 'Windows microphone consent store is only readable on Windows.',
      msSettingsUri: 'ms-settings:privacy-microphone'
    };
  }
  try {
    let appVal = '';
    let desktopVal = '';
    try { appVal = (await queryRegString(MIC_CONSENT_KEY, 'Value')).toLowerCase(); } catch {}
    try { desktopVal = (await queryRegString(MIC_NONPACKAGED_KEY, 'Value')).toLowerCase(); } catch {}

    const appAccess = appVal === 'allow' || appVal === 'deny' ? appVal : 'unknown';
    const desktopAppAccess = desktopVal === 'allow' || desktopVal === 'deny' ? desktopVal : 'unknown';
    let status = 'unknown';
    let label = 'Check in Privacy Settings';
    let detail = 'Confirm desktop apps (Discord & this suite) are allowed to access your microphone.';

    if (appAccess === 'deny' || desktopAppAccess === 'deny') {
      status = 'deny';
      label = desktopAppAccess === 'deny' ? 'Blocked for desktop apps' : 'Blocked globally';
      detail = 'Windows is blocking microphone access. Enable access in Privacy Settings so Discord and the Voice Studio can hear your mic.';
    } else if (appAccess === 'allow' && desktopAppAccess === 'allow') {
      status = 'allow';
      label = 'Allowed (Apps & Desktop)';
      detail = 'Windows permits desktop apps like Discord and the Voice Input Studio to access your microphone.';
    } else if (appAccess === 'allow') {
      status = 'allow';
      label = 'Allowed';
      detail = 'Global microphone access is enabled; verify "Let desktop apps access your microphone" if Discord stays muted.';
    }

    return { status, appAccess, desktopAppAccess, label, detail, msSettingsUri: 'ms-settings:privacy-microphone' };
  } catch {
    return {
      status: 'unknown',
      appAccess: 'unknown',
      desktopAppAccess: 'unknown',
      label: 'Check in Privacy Settings',
      detail: 'Could not read Windows microphone consent settings.',
      msSettingsUri: 'ms-settings:privacy-microphone'
    };
  }
}

async function readDefaultMicDevice(deps = {}) {
  if (typeof deps.readDefaultMic === 'function') {
    return deps.readDefaultMic();
  }
  if (process.platform !== 'win32') {
    return {
      name: 'Unavailable outside Windows',
      sampleRateHz: null,
      source: 'none'
    };
  }
  try {
    const psExe = resolveSystemBinary('powershell.exe');
    const cmd = "$d = Get-CimInstance Win32_SoundDevice -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'OK' -and ($_.Name -match 'Mic|Microphone|Audio|Headset|USB|Realtek|Blue|Yeti|HyperX|Razer|Elgato|Shure|Focusrite|Rode') } | Select-Object -First 1 -ExpandProperty Name; if ($d) { $d }";
    const { stdout } = await execFileAsync(psExe, ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 3500, windowsHide: true });
    const name = String(stdout || '').trim().split(/\r?\n/)[0]?.trim() || '';
    return {
      name: name || 'Check Windows Sound Settings',
      sampleRateHz: null,
      source: name ? 'win32_sounddevice' : 'none'
    };
  } catch {
    return {
      name: 'Check Windows Sound Settings',
      sampleRateHz: null,
      source: 'none'
    };
  }
}

async function readDuckingPreference(deps = {}) {
  if (typeof deps.readDuckingReg === 'function') {
    return deps.readDuckingReg();
  }
  if (process.platform !== 'win32') {
    return { supported: true, value: DEFAULT_WINDOWS_DUCKING, isDefault: true, label: DUCKING_LABELS[DEFAULT_WINDOWS_DUCKING] };
  }
  try {
    const regExe = resolveSystemBinary('reg.exe');
    const { stdout } = await execFileAsync(regExe, ['query', DUCKING_REG_KEY, '/v', DUCKING_REG_VALUE], { timeout: 3000, windowsHide: true });
    const m = String(stdout || '').match(/REG_DWORD\s+0x([0-9a-f]+)/i);
    if (m) {
      const val = parseInt(m[1], 16);
      if (val >= 0 && val <= 3) {
        return { supported: true, value: val, isDefault: val === DEFAULT_WINDOWS_DUCKING, label: DUCKING_LABELS[val] };
      }
    }
    return { supported: true, value: DEFAULT_WINDOWS_DUCKING, isDefault: true, label: DUCKING_LABELS[DEFAULT_WINDOWS_DUCKING] };
  } catch {
    return { supported: true, value: DEFAULT_WINDOWS_DUCKING, isDefault: true, label: DUCKING_LABELS[DEFAULT_WINDOWS_DUCKING] };
  }
}

async function writeDuckingPreference(value, deps = {}) {
  const target = Math.round(Number(value));
  if (!Number.isFinite(target) || target < 0 || target > 3) {
    return { ok: false, error: 'Ducking preference must be 0, 1, 2, or 3.' };
  }
  if (typeof deps.writeDuckingReg === 'function') {
    await deps.writeDuckingReg(target);
    return { ok: true, value: target };
  }
  if (process.platform !== 'win32') {
    return { ok: true, value: target, simulated: true };
  }
  try {
    const regExe = resolveSystemBinary('reg.exe');
    await execFileAsync(regExe, ['add', DUCKING_REG_KEY, '/v', DUCKING_REG_VALUE, '/t', 'REG_DWORD', '/d', String(target), '/f'], { timeout: 4000, windowsHide: true });
    return { ok: true, value: target };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not update Windows communications ducking.' };
  }
}

function classifyWindowsEndpointNames(rawNames = []) {
  const seen = new Set();
  const all = [];
  for (const item of rawNames) {
    const name = String(item || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    all.push(name);
  }
  all.sort((a, b) => a.localeCompare(b));

  const inputs = [];
  const outputs = [];
  for (const name of all) {
    const lower = name.toLowerCase();
    const isExplicitInput = /\b(voicemeeter\s+out|cable\s+output|line\s+in|microphone|stereo\s+mix|nvidia\s+broadcast|rtx\s+voice|amd\s+streaming\s+audio)\b/i.test(lower);
    const isExplicitOutput = /\b(voicemeeter\s+(?:aux\s+)?input|cable\s+input|speakers|headphones|digital\s+audio|spdif|hdmi)\b/i.test(lower);
    if (isExplicitInput && !isExplicitOutput) {
      inputs.push(name);
    } else if (isExplicitOutput && !isExplicitInput) {
      outputs.push(name);
    } else if (/\bmic\b/i.test(lower)) {
      inputs.push(name);
    } else {
      outputs.push(name);
    }
  }
  return { inputs, outputs, all };
}

async function readWindowsAudioEndpoints(deps = {}) {
  if (typeof deps.readWindowsEndpoints === 'function') {
    return deps.readWindowsEndpoints();
  }
  if (process.platform !== 'win32') {
    return { inputs: [], outputs: [], all: [] };
  }
  try {
    const psExe = resolveSystemBinary('powershell.exe');
    const cmd = "Get-PnpDevice -Class AudioEndpoint -Status OK -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FriendlyName";
    const { stdout } = await execFileAsync(psExe, ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 3500, windowsHide: true });
    const lines = String(stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return classifyWindowsEndpointNames(lines);
  } catch {
    return { inputs: [], outputs: [], all: [] };
  }
}

async function getAudioStatus(deps = {}) {
  const ledgerMod = deps.ledger || configLedger;
  const [ducking, micPrivacy, defaultMic, windowsEndpoints, voicemeeterRunning] = await Promise.all([
    readDuckingPreference(deps),
    readMicPrivacyStatus(deps),
    readDefaultMicDevice(deps),
    readWindowsAudioEndpoints(deps),
    detectVoicemeeterRunning(deps)
  ]);
  const ledger = ledgerMod.readLedger(deps.userDataPath);
  const duckEntry = (ledger.entries || []).find((e) => e.id === DUCKING_LEDGER_ID);
  const companions = detectInstalledAudioCompanions(deps.env || process.env, deps.fs || fs);
  const voicemeeterExePath = findVoicemeeterExePath(deps.env || process.env, deps.fs || fs);
  const gpuInfo = Object.prototype.hasOwnProperty.call(deps, 'gpuInfo') ? deps.gpuInfo : null;
  const guidance = buildVoiceCompanionGuidance(gpuInfo, companions);

  const micChecks = [
    {
      id: 'comms_ducking',
      title: 'Windows Communications Ducking',
      status: ducking.value === 3 ? 'optimal' : 'needs_attention',
      currentLabel: DUCKING_LABELS[ducking.value] || DUCKING_LABELS[DEFAULT_WINDOWS_DUCKING],
      targetLabel: DUCKING_LABELS[3],
      detail: 'Prevents Windows from suddenly lowering game, music, or browser volume when joining Discord voice.'
    },
    {
      id: 'mic_privacy',
      title: 'Windows Microphone Privacy Access',
      status: micPrivacy.status === 'allow' ? 'optimal' : micPrivacy.status === 'deny' ? 'needs_attention' : 'advisory',
      currentLabel: micPrivacy.label,
      targetLabel: 'Allowed (Apps & Desktop)',
      detail: micPrivacy.detail,
      msSettingsUri: micPrivacy.msSettingsUri
    },
    {
      id: 'sample_rate_48khz',
      title: 'Default Mic & Sample Rate (48 kHz Recommended)',
      status: 'advisory',
      currentLabel: defaultMic.sampleRateHz ? `${defaultMic.name} · ${defaultMic.sampleRateHz} Hz` : defaultMic.name,
      targetLabel: '24-bit / 48000 Hz',
      detail: 'Discord encodes voice at 48 kHz (Opus). Matching 48 kHz in Windows Sound avoids resampling jitter.',
      msSettingsUri: 'ms-settings:sound'
    },
    {
      id: 'exclusive_mode',
      title: 'Exclusive Mode & Mic Level Sanity',
      status: 'advisory',
      currentLabel: 'Review Properties',
      targetLabel: '80–95% input, Boost 0 dB',
      detail: 'Keep mic boost at 0 dB if possible to avoid amplifying hiss before noise suppression runs.',
      msSettingsUri: 'ms-settings:sound'
    }
  ];

  return {
    ok: true,
    defaultDuckingValue: DEFAULT_WINDOWS_DUCKING,
    ducking: {
      value: ducking.value,
      label: DUCKING_LABELS[ducking.value] || DUCKING_LABELS[DEFAULT_WINDOWS_DUCKING],
      isOptimal: ducking.value === 3,
      isWindowsDefault: ducking.value === DEFAULT_WINDOWS_DUCKING,
      ledger: {
        id: DUCKING_LEDGER_ID,
        hasBaseline: Boolean(duckEntry),
        status: duckEntry?.status || 'none',
        canRevert: Boolean(duckEntry && duckEntry.status === 'modified'),
        originalValue: duckEntry?.originalState?.value ?? null
      }
    },
    micPrivacy,
    defaultMic,
    windowsEndpoints,
    voicemeeterRunning: Boolean(voicemeeterRunning),
    voicemeeterExePath,
    micChecks,
    troubleshooting: VOICE_TROUBLESHOOTING_CHECKLIST,
    guidance
  };
}

async function setCommunicationsDucking(value, deps = {}) {
  const ledgerMod = deps.ledger || configLedger;
  const target = Math.round(Number(value));
  if (!Number.isFinite(target) || target < 0 || target > 3) {
    return { ok: false, error: 'Ducking value must be between 0 and 3.' };
  }
  const current = await readDuckingPreference(deps);
  const res = await writeDuckingPreference(target, deps);
  if (!res.ok) return res;

  if (!deps.skipLedger) {
    await ledgerMod.recordSuiteChange({
      id: DUCKING_LEDGER_ID,
      kind: AUDIO_LEDGER_KIND,
      target: 'comms_ducking',
      label: 'Windows Communications Ducking',
      category: 'Discord & Audio',
      originalState: { key: 'comms_ducking', value: current.value },
      currentState: { key: 'comms_ducking', value: target },
      reversible: true
    }, deps.userDataPath);
  }

  return { ok: true, value: target, previousValue: current.value, label: DUCKING_LABELS[target] };
}

async function revertAudioSetting(entry, deps = {}) {
  const origVal = entry?.originalState?.value;
  if (!Number.isFinite(Number(origVal))) {
    return { success: false, error: 'Missing original audio baseline.' };
  }
  const res = await writeDuckingPreference(Number(origVal), deps);
  return { success: Boolean(res.ok), error: res.error || '', value: Number(origVal) };
}

module.exports = {
  AUDIO_LEDGER_KIND,
  DUCKING_LEDGER_ID,
  DUCKING_LABELS,
  DEFAULT_WINDOWS_DUCKING,
  VOICE_TROUBLESHOOTING_CHECKLIST,
  classifyGpuHardware,
  buildVoiceCompanionGuidance,
  recommendDiscordSensitivityDb,
  findVoicemeeterExePath,
  detectInstalledAudioCompanions,
  detectVoicemeeterRunning,
  launchVoicemeeter,
  readMicPrivacyStatus,
  classifyWindowsEndpointNames,
  readWindowsAudioEndpoints,
  readDefaultMicDevice,
  getAudioStatus,
  setCommunicationsDucking,
  revertAudioSetting
};
