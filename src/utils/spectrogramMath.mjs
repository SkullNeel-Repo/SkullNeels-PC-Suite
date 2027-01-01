/**
 * Pure audio spectrogram math & frequency band isolation helpers.
 * Zero DOM/React dependencies — strictly deterministic and unit-testable.
 * All frequencies operate in Hz against a configurable sampleRate (default 48 kHz).
 */

export const SPECTROGRAM_BANDS = [
  {
    id: 'rumble',
    label: 'Rumble / Hum',
    shortLabel: 'Rumble',
    minHz: 20,
    maxHz: 100,
    rangeText: '20–100 Hz',
    role: 'suppress',
    purpose: 'AC hum, desk thumps & low-end rumble'
  },
  {
    id: 'vocal',
    label: 'Vocal Core',
    shortLabel: 'Vocal',
    minHz: 100,
    maxHz: 3500,
    rangeText: '100 Hz–3.5 kHz',
    role: 'preserve',
    purpose: 'Fundamental pitch, warmth & natural speech'
  },
  {
    id: 'presence',
    label: 'Presence / Sibilance',
    shortLabel: 'Presence',
    minHz: 3500,
    maxHz: 8000,
    rangeText: '3.5–8 kHz',
    role: 'shape',
    purpose: 'Articulation & harsh sibilance taming'
  },
  {
    id: 'air',
    label: 'Air / Hiss',
    shortLabel: 'Air / Hiss',
    minHz: 8000,
    maxHz: 24000,
    rangeText: '8–24 kHz',
    role: 'suppress',
    purpose: 'Fan hiss, coil whine & static floor'
  }
];

export const SPECTROGRAM_MODES = [
  { id: 'split', label: 'Split Raw / Clean' },
  { id: 'delta', label: 'Suppression Δ' },
  { id: 'raw', label: 'Raw Input' },
  { id: 'clean', label: 'Cleaned Output' }
];

export const SPECTROGRAM_SCALES = [
  { id: 'log', label: 'Log' },
  { id: 'linear', label: 'Linear' }
];

export const SPECTROGRAM_TICK_FREQS = [60, 100, 300, 1000, 3500, 8000, 16000];

const MIN_DB = -90;
const MAX_DB = 0;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function formatFrequency(hz) {
  const f = Number(hz);
  if (!Number.isFinite(f) || f <= 0) return '0 Hz';
  if (f >= 1000) {
    const khz = f / 1000;
    return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
  }
  return `${Math.round(f)} Hz`;
}

export function formatDbReadout(db, showSign = false) {
  const n = Number(db);
  if (!Number.isFinite(n)) return '—';
  const rounded = Math.round(n * 10) / 10;
  if (showSign) {
    if (Math.abs(rounded) < 0.05) return '0.0 dB';
    return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
  }
  if (rounded <= -89.5) return '-90 dB';
  return `${Math.round(rounded)} dB`;
}

export function byteEnergyToDb(byteVal) {
  const norm = clamp((Number(byteVal) || 0) / 255, 0, 1);
  return MIN_DB + norm * (MAX_DB - MIN_DB);
}

export function binToFrequency(binIndex, binCount, sampleRate = 48000) {
  const count = Math.max(1, Number(binCount) || 1);
  const nyquist = Math.max(100, (Number(sampleRate) || 48000) / 2);
  return (clamp(Number(binIndex) || 0, 0, count) / count) * nyquist;
}

/**
 * Maps a frequency (Hz) to a canvas vertical pixel coordinate (0 = top/high, height = bottom/low).
 */
export function frequencyToRow(freqHz, height, scale = 'log', minHz = 20, maxHz = 24000) {
  const h = Math.max(1, Number(height) || 1);
  const lo = Math.max(1, Number(minHz) || 20);
  const hi = Math.max(lo + 1, Number(maxHz) || 24000);
  const f = clamp(Number(freqHz) || lo, lo, hi);

  const norm = scale === 'linear'
    ? (f - lo) / (hi - lo)
    : (Math.log(f) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));

  return (1 - clamp(norm, 0, 1)) * (h - 1);
}

/**
 * Inverse mapping from canvas pixel row back to frequency (Hz).
 */
export function rowToFrequency(y, height, scale = 'log', minHz = 20, maxHz = 24000) {
  const h = Math.max(1, Number(height) || 1);
  const lo = Math.max(1, Number(minHz) || 20);
  const hi = Math.max(lo + 1, Number(maxHz) || 24000);
  const norm = 1 - clamp((Number(y) || 0) / Math.max(1, h - 1), 0, 1);

  if (scale === 'linear') {
    return lo + norm * (hi - lo);
  }
  return lo * Math.pow(hi / lo, norm);
}

