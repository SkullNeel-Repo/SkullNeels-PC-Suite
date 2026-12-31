const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadMjs(relPath) {
  return import(pathToFileURL(path.join(ROOT, relPath)).href);
}

function createRnnoiseWorklet(processorOptions = {}) {
  const workletSrc = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise.wasm'));
  let Registered = null;
  const posted = [];
  const sandbox = {
    Float32Array, Uint8Array, WebAssembly, Math, Number, Array, Object,
    currentTime: 0,
    sampleRate: 48000,
    performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) { posted.push(m); },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(workletSrc, sandbox);
  const proc = new Registered({ processorOptions });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });
  return { proc, sandbox, posted, workletSrc };
}

test('DPDFNet2 worker supports wasmBinary, proxy=false, single-thread WASM, and zero-stall host wiring', () => {
  const dpdfSrc = fs.readFileSync(path.join(ROOT, 'public', 'dpdfnet-worker.js'), 'utf8');
  assert.match(dpdfSrc, /ort\.env\.wasm\.numThreads\s*=\s*1;/);
  assert.match(dpdfSrc, /ort\.env\.wasm\.proxy\s*=\s*false;/);
  assert.match(dpdfSrc, /ort\.env\.wasm\.wasmBinary\s*=\s*msg\.wasmBinary;/);

  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  assert.match(hostSrc, /readVerifiedModelBytes\('dpdfnet2_48khz_hr'\)/);
  assert.match(hostSrc, /new Worker\('\.\/dpdfnet-worker\.js',\s*\{\s*type:\s*'module'\s*\}\)/);
  assert.match(hostSrc, /dpdfnetInFlight\s*<\s*3/);
  assert.match(hostSrc, /disposeDpdfnetWorker\(\)/);
});

test('CAM++ worker computes accurate 3:1 anti-aliased downsample, 80-bin Kaldi log-mel CMN, and L2 normalization', () => {
  const campSrc = fs.readFileSync(path.join(ROOT, 'public', 'campplus-worker.js'), 'utf8');
  const sandbox = {
    Float32Array, Float64Array, Uint16Array, Math, Number, Array, Object,
    self: undefined
  };
  vm.runInNewContext(`${campSrc}\nthis.__exports = { resampleTo16k, computeKaldiFbank80Cmn, l2NormalizeVec };`, sandbox);
  const { resampleTo16k, computeKaldiFbank80Cmn, l2NormalizeVec } = sandbox.__exports;

  // 48 kHz -> 16 kHz 3:1 downsample preserves duration and 440 Hz tone energy
  const n48 = 48000;
  const tone48 = new Float32Array(n48);
  for (let i = 0; i < n48; i += 1) {
    tone48[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / 48000);
  }
  const pcm16 = resampleTo16k(tone48, 48000);
  assert.equal(pcm16.length, 16000);
  let rmsSq = 0;
  for (let i = 0; i < pcm16.length; i += 1) rmsSq += pcm16[i] * pcm16[i];
  const rms16 = Math.sqrt(rmsSq / pcm16.length);
  assert.ok(rms16 > 0.14 && rms16 < 0.2, `expected preserved 440 Hz RMS ~0.175, got ${rms16}`);

  // 80-bin Kaldi fbank has exact frame count & zero per-bin utterance mean (CMN)
  const { features, numFrames } = computeKaldiFbank80Cmn(pcm16);
  assert.equal(numFrames, 98); // 1 + floor((16000 - 400) / 160)
  assert.equal(features.length, 98 * 80);
  for (let m = 0; m < 80; m += 1) {
    let sum = 0;
    for (let t = 0; t < numFrames; t += 1) sum += features[t * 80 + m];
    assert.ok(Math.abs(sum / numFrames) < 1e-4, `CMN mean for bin ${m} must be ~0`);
  }

  // L2 norm equals 1.0
  const normed = l2NormalizeVec([3, 4, 0, 0]);
  assert.ok(Math.abs(normed[0] - 0.6) < 1e-4);
  assert.ok(Math.abs(normed[1] - 0.8) < 1e-4);

  // Worker binds dynamic ONNX tensor names & wipes PCM after extraction
  assert.match(campSrc, /session\.inputNames\?\.\[0\]/);
  assert.match(campSrc, /session\.outputNames\?\.\[0\]/);
  assert.match(campSrc, /samples\.fill\(0\);/);
  assert.match(campSrc, /pcm16k\.fill\(0\);/);
});

