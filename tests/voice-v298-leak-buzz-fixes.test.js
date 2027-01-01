const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

test('v2.9.8 fix 1: unconverged double-talk guard refuses to snap open on loud playback bleed', () => {
  const workletSrc = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
  assert.match(workletSrc, /const filterConverged = yRms >= nearRms \* 0\.12 \|\| erle >= 0\.18;/);
  assert.match(workletSrc, /const clearNearDominance = nearRms > Math\.max\(farDelRms, farRms\) \* \(isZeroLeak \? 1\.8 : 1\.5\);/);
  assert.match(workletSrc, /&& \(filterConverged \|\| clearNearDominance \|\| \(this\.aecLagLocked && farNearCorr < 0\.25\)\);/);

  // Behavioral check: simulate loud YouTube playback bleed arriving with unconverged zero yHat
  let Registered = null;
  const wasmBytes = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise.wasm'));
  const sb = {
    Float32Array, Float64Array, Int16Array, Int32Array, Uint8Array, Uint32Array,
    WebAssembly, Array, Math, Number, Boolean, String, Object, Error, Date,
    sampleRate: 48000, currentTime: 0,
    performance: { now: () => 0 },
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage() {}, onmessage: null }; } },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(workletSrc, sb);
  const proc = new Registered({
    processorOptions: { enabled: true, loopbackAecOn: true, loopbackAecMode: 'aggressive', zeroLeakMode: true }
  });
  proc.port.onmessage({ data: { type: 'init', wasmBytes: wasmBytes.buffer.slice(wasmBytes.byteOffset, wasmBytes.byteOffset + wasmBytes.byteLength) } });

  // Feed 16 kHz far-end burst + unaligned loud bleed (nearRms ~ 0.08, farRms ~ 0.08, yHat=0)
  const far = new Int16Array(160);
  for (let i = 0; i < 160; i += 1) far[i] = Math.round(0.25 * 32767 * Math.sin((2 * Math.PI * 620 * i) / 16000));
  const dry = new Float32Array(480);
  const f32 = new Float32Array(480);
  for (let i = 0; i < 480; i += 1) dry[i] = 0.2 * Math.sin((2 * Math.PI * 620 * i) / 48000);
  for (let f = 0; f < 6; f += 1) {
    proc.port.onmessage({ data: { type: 'aec_ref', samples: far } });
    proc._runLoopbackAec(dry, f32, 0);
  }
  assert.ok(proc.aecResGain < 0.5, `Expected unconverged bleed to be suppressed (aecResGain < 0.5), got ${proc.aecResGain}`);
  assert.equal(proc.aecDoubleTalk, false, 'Unconverged bleed must not falsely trigger double-talk');
  proc.port.onmessage({ data: { type: 'dispose' } });
});

test('v2.9.8 fix 2: telemetry_native.cs falls back from stale pinned loopbackDeviceId to Auto-Track dual capture', () => {
  const cs = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry_native.cs'), 'utf8');
  assert.match(cs, /hr = enumerator\.GetDevice\(requestedDeviceId, out dev\);[\s\S]{0,160}catch \(COMException cex\)/);
  assert.match(cs, /Pinned reference endpoint unavailable — falling back to Auto-Track \(eConsole \+ eCommunications\)\./);
  assert.match(cs, /Pinned reference endpoint failed to open — falling back to Auto-Track \(eConsole \+ eCommunications\)\./);
  assert.match(cs, /autoTrackDefault = true;\s*requestedDeviceId = "";\s*continue;/);
});

test('v2.9.8 fix 3: voice-audio-host extends sawtooth wiring-buzz Q=16 notches up to 600 Hz (0.0 dB when inactive)', async () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const { computeBiquadMagnitudeDb } = await import(
    pathToFileURL(path.join(ROOT, 'src', 'utils', 'voiceDspMath.mjs')).href
  );

  assert.match(hostSrc, /const HUM_UPPER_50 = \[300, 350, 400, 450, 500, 600\];/);
  assert.match(hostSrc, /const HUM_UPPER_60 = \[300, 360, 420, 480, 540, 600\];/);
  assert.match(hostSrc, /setHumFilterState\(node, on, t, 16\);/);

  // Verify combined 10 upper filters are exact 0.0 dB when inactive (peaking, gain=0, Q=1)
  const upperAll = [300, 350, 360, 400, 420, 450, 480, 500, 540, 600];
  for (const testHz of [50, 120, 300, 400, 500, 600, 1000, 3200, 8000]) {
    let db = 0;
    for (const hz of upperAll) db += computeBiquadMagnitudeDb('peaking', hz, 1, 0, 48000, testHz);
    assert.ok(Math.abs(db) < 1e-6, `inactive upper buzz filters altered ${testHz} Hz by ${db} dB`);
  }

  // Verify active Q=16 notch cuts >= 20 dB at 450 Hz (50 Hz family) and leaves 1 kHz speech untouched
  assert.ok(computeBiquadMagnitudeDb('notch', 450, 16, 0, 48000, 450) <= -20);
  assert.ok(Math.abs(computeBiquadMagnitudeDb('notch', 450, 16, 0, 48000, 1000)) < 0.05);
});

test('v2.9.8 fix 4: Echo & Leak Shield card surfaces live AEC errors, inactive state & silent ref warning', () => {
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  assert.match(panelSrc, /AEC warning: \{aecStatus\.error\}/);
  assert.match(panelSrc, /Echo reference inactive — check Advanced → Reference Output\./);
  assert.match(panelSrc, /Ref silent \(/);
  assert.match(panelSrc, /\(workletStats\.aecRefDb \?\? -90\) <= -80/);
});