/**
 * Finds the frequency band metadata containing a given frequency (Hz).
 */
export function findBandForFrequency(freqHz, sampleRate = 48000) {
  const nyquist = Math.max(100, (Number(sampleRate) || 48000) / 2);
  const f = clamp(Number(freqHz) || 0, 0, nyquist);
  for (let i = 0; i < SPECTROGRAM_BANDS.length; i += 1) {
    const b = SPECTROGRAM_BANDS[i];
    if (f >= b.minHz && (f < b.maxHz || i === SPECTROGRAM_BANDS.length - 1)) {
      return b;
    }
  }
  return SPECTROGRAM_BANDS[1];
}

/**
 * Linearly interpolates normalized FFT byte magnitude [0..1] at any exact frequency (Hz).
 */
export function sampleSpectrumAtFrequency(bins, freqHz, sampleRate = 48000) {
  if (!bins || !bins.length) return 0;
  const count = bins.length;
  const nyquist = Math.max(100, (Number(sampleRate) || 48000) / 2);
  const f = clamp(Number(freqHz) || 0, 0, nyquist);
  const exactIdx = (f / nyquist) * (count - 1);
  const idx0 = Math.floor(exactIdx);
  const idx1 = Math.min(count - 1, idx0 + 1);
  const frac = exactIdx - idx0;
  const v0 = (Number(bins[idx0]) || 0) / 255;
  const v1 = (Number(bins[idx1]) || 0) / 255;
  return clamp(v0 + (v1 - v0) * frac, 0, 1);
}

/**
 * Returns axis tick metadata with normalized vertical positions (0 = top, 1 = bottom).
 */
export function computeSpectrogramTicks(sampleRate = 48000, scale = 'log') {
  const maxHz = Math.max(1000, (Number(sampleRate) || 48000) / 2);
  return SPECTROGRAM_TICK_FREQS
    .filter((f) => f >= 20 && f <= maxHz)
    .map((freqHz) => ({
      freqHz,
      label: formatFrequency(freqHz),
      yNorm: frequencyToRow(freqHz, 1000, scale, 20, maxHz) / 999
    }));
}

/**
 * Computes real per-band energy & suppression delta metrics from raw vs cleaned FFT bins.
 * Accepts either true dBFS Float32Array (`getFloatFrequencyData`, range -100..0 dB)
 * or legacy byte Uint8Array (`getByteFrequencyData`, range 0..255).
 * Includes ALL active bands (including Vocal Core for echo/bleed cuts) in `overallSuppressionDb`.
 */
