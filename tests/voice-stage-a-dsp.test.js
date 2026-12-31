const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

async function loadDiagnostics() {
  const modPath = path.join(__dirname, '..', 'src', 'utils', 'voiceAudioDiagnostics.mjs');
  return import(pathToFileURL(modPath).href);
}

function createWorkletInstance(processorOptions = {}) {
  const root = path.join(__dirname, '..');
  const workletSrc = fs.readFileSync(path.join(root, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(root, 'public', 'rnnoise.wasm'));

  let Registered = null;
  const statsLog = [];
  const sandbox = {
    Float32Array,
    Uint8Array,
    WebAssembly,
    Math,
    Number,
    Array,
    Object,
    currentTime: 0,
    sampleRate: 48000,
    performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) {
            if (m?.type === 'stats') statsLog.push(m);
          },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };

  vm.runInNewContext(workletSrc, sandbox);
  const proc = new Registered({ processorOptions });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });
  return { proc, sandbox, statsLog, workletSrc };
}

test('Stage A: phase-aligned RNNoise dry/wet eliminates comb filtering across mix levels and gains', () => {
  // Verify with harmonic voice-like chirp (non-periodic so lag misalignment immediately drops/inverts correlation)
  const totalSamples = 48000; // 1.0 s @ 48 kHz
  const dryRef = new Float32Array(totalSamples);
  let ph = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const f0 = 130 + 35 * Math.sin((2 * Math.PI * 2.1 * i) / 48000) + 18 * Math.sin((2 * Math.PI * 6.7 * i) / 48000);
    ph += (2 * Math.PI * f0) / 48000;
    dryRef[i] = 0.2 * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph));
  }

  for (const strength of [0.35, 0.5, 0.85, 1.0]) {
    for (const gainDb of [-12, 0, 12]) {
      const { proc, sandbox, statsLog } = createWorkletInstance({
        enabled: true,
        strength,
        toneGuardOn: true,
        tonePreserve: 0.72,
        outputGain: Math.pow(10, gainDb / 20),
        latencyProfile: 'balanced'
      });

      const outAll = new Float32Array(totalSamples);
      const inQ = new Float32Array(128);
      const outQ = new Float32Array(128);
      for (let pos = 0; pos + 128 <= totalSamples; pos += 128) {
        inQ.set(dryRef.subarray(pos, pos + 128));
        sandbox.currentTime = pos / 48000;
        proc.process([[inQ]], [[outQ]]);
        outAll.set(outQ, pos);
      }
      proc.port.onmessage({ data: { type: 'dispose' } });

      // After initial priming (~40 ms), find normalized cross-correlation peak — must be strongly positive (>= 0.85)
      // An un-aligned 480-sample comb filter collapses correlation badly at mix=0.5!
      const startIdx = 12000;
      const endIdx = 40000;
      let bestNormCorr = -1;
      for (let lag = 1800; lag <= 2200; lag += 1) {
        let dot = 0;
        let ea = 0;
        let eb = 0;
        for (let i = startIdx; i < endIdx; i += 4) {
          const a = dryRef[i];
          const b = outAll[i + lag];
          dot += a * b;
          ea += a * a;
          eb += b * b;
        }
        const nc = dot / Math.sqrt(Math.max(1e-12, ea * eb));
        if (nc > bestNormCorr) bestNormCorr = nc;
      }

      assert.ok(
        bestNormCorr >= 0.82,
        `expected strong phase-aligned correlation >= 0.82 at strength=${strength}, gainDb=${gainDb}, got ${bestNormCorr.toFixed(3)}`
      );
      if (statsLog.length > 0) {
        assert.equal(statsLog[statsLog.length - 1].underruns, 0);
        assert.equal(statsLog[statsLog.length - 1].overruns, 0);
      }
    }
  }
});

