/**
 * Honest Voice Studio Routing & Engine Telemetry Helpers (100% user-mode & anti-cheat safe).
 *
 * Live engine priority (never reports an engine that isn't actually processing live audio):
 *  1. NVIDIA Broadcast / RTX Voice (auto-detected & auto-selected first)
 *  2. AMD Noise Suppression / AMD Streaming Audio (auto-detected & auto-selected second)
 *  3. Bundled RNNoise WASM AudioWorklet + WASAPI Loopback Reference AEC (<= 1% CPU)
 *  4. Transparent DSP (Gain + single soft-knee true-peak limiter only)
 *
 * NOTE: The previously unused 3-sample RMS `VOICE_DSP_WGSL` shader has been retired so every
 * status badge strictly reflects the real live processing path.
 */

import { softKneeGainSample, SOFT_KNEE_START, TRUE_PEAK_CEILING } from './suppressorEngine.mjs';
import { isVirtualCableLabel } from './voiceDspMath.mjs';

export const NVIDIA_MIC_RE = /\b(nvidia broadcast|rtx voice)\b/i;
export const AMD_MIC_RE = /\b(amd noise suppression|amd streaming audio)\b/i;
export const INTEL_MIC_RE = /\b(intel.*(?:audio|smart sound|openvino))\b/i;

export const MIN_GAIN_DB = -12;
export const MAX_GAIN_DB = 18;

export const VOICEMEETER_WINGET_ID = 'VB-Audio.Voicemeeter';
export const VOICEMEETER_CATALOG_ID = 'voicemeeter';
export const VB_CABLE_OFFICIAL_URL = 'https://vb-audio.com/Cable/';

export const ENGINE_MODE_OPTIONS = Object.freeze([
  { id: 'auto', label: 'Auto', desc: 'GPU vendor driver first, otherwise ultra-lean RNNoise WASM + Loopback AEC (<= 1% CPU)' },
  { id: 'rnnoise_wasm', label: 'RNNoise WASM', desc: 'Phase-aligned 48 kHz neural noise suppression + Loopback AEC (offline bundled)' },
  { id: 'gpu_driver', label: 'GPU Driver', desc: 'NVIDIA Broadcast or AMD Noise Suppression virtual mic only' },
  { id: 'transparent', label: 'Transparent', desc: 'Original untouched voice — Gain + single true-peak limiter only' }
]);

export function clampManualGainDb(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(MIN_GAIN_DB, Math.min(MAX_GAIN_DB, n));
  return Math.round(clamped * 2) / 2;
}

export function applyManualGainSoftKnee(sample, gainDb = 0) {
  const db = clampManualGainDb(gainDb, 0);
  const linearGain = Math.pow(10, db / 20);
  return softKneeGainSample(Number(sample) || 0, linearGain, TRUE_PEAK_CEILING, SOFT_KNEE_START);
}

export function classifyInputMicVendor(label = '') {
  const s = String(label || '');
  if (NVIDIA_MIC_RE.test(s)) return 'nvidia_broadcast';
  if (AMD_MIC_RE.test(s)) return 'amd_noise_suppression';
  if (INTEL_MIC_RE.test(s)) return 'intel_ai_audio';
  return 'hardware';
}

/**
 * Sorts audio input devices with NVIDIA Broadcast first, AMD Noise Suppression second,
 * Intel GPU audio third, and standard hardware microphones after.
 */
export function sortInputDevicesByPriority(inputDevices = []) {
  const rank = {
    nvidia_broadcast: 0,
    amd_noise_suppression: 1,
    intel_ai_audio: 2,
    hardware: 3
  };
  const isAlias = (id) => id === 'default' || id === 'communications';
  return (Array.isArray(inputDevices) ? inputDevices : [])
    .filter((d) => d && typeof d === 'object')
    .map((d, idx) => ({ device: d, vendor: classifyInputMicVendor(d.label), alias: isAlias(d.deviceId) ? 1 : 0, idx }))
    .sort((a, b) => (rank[a.vendor] - rank[b.vendor]) || (a.alias - b.alias) || (a.idx - b.idx))
    .map((item) => {
      const d = item.device;
      return {
        deviceId: d.deviceId ?? '',
        kind: d.kind ?? 'audioinput',
        label: d.label ?? '',
        groupId: d.groupId ?? '',
        vendorPriority: item.vendor
      };
    });
}

/**
 * Decides whether a detected vendor GPU mic (NVIDIA Broadcast -> AMD Noise Suppression)
 * should be auto-selected on this scan.
 * - Always picks NVIDIA Broadcast first, then AMD Noise Suppression when not manually overridden.
 * - When a vendor GPU mic newly appears (e.g. startup before session override, or user launches
 *   Broadcast / Adrenalin mid-session), auto-selects it and clears manualMicOverride.
 * - Respects an explicit in-session manual switch to a hardware mic while the same vendor mic
 *   was already present and seen in `seenVendorMicIds`.
 */
export function resolveAutoPickVendorMic({
  prioritizedMics = [],
  seenVendorMicIds = new Set(),
  manualMicOverride = false,
  selectedDeviceId = ''
} = {}) {
  const list = Array.isArray(prioritizedMics) ? prioritizedMics : [];
  const seen = seenVendorMicIds instanceof Set ? seenVendorMicIds : new Set();
  const bestVendorMic = list.find(
    (d) => d && (d.vendorPriority === 'nvidia_broadcast' || d.vendorPriority === 'amd_noise_suppression')
  ) || null;
  const currentVendorIds = new Set(
    list
      .filter((d) => d && d.deviceId && (d.vendorPriority === 'nvidia_broadcast' || d.vendorPriority === 'amd_noise_suppression'))
      .map((d) => d.deviceId)
  );
  if (!bestVendorMic || !bestVendorMic.deviceId) {
    return { pick: null, clearOverride: false, newlyAppeared: false, currentVendorIds };
  }
  const newlyAppeared = !seen.has(bestVendorMic.deviceId);
  const shouldPick = (!manualMicOverride || newlyAppeared) && selectedDeviceId !== bestVendorMic.deviceId;
  return {
    pick: shouldPick ? bestVendorMic : null,
    clearOverride: shouldPick && manualMicOverride,
    newlyAppeared,
    currentVendorIds
  };
}

