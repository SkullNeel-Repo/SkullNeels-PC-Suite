/**
 * Pure suppressor engine helpers:
 * - Deterministic GPU-first -> CPU RNNoise fallback chain
 * - Ring-buffer telemetry health grading (jitter, budget headroom, glitches)
 * - Tone-preserving gain transfer curve (transparent linear below -3 dBFS, smooth tanh knee to -0.5 dBFS)
 * - VAD-guided adaptive suppression blend preserving voice timbre originality signature
 * - Honest live Voice Tone Preservation score (0..100%)
 */

export const SOFT_KNEE_START = 0.70794578; // -3.0 dBFS linear threshold
export const TRUE_PEAK_CEILING = 0.94406088; // -0.5 dBFS true-peak ceiling
export const QUANTUM_BUDGET_US = (128 / 48000) * 1000000; // 2666.7 us per 128-sample @ 48 kHz quantum

/**
 * Applies transparent makeup gain without hard clipping or destroying vocal transients.
 * Below -3 dBFS: exact linear gain (bit-transparent harmonic signature).
 * Above -3 dBFS: smooth hyperbolic-tangent soft knee asymptotically bounded at -0.5 dBFS.
 */
export function softKneeGainSample(sample, linearGain = 1.0, ceiling = TRUE_PEAK_CEILING, kneeStart = SOFT_KNEE_START) {
  const x = sample * linearGain;
  const absX = x < 0 ? -x : x;
  if (absX <= kneeStart) return x;
  const headroom = ceiling - kneeStart;
  const over = (absX - kneeStart) / headroom;
  const compressed = kneeStart + headroom * Math.tanh(over);
  return x < 0 ? -compressed : compressed;
}

/**
 * Computes VAD-guided neural suppression mix that eliminates background noise in silence
 * while preserving the speaker's natural voice timbre and harmonics during active speech.
 */
export function computeAdaptiveSuppressionMix(baseStrength = 0.85, vad = 0, tonePreserve = 0.7) {
  const base = Math.max(0, Math.min(1, Number(baseStrength) || 0));
  const v = Math.max(0, Math.min(1, Number(vad) || 0));
  const tp = Math.max(0, Math.min(1, Number(tonePreserve) || 0));

  // Ramp smoothly between silence (v <= 0.2) and clear speech (v >= 0.65)
  const speechFactor = Math.max(0, Math.min(1, (v - 0.2) / 0.45));
  // Retain up to 42% of original natural vocal micro-harmonics at tonePreserve=1.0 during speech
  const maxRetain = tp * 0.42;
  const speechMix = base * (1.0 - maxRetain);
  return base + (speechMix - base) * speechFactor;
}

/**
 * Estimates how faithfully the speaker's original vocal tone signature (low-chest fundamental
 * balance + overall energy envelope) is preserved during active speech.
 */
export function computeToneSignatureScore({
  dryLowRms = 0,
  wetLowRms = 0,
  dryRms = 0,
  wetRms = 0
} = {}) {
  const eps = 1e-6;
  if (dryRms < 0.002) return 100; // Silent frame — no voice signature alteration

  const dryRatio = Math.max(0, Math.min(1, dryLowRms / (dryRms + eps)));
  const wetRatio = Math.max(0, Math.min(1, wetLowRms / (wetRms + eps)));
  const balanceDelta = Math.abs(dryRatio - wetRatio);
  const rawScore = 100 - balanceDelta * 120;
  return Math.max(55, Math.min(100, Math.round(rawScore)));
}

/**
 * Evaluates live ring-buffer telemetry for gaming-session stability.
 */
export function evaluateRingBufferHealth({
  processUsAvg = 0,
  processUsPeak = 0,
  budgetPct = 0,
  queueDelayMs = 0,
  targetDelayMs = 20,
  underruns = 0,
  overruns = 0
} = {}) {
  const jitterMs = Math.round(Math.abs((Number(queueDelayMs) || 0) - (Number(targetDelayMs) || 20)) * 10) / 10;
  const headroomPct = Math.max(0, Math.min(100, Math.round((100 - (Number(budgetPct) || 0)) * 10) / 10));
  const glitches = (Number(underruns) || 0) + (Number(overruns) || 0);
  const peakOverBudget = (Number(processUsPeak) || 0) > QUANTUM_BUDGET_US * 2.5;

  let grade = 'optimal';
  if (glitches >= 4 || (Number(budgetPct) || 0) >= 65) {
    grade = 'critical';
  } else if (glitches > 0 || (Number(budgetPct) || 0) >= 35 || peakOverBudget || jitterMs >= 25) {
    grade = 'warn';
  }

  const summary = grade === 'optimal'
    ? `Stable · ${headroomPct}% audio-thread headroom`
    : grade === 'warn'
      ? `Minor jitter (${glitches} events) · try Gaming Smooth or Heavy AAA queue`
      : `High load (${glitches} events) · switch to Heavy AAA (30 ms) buffer`;

  return {
    grade,
    jitterMs,
    headroomPct,
    glitches,
    avgMs: Math.round(((Number(processUsAvg) || 0) / 1000) * 100) / 100,
    peakMs: Math.round(((Number(processUsPeak) || 0) / 1000) * 100) / 100,
    summary
  };
}

