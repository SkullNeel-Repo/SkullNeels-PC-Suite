const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

async function loadPerMic() {
  const modPath = path.join(__dirname, '..', 'src', 'utils', 'perMicProfiles.mjs');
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
    Int16Array,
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

test('Stage B (lean v2.9.0): perMicProfiles stores per-mic gain/DSP/AEC settings with zero voiceprint biometrics', async () => {
  const { buildPerMicKey, savePerMicProfileEntry, loadPerMicProfilesMap } = await loadPerMic();
  assert.equal(buildPerMicKey('id1', 'Default - HyperX SoloCast'), 'lbl:hyperx solocast');
  const store = {};
  const fakeStorage = {
    getItem: (k) => store[k] || null,
    setItem: (k, v) => { store[k] = v; }
  };
  const map = savePerMicProfileEntry({}, {
    key: 'lbl:hyperx solocast',
    label: 'HyperX SoloCast',
    inputGainDb: 4.5,
    engineMode: 'rnnoise_wasm',
    deReverbStrength: 0.35,
    loopbackAecOn: true,
    loopbackAecMode: 'aggressive'
  });
  fakeStorage.setItem('sn_voice_studio_mic_profiles_v2', JSON.stringify(map));
  const reloaded = loadPerMicProfilesMap(fakeStorage);
  assert.equal(reloaded['lbl:hyperx solocast'].inputGainDb, 4.5);
  assert.equal(reloaded['lbl:hyperx solocast'].deReverbStrength, 0.35);
  assert.equal(reloaded['lbl:hyperx solocast'].loopbackAecMode, 'aggressive');
  assert.equal(reloaded['lbl:hyperx solocast'].voiceprint, undefined);
});

test('Stage B (lean v2.9.0): worklet dynamic de-esser, plosive guard, room de-reverb, and AEC telemetry stay allocation-free', () => {
  const { proc, sandbox, statsLog, workletSrc } = createWorkletInstance({
    enabled: true,
    strength: 0.85,
    dynamicDeEsserOn: true,
    dynamicDeEsserDb: -6.0,
    plosiveGuardOn: true,
    deReverbStrength: 0.6,
    loopbackAecOn: true,
    loopbackAecMode: 'balanced',
    latencyProfile: 'balanced'
  });

  const processMatch = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(processMatch && !/\bnew\s+/.test(processMatch[0]), 'process() must stay strictly allocation-free');

  const inQ = new Float32Array(128);
  const outQ = new Float32Array(128);
  for (let q = 0; q < 450; q += 1) {
    sandbox.currentTime = (q * 128) / 48000;
    for (let i = 0; i < 128; i += 1) {
      inQ[i] = 0.22 * Math.sin((2 * Math.PI * 7000 * (q * 128 + i)) / 48000);
    }
    proc.process([[inQ]], [[outQ]]);
  }
  assert.ok(statsLog.length >= 1, 'should emit live worklet stats');
  const s = statsLog[statsLog.length - 1];
  for (const field of ['clipCount', 'noiseFloorDb', 'snrDb', 'deEssCutDb', 'plosiveCutDb', 'deReverbCutDb', 'aecEchoCutDb', 'aecDelayMs']) {
    assert.ok(typeof s[field] === 'number' && Number.isFinite(s[field]), `missing telemetry field ${field}`);
  }
  proc.port.onmessage({ data: { type: 'dispose' } });
});

test('Stage B (lean v2.9.0): UI wires Echo Leak Shield & ProModeToneDrawer without VoiceprintCard', () => {
  const root = path.join(__dirname, '..');
  const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const proDrawer = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'ProModeToneDrawer.jsx'), 'utf8');
  assert.equal(/VoiceprintCard/.test(panelSrc), false);
  assert.match(panelSrc, /Echo &amp; leak shield/);
  assert.match(proDrawer, /id="aec-loopback-device"/);
  assert.match(panelSrc, /<ProModeToneDrawer\s*\/>/);
  assert.match(proDrawer, /Dynamic De-Esser/);
  assert.match(proDrawer, /Adaptive Plosive Guard/);
  assert.match(proDrawer, /Room De-Reverb/);
  assert.match(proDrawer, /Per-Mic Auto-Recall/);
});