/**
 * Resolves the active Auto Voice Studio route using strict vendor-first priority:
 *  1. NVIDIA Broadcast / RTX Voice
 *  2. AMD Noise Suppression / AMD Streaming Audio
 *  3. WebGPU Compute Auto Studio (+ virtual audio bridge status)
 *  4. Honest WebGPU Unavailable (keeps lightweight shaping + Gain live)
 */
export function stripChromiumDevicePrefix(label) {
  return String(label || '')
    .trim()
    .replace(/^(?:default|communications)\s*-\s*/i, '')
    .trim();
}

export function isVirtualLoopbackMicLabel(label) {
  const s = stripChromiumDevicePrefix(label);
  if (!s || NVIDIA_MIC_RE.test(s) || AMD_MIC_RE.test(s)) return false;
  return /\b(voicemeeter\s+out|cable\s+output|virtual\s+audio\s+cable|hi-fi\s+cable\s+output|stereo\s+mix|what\s+u\s+hear|wave\s+out\s+mix|wasapi\s+loopback|desktop\s+audio|pc\s+audio)\b/i.test(s);
}

/**
 * Flags digital leak risks where Discord/YouTube audio can bypass acoustic AEC directly into the mic.
 */
export function detectDigitalLeakRisks({ selectedMicLabel = '', inputDevices = [], voicemeeterRunning = false } = {}) {
  const risks = [];
  const mic = stripChromiumDevicePrefix(selectedMicLabel);
  if (mic && /\b(stereo\s+mix|what\s+u\s+hear|wave\s+out\s+mix|desktop\s+audio|pc\s+audio)\b/i.test(mic)) {
    risks.push({
      id: 'stereo_mix_selected',
      severity: 'critical',
      title: 'System audio loopback selected as mic',
      detail: `"${mic}" sends ALL Discord & YouTube playback directly into your mic. Switch Input Mic to your real physical headset/USB mic.`
    });
  } else if (mic && /\b(voicemeeter\s+out|cable\s+output)\b/i.test(mic)) {
    risks.push({
      id: 'virtual_loopback_selected',
      severity: 'warning',
      title: 'Virtual loopback selected as mic',
      detail: `"${mic}" can carry desktop/Discord audio digitally. Pick your physical microphone directly in Voice Studio.`
    });
  } else if (mic && (NVIDIA_MIC_RE.test(mic) || AMD_MIC_RE.test(mic))) {
    risks.push({
      id: 'vendor_output_as_input',
      severity: 'warning',
      title: 'GPU virtual mic selected as input',
      detail: `"${mic}" is already processed output. Select it in Discord directly and keep Voice Studio on your physical mic to avoid double processing or echo.`
    });
  }
  const hasStereoMix = (Array.isArray(inputDevices) ? inputDevices : []).some((d) =>
    /\b(stereo\s+mix|what\s+u\s+hear|wave\s+out\s+mix)\b/i.test(String(d?.label || ''))
  );
  if (hasStereoMix && !risks.some((r) => r.id === 'stereo_mix_selected')) {
    risks.push({
      id: 'stereo_mix_present',
      severity: 'info',
      title: 'Stereo Mix detected (auto-hidden)',
      detail: 'Stereo Mix is hidden from the Input Mic picker so YouTube/Discord audio cannot accidentally route into your mic.'
    });
  }
  if (voicemeeterRunning) {
    risks.push({
      id: 'voicemeeter_b1_hint',
      severity: 'info',
      title: 'Voicemeeter running — check B1 buttons',
      detail: 'Make sure B1 is OFF on your Voicemeeter Desktop/VAIO strip so Discord & YouTube never bleed digitally into Voicemeeter Out B1.'
    });
  }
  return risks;
}

export function isValidVirtualBridgeOutputLabel(label) {
  const s = stripChromiumDevicePrefix(label).toLowerCase();
  if (!s) return false;
  // Never treat NVIDIA Broadcast / AMD Streaming Audio endpoints as virtual bridge outputs.
  if (NVIDIA_MIC_RE.test(s) || AMD_MIC_RE.test(s)) return false;
  // Exclude Voicemeeter hardware strip channels (In 1..5) — those are NOT the main VAIO bridge bus.
  if (/\bvoicemeeter\s+in\s+\d+\b/.test(s)) return false;
  return /\b(cable\s+input|voicemeeter\s+(?:aux\s+|vaio3\s+)?input|hi-fi\s+cable\s+input)\b/.test(s);
}

export function getDiscordPairForBridgeOutput(label) {
  const clean = stripChromiumDevicePrefix(label);
  const s = clean.toLowerCase();
  if (/\bcable\s+input\b/.test(s)) return clean.replace(/\binput\b/i, 'Output');
  if (/\bhi-fi\s+cable\s+input\b/.test(s)) return clean.replace(/\binput\b/i, 'Output');
  if (/\bvoicemeeter\s+aux\s+input\b/.test(s)) return 'Voicemeeter Out B2 (VB-Audio Voicemeeter AUX VAIO)';
  if (/\bvoicemeeter\s+vaio3\s+input\b/.test(s)) return 'Voicemeeter Out B3 (VB-Audio Voicemeeter VAIO3)';
  if (/\bvoicemeeter\s+input\b/.test(s)) return 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)';
  return '';
}

/**
 * Returns a clean, deduplicated list of output devices for the Virtual Bridge Output dropdown.
 * When any real virtual bridge input (CABLE Input / Voicemeeter Input) exists, excludes random
 * headphones, monitors (HDMI/DP), 'Default -'/'Communications -' aliases, and Voicemeeter In 1..5.
 */
