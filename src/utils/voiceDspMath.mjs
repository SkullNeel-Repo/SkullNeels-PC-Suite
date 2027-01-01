/**
 * Pure DSP math, presets, calibration, and GPU-first engine priority helpers
 * for the Universal Voice Input Studio (100% user-mode & anti-cheat safe).
 */

export const VOICE_PREFS_STORAGE_KEY = 'sn_voice_studio_prefs_v2';
export const CUSTOM_PRESETS_STORAGE_KEY = 'sn_voice_studio_custom_presets_v1';
const CUSTOM_PRESET_ID_RE = /^custom:[a-z0-9_-]{1,32}$/i;
const MAX_CUSTOM_PRESETS = 12;

export const VIRTUAL_CABLE_RE = /\b(cable input|vb-audio|vb cable|voicemeeter|virtual audio|aux input|hi-fi cable)\b/i;
export const GPU_MIC_RE = /\b(nvidia broadcast|rtx voice|amd noise suppression|amd streaming audio|intel.*(?:audio|smart sound|openvino))\b/i;

export const VOICE_PRESETS = Object.freeze([
  {
    id: 'original',
    label: 'Original (Transparent)',
    desc: 'Faithful real voice — zero EQ coloring, auto-hum guard only when detected',
    rnnoiseOn: true,
    rnnoiseStrength: 0.85,
    toneGuardOn: true,
    tonePreserve: 0.72,
    autoLevelOn: false,
    inputGainDb: 0,
    highPassOn: false,
    hpHz: 80,
    humFilterOn: false,
    humAutoDetect: true,
    eqOn: false,
    eqLowDb: 0,
    eqMidDb: 0,
    eqHighDb: 0,
    deEsserOn: false,
    deEsserDb: 0,
    clarityRestore: 0,
    noiseGateOn: false,
    gateDb: -60
  },
  {
    id: 'natural',
    label: 'Natural',
    desc: 'Warm & gentle cleanup for quiet rooms',
    rnnoiseStrength: 0.55,
    inputGainDb: 0,
    hpHz: 65,
    eqLowDb: 1.0,
    eqMidDb: 0.5,
    eqHighDb: 0.5,
    deEsserDb: -2,
    gateDb: -56
  },
  {
    id: 'balanced',
    label: 'Balanced',
    desc: 'Daily Discord clarity & tone balance',
    rnnoiseStrength: 0.85,
    inputGainDb: 1.5,
    hpHz: 85,
    eqLowDb: -1.0,
    eqMidDb: 1.8,
    eqHighDb: 1.5,
    deEsserDb: -4,
    gateDb: -48
  },
  {
    id: 'broadcast',
    label: 'Broadcast Polish',
    desc: 'Full radio punch, crisp highs & tight gate',
    rnnoiseStrength: 0.92,
    inputGainDb: 3.0,
    hpHz: 105,
    eqLowDb: 2.0,
    eqMidDb: 2.5,
    eqHighDb: 2.2,
    deEsserDb: -6,
    clarityRestore: 0.35,
    gateDb: -42
  },
  {
    id: 'isolation',
    label: 'Max Isolation',
    desc: 'Strongest fan, AC & mechanical key cut',
    rnnoiseStrength: 1.0,
    inputGainDb: 2.0,
    hpHz: 130,
    eqLowDb: -2.0,
    eqMidDb: 2.2,
    eqHighDb: 1.0,
    deEsserDb: -5,
    gateDb: -36
  }
]);

export const RING_BUFFER_PROFILES = Object.freeze([
  { id: 'ultra_low', label: 'Ultra-Low', delayMs: 10, latencyHint: 0, desc: '10 ms queue · esports lowest delay' },
  { id: 'balanced', label: 'Gaming Smooth', delayMs: 20, latencyHint: 'interactive', desc: '20 ms queue · zero stutter in games' },
  { id: 'safe_burst', label: 'Heavy AAA', delayMs: 30, latencyHint: 0.025, desc: '30 ms queue · max burst headroom' }
]);

export const VOICE_FOCUS_MODES = Object.freeze([
  { id: 'gentle', label: 'Gentle', strength: 0.65, tonePreserve: 0.85, hpHz: 75, desc: 'Maximum natural timbre for quiet rooms' },
  { id: 'balanced', label: 'Balanced', strength: 0.85, tonePreserve: 0.72, hpHz: 85, desc: 'Everyday fan, hum & click removal' },
  { id: 'strong', label: 'Strong', strength: 0.96, tonePreserve: 0.55, hpHz: 95, desc: 'Aggressive noise & distant chatter cut' }
]);

export const GATE_DEPTH_PRESETS = Object.freeze([
  { id: 'soft', label: 'Soft', floorDb: -16, desc: '−16 dB · gentle room hush' },
  { id: 'tight', label: 'Tight', floorDb: -30, desc: '−30 dB · strong pause cut' },
  { id: 'deep', label: 'Deep', floorDb: -48, desc: '−48 dB · near-silent pauses' }
]);

export const LEAK_SHIELD_PRESETS = Object.freeze([
  {
    id: 'off',
    label: 'Off',
    loopbackAecOn: false,
    loopbackAecMode: 'off',
    zeroLeakMode: false,
    zeroLeakFloorDb: -32,
    hfLeakSuppress: false,
    desc: 'Playback leak shield disabled'
  },
  {
    id: 'balanced',
    label: 'Balanced',
    loopbackAecOn: true,
    loopbackAecMode: 'balanced',
    zeroLeakMode: false,
    zeroLeakFloorDb: -32,
    hfLeakSuppress: true,
    desc: 'Natural double-talk with −32 dB residual cut'
  },
  {
    id: 'zero_leak',
    label: 'Zero-Leak',
    loopbackAecOn: true,
    loopbackAecMode: 'aggressive',
    zeroLeakMode: true,
    zeroLeakFloorDb: -60,
    hfLeakSuppress: true,
    desc: 'Headset / IEM shield · full-band NLP + −60 dB silent floor'
  }
]);