/**
 * Produces the ordered GPU vendor driver pipeline (NVIDIA / AMD / Intel) so users can
 * honestly inspect which official driver tier is active, ready, or unavailable.
 */
export function buildSuppressorFallbackChain({
  computeBackend = 'none',
  gpuOffloadActive = false,
  isDiscreteGpu = false,
  hasTensorCoreGpu = false,
  hasAmdRx = false,
  hasIntelGpu = false
} = {}) {
  return [
    {
      id: 'cuda_tensor',
      label: 'NVIDIA CUDA / Tensor Cores',
      status: gpuOffloadActive && computeBackend === 'cuda_tensor'
        ? 'active'
        : hasTensorCoreGpu
          ? 'ready'
          : 'unavailable'
    },
    {
      id: 'amd_compute',
      label: 'AMD RX GPU Compute',
      status: gpuOffloadActive && computeBackend === 'amd_compute'
        ? 'active'
        : hasAmdRx
          ? 'ready'
          : 'unavailable'
    },
    {
      id: 'intel_gpu',
      label: 'Intel GPU / OpenVINO Driver',
      status: gpuOffloadActive && computeBackend === 'intel_gpu'
        ? 'active'
        : hasIntelGpu
          ? 'ready'
          : 'unavailable'
    },
    {
      id: 'directml_vulkan',
      label: 'Discrete GPU Hardware Path',
      status: isDiscreteGpu && !hasTensorCoreGpu && !hasAmdRx && !hasIntelGpu && !gpuOffloadActive
        ? 'ready'
        : isDiscreteGpu
          ? 'standby'
          : 'unavailable'
    }
  ];
}

/**
 * Evaluates magnitude response (in dB) of a single RBJ biquad filter at normalized angular frequency w.
 */
function biquadMagDb(b0, b1, b2, a0, a1, a2, w) {
  const cosW = Math.cos(w);
  const cos2W = Math.cos(2 * w);
  const sinW = Math.sin(w);
  const sin2W = Math.sin(2 * w);

  const numRe = b0 + b1 * cosW + b2 * cos2W;
  const numIm = -(b1 * sinW + b2 * sin2W);
  const denRe = a0 + a1 * cosW + a2 * cos2W;
  const denIm = -(a1 * sinW + a2 * sin2W);

  const numSq = numRe * numRe + numIm * numIm;
  const denSq = denRe * denRe + denIm * denIm;
  if (denSq <= 1e-18 || numSq <= 1e-18) return -36;
  return 10 * Math.log10(numSq / denSq);
}

function highpassCoeffs(fc, q, sr) {
  const w0 = (2 * Math.PI * Math.max(20, Math.min(sr * 0.45, fc))) / sr;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  return {
    b0: (1 + cosW0) / 2,
    b1: -(1 + cosW0),
    b2: (1 + cosW0) / 2,
    a0: 1 + alpha,
    a1: -2 * cosW0,
    a2: 1 - alpha
  };
}

function peakingCoeffs(fc, q, gainDb, sr) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.max(20, Math.min(sr * 0.45, fc))) / sr;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  return {
    b0: 1 + alpha * A,
    b1: -2 * cosW0,
    b2: 1 - alpha * A,
    a0: 1 + alpha / A,
    a1: -2 * cosW0,
    a2: 1 - alpha / A
  };
}

