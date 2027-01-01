/**
 * Lightweight per-microphone settings auto-recall store (zero biometric/voiceprint data).
 * Remembers each physical mic's preferred Gain, Tone Focus, HPF, De-Esser, De-Reverb, and AEC settings.
 */

export const MIC_PROFILES_STORAGE_KEY = 'sn_voice_studio_mic_profiles_v2';
const MAX_MIC_PROFILES = 16;

export function buildPerMicKey(deviceId = '', label = '') {
  const cleanLabel = String(label || '')
    .trim()
    .replace(/^(?:default|communications)\s*-\s*/i, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 120);
  if (cleanLabel) return `lbl:${cleanLabel}`;
  const cleanId = String(deviceId || '').trim().slice(0, 120);
  return cleanId ? `id:${cleanId}` : '';
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeMicEntry(key, v) {
  const mode = v.loopbackAecMode === 'off' || v.loopbackAecMode === 'balanced' || v.loopbackAecMode === 'aggressive'
    ? v.loopbackAecMode
    : 'aggressive';
  return {
    key,
    label: String(v.label || '').slice(0, 120),
    inputGainDb: Number.isFinite(Number(v.inputGainDb)) ? Math.max(-12, Math.min(18, Number(v.inputGainDb))) : 0,
    engineMode: typeof v.engineMode === 'string' ? v.engineMode : 'auto',
    voiceFocusMode: typeof v.voiceFocusMode === 'string' ? v.voiceFocusMode : 'strong',
    gateThresholdDb: clampInt(v.gateThresholdDb, -75, -18, -52),
    gateFloorDb: clampInt(v.gateFloorDb, -60, -6, -16),
    highPassHz: clampInt(v.highPassHz, 40, 180, 80),
    dynamicDeEsserOn: Boolean(v.dynamicDeEsserOn),
    dynamicDeEsserDb: Number.isFinite(Number(v.dynamicDeEsserDb)) ? Math.max(-12, Math.min(0, Number(v.dynamicDeEsserDb))) : -4.5,
    plosiveGuardOn: typeof v.plosiveGuardOn === 'boolean' ? v.plosiveGuardOn : true,
    deReverbStrength: Number.isFinite(Number(v.deReverbStrength)) ? Math.max(0, Math.min(1, Number(v.deReverbStrength))) : 0,
    loopbackAecOn: typeof v.loopbackAecOn === 'boolean' ? v.loopbackAecOn : true,
    loopbackAecMode: mode,
    zeroLeakMode: typeof v.zeroLeakMode === 'boolean' ? v.zeroLeakMode : mode === 'aggressive',
    zeroLeakFloorDb: clampInt(v.zeroLeakFloorDb, -60, -16, mode === 'aggressive' ? -60 : -32),
    hfLeakSuppress: typeof v.hfLeakSuppress === 'boolean' ? v.hfLeakSuppress : true,
    studioNsOn: typeof v.studioNsOn === 'boolean' ? v.studioNsOn : true,
    transientSuppressOn: typeof v.transientSuppressOn === 'boolean' ? v.transientSuppressOn : true,
    tonalCleanerOn: typeof v.tonalCleanerOn === 'boolean' ? v.tonalCleanerOn : true,
    comfortNoiseOn: typeof v.comfortNoiseOn === 'boolean' ? v.comfortNoiseOn : true,
    echoCancel: Boolean(v.echoCancel),
    updatedAt: Number(v.updatedAt) || Date.now()
  };
}

export function loadPerMicProfilesMap(storage = null) {
  try {
    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return {};
    const raw = store.getItem(MIC_PROFILES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!k || typeof v !== 'object' || !v) continue;
      out[k] = normalizeMicEntry(k, v);
    }
    return out;
  } catch {
    return {};
  }
}

export function savePerMicProfileEntry(prevMap, entry) {
  const base = prevMap && typeof prevMap === 'object' ? { ...prevMap } : {};
  if (!entry || !entry.key) return base;
  base[entry.key] = normalizeMicEntry(entry.key, {
    ...(base[entry.key] || {}),
    ...entry,
    updatedAt: Date.now()
  });
  const keys = Object.keys(base);
  if (keys.length > MAX_MIC_PROFILES) {
    keys.sort((a, b) => (base[a].updatedAt || 0) - (base[b].updatedAt || 0));
    while (keys.length > MAX_MIC_PROFILES) {
      delete base[keys.shift()];
    }
  }
  return base;
}