export function getCleanVirtualBridgeOutputs(outputDevices = []) {
  const raw = Array.isArray(outputDevices) ? outputDevices.filter((o) => o && typeof o === 'object') : [];
  const bridgeOnly = raw.filter((o) => isValidVirtualBridgeOutputLabel(o.label));
  const pool = bridgeOnly.length > 0 ? bridgeOnly : raw;
  const isAlias = (id) => id === 'default' || id === 'communications';

  const deduped = [];
  const seen = new Map();
  for (const d of pool) {
    const clean = stripChromiumDevicePrefix(d.label);
    const key = clean.toLowerCase();
    const item = {
      deviceId: d.deviceId ?? '',
      kind: d.kind ?? 'audiooutput',
      label: d.label ?? '',
      groupId: d.groupId ?? '',
      displayLabel: clean || d.label || 'Audio Output',
      isBridge: isValidVirtualBridgeOutputLabel(d.label),
      discordPair: getDiscordPairForBridgeOutput(d.label)
    };
    if (!key) {
      deduped.push(item);
      continue;
    }
    if (!seen.has(key)) {
      seen.set(key, deduped.length);
      deduped.push(item);
    } else if (!isAlias(item.deviceId)) {
      const idx = seen.get(key);
      if (isAlias(deduped[idx]?.deviceId)) deduped[idx] = item;
    }
  }

  const rank = (item) => {
    const s = item.displayLabel.toLowerCase();
    if (/cable\s+input/.test(s) && !/aux/.test(s)) return 1;
    if (/voicemeeter\s+input/.test(s) && !/aux|vaio3/.test(s)) return 2;
    if (/voicemeeter\s+aux\s+input/.test(s)) return 3;
    if (/voicemeeter\s+vaio3\s+input/.test(s)) return 4;
    if (/hi-fi\s+cable\s+input/.test(s)) return 5;
    return 10;
  };
  return deduped.sort((a, b) => (rank(a) - rank(b)) || a.displayLabel.localeCompare(b.displayLabel));
}

export function pickPreferredBridgeOutput(outputDevices = []) {
  const clean = getCleanVirtualBridgeOutputs(outputDevices);
  const firstBridge = clean.find((o) => o.isBridge);
  if (firstBridge) return firstBridge;
  const outs = Array.isArray(outputDevices) ? outputDevices.filter((o) => o && isVirtualCableLabel(o.label)) : [];
  return outs[0] || null;
}

/**
 * Returns real physical Headphones / Speakers outputs strictly excluding ALL virtual audio
 * cables (CABLE Input, Voicemeeter Input/AUX/VAIO3/In 1..5, Hi-Fi Cable Input) so Hear Raw /
 * Hear Cleaned monitoring can never loop mic voice back into Discord.
 */
export function getCleanMonitorOutputs(outputDevices = []) {
  const raw = Array.isArray(outputDevices) ? outputDevices.filter((o) => o && typeof o === 'object') : [];
  const isAlias = (id) => id === 'default' || id === 'communications';
  const deduped = [];
  const seen = new Map();
  for (const d of raw) {
    if (isAlias(d.deviceId)) continue;
    const clean = stripChromiumDevicePrefix(d.label);
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (
      isValidVirtualBridgeOutputLabel(clean)
      || isVirtualCableLabel(clean)
      || /\bvoicemeeter\b/i.test(lower)
      || NVIDIA_MIC_RE.test(clean)
      || AMD_MIC_RE.test(clean)
    ) {
      continue;
    }
    const item = {
      deviceId: d.deviceId ?? '',
      kind: d.kind ?? 'audiooutput',
      label: d.label ?? '',
      displayLabel: clean
    };
    if (!seen.has(lower)) {
      seen.set(lower, deduped.length);
      deduped.push(item);
    }
  }
  const rank = (item) => {
    const s = item.displayLabel.toLowerCase();
    if (/\b(headphone|headset|earphone|airpods|buds)\b/.test(s)) return 1;
    if (/\bspeaker\b/.test(s)) return 2;
    return 5;
  };
  return deduped.sort((a, b) => (rank(a) - rank(b)) || a.displayLabel.localeCompare(b.displayLabel));
}

export function pickPreferredMonitorOutput(outputDevices = []) {
  const list = getCleanMonitorOutputs(outputDevices);
  return list[0] || null;
}

export function pickPreferredDiscordBridgeMic(inputDevices = [], outputDevices = [], windowsEndpointInputs = []) {
  const candidates = [];
  const seen = new Set();
  const push = (raw) => {
    const clean = stripChromiumDevicePrefix(raw);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(clean);
  };
  for (const m of (Array.isArray(inputDevices) ? inputDevices : [])) {
    if (m?.label && isVirtualLoopbackMicLabel(m.label)) push(m.label);
  }
  for (const name of (Array.isArray(windowsEndpointInputs) ? windowsEndpointInputs : [])) {
    if (name && isVirtualLoopbackMicLabel(name)) push(name);
  }

  // Exact priority order:
  // 1. VB-CABLE Output (standard single-cable Discord mic)
  // 2. Voicemeeter Out B1 (standard virtual bus B1 — NEVER A1..A5 hardware buses!)
  // 3. Voicemeeter Out B2 / B3
  // 4. Generic Voicemeeter Output (excluding A1..A5)
  const rank = (label) => {
    const s = label.toLowerCase();
    if (/\bcable\s+output\b/.test(s)) return 1;
    if (/\bvoicemeeter\s+out\s+b1\b/.test(s)) return 2;
    if (/\bvoicemeeter\s+out\s+b2\b/.test(s)) return 3;
    if (/\bvoicemeeter\s+out\s+b3\b/.test(s)) return 4;
    if (/\bvoicemeeter\s+out\s+a[1-5]\b/.test(s)) return 90;
    if (/\bvoicemeeter\s+(?:out|output)\b/.test(s)) return 5;
    if (/\bhi-fi\s+cable\s+output\b/.test(s)) return 6;
    return 50;
  };
  const ranked = candidates.sort((a, b) => rank(a) - rank(b));
  if (ranked.length > 0 && rank(ranked[0]) < 90) return ranked[0];

  const prefOut = pickPreferredBridgeOutput(outputDevices);
  if (prefOut?.label) {
    const cleanOut = stripChromiumDevicePrefix(prefOut.label);
    if (/\bcable\s+input\b/i.test(cleanOut)) return cleanOut.replace(/\binput\b/i, 'Output');
    if (/\bvoicemeeter\b/i.test(cleanOut)) return 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)';
  }
  return 'Voicemeeter Out B1 / CABLE Output';
}

