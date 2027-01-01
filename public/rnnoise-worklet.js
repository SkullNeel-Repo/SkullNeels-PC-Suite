/**
 * High-Performance Real-Time RNNoise WASM AudioWorkletProcessor (48 kHz, 100% user-mode).
 *
 * Gaming-grade optimizations:
 * - Power-of-2 circular FIFO ring buffers (4096 samples, single-cycle bitmask `& 4095`, ZERO `%` modulo).
 * - Pre-allocated contiguous scratch frame (`dryFrame[480]`) + cached `Float32Array` & `Uint8Array` views
 *   over WASM linear memory for ZERO heap allocations / GC pauses inside `process()`.
 * - Selectable ring-buffer latency profiles (`ultra_low`: 20 ms, `balanced`: 30 ms, `safe_burst`: 40 ms).
 * - Exact 480-sample (`prevDryFrame`) phase-aligned wet/dry blending eliminates the 100 Hz comb filter
 *   and robotic micro high/low modulation inherent to un-aligned RNNoise overlap-add mixing.
 * - Sample-by-sample linear ramping on mix, auto-leveler, audio-thread gate, and manual gain (zero zipper noise).
 * - Drift-resilient fractional-sample output ring buffer (±2000 ppm linear interpolation) absorbs async
 *   mic <-> Voicemeeter clock drift without pops, time jumps, or eaten words.
 * - Frame-aligned overrun recovery + smooth underrun crossfade safety net.
 * - Live ~1 Hz telemetry (`processUsAvg`, `processUsPeak`, `budgetPct`, `queueDelayMs`, `bufferFillMs`,
 *   `driftPpm`, `ringFillPct`, `underruns`, `overruns`, `toneMatchPct`, `peakDbfs`, `activeMixPct`).
 */

const FRAME_SIZE = 480; // 10.0 ms @ 48 kHz (required by RNNoise)
const INTERNAL_SR = 48000;
const BUF_SIZE = 8192; // Power of 2 (headroom for 8 kHz -> 48 kHz -> 192 kHz streaming resample)
const BUF_MASK = BUF_SIZE - 1;
const SCALE_TO_INT16 = 32768.0;
const SCALE_FROM_INT16 = 1.0 / 32768.0;
const SOFT_KNEE_START = 0.66834392; // -3.5 dBFS transparent knee
const TRUE_PEAK_CEILING = 0.89125094; // -1.0 dBFS inter-sample true-peak ceiling (Discord Opus safe)
// Internal DSP runs at exact 48 kHz regardless of native mic sample rate (8–192 kHz)
const CLARITY_LPF_ALPHA = 1 - Math.exp((-2 * Math.PI * 3500) / INTERNAL_SR);
const LOW_LPF_ALPHA = 1 - Math.exp((-2 * Math.PI * 240) / INTERNAL_SR);
const LEVELER_TARGET_RMS = 0.1585; // -16 dBFS target vocal level
const LEVELER_MIN_GAIN = 0.75; // -2.5 dB max cut (prevents bass pumping)
const LEVELER_MAX_GAIN = 1.45; // +3.2 dB max boost (keeps natural dynamics)
const VAD_HANG_FRAMES = 20; // 200 ms hold @ 10 ms/frame — eliminates mid-word chop & breathing tails
const MAX_ACTIVE_VOWEL_MIX = 0.88; // Stronger natural cleanup while phase alignment keeps timbre intact
const GAIN_SMOOTH_ALPHA = 0.015; // ~1.4 ms sample-accurate gain glide (zero slider zipper noise)
const DRIFT_DEADBAND_SAMPLES = 240; // ±5 ms fill deadband before engaging micro rate nudging
const DRIFT_MAX_RATE_DELTA = 0.002; // ±2000 ppm (< 0.035 semitones, inaudible pitch shift)
const DRIFT_KP = 0.0000018; // Proportional gain (samples -> rate delta)
const DEFAULT_GATE_FLOOR_DB = -16; // Default Soft floor; configurable -60..-6 dB (Soft -16 / Tight -30 / Deep -48)
const DEESS_LPF_ALPHA = 1 - Math.exp((-2 * Math.PI * 5500) / INTERNAL_SR);
const PLOSIVE_LPF_ALPHA = 1 - Math.exp((-2 * Math.PI * 135) / INTERNAL_SR);

// 16 kHz Partitioned-Block Frequency-Domain Adaptive Filter (PBFDAF) constants
const AEC_FRAME_16K = 160; // 10.0 ms @ 16 kHz (exact 3:1 decimation from 48 kHz)
const AEC_FFT_N = 512; // Overlap-save FFT size
const AEC_BINS = 257; // Unique non-negative frequency bins (0..N/2)
const AEC_OS_OFF = AEC_FFT_N - AEC_FRAME_16K; // 352
const AEC_PARTS = 8; // 8 × 160 = 1280 taps = 80 ms adaptive echo tail (room reverb + jitter safe!)
const AEC_REF_SIZE = 16384; // Power-of-2 ring buffer (~1.02s @ 16 kHz)
const AEC_REF_MASK = AEC_REF_SIZE - 1;
const AEC_NEAR_DELAY_SIZE = 8192; // 48 kHz power-of-2 ring (~170 ms max bidirectional align lookahead)
const AEC_NEAR_DELAY_MASK = AEC_NEAR_DELAY_SIZE - 1;
const AEC_MAX_NEG_LAG_BINS = 32; // -80 ms (reference arrives late after mic!)
const AEC_MAX_POS_LAG_BINS = 100; // +250 ms (wireless / Voicemeeter / room acoustic delay)
const AEC_ENV_LEN = 256; // 256 * 2.5 ms = 640 ms shared timeline envelope window
const AEC_ENV_MASK = AEC_ENV_LEN - 1;
const AEC_MISS_HOLD_FRAMES = 16; // 160 ms hold before fading out on missing loopback packet
const AEC_RES_HOLD_FRAMES = 14; // 140 ms hold on residual suppressor so unconverged echo never snaps open
const AEC_TAIL_HOLD_FRAMES = 18; // 180 ms post-playback tail hold in Zero-Leak Headset mode (smooth, zero clipping)
const AEC_RES_FLOOR_BALANCED = 0.0251; // -32 dB residual echo cut
const AEC_RES_FLOOR_AGGRESSIVE = 0.01; // -40 dB residual echo cut
const AEC_RES_FLOOR_ZERO_LEAK = 0.001; // -60 dB effective digital silence floor for IEM/headset crosstalk
const AEC_HF_SPLIT_ALPHA = 1 - Math.exp((-2 * Math.PI * 6800) / INTERNAL_SR); // 48 kHz 6.8 kHz split for HF bleed cut
const AEC_PWR_EPS = 0.0005;
const AEC_LEAK = 0.9994;

// Precomputed 512-pt radix-2 FFT tables (zero heap allocations inside process())
const AEC_FFT_BITS = 9;
const AEC_BITREV = new Int16Array(AEC_FFT_N);
for (let i = 0; i < AEC_FFT_N; i += 1) {
  let x = i;
  let r = 0;
  for (let b = 0; b < AEC_FFT_BITS; b += 1) {
    r = (r << 1) | (x & 1);
    x >>= 1;
  }
  AEC_BITREV[i] = r;
}
const AEC_COS = new Float32Array(AEC_FFT_N >> 1);
const AEC_SIN = new Float32Array(AEC_FFT_N >> 1);
for (let i = 0; i < (AEC_FFT_N >> 1); i += 1) {
  const ang = (-2.0 * Math.PI * i) / AEC_FFT_N;
  AEC_COS[i] = Math.cos(ang);
  AEC_SIN[i] = Math.sin(ang);
}

// 4th-order Butterworth anti-aliasing LPF @ 6.8 kHz (fs = 48 kHz) before 3:1 decimation to 16 kHz
function makeBiquadLpf(sr, fc, q) {
  const w0 = (2.0 * Math.PI * fc) / sr;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2.0 * q);
  const a0 = 1.0 + alpha;
  return {
    b0: ((1.0 - cosw0) * 0.5) / a0,
    b1: (1.0 - cosw0) / a0,
    b2: ((1.0 - cosw0) * 0.5) / a0,
    a1: (-2.0 * cosw0) / a0,
    a2: (1.0 - alpha) / a0
  };
}
const AA_LPF1 = makeBiquadLpf(INTERNAL_SR, 6800, 0.5411961);
const AA_LPF2 = makeBiquadLpf(INTERNAL_SR, 6800, 1.3065630);

