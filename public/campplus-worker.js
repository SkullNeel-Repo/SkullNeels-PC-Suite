/**
 * Dedicated Web Worker for CAM++ VoxCeleb 16 kHz Speaker Embedding
 * (`3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx`).
 *
 * Uses the lean bundled ONNX Runtime Web WASM engine (`./ort/ort.wasm.min.mjs`),
 * Kaldi-compatible 80-bin log-mel filterbank extraction (16 kHz, 25 ms window,
 * 10 ms shift, pre-emphasis 0.97, Povey window, utterance CMN), and dynamic
 * `session.inputNames[0]` / `session.outputNames[0]` tensor binding so it works
 * across sherpa-onnx CAM++ export naming variations (returns L2-normalized embedding).
 *
 * 100% user-mode, offline, zero network calls, zero raw audio retention.
 */

const TARGET_SR = 16000;
const WIN_LEN = 400; // 25 ms @ 16 kHz
const HOP_LEN = 160; // 10 ms @ 16 kHz
const FFT_SIZE = 512;
const N_BINS_FFT = (FFT_SIZE >> 1) + 1; // 257
const NUM_MELS = 80;
const PRE_EMPH = 0.97;
const LOW_FREQ = 20;
const HIGH_FREQ = 7600;

function hzToKaldiMel(hz) {
  return 1127 * Math.log(1 + hz / 700);
}

// Precompute Povey window: (0.5 - 0.5 * cos(2πn/(N-1)))^0.85
const POVEY_WIN = new Float32Array(WIN_LEN);
for (let i = 0; i < WIN_LEN; i += 1) {
  const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN_LEN - 1));
  POVEY_WIN[i] = Math.pow(Math.max(0, hann), 0.85);
}

// Precompute radix-2 bit reversal for 512-pt FFT
const BITREV512 = new Uint16Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i += 1) {
  let x = i;
  let r = 0;
  for (let b = 0; b < 9; b += 1) {
    r = (r << 1) | (x & 1);
    x >>= 1;
  }
  BITREV512[i] = r;
}

// Precompute 80-bin Kaldi triangular Mel filterbank matrix (sparse ranges per bin)
const MEL_FILTERS = (() => {
  const melLow = hzToKaldiMel(LOW_FREQ);
  const melHigh = hzToKaldiMel(HIGH_FREQ);
  const melDelta = (melHigh - melLow) / (NUM_MELS + 1);
  const fftBinWidth = TARGET_SR / FFT_SIZE;
  const filters = new Array(NUM_MELS);
  for (let m = 0; m < NUM_MELS; m += 1) {
    const leftMel = melLow + m * melDelta;
    const centerMel = melLow + (m + 1) * melDelta;
    const rightMel = melLow + (m + 2) * melDelta;
    const weights = new Float32Array(N_BINS_FFT);
    let first = -1;
    let last = -1;
    for (let k = 0; k < N_BINS_FFT - 1; k += 1) {
      const mel = hzToKaldiMel(k * fftBinWidth);
      if (mel > leftMel && mel < rightMel) {
        const up = (mel - leftMel) / (centerMel - leftMel);
        const down = (rightMel - mel) / (rightMel - centerMel);
        const w = Math.max(0, Math.min(up, down));
        if (w > 0) {
          weights[k] = w;
          if (first === -1) first = k;
          last = k;
        }
      }
    }
    filters[m] = { first: first < 0 ? 0 : first, last: last < 0 ? 0 : last, weights };
  }
  return filters;
})();

const fftRe = new Float64Array(FFT_SIZE);
const fftIm = new Float64Array(FFT_SIZE);

function fft512RealToPower(frame512, powerOut) {
  for (let i = 0; i < FFT_SIZE; i += 1) {
    const j = BITREV512[i];
    fftRe[j] = frame512[i];
    fftIm[j] = 0;
  }
  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    const wStepR = Math.cos(step);
    const wStepI = Math.sin(step);
    for (let start = 0; start < FFT_SIZE; start += size) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k += 1) {
        const i0 = start + k;
        const i1 = i0 + half;
        const tr = wr * fftRe[i1] - wi * fftIm[i1];
        const ti = wr * fftIm[i1] + wi * fftRe[i1];
        fftRe[i1] = fftRe[i0] - tr;
        fftIm[i1] = fftIm[i0] - ti;
        fftRe[i0] += tr;
        fftIm[i0] += ti;
        const nwr = wr * wStepR - wi * wStepI;
        wi = wr * wStepI + wi * wStepR;
        wr = nwr;
      }
    }
  }
  for (let k = 0; k < N_BINS_FFT; k += 1) {
    const r = fftRe[k];
    const im = fftIm[k];
    powerOut[k] = r * r + im * im;
  }
}

/**
 * Anti-aliased downsample to 16 kHz mono Float32.
 * Uses a symmetric 9-tap low-pass FIR for the common 48 kHz -> 16 kHz (3:1) case.
 */
