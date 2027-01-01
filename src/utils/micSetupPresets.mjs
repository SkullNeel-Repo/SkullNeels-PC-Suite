/**
 * Pure Smart Mic-Type Setup Presets engine for Voice Input Studio.
 * Recommends a starting profile based on active microphone characteristics,
 * computes exact Current → Recommended diff rows, and builds selective patches.
 * 100% user-mode, zero DOM dependencies.
 */

export const PRESET_SETTING_META = Object.freeze({
  voiceFocusMode: { label: 'Voice Focus', group: 'Noise & Cleanup' },
  rnnoiseOn: { label: 'RNNoise Suppression', group: 'Noise & Cleanup' },
  rnnoiseStrength: { label: 'RNNoise Strength', group: 'Noise & Cleanup' },
  tonePreserve: { label: 'Tone Preservation', group: 'Noise & Cleanup' },
  noiseGateOn: { label: 'Noise Gate', group: 'Gate & Room' },
  gateThresholdDb: { label: 'Gate Threshold', group: 'Gate & Room' },
  gateFloorDb: { label: 'Gate Depth', group: 'Gate & Room' },
  highPassOn: { label: 'High-Pass Filter', group: 'Tone & Guards' },
  highPassHz: { label: 'High-Pass Cutoff', group: 'Tone & Guards' },
  humAutoDetect: { label: 'Auto Hum Guard', group: 'Tone & Guards' },
  plosiveGuardOn: { label: 'Plosive Guard (P/B)', group: 'Tone & Guards' },
  dynamicDeEsserOn: { label: 'Dynamic De-Esser', group: 'Tone & Guards' },
  deReverbStrength: { label: 'Room De-Reverb', group: 'Gate & Room' },
  clarityRestore: { label: 'Clarity Restore (>3.5 kHz)', group: 'Tone & Guards' },
  loopbackAecOn: { label: 'Loopback Echo Shield', group: 'Playback Leak' },
  loopbackAecMode: { label: 'Echo Shield Strength', group: 'Playback Leak' },
  zeroLeakMode: { label: 'Zero-Leak Headset Mode', group: 'Playback Leak' },
  zeroLeakFloorDb: { label: 'Leak Floor', group: 'Playback Leak' },
  hfLeakSuppress: { label: 'HF Bleed Cut (6.8–24 kHz)', group: 'Playback Leak' },
  echoCancel: { label: 'Browser AEC Fallback', group: 'Playback Leak' }
});

export const PRESET_KEY_ORDER = Object.freeze(Object.keys(PRESET_SETTING_META));