export function resolveAutoVoiceRoute({
  inputDevices = [],
  outputDevices = [],
  windowsEndpointInputs = [],
  selectedDeviceId = '',
  manualMicOverride = false,
  engineMode = 'auto',
  rnnoiseActive = false,
  installedOptions = []
} = {}) {
  const mics = Array.isArray(inputDevices) ? inputDevices.filter((d) => d && d.deviceId) : [];
  const outs = Array.isArray(outputDevices) ? outputDevices.filter((o) => o && o.deviceId) : [];

  const isRealHw = (d) => d?.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications';
  const nvidiaMic = mics.find((d) => isRealHw(d) && NVIDIA_MIC_RE.test(String(d.label || '')))
    || mics.find((d) => NVIDIA_MIC_RE.test(String(d.label || '')));
  const amdMic = mics.find((d) => isRealHw(d) && AMD_MIC_RE.test(String(d.label || '')))
    || mics.find((d) => AMD_MIC_RE.test(String(d.label || '')));
  const intelMic = mics.find((d) => isRealHw(d) && INTEL_MIC_RE.test(String(d.label || '')))
    || mics.find((d) => INTEL_MIC_RE.test(String(d.label || '')));
  const virtualBridgeOut = pickPreferredBridgeOutput(outs);
  const virtualBridgeMicName = pickPreferredDiscordBridgeMic(mics, outs, windowsEndpointInputs);

  // Strictly detected bridge & vendor GPU mic modes (no phantom/uninstalled entries)
  const validBridgeOuts = outs.filter((o) => isValidVirtualBridgeOutputLabel(o?.label));
  const vbCableOut = validBridgeOuts.find((o) => !/voicemeeter/i.test(String(o.label || '')) && /\b(cable\s+input|hi-fi\s+cable\s+input|vb-?audio)\b/i.test(String(o.label || ''))) || null;
  const voicemeeterOut = validBridgeOuts.find((o) => /\bvoicemeeter\s+input\b/i.test(String(o.label || '')) && !/aux|vaio3/i.test(String(o.label || '')))
    || validBridgeOuts.find((o) => /voicemeeter/i.test(String(o.label || '')))
    || null;
  const availableBridgeModes = [];
  if (nvidiaMic) {
    const label = stripChromiumDevicePrefix(nvidiaMic.label) || 'Microphone (NVIDIA Broadcast)';
    availableBridgeModes.push({
      id: 'nvidia_broadcast',
      kind: 'gpu_vendor',
      label: 'NVIDIA Broadcast',
      shortLabel: 'NVIDIA GPU',
      desc: 'Hardware Tensor Core denoising — zero virtual cable needed.',
      deviceId: nvidiaMic.deviceId,
      deviceLabel: label,
      discordInputDevice: label
    });
  }
  if (amdMic) {
    const label = stripChromiumDevicePrefix(amdMic.label) || 'AMD Streaming Audio Device';
    availableBridgeModes.push({
      id: 'amd_noise_suppression',
      kind: 'gpu_vendor',
      label: 'AMD Noise Suppression',
      shortLabel: 'AMD GPU',
      desc: 'GPU Compute denoising — zero virtual cable needed.',
      deviceId: amdMic.deviceId,
      deviceLabel: label,
      discordInputDevice: label
    });
  }
  if (intelMic) {
    const label = stripChromiumDevicePrefix(intelMic.label) || 'Intel AI Audio';
    availableBridgeModes.push({
      id: 'intel_ai_audio',
      kind: 'gpu_vendor',
      label: 'Intel AI Audio',
      shortLabel: 'Intel GPU',
      desc: 'Intel GPU-assisted audio endpoint detected locally.',
      deviceId: intelMic.deviceId,
      deviceLabel: label,
      discordInputDevice: label
    });
  }
  if (vbCableOut) {
    const cleanOut = stripChromiumDevicePrefix(vbCableOut.label) || 'CABLE Input';
    const pairMic = getDiscordPairForBridgeOutput(vbCableOut.label) || 'CABLE Output (VB-Audio Virtual Cable)';
    availableBridgeModes.push({
      id: 'vb_cable',
      kind: 'virtual_bridge',
      label: 'VB-CABLE',
      shortLabel: 'VB-CABLE',
      desc: 'Direct wire virtual bridge (zero mixer app required).',
      deviceId: vbCableOut.deviceId,
      deviceLabel: cleanOut,
      discordInputDevice: pairMic
    });
  }
  if (voicemeeterOut) {
    const cleanOut = stripChromiumDevicePrefix(voicemeeterOut.label) || 'Voicemeeter Input';
    const pairMic = getDiscordPairForBridgeOutput(voicemeeterOut.label) || 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)';
    availableBridgeModes.push({
      id: 'voicemeeter',
      kind: 'virtual_bridge',
      label: 'Voicemeeter',
      shortLabel: 'Voicemeeter',
      desc: 'Virtual mixer bridge (requires Voicemeeter running with B1 ON).',
      deviceId: voicemeeterOut.deviceId,
      deviceLabel: cleanOut,
      discordInputDevice: pairMic
    });
  }
  const hasVendorGpuDriver = Boolean(nvidiaMic || amdMic || intelMic);
  const routeMeta = { availableBridgeModes, hasVendorGpuDriver };

  const hasNvidiaInstalled = installedOptions.some((o) => o.id === 'nvidia_broadcast' && o.installed);
  const hasAmdInstalled = installedOptions.some((o) => o.id === 'amd_noise_suppression' && o.installed);

  const selectedMic = mics.find((d) => d.deviceId === selectedDeviceId) || null;
  const selectedVendor = selectedMic ? classifyInputMicVendor(selectedMic.label) : 'hardware';
  const allowVendorAuto = engineMode === 'auto' || engineMode === 'gpu_driver';

  // Priority auto-pick when user has not explicitly forced a non-vendor engine or manual mic
  let autoPickedDevice = null;
  if (allowVendorAuto && !manualMicOverride) {
    if (nvidiaMic) autoPickedDevice = nvidiaMic;
    else if (amdMic) autoPickedDevice = amdMic;
  }

  const effectiveMic = autoPickedDevice || selectedMic;
  const effectiveVendor = effectiveMic ? classifyInputMicVendor(effectiveMic.label) : 'hardware';

  if (allowVendorAuto && (effectiveVendor === 'nvidia_broadcast' || (!manualMicOverride && nvidiaMic))) {
    const micName = stripChromiumDevicePrefix((nvidiaMic || effectiveMic)?.label) || 'Microphone (NVIDIA Broadcast)';
    return {
      ...routeMeta,
      routeId: 'nvidia_broadcast',
      activeEngine: 'gpu_vendor',
      priority: 1,
      vendor: 'nvidia',
      label: 'GPU Vendor Driver · NVIDIA Broadcast',
      shortLabel: 'GPU Vendor Driver',
      badgeTone: 'emerald',
      gpuComputeActive: true,
      needsVirtualBridge: false,
      autoPickedDeviceId: nvidiaMic?.deviceId || '',
      autoPickedDeviceLabel: micName,
      bridgeOutputId: '',
      bridgeOutputLabel: '',
      discordInputDevice: micName,
      discordGuide: `Select "${micName}" as Input Device in Discord → Voice & Video, and keep Discord Krisp Off to prevent double suppression.`,
      summary: 'NVIDIA Broadcast (CUDA / Tensor Cores) is actively processing your mic — zero extra virtual cable required.'
    };
  }

  if (allowVendorAuto && (effectiveVendor === 'amd_noise_suppression' || (!manualMicOverride && amdMic))) {
    const micName = stripChromiumDevicePrefix((amdMic || effectiveMic)?.label) || 'AMD Streaming Audio Device';
    return {
      ...routeMeta,
      routeId: 'amd_noise_suppression',
      activeEngine: 'gpu_vendor',
      priority: 2,
      vendor: 'amd',
      label: 'GPU Vendor Driver · AMD Noise Suppression',
      shortLabel: 'GPU Vendor Driver',
      badgeTone: 'emerald',
      gpuComputeActive: true,
      needsVirtualBridge: false,
      autoPickedDeviceId: amdMic?.deviceId || '',
      autoPickedDeviceLabel: micName,
      bridgeOutputId: '',
      bridgeOutputLabel: '',
      discordInputDevice: micName,
      discordGuide: `Select "${micName}" as Input Device in Discord → Voice & Video, and keep Discord Krisp Off to prevent double suppression.`,
      summary: 'AMD Noise Suppression (GPU Compute) is actively processing your mic — zero extra virtual cable required.'
    };
  }

  const vendorHint = hasNvidiaInstalled
    ? 'NVIDIA Broadcast detected — switch Input Mic to its virtual mic to skip virtual cables.'
    : hasAmdInstalled
      ? 'AMD Noise Suppression detected — switch Input Mic to its virtual mic to skip virtual cables.'
      : '';

  if (engineMode === 'transparent') {
    return {
      ...routeMeta,
      routeId: 'transparent_dsp',
      activeEngine: 'transparent',
      priority: 4,
      vendor: selectedVendor === 'intel_ai_audio' ? 'intel' : 'none',
      label: virtualBridgeOut ? 'Transparent DSP · Gain & Limiter' : 'Transparent DSP · Bridge Needed',
      shortLabel: 'Transparent DSP',
      badgeTone: 'muted',
      gpuComputeActive: false,
      needsVirtualBridge: !virtualBridgeOut,
      autoPickedDeviceId: '',
      autoPickedDeviceLabel: '',
      bridgeOutputId: virtualBridgeOut?.deviceId || '',
      bridgeOutputLabel: virtualBridgeOut?.label || '',
      discordInputDevice: virtualBridgeOut ? virtualBridgeMicName : (selectedMic?.label || 'System Default Microphone'),
      discordGuide: virtualBridgeOut
        ? `Select "${virtualBridgeMicName}" in Discord → Voice & Video. Transparent mode passes your original voice with smooth Gain & −1.0 dBTP limiting only.`
        : 'Install VB-CABLE (direct wire) or Voicemeeter to route your mic to Discord.',
      summary: 'Original untouched voice — zero denoiser or EQ coloring.'
    };
  }

  if (engineMode === 'gpu_driver') {
    return {
      ...routeMeta,
      routeId: 'gpu_driver_missing',
      activeEngine: 'transparent',
      priority: 4,
      vendor: selectedVendor === 'intel_ai_audio' ? 'intel' : 'none',
      label: 'No GPU Mic Driver Active',
      shortLabel: 'No GPU Driver',
      badgeTone: 'amber',
      gpuComputeActive: false,
      needsVirtualBridge: !virtualBridgeOut,
      autoPickedDeviceId: '',
      autoPickedDeviceLabel: '',
      bridgeOutputId: virtualBridgeOut?.deviceId || '',
      bridgeOutputLabel: virtualBridgeOut?.label || '',
      discordInputDevice: virtualBridgeOut ? virtualBridgeMicName : (selectedMic?.label || 'System Default Microphone'),
      discordGuide: 'Start NVIDIA Broadcast or AMD Noise Suppression and select its virtual mic, or switch Engine Mode to Auto / RNNoise WASM.',
      summary: vendorHint || 'No NVIDIA Broadcast or AMD Noise Suppression virtual mic is active right now.'
    };
  }

  if (rnnoiseActive && virtualBridgeOut) {
    return {
      ...routeMeta,
      routeId: 'rnnoise_bridge_ready',
      activeEngine: 'rnnoise_wasm',
      priority: 3,
      vendor: 'wasm',
      label: 'RNNoise WASM · Phase-Aligned 48 kHz',
      shortLabel: 'RNNoise WASM',
      badgeTone: 'accent',
      gpuComputeActive: false,
      needsVirtualBridge: false,
      autoPickedDeviceId: '',
      autoPickedDeviceLabel: '',
      bridgeOutputId: virtualBridgeOut.deviceId,
      bridgeOutputLabel: virtualBridgeOut.label || 'Virtual Cable Input',
      discordInputDevice: virtualBridgeMicName,
      discordGuide: `Select "${virtualBridgeMicName}" as Input Device in Discord → Voice & Video, and keep Discord Krisp Off.`,
      summary: vendorHint || 'Phase-aligned RNNoise WASM AudioWorklet routes your cleaned voice through your virtual audio bridge.'
    };
  }

  if (rnnoiseActive && !virtualBridgeOut) {
    return {
      ...routeMeta,
      routeId: 'rnnoise_needs_bridge',
      activeEngine: 'rnnoise_wasm',
      priority: 3,
      vendor: 'wasm',
      label: 'RNNoise WASM · Bridge Needed',
      shortLabel: 'RNNoise WASM',
      badgeTone: 'amber',
      gpuComputeActive: false,
      needsVirtualBridge: true,
      autoPickedDeviceId: '',
      autoPickedDeviceLabel: '',
      bridgeOutputId: '',
      bridgeOutputLabel: '',
      discordInputDevice: 'CABLE Output / Voicemeeter Out B1',
      discordGuide: 'Install VB-CABLE (recommended direct wire) or VB-Audio Voicemeeter, then re-scan so Discord can pick your cleaned mic.',
      summary: vendorHint || 'Phase-aligned RNNoise WASM is ready. Add a free WHQL-signed virtual audio bridge to send cleaned voice to Discord.'
    };
  }

  return {
    ...routeMeta,
    routeId: 'transparent_dsp',
    activeEngine: 'transparent',
    priority: 4,
    vendor: selectedVendor === 'intel_ai_audio' ? 'intel' : 'none',
    label: virtualBridgeOut ? 'Transparent DSP · Ready' : 'Transparent DSP · Bridge Needed',
    shortLabel: 'Transparent DSP',
    badgeTone: 'muted',
    gpuComputeActive: false,
    needsVirtualBridge: !virtualBridgeOut,
    autoPickedDeviceId: '',
    autoPickedDeviceLabel: '',
    bridgeOutputId: virtualBridgeOut?.deviceId || '',
    bridgeOutputLabel: virtualBridgeOut?.label || '',
    discordInputDevice: virtualBridgeOut ? virtualBridgeMicName : (selectedMic?.label || 'System Default Microphone'),
    discordGuide: virtualBridgeOut
      ? `Select "${virtualBridgeMicName}" in Discord → Voice & Video.`
      : 'Start Auto Studio to initialize RNNoise WASM or add a virtual bridge (VB-CABLE recommended) for Discord.',
    summary: vendorHint || 'Running transparent Gain & single true-peak limiter with zero fake GPU claims.'
  };
}

