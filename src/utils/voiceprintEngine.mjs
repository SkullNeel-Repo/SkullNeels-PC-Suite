/**
 * Pure Local Acoustic Voiceprint Matcher & Per-Mic Auto-Recall Profile Store
 * (100% user-mode, zero network, zero raw audio retention).
 *
 * Honesty note:
 * - This lightweight local matcher computes an L2-normalized 20-dim acoustic fingerprint
 *   (16 log-mel spectral shape bands + normalized F0 pitch median/spread + centroid + tilt)
 *   averaged strictly over voiced speech frames.
 * - Raw enrollment PCM is discarded immediately after extracting the vector.
 * - Works offline with zero downloads to suppress non-enrolled speakers during solo speech
 *   and pauses (different pitch/timbre). True overlapping same-gender neural separation
 *   uses the optional CAM++ ONNX pack once the ONNX Web Worker runtime is bundled.
 */

export const MIC_PROFILES_STORAGE_KEY = 'sn_voice_studio_mic_profiles_v1';
const MAX_MIC_PROFILES = 16;
const VOICEPRINT_DIM = 20;
const MEL_BANDS = 16;
const VALID_STRICTNESS = new Set(['off', 'balanced', 'strict']);

function hzToMel(hz) {
  return 2595 * Math.log10(1 + Math.max(0, hz) / 700);
}

function melToHz(mel) {
  return 700 * (Math.pow(10, mel / 2595) - 1);
}