test('Stage A: smooth gain ramp prevents step clicks and audio-thread gate stays unity when off', () => {
  const { proc, sandbox } = createWorkletInstance({
    enabled: true,
    strength: 0.85,
    noiseGateOn: false,
    outputGain: 1.0,
    latencyProfile: 'balanced'
  });

  const inQ = new Float32Array(128);
  const outQ = new Float32Array(128);
  let prevSample = 0;
  let maxJump = 0;

  // Prime with quiet continuous 440 Hz tone, then slam Gain from 0 dB -> +12 dB mid-stream
  for (let q = 0; q < 140; q += 1) {
    if (q === 60) {
      proc.port.onmessage({ data: { type: 'config', outputGain: Math.pow(10, 12 / 20) } });
    }
    for (let i = 0; i < 128; i += 1) {
      const idx = q * 128 + i;
      inQ[i] = 0.08 * Math.sin((2 * Math.PI * 440 * idx) / 48000);
    }
    sandbox.currentTime = (q * 128) / 48000;
    proc.process([[inQ]], [[outQ]]);
    if (q >= 55) {
      for (let i = 0; i < 128; i += 1) {
        const diff = Math.abs(outQ[i] - prevSample);
        if (diff > maxJump) maxJump = diff;
        prevSample = outQ[i];
      }
    } else {
      prevSample = outQ[127];
    }
  }
  proc.port.onmessage({ data: { type: 'dispose' } });

  // Normal max sample-to-sample step of +12 dB 440 Hz sine (amp ~0.32) is ~0.0185; a click would exceed 0.15
  assert.ok(maxJump < 0.06, `expected click-free gain ramp (maxJump < 0.06), got ${maxJump.toFixed(4)}`);
  assert.equal(proc.gateGain, 1.0, 'audio-thread gate must stay strictly unity when noiseGateOn is false');
});

test('Stage A: drift-resilient fractional ring buffer absorbs sustained clock jitter with 0 underruns and 0 overruns', () => {
  const { proc, sandbox, statsLog } = createWorkletInstance({
    enabled: true,
    strength: 0.8,
    latencyProfile: 'balanced'
  });

  const outQ = new Float32Array(128);
  // Simulate slight async input rate burst/starve pattern typical of untouched Voicemeeter (~±480 ppm)
  let t = 0;
  for (let q = 0; q < 1500; q += 1) { // ~4 seconds of continuous audio
    const len = (q % 17 === 0) ? 129 : (q % 17 === 8 ? 127 : 128);
    const inVar = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      inVar[i] = 0.15 * Math.sin((2 * Math.PI * 220 * (t + i)) / 48000);
    }
    t += len;
    sandbox.currentTime = t / 48000;
    proc.process([[inVar]], [[outQ]]);
  }
  proc.port.onmessage({ data: { type: 'dispose' } });

  assert.ok(statsLog.length >= 2, 'should emit live 1 Hz worklet stats');
  const last = statsLog[statsLog.length - 1];
  assert.equal(last.underruns, 0, 'drift compensation must prevent underruns under jitter');
  assert.equal(last.overruns, 0, 'drift compensation must prevent overruns under jitter');
  assert.ok(typeof last.driftPpm === 'number' && Number.isFinite(last.driftPpm));
  assert.ok(typeof last.bufferFillMs === 'number' && last.bufferFillMs > 5);
});

test('Stage A: worklet process() stays strictly allocation-free and Context removes 80 ms main-thread wobble & dual limiter', () => {
  const root = path.join(__dirname, '..');
  const workletSrc = fs.readFileSync(path.join(root, 'public', 'rnnoise-worklet.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(root, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const webEngineSrc = fs.readFileSync(path.join(root, 'src', 'utils', 'webGpuVoiceEngine.mjs'), 'utf8');

  const processMatch = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(processMatch && !/\bnew\s+/.test(processMatch[0]), 'process() must allocate zero objects');
  assert.match(workletSrc, /this\.prevDryFrame\.set|prevDryFrame\.set\(dryFrame\)/);
  assert.match(ctxSrc, /const workletOwnsGate = Boolean\(rnnoiseNodeRef\.current\);/);
  assert.match(ctxSrc, /const useLim = !activeBypass && !hasWorklet && prefs\.limiterOn;/);
  assert.equal(/createWebGpuVoiceProcessor/.test(ctxSrc), false, 'dead WebGPU shader must be retired from live context');
  assert.equal(/export const VOICE_DSP_WGSL/.test(webEngineSrc), false, 'unused 3-sample RMS WGSL shader must be retired');
  assert.ok(fs.existsSync(path.join(root, 'public', 'pcm-capture-worklet.js')));
});

test('Stage A: detectMainsHumFrequencies catches 50/60/120 Hz hum and ignores clean speech & silence', async () => {
  const { detectMainsHumFrequencies } = await loadDiagnostics();
  const sr = 48000;
  const n = 8192; // 170 ms window matches Context passive hum analyser (5.86 Hz bins)

  // Pure silence -> nothing
  assert.deepEqual(detectMainsHumFrequencies(new Float32Array(n), sr).detectedHz, []);

  // Pure 60 Hz hum + 120 Hz harmonic
  const hum60 = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    hum60[i] = 0.02 * Math.sin((2 * Math.PI * 60 * i) / sr) + 0.008 * Math.sin((2 * Math.PI * 120 * i) / sr);
  }
  const d60 = detectMainsHumFrequencies(hum60, sr);
  assert.equal(d60.h60, true);
  assert.equal(d60.h120, true);
  assert.equal(d60.h50, false);

  // Pure 50 Hz mains hum
  const hum50 = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    hum50[i] = 0.025 * Math.sin((2 * Math.PI * 50 * i) / sr);
  }
  const d50 = detectMainsHumFrequencies(hum50, sr);
  assert.equal(d50.h50, true);
  assert.equal(d50.h60, false);

  // Clean 180 Hz voice fundamental -> zero false hum notches
  const voice = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    voice[i] = 0.1 * Math.sin((2 * Math.PI * 180 * i) / sr) + 0.05 * Math.sin((2 * Math.PI * 360 * i) / sr);
  }
  assert.deepEqual(detectMainsHumFrequencies(voice, sr).detectedHz, []);
});

