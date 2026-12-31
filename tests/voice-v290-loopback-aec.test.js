const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadMjs(rel) {
  return import(pathToFileURL(path.join(ROOT, rel)).href);
}

function createWorklet(opts = {}) {
  const workletSrc = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise.wasm'));
  let Registered = null;
  const stats = [];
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
            if (m && m.type === 'stats') stats.push(m);
          },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(workletSrc, sandbox);
  const proc = new Registered({ processorOptions: opts });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });
  return { proc, sandbox, stats, workletSrc };
}

test('v2.9.0: WASAPI Loopback AEC cancels delayed Discord/YouTube echo >= 18 dB and stays allocation-free', () => {
  const { proc, sandbox, stats, workletSrc } = createWorklet({
    enabled: true,
    strength: 0.9,
    toneGuardOn: true,
    tonePreserve: 0.35,
    noiseGateOn: false,
    loopbackAecOn: true,
    loopbackAecMode: 'balanced',
    latencyProfile: 'balanced'
  });

  // Zero heap allocations in both process() and _runLoopbackAec()
  const procBody = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  const aecBody = workletSrc.match(/_runLoopbackAec\(dryFrame, f32, inIdx\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(procBody && aecBody);
  assert.equal(/\bnew\s+/.test(procBody[0]), false, 'process() must stay allocation-free');
  assert.equal(/\bnew\s+/.test(aecBody[0]), false, '_runLoopbackAec() must stay allocation-free');

  // Synthesize far-end YouTube/Discord audio @ 48 kHz + 16 kHz reference bleeding into mic at 4 ms acoustic delay
  const totalSec = 2.0;
  const total48 = Math.floor(48000 * totalSec);
  const delay48 = 192; // 4 ms room/headset coupling delay (inside 16 ms adaptive FIR)
  const far48 = new Float32Array(total48);
  const mic48 = new Float32Array(total48);
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  for (let i = 0; i < total48; i += 1) {
    const t = i / 48000;
    far48[i] = 0.25 * (Math.sin(2 * Math.PI * 310 * t) + 0.5 * Math.sin(2 * Math.PI * 930 * t) + 0.25 * rand());
    const echo = i >= delay48 ? 0.35 * far48[i - delay48] : 0;
    // Last 0.5s adds near-end user speech (double-talk!)
    const nearVoice = t >= 1.5 ? 0.28 * Math.sin(2 * Math.PI * 190 * t) : 0;
    mic48[i] = echo + nearVoice;
  }

  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  let farFeedPos = 0;
  let echoInSq = 0;
  let echoOutSq = 0;
  let echoCount = 0;
  let dtOutSq = 0;
  let dtCount = 0;

  for (let pos = 0; pos + 128 <= total48; pos += 128) {
    // Feed 16 kHz Int16 loopback reference frames in 10 ms (160-sample) chunks as they arrive
    while (farFeedPos + 480 <= pos + 128) {
      const ref16 = new Int16Array(160);
      for (let k = 0; k < 160; k += 1) {
        const b = farFeedPos + k * 3;
        const avg = (far48[b] + far48[b + 1] + far48[b + 2]) / 3;
        ref16[k] = Math.max(-32768, Math.min(32767, Math.round(avg * 32767)));
      }
      proc.port.onmessage({ data: { type: 'aec_ref', samples: ref16 } });
      farFeedPos += 480;
    }
    inQ.set(mic48.subarray(pos, pos + 128));
    sandbox.currentTime = pos / 48000;
    proc.process([[inQ]], [[outL, outR]]);
    for (let i = 0; i < 128; i += 1) {
      assert.equal(Number.isFinite(outL[i]), true);
      assert.equal(outL[i], outR[i]);
      const t = (pos + i) / 48000;
      if (t >= 0.8 && t < 1.45) {
        echoInSq += inQ[i] * inQ[i];
        echoOutSq += outL[i] * outL[i];
        echoCount += 1;
      } else if (t >= 1.65 && t < 1.95) {
        dtOutSq += outL[i] * outL[i];
        dtCount += 1;
      }
    }
  }
  proc.port.onmessage({ data: { type: 'dispose' } });

  const echoInDb = 20 * Math.log10(Math.sqrt(echoInSq / echoCount));
  const echoOutDb = 20 * Math.log10(Math.sqrt(echoOutSq / echoCount));
  const cutDb = echoInDb - echoOutDb;
  const dtOutDb = 20 * Math.log10(Math.sqrt(dtOutSq / dtCount));
  assert.ok(cutDb >= 18, `Expected >= 18 dB far-end echo cut, got ${cutDb.toFixed(1)} dB`);
  assert.ok(dtOutDb > -25, `Expected double-talk user voice preserved (> -25 dBFS), got ${dtOutDb.toFixed(1)} dBFS`);
  assert.ok(stats.length >= 1 && stats[stats.length - 1].aecActive === true);
});

test('v2.9.0: digital leak blocker excludes Stereo Mix & detects risks; zero speaker-lock/ONNX remnants', async () => {
  const { isVirtualLoopbackMicLabel, detectDigitalLeakRisks, ENGINE_MODE_OPTIONS } = await loadMjs('src/utils/webGpuVoiceEngine.mjs');
  const { CHANNEL_VALIDATORS } = require('../electron/ipc-validator');

  for (const bad of [
    'Stereo Mix (Realtek(R) Audio)',
    'What U Hear (Creative SB)',
    'Wave Out Mix (Audio)',
    'WASAPI Loopback',
    'Desktop Audio',
    'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)',
    'CABLE Output (VB-Audio Virtual Cable)'
  ]) {
    assert.equal(isVirtualLoopbackMicLabel(bad), true, `Must block loopback/leak mic: ${bad}`);
  }
  assert.equal(isVirtualLoopbackMicLabel('Microphone (HyperX Cloud II)'), false);

  const risks = detectDigitalLeakRisks({
    selectedMicLabel: 'Stereo Mix (Realtek(R) Audio)',
    inputDevices: [{ label: 'Stereo Mix (Realtek(R) Audio)' }],
    voicemeeterRunning: true
  });
  assert.equal(risks.some((r) => r.severity === 'critical'), true);
  assert.equal(risks.some((r) => r.id === 'voicemeeter_b1_hint'), true);

  assert.deepEqual(ENGINE_MODE_OPTIONS.map((o) => o.id), ['auto', 'rnnoise_wasm', 'gpu_driver', 'transparent']);
  assert.equal(CHANNEL_VALIDATORS['audio:listRenderDevices']([]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:hostCommand']([{ type: 'loopback_aec', enabled: true, deviceId: '', mode: 'balanced' }]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:getVoiceModelStatus'], undefined);

  for (const rel of [
    'electron/engines/voice-models.js',
    'public/dpdfnet-worker.js',
    'public/campplus-worker.js',
    'public/ort',
    'src/utils/voiceprintEngine.mjs',
    'src/components/discord/VoiceprintCard.jsx'
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `${rel} must be deleted`);
  }
});