const VALID_PRESETS = new Set(VOICE_PRESETS.map((p) => p.id));
const VALID_VOICE_FOCUS = new Set(VOICE_FOCUS_MODES.map((m) => m.id));
const VALID_ENGINE_PREFS = new Set(['auto', 'gpu_only']);
const VALID_ENGINE_MODES = new Set(['auto', 'rnnoise_wasm', 'gpu_driver', 'transparent']);
const VALID_AEC_MODES = new Set(['off', 'balanced', 'aggressive']);
const VALID_LATENCY_PROFILES = new Set(RING_BUFFER_PROFILES.map((p) => p.id));

export const PODCAST_MASTERING_PROFILE = Object.freeze({
  hpHz: 80,
  humNotchHz: Object.freeze([50, 60, 120]),
  humNotchQ: 10,
  mudCutHz: 280,
  mudCutDb: -1.5,
  mudCutQ: 1.2,
  presenceHz: 3200,
  presenceDb: 1.2,
  presenceQ: 1.0,
  deEsserHz: 6500,
  deEsserDb: -3.5,
  deEsserQ: 2.2,
  limiterThresholdDb: -0.8,
  limiterRatio: 20
});

/**
 * Pure analytical RBJ Audio EQ Cookbook biquad magnitude response (dB) for DSP verification tests.
 */
export function computeBiquadMagnitudeDb(type, freqHz, q, gainDb, sampleRate, testFreqHz) {
  const sr = Number(sampleRate) || 48000;
  const f0 = Math.max(10, Math.min(sr * 0.49, Number(freqHz) || 1000));
  const fTest = Math.max(1, Math.min(sr * 0.499, Number(testFreqHz) || 1000));
  const Q = Math.max(0.1, Number(q) || 0.707);
  const A = Math.pow(10, (Number(gainDb) || 0) / 40);
  const w0 = (2 * Math.PI * f0) / sr;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2 * Q);

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === 'notch') {
    b0 = 1; b1 = -2 * cosw0; b2 = 1;
    a0 = 1 + alpha; a1 = -2 * cosw0; a2 = 1 - alpha;
  } else if (type === 'highpass') {
    b0 = (1 + cosw0) / 2; b1 = -(1 + cosw0); b2 = (1 + cosw0) / 2;
    a0 = 1 + alpha; a1 = -2 * cosw0; a2 = 1 - alpha;
  } else if (type === 'peaking') {
    b0 = 1 + alpha * A; b1 = -2 * cosw0; b2 = 1 - alpha * A;
    a0 = 1 + alpha / A; a1 = -2 * cosw0; a2 = 1 - alpha / A;
  } else {
    return 0;
  }

  const w = (2 * Math.PI * fTest) / sr;
  const cosw = Math.cos(w);
  const sinw = Math.sin(w);
  const cos2w = Math.cos(2 * w);
  const sin2w = Math.sin(2 * w);
  const numR = b0 + b1 * cosw + b2 * cos2w;
  const numI = -(b1 * sinw + b2 * sin2w);
  const denR = a0 + a1 * cosw + a2 * cos2w;
  const denI = -(a1 * sinw + a2 * sin2w);
  const mag = Math.sqrt((numR * numR + numI * numI) / Math.max(1e-18, denR * denR + denI * denI));
  return 20 * Math.log10(Math.max(1e-9, mag));
}

export const MIN_GATE_THRESHOLD_DB = -75;
export const MAX_GATE_THRESHOLD_DB = -18;

/**
 * Normalizes `humDetectedHz` (array like `[50, 120]`, number like `60`, or empty `[]`)
 * to the primary detected hum frequency in Hz, or `0` when none is detected.
 */
export function normalizeHumDetectedHz(val) {
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i += 1) {
      const n = Number(val[i]);
      if (Number.isFinite(n) && n > 0) return Math.round(n);
    }
    return 0;
  }
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export const STUDIO_VOICE_PROFILES = Object.freeze([
  { id: 'default', label: 'Default', eqLowDb: 0, eqMidDb: 0, eqHighDb: 0, deEsserOn: false, deEsserDb: 0, autoLevelOn: false },
  { id: 'bright', label: 'Bright', eqLowDb: -1.0, eqMidDb: 2.0, eqHighDb: 2.5, deEsserOn: true, deEsserDb: -4.0, autoLevelOn: true },
  { id: 'full', label: 'Full', eqLowDb: 2.0, eqMidDb: 1.5, eqHighDb: 0.5, deEsserOn: false, deEsserDb: 0, autoLevelOn: true },
  { id: 'warm', label: 'Warm', eqLowDb: 2.5, eqMidDb: -0.5, eqHighDb: -1.5, deEsserOn: true, deEsserDb: -3.0, autoLevelOn: false }
]);

const VALID_STUDIO_VOICE_PROFILES = new Set(STUDIO_VOICE_PROFILES.map((p) => p.id));

/**
 * Pure DSP patch generator for the NVIDIA Broadcast-style "Studio Voice" toggle + profile dropdown.
 * Turning Studio Voice off leaves EQ flat and de-esser / auto-level bypassed (bit-transparent).
 */
export function getStudioVoicePatch(enabled, profileId = 'default') {
  const safeId = VALID_STUDIO_VOICE_PROFILES.has(profileId) ? profileId : 'default';
  const prof = STUDIO_VOICE_PROFILES.find((p) => p.id === safeId) || STUDIO_VOICE_PROFILES[0];
  if (!enabled) {
    return {
      studioVoiceOn: false,
      studioVoiceProfile: safeId,
      eqOn: false,
      eqLowDb: 0,
      eqMidDb: 0,
      eqHighDb: 0,
      deEsserOn: false,
      deEsserDb: 0,
      autoLevelOn: false
    };
  }
  const eqActive = prof.eqLowDb !== 0 || prof.eqMidDb !== 0 || prof.eqHighDb !== 0;
  return {
    studioVoiceOn: true,
    studioVoiceProfile: safeId,
    eqOn: eqActive,
    eqLowDb: prof.eqLowDb,
    eqMidDb: prof.eqMidDb,
    eqHighDb: prof.eqHighDb,
    deEsserOn: prof.deEsserOn,
    deEsserDb: prof.deEsserDb,
    autoLevelOn: prof.autoLevelOn
  };
}