function computeGoertzelEnergy(frame, n, sr, hz) {
  const w = (2 * Math.PI * hz) / sr;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < n; i += 1) {
    const s0 = frame[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const p = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return Math.max(1e-12, p / (n * n));
}

/**
 * Estimates fundamental pitch (F0 in Hz) via normalized autocorrelation over [70, 360] Hz.
 * Returns 0 when the frame is unvoiced/noisy.
 */
function estimateFramePitchHz(frame, n, sr) {
  const minLag = Math.max(16, Math.floor(sr / 360));
  const maxLag = Math.min(Math.floor(n * 0.6), Math.floor(sr / 70));
  if (maxLag <= minLag) return 0;

  let energy0 = 0;
  for (let i = 0; i < n; i += 1) energy0 += frame[i] * frame[i];
  if (energy0 < 1e-6) return 0;

  let bestLag = 0;
  let bestCorr = 0;
  // Step by 2 for fast CPU execution while maintaining < 2% pitch precision @ 48 kHz
  for (let lag = minLag; lag <= maxLag; lag += 2) {
    let dot = 0;
    let e1 = 0;
    let e2 = 0;
    const lim = n - lag;
    for (let i = 0; i < lim; i += 2) {
      const a = frame[i];
      const b = frame[i + lag];
      dot += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const norm = dot / Math.sqrt(Math.max(1e-12, e1 * e2));
    if (norm > bestCorr) {
      bestCorr = norm;
      bestLag = lag;
    }
  }
  if (bestCorr < 0.42 || bestLag <= 0) return 0;
  return sr / bestLag;
}

// Pre-compute 16 mel center frequencies (90 Hz -> 6800 Hz)
const MEL_CENTERS_HZ = (() => {
  const lo = hzToMel(90);
  const hi = hzToMel(6800);
  const arr = new Float32Array(MEL_BANDS);
  for (let b = 0; b < MEL_BANDS; b += 1) {
    arr[b] = melToHz(lo + ((hi - lo) * b) / (MEL_BANDS - 1));
  }
  return arr;
})();

function l2Normalize(vec) {
  let sq = 0;
  for (let i = 0; i < vec.length; i += 1) sq += vec[i] * vec[i];
  const norm = Math.sqrt(sq);
  if (norm < 1e-9) return vec;
  const out = new Array(vec.length);
  for (let i = 0; i < vec.length; i += 1) {
    out[i] = Math.round((vec[i] / norm) * 10000) / 10000;
  }
  return out;
}

/**
 * Extracts a compact, L2-normalized 20-dim acoustic speaker fingerprint from mono PCM.
 * Never retains raw audio samples.
 */
export function extractVoiceprint(samples, sampleRate = 48000, opts = {}) {
  const nTotal = samples?.length || 0;
  const sr = Number(sampleRate) || 48000;
  const frameLen = Math.max(512, Math.round(sr * 0.025)); // 25 ms frame
  const hop = Math.round(frameLen * 0.8); // 20 ms hop
  const minVoicedFrames = Math.max(3, Number(opts.minVoicedFrames) || 12);

  if (nTotal < frameLen * 3) {
    return { ok: false, error: 'Recording too short — speak normally for at least 3–5 seconds.', voicedFrames: 0, durationSec: 0, quality: 'poor', vector: null };
  }

  const bandSum = new Float64Array(MEL_BANDS);
  const frame = new Float32Array(frameLen);
  const pitches = [];
  let centroidSum = 0;
  let tiltSum = 0;
  let voicedFrames = 0;

  for (let start = 0; start + frameLen <= nTotal; start += hop) {
    let sq = 0;
    let zcr = 0;
    for (let i = 0; i < frameLen; i += 1) {
      const s = samples[start + i];
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (frameLen - 1)));
      frame[i] = s * w;
      sq += s * s;
      if (i > 0 && ((samples[start + i - 1] >= 0) !== (s >= 0))) zcr += 1;
    }
    const rms = Math.sqrt(sq / frameLen);
    const zcrRate = zcr / frameLen;
    // Voiced speech gate: >= -48 dBFS and exclude unvoiced hiss / silence
    if (rms < 0.004 || zcrRate > 0.28) continue;

    const pitch = estimateFramePitchHz(frame, frameLen, sr);
    if (pitch <= 0) continue;

    let logSum = 0;
    const frameBands = new Float64Array(MEL_BANDS);
    let weightedFreq = 0;
    let totalE = 1e-12;
    for (let b = 0; b < MEL_BANDS; b += 1) {
      const e = computeGoertzelEnergy(frame, frameLen, sr, MEL_CENTERS_HZ[b]);
      const lv = Math.log(e);
      frameBands[b] = lv;
      logSum += lv;
      weightedFreq += e * MEL_CENTERS_HZ[b];
      totalE += e;
    }
    const meanLog = logSum / MEL_BANDS;
    for (let b = 0; b < MEL_BANDS; b += 1) {
      bandSum[b] += frameBands[b] - meanLog; // CMN makes vector invariant to Gain slider!
    }

    pitches.push(pitch);
    centroidSum += (weightedFreq / totalE) / 4000;
    tiltSum += (frameBands[MEL_BANDS - 1] + frameBands[MEL_BANDS - 2] - frameBands[0] - frameBands[1]) * 0.25;
    voicedFrames += 1;
  }

  const durationSec = Math.round((nTotal / sr) * 10) / 10;
  if (voicedFrames < minVoicedFrames) {
    return {
      ok: false,
      error: `Only ${voicedFrames} voiced frames detected — speak closer to your mic and try again.`,
      voicedFrames,
      durationSec,
      quality: 'poor',
      vector: null
    };
  }

  pitches.sort((a, b) => a - b);
  const medianF0 = pitches[Math.floor(pitches.length * 0.5)];
  const p25 = pitches[Math.floor(pitches.length * 0.25)];
  const p75 = pitches[Math.floor(pitches.length * 0.75)];
  const f0Norm = (medianF0 - 175) / 100; // scaled pitch identity anchor
  const f0Spread = Math.min(2, (p75 - p25) / 60);

  const rawVec = new Array(VOICEPRINT_DIM);
  for (let b = 0; b < MEL_BANDS; b += 1) {
    rawVec[b] = bandSum[b] / voicedFrames;
  }
  rawVec[16] = f0Norm * 2.2;
  rawVec[17] = f0Spread * 0.8;
  rawVec[18] = (centroidSum / voicedFrames) * 1.4;
  rawVec[19] = (tiltSum / voicedFrames) * 0.5;

  const vector = l2Normalize(rawVec);
  const quality = voicedFrames >= 45 ? 'good' : voicedFrames >= 20 ? 'fair' : 'low';

  return {
    ok: true,
    error: '',
    vector,
    pitchMedianHz: Math.round(medianF0),
    voicedFrames,
    durationSec,
    quality,
    matcherKind: 'acoustic_local',
    enrolledAt: Date.now()
  };
}

/**
 * Computes cosine similarity between an enrolled 20-dim voiceprint vector and a live audio chunk.
 * Returns { hasSpeech, score (0..1), matched, rawCosine }.
 */
export function scoreVoiceprintSimilarity(enrolledVec, chunkSamples, sampleRate = 48000, strictness = 'strict') {
  if (!Array.isArray(enrolledVec) || enrolledVec.length !== VOICEPRINT_DIM) {
    return { hasSpeech: false, score: 1, matched: true, rawCosine: 1 };
  }
  const probe = extractVoiceprint(chunkSamples, sampleRate, { minVoicedFrames: 3 });
  if (!probe.ok || !probe.vector) {
    return { hasSpeech: false, score: 0, matched: false, rawCosine: 0 };
  }

  let dot = 0;
  let ea = 0;
  let eb = 0;
  for (let i = 0; i < VOICEPRINT_DIM; i += 1) {
    const a = Number(enrolledVec[i]) || 0;
    const b = probe.vector[i];
    dot += a * b;
    ea += a * a;
    eb += b * b;
  }
  const cos = dot / Math.sqrt(Math.max(1e-12, ea * eb));
  // Map cosine [-0.2, 0.96] -> readable [0, 1] confidence score
  const score = Math.max(0, Math.min(1, (cos + 0.15) / 1.05));
  const threshold = strictness === 'balanced' ? 0.58 : 0.72;
  return {
    hasSpeech: true,
    score: Math.round(score * 1000) / 1000,
    matched: score >= threshold,
    rawCosine: Math.round(cos * 1000) / 1000,
    pitchMedianHz: probe.pitchMedianHz
  };
}

