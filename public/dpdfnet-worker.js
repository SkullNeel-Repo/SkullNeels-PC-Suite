/**
 * Dedicated Web Worker for DPDFNet2 48 kHz HR (`dpdfnet2_48khz_hr.onnx`).
 * Exact verified ONNX schema from `k2-fsa/sherpa-onnx` speech-enhancement-models:
 *   Inputs:  spec [1, 1, 481, 2] (float32), state_in [56436] (float32)
 *   Outputs: spec_e [1, 1, 481, 2] (float32), state_out [56436] (float32)
 *   STFT:    N_FFT = 960 (481 complex bins), HOP = 480 (10 ms @ 48 kHz), Vorbis/sqrt-Hann window.
 *
 * Uses the lean bundled ONNX Runtime Web WASM engine (`./ort/ort.wasm.min.mjs`).
 * 100% user-mode, offline, zero network calls.
 */

const N_FFT = 960;
const HOP = 480;
const N_BINS = 481; // N_FFT / 2 + 1
const STATE_SIZE = 56436;

// Precompute Vorbis / Princen-Bradley window: w[n]^2 + w[n + 480]^2 === 1.0
const VORBIS_WIN = new Float32Array(N_FFT);
for (let i = 0; i < N_FFT; i += 1) {
  VORBIS_WIN[i] = Math.sin((Math.PI * (i + 0.5)) / N_FFT);
}

// Mixed-radix 960-point DFT (64 radix-2 x 15 direct twiddle) for exact 481-bin complex STFT
const R2 = 64;
const R15 = 15;
const COS_W = new Float32Array(N_FFT);
const SIN_W = new Float32Array(N_FFT);
for (let k = 0; k < N_FFT; k += 1) {
  const ang = (-2 * Math.PI * k) / N_FFT;
  COS_W[k] = Math.cos(ang);
  SIN_W[k] = Math.sin(ang);
}

// Precompute radix-2 bit-reversal for length 64
const BITREV64 = new Uint8Array(R2);
for (let i = 0; i < R2; i += 1) {
  let x = i;
  let r = 0;
  for (let b = 0; b < 6; b += 1) {
    r = (r << 1) | (x & 1);
    x >>= 1;
  }
  BITREV64[i] = r;
}

const subRe = new Float64Array(R2);
const subIm = new Float64Array(R2);
const gridRe = new Float64Array(R15 * R2);
const gridIm = new Float64Array(R15 * R2);

function fft64InPlace(re, im, inverse) {
  for (let i = 0; i < R2; i += 1) {
    const j = BITREV64[i];
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= R2; size <<= 1) {
    const half = size >> 1;
    const step = (sign * 2 * Math.PI) / size;
    const wStepR = Math.cos(step);
    const wStepI = Math.sin(step);
    for (let start = 0; start < R2; start += size) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k += 1) {
        const i0 = start + k;
        const i1 = i0 + half;
        const tr = wr * re[i1] - wi * im[i1];
        const ti = wr * im[i1] + wi * re[i1];
        re[i1] = re[i0] - tr;
        im[i1] = im[i0] - ti;
        re[i0] += tr;
        im[i0] += ti;
        const nwr = wr * wStepR - wi * wStepI;
        wi = wr * wStepI + wi * wStepR;
        wr = nwr;
      }
    }
  }
}

function fft960(inRe, inIm, outRe, outIm, inverse) {
  const twSign = inverse ? -1 : 1;
  // Step 1: 15 length-64 FFTs along stride 15
  for (let r = 0; r < R15; r += 1) {
    for (let q = 0; q < R2; q += 1) {
      const idx = q * R15 + r;
      subRe[q] = inRe[idx];
      subIm[q] = inIm[idx];
    }
    fft64InPlace(subRe, subIm, inverse);
    const base = r * R2;
    for (let k = 0; k < R2; k += 1) {
      const twIdx = (r * k) % N_FFT;
      const cr = COS_W[twIdx];
      const ci = twSign * SIN_W[twIdx];
      gridRe[base + k] = subRe[k] * cr - subIm[k] * ci;
      gridIm[base + k] = subRe[k] * ci + subIm[k] * cr;
    }
  }
  // Step 2: 64 length-15 DFTs
  for (let k = 0; k < R2; k += 1) {
    for (let m = 0; m < R15; m += 1) {
      let sumR = 0;
      let sumI = 0;
      for (let r = 0; r < R15; r += 1) {
        const wIdx = (m * r * R2) % N_FFT;
        const wr = COS_W[wIdx];
        const wi = twSign * SIN_W[wIdx];
        const gr = gridRe[r * R2 + k];
        const gi = gridIm[r * R2 + k];
        sumR += gr * wr - gi * wi;
        sumI += gr * wi + gi * wr;
      }
      const outIdx = m * R2 + k;
      if (inverse) {
        outRe[outIdx] = sumR / N_FFT;
        outIm[outIdx] = sumI / N_FFT;
      } else {
        outRe[outIdx] = sumR;
        outIm[outIdx] = sumI;
      }
    }
  }
}