export const DEFAULT_VOICE_PREFS = Object.freeze({
  presetId: 'original',
  voiceFocusMode: 'strong', // 'gentle' | 'balanced' | 'strong'
  enginePref: 'auto', // 'auto' | 'gpu_only'
  engineMode: 'auto', // 'auto' | 'rnnoise_wasm' | 'gpu_driver' | 'transparent'
  latencyProfile: 'balanced', // 'ultra_low' (20ms) | 'balanced' (30ms) | 'safe_burst' (40ms)
  proMode: false,
  rnnoiseOn: true, // Active on standard mics; auto-bypassed when NVIDIA Broadcast / AMD GPU mic driver is running
  rnnoiseStrength: 0.9,
  toneGuardOn: true,
  tonePreserve: 0.35, // ~15% max raw bleed during speech: clear noise removal without robotic timbre
  autoLevelOn: false, // Off by default so manual Gain is strictly linear with zero bass pumping
  inputGainDb: 0,
  limiterOn: true,
  highPassOn: true, // Gentle 80 Hz rumble/AC/desk-bump cut for clearly cleaner voice out of the box
  highPassHz: PODCAST_MASTERING_PROFILE.hpHz,
  humFilterOn: false, // Manual override OFF by default; humAutoDetect engages only when hum is detected
  humAutoDetect: true, // Engages surgical 50/60/120 Hz notch strictly when real tonal hum is detected
  eqOn: false, // Transparent EQ default — zero tonal coloration unless enabled
  eqLowDb: 0,
  eqMidDb: 0,
  eqHighDb: 0,
  deEsserOn: false, // Opt-in via Broadcast Polish or Pro Mode
  deEsserDb: 0,
  dynamicDeEsserOn: false, // Split-band dynamic sibilance ducker (Stage B)
  dynamicDeEsserDb: -4.5,
  plosiveGuardOn: true, // Adaptive sub-135 Hz P/B air-pop & desk-bump suppressor (only triggers on bursts)
  deReverbStrength: 0, // Room de-reverb / hollow-echo tightener (0..1)
  clarityRestore: 0, // Speech-VAD-gated anti-hiss >3.5 kHz air recovery (0..1; 0 dB in silence)
  loopbackAecOn: true, // True Windows WASAPI Loopback Reference AEC (cancels Discord + YouTube + any output device)
  loopbackAecMode: 'aggressive', // 'off' | 'balanced' (-32 dB RES) | 'aggressive' (-40/-60 dB RES)
  zeroLeakMode: true, // Headset/IEM Zero-Leak NLP + -60 dB floor + RNNoise dry-blend clamp
  zeroLeakFloorDb: -60, // -60 dB (Zero-Leak) | -40 dB (Tight) | -32 dB (Natural)
  hfLeakSuppress: true, // Full-band 6.8–24 kHz HF crosstalk suppressor
  studioNsOn: true, // Stage 2 full-band 0–24 kHz MMSE-STSA / Wiener MCRA spectral denoiser
  transientSuppressOn: true, // Impulsive mechanical keyboard click suppressor during pauses
  tonalCleanerOn: true, // Narrowband stationary USB coil-whine / buzz bin cleaner
  comfortNoiseOn: true, // Subtle -68 dBFS pink-tilted comfort noise during deep cuts
  studioVoiceOn: false, // Calm Studio Voice toggle (EQ + de-esser + auto-level profile)
  studioVoiceProfile: 'default', // 'default' | 'bright' | 'full' | 'warm'
  uiSpectrogramOpen: false, // Collapsed inside Advanced to keep idle GPU process CPU near 0%
  loopbackDeviceId: '', // '' = auto-track Windows Default Output
  perMicAutoRecall: true, // Automatically saves/restores settings per physical mic
  noiseGateOn: true, // Soft silence gate (-52 dB threshold, configurable floor) cleans room hiss between words without chopping speech
  gateThresholdDb: -52,
  gateFloorDb: -16, // Configurable depth: -16 dB (Soft) | -30 dB (Tight) | -48 dB (Deep)
  webrtcNs: false, // Off by default so GPU driver / RNNoise never double-suppresses
  echoCancel: false, // Off by default for headsets so Chromium AEC never ducks/eats words during game/call audio
  autoGain: false,
  selectedDeviceId: '',
  selectedDeviceLabel: '',
  manualMicOverride: false,
  selectedOutputId: '',
  monitorOutputId: '', // Dedicated real Headphones/Speakers output for Hear Raw / Hear Cleaned (never virtual bridge!)
  bridgeAutoOn: true, // Auto-stream cleaned mic to valid virtual bridge output (Voicemeeter Input / CABLE Input) for Discord
  autoStartBridge: false,
  hotkeysEnabled: true,
  vizMode: 'waveform'
});

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampFloat(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

export function sanitizeVoicePrefs(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_VOICE_PREFS };
  const rawPresetId = typeof raw.presetId === 'string' ? raw.presetId.trim() : '';
  const presetId = VALID_PRESETS.has(rawPresetId) || CUSTOM_PRESET_ID_RE.test(rawPresetId)
    ? rawPresetId
    : DEFAULT_VOICE_PREFS.presetId;
  return {
    presetId,
    voiceFocusMode: VALID_VOICE_FOCUS.has(raw.voiceFocusMode) ? raw.voiceFocusMode : DEFAULT_VOICE_PREFS.voiceFocusMode,
    enginePref: VALID_ENGINE_PREFS.has(raw.enginePref) ? raw.enginePref : 'auto',
    engineMode: VALID_ENGINE_MODES.has(raw.engineMode) ? raw.engineMode : DEFAULT_VOICE_PREFS.engineMode,
    latencyProfile: VALID_LATENCY_PROFILES.has(raw.latencyProfile) ? raw.latencyProfile : 'balanced',
    proMode: typeof raw.proMode === 'boolean' ? raw.proMode : false,
    rnnoiseOn: typeof raw.rnnoiseOn === 'boolean' ? raw.rnnoiseOn : DEFAULT_VOICE_PREFS.rnnoiseOn,
    rnnoiseStrength: clampFloat(raw.rnnoiseStrength, 0, 1, DEFAULT_VOICE_PREFS.rnnoiseStrength),
    toneGuardOn: typeof raw.toneGuardOn === 'boolean' ? raw.toneGuardOn : true,
    tonePreserve: clampFloat(raw.tonePreserve, 0, 1, DEFAULT_VOICE_PREFS.tonePreserve),
    autoLevelOn: typeof raw.autoLevelOn === 'boolean' ? raw.autoLevelOn : DEFAULT_VOICE_PREFS.autoLevelOn,
    inputGainDb: clampFloat(raw.inputGainDb, -12, 18, DEFAULT_VOICE_PREFS.inputGainDb),
    limiterOn: typeof raw.limiterOn === 'boolean' ? raw.limiterOn : true,
    highPassOn: typeof raw.highPassOn === 'boolean' ? raw.highPassOn : DEFAULT_VOICE_PREFS.highPassOn,
    highPassHz: clampInt(raw.highPassHz, 40, 180, DEFAULT_VOICE_PREFS.highPassHz),
    humFilterOn: typeof raw.humFilterOn === 'boolean' ? raw.humFilterOn : DEFAULT_VOICE_PREFS.humFilterOn,
    humAutoDetect: typeof raw.humAutoDetect === 'boolean' ? raw.humAutoDetect : DEFAULT_VOICE_PREFS.humAutoDetect,
    eqOn: typeof raw.eqOn === 'boolean' ? raw.eqOn : DEFAULT_VOICE_PREFS.eqOn,
    eqLowDb: clampFloat(raw.eqLowDb, -12, 12, DEFAULT_VOICE_PREFS.eqLowDb),
    eqMidDb: clampFloat(raw.eqMidDb, -12, 12, DEFAULT_VOICE_PREFS.eqMidDb),
    eqHighDb: clampFloat(raw.eqHighDb, -12, 12, DEFAULT_VOICE_PREFS.eqHighDb),
    deEsserOn: typeof raw.deEsserOn === 'boolean' ? raw.deEsserOn : DEFAULT_VOICE_PREFS.deEsserOn,
    deEsserDb: clampFloat(raw.deEsserDb, -12, 0, DEFAULT_VOICE_PREFS.deEsserDb),
    dynamicDeEsserOn: typeof raw.dynamicDeEsserOn === 'boolean' ? raw.dynamicDeEsserOn : DEFAULT_VOICE_PREFS.dynamicDeEsserOn,
    dynamicDeEsserDb: clampFloat(raw.dynamicDeEsserDb, -12, 0, DEFAULT_VOICE_PREFS.dynamicDeEsserDb),
    plosiveGuardOn: typeof raw.plosiveGuardOn === 'boolean' ? raw.plosiveGuardOn : DEFAULT_VOICE_PREFS.plosiveGuardOn,
    deReverbStrength: clampFloat(raw.deReverbStrength, 0, 1, DEFAULT_VOICE_PREFS.deReverbStrength),
    clarityRestore: clampFloat(raw.clarityRestore, 0, 1, DEFAULT_VOICE_PREFS.clarityRestore),
    loopbackAecOn: typeof raw.loopbackAecOn === 'boolean' ? raw.loopbackAecOn : DEFAULT_VOICE_PREFS.loopbackAecOn,
    loopbackAecMode: VALID_AEC_MODES.has(raw.loopbackAecMode) ? raw.loopbackAecMode : DEFAULT_VOICE_PREFS.loopbackAecMode,
    zeroLeakMode: typeof raw.zeroLeakMode === 'boolean' ? raw.zeroLeakMode : DEFAULT_VOICE_PREFS.zeroLeakMode,
    zeroLeakFloorDb: clampInt(raw.zeroLeakFloorDb, -60, -16, DEFAULT_VOICE_PREFS.zeroLeakFloorDb),
    hfLeakSuppress: typeof raw.hfLeakSuppress === 'boolean' ? raw.hfLeakSuppress : DEFAULT_VOICE_PREFS.hfLeakSuppress,
    studioNsOn: typeof raw.studioNsOn === 'boolean' ? raw.studioNsOn : DEFAULT_VOICE_PREFS.studioNsOn,
    transientSuppressOn: typeof raw.transientSuppressOn === 'boolean' ? raw.transientSuppressOn : DEFAULT_VOICE_PREFS.transientSuppressOn,
    tonalCleanerOn: typeof raw.tonalCleanerOn === 'boolean' ? raw.tonalCleanerOn : DEFAULT_VOICE_PREFS.tonalCleanerOn,
    comfortNoiseOn: typeof raw.comfortNoiseOn === 'boolean' ? raw.comfortNoiseOn : DEFAULT_VOICE_PREFS.comfortNoiseOn,
    studioVoiceOn: typeof raw.studioVoiceOn === 'boolean' ? raw.studioVoiceOn : DEFAULT_VOICE_PREFS.studioVoiceOn,
    studioVoiceProfile: VALID_STUDIO_VOICE_PROFILES.has(raw.studioVoiceProfile) ? raw.studioVoiceProfile : DEFAULT_VOICE_PREFS.studioVoiceProfile,
    uiSpectrogramOpen: typeof raw.uiSpectrogramOpen === 'boolean' ? raw.uiSpectrogramOpen : DEFAULT_VOICE_PREFS.uiSpectrogramOpen,
    loopbackDeviceId: typeof raw.loopbackDeviceId === 'string' ? raw.loopbackDeviceId.slice(0, 260) : '',
    perMicAutoRecall: typeof raw.perMicAutoRecall === 'boolean' ? raw.perMicAutoRecall : DEFAULT_VOICE_PREFS.perMicAutoRecall,
    noiseGateOn: typeof raw.noiseGateOn === 'boolean' ? raw.noiseGateOn : DEFAULT_VOICE_PREFS.noiseGateOn,
    gateThresholdDb: clampInt(raw.gateThresholdDb, MIN_GATE_THRESHOLD_DB, MAX_GATE_THRESHOLD_DB, DEFAULT_VOICE_PREFS.gateThresholdDb),
    gateFloorDb: clampInt(raw.gateFloorDb, -60, -6, DEFAULT_VOICE_PREFS.gateFloorDb),
    webrtcNs: typeof raw.webrtcNs === 'boolean' ? raw.webrtcNs : false,
    echoCancel: typeof raw.echoCancel === 'boolean' ? raw.echoCancel : DEFAULT_VOICE_PREFS.echoCancel,
    autoGain: typeof raw.autoGain === 'boolean' ? raw.autoGain : false,
    selectedDeviceId: typeof raw.selectedDeviceId === 'string' ? raw.selectedDeviceId : '',
    selectedDeviceLabel: typeof raw.selectedDeviceLabel === 'string' ? raw.selectedDeviceLabel.slice(0, 120) : '',
    manualMicOverride: typeof raw.manualMicOverride === 'boolean' ? raw.manualMicOverride : false,
    selectedOutputId: typeof raw.selectedOutputId === 'string' ? raw.selectedOutputId : '',
    monitorOutputId: typeof raw.monitorOutputId === 'string' ? raw.monitorOutputId : '',
    bridgeAutoOn: typeof raw.bridgeAutoOn === 'boolean' ? raw.bridgeAutoOn : DEFAULT_VOICE_PREFS.bridgeAutoOn,
    autoStartBridge: typeof raw.autoStartBridge === 'boolean' ? raw.autoStartBridge : false,
    hotkeysEnabled: typeof raw.hotkeysEnabled === 'boolean' ? raw.hotkeysEnabled : true,
    vizMode: raw.vizMode === 'spectrum' ? 'spectrum' : 'waveform'
  };
}