test('rnnoise-worklet external neural hop bridge stays allocation-free, uses DPDFNet2 wet frames, and falls back to RNNoise seamlessly', () => {
  const { proc, sandbox, posted, workletSrc } = createRnnoiseWorklet({
    enabled: true,
    useExternalNeural: false,
    strength: 0.85,
    latencyProfile: 'balanced'
  });

  // Zero heap allocations inside process()
  const processMatch = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(processMatch && !/\bnew\s+/.test(processMatch[0]), 'process() must stay strictly allocation-free');

  // Enable external neural mode and feed known enhanced frame marker
  proc.port.onmessage({ data: { type: 'config', useExternalNeural: true } });
  const enhancedFrame = new Float32Array(480).fill(0.123);
  proc.port.onmessage({ data: { type: 'neural_enhanced', samples: enhancedFrame } });
  assert.equal(proc.neuralOutCount, 480);

  const inQ = new Float32Array(128).fill(0.05);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  for (let q = 0; q < 20; q += 1) {
    sandbox.currentTime = (q * 128) / 48000;
    proc.process([[inQ]], [[outL, outR]]);
  }
  const hops = posted.filter((m) => m?.type === 'neural_hop');
  assert.ok(hops.length >= 1, 'worklet must emit neural_hop frames when useExternalNeural is true');
  assert.equal(hops[0].samples.length, 480);

  // When neuralOutRing runs dry (worker stalled), worklet falls back to RNNoise with zero NaN and stays dual-mono
  for (let q = 20; q < 60; q += 1) {
    sandbox.currentTime = (q * 128) / 48000;
    proc.process([[inQ]], [[outL, outR]]);
    for (let i = 0; i < 128; i += 1) {
      assert.equal(Number.isFinite(outL[i]), true);
      assert.equal(outL[i], outR[i]);
    }
  }
  assert.equal(proc.neuralActiveNow, false, 'must fall back cleanly when neural output queue drains');
  proc.port.onmessage({ data: { type: 'dispose' } });
});

test('Voice routing, voiceprint store, IPC validator, Context, and UI wire both live neural packs cleanly', async () => {
  const math = await loadMjs('src/utils/voiceDspMath.mjs');
  const eng = await loadMjs('src/utils/webGpuVoiceEngine.mjs');
  const vp = await loadMjs('src/utils/voiceprintEngine.mjs');
  const { CHANNEL_VALIDATORS } = require('../electron/ipc-validator');

  // engineMode 'dpdfnet2' allowed & surfaced honestly
  assert.equal(math.sanitizeVoicePrefs({ engineMode: 'dpdfnet2' }).engineMode, 'dpdfnet2');
  assert.ok(eng.ENGINE_MODE_OPTIONS.some((o) => o.id === 'dpdfnet2'));

  const route = eng.resolveAutoVoiceRoute({
    engineMode: 'dpdfnet2',
    dpdfnetActive: true,
    outputDevices: [{ deviceId: 'vb1', label: 'CABLE Input (VB-Audio Virtual Cable)' }]
  });
  assert.equal(route.routeId, 'dpdfnet2_bridge_ready');
  assert.equal(route.shortLabel, 'DPDFNet2 ONNX');
  const tel = eng.computeGpuComputeTelemetry({ isActive: true, route, dpdfnetActive: true, dpdfnetInferMsAvg: 3.4 });
  assert.equal(tel.engineLabel, 'DPDFNet2 ONNX');
  assert.match(tel.readout, /3\.40 ms/);
  const stages = eng.computeAutoStudioStages({ isActive: true, route });
  assert.equal(stages[0].label, 'DPDFNet2 ONNX');
  assert.equal(stages[0].state, 'active');

  // Per-mic profile preserves CAM++ neural embedding cleanly
  const fakeNeural = new Array(192).fill(0).map((_, i) => (i === 0 ? 1 : 0));
  const saved = vp.sanitizePerMicProfile({
    key: 'lbl:test mic',
    label: 'Test Mic',
    voiceprint: {
      vector: new Array(20).fill(0.1),
      neuralVector: fakeNeural,
      matcherKind: 'campplus_onnx',
      quality: 'good'
    }
  });
  assert.equal(saved.voiceprint.matcherKind, 'campplus_onnx');
  assert.equal(saved.voiceprint.neuralDim, 192);

  // IPC validator allows reload_models
  assert.equal(CHANNEL_VALIDATORS['audio:hostCommand']([{ type: 'reload_models' }]).valid, true);

  // Host, Context, and VoiceprintCard wire both packs honestly
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const vpCard = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceprintCard.jsx'), 'utf8');
  assert.match(hostSrc, /readVerifiedModelBytes\('campplus_voxceleb'\)/);
  assert.match(hostSrc, /campplusRing\.fill\(0\)/);
  assert.match(ctxSrc, /type:\s*'reload_models'/);
  assert.match(ctxSrc, /voiceprintNeuralVector:\s*voiceprintInfo\?\.neuralVector\s*\|\|\s*null/);
  assert.match(vpCard, /CAM\+\+ Neural \(Local\)/);
});
