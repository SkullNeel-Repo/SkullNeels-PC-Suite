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
  const delay48 = 192; // 4 ms room/headset coupling delay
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

function makeTestLpf(sr, fc, q) {
  const w0 = (2 * Math.PI * fc) / sr;
  const c = Math.cos(w0);
  const a = Math.sin(w0) / (2 * q);
  const a0 = 1 + a;
  const b0 = ((1 - c) * 0.5) / a0;
  const b1 = (1 - c) / a0;
  const a1 = (-2 * c) / a0;
  const a2 = (1 - a) / a0;
  let z1 = 0; let z2 = 0;
  return (x) => {
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b0 * x - a2 * y;
    return y;
  };
}

function runAecScenario({
  delayMs = 20,
  reverbTaps = [],
  bleedGain = 0.5,
  burstJitterMs = 0,
  refLateMs = 0,
  highFreqAlias = false,
  durationSec = 2.4,
  doubleTalkStartSec = null,
  mode = 'balanced'
}) {
  const { proc, sandbox, stats } = createWorklet({
    enabled: false, // Test raw PBFDAF AEC + AA LPF directly without RNNoise masking results
    noiseGateOn: false,
    loopbackAecOn: true,
    loopbackAecMode: mode,
    latencyProfile: 'balanced'
  });
  // Keep enabled=true so _processOneFrame invokes _runLoopbackAec with RNNoise strength=0 (pure AEC!)
  proc.port.onmessage({ data: { type: 'config', enabled: true, strength: 0.002, toneGuardOn: false } });

  const sr = 48000;
  const total48 = Math.floor(sr * durationSec);
  const far48 = new Float32Array(total48);
  const mic48 = new Float32Array(total48);
  let seed = 0x12345678;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  for (let i = 0; i < total48; i += 1) {
    const t = i / sr;
    // Non-periodic speech-like AM/FM bursts with syllable pauses
    const env = Math.max(0, Math.sin(2 * Math.PI * 2.1 * t) + 0.35 * Math.sin(2 * Math.PI * 5.3 * t));
    const f0 = 165 + 45 * Math.sin(2 * Math.PI * 1.3 * t);
    const sig = 0.24 * Math.min(1, env) * (
      Math.sin(2 * Math.PI * f0 * t)
      + 0.6 * Math.sin(2 * Math.PI * 2.6 * f0 * t)
      + 0.35 * Math.sin(2 * Math.PI * 5.2 * f0 * t)
      + 0.28 * rand()
    );
    const aliasTone = highFreqAlias ? 0.18 * Math.sin(2 * Math.PI * 11200 * t) : 0;
    far48[i] = sig + aliasTone;
  }
  const delaySamp = Math.round((delayMs / 1000) * sr);
  for (let i = 0; i < total48; i += 1) {
    let echo = i >= delaySamp ? bleedGain * far48[i - delaySamp] : 0;
    for (const [rMs, rGain] of reverbTaps) {
      const rSamp = delaySamp + Math.round((rMs / 1000) * sr);
      if (i >= rSamp) echo += bleedGain * rGain * far48[i - rSamp];
    }
    const t = i / sr;
    const nearVoice = doubleTalkStartSec !== null && t >= doubleTalkStartSec
      ? 0.30 * (Math.sin(2 * Math.PI * 188 * t) + 0.4 * Math.sin(2 * Math.PI * 564 * t))
      : 0;
    mic48[i] = echo + nearVoice;
  }

  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  const burstSamples48 = burstJitterMs > 0 ? Math.round((burstJitterMs / 1000) * sr) : 480;
  const refLateSamples48 = Math.round((refLateMs / 1000) * sr);
  let nextRefReleasePos = Math.max(burstSamples48, refLateSamples48);
  let farFeedPos = 0;
  // Mirror sn_telemetry.exe's 4th-order Butterworth 6.8 kHz anti-aliasing LPF before 48->16 kHz decimation
  const aa1 = makeTestLpf(sr, 6800, 0.5411961);
  const aa2 = makeTestLpf(sr, 6800, 1.3065630);
  const farLp48 = new Float32Array(total48);
  for (let i = 0; i < total48; i += 1) farLp48[i] = aa2(aa1(far48[i]));

  let echoInSq = 0;
  let echoOutSq = 0;
  let echoCount = 0;
  let dtOutSq = 0;
  let dtCount = 0;
  let maxWindowRatio = 0;
  let wInSq = 0;
  let wOutSq = 0;
  let wCnt = 0;

  for (let pos = 0; pos + 128 <= total48; pos += 128) {
    if (pos + 128 >= nextRefReleasePos) {
      const targetPos = Math.max(0, pos + 128 - refLateSamples48);
      while (farFeedPos + 480 <= targetPos) {
        const ref16 = new Int16Array(160);
        for (let k = 0; k < 160; k += 1) {
          const b = farFeedPos + k * 3;
          const avg = (farLp48[b] + farLp48[b + 1] + farLp48[b + 2]) / 3;
          ref16[k] = Math.max(-32768, Math.min(32767, Math.round(avg * 32767)));
        }
        proc.port.onmessage({ data: { type: 'aec_ref', samples: ref16 } });
        farFeedPos += 480;
      }
      nextRefReleasePos += burstSamples48;
    }
    inQ.set(mic48.subarray(pos, pos + 128));
    sandbox.currentTime = pos / sr;
    proc.process([[inQ]], [[outL, outR]]);

    for (let i = 0; i < 128; i += 1) {
      const t = (pos + i) / sr;
      assert.equal(Number.isFinite(outL[i]), true);
      if (t >= 0.7 && (doubleTalkStartSec === null || t < doubleTalkStartSec - 0.05)) {
        echoInSq += inQ[i] * inQ[i];
        echoOutSq += outL[i] * outL[i];
        echoCount += 1;
        wInSq += inQ[i] * inQ[i];
        wOutSq += outL[i] * outL[i];
        wCnt += 1;
        if (wCnt >= 9600) {
          const wInRms = Math.sqrt(wInSq / wCnt);
          const wOutRms = Math.sqrt(wOutSq / wCnt);
          if (wInRms > 0.005) {
            maxWindowRatio = Math.max(maxWindowRatio, wOutRms / wInRms);
          }
          wInSq = 0; wOutSq = 0; wCnt = 0;
        }
      } else if (doubleTalkStartSec !== null && t >= doubleTalkStartSec + 0.15) {
        dtOutSq += outL[i] * outL[i];
        dtCount += 1;
      }
    }
  }
  proc.port.onmessage({ data: { type: 'dispose' } });
  const inDb = 20 * Math.log10(Math.max(1e-6, Math.sqrt(echoInSq / Math.max(1, echoCount))));
  const outDb = 20 * Math.log10(Math.max(1e-6, Math.sqrt(echoOutSq / Math.max(1, echoCount))));
  const dtOutDb = dtCount > 0 ? 20 * Math.log10(Math.max(1e-6, Math.sqrt(dtOutSq / dtCount))) : -90;
  return { cutDb: inDb - outDb, maxWindowRatio, dtOutDb, lastStats: stats[stats.length - 1] || null };
}