export const MIC_SETUP_PRESETS = Object.freeze([
  {
    id: 'iem_headset',
    name: 'IEM / TRRS Headset',
    shortTag: 'Zero-Leak',
    bestFor: 'Earphones, IEMs & 3.5 mm combo headsets prone to playback bleed or shared-ground crosstalk.',
    settings: Object.freeze({
      voiceFocusMode: 'strong',
      rnnoiseOn: true,
      rnnoiseStrength: 0.92,
      tonePreserve: 0.35,
      noiseGateOn: true,
      gateThresholdDb: -50,
      gateFloorDb: -48,
      highPassOn: true,
      highPassHz: 85,
      humAutoDetect: true,
      plosiveGuardOn: true,
      dynamicDeEsserOn: false,
      deReverbStrength: 0,
      clarityRestore: 0,
      loopbackAecOn: true,
      loopbackAecMode: 'aggressive',
      zeroLeakMode: true,
      zeroLeakFloorDb: -60,
      hfLeakSuppress: true,
      echoCancel: false
    })
  },
  {
    id: 'usb_desk_mic',
    name: 'USB Desk Mic',
    shortTag: 'Balanced',
    bestFor: 'Blue Yeti, QuadCast, Fifine, Seiren & desktop condenser mics with clear vocal body.',
    settings: Object.freeze({
      voiceFocusMode: 'balanced',
      rnnoiseOn: true,
      rnnoiseStrength: 0.8,
      tonePreserve: 0.55,
      noiseGateOn: true,
      gateThresholdDb: -54,
      gateFloorDb: -30,
      highPassOn: true,
      highPassHz: 80,
      humAutoDetect: true,
      plosiveGuardOn: true,
      dynamicDeEsserOn: true,
      deReverbStrength: 0.2,
      clarityRestore: 0.15,
      loopbackAecOn: true,
      loopbackAecMode: 'balanced',
      zeroLeakMode: false,
      zeroLeakFloorDb: -32,
      hfLeakSuppress: true,
      echoCancel: false
    })
  },
  {
    id: 'mechanical_keyboard',
    name: 'Mechanical Keyboard',
    shortTag: 'Click Cut',
    bestFor: 'Close desk setups where switch clacks, mouse clicks & desk thumps sneak into calls.',
    settings: Object.freeze({
      voiceFocusMode: 'strong',
      rnnoiseOn: true,
      rnnoiseStrength: 0.96,
      tonePreserve: 0.32,
      noiseGateOn: true,
      gateThresholdDb: -46,
      gateFloorDb: -30,
      highPassOn: true,
      highPassHz: 110,
      humAutoDetect: true,
      plosiveGuardOn: true,
      dynamicDeEsserOn: false,
      deReverbStrength: 0.15,
      clarityRestore: 0.1,
      loopbackAecOn: true,
      loopbackAecMode: 'balanced',
      zeroLeakMode: false,
      zeroLeakFloorDb: -40,
      hfLeakSuppress: true,
      echoCancel: false
    })
  },
  {
    id: 'loud_room_ac',
    name: 'Loud Fan / AC Room',
    shortTag: 'Max Clean',
    bestFor: 'Heavy ceiling fans, AC units, laptop jet fans & echoey untreated rooms.',
    settings: Object.freeze({
      voiceFocusMode: 'strong',
      rnnoiseOn: true,
      rnnoiseStrength: 1.0,
      tonePreserve: 0.25,
      noiseGateOn: true,
      gateThresholdDb: -44,
      gateFloorDb: -48,
      highPassOn: true,
      highPassHz: 120,
      humAutoDetect: true,
      plosiveGuardOn: true,
      dynamicDeEsserOn: false,
      deReverbStrength: 0.45,
      clarityRestore: 0.2,
      loopbackAecOn: true,
      loopbackAecMode: 'aggressive',
      zeroLeakMode: true,
      zeroLeakFloorDb: -60,
      hfLeakSuppress: true,
      echoCancel: false
    })
  },
  {
    id: 'quiet_studio',
    name: 'Quiet Studio / XLR',
    shortTag: 'Natural',
    bestFor: 'Dynamic XLR mics, audio interfaces & quiet rooms where pure natural voice matters most.',
    settings: Object.freeze({
      voiceFocusMode: 'gentle',
      rnnoiseOn: true,
      rnnoiseStrength: 0.55,
      tonePreserve: 0.8,
      noiseGateOn: false,
      gateThresholdDb: -60,
      gateFloorDb: -16,
      highPassOn: true,
      highPassHz: 70,
      humAutoDetect: true,
      plosiveGuardOn: false,
      dynamicDeEsserOn: false,
      deReverbStrength: 0,
      clarityRestore: 0,
      loopbackAecOn: false,
      loopbackAecMode: 'off',
      zeroLeakMode: false,
      zeroLeakFloorDb: -32,
      hfLeakSuppress: false,
      echoCancel: false
    })
  }
]);

const IEM_HEADSET_RE = /\b(realtek|iem|earphone|earbud|headset|trrs|3\.5|combo|in-?ear|hyperx cloud|arctis|kraken|blackshark|logitech g\s?\d|astros?|airpods|buds|hands-?free|tws|bluetooth|bt\s)/i;
const USB_DESK_RE = /\b(blue\s?yeti|yeti|quadcast|solocast|duocast|fifine|seiren|at2020|snowball|condenser|wave:\s?\d|wave\s?dx|elgato|mv7|podmic usb|maono|tonor|usb mic|usb audio)\b/i;
const XLR_STUDIO_RE = /\b(scarlett|focusrite|goxlr|xlr|motu|behringer|umc|audient|volt\s?\d|interface|shure sm7|sm7b|sm58|rode nt|procaster|electro-?voice|re20|wave xlr)\b/i;
const LAPTOP_WEBCAM_RE = /\b(array|webcam|brio|c920|c922|facecam|laptop|internal mic|integrated|digital mic|smart sound)\b/i;

export function getMicPresetById(presetId) {
  return MIC_SETUP_PRESETS.find((p) => p.id === presetId) || MIC_SETUP_PRESETS[0];
}

/**
 * Inspects the active microphone label and live diagnostic hints to suggest
 * the best starting preset honestly (never claims certainty when generic).
 */