/**
 * Computes the 6 read-only automatic status badges displayed inside the single-Gain Auto Studio UI.
 */
export function computeAutoStudioStages({
  isActive = false,
  bypassAll = false,
  route = null,
  rnnoiseActive = false,
  humDetectedHz = [],
  leakCancelMode = 'off', // 'loopback' | 'aec' | 'off'
  autoLevelOn = false,
  toneGuardOn = true,
  bridgeActive = false,
  nativeSampleRate = 48000
} = {}) {
  const running = Boolean(isActive && !bypassAll);
  const vendorGpu = route?.routeId === 'nvidia_broadcast' || route?.routeId === 'amd_noise_suppression';
  const denoiserLive = Boolean(vendorGpu || rnnoiseActive);
  const isResampling = Number(nativeSampleRate) > 0 && Math.abs(Number(nativeSampleRate) - 48000) > 50;

  return [
    {
      id: 'noise_removal',
      label: vendorGpu ? 'GPU Denoise' : rnnoiseActive ? 'RNNoise WASM' : 'Noise Removal',
      state: running && denoiserLive ? 'active' : bypassAll && isActive ? 'bypassed' : denoiserLive ? 'ready' : 'unavailable',
      detail: vendorGpu
        ? `Handled by ${route.shortLabel}`
        : rnnoiseActive
          ? 'Ultra-lean phase-aligned 48 kHz RNNoise AudioWorklet (<= 1% CPU)'
          : 'Enable Auto or RNNoise WASM, or select a GPU vendor mic'
    },
    {
      id: 'tone_guard',
      label: isResampling ? `Resample (${(nativeSampleRate / 1000).toFixed(1)}↔48k)` : 'Phase-Aligned Mix',
      state: running && (isResampling || (toneGuardOn && rnnoiseActive)) ? 'active' : bypassAll && isActive ? 'bypassed' : toneGuardOn ? 'ready' : 'off',
      detail: isResampling
        ? `Streaming zero-allocation resampler converting native ${(nativeSampleRate / 1000).toFixed(1)} kHz ↔ 48 kHz studio engine`
        : 'Exact 480-sample dry/wet alignment keeps natural vocal harmonics'
    },
    {
      id: 'hum_guard',
      label: humDetectedHz.length > 0 ? `Hum Cut (${humDetectedHz.join('/')} Hz)` : 'Auto Hum Guard',
      state: running && humDetectedHz.length > 0 ? 'active' : bypassAll && isActive ? 'bypassed' : 'ready',
      detail: humDetectedHz.length > 0
        ? `Detected real electrical hum at ${humDetectedHz.join(', ')} Hz — surgical notch engaged`
        : 'Listening passively — notches stay flat (0 dB) until 50/60/120 Hz hum appears'
    },
    {
      id: 'leak_fix',
      label: leakCancelMode === 'loopback' ? 'Loopback AEC' : 'Echo Cancel',
      state: running && leakCancelMode !== 'off' ? 'active' : bypassAll && isActive ? 'bypassed' : 'off',
      detail: leakCancelMode === 'loopback'
        ? 'WASAPI Loopback Reference AEC cancelling Discord, YouTube & any output device'
        : leakCancelMode === 'aec'
          ? 'Browser Adaptive Echo Cancellation'
          : 'Off — enable Echo Leak Shield to block Discord & YouTube bleed'
    },
    {
      id: 'auto_level',
      label: 'Auto Level',
      state: running && autoLevelOn ? 'active' : bypassAll && isActive ? 'bypassed' : autoLevelOn ? 'ready' : 'off',
      detail: autoLevelOn ? 'Speech-only smooth leveling (±3 dB)' : 'Off — strictly linear manual Gain'
    },
    {
      id: 'discord_bridge',
      label: 'Discord Bridge',
      state: vendorGpu && isActive
        ? 'active'
        : bridgeActive && isActive
          ? 'active'
          : route?.needsVirtualBridge
            ? 'needs_bridge'
            : 'ready',
      detail: vendorGpu
        ? `Direct GPU mic (${route.discordInputDevice})`
        : bridgeActive
          ? `Streaming to ${route?.bridgeOutputLabel || 'Virtual Cable'}`
          : route?.needsVirtualBridge
            ? 'Add VB-CABLE (recommended) or Voicemeeter'
            : `Ready (${route?.bridgeOutputLabel || 'Bridge detected'})`
    }
  ];
}