export function isVirtualCableLabel(label) {
  return VIRTUAL_CABLE_RE.test(String(label || ''));
}

export function isValidMonitorOutputLabel(label) {
  const s = String(label || '').trim();
  if (!s) return false;
  if (/^(?:default|communications)\s*-\s*/i.test(s)) return false;
  return !VIRTUAL_CABLE_RE.test(s);
}

export function isGpuMicLabel(label) {
  return GPU_MIC_RE.test(String(label || ''));
}

export function dbToGain(db) {
  const n = Number(db);
  if (!Number.isFinite(n)) return 1;
  return Math.pow(10, Math.max(-60, Math.min(24, n)) / 20);
}

export function rmsToDb(rms) {
  if (!Number.isFinite(rms) || rms <= 0.00001) return -90;
  return Math.max(-90, Math.min(0, 20 * Math.log10(rms)));
}

/**
 * Computes the smooth target linear gain for the post-denoise gate / soft expander.
 * - bypassAll: always 1.0
 * - rnnoiseActive && !noiseGateOn: gentle soft expander from 1.0 above threshold down to 0.5 (-6 dB) floor
 * - noiseGateOn (with or without RNNoise): gate with configurable floor (`gateFloorDb`, default -16 dB)
 * - !rnnoiseActive && !noiseGateOn: always 1.0
 */