export function detectRecommendedPresetId(micLabel = '', { humDetectedHz = 0, digitalLeakRisk = false } = {}) {
  const cleanLabel = String(micLabel || '').trim();

  if (digitalLeakRisk) {
    return {
      presetId: 'iem_headset',
      confidence: 'high',
      reason: 'Digital leak risk detected — Zero-Leak headset shield is recommended.'
    };
  }

  if (cleanLabel && XLR_STUDIO_RE.test(cleanLabel)) {
    return {
      presetId: 'quiet_studio',
      confidence: 'high',
      reason: 'Audio interface or XLR mic detected — keeping tone natural with minimal processing.'
    };
  }

  if (cleanLabel && USB_DESK_RE.test(cleanLabel)) {
    return {
      presetId: 'usb_desk_mic',
      confidence: 'high',
      reason: 'Desktop USB condenser mic detected — balanced clarity, de-esser & plosive guard.'
    };
  }

  if (cleanLabel && IEM_HEADSET_RE.test(cleanLabel)) {
    return {
      presetId: 'iem_headset',
      confidence: 'high',
      reason: 'Headset / earphone / Realtek combo input detected — Zero-Leak shield stops bleed.'
    };
  }

  if (cleanLabel && LAPTOP_WEBCAM_RE.test(cleanLabel)) {
    return {
      presetId: 'loud_room_ac',
      confidence: 'medium',
      reason: 'Laptop array or webcam mic detected — stronger fan & room noise cleanup helps most.'
    };
  }

  if (Number(humDetectedHz) > 0) {
    return {
      presetId: 'loud_room_ac',
      confidence: 'medium',
      reason: `Detected ${Math.round(humDetectedHz)} Hz room hum — strong cleanup with Hum Guard recommended.`
    };
  }

  return {
    presetId: 'iem_headset',
    confidence: 'default',
    reason: 'Safe everyday starting profile with full playback leak protection.'
  };
}

function valuesEqual(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) < 0.005;
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    return Boolean(a) === Boolean(b);
  }
  return a === b;
}

export function formatPrefValue(key, value) {
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (key === 'rnnoiseStrength' || key === 'tonePreserve' || key === 'deReverbStrength' || key === 'clarityRestore') {
    return `${Math.round((Number(value) || 0) * 100)}%`;
  }
  if (key === 'gateThresholdDb' || key === 'gateFloorDb' || key === 'zeroLeakFloorDb') {
    const n = Number(value) || 0;
    if (key === 'gateFloorDb') {
      if (n <= -40) return `Deep (${n} dB)`;
      if (n <= -26) return `Tight (${n} dB)`;
      return `Soft (${n} dB)`;
    }
    return `${n} dB`;
  }
  if (key === 'highPassHz') return `${Math.round(Number(value) || 80)} Hz`;
  if (key === 'voiceFocusMode') {
    if (value === 'gentle') return 'Gentle';
    if (value === 'strong') return 'Strong';
    return 'Balanced';
  }
  if (key === 'loopbackAecMode') {
    if (value === 'off') return 'Off';
    if (value === 'aggressive') return 'Aggressive';
    return 'Balanced';
  }
  return String(value ?? '—');
}

/**
 * Compares current Voice Studio prefs against a target preset's settings.
 * Returns ordered rows with exact formatted Current → Recommended labels.
 */
export function computePresetDiffRows(currentPrefs = {}, targetSettings = {}) {
  const rows = [];
  for (const key of PRESET_KEY_ORDER) {
    if (!(key in targetSettings)) continue;
    const meta = PRESET_SETTING_META[key];
    const currentValue = currentPrefs[key];
    const nextValue = targetSettings[key];
    const changed = !valuesEqual(currentValue, nextValue);
    rows.push({
      key,
      label: meta.label,
      group: meta.group,
      currentValue,
      nextValue,
      currentFormatted: formatPrefValue(key, currentValue),
      nextFormatted: formatPrefValue(key, nextValue),
      changed
    });
  }
  const changedCount = rows.filter((r) => r.changed).length;
  return {
    rows,
    changedCount,
    totalCount: rows.length
  };
}

/**
 * Builds a minimal prefs patch containing only selected changed keys,
 * plus an undo snapshot of those exact previous values.
 */
export function buildPresetPatch(diffRows = [], selectedKeys = null) {
  const selectedSet = selectedKeys instanceof Set
    ? selectedKeys
    : new Set(Array.isArray(selectedKeys) ? selectedKeys : diffRows.filter((r) => r.changed).map((r) => r.key));

  const patch = {};
  const previous = {};
  for (const row of diffRows) {
    if (!row.changed || !selectedSet.has(row.key)) continue;
    patch[row.key] = row.nextValue;
    previous[row.key] = row.currentValue;
  }
  return {
    patch,
    previous,
    appliedCount: Object.keys(patch).length
  };
}