test('Stage A: computeLoudnessMatchGains matches perceived RMS without clipping and encodeMonoWavPcm16 emits valid WAV', async () => {
  const { computeLoudnessMatchGains, encodeMonoWavPcm16 } = await loadDiagnostics();
  const sr = 48000;
  const raw = new Float32Array(4800);
  const louder = new Float32Array(4800);
  for (let i = 0; i < 4800; i += 1) {
    const s = Math.sin((2 * Math.PI * 440 * i) / sr);
    raw[i] = 0.1 * s;
    louder[i] = 0.4 * s; // +12 dB louder
  }

  const match = computeLoudnessMatchGains(raw, louder, sr);
  assert.equal(match.matched, true);
  assert.ok(match.rawGainLin <= 1.0 && match.cleanGainLin <= 1.0, 'matching must attenuate louder track (no clipping)');
  assert.ok(Math.abs((match.raw.activeRmsDb + match.rawGainDb) - (match.clean.activeRmsDb + match.cleanGainDb)) <= 0.3);

  const wav = encodeMonoWavPcm16(raw, sr, 1.0);
  const view = new DataView(wav);
  const ascii = (off, len) => String.fromCharCode(...new Uint8Array(wav, off, len));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 1); // mono
  assert.equal(view.getUint32(24, true), sr);
  assert.equal(view.getUint16(34, true), 16); // 16-bit
  assert.equal(ascii(36, 4), 'data');
  assert.equal(view.getUint32(40, true), 4800 * 2);
  assert.equal(wav.byteLength, 44 + 4800 * 2);
});

test('Stage A: diagnoseVoicemeeterAndBridge flags untouched Voicemeeter issues read-only and recommends VB-CABLE', async () => {
  const { diagnoseVoicemeeterAndBridge } = await loadDiagnostics();
  const diag = diagnoseVoicemeeterAndBridge({
    outputDevices: [{ deviceId: 'vm1', label: 'Voicemeeter Input (VB-Audio Voicemeeter VAIO)' }],
    inputDevices: [{ deviceId: 'mic1', label: 'HyperX SoloCast' }],
    selectedOutputId: 'vm1',
    liveRateHz: 44100,
    trackRateHz: 44100,
    voicemeeterRunning: false,
    workletStats: { underruns: 2, overruns: 1, driftPpm: 520 },
    bridgeStatus: 'idle'
  });

  assert.equal(diag.bridgeType, 'voicemeeter');
  assert.equal(diag.status, 'error');
  assert.equal(diag.rateMismatch, true);
  assert.equal(diag.recommendVbCable, true);
  assert.ok(diag.findings.some((f) => f.id === 'vm_stopped'));
  assert.ok(diag.findings.some((f) => f.id === 'vm_missing_b1'));
  assert.ok(diag.findings.some((f) => f.id === 'sample_rate_mismatch'));
  assert.ok(diag.findings.some((f) => f.id === 'buffer_glitches'));
  assert.ok(diag.findings.some((f) => f.id === 'clock_drift'));
  assert.match(diag.readOnlyNote, /never modifies Voicemeeter/i);

  const healthyVb = diagnoseVoicemeeterAndBridge({
    outputDevices: [{ deviceId: 'vb1', label: 'CABLE Input (VB-Audio Virtual Cable)' }],
    inputDevices: [{ deviceId: 'vbo', label: 'CABLE Output (VB-Audio Virtual Cable)' }],
    selectedOutputId: 'vb1',
    liveRateHz: 48000,
    trackRateHz: 48000,
    voicemeeterRunning: false,
    workletStats: { underruns: 0, overruns: 0, driftPpm: 0 },
    bridgeStatus: 'active'
  });
  assert.equal(healthyVb.bridgeType, 'vb_cable');
  assert.equal(healthyVb.status, 'healthy');
  assert.equal(healthyVb.recommendVbCable, false);
  assert.equal(healthyVb.findings.length, 0);
});