export function computeGateTargetGain(rawDb, {
  noiseGateOn = false,
  gateThresholdDb = DEFAULT_VOICE_PREFS.gateThresholdDb,
  gateFloorDb = DEFAULT_VOICE_PREFS.gateFloorDb,
  bypassAll = false,
  rnnoiseActive = false
} = {}) {
  if (bypassAll) return 1.0;
  const db = Number.isFinite(rawDb) ? rawDb : -90;
  const thresh = Number.isFinite(gateThresholdDb) ? gateThresholdDb : DEFAULT_VOICE_PREFS.gateThresholdDb;
  const floorDb = Number.isFinite(gateFloorDb) ? Math.max(-60, Math.min(-6, gateFloorDb)) : -16;
  const closedFloor = Math.pow(10, floorDb / 20);

  if (rnnoiseActive && !noiseGateOn) {
    if (db >= thresh) return 1.0;
    const kneeDb = 18;
    const t = Math.max(0, Math.min(1, (db - (thresh - kneeDb)) / kneeDb));
    return 0.5 + 0.5 * t;
  }

  if (noiseGateOn) {
    return db >= thresh ? 1.0 : closedFloor;
  }

  return 1.0;
}

/**
 * GPU-vendor-driver-only processing resolver.
 * Delegates neural denoising strictly to official installed GPU vendor drivers:
 *  - NVIDIA Broadcast (CUDA / Tensor Cores on RTX)
 *  - AMD Noise Suppression (Adrenalin GPU Compute on RX)
 *  - Intel GPU / OpenVINO audio driver (when detected)
 * Zero CPU neural fallback badges and zero fake GPU claims when no vendor mic driver is present.
 */