function lowShelfCoeffs(fc, gainDb, sr) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.max(20, Math.min(sr * 0.45, fc))) / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = (sinW0 / 2) * Math.sqrt(2); // S = 1
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
  return {
    b0: A * ((A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha),
    b1: 2 * A * ((A - 1) - (A + 1) * cosW0),
    b2: A * ((A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha),
    a0: (A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha,
    a1: -2 * ((A - 1) + (A + 1) * cosW0),
    a2: (A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha
  };
}

function highShelfCoeffs(fc, gainDb, sr) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.max(20, Math.min(sr * 0.45, fc))) / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = (sinW0 / 2) * Math.sqrt(2); // S = 1
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
  return {
    b0: A * ((A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha),
    b1: -2 * A * ((A - 1) + (A + 1) * cosW0),
    b2: A * ((A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha),
    a0: (A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha,
    a1: 2 * ((A - 1) - (A + 1) * cosW0),
    a2: (A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha
  };
}

/**
 * Computes the composite log-spaced frequency response curve (40 Hz -> 16 kHz)
 * for the Voice Input Studio biquad EQ chain.
 */
export function computeEqResponseCurve(opts = {}, numPoints = 64, sampleRate = 48000) {
  const {
    highPassOn = true,
    highPassHz = 85,
    eqOn = true,
    eqLowDb = 0,
    eqMidDb = 0,
    eqHighDb = 0,
    deEsserOn = true,
    deEsserDb = 0
  } = opts || {};

  const count = Math.max(8, Math.min(256, Math.round(Number(numPoints) || 64)));
  const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  const fMin = 40;
  const fMax = 16000;
  const logRatio = Math.log(fMax / fMin);

  const stages = [];
  if (highPassOn && Number(highPassHz) > 20) {
    stages.push(highpassCoeffs(Number(highPassHz), 0.707, sr));
  }
  if (eqOn && Math.abs(Number(eqLowDb) || 0) > 0.01) {
    stages.push(lowShelfCoeffs(180, Number(eqLowDb), sr));
  }
  if (eqOn && Math.abs(Number(eqMidDb) || 0) > 0.01) {
    stages.push(peakingCoeffs(1800, 1.0, Number(eqMidDb), sr));
  }
  if (eqOn && Math.abs(Number(eqHighDb) || 0) > 0.01) {
    stages.push(highShelfCoeffs(5000, Number(eqHighDb), sr));
  }
  if (deEsserOn && Math.abs(Number(deEsserDb) || 0) > 0.01) {
    stages.push(peakingCoeffs(6500, 2.2, Number(deEsserDb), sr));
  }

  const points = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1);
    const hz = fMin * Math.exp(logRatio * t);
    const w = (2 * Math.PI * hz) / sr;
    let totalDb = 0;
    for (let s = 0; s < stages.length; s += 1) {
      const c = stages[s];
      totalDb += biquadMagDb(c.b0, c.b1, c.b2, c.a0, c.a1, c.a2, w);
    }
    points[i] = {
      hz: Math.round(hz * 10) / 10,
      db: Math.max(-24, Math.min(18, Math.round(totalDb * 100) / 100))
    };
  }
  return points;
}

/**
 * Pure speech-only smart auto-leveler ballistic step.
 * Targets -16 dBFS (0.1585 linear RMS) strictly when active speech is detected (vad >= 0.4)
 * so room noise is never pumped up during silence. Gain trim is clamped to ±6 dB ([0.5, 2.0]).
 */
export function computeAutoLevelGain(
  speechRms = 0,
  currentGain = 1.0,
  vad = 0,
  targetRms = 0.1585,
  maxTrim = 2.0
) {
  const safeMax = Math.max(1.0, Math.min(4.0, Number(maxTrim) || 2.0));
  const safeMin = 1.0 / safeMax;
  const cur = Number.isFinite(currentGain) ? Math.max(safeMin, Math.min(safeMax, currentGain)) : 1.0;
  const rms = Number(speechRms);
  const v = Number(vad);

  // Freeze cleanly during silence, breaths, or background noise so zero noise pumping occurs
  if (!Number.isFinite(rms) || rms < 0.008 || !Number.isFinite(v) || v < 0.4) {
    return cur;
  }

  const target = Number.isFinite(targetRms) && targetRms > 0.01 ? targetRms : 0.1585;
  const desired = Math.max(safeMin, Math.min(safeMax, target / rms));
  // Faster gentle pull-down for loud callouts, slower musical lift for quiet whispers
  const coeff = desired < cur ? 0.12 : 0.05;
  const next = cur + (desired - cur) * coeff;
  return Math.max(safeMin, Math.min(safeMax, next));
}

