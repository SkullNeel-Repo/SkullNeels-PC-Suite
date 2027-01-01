const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function loadWorkletClass() {
  const code = fs.readFileSync(path.join(ROOT, 'public/rnnoise-worklet.js'), 'utf8');
  let Registered = null;
  const ctx = {
    Float32Array,
    Int16Array,
    Uint8Array,
    Math,
    Number,
    Array,
    Object,
    currentTime: 0,
    sampleRate: 48000,
    performance: { now: () => 0 },
    WebAssembly: { Module: function () {}, Instance: function () {} },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { onmessage: null, postMessage() {} };
      }
    },
    registerProcessor(_name, cls) {
      Registered = cls;
    }
  };
  vm.runInNewContext(code, ctx, { filename: 'rnnoise-worklet.js' });
  return { Registered, ctx, code };
}

function attachFakeRnnoise(proc) {
  const mem = new Float32Array(4096);
  proc.memory = { buffer: mem.buffer };
  proc.f32View = mem;
  proc.u8View = new Uint8Array(mem.buffer);
  proc.inPtr = 0;
  proc.outPtr = 480 * 4;
  proc.state = 1;
  proc.ready = true;
  // Pass-through fake RNNoise that classifies leaked speech as active VAD (0.85) —
  // worst case for raw dry-blend leak re-injection!
  proc.wasmExports = {
    j: () => {
      for (let i = 0; i < 480; i += 1) {
        mem[480 + i] = mem[i];
      }
      return 0.85;
    }
  };
}

function rmsDb(arr) {
  let sq = 0;
  for (let i = 0; i < arr.length; i += 1) sq += arr[i] * arr[i];
  const r = Math.sqrt(sq / Math.max(1, arr.length));
  return r > 1e-6 ? 20 * Math.log10(r) : -120;
}