export function resolveProcessingEngine({
  gpuName = '',
  hasTensorCoreGpu = false,
  hasAmdRx = false,
  hasIntelGpu = false,
  gpuHardware = null,
  webGpuAdapter = null,
  installedOptions = [],
  inputDevices = [],
  selectedDeviceId = ''
} = {}) {
  const hasNvidiaInstalled = installedOptions.some((o) => o.id === 'nvidia_broadcast' && o.installed);
  const hasAmdInstalled = installedOptions.some((o) => o.id === 'amd_noise_suppression' && o.installed);
  const hasIntelInstalled = installedOptions.some((o) => o.id === 'intel_ai_audio' && o.installed);
  const selectedMic = inputDevices.find((d) => d.deviceId === selectedDeviceId);
  const selectedIsGpuMic = Boolean(selectedMic && isGpuMicLabel(selectedMic.label));
  const anyGpuMic = inputDevices.find((d) => isGpuMicLabel(d.label));

  const isIntel = Boolean(hasIntelGpu || hasIntelInstalled || gpuHardware?.vendor === 'intel' || /\bintel\b/i.test(gpuName));
  const isDiscreteGpu = Boolean(
    gpuHardware?.isDiscreteGpu ||
    hasTensorCoreGpu ||
    hasAmdRx ||
    (webGpuAdapter?.available && !webGpuAdapter.isFallback)
  );
  const gpuAvailable = hasNvidiaInstalled || hasAmdInstalled || hasIntelInstalled || Boolean(anyGpuMic);

  const isNvidiaVendor = hasNvidiaInstalled || /nvidia broadcast|rtx voice/i.test(anyGpuMic?.label || '');
  const isAmdVendor = !isNvidiaVendor && (hasAmdInstalled || /amd noise|amd streaming/i.test(anyGpuMic?.label || ''));
  const isIntelVendor = !isNvidiaVendor && !isAmdVendor && (hasIntelInstalled || /intel.*(?:audio|smart sound|openvino)/i.test(anyGpuMic?.label || ''));

  const vendorLabel = isNvidiaVendor
    ? 'NVIDIA Broadcast (CUDA / Tensor Cores)'
    : isAmdVendor
      ? 'AMD Noise Suppression (GPU Compute)'
      : isIntelVendor
        ? 'Intel GPU / OpenVINO Audio'
        : '';

  const shortActiveLabel = isNvidiaVendor
    ? 'NVIDIA Tensor Active'
    : isAmdVendor
      ? 'AMD GPU Active'
      : isIntelVendor
        ? 'Intel GPU Active'
        : 'GPU Mic Ready';

  const detectedBackend = isNvidiaVendor || hasTensorCoreGpu
    ? 'cuda_tensor'
    : isAmdVendor || hasAmdRx
      ? 'amd_compute'
      : isIntelVendor || isIntel
        ? 'intel_gpu'
        : isDiscreteGpu
          ? 'directml_vulkan'
          : 'none';

  if (gpuAvailable) {
    return {
      mode: 'gpu_hardware',
      useCpuRnnoise: false,
      gpuAvailable: true,
      gpuOffloadActive: true,
      isDiscreteGpu: isDiscreteGpu || isNvidiaVendor || isAmdVendor,
      computeBackend: detectedBackend,
      backendLabel: vendorLabel,
      label: `GPU Driver Active: ${vendorLabel}`,
      shortLabel: selectedIsGpuMic ? shortActiveLabel : 'GPU Mic Ready',
      reason: selectedIsGpuMic
        ? `Running ${vendorLabel} — neural denoising executes strictly on your GPU driver with zero app CPU neural load.`
        : `Detected ${vendorLabel}. Switch input mic to its GPU virtual device to enable full driver-level noise suppression.`,
      suggestedDeviceId: anyGpuMic?.deviceId || ''
    };
  }

  if (isDiscreteGpu) {
    const hwLabel = hasTensorCoreGpu
      ? 'NVIDIA RTX GPU Detected'
      : hasAmdRx
        ? 'AMD RX GPU Detected'
        : webGpuAdapter?.label
          ? `Discrete GPU (${webGpuAdapter.label})`
          : `${gpuName || 'Discrete GPU'}`;
    return {
      mode: 'gpu_driver_ready',
      useCpuRnnoise: false,
      gpuAvailable: false,
      gpuOffloadActive: false,
      isDiscreteGpu: true,
      computeBackend: detectedBackend,
      backendLabel: hwLabel,
      label: `${hwLabel} · No GPU Mic Driver`,
      shortLabel: 'GPU Driver Ready',
      reason: hasTensorCoreGpu
        ? 'RTX hardware detected. Install or start NVIDIA Broadcast to enable Tensor Core denoising. Voice shaping (Gain, EQ, Leveler, Limiter) remains active with zero CPU neural denoiser.'
        : hasAmdRx
          ? 'AMD Radeon RX hardware detected. Enable AMD Noise Suppression inside Adrenalin to activate GPU denoising. Voice shaping remains active cleanly.'
          : `${hwLabel} detected without an installed vendor GPU mic driver. Lightweight voice shaping stays active cleanly without CPU neural suppression.`,
      suggestedDeviceId: ''
    };
  }

  return {
    mode: 'no_gpu_mic_driver',
    useCpuRnnoise: false,
    gpuAvailable: false,
    gpuOffloadActive: false,
    isDiscreteGpu: false,
    computeBackend: isIntel ? 'intel_gpu' : 'none',
    backendLabel: isIntel ? 'Intel GPU (No Mic Driver)' : 'No GPU Mic Driver',
    label: 'No GPU Mic Driver Detected',
    shortLabel: 'No GPU Mic Driver',
    reason: 'No official NVIDIA, AMD, or Intel GPU noise-suppression mic driver detected on this PC. Lightweight studio shaping (Gain, Auto-Leveler, EQ, Limiter) stays available with zero CPU neural suppression.',
    suggestedDeviceId: ''
  };
}

/**
 * Pure 2-step calibration math (Quiet floor 3s + Normal speaking 3s).
 * Computes:
 *  - noiseGateDb (margin above ambient floor)
 *  - recommendedInputGainDb (aiming for clean -12 dBFS voice peak)
 *  - discordSensitivityDb (threshold to paste into Discord)
 */
