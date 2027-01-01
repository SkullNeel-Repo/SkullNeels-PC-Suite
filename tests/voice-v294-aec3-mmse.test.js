'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const workletSrc = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
const wasmBytes = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise.wasm'));

function loadWorklet(opts = {}) {
  let Registered = null;
  const messages = [];
  let nowMs = 0;
  const sb = {
    Float32Array, Uint8Array, Int16Array, Uint16Array, WebAssembly, Math, Number, Array, Object,
    currentTime: 0, sampleRate: 48000,
    performance: { now: () => { nowMs += 0.001; return nowMs; } },
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) { messages.push(m); },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(workletSrc, sb);
  const proc = new Registered({ processorOptions: opts });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });
  return { proc, sb, messages };
}

function makeRng(seed = 1234567) {
  let s = seed | 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

function rmsDb(buf, start = 0, end = buf.length) {
  let sq = 0;
  const n = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) sq += buf[i] * buf[i];
  const r = Math.sqrt(sq / n);
  return r > 1e-7 ? 20 * Math.log10(r) : -140;
}

test('v2.9.4 AEC3: 115 ms long-tail reverb echo cut >= 24 dB, echo-path swap & zero divergence', () => {
  const { proc, sb } = loadWorklet({
    enabled: true,
    strength: 0.9,
    loopbackAecOn: true,
    loopbackAecMode: 'aggressive',
    zeroLeakMode: true,
    zeroLeakFloorDb: -60,
    hfLeakSuppress: true,
    studioNsOn: true,
    comfortNoiseOn: false
  });

  const sr = 48000;
  const totalSec = 3.0;
  const totalSamples = Math.floor(sr * totalSec);
  const rng = makeRng(42);
  const far48 = new Float32Array(totalSamples);
  // Speech-like modulated bursts (active far-end playback)
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sr;
    const env = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2.7 * t);
    const mod = Math.sin(2 * Math.PI * 340 * t) * 0.5 + Math.sin(2 * Math.PI * 1120 * t) * 0.3 + rng() * 0.25;
    far48[i] = mod * env * 0.32;
  }

  // Create echo with 115 ms delay (5520 samples) + room reflection tap, swapping gain/delay at 1.6 s
  const echo = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i += 1) {
    if (i < Math.floor(sr * 1.6)) {
      const d1 = i >= 5520 ? far48[i - 5520] * 0.45 : 0;
      const d2 = i >= 6000 ? far48[i - 6000] * 0.18 : 0;
      echo[i] = d1 + d2;
    } else {
      const d1 = i >= 2400 ? far48[i - 2400] * 0.52 : 0;
      const d2 = i >= 3120 ? far48[i - 3120] * 0.22 : 0;
      echo[i] = d1 + d2;
    }
  }

  const outAll = new Float32Array(totalSamples);
  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  let refPos = 0;

  for (let p = 0; p + 128 <= totalSamples; p += 128) {
    while (refPos + 480 <= p + 480 && refPos + 480 <= totalSamples) {
      const blk = new Int16Array(160);
      for (let k = 0; k < 160; k += 1) {
        const s = far48[refPos + k * 3];
        blk[k] = Math.max(-32767, Math.min(32767, Math.round(s * 32767)));
      }
      proc.port.onmessage({ data: { type: 'aec_ref', samples: blk } });
      refPos += 480;
    }
    inQ.set(echo.subarray(p, p + 128));
    sb.currentTime = p / sr;
    proc.process([[inQ]], [[outL, outR]]);
    for (let i = 0; i < 128; i += 1) {
      assert.equal(Number.isFinite(outL[i]), true);
      outAll[p + i] = outL[i];
    }
  }

  const in1Db = rmsDb(echo, Math.floor(sr * 0.9), Math.floor(sr * 1.55));
  const out1Db = rmsDb(outAll, Math.floor(sr * 0.9), Math.floor(sr * 1.55));
  const cut1 = in1Db - out1Db;

  const in2Db = rmsDb(echo, Math.floor(sr * 2.3), Math.floor(sr * 2.95));
  const out2Db = rmsDb(outAll, Math.floor(sr * 2.3), Math.floor(sr * 2.95));
  const cut2 = in2Db - out2Db;

  proc.port.onmessage({ data: { type: 'dispose' } });
  assert.ok(cut1 >= 24, `Expected >= 24 dB cut on 115 ms reverb echo, got ${cut1.toFixed(1)} dB (in=${in1Db.toFixed(1)}, out=${out1Db.toFixed(1)})`);
  assert.ok(cut2 >= 20, `Expected >= 20 dB cut after echo-path swap, got ${cut2.toFixed(1)} dB (in=${in2Db.toFixed(1)}, out=${out2Db.toFixed(1)})`);
});