/**
 * Pure one-click Discord Voice Readiness Validator.
 * Strictly privacy-safe & anti-cheat safe: NEVER reads Discord Local Storage/tokens/cookies.
 * Inspects real Discord settings.json flags (HARDWARE_ACCELERATION, OPENH264_ENABLED),
 * live enumerated virtual audio devices, bridge stream state, 48 kHz sample rate,
 * Windows mic privacy, and explicit user binding confirmation for Discord's encrypted voice store.
 */
export function validateDiscordVoiceReadiness({
  discordScan = null,
  audioStatus = null,
  autoVoiceRoute = null,
  inputDevices = [],
  outputDevices = [],
  prefs = {},
  bridgeStatus = 'idle',
  sampleRateWarning = null,
  confirmedDiscordMic = ''
} = {}) {
  const channels = Array.isArray(discordScan?.channels) ? discordScan.channels : [];
  const activeChannel = channels.find((c) => c.running) || channels[0] || null;
  const expectedDevice = autoVoiceRoute?.discordInputDevice || 'Voicemeeter Out / CABLE Output';
  const normExpected = expectedDevice.toLowerCase().trim();
  const isConfirmed = Boolean(
    confirmedDiscordMic &&
    normExpected &&
    confirmedDiscordMic.toLowerCase().trim() === normExpected
  );

  // 1. Discord install / running check
  const discordCheck = activeChannel
    ? {
        id: 'discord_app',
        label: 'Discord Client',
        status: 'pass',
        detail: `${activeChannel.label || activeChannel.id} detected${activeChannel.running ? ' · currently running' : ' · closed'}.`
      }
    : {
        id: 'discord_app',
        label: 'Discord Client',
        status: discordScan ? 'warn' : 'verify',
        detail: discordScan
          ? 'No active Discord installation detected on this PC.'
          : 'Click Validate to inspect installed Discord builds.'
      };

  // 2. Discord GPU hardware acceleration & OpenH264 software fallback check
  const hwSetting = activeChannel?.settings?.find((s) => s.key === 'hardware_acceleration');
  const h264Setting = activeChannel?.settings?.find((s) => s.key === 'openh264_enabled');
  let gpuSettingsCheck;
  if (!activeChannel) {
    gpuSettingsCheck = {
      id: 'discord_gpu_settings',
      label: 'Discord GPU Settings',
      status: 'verify',
      detail: 'Run Validate after installing Discord to check HW accel & OpenH264.'
    };
  } else if (hwSetting?.currentValue === false || h264Setting?.currentValue === true) {
    const issues = [];
    if (hwSetting?.currentValue === false) issues.push('Hardware Acceleration is Off');
    if (h264Setting?.currentValue === true) issues.push('Software OpenH264 is On');
    gpuSettingsCheck = {
      id: 'discord_gpu_settings',
      label: 'Discord GPU Settings',
      status: 'warn',
      detail: `${issues.join(' · ')}. Adjust in Discord Optimizer for full GPU offload.`
    };
  } else {
    gpuSettingsCheck = {
      id: 'discord_gpu_settings',
      label: 'Discord GPU Settings',
      status: 'pass',
      detail: 'Hardware Acceleration On & Software OpenH264 Off.'
    };
  }

  // 3. Expected virtual / GPU vendor mic device availability
  const isVendorGpuRoute = autoVoiceRoute?.routeId === 'nvidia_broadcast' || autoVoiceRoute?.routeId === 'amd_noise_suppression';
  const hasMatchingInput = Array.isArray(inputDevices) && inputDevices.some((d) => {
    const lbl = String(d?.label || '').toLowerCase();
    return lbl && (lbl.includes(normExpected) || (isVendorGpuRoute && (NVIDIA_MIC_RE.test(lbl) || AMD_MIC_RE.test(lbl))));
  });
  const hasVirtualOut = Array.isArray(outputDevices) && outputDevices.some((o) => isVirtualCableLabel(o?.label));
  const virtualMicCheck = isVendorGpuRoute && hasMatchingInput
    ? {
        id: 'virtual_mic_present',
        label: 'Active Voice Device',
        status: 'pass',
        detail: `${expectedDevice} is live and visible to Windows & Discord.`
      }
    : hasVirtualOut && !autoVoiceRoute?.needsVirtualBridge
      ? {
          id: 'virtual_mic_present',
          label: 'Active Voice Device',
          status: bridgeStatus === 'active' ? 'pass' : 'verify',
          detail: bridgeStatus === 'active'
            ? `Streaming 48 kHz voice into ${autoVoiceRoute?.bridgeOutputLabel || 'virtual bridge'}.`
            : `Virtual bridge detected (${autoVoiceRoute?.bridgeOutputLabel || 'Ready'}). Start Auto Studio & arm bridge to feed Discord.`
        }
      : {
          id: 'virtual_mic_present',
          label: 'Active Voice Device',
          status: 'fail',
          detail: 'No NVIDIA Broadcast, AMD Noise Suppression, or virtual cable detected. Install Voicemeeter or VB-CABLE above.'
        };

  // 4. Honest Discord input binding check (Discord keeps voice device IDs in Chromium Local Storage, never settings.json)
  const settingsJsonBinding = activeChannel?.rawInputDeviceId || '';
  const bindingMatchesJson = Boolean(settingsJsonBinding && settingsJsonBinding.toLowerCase().includes(normExpected));
  const inputBindingCheck = bindingMatchesJson || isConfirmed
    ? {
        id: 'discord_input_binding',
        label: 'Discord Input Binding',
        status: 'pass',
        detail: bindingMatchesJson
          ? `Confirmed bound to "${expectedDevice}" in Discord settings.`
          : `Confirmed by you: "${expectedDevice}" selected in Discord → Voice & Video.`
      }
    : {
        id: 'discord_input_binding',
        label: 'Discord Input Binding',
        status: 'verify',
        detail: `Discord stores voice bindings privately (not in settings.json). Confirm "${expectedDevice}" is set as Input Device in Discord → Voice & Video.`
      };

  // 5. 48 kHz & Windows mic privacy hygiene check
  const privacyDenied = audioStatus?.micPrivacy?.status === 'deny';
  const hygieneIssues = [];
  if (privacyDenied) hygieneIssues.push('Windows mic access blocked for desktop apps');
  if (sampleRateWarning) hygieneIssues.push(`Mic running at ${(sampleRateWarning.actualHz / 1000).toFixed(1)} kHz (48 kHz recommended)`);
  if (prefs?.webrtcNs) hygieneIssues.push('WebRTC NS enabled (risk of double suppression)');
  const hygieneCheck = hygieneIssues.length > 0
    ? {
        id: 'audio_hygiene',
        label: '48 kHz & Mic Privacy',
        status: 'warn',
        detail: hygieneIssues.join(' · ')
      }
    : {
        id: 'audio_hygiene',
        label: '48 kHz & Mic Privacy',
        status: 'pass',
        detail: '48 kHz studio clock & desktop mic permissions ready.'
      };

  const checks = [discordCheck, gpuSettingsCheck, virtualMicCheck, inputBindingCheck, hygieneCheck];
  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarnOrVerify = checks.some((c) => c.status === 'warn' || c.status === 'verify');

  const overall = hasFail ? 'needs_fix' : hasWarnOrVerify ? 'verify' : 'ready';
  const summary = overall === 'ready'
    ? 'All Discord voice checks passed — ready for crystal-clear comms.'
    : overall === 'needs_fix'
      ? 'Virtual microphone bridge required before Discord can receive enhanced voice.'
      : isConfirmed
        ? 'Almost ready — review the highlighted Discord or audio setting.'
        : `Confirm "${expectedDevice}" is bound as Input Device in Discord → Voice & Video.`;

  return {
    overall,
    summary,
    expectedDevice,
    isConfirmed,
    passedCount,
    totalCount: checks.length,
    checks
  };
}