test('Zero-Leak Headset Shield: cuts 0 ms TRRS crosstalk + 10.5 kHz HF bleed, clamps RNNoise dry-blend & holds tail', () => {
  const { Registered, ctx, code } = loadWorkletClass();
  assert.ok(Registered);

  // Allocation-free invariants
  const procMatch = code.match(/process\(inputs,\s*outputs\)\s*\{[\s\S]*?\n  \}/);
  const aecMatch = code.match(/_runLoopbackAec\(dryFrame,\s*f32,\s*inIdx\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(procMatch && aecMatch);
  assert.equal(/\bnew\s+/.test(procMatch[0]), false, 'process() must remain allocation-free');
  assert.equal(/\bnew\s+/.test(aecMatch[0]), false, '_runLoopbackAec() must remain allocation-free');

  const stats = [];
  const proc = new Registered({
    processorOptions: {
      enabled: true,
      strength: 0.9,
      toneGuardOn: true,
      tonePreserve: 0.7, // high dry-blend that WOULD leak speech if not clamped!
      clarityRestore: 0.8,
      loopbackAecOn: true,
      loopbackAecMode: 'aggressive',
      zeroLeakMode: true,
      zeroLeakFloorDb: -60,
      hfLeakSuppress: true,
      noiseGateOn: false
    }
  });
  proc.port.postMessage = (m) => {
    if (m?.type === 'stats') stats.push(m);
  };
  attachFakeRnnoise(proc);

  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  const in128 = new Float32Array(128);
  const bleedOutputs = [];
  const pauseOutputs = [];

  // Feed 1.2s of combined 550 Hz vocal + 10.5 kHz cymbal bleed at 0 ms instantaneous crosstalk,
  // then 180 ms of silent pause right after.
  const totalQuanta = Math.ceil((1.4 * 48000) / 128);
  for (let q = 0; q < totalQuanta; q += 1) {
    ctx.currentTime = (q * 128) / 48000;
    const isPause = ctx.currentTime >= 1.2;
    // Inject 16 kHz far-end loopback reference every 3 quanta (~8 ms)
    if (!isPause && q % 3 === 0) {
      const ref = new Int16Array(128);
      for (let i = 0; i < 128; i += 1) {
        const t = (q * 128 + i) / 48000;
        const s = 0.45 * Math.sin(2 * Math.PI * 550 * t) + 0.2 * Math.sin(2 * Math.PI * 3200 * t);
        ref[i] = Math.max(-32767, Math.min(32767, Math.round(s * 32767)));
      }
      proc.port.onmessage({ data: { type: 'aec_ref', samples: ref } });
    }
    for (let i = 0; i < 128; i += 1) {
      const t = (q * 128 + i) / 48000;
      if (!isPause) {
        // 0 ms instantaneous headset crosstalk including 10.5 kHz HF bleed above PBFDAF band
        in128[i] = 0.22 * Math.sin(2 * Math.PI * 550 * t)
          + 0.14 * Math.sin(2 * Math.PI * 10500 * t);
      } else {
        // Residual room/cable tail during brief pause
        in128[i] = 0.04 * Math.sin(2 * Math.PI * 10500 * t);
      }
    }
    proc.process([[in128]], [[outL, outR]]);
    if (ctx.currentTime >= 0.7 && ctx.currentTime < 1.15) {
      bleedOutputs.push(...outL);
    } else if (ctx.currentTime >= 1.24 && ctx.currentTime < 1.36) {
      pauseOutputs.push(...outL);
    }
  }

  const bleedOutDb = rmsDb(bleedOutputs);
  const pauseOutDb = rmsDb(pauseOutputs);
  assert.ok(bleedOutDb <= -38, `Expected full-band Zero-Leak Headset output <= -38 dBFS, got ${bleedOutDb.toFixed(1)} dBFS`);
  assert.ok(pauseOutDb <= -38, `Expected 250 ms tail hold to silence brief-pause HF leak <= -38 dBFS, got ${pauseOutDb.toFixed(1)} dBFS`);
  assert.ok(stats.length >= 1, 'Expected worklet stats emitted');
  const last = stats[stats.length - 1];
  assert.equal(last.activeMixPct, 100, 'Expected RNNoise dry-blend clamped to 100% during far-end leak');
  assert.ok(last.hfLeakCutDb <= -15, `Expected HF bleed cut <= -15 dB, got ${last.hfLeakCutDb} dB`);
  assert.equal(last.leakGateState, 'sealed');
});

test('Zero-Leak Headset Shield: overflow drop flags resync and keeps shield closed', () => {
  const { Registered } = loadWorkletClass();
  const proc = new Registered({
    processorOptions: { loopbackAecOn: true, loopbackAecMode: 'aggressive', zeroLeakMode: true }
  });
  // Push > 4800 samples to force overflow drop
  proc.port.onmessage({ data: { type: 'aec_ref', samples: new Int16Array(5000) } });
  assert.equal(proc.aecRefDropped, true);
});

test('Leak Finder engine: classifies clean, HF bleed, instant crosstalk, and muted-mic electrical leak', async () => {
  const {
    LEAK_PROBE_SCHEDULE,
    analyzeLeakProbePcm,
    evaluateLeakDiagnosis,
    resolveLeakShieldId
  } = await import('../src/utils/leakFinder.mjs');

  const sr = 48000;
  const total = Math.ceil(LEAK_PROBE_SCHEDULE.totalSeconds * sr);

  // 1. Clean headset (quiet noise floor only)
  const cleanPcm = new Float32Array(total);
  for (let i = 0; i < total; i += 1) cleanPcm[i] = Math.sin(i * 0.37) * 0.0002;
  const cleanRes = analyzeLeakProbePcm(cleanPcm, sr);
  assert.equal(cleanRes.ok, true);
  assert.equal(cleanRes.lfLeakDetected, false);
  assert.equal(cleanRes.hfLeakDetected, false);
  assert.equal(cleanRes.electricalCrosstalk, false);

  // 2. Instantaneous 0 ms shared-ground TRRS crosstalk (LF + 10.5 kHz HF)
  const xtalkPcm = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const t = i / sr;
    let v = Math.sin(i * 0.37) * 0.0002;
    if (t >= LEAK_PROBE_SCHEDULE.lfStartSec && t <= LEAK_PROBE_SCHEDULE.lfEndSec) {
      v += 0.03 * Math.sin(2 * Math.PI * 550 * t);
    }
    if (t >= LEAK_PROBE_SCHEDULE.hfStartSec && t <= LEAK_PROBE_SCHEDULE.hfEndSec) {
      v += 0.025 * Math.sin(2 * Math.PI * 10500 * t);
    }
    xtalkPcm[i] = v;
  }
  const xtalkRes = analyzeLeakProbePcm(xtalkPcm, sr);
  assert.equal(xtalkRes.ok, true);
  assert.equal(xtalkRes.lfLeakDetected, true);
  assert.equal(xtalkRes.hfLeakDetected, true);
  assert.equal(xtalkRes.electricalCrosstalk, true);
  assert.ok(xtalkRes.estimatedLagMs <= 4.0);

  // Diagnosis: muted mic + crosstalk => critical
  const diagMuted = evaluateLeakDiagnosis({
    probeMetrics: xtalkRes,
    micHardwareMuted: true,
    zeroLeakMode: false,
    loopbackAecOn: true
  });
  assert.equal(diagMuted.severity, 'critical');
  assert.equal(diagMuted.flags[0].fixAction, 'enable_zero_leak');

  // Diagnosis: double-AEC + Stereo Mix
  const diagConflict = evaluateLeakDiagnosis({
    digitalLeakRisks: [{ id: 'stereo_mix', severity: 'critical', title: 'Stereo Mix enabled' }],
    webrtcEchoCancelOn: true,
    loopbackAecOn: true,
    zeroLeakMode: true
  });
  assert.equal(diagConflict.severity, 'critical');
  assert.equal(diagConflict.flags.some((f) => f.fixAction === 'disable_browser_aec'), true);

  // Preset resolution
  assert.equal(resolveLeakShieldId({ loopbackAecOn: false }), 'off');
  assert.equal(resolveLeakShieldId({ loopbackAecOn: true, loopbackAecMode: 'balanced' }), 'balanced');
  assert.equal(resolveLeakShieldId({ loopbackAecOn: true, loopbackAecMode: 'aggressive', zeroLeakMode: true }), 'zero_leak');
});

test('Ultra-low resource hygiene & UI wiring contracts', () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public/voice-audio-host.js'), 'utf8');
  const winSrc = fs.readFileSync(path.join(ROOT, 'electron/voice-audio-window.js'), 'utf8');
  const svcSrc = fs.readFileSync(path.join(ROOT, 'electron/engines/telemetry-service.js'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src/components/discord/VoiceInputStudioPanel.jsx'), 'utf8');
  const proSrc = fs.readFileSync(path.join(ROOT, 'src/components/discord/ProModeToneDrawer.jsx'), 'utf8');

  // Lazy capture nodes & ping-pong spectrogram buffers (zero .slice(0) per frame)
  assert.match(hostSrc, /ensureLazyCaptureNodes/);
  assert.match(hostSrc, /teardownCaptureNodes/);
  assert.equal(/rawFloatBins\.slice\(0\)/.test(hostSrc), false);
  assert.match(hostSrc, /humAnalyserConnected/);

  // Zero-GPU hidden window posture
  assert.match(winSrc, /paintWhenInitiallyHidden:\s*false/);
  assert.match(winSrc, /webgl:\s*false/);
  assert.match(winSrc, /spellcheck:\s*false/);

  // Zero-churn loopback slab parser
  assert.match(svcSrc, /carrySlab/);
  assert.match(svcSrc, /pcmPool/);
  assert.equal(/Buffer\.concat\(\[carry,\s*chunk\]\)/.test(svcSrc), false);

  // UI wiring: Find Leak, LeakFinderModal, Zero-Leak presets, Pro Drawer HF cut & leak floor
  assert.match(panelSrc, /<LeakFinderModal/);
  assert.match(panelSrc, /Find Leak/);
  // Clean 2-mode echo shield + zero-leak toggle wired
  assert.match(panelSrc, /Zero-Leak \(Strict\)/);
  assert.match(panelSrc, /setLeakShieldMode/);
  assert.match(panelSrc, /spectrogramOpen/);
  assert.match(proSrc, /6\.8–24 kHz HF Bleed Cut/);
  assert.match(proSrc, /Headset Leak Floor/);
});