test('v2.9.4 Stage 2 NS: suppresses broadband 0-24 kHz hiss, keyboard clicks & 1.8 kHz coil whine', () => {
  const { proc, sb } = loadWorklet({
    enabled: true,
    strength: 0.9,
    loopbackAecOn: false,
    studioNsOn: true,
    transientSuppressOn: true,
    tonalCleanerOn: true,
    comfortNoiseOn: false,
    noiseGateOn: false
  });

  const sr = 48000;
  const totalSamples = sr * 2;
  const rng = makeRng(99);
  const input = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sr;
    // Broadband hiss (incl. 8-24 kHz) + 1.8 kHz USB coil whine
    input[i] = rng() * 0.015 + 0.012 * Math.sin(2 * Math.PI * 1800 * t);
  }
  // Inject a sharp mechanical keyboard click burst during pause at 1.4s
  const clickStart = Math.floor(sr * 1.4);
  for (let i = 0; i < 400; i += 1) {
    const env = Math.exp(-i / 75);
    input[clickStart + i] += rng() * 0.35 * env;
  }

  const outAll = new Float32Array(totalSamples);
  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  for (let p = 0; p + 128 <= totalSamples; p += 128) {
    inQ.set(input.subarray(p, p + 128));
    sb.currentTime = p / sr;
    proc.process([[inQ]], [[outL, outR]]);
    outAll.set(outL, p);
  }

  const inNoiseDb = rmsDb(input, Math.floor(sr * 0.8), Math.floor(sr * 1.3));
  const outNoiseDb = rmsDb(outAll, Math.floor(sr * 0.8), Math.floor(sr * 1.3));
  const noiseCut = inNoiseDb - outNoiseDb;
  const transCount = proc.nsTransientCutCount;

  proc.port.onmessage({ data: { type: 'dispose' } });
  assert.ok(noiseCut >= 18, `Expected >= 18 dB full-band hiss+whine cut, got ${noiseCut.toFixed(1)} dB (in=${inNoiseDb.toFixed(1)}, out=${outNoiseDb.toFixed(1)})`);
  assert.ok(transCount >= 1, `Expected transient click suppressor to fire, got count=${transCount}`);
});

test('v2.9.4 CNG: -68 dBFS comfort noise when enabled and exact silence when disabled', () => {
  const sr = 48000;
  const totalSamples = Math.floor(sr * 1.5);
  const runCng = (on) => {
    const { proc, sb } = loadWorklet({
      enabled: true,
      strength: 0.95,
      loopbackAecOn: false,
      studioNsOn: true,
      comfortNoiseOn: on,
      noiseGateOn: true,
      gateThresholdDb: -50,
      gateFloorDb: -48
    });
    const zero = new Float32Array(128);
    const outL = new Float32Array(128);
    const outR = new Float32Array(128);
    const all = new Float32Array(totalSamples);
    for (let p = 0; p + 128 <= totalSamples; p += 128) {
      sb.currentTime = p / sr;
      proc.process([[zero]], [[outL, outR]]);
      all.set(outL, p);
    }
    proc.port.onmessage({ data: { type: 'dispose' } });
    return rmsDb(all, Math.floor(sr * 0.9), totalSamples);
  };

  const cngOnDb = runCng(true);
  const cngOffDb = runCng(false);
  assert.ok(cngOnDb >= -80 && cngOnDb <= -58, `Expected subtle ~-68 dBFS CNG, got ${cngOnDb.toFixed(1)} dBFS`);
  assert.ok(cngOffDb <= -120, `Expected dead-zero silence with CNG off, got ${cngOffDb.toFixed(1)} dBFS`);
});

test('v2.9.4 CPU budget & prefs/UI contracts stay lightweight and wired end-to-end', async () => {
  const { proc, sb } = loadWorklet({
    enabled: true,
    strength: 0.9,
    loopbackAecOn: true,
    loopbackAecMode: 'aggressive',
    zeroLeakMode: true,
    hfLeakSuppress: true,
    studioNsOn: true,
    transientSuppressOn: true,
    tonalCleanerOn: true,
    comfortNoiseOn: true
  });

  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  const rng = makeRng(7);
  for (let i = 0; i < 128; i += 1) inQ[i] = rng() * 0.05;

  const t0 = process.hrtime.bigint();
  for (let b = 0; b < 375; b += 1) { // 1 full second @ 48 kHz
    if (b % 4 === 0) {
      proc.port.onmessage({ data: { type: 'aec_ref', samples: new Int16Array(160) } });
    }
    sb.currentTime = (b * 128) / 48000;
    proc.process([[inQ]], [[outL, outR]]);
    assert.equal(Number.isFinite(outL[0]), true);
  }
  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  proc.port.onmessage({ data: { type: 'dispose' } });
  // 1 second of real-time audio must execute far faster than 1000 ms (typically ~40-150 ms in Node VM)
  assert.ok(elapsedMs < 350, `Expected real-time safe DSP throughput (<350 ms per 1s audio), got ${elapsedMs.toFixed(1)} ms`);

  const dspMath = await import('../src/utils/voiceDspMath.mjs');
  assert.equal(dspMath.DEFAULT_VOICE_PREFS.studioNsOn, true);
  assert.equal(dspMath.DEFAULT_VOICE_PREFS.transientSuppressOn, true);
  assert.equal(dspMath.DEFAULT_VOICE_PREFS.tonalCleanerOn, true);
  assert.equal(dspMath.DEFAULT_VOICE_PREFS.comfortNoiseOn, true);

  const proSrc = fs.readFileSync(path.join(ROOT, 'src/components/discord/ProModeToneDrawer.jsx'), 'utf8');
  assert.match(proSrc, /MMSE-STSA NS/);
  assert.match(proSrc, /Click Cut/);
  assert.match(proSrc, /Coil-Whine Cut/);
  assert.match(proSrc, /Comfort Noise/);
});