export function computeTwoStepCalibration(quietSamplesDb = [], speechSamplesDb = []) {
  const qSorted = quietSamplesDb.filter(Number.isFinite).sort((a, b) => a - b);
  const sSorted = speechSamplesDb.filter(Number.isFinite).sort((a, b) => a - b);

  const hasQuiet = qSorted.length > 0;
  const hasSpeech = sSorted.length > 0;

  const rawFloor = hasQuiet ? qSorted[Math.floor(qSorted.length * 0.75)] : -62;
  const rawPeak = hasSpeech ? sSorted[Math.floor(sSorted.length * 0.9)] : -18;

  const noiseFloorDb = Math.max(-90, Math.min(-25, Math.round(rawFloor)));
  const speechPeakDb = Math.max(noiseFloorDb + 6, Math.min(0, Math.round(rawPeak)));
  const snrDb = Math.max(0, speechPeakDb - noiseFloorDb);

  const gateMargin = Math.max(6, Math.min(12, Math.round(snrDb * 0.28)));
  const gateDb = Math.max(MIN_GATE_THRESHOLD_DB, Math.min(MAX_GATE_THRESHOLD_DB, noiseFloorDb + gateMargin));

  // Target -12 dBFS speech peak for clean broadcast headroom without clipping
  const rawGainTrim = -12 - speechPeakDb;
  const recommendedGainDb = Math.max(-6, Math.min(12, Math.round(rawGainTrim * 2) / 2));

  let rating = 'Quiet room';
  let recommendedGateFloorDb = -16;
  let recommendedGateFloorLabel = 'Soft';
  if (noiseFloorDb >= -42) {
    rating = 'Loud room (fan / AC / keyboard)';
    recommendedGateFloorDb = -48;
    recommendedGateFloorLabel = 'Deep';
  } else if (noiseFloorDb >= -55) {
    rating = 'Moderate ambient noise';
    recommendedGateFloorDb = -30;
    recommendedGateFloorLabel = 'Tight';
  }

  let voiceLevelRating = 'Balanced level';
  if (speechPeakDb < -28) voiceLevelRating = 'Too quiet — adding gain trim';
  else if (speechPeakDb > -6) voiceLevelRating = 'Hot signal — trimming gain down';

  let quality = 'ok';
  let warning = '';
  if (!hasQuiet && !hasSpeech) {
    quality = 'empty';
    warning = 'No microphone samples were captured. Start Voice Studio and run the 6-second test again.';
  } else if (hasSpeech && rawPeak <= -78) {
    quality = 'low_signal';
    warning = 'No speech detected — check that your mic is unmuted and the right Input Mic is selected.';
  } else if (hasQuiet && hasSpeech && rawPeak - rawFloor < 8) {
    quality = 'low_snr';
    warning = 'Room noise is close to your voice volume. Speak closer to the mic and re-test for a cleaner gate.';
  }

  return {
    noiseFloorDb,
    speechPeakDb,
    snrDb,
    recommendedGateDb: gateDb,
    recommendedGateFloorDb,
    recommendedGateFloorLabel,
    recommendedGainDb,
    discordSensitivityDb: gateDb,
    rating,
    voiceLevelRating,
    quality,
    warning,
    quietSampleCount: qSorted.length,
    speechSampleCount: sSorted.length
  };
}

/**
 * Lightweight inline nudge for the Noise Gate & Gain Auto-Tune button.
 * Returns null when idle, muted, bypassed, or when no issue needs attention.
 */
export function computeAutoTuneHint({
  isActive = false,
  muted = false,
  bypassAll = false,
  inputDb = -90,
  gateThresholdDb = DEFAULT_VOICE_PREFS.gateThresholdDb,
  noiseGateOn = true,
  recalibrateHint = false
} = {}) {
  if (recalibrateHint) {
    return {
      id: 'mic_changed',
      tone: 'accent',
      label: 'Mic changed — re-tune',
      reason: 'Your active microphone changed since the last Auto-Tune measurement.'
    };
  }
  if (!isActive || muted || bypassAll) return null;
  if (Number.isFinite(inputDb) && inputDb >= -5) {
    return {
      id: 'clipping_hot',
      tone: 'amber',
      label: 'Hot signal — Auto-Tune',
      reason: 'Input is peaking near clipping. Run Auto-Tune to trim gain cleanly to −12 dBFS.'
    };
  }
  if (noiseGateOn && Number.isFinite(inputDb) && inputDb > -85 && inputDb < gateThresholdDb + 2 && inputDb >= -44) {
    return {
      id: 'noisy_floor',
      tone: 'amber',
      label: 'High room noise?',
      reason: 'Background level is close to your Noise Gate threshold. Run Auto-Tune to lock in the margin.'
    };
  }
  return null;
}

export function sanitizePresetName(name, fallback = 'My Preset') {
  const cleaned = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 28);
  return cleaned || fallback;
}

export function extractPresetSettings(prefs = {}) {
  const s = sanitizeVoicePrefs(prefs);
  return {
    rnnoiseOn: s.rnnoiseOn,
    rnnoiseStrength: s.rnnoiseStrength,
    toneGuardOn: s.toneGuardOn,
    tonePreserve: s.tonePreserve,
    autoLevelOn: s.autoLevelOn,
    inputGainDb: s.inputGainDb,
    limiterOn: s.limiterOn,
    highPassOn: s.highPassOn,
    highPassHz: s.highPassHz,
    eqOn: s.eqOn,
    eqLowDb: s.eqLowDb,
    eqMidDb: s.eqMidDb,
    eqHighDb: s.eqHighDb,
    deEsserOn: s.deEsserOn,
    deEsserDb: s.deEsserDb,
    noiseGateOn: s.noiseGateOn,
    gateThresholdDb: s.gateThresholdDb
  };
}

export function sanitizeCustomPresets(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && CUSTOM_PRESET_ID_RE.test(item.id)
      ? item.id
      : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label: sanitizePresetName(item.label, 'Custom Preset'),
      desc: 'Saved custom profile',
      custom: true,
      ...extractPresetSettings(item)
    });
    if (out.length >= MAX_CUSTOM_PRESETS) break;
  }
  return out;
}