export function computeBandIsolationMetrics(rawBins, cleanBins, sampleRate = 48000) {
  const sr = Math.max(8000, Number(sampleRate) || 48000);
  const nyquist = sr / 2;
  const binCount = Math.max(rawBins?.length || 0, cleanBins?.length || 0);
  const isFloatDbfs = (rawBins instanceof Float32Array) || (cleanBins instanceof Float32Array);

  if (binCount === 0) {
    return {
      bands: SPECTROGRAM_BANDS.map((b) => ({
        ...b,
        rawDb: MIN_DB,
        cleanDb: MIN_DB,
        deltaDb: 0,
        attenuationDb: 0,
        rawNorm: 0,
        cleanNorm: 0,
        status: 'idle'
      })),
      overallSuppressionDb: 0,
      noiseOnlySuppressionDb: 0,
      vocalPreservationPct: 100
    };
  }

  const bands = SPECTROGRAM_BANDS.map((band) => {
    const bMax = Math.min(band.maxHz, nyquist);
    const startIdx = Math.max(0, Math.floor((band.minHz / nyquist) * (binCount - 1)));
    const endIdx = Math.min(binCount - 1, Math.ceil((bMax / nyquist) * (binCount - 1)));

    let rawPwrSum = 0;
    let cleanPwrSum = 0;
    let n = 0;
    for (let i = startIdx; i <= endIdx; i += 1) {
      if (isFloatDbfs) {
        const rDb = Number.isFinite(rawBins?.[i]) ? clamp(rawBins[i], -120, 0) : -120;
        const cDb = Number.isFinite(cleanBins?.[i]) ? clamp(cleanBins[i], -120, 0) : -120;
        rawPwrSum += Math.pow(10, rDb / 10);
        cleanPwrSum += Math.pow(10, cDb / 10);
      } else {
        const r = clamp((Number(rawBins?.[i]) || 0) / 255, 0, 1);
        const c = clamp((Number(cleanBins?.[i]) || 0) / 255, 0, 1);
        rawPwrSum += r * r;
        cleanPwrSum += c * c;
      }
      n += 1;
    }

    let rawDb;
    let cleanDb;
    let rawNorm;
    let cleanNorm;
    if (isFloatDbfs) {
      const rAvg = n > 0 ? rawPwrSum / n : 0;
      const cAvg = n > 0 ? cleanPwrSum / n : 0;
      rawDb = rAvg > 1e-12 ? clamp(10 * Math.log10(rAvg), MIN_DB, MAX_DB) : MIN_DB;
      cleanDb = cAvg > 1e-12 ? clamp(10 * Math.log10(cAvg), MIN_DB, MAX_DB) : MIN_DB;
      rawNorm = clamp((rawDb - MIN_DB) / (MAX_DB - MIN_DB), 0, 1);
      cleanNorm = clamp((cleanDb - MIN_DB) / (MAX_DB - MIN_DB), 0, 1);
    } else {
      rawNorm = n > 0 ? Math.sqrt(rawPwrSum / n) : 0;
      cleanNorm = n > 0 ? Math.sqrt(cleanPwrSum / n) : 0;
      rawDb = MIN_DB + rawNorm * (MAX_DB - MIN_DB);
      cleanDb = MIN_DB + cleanNorm * (MAX_DB - MIN_DB);
    }
    const deltaDb = Math.round((cleanDb - rawDb) * 10) / 10;
    const attenuationDb = Math.max(0, Math.round((rawDb - cleanDb) * 10) / 10);

    let status = 'idle';
    if (rawDb > MIN_DB + 4) {
      if (band.role === 'suppress') {
        status = attenuationDb >= 4 ? 'suppressed' : 'monitoring';
      } else if (band.role === 'preserve') {
        status = attenuationDb <= 4.5 ? 'preserved' : 'trimmed';
      } else {
        status = attenuationDb >= 3 ? 'tamed' : 'balanced';
      }
    }

    return {
      ...band,
      rawDb: Math.round(rawDb * 10) / 10,
      cleanDb: Math.round(cleanDb * 10) / 10,
      deltaDb,
      attenuationDb,
      rawNorm,
      cleanNorm,
      status
    };
  });

  // Noise suppression summary averages active non-vocal edge bands (rumble + air)
  const activeNoiseBands = bands.filter((b) => b.role === 'suppress' && b.rawDb > MIN_DB + 6);
  const noiseOnlySuppressionDb = activeNoiseBands.length > 0
    ? Math.round((activeNoiseBands.reduce((acc, b) => acc + b.attenuationDb, 0) / activeNoiseBands.length) * 10) / 10
    : 0;

  // Overall active suppression includes ALL active bands (including Vocal Core where YouTube/Discord echo lives!)
  const activeAllBands = bands.filter((b) => b.rawDb > MIN_DB + 6);
  const overallSuppressionDb = activeAllBands.length > 0
    ? Math.round((activeAllBands.reduce((acc, b) => acc + b.attenuationDb, 0) / activeAllBands.length) * 10) / 10
    : 0;

  // Vocal preservation compares cleaned vs raw linear amplitude inside the Vocal Core band (100–3500 Hz)
  const vocal = bands.find((b) => b.id === 'vocal');
  const vocalPreservationPct = vocal && (isFloatDbfs ? vocal.rawDb > MIN_DB + 8 : vocal.rawNorm > 0.04)
    ? Math.round(clamp((isFloatDbfs ? Math.pow(10, (vocal.cleanDb - vocal.rawDb) / 20) : (vocal.cleanNorm / vocal.rawNorm)) * 100, 0, 100))
    : 100;

  return {
    bands,
    overallSuppressionDb,
    noiseOnlySuppressionDb,
    vocalPreservationPct
  };
}

/**
 * Converts a true dBFS value (-100..0 dB) to normalized display magnitude [0..1] for spectrogram rendering.
 */
export function dbfsToNorm(db) {
  if (!Number.isFinite(db)) return 0;
  return clamp((db - MIN_DB) / (MAX_DB - MIN_DB), 0, 1);
}

/**
 * Linearly interpolates normalized FFT magnitude [0..1] at any exact frequency (Hz) from either
 * true dBFS Float32Array or legacy byte Uint8Array.
 */
export function sampleFloatSpectrumAtFrequency(floatBins, freqHz, sampleRate = 48000) {
  if (!floatBins || !floatBins.length) return 0;
  const count = floatBins.length;
  const nyquist = Math.max(100, (Number(sampleRate) || 48000) / 2);
  const f = clamp(Number(freqHz) || 0, 0, nyquist);
  const exactIdx = (f / nyquist) * (count - 1);
  const idx0 = Math.floor(exactIdx);
  const idx1 = Math.min(count - 1, idx0 + 1);
  const frac = exactIdx - idx0;
  const v0 = dbfsToNorm(floatBins[idx0]);
  const v1 = dbfsToNorm(floatBins[idx1]);
  return clamp(v0 + (v1 - v0) * frac, 0, 1);
}