/**
 * Computes a stable normalized key for Per-Mic Auto-Recall profiles.
 */
export function buildPerMicKey(deviceId = '', deviceLabel = '') {
  const cleanLabel = String(deviceLabel || '')
    .toLowerCase()
    .replace(/^(?:default|communications)\s*-\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
  if (cleanLabel && cleanLabel !== 'default') return `lbl:${cleanLabel}`;
  const cleanId = String(deviceId || '').trim().slice(0, 96);
  return cleanId ? `id:${cleanId}` : 'default';
}

export function sanitizePerMicProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const key = typeof raw.key === 'string' && raw.key.trim() ? raw.key.trim().slice(0, 110) : '';
  if (!key) return null;
  const hasNeuralVec = raw.voiceprint
    && Array.isArray(raw.voiceprint.neuralVector)
    && raw.voiceprint.neuralVector.length >= 32
    && raw.voiceprint.neuralVector.length <= 512;
  const vp = raw.voiceprint && Array.isArray(raw.voiceprint.vector) && raw.voiceprint.vector.length === VOICEPRINT_DIM
    ? {
        vector: raw.voiceprint.vector.map((v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 10000) / 10000 : 0)),
        neuralVector: hasNeuralVec
          ? raw.voiceprint.neuralVector.map((v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100000) / 100000 : 0))
          : null,
        neuralDim: hasNeuralVec ? raw.voiceprint.neuralVector.length : 0,
        pitchMedianHz: Number(raw.voiceprint.pitchMedianHz) || 0,
        voicedFrames: Number(raw.voiceprint.voicedFrames) || 0,
        durationSec: Number(raw.voiceprint.durationSec) || 0,
        quality: ['good', 'fair', 'low'].includes(raw.voiceprint.quality) ? raw.voiceprint.quality : 'fair',
        matcherKind: hasNeuralVec && raw.voiceprint.matcherKind === 'campplus_onnx' ? 'campplus_onnx' : 'acoustic_local',
        enrolledAt: Number(raw.voiceprint.enrolledAt) || Date.now()
      }
    : null;
  return {
    key,
    label: String(raw.label || key).slice(0, 120),
    updatedAt: Number(raw.updatedAt) || Date.now(),
    inputGainDb: Number.isFinite(Number(raw.inputGainDb)) ? Math.max(-12, Math.min(18, Number(raw.inputGainDb))) : 0,
    engineMode: ['auto', 'rnnoise_wasm', 'gpu_driver', 'transparent'].includes(raw.engineMode) ? raw.engineMode : 'auto',
    presetId: typeof raw.presetId === 'string' ? raw.presetId.slice(0, 40) : 'original',
    voiceFocusMode: ['gentle', 'balanced', 'strong'].includes(raw.voiceFocusMode) ? raw.voiceFocusMode : 'balanced',
    dynamicDeEsserOn: Boolean(raw.dynamicDeEsserOn),
    dynamicDeEsserDb: Number.isFinite(Number(raw.dynamicDeEsserDb)) ? Math.max(-12, Math.min(0, Number(raw.dynamicDeEsserDb))) : -4.5,
    plosiveGuardOn: typeof raw.plosiveGuardOn === 'boolean' ? raw.plosiveGuardOn : true,
    deReverbStrength: Number.isFinite(Number(raw.deReverbStrength)) ? Math.max(0, Math.min(1, Number(raw.deReverbStrength))) : 0,
    tseStrictness: VALID_STRICTNESS.has(raw.tseStrictness) ? raw.tseStrictness : 'strict',
    voiceprint: vp
  };
}

export function loadPerMicProfilesMap(storage) {
  try {
    const raw = storage?.getItem?.(MIC_PROFILES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out = {};
    let count = 0;
    for (const [k, v] of Object.entries(parsed)) {
      if (count >= MAX_MIC_PROFILES) break;
      const safe = sanitizePerMicProfile({ ...(v || {}), key: k });
      if (safe) {
        out[safe.key] = safe;
        count += 1;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function savePerMicProfileEntry(profilesMap, entry) {
  const safe = sanitizePerMicProfile(entry);
  if (!safe) return profilesMap || {};
  const next = { ...(profilesMap || {}), [safe.key]: { ...safe, updatedAt: Date.now() } };
  const keys = Object.keys(next);
  if (keys.length > MAX_MIC_PROFILES) {
    keys.sort((a, b) => (next[a].updatedAt || 0) - (next[b].updatedAt || 0));
    while (keys.length > MAX_MIC_PROFILES) {
      const oldest = keys.shift();
      delete next[oldest];
    }
  }
  return next;
}
