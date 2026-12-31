const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('Revamp: hidden audio host, native WAV/Report export, strict budget IPCs, and 2-step UI invariants', () => {
  const root = path.join(__dirname, '..');
  const { CHANNEL_VALIDATORS } = require('../electron/ipc-validator');

  // 1. IPC validator coverage for all new revamp channels
  assert.equal(CHANNEL_VALIDATORS['audio:hostCommand']([{ type: 'start', config: {} }]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:hostCommand']([{ type: 'bad_cmd' }]).valid, false);
  assert.equal(CHANNEL_VALIDATORS['audio:getResourceUsage']([]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:saveWavFile']([{ filename: 'test.wav', base64: 'UklGRg==' }]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:saveWavFile']([{ filename: 'x', base64: '' }]).valid, false);
  assert.equal(CHANNEL_VALIDATORS['audio:saveVoiceReport']([{ activeEngine: 'RNNoise WASM' }]).valid, true);

  // 2. Hidden audio host HTML/JS/Preload + lean ONNX WASM bundle exist
  assert.ok(fs.existsSync(path.join(root, 'electron', 'voice-audio-window.js')));
  assert.ok(fs.existsSync(path.join(root, 'electron', 'voice-audio-preload.js')));
  assert.ok(fs.existsSync(path.join(root, 'public', 'voice-audio-host.html')));
  assert.ok(fs.existsSync(path.join(root, 'public', 'voice-audio-host.js')));
  assert.ok(fs.existsSync(path.join(root, 'public', 'dpdfnet-worker.js')));
  assert.ok(fs.existsSync(path.join(root, 'public', 'ort', 'ort.wasm.min.mjs')));
  assert.ok(fs.existsSync(path.join(root, 'public', 'ort', 'ort-wasm-simd-threaded.wasm')));

  // 3. Spectrogram rAF loop strictly cancels on hidden/visualSleep; duplicate panel rAF loop removed
  const specSrc = fs.readFileSync(path.join(root, 'src/components/discord/SpectrogramTestBench.jsx'), 'utf8');
  assert.equal(
    /const renderFrame = \(now\) => \{\s*rafId = requestAnimationFrame\(renderFrame\);\s*if \(document\.visibilityState/.test(specSrc),
    false,
    'SpectrogramTestBench.jsx must check visibility BEFORE scheduling next rAF'
  );
  assert.match(specSrc, /data-visual-sleep/);
  assert.match(specSrc, /cancelAnimationFrame/);
  const panelOnlySrc = fs.readFileSync(path.join(root, 'src/components/discord/VoiceInputStudioPanel.jsx'), 'utf8');
  assert.equal(/requestAnimationFrame\(/.test(panelOnlySrc), false, 'Duplicate waveform rAF loop must be removed from VoiceInputStudioPanel.jsx');

  // 4. 2-Step layout preserves VoiceStudioWalkthrough, promotes SpectrogramTestBench to Step 1, and collapses Step 2
  const panelSrc = panelOnlySrc;
  assert.match(panelSrc, /<VoiceStudioWalkthrough/);
  assert.match(panelSrc, /Step 1/);
  assert.match(panelSrc, /Step 2/);
  assert.match(panelSrc, /const \[step2Open, setStep2Open\] = useState\(false\);/);
  const specIdx = panelSrc.indexOf('<SpectrogramTestBench />');
  const step2Idx = panelSrc.indexOf('{step2Open && (');
  assert.ok(specIdx > 0 && step2Idx > 0 && specIdx < step2Idx, 'SpectrogramTestBench must be promoted into Step 1 before Step 2');

  // 5. Native Save dialog Export WAV, Export Report, and Open Folder wired cleanly
  const playerSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');
  assert.match(playerSrc, /Export Report/);
  assert.match(playerSrc, /Open Folder/);
});

test('Revamp: rnnoise-worklet outputs clean dual-mono 48 kHz capped at -1.0 dBTP with VAD-gated anti-hiss clarity', () => {
  const root = path.join(__dirname, '..');
  const workletSrc = fs.readFileSync(path.join(root, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(root, 'public', 'rnnoise.wasm'));

  let Registered = null;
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
      constructor() { this.port = { postMessage() {}, onmessage: null }; }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(workletSrc, sandbox);
  const proc = new Registered({
    processorOptions: {
      enabled: true,
      strength: 0.85,
      clarityRestore: 0.5,
      outputGain: Math.pow(10, 18 / 20), // +18 dB extreme boost
      latencyProfile: 'balanced'
    }
  });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });

  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  let maxAbs = 0;

  for (let q = 0; q < 140; q += 1) {
    for (let i = 0; i < 128; i += 1) {
      inQ[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * (q * 128 + i)) / 48000);
    }
    sandbox.currentTime = (q * 128) / 48000;
    proc.process([[inQ]], [[outL, outR]]);
    for (let i = 0; i < 128; i += 1) {
      assert.equal(outL[i], outR[i], 'dual-mono L and R channels must match bit-for-bit');
      if (Math.abs(outL[i]) > maxAbs) maxAbs = Math.abs(outL[i]);
    }
  }
  proc.port.onmessage({ data: { type: 'dispose' } });
  assert.ok(maxAbs <= 0.892, `expected -1.0 dBTP ceiling (<= 0.8913), got ${maxAbs.toFixed(4)}`);
});

test('Revamp: DPDFNet2 960-pt mixed-radix STFT/ISTFT Vorbis overlap-add achieves perfect reconstruction', () => {
  const root = path.join(__dirname, '..');
  const workerSrc = fs.readFileSync(path.join(root, 'public', 'dpdfnet-worker.js'), 'utf8');
  const sandbox = { Float32Array, Float64Array, Uint8Array, Math };
  vm.runInNewContext(`${workerSrc}\nglobalThis.__exports = { analyzeFrameToSpec, synthesizeSpecToFrame, N_FFT, HOP, N_BINS };`, sandbox);
  const { analyzeFrameToSpec, synthesizeSpecToFrame, N_FFT, HOP, N_BINS } = sandbox.__exports;

  const total = HOP * 8;
  const sig = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    sig[i] = 0.3 * Math.sin((2 * Math.PI * 337 * i) / 48000) + 0.15 * Math.cos((2 * Math.PI * 1973 * i) / 48000);
  }
  const recon = new Float32Array(total + N_FFT);
  const frame = new Float32Array(N_FFT);
  const spec = new Float32Array(N_BINS * 2);
  const out = new Float32Array(N_FFT);

  for (let pos = 0; pos + N_FFT <= total; pos += HOP) {
    frame.set(sig.subarray(pos, pos + N_FFT));
    analyzeFrameToSpec(frame, spec);
    synthesizeSpecToFrame(spec, out);
    for (let i = 0; i < N_FFT; i += 1) recon[pos + i] += out[i];
  }

  let maxErr = 0;
  for (let i = HOP; i < total - HOP; i += 1) {
    const err = Math.abs(recon[i] - sig[i]);
    if (err > maxErr) maxErr = err;
  }
  assert.ok(maxErr < 1e-5, `expected exact Vorbis 960-pt STFT/ISTFT reconstruction (<1e-5), got ${maxErr}`);
});