/**
 * Perceptually legible, studio-grade color ramp for spectrogram columns.
 * Returns [r, g, b, a] bytes suitable for direct ImageData writes.
 *  - 'clean': deep charcoal-navy -> slate-teal -> warm amber -> bright ivory
 *  - 'raw':   deep charcoal -> cool slate -> dusty blue -> silver-white
 *  - 'delta': deep charcoal -> emerald (gentle carve) -> vivid amber -> red-orange (strong suppression)
 */
export function mapEnergyToRgba(energyNorm, mode = 'clean', mutedOutOfBand = false, isLight = false) {
  const t = clamp(Number(energyNorm) || 0, 0, 1);
  let r;
  let g;
  let b;

  if (mode === 'delta') {
    if (t < 0.08) {
      r = isLight ? 242 : 10;
      g = isLight ? 245 : 14;
      b = isLight ? 250 : 22;
    } else if (t < 0.4) {
      const k = (t - 0.08) / 0.32;
      r = isLight ? Math.round(220 - k * 195) : Math.round(12 + k * 14);
      g = isLight ? Math.round(238 - k * 85) : Math.round(28 + k * 155);
      b = isLight ? Math.round(232 - k * 120) : Math.round(40 + k * 96);
    } else if (t < 0.72) {
      const k = (t - 0.4) / 0.32;
      r = Math.round(26 + k * 218);
      g = Math.round(183 - k * 16);
      b = Math.round(136 - k * 102);
    } else {
      const k = (t - 0.72) / 0.28;
      r = Math.round(244 + k * 11);
      g = Math.round(167 - k * 89);
      b = Math.round(34 + k * 34);
    }
  } else if (mode === 'raw') {
    if (t < 0.12) {
      const k = t / 0.12;
      r = isLight ? Math.round(244 - k * 28) : Math.round(10 + k * 14);
      g = isLight ? Math.round(246 - k * 24) : Math.round(13 + k * 20);
      b = isLight ? Math.round(250 - k * 16) : Math.round(20 + k * 32);
    } else if (t < 0.52) {
      const k = (t - 0.12) / 0.4;
      r = isLight ? Math.round(216 - k * 130) : Math.round(24 + k * 48);
      g = isLight ? Math.round(222 - k * 100) : Math.round(33 + k * 86);
      b = isLight ? Math.round(234 - k * 60) : Math.round(52 + k * 118);
    } else if (t < 0.84) {
      const k = (t - 0.52) / 0.32;
      r = Math.round(72 + k * 124);
      g = Math.round(119 + k * 92);
      b = Math.round(170 + k * 56);
    } else {
      const k = (t - 0.84) / 0.16;
      r = Math.round(196 + k * 52);
      g = Math.round(211 + k * 38);
      b = Math.round(226 + k * 26);
    }
  } else {
    // 'clean' studio amber / copper thermal ramp
    if (t < 0.12) {
      const k = t / 0.12;
      r = isLight ? Math.round(246 - k * 14) : Math.round(10 + k * 18);
      g = isLight ? Math.round(245 - k * 22) : Math.round(12 + k * 16);
      b = isLight ? Math.round(242 - k * 38) : Math.round(18 + k * 22);
    } else if (t < 0.45) {
      const k = (t - 0.12) / 0.33;
      r = isLight ? Math.round(232 - k * 14) : Math.round(28 + k * 126);
      g = isLight ? Math.round(223 - k * 92) : Math.round(28 + k * 52);
      b = isLight ? Math.round(204 - k * 140) : Math.round(40 + k * 20);
    } else if (t < 0.78) {
      const k = (t - 0.45) / 0.33;
      r = isLight ? Math.round(218 + k * 28) : Math.round(154 + k * 95);
      g = isLight ? Math.round(131 + k * 30) : Math.round(80 + k * 78);
      b = isLight ? Math.round(64 - k * 30) : Math.round(60 - k * 32);
    } else {
      const k = (t - 0.78) / 0.22;
      r = Math.round(249 + k * 6);
      g = Math.round(158 + k * 84);
      b = Math.round(28 + k * 182);
    }
  }

  if (mutedOutOfBand) {
    // Gently desaturate & dim frequencies outside the currently isolated band
    const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    const bg = isLight ? 238 : 14;
    r = Math.round(bg + (luma - bg) * 0.28);
    g = Math.round(bg + (luma - bg) * 0.28);
    b = Math.round(bg + (luma - bg) * 0.32);
  }

  return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255), 255];
}