const zeroIm = new Float64Array(N_FFT);
const fftInRe = new Float64Array(N_FFT);
const fftOutRe = new Float64Array(N_FFT);
const fftOutIm = new Float64Array(N_FFT);
const ifftInRe = new Float64Array(N_FFT);
const ifftInIm = new Float64Array(N_FFT);
const ifftOutRe = new Float64Array(N_FFT);
const ifftOutIm = new Float64Array(N_FFT);

function analyzeFrameToSpec(frame960, specOut) {
  for (let i = 0; i < N_FFT; i += 1) {
    fftInRe[i] = frame960[i] * VORBIS_WIN[i];
    zeroIm[i] = 0;
  }
  fft960(fftInRe, zeroIm, fftOutRe, fftOutIm, false);
  for (let k = 0; k < N_BINS; k += 1) {
    specOut[k * 2] = fftOutRe[k];
    specOut[k * 2 + 1] = fftOutIm[k];
  }
}

function synthesizeSpecToFrame(specIn, frameOut960) {
  for (let k = 0; k < N_BINS; k += 1) {
    ifftInRe[k] = specIn[k * 2];
    ifftInIm[k] = specIn[k * 2 + 1];
  }
  for (let k = 1; k < N_BINS - 1; k += 1) {
    ifftInRe[N_FFT - k] = ifftInRe[k];
    ifftInIm[N_FFT - k] = -ifftInIm[k];
  }
  fft960(ifftInRe, ifftInIm, ifftOutRe, ifftOutIm, true);
  for (let i = 0; i < N_FFT; i += 1) {
    frameOut960[i] = ifftOutRe[i] * VORBIS_WIN[i];
  }
}

// Worker runtime when hosted inside Browser / Electron
if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  let ort = null;
  let session = null;
  let stateBuf = new Float32Array(STATE_SIZE);
  const analysisHist = new Float32Array(N_FFT);
  const synthTail = new Float32Array(HOP);
  const specData = new Float32Array(N_BINS * 2);
  const frameOut = new Float32Array(N_FFT);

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
        stateBuf = new Float32Array(STATE_SIZE);
        analysisHist.fill(0);
        synthTail.fill(0);
        self.postMessage({ type: 'ready', ok: true, inputs: session.inputNames, outputs: session.outputNames });
      } catch (err) {
        self.postMessage({ type: 'ready', ok: false, error: err?.message || 'DPDFNet2 ONNX init failed.' });
      }
    } else if (msg.type === 'frame' && session && msg.samples) {
      try {
        const t0 = performance.now();
        const hopIn = msg.samples; // Float32Array (up to 480; zero-pad short tail frames)
        analysisHist.copyWithin(0, HOP);
        if (hopIn.length >= HOP) {
          analysisHist.set(hopIn.subarray(0, HOP), HOP);
        } else {
          analysisHist.fill(0, HOP);
          analysisHist.set(hopIn, HOP);
        }
        analyzeFrameToSpec(analysisHist, specData);

        const feeds = {
          spec: new ort.Tensor('float32', specData, [1, 1, N_BINS, 2]),
          state_in: new ort.Tensor('float32', stateBuf, [STATE_SIZE])
        };
        const out = await session.run(feeds);
        const specE = out.spec_e?.data;
        const nextState = out.state_out?.data;
        if (nextState && nextState.length === STATE_SIZE) stateBuf.set(nextState);
        if (specE) synthesizeSpecToFrame(specE, frameOut);

        const enhanced = new Float32Array(HOP);
        for (let i = 0; i < HOP; i += 1) {
          const val = synthTail[i] + frameOut[i];
          enhanced[i] = Number.isFinite(val) ? val : 0;
          synthTail[i] = frameOut[i + HOP];
        }
        self.postMessage({ type: 'enhanced', samples: enhanced, inferMs: Math.round((performance.now() - t0) * 100) / 100 }, [enhanced.buffer]);
      } catch (err) {
        self.postMessage({ type: 'error', error: err?.message || 'DPDFNet2 frame inference failed.' });
      }
    } else if (msg.type === 'dispose') {
      try { await session?.release?.(); } catch {}
      session = null;
      stateBuf.fill(0);
      analysisHist.fill(0);
      synthTail.fill(0);
    }
  };
}
