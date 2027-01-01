const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadWorkletClass() {
  const workletSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'rnnoise-worklet.js'), 'utf8');
  let Registered = null;
  const ctx = {
    Float32Array,
    Uint8Array,
    Int16Array,
    Float64Array,
    Array,
    Math,
    Number,
    Object,
    WebAssembly,
    sampleRate: 48000,
    currentTime: 0,
    performance: { now: () => 0 },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { postMessage() {}, onmessage: null };
      }
    },
    registerProcessor: (_name, cls) => {
      Registered = cls;
    }
  };
  vm.runInNewContext(workletSrc, ctx);
  assert.ok(Registered, 'rnnoise-worklet must register a processor class');
  return { Registered, ctx };
}

function rmsDb(samples) {
  let sq = 0;
  for (let i = 0; i < samples.length; i += 1) sq += samples[i] * samples[i];
  return 20 * Math.log10(Math.max(1e-7, Math.sqrt(sq / Math.max(1, samples.length))));
}

test('Noise gate threshold bounds are exported and enforced by sanitizeVoicePrefs', async () => {
  const {
    DEFAULT_VOICE_PREFS,
    MIN_GATE_THRESHOLD_DB,
    MAX_GATE_THRESHOLD_DB,
    sanitizeVoicePrefs
  } = await import('../src/utils/voiceDspMath.mjs');

  assert.equal(MIN_GATE_THRESHOLD_DB, -75);
  assert.equal(MAX_GATE_THRESHOLD_DB, -18);
  assert.equal(DEFAULT_VOICE_PREFS.gateThresholdDb, -52);
  assert.equal(sanitizeVoicePrefs({ gateThresholdDb: -95 }).gateThresholdDb, -75);
  assert.equal(sanitizeVoicePrefs({ gateThresholdDb: -5 }).gateThresholdDb, -18);
  assert.equal(sanitizeVoicePrefs({ gateThresholdDb: -34.6 }).gateThresholdDb, -35);
  assert.equal(sanitizeVoicePrefs({ gateThresholdDb: 'bad' }).gateThresholdDb, -52);
});

test('Audio-thread noise gate dynamically closes and opens as gateThresholdDb changes', () => {
  const { Registered, ctx } = loadWorkletClass();
  const wasmBytes = fs.readFileSync(path.join(__dirname, '..', 'public', 'rnnoise.wasm'));
  const proc = new Registered({
    processorOptions: {
      enabled: true,
      strength: 0.02, // keep WASM frame loop active with minimal spectral change to isolate gate behavior
      toneGuardOn: false,
      noiseGateOn: true,
      gateThresholdDb: -30,
      gateFloorDb: -30,
      highPassOn: false,
      humAutoDetect: false,
      outputGain: 1.0
    }
  });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });

  // Deterministic broadband ambient room fan/hiss noise normalized to ~-40 dBFS RMS
  let seed = 0x51a7c0de;
  let lp = 0;
  const targetRms = Math.pow(10, -40 / 20);
  const in128 = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);

  const runChunk = (blocks) => {
    const out = [];
    for (let q = 0; q < blocks; q += 1) {
      ctx.currentTime += 128 / 48000;
      for (let i = 0; i < 128; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const white = (seed / 0xffffffff) * 2 - 1;
        lp = lp * 0.72 + white * 0.28;
        in128[i] = lp * targetRms * 3.85;
      }
      proc.process([[in128]], [[outL, outR]]);
      if (q >= blocks - 60) out.push(...outL);
    }
    return rmsDb(out);
  };

  // With threshold at -30 dB, -40 dBFS ambient noise must be strongly attenuated (~-30 dB floor)
  const gatedDb = runChunk(360);
  assert.ok(gatedDb <= -62, `Expected gated -40 dBFS ambient noise <= -62 dBFS at -30 dB threshold, got ${gatedDb.toFixed(1)} dBFS`);

  // Lower threshold live via config message to -55 dB (below -40 dBFS noise) — gate must open to near unity
  proc.port.onmessage({ data: { type: 'config', gateThresholdDb: -55 } });
  const openDb = runChunk(220);
  proc.port.onmessage({ data: { type: 'dispose' } });
  assert.ok(openDb >= -44 && openDb <= -36, `Expected open gate near -40 dBFS at -55 dB threshold, got ${openDb.toFixed(1)} dBFS`);
});

test('Voice Input Studio main panel and Pro drawer expose synchronized noise gate threshold sliders', () => {
  const root = path.join(__dirname, '..');
  const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const proSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'ProModeToneDrawer.jsx'), 'utf8');

  assert.match(panelSrc, /id="noise-gate-threshold-slider"/);
  assert.match(panelSrc, /aria-label="Noise gate threshold in decibels"/);
  assert.match(panelSrc, /MIN_GATE_THRESHOLD_DB/);
  assert.match(panelSrc, /MAX_GATE_THRESHOLD_DB/);
  assert.match(panelSrc, /title=\{`Noise Gate Threshold:/);
  assert.match(panelSrc, /meterPct\(prefs\.gateThresholdDb/);

  assert.match(proSrc, /id="pro-gate-threshold-slider"/);
  assert.match(proSrc, /aria-label="Pro Mode noise gate threshold in decibels"/);
  assert.match(proSrc, /MIN_GATE_THRESHOLD_DB/);
  assert.match(proSrc, /MAX_GATE_THRESHOLD_DB/);
});