function resampleTo16k(samples, sampleRate) {
  const n = samples?.length || 0;
  const sr = Number(sampleRate) || 48000;
  if (n === 0) return new Float32Array(0);
  if (Math.abs(sr - TARGET_SR) <= 50) return samples instanceof Float32Array ? samples : new Float32Array(samples);
  if (Math.abs(sr - 48000) <= 50) {
    const outLen = Math.floor(n / 3);
    const out = new Float32Array(outLen);
    // Gentle 3:1 box-sinc anti-aliasing weights summing to 1.0
    const w = [0.05, 0.1, 0.2, 0.3, 0.2, 0.1, 0.05];
    for (let i = 0; i < outLen; i += 1) {
      const c = i * 3 + 1;
      let acc = 0;
      for (let t = -3; t <= 3; t += 1) {
        const idx = c + t;
        if (idx >= 0 && idx < n) acc += samples[idx] * w[t + 3];
      }
      out[i] = Number.isFinite(acc) ? acc : 0;
    }
    return out;
  }
  const ratio = sr / TARGET_SR;
  const outLen = Math.max(1, Math.floor(n / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(n - 1, i0 + 1);
    const frac = pos - i0;
    const s = samples[i0] + (samples[i1] - samples[i0]) * frac;
    out[i] = Number.isFinite(s) ? s : 0;
  }
  return out;
}

/**
 * Computes Kaldi-compatible 80-bin log-mel filterbank features with utterance CMN.
 * Returns { features: Float32Array (T * 80), numFrames: T }.
 */
function computeKaldiFbank80Cmn(samples16k) {
  const n = samples16k?.length || 0;
  if (n < WIN_LEN) return { features: new Float32Array(0), numFrames: 0 };
  const numFrames = 1 + Math.floor((n - WIN_LEN) / HOP_LEN);
  const features = new Float32Array(numFrames * NUM_MELS);
  const frameBuf = new Float32Array(FFT_SIZE);
  const power = new Float64Array(N_BINS_FFT);
  const mean = new Float64Array(NUM_MELS);

  for (let t = 0; t < numFrames; t += 1) {
    const start = t * HOP_LEN;
    let dc = 0;
    for (let i = 0; i < WIN_LEN; i += 1) dc += samples16k[start + i];
    dc /= WIN_LEN;

    frameBuf.fill(0);
    for (let i = 0; i < WIN_LEN; i += 1) {
      const cur = samples16k[start + i] - dc;
      const prev = i === 0 ? cur : (samples16k[start + i - 1] - dc);
      frameBuf[i] = (cur - PRE_EMPH * prev) * POVEY_WIN[i];
    }

    fft512RealToPower(frameBuf, power);
    const rowOff = t * NUM_MELS;
    for (let m = 0; m < NUM_MELS; m += 1) {
      const f = MEL_FILTERS[m];
      let energy = 0;
      for (let k = f.first; k <= f.last; k += 1) {
        energy += power[k] * f.weights[k];
      }
      const val = Math.log(energy > 1e-10 ? energy : 1e-10);
      features[rowOff + m] = val;
      mean[m] += val;
    }
  }

  for (let m = 0; m < NUM_MELS; m += 1) mean[m] /= numFrames;
  for (let t = 0; t < numFrames; t += 1) {
    const rowOff = t * NUM_MELS;
    for (let m = 0; m < NUM_MELS; m += 1) {
      features[rowOff + m] -= mean[m];
    }
  }
  return { features, numFrames };
}

function l2NormalizeVec(data) {
  const n = data?.length || 0;
  let sq = 0;
  for (let i = 0; i < n; i += 1) {
    const v = Number(data[i]) || 0;
    sq += v * v;
  }
  const norm = Math.sqrt(sq);
  if (norm < 1e-9) return new Array(n).fill(0);
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) {
    out[i] = Math.round(((Number(data[i]) || 0) / norm) * 100000) / 100000;
  }
  return out;
}

// Worker runtime when hosted inside Browser / Electron
if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  let ort = null;
  let session = null;
  let inputName = '';
  let outputName = '';

  self.onmessage = async (event) => {
    const msg = event?.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'init' && msg.modelBytes) {
      try {
        ort = await import('./ort/ort.wasm.min.mjs');
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
        if (msg.wasmBinary) {
          ort.env.wasm.wasmBinary = msg.wasmBinary;
        } else {
          ort.env.wasm.wasmPaths = './ort/';
        }
        session = await ort.InferenceSession.create(msg.modelBytes, { executionProviders: ['wasm'] });
        inputName = session.inputNames?.[0] || 'feature';
        outputName = session.outputNames?.[0] || 'embedding';
        self.postMessage({ type: 'ready', ok: true, inputs: session.inputNames, outputs: session.outputNames });
      } catch (err) {
        self.postMessage({ type: 'ready', ok: false, error: err?.message || 'CAM++ ONNX init failed.' });
      }
    } else if (msg.type === 'extract' && session && msg.samples) {
      const requestId = msg.requestId ?? 0;
      const samples = msg.samples instanceof Float32Array ? msg.samples : new Float32Array(msg.samples);
      try {
        const t0 = performance.now();
        const pcm16k = resampleTo16k(samples, msg.sampleRate || 48000);
        // Zero caller-transferred PCM buffer promptly on worker side
        samples.fill(0);
        const { features, numFrames } = computeKaldiFbank80Cmn(pcm16k);
        pcm16k.fill(0);
        if (numFrames < 10) {
          self.postMessage({ type: 'embedding', requestId, ok: false, error: 'Audio chunk too short for CAM++ embedding.' });
          return;
        }
        const tensor = new ort.Tensor('float32', features, [1, numFrames, NUM_MELS]);
        const out = await session.run({ [inputName]: tensor });
        const embData = out[outputName]?.data;
        if (!embData || embData.length < 32) {
          self.postMessage({ type: 'embedding', requestId, ok: false, error: 'Unexpected CAM++ output tensor.' });
          return;
        }
        const vector = l2NormalizeVec(embData);
        self.postMessage({
          type: 'embedding',
          requestId,
          ok: true,
          vector,
          dim: vector.length,
          numFrames,
          inferMs: Math.round((performance.now() - t0) * 100) / 100
        });
      } catch (err) {
        try { samples.fill(0); } catch {}
        self.postMessage({ type: 'embedding', requestId, ok: false, error: err?.message || 'CAM++ inference failed.' });
      }
    } else if (msg.type === 'dispose') {
      try { await session?.release?.(); } catch {}
      session = null;
      inputName = '';
      outputName = '';
    }
  };
}