function aecFft512(re, im, inverse) {
  // Bit-reversal permutation
  for (let i = 0; i < AEC_FFT_N; i += 1) {
    const j = AEC_BITREV[i];
    if (j > i) {
      let tr = re[i]; re[i] = re[j]; re[j] = tr;
      let ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  const sign = inverse ? -1 : 1;
  for (let size = 2; size <= AEC_FFT_N; size <<= 1) {
    const half = size >> 1;
    const step = AEC_FFT_N / size;
    for (let i = 0; i < AEC_FFT_N; i += size) {
      for (let j = 0; j < half; j += 1) {
        const tw = j * step;
        const wr = AEC_COS[tw];
        const wi = sign * AEC_SIN[tw];
        const idx1 = i + j;
        const idx2 = idx1 + half;
        const tr = wr * re[idx2] - wi * im[idx2];
        const ti = wr * im[idx2] + wi * re[idx2];
        re[idx2] = re[idx1] - tr;
        im[idx2] = im[idx1] - ti;
        re[idx1] += tr;
        im[idx1] += ti;
      }
    }
  }
  if (inverse) {
    const invN = 1.0 / AEC_FFT_N;
    for (let i = 0; i < AEC_FFT_N; i += 1) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

const LATENCY_PROFILES = {
  ultra_low: { prefillSamples: FRAME_SIZE * 2, maxQueuedSamples: FRAME_SIZE * 4, label: 'Ultra-Low (20 ms)' },
  balanced: { prefillSamples: FRAME_SIZE * 3, maxQueuedSamples: FRAME_SIZE * 6, label: 'Gaming Smooth (30 ms)' },
  safe_burst: { prefillSamples: FRAME_SIZE * 4, maxQueuedSamples: FRAME_SIZE * 8, label: 'Heavy AAA (40 ms)' }
};

function getClockMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : currentTime * 1000;
}

class RnnoiseWorkletProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.ready = false;
    this.enabled = true;
    this.bypassAll = false;
    this.autoLevelOn = false;
    this.levelerGain = 1.0;
    this.prevLevelerGain = 1.0;
    this.noiseGateOn = false;
    this.gateThresholdDb = -60;
    this.gateThresholdLin = Math.pow(10, -60 / 20);
    this.gateFloorDb = DEFAULT_GATE_FLOOR_DB;
    this.gateFloorLin = Math.pow(10, DEFAULT_GATE_FLOOR_DB / 20);
    this.gateGain = 1.0;
    this.prevGateGain = 1.0;
    this.gateHangRemaining = 0;

    // Stage B audio-thread DSP: dynamic de-esser, adaptive plosive guard, room de-reverb, speaker-lock gate
    this.dynamicDeEsserOn = false;
    this.dynamicDeEsserDb = -4.5;
    this.deEssMinGain = Math.pow(10, -4.5 / 20);
    this.deEssLp = 0;
    this.deEssGain = 1.0;
    this.plosiveGuardOn = true;
    this.plosiveLp = 0;
    this.plosiveGain = 1.0;
    this.deReverbStrength = 0;
    this.clarityRestore = 0; // 0..1 speech-VAD-gated anti-hiss brilliance above 3.5 kHz
    this.clarityLp = 0;
    this.clarityGain = 0;
    this.prevFinalOut = 0;
    this.revFastEnv = 0;
    this.revSlowEnv = 0;
    this.revGain = 1.0;

    // Zero-allocation 16 kHz Partitioned-Block FDAF (80 ms tail, bidirectional -80..+250 ms lag, AA LPF, divergence guard)
    this.loopbackAecOn = true;
    this.loopbackAecMode = 'balanced'; // 'off' | 'balanced' | 'aggressive'
    this.aecRefRing = new Float32Array(AEC_REF_SIZE);
    this.aecRefWrite = 0;
    this.aecRefRead = 0;
    this.aecRefCount = 0;
    this.aecHist = new Float32Array(AEC_REF_SIZE);
    this.aecHistWrite = 0;
    this.aecNearDelay48 = new Float32Array(AEC_NEAR_DELAY_SIZE);
    this.aecNearDelayWrite = 0;
    this.aecNearAlign48 = 0; // Dynamically engaged only if reference arrives late (negative lag)
    this.aecTargetNearAlign48 = 0;
    this.aecDelaySamples = 0;
    this.aecSignedLagMs = 0;
    this.aecBestLagCorr = 0;
    this.aecFarEnv = new Float32Array(AEC_ENV_LEN);
    this.aecNearEnv = new Float32Array(AEC_ENV_LEN);
    this.aecEnvWrite = 0;
    this.aecEnvFrames = 0;
    this.aecLagLocked = false;
    this.aecFrameIdx = 0;
    this.aecMissFrames = 0;
    this.aecResHoldFrames = 0;
    this.aecDivCount = 0;
    // 4th-order Butterworth anti-aliasing LPF state @ 48 kHz
    this.aaZ1a = 0; this.aaZ2a = 0;
    this.aaZ1b = 0; this.aaZ2b = 0;
    // Pre-allocated PBFDAF FFT buffers & circular partitions (zero GC in process())
    this.aecFarBlock = new Float32Array(AEC_FFT_N);
    this.aecFftRe = new Float32Array(AEC_FFT_N);
    this.aecFftIm = new Float32Array(AEC_FFT_N);
    this.aecYRe = new Float32Array(AEC_FFT_N);
    this.aecYIm = new Float32Array(AEC_FFT_N);
    this.aecERe = new Float32Array(AEC_FFT_N);
    this.aecEIm = new Float32Array(AEC_FFT_N);
    this.aecXRe = new Float32Array(AEC_PARTS * AEC_BINS);
    this.aecXIm = new Float32Array(AEC_PARTS * AEC_BINS);
    this.aecWRe = new Float32Array(AEC_PARTS * AEC_BINS);
    this.aecWIm = new Float32Array(AEC_PARTS * AEC_BINS);
    this.aecPow = new Float32Array(AEC_BINS);
    this.aecPartHead = 0;
    this.aecFar16 = new Float32Array(AEC_FRAME_16K);
    this.aecNear16 = new Float32Array(AEC_FRAME_16K);
    this.aecFarDel16 = new Float32Array(AEC_FRAME_16K);
    this.aecYHat16 = new Float32Array(AEC_FRAME_16K);
    this.aecAlignedDry48 = new Float32Array(FRAME_SIZE);
    this.aecPrevYHat = 0;
    this.aecResGain = 1.0;
    this.aecLastRefRms = 0;
    this.aecDoubleTalk = false;
    this.lastAecCutDb = 0;
    this.aecActiveNow = false;
    this.aecLastFrameAt = -10;
    this.aecEverReceived = false;
    // Full-band 6.8-24 kHz HF bleed suppressor & Zero-Leak Headset state (zero heap allocs)
    this.zeroLeakMode = false;
    this.zeroLeakFloorDb = -60;
    this.zeroLeakFloorLin = AEC_RES_FLOOR_ZERO_LEAK;
    this.hfLeakSuppress = true;
    this.aecTailHoldFrames = 0;
    this.aecHfLp = 0;
    this.aecHfGain = 1.0;
    this.lastHfLeakCutDb = 0;
    this.aecRefDropped = false;
    this.leakGateState = 'open'; // 'open' | 'hold' | 'sealed'
    this.aecSuppressingNow = false;

    // Live quality telemetry accumulators
    this.clipCount = 0;
    this.noiseFloorRms = 0.0008;
    this.speechRmsEst = 0.05;
    this.lastDeEssCutDb = 0;
    this.lastPlosiveCutDb = 0;
    this.lastDeReverbCutDb = 0;
    this.strength = 0.90;
    this.toneGuardOn = true;
    this.tonePreserve = 0.35;
    this.outputGain = 1.0;
    this.smoothedGain = 1.0;
    this.smoothedMix = 0.90;
    this.prevSmoothedMix = 0.90;
    // Universal native sample-rate streaming resampler (8 kHz -> 192 kHz <-> internal 48 kHz)
    const rawSr = typeof sampleRate === 'number' && Number.isFinite(sampleRate) && sampleRate >= 8000
      ? Math.min(192000, Math.round(sampleRate))
      : INTERNAL_SR;
    this.nativeRate = rawSr;
    this.resamplingActive = Math.abs(rawSr - INTERNAL_SR) > 50;
    this.inStep = rawSr / INTERNAL_SR; // native samples per 1 internal 48 kHz sample
    this.outBaseStep = INTERNAL_SR / rawSr; // internal 48 kHz samples per 1 native output sample
    this.inResampPos = 0;
    this.inPrevSample = 0;
    this.lastNoiseCutDb = 0;
    this.profileKey = 'balanced';
    this.prefillSamples = LATENCY_PROFILES.balanced.prefillSamples;
    this.maxQueuedSamples = LATENCY_PROFILES.balanced.maxQueuedSamples;
    this._applyProfile('balanced');

    this.wasmExports = null;
    this.memory = null;
    this.state = 0;
    this.inPtr = 0;
    this.outPtr = 0;
    this.f32View = null;
    this.u8View = null;

    // Pre-allocated power-of-2 ring buffers + phase-aligned dry delay frame (ZERO GC in process)
    this.inBuf = new Float32Array(BUF_SIZE);
    this.outBuf = new Float32Array(BUF_SIZE);
    this.dryFrame = new Float32Array(FRAME_SIZE);
    this.prevDryFrame = new Float32Array(FRAME_SIZE);
    this.hasPrevDryFrame = false;
    this.inWrite = 0;
    this.inRead = 0;
    this.inCount = 0;
    this.outWrite = 0;
    this.outReadPos = 0;
    this.outCount = 0;
    this.driftRate = 1.0;
    this.primed = false;
    this.wasBypassed = false;
    this.lastOutSample = 0;
    this.fadeInRemaining = 0;
    this.fadeFromSample = 0;

    // 1-pole low-band trackers for honest voice tone preservation measurement
    this.dryLowLp = 0;
    this.wetLowLp = 0;
    this.lastToneScore = 100;
    this.peakOut = 0;

    // Telemetry accumulators (reported at ~1 Hz)
    this.lastVadReportAt = 0;
    this.lastStatsReportAt = 0;
    this.lastVad = 0;
    this.vadHangRemaining = 0;
    this.procCount = 0;
    this.procUsSum = 0;
    this.procUsPeak = 0;
    this.underruns = 0;
    this.overruns = 0;

    const procOpts = options?.processorOptions || {};
    if (typeof procOpts.enabled === 'boolean') this.enabled = procOpts.enabled;
    if (typeof procOpts.bypassAll === 'boolean') this.bypassAll = procOpts.bypassAll;
    if (typeof procOpts.autoLevelOn === 'boolean') this.autoLevelOn = procOpts.autoLevelOn;
    if (typeof procOpts.noiseGateOn === 'boolean') this.noiseGateOn = procOpts.noiseGateOn;
    if (Number.isFinite(procOpts.gateThresholdDb)) {
      this.gateThresholdDb = Math.max(-75, Math.min(-18, procOpts.gateThresholdDb));
      this.gateThresholdLin = Math.pow(10, this.gateThresholdDb / 20);
    }
    if (Number.isFinite(procOpts.gateFloorDb)) {
      this.gateFloorDb = Math.max(-60, Math.min(-6, procOpts.gateFloorDb));
      this.gateFloorLin = Math.pow(10, this.gateFloorDb / 20);
    }
    if (typeof procOpts.dynamicDeEsserOn === 'boolean') this.dynamicDeEsserOn = procOpts.dynamicDeEsserOn;
    if (Number.isFinite(procOpts.dynamicDeEsserDb)) {
      this.dynamicDeEsserDb = Math.max(-12, Math.min(0, procOpts.dynamicDeEsserDb));
      this.deEssMinGain = Math.pow(10, this.dynamicDeEsserDb / 20);
    }
    if (typeof procOpts.plosiveGuardOn === 'boolean') this.plosiveGuardOn = procOpts.plosiveGuardOn;
    if (Number.isFinite(procOpts.deReverbStrength)) this.deReverbStrength = Math.max(0, Math.min(1, procOpts.deReverbStrength));
    if (typeof procOpts.clarityRestore === 'number' && Number.isFinite(procOpts.clarityRestore)) this.clarityRestore = Math.max(0, Math.min(1, procOpts.clarityRestore));
    if (typeof procOpts.loopbackAecOn === 'boolean') this.loopbackAecOn = procOpts.loopbackAecOn;
    if (procOpts.loopbackAecMode === 'off' || procOpts.loopbackAecMode === 'balanced' || procOpts.loopbackAecMode === 'aggressive') {
      this.loopbackAecMode = procOpts.loopbackAecMode;
    }
    if (typeof procOpts.zeroLeakMode === 'boolean') this.zeroLeakMode = procOpts.zeroLeakMode;
    if (Number.isFinite(procOpts.zeroLeakFloorDb)) {
      this.zeroLeakFloorDb = Math.max(-60, Math.min(-16, procOpts.zeroLeakFloorDb));
      this.zeroLeakFloorLin = Math.pow(10, this.zeroLeakFloorDb / 20);
    }
    if (typeof procOpts.hfLeakSuppress === 'boolean') this.hfLeakSuppress = procOpts.hfLeakSuppress;
    if (Number.isFinite(procOpts.strength)) {
      this.strength = Math.max(0, Math.min(1, procOpts.strength));
      this.smoothedMix = this.strength;
      this.prevSmoothedMix = this.strength;
    }
    if (typeof procOpts.toneGuardOn === 'boolean') this.toneGuardOn = procOpts.toneGuardOn;
    if (Number.isFinite(procOpts.tonePreserve)) this.tonePreserve = Math.max(0, Math.min(1, procOpts.tonePreserve));
    if (Number.isFinite(procOpts.outputGain)) {
      this.outputGain = Math.max(0.1, Math.min(16, procOpts.outputGain));
      this.smoothedGain = this.outputGain;
    }
    if (typeof procOpts.latencyProfile === 'string') this._applyProfile(procOpts.latencyProfile);

    this.port.onmessage = (event) => {
      const msg = event?.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'init' && msg.wasmBytes) {
        this._initWasm(msg.wasmBytes);
      } else if (msg.type === 'aec_ref' && msg.samples) {
        const src = msg.samples;
        const isInt16 = src instanceof Int16Array;
        const len = src.length | 0;
        if (len > 0) {
          // Keep queue bounded so WASAPI 20-50 ms burst jitter never drops frames (~300 ms max)
          let startOffset = 0;
          if (this.aecRefCount + len > 4800) {
            if (len >= 4800) {
              // Single oversized burst: discard older queued ref and keep only latest 2400 samples
              this.aecRefRead = this.aecRefWrite;
              this.aecRefCount = 0;
              startOffset = len - 2400;
            } else {
              const targetBefore = Math.max(0, 2400 - len);
              const drop = this.aecRefCount - targetBefore;
              if (drop > 0) {
                this.aecRefRead = (this.aecRefRead + drop) & AEC_REF_MASK;
                this.aecRefCount -= drop;
              }
            }
            this.aecRefDropped = true; // flag timeline slip so shield holds closed during recovery
          }
          let aw = this.aecRefWrite;
          const ring = this.aecRefRing;
          const inv = 1.0 / 32768.0;
          for (let i = startOffset; i < len; i += 1) {
            const s = isInt16 ? src[i] * inv : (Number.isFinite(src[i]) ? src[i] : 0);
            ring[aw] = s;
            aw = (aw + 1) & AEC_REF_MASK;
          }
          this.aecRefWrite = aw;
          this.aecRefCount += (len - startOffset);
          if (this.aecRefCount > AEC_REF_SIZE - 1) this.aecRefCount = AEC_REF_SIZE - 1;
          this.aecLastFrameAt = currentTime;
          this.aecEverReceived = true;
        }
      } else if (msg.type === 'config') {
        if (typeof msg.enabled === 'boolean') this.enabled = msg.enabled;
        if (typeof msg.loopbackAecOn === 'boolean') {
          this.loopbackAecOn = msg.loopbackAecOn;
          if (!this.loopbackAecOn) this._resetAec();
        }
        if (msg.loopbackAecMode === 'off' || msg.loopbackAecMode === 'balanced' || msg.loopbackAecMode === 'aggressive') {
          this.loopbackAecMode = msg.loopbackAecMode;
          if (this.loopbackAecMode === 'off') this._resetAec();
        }
        if (typeof msg.zeroLeakMode === 'boolean') this.zeroLeakMode = msg.zeroLeakMode;
        if (Number.isFinite(msg.zeroLeakFloorDb)) {
          this.zeroLeakFloorDb = Math.max(-60, Math.min(-16, msg.zeroLeakFloorDb));
          this.zeroLeakFloorLin = Math.pow(10, this.zeroLeakFloorDb / 20);
        }
        if (typeof msg.hfLeakSuppress === 'boolean') {
          this.hfLeakSuppress = msg.hfLeakSuppress;
          if (!this.hfLeakSuppress) this.aecHfGain = 1.0;
        }
        if (typeof msg.bypassAll === 'boolean') this.bypassAll = msg.bypassAll;
        if (typeof msg.autoLevelOn === 'boolean') {
          this.autoLevelOn = msg.autoLevelOn;
          if (!this.autoLevelOn) {
            this.levelerGain = 1.0;
          }
        }
        if (typeof msg.noiseGateOn === 'boolean') {
          this.noiseGateOn = msg.noiseGateOn;
          if (!this.noiseGateOn) {
            this.gateGain = 1.0;
            this.gateHangRemaining = 0;
          }
        }
        if (Number.isFinite(msg.gateThresholdDb)) {
          this.gateThresholdDb = Math.max(-75, Math.min(-18, msg.gateThresholdDb));
          this.gateThresholdLin = Math.pow(10, this.gateThresholdDb / 20);
        }
        if (Number.isFinite(msg.gateFloorDb)) {
          this.gateFloorDb = Math.max(-60, Math.min(-6, msg.gateFloorDb));
          this.gateFloorLin = Math.pow(10, this.gateFloorDb / 20);
        }
        if (typeof msg.dynamicDeEsserOn === 'boolean') {
          this.dynamicDeEsserOn = msg.dynamicDeEsserOn;
          if (!this.dynamicDeEsserOn) this.deEssGain = 1.0;
        }
        if (Number.isFinite(msg.dynamicDeEsserDb)) {
          this.dynamicDeEsserDb = Math.max(-12, Math.min(0, msg.dynamicDeEsserDb));
          this.deEssMinGain = Math.pow(10, this.dynamicDeEsserDb / 20);
        }
        if (typeof msg.plosiveGuardOn === 'boolean') {
          this.plosiveGuardOn = msg.plosiveGuardOn;
          if (!this.plosiveGuardOn) this.plosiveGain = 1.0;
        }
        if (Number.isFinite(msg.deReverbStrength)) {
          this.deReverbStrength = Math.max(0, Math.min(1, msg.deReverbStrength));
          if (this.deReverbStrength <= 0.001) this.revGain = 1.0;
        }
        if (Number.isFinite(msg.clarityRestore)) {
          this.clarityRestore = Math.max(0, Math.min(1, msg.clarityRestore));
        }
        if (Number.isFinite(msg.strength)) this.strength = Math.max(0, Math.min(1, msg.strength));
        if (typeof msg.toneGuardOn === 'boolean') this.toneGuardOn = msg.toneGuardOn;
        if (Number.isFinite(msg.tonePreserve)) this.tonePreserve = Math.max(0, Math.min(1, msg.tonePreserve));
        if (Number.isFinite(msg.outputGain)) this.outputGain = Math.max(0.1, Math.min(16, msg.outputGain));
        if (typeof msg.latencyProfile === 'string') this._applyProfile(msg.latencyProfile);
      } else if (msg.type === 'aec_reset_lag') {
        this._resetAecLag();
      } else if (msg.type === 'reset_stats') {
        this.underruns = 0;
        this.overruns = 0;
        this.clipCount = 0;
        this.procUsPeak = 0;
        this.peakOut = 0;
      } else if (msg.type === 'dispose') {
        this._cleanup();
      }
    };
  }

  _resetAecLag() {
    this.aecWRe.fill(0);
    this.aecWIm.fill(0);
    this.aecPow.fill(AEC_PWR_EPS);
    this.aecFarEnv.fill(0);
    this.aecNearEnv.fill(0);
    this.aecEnvWrite = 0;
    this.aecEnvFrames = 0;
    this.aecDelaySamples = 0;
    this.aecNearAlign48 = 0;
    this.aecTargetNearAlign48 = 0;
    this.aecSignedLagMs = 0;
    this.aecBestLagCorr = 0;
    this.aecLagLocked = false;
    this.aecDivCount = 0;
    this.aecResGain = 1.0;
    this.aecResHoldFrames = 0;
    this.aecTailHoldFrames = 0;
    this.lastAecCutDb = 0;
  }

  _resetAec() {
    this.aecRefRead = this.aecRefWrite;
    this.aecRefCount = 0;
    this.aecHist.fill(0);
    this.aecHistWrite = 0;
    this.aecNearDelay48.fill(0);
    this.aecNearDelayWrite = 0;
    this.aecNearAlign48 = 0;
    this.aecTargetNearAlign48 = 0;
    this.aecFarBlock.fill(0);
    this.aecXRe.fill(0);
    this.aecXIm.fill(0);
    this.aecWRe.fill(0);
    this.aecWIm.fill(0);
    this.aecPow.fill(AEC_PWR_EPS);
    this.aecPartHead = 0;
    this.aecFarEnv.fill(0);
    this.aecNearEnv.fill(0);
    this.aecEnvWrite = 0;
    this.aecEnvFrames = 0;
    this.aecDelaySamples = 0;
    this.aecSignedLagMs = 0;
    this.aecBestLagCorr = 0;
    this.aecLagLocked = false;
    this.aecFrameIdx = 0;
    this.aecMissFrames = 0;
    this.aecResHoldFrames = 0;
    this.aecDivCount = 0;
    this.aaZ1a = 0; this.aaZ2a = 0;
    this.aaZ1b = 0; this.aaZ2b = 0;
    this.aecResGain = 1.0;
    this.aecPrevYHat = 0;
    this.aecLastRefRms = 0;
    this.aecDoubleTalk = false;
    this.lastAecCutDb = 0;
    this.aecActiveNow = false;
    this.aecEverReceived = false;
    this.aecTailHoldFrames = 0;
    this.aecHfLp = 0;
    this.aecHfGain = 1.0;
    this.lastHfLeakCutDb = 0;
    this.aecRefDropped = false;
    this.leakGateState = 'open';
    this.aecSuppressingNow = false;
  }

  _resetQueues() {
    this.primed = false;
    this.inRead = this.inWrite;
    this.inCount = 0;
    this.outReadPos = this.outWrite;
    this.outCount = 0;
    this.driftRate = 1.0;
    this.prevDryFrame.fill(0);
    this.hasPrevDryFrame = false;
    this.vadHangRemaining = 0;
    this.gateHangRemaining = 0;
    this.gateGain = 1.0;
    this.prevGateGain = 1.0;
    this.dryLowLp = 0;
    this.wetLowLp = 0;
    this.deEssLp = 0;
    this.deEssGain = 1.0;
    this.plosiveLp = 0;
    this.plosiveGain = 1.0;
    this.revFastEnv = 0;
    this.revSlowEnv = 0;
    this.revGain = 1.0;
    this.clarityLp = 0;
    this.clarityGain = 0;
    this.prevFinalOut = 0;
    this.inResampPos = 0;
    this.inPrevSample = 0;
    this._resetAec();
  }

  _applyProfile(key) {
    const prof = LATENCY_PROFILES[key] || LATENCY_PROFILES.balanced;
    const nextKey = LATENCY_PROFILES[key] ? key : 'balanced';
    // At low sample rates (< 38.4 kHz, e.g. 8–32 kHz), one 128-sample native quantum exceeds
    // 160–768 internal 48 kHz samples; guarantee headroom so ring never starves into underruns.
    const needsExtraHeadroom = this.outBaseStep > 1.25;
    const targetPrefill = needsExtraHeadroom
      ? Math.min(BUF_SIZE - FRAME_SIZE * 4, Math.max(prof.prefillSamples, Math.ceil(128 * this.outBaseStep) + FRAME_SIZE * 2))
      : prof.prefillSamples;
    const targetMaxQueued = needsExtraHeadroom
      ? Math.min(BUF_SIZE - FRAME_SIZE, Math.max(prof.maxQueuedSamples, targetPrefill + FRAME_SIZE * 3))
      : prof.maxQueuedSamples;
    if (this.profileKey === nextKey && this.prefillSamples === targetPrefill && this.maxQueuedSamples === targetMaxQueued) return;
    this.profileKey = nextKey;
    this.prefillSamples = targetPrefill;
    this.maxQueuedSamples = targetMaxQueued;
    if (this.outCount > this.maxQueuedSamples) {
      const drop = Math.floor((this.outCount - this.prefillSamples) / FRAME_SIZE) * FRAME_SIZE;
      if (drop > 0) {
        this.outReadPos += drop;
        if (this.outReadPos >= BUF_SIZE) this.outReadPos -= BUF_SIZE;
        this.outCount -= drop;
      }
    }
  }

  _syncMemoryViews() {
    if (!this.memory) return;
    if (!this.f32View || this.f32View.buffer !== this.memory.buffer) {
      this.f32View = new Float32Array(this.memory.buffer);
    }
    if (!this.u8View || this.u8View.buffer !== this.memory.buffer) {
      this.u8View = new Uint8Array(this.memory.buffer);
    }
  }

  _initWasm(wasmBytes) {
    try {
      const mod = new WebAssembly.Module(wasmBytes);
      const inst = new WebAssembly.Instance(mod, {
        a: {
          a: (requestedSize) => {
            if (!this.memory) return false;
            const current = this.memory.buffer.byteLength;
            const neededPages = Math.ceil((requestedSize - current) / 65536);
            if (neededPages <= 0) return true;
            try {
              this.memory.grow(neededPages);
              this._syncMemoryViews();
              return true;
            } catch {
              return false;
            }
          },
          b: (dest, src, num) => {
            if (!this.memory) return;
            if (!this.u8View || this.u8View.buffer !== this.memory.buffer) {
              this.u8View = new Uint8Array(this.memory.buffer);
            }
            this.u8View.copyWithin(dest, src, src + num);
          }
        }
      });

      this.wasmExports = inst.exports;
      this.memory = inst.exports.c;
      inst.exports.d(); // __wasm_call_ctors
      this.state = inst.exports.f(0); // rnnoise_create(default model)
      this.inPtr = inst.exports.g(FRAME_SIZE * 4);
      this.outPtr = inst.exports.g(FRAME_SIZE * 4);
      this._syncMemoryViews();
      this._resetQueues();
      this.ready = Boolean(this.state && this.inPtr && this.outPtr);
      this.port.postMessage({ type: 'ready', ok: this.ready, latencyProfile: this.profileKey });
    } catch (err) {
      this.ready = false;
      this.port.postMessage({ type: 'ready', ok: false, error: err?.message || 'WASM init failed' });
    }
  }

  _cleanup() {
    try {
      if (this.wasmExports) {
        if (this.inPtr) this.wasmExports.i(this.inPtr);
        if (this.outPtr) this.wasmExports.i(this.outPtr);
        if (this.state) this.wasmExports.h(this.state);
      }
    } catch {}
    this.ready = false;
    this.primed = false;
    this.state = 0;
    this.inPtr = 0;
    this.outPtr = 0;
    this.f32View = null;
    this.u8View = null;
  }

  _applyTonePreservingGain(sample, extraGain = 1.0, manualGain = this.smoothedGain) {
    const x = sample * manualGain * extraGain;
    const absX = x < 0 ? -x : x;
    if (absX <= SOFT_KNEE_START) return x;
    const headroom = TRUE_PEAK_CEILING - SOFT_KNEE_START;
    const compressed = SOFT_KNEE_START + headroom * Math.tanh((absX - SOFT_KNEE_START) / headroom);
    return x < 0 ? -compressed : compressed;
  }

  _processOneFrame() {
    this._syncMemoryViews();
    const f32 = this.f32View;
    const inBuf = this.inBuf;
    const outBuf = this.outBuf;
    const dryFrame = this.dryFrame;
    const prevDryFrame = this.prevDryFrame;
    const inIdx = this.inPtr >> 2;
    const outIdx = this.outPtr >> 2;

    // Copy 480 samples using single-cycle bitmask & contiguous dry scratchpad (sanitize broken-driver NaN/Inf)
    let rd = this.inRead;
    for (let i = 0; i < FRAME_SIZE; i += 1) {
      const rawIn = inBuf[rd];
      const s = Number.isFinite(rawIn) ? rawIn : 0;
      dryFrame[i] = s;
      f32[inIdx + i] = s * SCALE_TO_INT16;
      rd = (rd + 1) & BUF_MASK;
    }
    this.inRead = rd;
    this.inCount -= FRAME_SIZE;

    // Stage 0: Zero-allocation 16 kHz Partitioned-Block FDAF Loopback AEC (cancels Discord, YouTube & any output)
    const aecEnabled = this.loopbackAecOn && this.loopbackAecMode !== 'off';
    if (aecEnabled && (this.aecRefCount >= AEC_FRAME_16K || this.aecEverReceived)) {
      this._runLoopbackAec(dryFrame, f32, inIdx);
    } else {
      this.aecActiveNow = false;
      this.aecDoubleTalk = false;
      this.aecMissFrames = 0;
      this.aecResHoldFrames = 0;
      this.aecTailHoldFrames = 0;
      this.aecResGain += (1.0 - this.aecResGain) * 0.15;
      this.aecHfGain += (1.0 - this.aecHfGain) * 0.15;
      this.lastAecCutDb = 0;
      this.lastHfLeakCutDb = 0;
      this.aecSuppressingNow = false;
      this.leakGateState = 'open';
    }

    // Run RNNoise WASM STFT overlap-add denoiser on AEC-cleaned 48 kHz frame
    const vad = this.wasmExports.j(this.state, this.outPtr, this.inPtr);
    this.lastVad = vad;

    // 180 ms VAD hangtime hysteresis prevents snapping shut mid-word or causing breathing tails
    if (vad >= 0.45) {
      this.vadHangRemaining = VAD_HANG_FRAMES;
    } else if (this.vadHangRemaining > 0) {
      this.vadHangRemaining -= 1;
    }
    const isSpeechActive = vad >= 0.45 || this.vadHangRemaining > 0;

    // VAD-guided adaptive wet/dry mix (phase-aligned to prevDryFrame — ZERO comb filtering!)
    // CRITICAL: When AEC/Leak Shield is actively suppressing far-end playback bleed, NEVER re-inject
    // raw playback-contaminated audio via tonePreserve dry-blending!
    let targetMix = this.strength;
    if (this.aecSuppressingNow) {
      targetMix = 1.0;
    } else if (this.toneGuardOn && this.tonePreserve > 0.001) {
      const speechFactor = isSpeechActive ? Math.max(0.55, Math.min(1, (vad - 0.15) / 0.45)) : 0;
      const maxRetain = this.tonePreserve * 0.35;
      targetMix = this.strength * (1.0 - maxRetain * speechFactor);
      if (isSpeechActive && targetMix > MAX_ACTIVE_VOWEL_MIX) {
        targetMix = MAX_ACTIVE_VOWEL_MIX;
      }
    }
    const smoothRate = targetMix < this.smoothedMix ? 0.28 : (isSpeechActive ? 0.08 : 0.06);
    const mixStart = this.prevSmoothedMix;
    this.smoothedMix += (targetMix - this.smoothedMix) * smoothRate;
    const mixEnd = this.smoothedMix;
    this.prevSmoothedMix = mixEnd;

    // Measure RMS of the phase-aligned frame N-1 for accurate audio-thread gate & tone score
    let drySq = 0;
    const hasPrev = this.hasPrevDryFrame;
    if (hasPrev) {
      for (let i = 0; i < FRAME_SIZE; i += 1) {
        const ds = prevDryFrame[i];
        drySq += ds * ds;
      }
    }
    const dryRms = Math.sqrt(drySq / FRAME_SIZE);

    // Sample-accurate audio-thread Noise Gate (ONLY when explicitly enabled; unity 1.0 otherwise)
    const gateStart = this.prevGateGain;
    if (this.noiseGateOn) {
      const openNow = dryRms >= this.gateThresholdLin || vad >= 0.45;
      if (openNow) {
        this.gateHangRemaining = VAD_HANG_FRAMES;
      } else if (this.gateHangRemaining > 0) {
        this.gateHangRemaining -= 1;
      }
      const gateTarget = (openNow || this.gateHangRemaining > 0) ? 1.0 : this.gateFloorLin;
      const relCoeff = this.gateFloorDb <= -40 ? 0.05 : (this.gateFloorDb <= -26 ? 0.065 : 0.085);
      const gateCoeff = gateTarget > this.gateGain ? 0.90 : relCoeff; // fast open, smooth release
      this.gateGain += (gateTarget - this.gateGain) * gateCoeff;
    } else {
      this.gateGain = 1.0;
    }
    const gateEnd = this.gateGain;
    this.prevGateGain = gateEnd;

    const lvlStart = this.autoLevelOn ? this.prevLevelerGain : 1.0;
    const lvlEnd = this.autoLevelOn ? this.levelerGain : 1.0;
    this.prevLevelerGain = this.levelerGain;

    const invFrame = 1.0 / FRAME_SIZE;
    const mixStep = (mixEnd - mixStart) * invFrame;
    const lvlStep = (lvlEnd - lvlStart) * invFrame;
    const gateStep = (gateEnd - gateStart) * invFrame;
    let curMix = mixStart;
    let curLvl = lvlStart;
    let curGate = gateStart;
    let curGain = this.smoothedGain;
    const targetGain = this.outputGain;

    let wetSq = 0;
    let dryLowSq = 0;
    let wetLowSq = 0;
    let dLp = this.dryLowLp;
    let wLp = this.wetLowLp;
    let deLp = this.deEssLp;
    let plLp = this.plosiveLp;
    let deGain = this.deEssGain;
    let plGain = this.plosiveGain;
    let fastE = this.revFastEnv;
    let slowE = this.revSlowEnv;
    let rGain = this.revGain;
    const useDeEss = this.dynamicDeEsserOn && this.dynamicDeEsserDb < -0.2;
    const deMin = this.deEssMinGain;
    const usePlosive = this.plosiveGuardOn;
    const deRevAmt = this.deReverbStrength;
    const clarityAmt = this.clarityRestore;
    let clLp = this.clarityLp;
    let clAmt = this.clarityGain;
    // Gate clarity strictly on active speech VAD AND never lift >3.5 kHz while suppressing playback bleed!
    const targetClarityAmt = (!this.aecSuppressingNow && clarityAmt > 0.001 && vad >= 0.45) ? clarityAmt * 0.48 : 0;
    let prevOut = this.prevFinalOut;
    let minDeEss = 1.0;
    let minPlosive = 1.0;
    let minDeRev = 1.0;
    let clips = this.clipCount;
    let wr = this.outWrite;
    let peak = this.peakOut;

    for (let i = 0; i < FRAME_SIZE; i += 1) {
      // Exact 480-sample delay match eliminates RNNoise comb filtering
      const dryAligned = hasPrev ? prevDryFrame[i] : 0;
      const wetS = f32[outIdx + i] * SCALE_FROM_INT16;
      let blended = wetS * curMix + dryAligned * (1.0 - curMix);

      // 1. Dynamic De-Esser: split-band high (>5.5 kHz) detector — ducks ONLY harsh S/T spikes
      deLp += DEESS_LPF_ALPHA * (blended - deLp);
      const hiBand = blended - deLp;
      if (useDeEss) {
        const hiAbs = hiBand < 0 ? -hiBand : hiBand;
        const allAbs = blended < 0 ? -blended : blended;
        const isSibilant = hiAbs > 0.045 && hiAbs > allAbs * 0.58;
        const dTarget = isSibilant ? deMin : 1.0;
        deGain += (dTarget - deGain) * (dTarget < deGain ? 0.04 : 0.003);
        if (deGain < minDeEss) minDeEss = deGain;
        blended = deLp + hiBand * deGain;
      }

      // 2. Adaptive Plosive Guard: sub-135 Hz P/B air pop & desk-bump suppressor
      plLp += PLOSIVE_LPF_ALPHA * (blended - plLp);
      if (usePlosive) {
        const midBand = blended - plLp;
        const loAbs = plLp < 0 ? -plLp : plLp;
        const midAbs = midBand < 0 ? -midBand : midBand;
        const isPop = loAbs > 0.05 && loAbs > midAbs * 2.1;
        const pTarget = isPop ? 0.25 : 1.0;
        plGain += (pTarget - plGain) * (pTarget < plGain ? 0.06 : 0.0025);
        if (plGain < minPlosive) minPlosive = plGain;
        blended = midBand + plLp * plGain;
      }

      // 3. Room De-Reverb / Hollow-Echo Tightener (direct vs decaying wall-bounce tail)
      const bAbs = blended < 0 ? -blended : blended;
      fastE += (bAbs - fastE) * (bAbs > fastE ? 0.015 : 0.002);
      slowE += (bAbs - slowE) * (bAbs > slowE ? 0.0012 : 0.00025);
      if (deRevAmt > 0.001) {
        const tailExcess = slowE > fastE * 1.18 && slowE > 0.004
          ? Math.min(1, (slowE - fastE * 1.18) / (slowE + 1e-5))
          : 0;
        const rTarget = 1.0 - deRevAmt * 0.72 * tailExcess;
        rGain += (rTarget - rGain) * (rTarget < rGain ? 0.004 : 0.018);
        if (rGain < minDeRev) minDeRev = rGain;
        blended *= rGain;
      }

      // 3b. Speech-VAD-Gated Anti-Hiss Clarity Restore (>3.5 kHz air recovery, 0 dB in silence)
      clLp += CLARITY_LPF_ALPHA * (blended - clLp);
      clAmt += (targetClarityAmt - clAmt) * (targetClarityAmt > clAmt ? 0.004 : 0.0015);
      if (clAmt > 0.001) {
        blended += (blended - clLp) * clAmt;
      }

      // Track chest/fundamental low-band energy before makeup gain for honest tone match %
      dLp += LOW_LPF_ALPHA * (dryAligned - dLp);
      wLp += LOW_LPF_ALPHA * (blended - wLp);
      wetSq += blended * blended;
      dryLowSq += dLp * dLp;
      wetLowSq += wLp * wLp;

      // Smooth manual gain glide prevents zipper clicks when adjusting the Gain slider
      curGain += (targetGain - curGain) * GAIN_SMOOTH_ALPHA;
      const preLimAbs = (blended * curGain * curLvl * curGate);
      if (preLimAbs > 0.99 || preLimAbs < -0.99) clips += 1;

      // Transparent tone-preserving soft-knee gain + inter-sample -1.0 dBTP guard
      let finalS = this._applyTonePreservingGain(blended, curLvl * curGate, curGain);
      if (!Number.isFinite(finalS)) finalS = 0;
      const midEst = (prevOut + finalS) * 0.5;
      const midAbs = midEst < 0 ? -midEst : midEst;
      if (midAbs > TRUE_PEAK_CEILING) {
        finalS *= (TRUE_PEAK_CEILING / midAbs);
      }
      prevOut = finalS;
      const absFinal = finalS < 0 ? -finalS : finalS;
      if (absFinal > peak) peak = absFinal;

      outBuf[wr] = finalS;
      wr = (wr + 1) & BUF_MASK;
      curMix += mixStep;
      curLvl += lvlStep;
      curGate += gateStep;
    }

    // Advance phase-aligned dry delay line (zero allocations)
    prevDryFrame.set(dryFrame);
    this.hasPrevDryFrame = true;

    this.smoothedGain = curGain;
    this.dryLowLp = dLp;
    this.wetLowLp = wLp;
    this.deEssLp = deLp;
    this.plosiveLp = plLp;
    this.deEssGain = deGain;
    this.plosiveGain = plGain;
    this.revFastEnv = fastE;
    this.revSlowEnv = slowE;
    this.revGain = rGain;
    this.clarityLp = clLp;
    this.clarityGain = clAmt;
    this.prevFinalOut = prevOut;
    this.clipCount = clips;
    this.lastDeEssCutDb = Math.round(20 * Math.log10(Math.max(0.1, minDeEss)) * 10) / 10;
    this.lastPlosiveCutDb = Math.round(20 * Math.log10(Math.max(0.1, minPlosive)) * 10) / 10;
    this.lastDeReverbCutDb = Math.round(20 * Math.log10(Math.max(0.1, minDeRev)) * 10) / 10;
    if (vad < 0.25 && dryRms > 0.00003) {
      this.noiseFloorRms += (dryRms - this.noiseFloorRms) * 0.05;
    } else if (vad >= 0.6 && dryRms > 0.005) {
      this.speechRmsEst += (dryRms - this.speechRmsEst) * 0.08;
    }
    this.outWrite = wr;
    this.outCount += FRAME_SIZE;
    this.peakOut = peak;

    // Update speech-only smart auto-leveler & honest tone score during active speech frames
    const wetRms = Math.sqrt(wetSq / FRAME_SIZE);
    if (hasPrev && dryRms > 0.0001) {
      const cutDb = 20 * Math.log10(Math.max(0.00001, wetRms) / dryRms);
      this.lastNoiseCutDb = Math.round(Math.max(-45, Math.min(12, cutDb)) * 10) / 10;
    }
    // Very smooth speech-only leveling so low-end bass never pumps during gain changes
    if (this.autoLevelOn && dryRms >= 0.01 && vad >= 0.5) {
      const desired = Math.max(LEVELER_MIN_GAIN, Math.min(LEVELER_MAX_GAIN, LEVELER_TARGET_RMS / (wetRms + 1e-6)));
      const coeff = desired < this.levelerGain ? 0.025 : 0.012;
      this.levelerGain = Math.max(LEVELER_MIN_GAIN, Math.min(LEVELER_MAX_GAIN, this.levelerGain + (desired - this.levelerGain) * coeff));
    }
    if (hasPrev && dryRms >= 0.004 && vad >= 0.35) {
      const dryLowRms = Math.sqrt(dryLowSq / FRAME_SIZE);
      const wetLowRms = Math.sqrt(wetLowSq / FRAME_SIZE);
      const dRatio = Math.max(0, Math.min(1, dryLowRms / (dryRms + 1e-6)));
      const wRatio = Math.max(0, Math.min(1, wetLowRms / (wetRms + 1e-6)));
      const score = Math.max(55, Math.min(100, Math.round(100 - Math.abs(dRatio - wRatio) * 120)));
      this.lastToneScore = Math.round(this.lastToneScore * 0.75 + score * 0.25);
    }
  }

  /**
   * Zero-allocation 16 kHz Partitioned-Block Frequency-Domain Adaptive Filter (PBFDAF, 80 ms tail)
   * with 4th-order Butterworth anti-aliasing LPF, bidirectional delay search (-80..+250 ms),
   * coherence-based residual echo suppression, divergence safety guard, and 160 ms burst-jitter hold.
   */
  _runLoopbackAec(dryFrame, f32, inIdx) {
    const far16 = this.aecFar16;
    const near16 = this.aecNear16;
    const farDel16 = this.aecFarDel16;
    const yHat16 = this.aecYHat16;
    const refRing = this.aecRefRing;
    const hist = this.aecHist;
    const ndBuf = this.aecNearDelay48;
    const alignedDry = this.aecAlignedDry48;

    // 1. Always push live 48 kHz dry frame into the shared-timeline alignment ring
    let ndw = this.aecNearDelayWrite;
    for (let i = 0; i < FRAME_SIZE; i += 1) {
      ndBuf[ndw] = dryFrame[i];
      ndw = (ndw + 1) & AEC_NEAR_DELAY_MASK;
    }
    this.aecNearDelayWrite = ndw;

    // Read current causal mic frame (0 ms normally; <= 80 ms only when negative lag detected)
    const align48 = this.aecNearAlign48;
    const ndReadStart = (ndw - FRAME_SIZE - align48 + AEC_NEAR_DELAY_SIZE) & AEC_NEAR_DELAY_MASK;
    for (let i = 0; i < FRAME_SIZE; i += 1) {
      alignedDry[i] = ndBuf[(ndReadStart + i) & AEC_NEAR_DELAY_MASK];
    }

    // 2. Pull 16 kHz loopback reference frame (hold cleanly without dropping active state on burst jitter!)
    const hasRef = this.aecRefCount >= AEC_FRAME_16K;
    let farSq = 0;
    let hw = this.aecHistWrite;
    if (hasRef) {
      this.aecMissFrames = 0;
      this.aecActiveNow = true;
      let rr = this.aecRefRead;
      for (let k = 0; k < AEC_FRAME_16K; k += 1) {
        const fS = refRing[rr];
        rr = (rr + 1) & AEC_REF_MASK;
        far16[k] = fS;
        hist[hw] = fS;
        hw = (hw + 1) & AEC_REF_MASK;
        farSq += fS * fS;
      }
      this.aecRefRead = rr;
      this.aecRefCount -= AEC_FRAME_16K;
      this.aecHistWrite = hw;
    } else {
      this.aecMissFrames += 1;
      for (let k = 0; k < AEC_FRAME_16K; k += 1) {
        far16[k] = 0;
        hist[hw] = 0;
        hw = (hw + 1) & AEC_REF_MASK;
      }
      this.aecHistWrite = hw;
      if (this.aecMissFrames > AEC_MISS_HOLD_FRAMES) {
        this.aecActiveNow = false;
        this.aecDoubleTalk = false;
        this.aecResGain += (1.0 - this.aecResGain) * 0.12;
        this.lastAecCutDb = 0;
        for (let i = 0; i < FRAME_SIZE; i += 1) {
          dryFrame[i] = alignedDry[i];
          f32[inIdx + i] = alignedDry[i] * SCALE_TO_INT16;
        }
        return;
      }
    }

    // 3. 4th-order Butterworth anti-aliasing LPF @ 6.8 kHz on 48 kHz mic before 3:1 decimation to 16 kHz
    let z1a = this.aaZ1a; let z2a = this.aaZ2a;
    let z1b = this.aaZ1b; let z2b = this.aaZ2b;
    let nearSq = 0;
    for (let k = 0; k < AEC_FRAME_16K; k += 1) {
      const b = k * 3;
      let acc = 0;
      for (let s = 0; s < 3; s += 1) {
        const x0 = alignedDry[b + s];
        const y1 = AA_LPF1.b0 * x0 + z1a;
        z1a = AA_LPF1.b1 * x0 - AA_LPF1.a1 * y1 + z2a;
        z2a = AA_LPF1.b2 * x0 - AA_LPF1.a2 * y1;
        const y2 = AA_LPF2.b0 * y1 + z1b;
        z1b = AA_LPF2.b1 * y1 - AA_LPF2.a1 * y2 + z2b;
        z2b = AA_LPF2.b2 * y1 - AA_LPF2.a2 * y2;
        acc += y2;
      }
      const nS = acc * (1.0 / 3.0);
      near16[k] = nS;
      nearSq += nS * nS;
    }
    this.aaZ1a = z1a; this.aaZ2a = z2a;
    this.aaZ1b = z1b; this.aaZ2b = z2b;

    const farRms = Math.sqrt(farSq / AEC_FRAME_16K);
    const nearRms = Math.sqrt(nearSq / AEC_FRAME_16K);
    if (hasRef) this.aecLastRefRms = farRms;

    // 4. Shared-timeline envelope tracker (4 bins * 2.5 ms per 10 ms frame) + bidirectional lag search (-80..+250 ms)
    // Only record & search when reference frame is present so WASAPI 50 ms burst gaps never poison lag correlation!
    if (hasRef) {
      const fEnv = this.aecFarEnv;
      const nEnv = this.aecNearEnv;
      let ew = this.aecEnvWrite;
      for (let seg = 0; seg < 4; seg += 1) {
        let fe = 0;
        let ne = 0;
        const base = seg * 40;
        for (let j = 0; j < 40; j += 1) {
          const fv = far16[base + j];
          const nv = near16[base + j];
          fe += fv < 0 ? -fv : fv;
          ne += nv < 0 ? -nv : nv;
        }
        fEnv[ew] = fe * 0.025;
        nEnv[ew] = ne * 0.025;
        ew = (ew + 1) & AEC_ENV_MASK;
      }
      this.aecEnvWrite = ew;
      this.aecEnvFrames += 1;
    }

    const needFastLock = !this.aecLagLocked && this.aecEnvFrames >= 10;
    if (hasRef && farRms >= 0.0025 && (needFastLock || this.aecEnvFrames >= 20)) {
      this.aecEnvFrames = 0;
      let bestLag = 0;
      let bestCorr = 0;
      const win = 56; // 140 ms envelope window (true zero-mean Pearson correlation — immune to steady hum/tones!)
      const ewCur = this.aecEnvWrite;
      for (let lag = -AEC_MAX_NEG_LAG_BINS; lag <= AEC_MAX_POS_LAG_BINS; lag += 1) {
        let sumF = 0;
        let sumN = 0;
        let cnt = 0;
        for (let m = 0; m < win; m += 1) {
          if (lag < 0 && m < -lag) continue;
          const nIdx = (ewCur - 1 - m + AEC_ENV_LEN) & AEC_ENV_MASK;
          const fIdx = (nIdx - lag + AEC_ENV_LEN) & AEC_ENV_MASK;
          sumF += this.aecFarEnv[fIdx];
          sumN += this.aecNearEnv[nIdx];
          cnt += 1;
        }
        if (cnt < 20) continue;
        const meanF = sumF / cnt;
        const meanN = sumN / cnt;
        let dot = 0;
        let ef = 0;
        let en = 0;
        for (let m = 0; m < win; m += 1) {
          if (lag < 0 && m < -lag) continue;
          const nIdx = (ewCur - 1 - m + AEC_ENV_LEN) & AEC_ENV_MASK;
          const fIdx = (nIdx - lag + AEC_ENV_LEN) & AEC_ENV_MASK;
          const fv = this.aecFarEnv[fIdx] - meanF;
          const nv = this.aecNearEnv[nIdx] - meanN;
          dot += fv * nv;
          ef += fv * fv;
          en += nv * nv;
        }
        const norm = dot / Math.sqrt(Math.max(1e-10, ef * en));
        if (norm > bestCorr) {
          bestCorr = norm;
          bestLag = lag;
        }
      }
      this.aecBestLagCorr = bestCorr;
      if (bestCorr >= 0.34) {
        this.aecLagLocked = true;
        // Total physical lag accounts for any near-end alignment currently applied
        const curAlignBins = Math.round(this.aecNearAlign48 / 120);
        const rawLagBins = bestLag - curAlignBins;
        if (rawLagBins >= 0) {
          const nextDelay = Math.min(AEC_MAX_POS_LAG_BINS * 40, rawLagBins * 40);
          if (Math.abs(nextDelay - this.aecDelaySamples) > 80 || this.aecNearAlign48 !== 0) {
            this.aecDelaySamples = nextDelay;
            this.aecTargetNearAlign48 = 0;
            this.aecNearAlign48 = 0;
            this.aecWRe.fill(0);
            this.aecWIm.fill(0);
            this.aecDivCount = 0;
          }
          this.aecSignedLagMs = Math.round(rawLagBins * 2.5 * 10) / 10;
        } else {
          // Reference arrived after mic! Hold causal alignment buffer so echo aligns inside 80 ms FIR.
          const negMs = -rawLagBins * 2.5;
          const needAlign48 = Math.min(3840, Math.max(480, Math.round((negMs + 5) * 48)));
          if (Math.abs(needAlign48 - this.aecNearAlign48) > 240) {
            this.aecTargetNearAlign48 = needAlign48;
            this.aecNearAlign48 = needAlign48;
            this.aecDelaySamples = 0;
            this.aecWRe.fill(0);
            this.aecWIm.fill(0);
            this.aecDivCount = 0;
          }
          this.aecSignedLagMs = Math.round(-negMs * 10) / 10;
        }
      }
    }

    // Idle bypass when Windows output is silent (still honors brief residual hold!)
    if (!hasRef && this.aecMissFrames > 0) {
      // During brief WASAPI burst starvation, hold existing residual gain cleanly without collapsing to 1.0
      const holdGain = this.aecResGain;
      let outSq = 0;
      for (let i = 0; i < FRAME_SIZE; i += 1) {
        const cleaned = alignedDry[i] * holdGain;
        dryFrame[i] = cleaned;
        f32[inIdx + i] = cleaned * SCALE_TO_INT16;
        outSq += cleaned * cleaned;
      }
      const outRms = Math.sqrt(outSq / FRAME_SIZE);
      if (nearRms > 0.0005) {
        this.lastAecCutDb = Math.round(Math.max(-45, Math.min(0, 20 * Math.log10(Math.max(0.00001, outRms) / nearRms))) * 10) / 10;
      }
      return;
    }

    // If the loopback ring overflowed and dropped samples, force immediate lag re-lock while holding shield closed
    if (this.aecRefDropped) {
      this.aecRefDropped = false;
      this.aecLagLocked = false;
      this.aecEnvFrames = 20;
      this.aecResHoldFrames = Math.max(this.aecResHoldFrames, AEC_RES_HOLD_FRAMES);
      if (this.zeroLeakMode) {
        this.aecTailHoldFrames = Math.max(this.aecTailHoldFrames, AEC_TAIL_HOLD_FRAMES);
      }
    }

    if (farRms < 0.0008 && this.aecResHoldFrames <= 0 && this.aecTailHoldFrames <= 0) {
      this.aecDoubleTalk = false;
      this.aecSuppressingNow = false;
      this.leakGateState = 'open';
      this.aecResGain += (1.0 - this.aecResGain) * 0.20;
      this.aecHfGain += (1.0 - this.aecHfGain) * 0.20;
      this.lastAecCutDb = 0;
      this.lastHfLeakCutDb = 0;
      for (let i = 0; i < FRAME_SIZE; i += 1) {
        dryFrame[i] = alignedDry[i];
        f32[inIdx + i] = alignedDry[i] * SCALE_TO_INT16;
      }
      return;
    }

    const isAggressive = this.loopbackAecMode === 'aggressive';
    const isZeroLeak = this.zeroLeakMode && isAggressive;
    const resFloor = isZeroLeak
      ? this.zeroLeakFloorLin
      : (isAggressive ? AEC_RES_FLOOR_AGGRESSIVE : AEC_RES_FLOOR_BALANCED);
    const muBase = isAggressive ? 0.36 : 0.24;

    // 5. Read delay-aligned far-end frame and run PBFDAF (N=512, M=160, P=8 -> 80 ms adaptive tail!)
    const histReadBase = (hw - AEC_FRAME_16K - this.aecDelaySamples + AEC_REF_SIZE) & AEC_REF_MASK;
    let dotFarNear = 0;
    let farDelSq = 0;
    for (let k = 0; k < AEC_FRAME_16K; k += 1) {
      const fd = hist[(histReadBase + k) & AEC_REF_MASK];
      farDel16[k] = fd;
      dotFarNear += fd * near16[k];
      farDelSq += fd * fd;
    }
    const farDelRms = Math.sqrt(farDelSq / AEC_FRAME_16K);
    const farNearCorr = Math.abs(dotFarNear) / Math.sqrt(Math.max(1e-10, farDelSq * nearSq));

    // Slide 512-sample overlap-save far-end block left by 160 samples
    const fBlk = this.aecFarBlock;
    fBlk.copyWithin(0, AEC_FRAME_16K);
    fBlk.set(farDel16, AEC_OS_OFF);

    const fftRe = this.aecFftRe;
    const fftIm = this.aecFftIm;
    fftRe.set(fBlk);
    fftIm.fill(0);
    aecFft512(fftRe, fftIm, false);

    // Store spectrum in current circular partition slot
    const pHead = this.aecPartHead;
    const xReAll = this.aecXRe;
    const xImAll = this.aecXIm;
    const wReAll = this.aecWRe;
    const wImAll = this.aecWIm;
    const headOff = pHead * AEC_BINS;
    for (let k = 0; k < AEC_BINS; k += 1) {
      xReAll[headOff + k] = fftRe[k];
      xImAll[headOff + k] = fftIm[k];
    }

    // Frequency-domain filter output Y = sum_{p=0..P-1} X[pHead - p] * W[p]
    const yRe = this.aecYRe;
    const yIm = this.aecYIm;
    yRe.fill(0);
    yIm.fill(0);
    for (let p = 0; p < AEC_PARTS; p += 1) {
      let slot = pHead - p;
      if (slot < 0) slot += AEC_PARTS;
      const xOff = slot * AEC_BINS;
      const wOff = p * AEC_BINS;
      for (let k = 0; k < AEC_BINS; k += 1) {
        const xr = xReAll[xOff + k];
        const xi = xImAll[xOff + k];
        const wr = wReAll[wOff + k];
        const wi = wImAll[wOff + k];
        yRe[k] += xr * wr - xi * wi;
        yIm[k] += xr * wi + xi * wr;
      }
    }
    // Mirror conjugate symmetry for strictly real IFFT
    for (let k = 1; k < AEC_FFT_N >> 1; k += 1) {
      yRe[AEC_FFT_N - k] = yRe[k];
      yIm[AEC_FFT_N - k] = -yIm[k];
    }
    aecFft512(yRe, yIm, true);

    // Error signal e = near - yHat (exact overlap-save tail [352..511])
    let errSq = 0;
    let ySq = 0;
    let dotNearErr = 0;
    let dotErrFar = 0;
    for (let k = 0; k < AEC_FRAME_16K; k += 1) {
      let y = yRe[AEC_OS_OFF + k];
      if (!Number.isFinite(y)) y = 0;
      yHat16[k] = y;
      const err = near16[k] - y;
      ySq += y * y;
      errSq += err * err;
      dotNearErr += near16[k] * err;
      dotErrFar += err * farDel16[k];
    }

    let errRms = Math.sqrt(errSq / AEC_FRAME_16K);
    const yRms = Math.sqrt(ySq / AEC_FRAME_16K);

    // 6. Divergence safety guard: NEVER allow AEC to amplify echo above input!
    let diverged = false;
    if (farDelRms >= 0.002 && errRms > nearRms * 1.15 && nearRms > 0.0005) {
      diverged = true;
      this.aecDivCount += 1;
      yHat16.fill(0);
      errRms = nearRms;
      errSq = nearSq;
      dotNearErr = nearSq;
      dotErrFar = dotFarNear;
      if (this.aecDivCount >= 2) {
        const shrink = this.aecDivCount >= 4 ? 0 : 0.5;
        for (let i = 0; i < wReAll.length; i += 1) {
          wReAll[i] *= shrink;
          wImAll[i] *= shrink;
        }
        if (this.aecDivCount >= 4) {
          this.aecDivCount = 0;
          this.aecLagLocked = false;
          this.aecEnvFrames = 20; // re-run bidirectional lag search immediately
        }
      }
    } else if (this.aecDivCount > 0) {
      this.aecDivCount -= 1;
    }

    // 7. Coherence + ERLE double-talk detection (never snaps open to 0 dB on unconverged YouTube/Discord bleed!)
    const erle = 1.0 - Math.min(1.0, errSq / Math.max(1e-10, nearSq));
    const corrNearErr = dotNearErr / Math.sqrt(Math.max(1e-10, nearSq * errSq));
    const corrErrFar = Math.abs(dotErrFar) / Math.sqrt(Math.max(1e-10, errSq * farDelSq));
    const farActive = farDelRms >= 0.002 || farRms >= 0.002;
    const dtRatio = isZeroLeak ? 0.58 : (isAggressive ? 0.55 : 0.48);
    const isGenuineDoubleTalk = nearRms >= 0.004
      && nearRms > Math.max(farDelRms, farRms) * dtRatio
      && corrNearErr > (isZeroLeak ? 0.68 : 0.66)
      && corrErrFar < (isZeroLeak ? 0.32 : 0.35)
      && (erle < 0.45 || errRms > yRms * 1.15);

    const echoLikely = farActive && !isGenuineDoubleTalk && (
      erle >= 0.28
      || farNearCorr >= 0.28
      || corrErrFar >= 0.28
      || this.aecBestLagCorr >= 0.38
      || nearRms <= Math.max(farDelRms, farRms) * (isZeroLeak ? 1.35 : (isAggressive ? 1.15 : 0.85))
    );

    if (echoLikely) {
      this.aecResHoldFrames = AEC_RES_HOLD_FRAMES;
      if (isZeroLeak) this.aecTailHoldFrames = AEC_TAIL_HOLD_FRAMES;
    } else if (isGenuineDoubleTalk) {
      this.aecResHoldFrames = 0;
      this.aecTailHoldFrames = 0;
    } else {
      if (this.aecResHoldFrames > 0) this.aecResHoldFrames -= 1;
      if (this.aecTailHoldFrames > 0) this.aecTailHoldFrames -= 1;
    }

    this.aecDoubleTalk = isGenuineDoubleTalk;
    let resTarget = 1.0;
    if (isGenuineDoubleTalk) {
      resTarget = 1.0;
      this.aecSuppressingNow = false;
      this.leakGateState = 'open';
    } else if (echoLikely || this.aecResHoldFrames > 0 || (isZeroLeak && this.aecTailHoldFrames > 0)) {
      // Scale to deep floor (-60 dB in Zero-Leak Headset mode) so IEM/headset crosstalk is silenced completely
      resTarget = resFloor;
      this.aecSuppressingNow = true;
      this.leakGateState = echoLikely ? 'sealed' : 'hold';
    } else if (farActive && yRms > 0.0005 && erle > 0.15) {
      resTarget = Math.max(resFloor, 1.0 - erle * 1.4);
      this.aecSuppressingNow = resTarget < 0.6;
      this.leakGateState = resTarget < 0.2 ? 'sealed' : (resTarget < 0.7 ? 'hold' : 'open');
    } else {
      this.aecSuppressingNow = false;
      this.leakGateState = 'open';
    }

    // 8. Per-bin power-normalized PBFDAF weight update + round-robin gradient constraint
    const pow = this.aecPow;
    const allowAdapt = !diverged && farDelRms >= 0.0015 && !isGenuineDoubleTalk;
    if (allowAdapt) {
      const eRe = this.aecERe;
      const eIm = this.aecEIm;
      eRe.fill(0);
      eIm.fill(0);
      for (let k = 0; k < AEC_FRAME_16K; k += 1) {
        eRe[AEC_OS_OFF + k] = near16[k] - yHat16[k];
      }
      aecFft512(eRe, eIm, false);

      // Update per-bin smoothed power estimate across all partitions
      for (let k = 0; k < AEC_BINS; k += 1) {
        let pSum = 0;
        for (let p = 0; p < AEC_PARTS; p += 1) {
          const idx = p * AEC_BINS + k;
          pSum += xReAll[idx] * xReAll[idx] + xImAll[idx] * xImAll[idx];
        }
        pow[k] = pow[k] * 0.85 + pSum * 0.15;
      }

      const muScale = muBase / AEC_PARTS;
      for (let p = 0; p < AEC_PARTS; p += 1) {
        let slot = pHead - p;
        if (slot < 0) slot += AEC_PARTS;
        const xOff = slot * AEC_BINS;
        const wOff = p * AEC_BINS;
        for (let k = 0; k < AEC_BINS; k += 1) {
          const denom = pow[k] + AEC_PWR_EPS;
          const step = muScale / denom;
          const xr = xReAll[xOff + k];
          const xi = xImAll[xOff + k];
          const er = eRe[k];
          const ei = eIm[k];
          // conj(X) * E
          const gr = xr * er + xi * ei;
          const gi = xr * ei - xi * er;
          let wr = wReAll[wOff + k] * AEC_LEAK + step * gr;
          let wi = wImAll[wOff + k] * AEC_LEAK + step * gi;
          if (wr > 8.0) wr = 8.0; else if (wr < -8.0) wr = -8.0;
          if (wi > 8.0) wi = 8.0; else if (wi < -8.0) wi = -8.0;
          wReAll[wOff + k] = wr;
          wImAll[wOff + k] = wi;
        }
      }

      // Constrain 1 partition per frame (round-robin) to keep exact 160-tap linear impulse per partition
      const cPart = this.aecFrameIdx % AEC_PARTS;
      const cOff = cPart * AEC_BINS;
      for (let k = 0; k < AEC_BINS; k += 1) {
        fftRe[k] = wReAll[cOff + k];
        fftIm[k] = wImAll[cOff + k];
      }
      for (let k = 1; k < AEC_FFT_N >> 1; k += 1) {
        fftRe[AEC_FFT_N - k] = fftRe[k];
        fftIm[AEC_FFT_N - k] = -fftIm[k];
      }
      aecFft512(fftRe, fftIm, true);
      for (let i = AEC_FRAME_16K; i < AEC_FFT_N; i += 1) fftRe[i] = 0;
      fftIm.fill(0);
      aecFft512(fftRe, fftIm, false);
      for (let k = 0; k < AEC_BINS; k += 1) {
        wReAll[cOff + k] = fftRe[k];
        wImAll[cOff + k] = fftIm[k];
      }
    }

    this.aecPartHead = (pHead + 1) % AEC_PARTS;
    this.aecFrameIdx += 1;

    // 9. Smooth residual echo gain (fast open on double-talk so first syllable is never clipped!)
    const resCoeff = resTarget < this.aecResGain ? 0.35 : (isGenuineDoubleTalk ? 0.72 : 0.25);
    const resStart = this.aecResGain;
    this.aecResGain += (resTarget - this.aecResGain) * resCoeff;
    const resStep = (this.aecResGain - resStart) / FRAME_SIZE;

    // Full-band 6.8–24 kHz HF bleed suppressor (cuts cymbals, gunfire cracks & headset sibilance crosstalk)
    const hfTarget = (!this.hfLeakSuppress || isGenuineDoubleTalk)
      ? 1.0
      : (this.aecSuppressingNow
        ? (isZeroLeak ? this.zeroLeakFloorLin : 0.0316) // -60 dB Zero-Leak / -30 dB Balanced
        : 1.0);
    const hfStart = this.aecHfGain;
    const hfCoeff = hfTarget < this.aecHfGain ? 0.48 : (isGenuineDoubleTalk ? 0.76 : 0.22);
    this.aecHfGain += (hfTarget - this.aecHfGain) * hfCoeff;
    const hfStep = (this.aecHfGain - hfStart) / FRAME_SIZE;

    // Upsample echo estimate to 48 kHz, subtract from full-band dryFrame, and apply HF bleed cut
    let curRes = resStart;
    let curHf = hfStart;
    let hfLp = this.aecHfLp;
    let prevY = this.aecPrevYHat;
    let outSq = 0;
    let hfInSq = 0;
    let hfOutSq = 0;
    for (let k = 0; k < AEC_FRAME_16K; k += 1) {
      const yCur = yHat16[k];
      const dY = (yCur - prevY) * (1.0 / 3.0);
      const base = k * 3;
      for (let s = 0; s < 3; s += 1) {
        const idx = base + s;
        const y48 = prevY + dY * (s + 1);
        const sub = alignedDry[idx] - y48;
        hfLp += AEC_HF_SPLIT_ALPHA * (sub - hfLp);
        const hfBand = sub - hfLp;
        // Independent per-band floor — never double-attenuates curHf * curRes!
        const totalHfGain = curHf < curRes ? curHf : curRes;
        const hfScaled = hfBand * totalHfGain;
        hfInSq += hfBand * hfBand;
        hfOutSq += hfScaled * hfScaled;
        let cleaned = hfLp * curRes + hfScaled;
        if (!Number.isFinite(cleaned)) cleaned = 0;
        dryFrame[idx] = cleaned;
        f32[inIdx + idx] = cleaned * SCALE_TO_INT16;
        outSq += cleaned * cleaned;
        curRes += resStep;
        curHf += hfStep;
      }
      prevY = yCur;
    }
    this.aecHfLp = hfLp;
    this.aecPrevYHat = prevY;
    const outRms = Math.sqrt(outSq / FRAME_SIZE);
    if (nearRms > 0.0005) {
      this.lastAecCutDb = Math.round(Math.max(-60, Math.min(0, 20 * Math.log10(Math.max(0.000001, outRms) / nearRms))) * 10) / 10;
    } else {
      this.lastAecCutDb = 0;
    }
    const hfInRms = Math.sqrt(hfInSq / FRAME_SIZE);
    if (hfInRms > 0.0001 && (this.aecHfGain < 0.98 || this.aecResGain < 0.98)) {
      const hfOutRms = Math.sqrt(hfOutSq / FRAME_SIZE);
      this.lastHfLeakCutDb = Math.round(Math.max(-60, Math.min(0, 20 * Math.log10(Math.max(0.000001, hfOutRms) / hfInRms))) * 10) / 10;
    } else {
      this.lastHfLeakCutDb = 0;
    }
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    const outBus = outputs[0];
    const output = outBus?.[0];
    if (!output) return true;
    const outR = outBus.length > 1 ? outBus[1] : null;
    if (!input) {
      output.fill(0);
      if (outR) outR.fill(0);
      return true;
    }

    // One-tap Bypass All: exact untouched raw mic pass-through with zero latency
    if (this.bypassAll) {
      if (!this.wasBypassed) {
        this._resetQueues();
        this.wasBypassed = true;
      }
      output.set(input);
      if (outR) outR.set(output);
      return true;
    }
    if (this.wasBypassed) {
      this._resetQueues();
      this.wasBypassed = false;
    }

    // GPU-first hardware offload / transparent bypass: apply smooth soft-knee gain cleanly
    if (!this.ready || !this.enabled || this.strength <= 0.001) {
      if (this.primed || this.inCount > 0 || this.outCount > 0) this._resetQueues();
      const lvlGain = this.autoLevelOn ? this.levelerGain : 1.0;
      const targetG = this.outputGain;
      if (Math.abs(targetG * lvlGain - 1.0) <= 0.005 && Math.abs(this.smoothedGain - targetG) <= 0.005) {
        this.smoothedGain = targetG;
        output.set(input);
      } else {
        let curG = this.smoothedGain;
        for (let i = 0; i < input.length; i += 1) {
          curG += (targetG - curG) * GAIN_SMOOTH_ALPHA;
          const rawS = Number.isFinite(input[i]) ? input[i] : 0;
          output[i] = this._applyTonePreservingGain(rawS, lvlGain, curG);
        }
        this.smoothedGain = curG;
      }
      if (outR) outR.set(output);
      return true;
    }

    const t0 = getClockMs();
    const inBuf = this.inBuf;
    const outBuf = this.outBuf;
    const n = input.length;

    // 1. Write incoming render quantum into power-of-2 48 kHz input FIFO (streaming resample when nativeRate !== 48 kHz)
    let inWr = this.inWrite;
    if (!this.resamplingActive) {
      for (let i = 0; i < n; i += 1) {
        const s = Number.isFinite(input[i]) ? input[i] : 0;
        inBuf[inWr] = s;
        inWr = (inWr + 1) & BUF_MASK;
      }
      this.inCount += n;
    } else {
      const step = this.inStep;
      let pos = this.inResampPos;
      let prev = this.inPrevSample;
      let written = 0;
      while (pos < n) {
        const idx = pos | 0;
        const frac = pos - idx;
        let s;
        if (idx === 0) {
          const cur0 = Number.isFinite(input[0]) ? input[0] : 0;
          s = prev + (cur0 - prev) * frac;
        } else {
          const s0 = Number.isFinite(input[idx - 1]) ? input[idx - 1] : 0;
          const s1 = idx < n && Number.isFinite(input[idx]) ? input[idx] : s0;
          s = s0 + (s1 - s0) * frac;
        }
        inBuf[inWr] = s;
        inWr = (inWr + 1) & BUF_MASK;
        written += 1;
        pos += step;
      }
      this.inResampPos = pos - n;
      this.inPrevSample = n > 0 && Number.isFinite(input[n - 1]) ? input[n - 1] : prev;
      this.inCount += written;
    }
    this.inWrite = inWr;

    // 2. Frame-aligned overrun guard (never break 480-sample RNNoise phase alignment)
    if (this.inCount > this.maxQueuedSamples) {
      const excessFrames = Math.floor((this.inCount - this.prefillSamples) / FRAME_SIZE);
      if (excessFrames > 0) {
        const drop = excessFrames * FRAME_SIZE;
        this.inRead = (this.inRead + drop) & BUF_MASK;
        this.inCount -= drop;
        this.overruns += 1;
      }
    }

    // 3. Process full 480-sample RNNoise neural frames with exact dry alignment & ramping
    while (this.inCount >= FRAME_SIZE) {
      this._processOneFrame();
    }

    // 4. Trim runaway output ring buffer cleanly with crossfade (keep primed = true; zero time jump to raw dry)
    if (this.outCount > this.maxQueuedSamples) {
      const dropFrames = Math.floor((this.outCount - this.prefillSamples) / FRAME_SIZE);
      const drop = dropFrames > 0 ? dropFrames * FRAME_SIZE : Math.floor(this.outCount - this.prefillSamples);
      if (drop > 0) {
        this.fadeFromSample = this.lastOutSample;
        this.fadeInRemaining = 128;
        this.outReadPos += drop;
        if (this.outReadPos >= BUF_SIZE) this.outReadPos -= BUF_SIZE;
        this.outCount -= drop;
        this.overruns += 1;
      }
    }

    // 5. Prime up to configured target before switching to queued wet output
    if (!this.primed && this.outCount >= this.prefillSamples) {
      this.primed = true;
      this.driftRate = 1.0;
      this.fadeFromSample = this.lastOutSample;
      this.fadeInRemaining = 128;
    }

    // 6. Smooth clock-drift rate compensation (keeps Voicemeeter / async mics locked with zero dropouts)
    if (this.primed) {
      const targetFill = this.prefillSamples + FRAME_SIZE * 0.5;
      const err = this.outCount - targetFill;
      let targetRate = 1.0;
      if (err > DRIFT_DEADBAND_SAMPLES) {
        targetRate = 1.0 + Math.min(DRIFT_MAX_RATE_DELTA, (err - DRIFT_DEADBAND_SAMPLES) * DRIFT_KP);
      } else if (err < -DRIFT_DEADBAND_SAMPLES) {
        targetRate = 1.0 - Math.min(DRIFT_MAX_RATE_DELTA, (-err - DRIFT_DEADBAND_SAMPLES) * DRIFT_KP);
      }
      this.driftRate += (targetRate - this.driftRate) * 0.05;
    }

    const outStep = this.outBaseStep * this.driftRate;
    const neededSamples = n * outStep + 2;
    if (this.primed && this.outCount >= neededSamples) {
      let rdPos = this.outReadPos;
      for (let i = 0; i < n; i += 1) {
        const i0 = rdPos | 0;
        const i1 = (i0 + 1) & BUF_MASK;
        const frac = rdPos - i0;
        let s = outBuf[i0] + (outBuf[i1] - outBuf[i0]) * frac;
        if (this.fadeInRemaining > 0) {
          const alpha = (128 - this.fadeInRemaining) / 128;
          s = this.fadeFromSample * (1 - alpha) + s * alpha;
          this.fadeInRemaining -= 1;
        }
        output[i] = s;
        rdPos += outStep;
        if (rdPos >= BUF_SIZE) rdPos -= BUF_SIZE;
      }
      this.outReadPos = rdPos;
      this.outCount -= n * outStep;
      if (this.outCount < 0) this.outCount = 0;
      this.lastOutSample = output[n - 1];
    } else if (!this.primed) {
      let curG = this.smoothedGain;
      const targetG = this.outputGain;
      for (let i = 0; i < n; i += 1) {
        curG += (targetG - curG) * GAIN_SMOOTH_ALPHA;
        const rawS = Number.isFinite(input[i]) ? input[i] : 0;
        output[i] = this._applyTonePreservingGain(rawS, 1.0, curG);
      }
      this.smoothedGain = curG;
      this.lastOutSample = output[n - 1];
    } else {
      // Zero-dropout underrun safety net: smoothly crossfade into live dry input (never eat words!)
      this.underruns += 1;
      this.primed = false;
      this.driftRate = 1.0;
      const fromS = this.lastOutSample;
      const invN = 1 / n;
      for (let i = 0; i < n; i += 1) {
        const rawS = Number.isFinite(input[i]) ? input[i] : 0;
        const dry = this._applyTonePreservingGain(rawS);
        const alpha = i * invN;
        output[i] = fromS * (1 - alpha) + dry * alpha;
      }
      this.lastOutSample = output[n - 1];
    }

    // Dual-mono 48 kHz mirror so stereo virtual bridges (Voicemeeter / VB-CABLE) stay centered & clean
    if (outR) outR.set(output);

    const elapsedUs = (getClockMs() - t0) * 1000;
    this.procCount += 1;
    this.procUsSum += elapsedUs;
    if (elapsedUs > this.procUsPeak) this.procUsPeak = elapsedUs;

    const now = currentTime;
    // Report VAD speech confidence at ~10 Hz
    if (now - this.lastVadReportAt >= 0.1) {
      this.lastVadReportAt = now;
      this.port.postMessage({ type: 'vad', value: this.lastVad });
    }
    // Report real audio-thread latency, drift, ring-buffer fill, gain peak, and tone match at ~1 Hz
    if (now - this.lastStatsReportAt >= 1.0) {
      this.lastStatsReportAt = now;
      const avgUs = this.procCount > 0 ? this.procUsSum / this.procCount : 0;
      const budgetUs = (128 / this.nativeRate) * 1000000;
      const totalQueued = this.inCount + this.outCount;
      const queueDelayMs = (totalQueued / INTERNAL_SR) * 1000;
      const bufferFillMs = (this.outCount / INTERNAL_SR) * 1000;
      const ringFillPct = Math.min(100, Math.round((totalQueued / (this.maxQueuedSamples * 2)) * 100));
      const driftPpm = Math.round((this.driftRate - 1.0) * 1_000_000);
      const peakDbfs = this.peakOut > 0.00001 ? Math.max(-90, Math.min(0, Math.round(20 * Math.log10(this.peakOut) * 10) / 10)) : -90;
      const noiseFloorDb = this.noiseFloorRms > 0.00003 ? Math.max(-90, Math.min(-10, Math.round(20 * Math.log10(this.noiseFloorRms)))) : -90;
      const speechDb = this.speechRmsEst > 0.00003 ? Math.max(-90, Math.min(0, Math.round(20 * Math.log10(this.speechRmsEst)))) : -90;
      const snrDb = Math.max(0, Math.round(speechDb - noiseFloorDb));
      const aecRefDb = this.aecLastRefRms > 0.00003 ? Math.max(-90, Math.min(0, Math.round(20 * Math.log10(this.aecLastRefRms)))) : -90;
      const levelerDb = Math.round(20 * Math.log10(Math.max(0.25, this.levelerGain)) * 10) / 10;
      this.port.postMessage({
        type: 'stats',
        processUsAvg: Math.round(avgUs),
        processUsPeak: Math.round(this.procUsPeak),
        budgetPct: Math.min(100, Math.round((avgUs / budgetUs) * 1000) / 10),
        queueDelayMs: Math.round(queueDelayMs * 10) / 10,
        bufferFillMs: Math.round(bufferFillMs * 10) / 10,
        driftPpm,
        ringFillPct,
        underruns: this.underruns,
        overruns: this.overruns,
        clipCount: this.clipCount,
        noiseFloorDb,
        snrDb,
        noiseCutDb: this.lastNoiseCutDb,
        nativeSampleRate: this.nativeRate,
        internalSampleRate: INTERNAL_SR,
        resamplingActive: this.resamplingActive,
        deEssCutDb: this.lastDeEssCutDb,
        plosiveCutDb: this.lastPlosiveCutDb,
        deReverbCutDb: this.lastDeReverbCutDb,
        aecActive: this.aecActiveNow,
        aecRefDb,
        aecEchoCutDb: this.lastAecCutDb,
        hfLeakCutDb: this.lastHfLeakCutDb,
        leakGateState: this.leakGateState,
        aecDelayMs: this.aecSignedLagMs || Math.round((this.aecDelaySamples / 16) * 10) / 10,
        aecDoubleTalk: this.aecDoubleTalk,
        aecLagLocked: this.aecLagLocked,
        toneMatchPct: this.lastToneScore,
        activeMixPct: Math.round(this.smoothedMix * 100),
        peakDbfs,
        levelerDb,
        latencyProfile: this.profileKey
      });
      this.procCount = 0;
      this.procUsSum = 0;
      this.procUsPeak = 0;
      this.peakOut = 0;
    }

    return true;
  }
}

registerProcessor('rnnoise-worklet', RnnoiseWorkletProcessor);