export function createCustomPreset(name, prefs, suffix = Date.now().toString(36)) {
  const safeSuffix = String(suffix || Date.now().toString(36)).replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'p1';
  return {
    id: `custom:${safeSuffix}`,
    label: sanitizePresetName(name, 'Custom Preset'),
    desc: 'Saved custom profile',
    custom: true,
    ...extractPresetSettings(prefs)
  };
}

function normalizeMicLabel(label) {
  return String(label || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Matches a previously selected USB/audio microphone after unplug & replug.
 * Falls back to normalized label matching because browsers may rotate deviceId on reconnect.
 */
export function matchReconnectMic(devices = [], targetDeviceId = '', targetDeviceLabel = '') {
  const mics = Array.isArray(devices) ? devices.filter((d) => d && d.deviceId) : [];
  if (mics.length === 0) return null;
  if (targetDeviceId) {
    const exact = mics.find((d) => d.deviceId === targetDeviceId);
    if (exact) return exact;
  }
  const normTarget = normalizeMicLabel(targetDeviceLabel);
  if (normTarget && normTarget !== 'default') {
    const byLabel = mics.find((d) => normalizeMicLabel(d.label) === normTarget);
    if (byLabel) return byLabel;
  }
  return null;
}

/**
 * Checks whether the live AudioContext, microphone track, or Windows default mic
 * deviates from the 48 kHz studio/Discord/RNNoise standard.
 */
export function checkSampleRateMismatch({ contextRateHz = null, trackRateHz = null, windowsDefaultRateHz = null } = {}) {
  const expectedHz = 48000;
  const candidates = [
    { source: 'Microphone hardware', hz: Number(trackRateHz) },
    { source: 'Audio engine', hz: Number(contextRateHz) },
    { source: 'Windows default mic', hz: Number(windowsDefaultRateHz) }
  ];
  for (const c of candidates) {
    if (Number.isFinite(c.hz) && c.hz > 0 && Math.abs(c.hz - expectedHz) > 50) {
      const actualKhz = (c.hz / 1000).toFixed(c.hz % 1000 === 0 ? 0 : 1);
      return {
        mismatch: true,
        activeResample: true,
        expectedHz,
        actualHz: Math.round(c.hz),
        source: c.source,
        title: `${c.source} is running at ${actualKhz} kHz (auto-resampled to 48 kHz)`,
        fix: 'Streaming resampler converts native 8–192 kHz automatically to 48 kHz for RNNoise WASM + Loopback AEC. Matching 48 kHz in Windows Sound is optional for lowest latency.'
      };
    }
  }
  return {
    mismatch: false,
    expectedHz,
    actualHz: expectedHz,
    source: '',
    title: '',
    fix: ''
  };
}

/**
 * Serializes custom voice presets to a portable, versioned JSON document.
 */
export function exportPresetsJson(customPresets = []) {
  const safeList = sanitizeCustomPresets(customPresets);
  return JSON.stringify({
    format: 'skullneel-voice-presets',
    version: 1,
    exportedAt: new Date().toISOString(),
    presets: safeList.map((p) => ({
      label: p.label,
      ...extractPresetSettings(p)
    }))
  }, null, 2);
}

/**
 * Parses and sanitizes an imported preset JSON document, merging cleanly with
 * existing custom presets while preventing ID/name collisions and enforcing the max-12 cap.
 */
export function parseImportedPresetsJson(jsonText, existingPresets = []) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: 'Preset file is empty.', presets: [], addedCount: 0 };
  }
  if (jsonText.length > 100_000) {
    return { ok: false, error: 'Preset file is too large (max 100 KB).', presets: [], addedCount: 0 };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Invalid JSON file format.', presets: [], addedCount: 0 };
  }

  const rawItems = Array.isArray(parsed)
    ? parsed
    : (parsed && Array.isArray(parsed.presets) ? parsed.presets : null);
  if (!rawItems || rawItems.length === 0) {
    return { ok: false, error: 'No presets found in file.', presets: [], addedCount: 0 };
  }

  const base = sanitizeCustomPresets(existingPresets);
  const existingLabels = new Set(base.map((p) => p.label.toLowerCase()));
  const existingIds = new Set(base.map((p) => p.id));
  const merged = [...base];
  let addedCount = 0;

  for (let i = 0; i < rawItems.length; i += 1) {
    if (merged.length >= MAX_CUSTOM_PRESETS) break;
    const item = rawItems[i];
    if (!item || typeof item !== 'object') continue;
    const baseLabel = sanitizePresetName(item.label || item.name, '');
    if (!baseLabel) continue;

    // Collision-safe label suffixing (e.g., "Stream" -> "Stream (2)")
    let finalLabel = baseLabel;
    if (existingLabels.has(finalLabel.toLowerCase())) {
      let n = 2;
      while (n < 99) {
        const suffix = ` (${n})`;
        const candidate = `${baseLabel.slice(0, 28 - suffix.length)}${suffix}`;
        if (!existingLabels.has(candidate.toLowerCase())) {
          finalLabel = candidate;
          break;
        }
        n += 1;
      }
      if (existingLabels.has(finalLabel.toLowerCase())) continue;
    }

    const baseSuffix = `${Date.now().toString(36)}_${i}`;
    let created = createCustomPreset(finalLabel, item, baseSuffix);
    if (existingIds.has(created.id)) {
      created = createCustomPreset(finalLabel, item, `${baseSuffix}x`);
    }
    existingLabels.add(finalLabel.toLowerCase());
    existingIds.add(created.id);
    merged.push(created);
    addedCount += 1;
  }

  if (addedCount === 0) {
    const capHit = base.length >= MAX_CUSTOM_PRESETS;
    return {
      ok: false,
      error: capHit ? `Custom preset limit reached (max ${MAX_CUSTOM_PRESETS}). Delete one to import.` : 'No valid presets found in file.',
      presets: base,
      addedCount: 0
    };
  }

  return { ok: true, error: '', presets: merged, addedCount };
}