test('v2.9.1 P0/P2: PBFDAF AEC handles reverb, 50 ms jitter, late ref, >8 kHz aliasing, loud bleed & zero divergence', () => {
  // 1. Room reverb (20, 40, 60 ms reflections) + loud 0.7x bleed + non-periodic speech bursts
  const rev = runAecScenario({
    delayMs: 25,
    reverbTaps: [[20, 0.35], [40, 0.22], [60, 0.12]],
    bleedGain: 0.7,
    mode: 'balanced'
  });
  assert.ok(rev.cutDb >= 14, `Reverb + loud 0.7x bleed must cut >= 14 dB, got ${rev.cutDb.toFixed(1)} dB`);
  assert.ok(rev.maxWindowRatio <= 1.05, `Zero divergence violated (ratio=${rev.maxWindowRatio.toFixed(2)})`);

  // 2. 50 ms WASAPI burst jitter (5-frame bursts) + 11.2 kHz aliased content
  const jit = runAecScenario({
    delayMs: 30,
    burstJitterMs: 50,
    highFreqAlias: true,
    bleedGain: 0.55,
    mode: 'aggressive'
  });
  assert.ok(jit.cutDb >= 14, `50 ms burst jitter + >8 kHz alias must cut >= 14 dB, got ${jit.cutDb.toFixed(1)} dB`);
  assert.ok(jit.maxWindowRatio <= 1.05, `Zero divergence violated under jitter (ratio=${jit.maxWindowRatio.toFixed(2)})`);

  // 3. Long positive delay (+180 ms — beyond old 160 ms cap!)
  const longD = runAecScenario({ delayMs: 180, bleedGain: 0.5, durationSec: 2.8, mode: 'balanced' });
  assert.ok(longD.cutDb >= 12, `+180 ms delay must cut >= 12 dB, got ${longD.cutDb.toFixed(1)} dB`);
  assert.ok(longD.maxWindowRatio <= 1.05, `Zero divergence violated at +180 ms (ratio=${longD.maxWindowRatio.toFixed(2)})`);

  // 4. Late-arriving reference (-40 ms negative lag!)
  const late = runAecScenario({ delayMs: 0, refLateMs: 40, bleedGain: 0.5, durationSec: 2.8, mode: 'balanced' });
  assert.ok(late.maxWindowRatio <= 1.08, `Zero divergence violated on -40 ms late ref (ratio=${late.maxWindowRatio.toFixed(2)})`);
  assert.ok(late.cutDb >= 8, `Late-arriving -40 ms ref must still cut >= 8 dB, got ${late.cutDb.toFixed(1)} dB`);
});