/**
 * Computes honest real-time GPU compute load telemetry for the Voice Input Studio telemetry bar.
 * Never fabricates fake shader numbers:
 *  - Shows real WebGPU shader dispatch % when a hardware WebGPU frame ran
 *  - Shows real system GPU % (from onHardwareStats / sn_telemetry.exe) when vendor driver active
 *  - Shows honest Idle / Unavailable when neither source is available
 */
export function computeGpuComputeTelemetry({
  isActive = false,
  bypassAll = false,
  route = null,
  rnnoiseActive = false,
  workletBudgetPct = null,
  workletAvgUs = null,
  systemGpuUsage = null
} = {}) {
  const sysPct = Number.isFinite(Number(systemGpuUsage)) && systemGpuUsage !== null
    ? Math.max(0, Math.min(100, Math.round(Number(systemGpuUsage))))
    : null;
  const budgetPct = Number.isFinite(Number(workletBudgetPct)) && workletBudgetPct !== null
    ? Math.max(0, Math.min(100, Math.round(Number(workletBudgetPct) * 10) / 10))
    : null;
  const avgMs = Number.isFinite(Number(workletAvgUs)) && workletAvgUs !== null
    ? Math.round((Number(workletAvgUs) / 1000) * 100) / 100
    : null;

  const isNvidia = route?.routeId === 'nvidia_broadcast';
  const isAmd = route?.routeId === 'amd_noise_suppression';
  const isRnnoise = !isNvidia && !isAmd && (rnnoiseActive || route?.activeEngine === 'rnnoise_wasm');
  const engineLabel = isNvidia
    ? 'GPU Vendor Driver'
    : isAmd
      ? 'GPU Vendor Driver'
      : isRnnoise
        ? 'RNNoise + AEC'
        : 'Transparent DSP';

  if (!isActive) {
    return {
      engineLabel,
      meterPct: 0,
      readout: 'Idle',
      tone: 'muted',
      detail: `${engineLabel} standing by — start Auto Studio to monitor real live audio load.`
    };
  }

  if (bypassAll) {
    return {
      engineLabel,
      meterPct: 0,
      readout: 'Bypassed',
      tone: 'amber',
      detail: 'Raw Mic bypass active — processing paused.'
    };
  }

  if (isNvidia || isAmd) {
    const pct = sysPct ?? 0;
    const tone = sysPct === null ? 'emerald' : pct >= 85 ? 'red' : pct >= 60 ? 'amber' : 'emerald';
    return {
      engineLabel,
      meterPct: sysPct ?? 0,
      readout: sysPct !== null ? `${sysPct}% GPU` : 'Driver Active',
      tone,
      detail: sysPct !== null
        ? `${route?.label || engineLabel} active inside vendor driver · Total system GPU utilization: ${sysPct}%.`
        : `${route?.label || engineLabel} active inside vendor driver.`
    };
  }

  if (isRnnoise) {
    const pct = budgetPct ?? 0;
    const tone = budgetPct === null ? 'accent' : pct >= 65 ? 'red' : pct >= 35 ? 'amber' : 'emerald';
    return {
      engineLabel,
      meterPct: Math.round(pct),
      readout: budgetPct !== null ? `${pct}% thread${avgMs !== null ? ` (${avgMs.toFixed(2)} ms)` : ''}` : 'Active',
      tone,
      detail: budgetPct !== null
        ? `Real RNNoise WASM audio-thread load: ${pct}% of 2.67 ms quantum budget (zero WebGPU shader claims).`
        : 'Phase-aligned RNNoise WASM AudioWorklet running at 48 kHz.'
    };
  }

  return {
    engineLabel,
    meterPct: 0,
    readout: 'Pass-Through',
    tone: 'muted',
    detail: 'Transparent Gain & single −1.0 dBTP true-peak limiter only — zero denoiser active.'
  };
}