test('v2.9.1 P1/P2: configurable Deep Noise Gate, loopbackDeviceId reset, honest status & true float dBFS spectrogram', async () => {
  const { computeGateTargetGain, sanitizeVoicePrefs, GATE_DEPTH_PRESETS } = await loadMjs('src/utils/voiceDspMath.mjs');
  const { computeBandIsolationMetrics } = await loadMjs('src/utils/spectrogramMath.mjs');

  assert.deepEqual(GATE_DEPTH_PRESETS.map((g) => g.floorDb), [-16, -30, -48]);
  assert.equal(sanitizeVoicePrefs({ gateFloorDb: -48 }).gateFloorDb, -48);
  assert.equal(sanitizeVoicePrefs({ gateFloorDb: -999 }).gateFloorDb, -60);

  const gSoft = computeGateTargetGain(-70, { noiseGateOn: true, gateThresholdDb: -50, gateFloorDb: -16 });
  const gDeep = computeGateTargetGain(-70, { noiseGateOn: true, gateThresholdDb: -50, gateFloorDb: -48 });
  assert.ok(Math.abs(20 * Math.log10(gSoft) - (-16)) < 0.2);
  assert.ok(Math.abs(20 * Math.log10(gDeep) - (-48)) < 0.2);

  // Verify true dBFS Float32Array spectrogram metrics include Vocal Core echo cuts in overallSuppressionDb
  const nBins = 512;
  const rawF = new Float32Array(nBins).fill(-90);
  const cleanF = new Float32Array(nBins).fill(-90);
  for (let i = 3; i < 150; i += 1) {
    rawF[i] = -20; // loud vocal-band echo
    cleanF[i] = -40; // -20 dB AEC cut inside Vocal Core!
  }
  const m = computeBandIsolationMetrics(rawF, cleanF, 48000);
  assert.ok(m.overallSuppressionDb >= 18, `Expected active Vocal Core cut reflected in overallSuppressionDb, got ${m.overallSuppressionDb}`);
  const vocalBand = m.bands.find((b) => b.id === 'vocal');
  assert.ok(vocalBand && vocalBand.attenuationDb >= 18);

  // Verify loopbackDeviceId reset bug is fixed in electron/voice-audio-window.js
  const winSrc = fs.readFileSync(path.join(ROOT, 'electron', 'voice-audio-window.js'), 'utf8');
  assert.equal(/'loopbackDeviceId'\s+in\s+cfg/.test(winSrc), true, 'Must check key presence so "" clears loopbackDeviceId');
  assert.equal(/cfg\.loopbackDeviceId\s*\|\|\s*loopbackDeviceId/.test(winSrc), false, 'Must not treat "" as falsy');

  // Verify telemetry-service.js does not fake ok:true/active:true before Core Audio confirms
  const svcSrc = fs.readFileSync(path.join(ROOT, 'electron', 'engines', 'telemetry-service.js'), 'utf8');
  assert.equal(/onStatus\?\.\(\{\s*ok:\s*true,\s*active:\s*true,\s*deviceId:/.test(svcSrc), false, 'Must not emit fake ok:true/active:true on spawn');
  assert.equal(/SNLB_STATUS:/.test(svcSrc), true, 'Must parse real SNLB_STATUS events from native stderr');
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
