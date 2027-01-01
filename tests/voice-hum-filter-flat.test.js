const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadDspMath() {
  return import(pathToFileURL(path.join(ROOT, 'src', 'utils', 'voiceDspMath.mjs')).href);
}

function makeMockParam(initial, log, name) {
  let val = initial;
  return {
    get value() { return val; },
    set value(v) { val = v; log.push(`${name}.value=${v}`); },
    cancelScheduledValues(t) { log.push(`${name}.cancel(${t})`); },
    setValueAtTime(v, t) { val = v; log.push(`${name}.set(${v}@${t})`); },
    setTargetAtTime(v, t) { val = v; log.push(`${name}.target(${v}@${t})`); }
  };
}

function makeMockBiquad(freq, initType = 'peaking', initQ = 1, initGain = 0) {
  const log = [];
  let type = initType;
  return {
    log,
    get type() { return type; },
    set type(v) { type = v; log.push(`type=${v}`); },
    frequency: makeMockParam(freq, log, 'frequency'),
    Q: makeMockParam(initQ, log, 'Q'),
    gain: makeMockParam(initGain, log, 'gain')
  };
}

function extractHelper(src, pattern, callName) {
  const m = src.match(pattern);
  assert.ok(m, `Could not find ${callName} helper in source`);
  return vm.runInNewContext(`(${m[0]})`, { PODCAST_MASTERING_PROFILE: { humNotchQ: 10 } });
}

function buildSweepFrequencies() {
  const freqs = [20, 50, 60, 100, 120, 250, 500, 1000, 2000, 3200, 6500, 10000, 16000, 20000];
  for (let i = 0; i < 400; i += 1) {
    freqs.push(20 * Math.pow(1000, i / 399)); // log-spaced 20 Hz .. 20 kHz
  }
  return freqs;
}

function combinedHumDb(computeBiquadMagnitudeDb, nodes, testHz, sr = 48000) {
  let total = 0;
  for (const n of nodes) {
    total += computeBiquadMagnitudeDb(n.type, n.frequency.value, n.Q.value, n.gain.value, sr, testHz);
  }
  return total;
}

test('hum filters never use Q=0.001 notch in voice-audio-host.js or VoiceStudioContext.jsx', () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');

  // Zero Q=0.001 notch remnants anywhere in either file (limiter.attack.value = 0.001 is unrelated)
  for (const [label, src] of [['voice-audio-host.js', hostSrc], ['VoiceStudioContext.jsx', ctxSrc]]) {
    assert.equal(/hum(?:50|60|120)[^\n]*0\.001/.test(src), false, `${label} must not pass Q=0.001 to hum filters`);
    assert.equal(/\.Q\.(?:value|setTargetAtTime|setValueAtTime)[^\n]*0\.001/.test(src), false, `${label} must not set filter Q=0.001`);
    assert.equal(/useHumInit = curPrefs\.humFilterOn !== false/.test(src), false, `${label} must require explicit truthy humFilterOn on init`);
  }

  // Both initialize inactive hum filters as flat peaking gain=0 no-ops
  assert.match(hostSrc, /const mkNotch = \(f\) => \{[\s\S]*?n\.type = 'peaking';[\s\S]*?n\.gain\.value = 0;/);
  assert.match(ctxSrc, /const makeHumNotch = \(freq\) => \{[\s\S]*?n\.type = 'peaking';[\s\S]*?n\.gain\.value = 0;/);
});

test('3x hum filter nodes stay exact 0.0 dB across 20 Hz-20 kHz when off/bypassed and notch only when active', async () => {
  const { computeBiquadMagnitudeDb } = await loadDspMath();
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');

  const hostSetHum = extractHelper(
    hostSrc,
    /function setHumFilterState\(node, active, t, notchQ = 10\) \{[\s\S]*?\n  \}/,
    'setHumFilterState'
  );
  const ctxHelperMatch = ctxSrc.match(/\(node, active\) => \{[\s\S]*?node\.Q\.setValueAtTime\(1, t\);\s*\}\s*\}/);
  assert.ok(ctxHelperMatch, 'Could not find applyHumFilterState helper in VoiceStudioContext.jsx');
  const ctxApplyFactory = vm.runInNewContext(
    `((t) => (${ctxHelperMatch[0]}))`,
    { PODCAST_MASTERING_PROFILE: { humNotchQ: 10 } }
  );
  const ctxApply = (node, active, t) => ctxApplyFactory(t)(node, active);

  const freqs = buildSweepFrequencies();

  // Sanity guard documenting why 3x Q=0.001 notches hollowed out the vocal band
  const brokenDbAt250 = [50, 60, 120].reduce(
    (sum, hz) => sum + computeBiquadMagnitudeDb('notch', hz, 0.001, 0, 48000, 250),
    0
  );
  assert.ok(brokenDbAt250 < -15, `expected 3x Q=0.001 notches to severely attenuate 250 Hz, got ${brokenDbAt250.toFixed(2)} dB`);

  for (const [label, applyFn] of [['voice-audio-host.js', (n, on, t) => hostSetHum(n, on, t, 10)], ['VoiceStudioContext.jsx', ctxApply]]) {
    const nodes = [makeMockBiquad(50), makeMockBiquad(60), makeMockBiquad(120)];

    // 1. Inactive (off): all 3 nodes are flat peaking gain=0 -> 0.0 dB everywhere across 20 Hz-20 kHz
    for (const n of nodes) applyFn(n, false, 1.0);
    for (const n of nodes) {
      assert.equal(n.type, 'peaking', `${label}: inactive node must be peaking`);
      assert.equal(n.gain.value, 0, `${label}: inactive node must have gain=0`);
    }
    for (const f of freqs) {
      const db = combinedHumDb(computeBiquadMagnitudeDb, nodes, f);
      assert.ok(Math.abs(db) < 1e-6, `${label} inactive expected 0.0 dB at ${f.toFixed(1)} Hz, got ${db}`);
    }

    // 2. Single 60 Hz hum detected: only 60 Hz switches to notch Q=10 (setting Q=10 BEFORE type='notch')
    nodes.forEach((n) => { n.log.length = 0; });
    applyFn(nodes[0], false, 2.0);
    applyFn(nodes[1], true, 2.0);
    applyFn(nodes[2], false, 2.0);
    assert.equal(nodes[0].type, 'peaking');
    assert.equal(nodes[1].type, 'notch');
    assert.equal(nodes[1].Q.value, 10);
    assert.equal(nodes[2].type, 'peaking');
    const qIdx = nodes[1].log.findIndex((e) => e.startsWith('Q.set(10'));
    const tIdx = nodes[1].log.findIndex((e) => e === 'type=notch');
    assert.ok(qIdx >= 0 && tIdx > qIdx, `${label}: must set Q=10 before switching type='notch' (${nodes[1].log.join(', ')})`);
    assert.ok(combinedHumDb(computeBiquadMagnitudeDb, nodes, 60) <= -18, `${label}: active 60 Hz notch must cut >= 18 dB`);
    assert.ok(Math.abs(computeBiquadMagnitudeDb(nodes[0].type, 50, nodes[0].Q.value, nodes[0].gain.value, 48000, 50)) < 1e-6);
    assert.ok(Math.abs(computeBiquadMagnitudeDb(nodes[2].type, 120, nodes[2].Q.value, nodes[2].gain.value, 48000, 120)) < 1e-6);

    // 3. Bypass / turn off: switches type='peaking' BEFORE resetting Q=1 and returns to exact 0.0 dB everywhere
    nodes[1].log.length = 0;
    for (const n of nodes) applyFn(n, false, 3.0);
    const ptIdx = nodes[1].log.findIndex((e) => e === 'type=peaking');
    const pqIdx = nodes[1].log.findIndex((e) => e.startsWith('Q.set(1@'));
    assert.ok(ptIdx >= 0 && pqIdx > ptIdx, `${label}: must switch type='peaking' before resetting Q=1 (${nodes[1].log.join(', ')})`);
    for (const f of freqs) {
      const db = combinedHumDb(computeBiquadMagnitudeDb, nodes, f);
      assert.ok(Math.abs(db) < 1e-6, `${label} bypassed expected 0.0 dB at ${f.toFixed(1)} Hz, got ${db}`);
    }
  }
});

// Direct Form II Transposed RBJ biquad filter matching Web Audio BiquadFilterNode physics
function processBiquadRbj(samples, sr, type, freq, q, gainDb = 0) {
  const w0 = (2 * Math.PI * freq) / sr;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2 * Math.max(0.1, q));
  const A = Math.pow(10, gainDb / 40);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === 'notch') {
    b0 = 1; b1 = -2 * cosw0; b2 = 1;
    a0 = 1 + alpha; a1 = -2 * cosw0; a2 = 1 - alpha;
  } else if (type === 'highpass') {
    b0 = (1 + cosw0) / 2; b1 = -(1 + cosw0); b2 = (1 + cosw0) / 2;
    a0 = 1 + alpha; a1 = -2 * cosw0; a2 = 1 - alpha;
  } else if (type === 'peaking') {
    b0 = 1 + alpha * A; b1 = -2 * cosw0; b2 = 1 - alpha * A;
    a0 = 1 + alpha / A; a1 = -2 * cosw0; a2 = 1 - alpha / A;
  }
  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0, na1 = a1 / a0, na2 = a2 / a0;
  const out = new Float32Array(samples.length);
  let z1 = 0, z2 = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i];
    const y = nb0 * x + z1;
    z1 = nb1 * x - na1 * y + z2;
    z2 = nb2 * x - na2 * y;
    out[i] = y;
  }
  return out;
}

function rmsDbOf(buf, skip = 0) {
  let sq = 0;
  const n = buf.length - skip;
  for (let i = skip; i < buf.length; i += 1) sq += buf[i] * buf[i];
  return 20 * Math.log10(Math.max(1e-12, Math.sqrt(sq / Math.max(1, n))));
}

test('end-to-end hp -> hum50 -> hum60 -> hum120 -> rnnoise-worklet graph stays flat when inactive and notches only detected hum', () => {
  const sr = 48000;
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const workletSrc = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise-worklet.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(ROOT, 'public', 'rnnoise.wasm'));

  const hostSetHum = extractHelper(
    hostSrc,
    /function setHumFilterState\(node, active, t, notchQ = 10\) \{[\s\S]*?\n  \}/,
    'setHumFilterState'
  );

  // Measure real time-domain sine transmission across the full audible band through hp -> hum50 -> hum60 -> hum120
  const measureChain = (testHz, activeMask, hpOn = false) => {
    const nodes = [makeMockBiquad(50), makeMockBiquad(60), makeMockBiquad(120)];
    nodes.forEach((n, idx) => hostSetHum(n, Boolean(activeMask[idx]), 1.0, 10));
    const len = 9600; // 200 ms @ 48 kHz
    const input = new Float32Array(len);
    for (let i = 0; i < len; i += 1) input[i] = 0.2 * Math.sin((2 * Math.PI * testHz * i) / sr);
    let sig = processBiquadRbj(input, sr, 'highpass', hpOn ? 80 : 20, 0.707, 0);
    for (const n of nodes) sig = processBiquadRbj(sig, sr, n.type, n.frequency.value, n.Q.value, n.gain.value);
    const inDb = rmsDbOf(input, 4800);
    const outDb = rmsDbOf(sig, 4800);
    return { deltaDb: outDb - inDb, sig };
  };

  // Inactive hum chain (all 3 off) must stay flat ~0.0 dB across 20 Hz-20 kHz
  for (const f of [20, 50, 60, 120, 250, 500, 1000, 3200, 8000, 16000, 20000]) {
    const nodes = [makeMockBiquad(50), makeMockBiquad(60), makeMockBiquad(120)];
    nodes.forEach((n) => hostSetHum(n, false, 1.0, 10));
    const len = 9600;
    const input = new Float32Array(len);
    for (let i = 0; i < len; i += 1) input[i] = 0.2 * Math.sin((2 * Math.PI * f * i) / sr);
    let sig = input;
    for (const n of nodes) sig = processBiquadRbj(sig, sr, n.type, n.frequency.value, n.Q.value, n.gain.value);
    const delta = rmsDbOf(sig, 4800) - rmsDbOf(input, 4800);
    assert.ok(Math.abs(delta) < 1e-4, `Inactive 3x hum chain altered ${f} Hz by ${delta.toFixed(5)} dB`);
  }

  // Selective 60 Hz hum detected: notches 60 Hz >= 18 dB while keeping 250 Hz..16 kHz transparent
  const cut60 = measureChain(60, [false, true, false], false);
  assert.ok(cut60.deltaDb <= -18, `Expected 60 Hz notch <= -18 dB, got ${cut60.deltaDb.toFixed(2)} dB`);
  for (const f of [250, 500, 1000, 3200, 8000, 16000]) {
    const res = measureChain(f, [false, true, false], false);
    assert.ok(Math.abs(res.deltaDb) < 0.25, `Expected ${f} Hz flat with 60 Hz notch active, got ${res.deltaDb.toFixed(3)} dB`);
  }

  // Feed filtered 180 Hz speech-like tone straight into live rnnoise-worklet and confirm clean finite output
  const chainOut = measureChain(180, [false, true, false], true).sig;
  let Registered = null;
  const sb = {
    Float32Array, Uint8Array, WebAssembly, Math, Number, Array, Object,
    currentTime: 0, sampleRate: sr,
    performance: { now: () => 0 },
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage() {}, onmessage: null }; } },
    registerProcessor: (_name, Cls) => { Registered = Cls; }
  };
  vm.runInNewContext(workletSrc, sb);
  const proc = new Registered({ processorOptions: { enabled: true, strength: 0.9, toneGuardOn: true, tonePreserve: 0.35 } });
  proc.port.onmessage({ data: { type: 'init', wasmBytes } });
  const inQ = new Float32Array(128);
  const outL = new Float32Array(128);
  const outR = new Float32Array(128);
  let nonZero = 0;
  for (let p = 0; p + 128 <= chainOut.length; p += 128) {
    inQ.set(chainOut.subarray(p, p + 128));
    sb.currentTime = p / sr;
    proc.process([[inQ]], [[outL, outR]]);
    for (let i = 0; i < 128; i += 1) {
      assert.equal(Number.isFinite(outL[i]), true);
      assert.equal(outL[i], outR[i]);
      if (Math.abs(outL[i]) > 1e-4) nonZero += 1;
    }
  }
  proc.port.onmessage({ data: { type: 'dispose' } });
  assert.ok(nonZero > 4000, `Expected continuous worklet output after hum chain, got ${nonZero}`);
});

test('monitor Feedback-Loop Guard rejects default/communications aliases and browser fallback avoids ctx.destination', async () => {
  const { isValidMonitorOutputLabel } = await loadDspMath();
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');

  assert.equal(isValidMonitorOutputLabel('Default - Headphones (Realtek(R) Audio)'), false);
  assert.equal(isValidMonitorOutputLabel('Communications - Speakers (Realtek(R) Audio)'), false);
  assert.equal(isValidMonitorOutputLabel('Headphones (Realtek(R) Audio)'), true);

  // startSession & refreshDevices must pick monitor strictly from getCleanMonitorOutputs / monitorDevices
  assert.match(ctxSrc, /const cleanMons = getCleanMonitorOutputs\(outs\);/);
  assert.match(ctxSrc, /const candidateMon = monitorDevices\.find\(\(o\) => o\.deviceId === curPrefs\.monitorOutputId\) \|\| monitorDevices\[0\] \|\| null;/);
  assert.match(ctxSrc, /candidateMon\.deviceId !== validOut\.deviceId/);

  // Non-Electron fallback must route monitor audio via dedicated <audio> + setSinkId, NEVER ctx.destination
  assert.equal(/rawMonitor\.connect\(ctx\.destination\)/.test(ctxSrc), false);
  assert.equal(/cleanMonitor\.connect\(ctx\.destination\)/.test(ctxSrc), false);
  assert.match(ctxSrc, /rawMonitor\.connect\(monitorDest\);/);
  assert.match(ctxSrc, /cleanMonitor\.connect\(monitorDestRef\.current\);/);
  assert.match(ctxSrc, /<audio ref=\{monitorAudioRef\} hidden playsInline aria-hidden="true" \/>/);
  assert.match(ctxSrc, /const applyFallbackMonitor = useCallback/);

  // Host spectrogram preserves full native FFT bin resolution (no 4:1 rumble averaging loss)
  assert.match(hostSrc, /const binCount = rawAnalyser\.frequencyBinCount;/);
  assert.equal(/const outBins = 256;/.test(hostSrc), false);
});

test('192 kHz capture cap, monitor sink reset/reuse, dynamic kHz copy, and host ready timeout', () => {
  const capSrc = fs.readFileSync(path.join(ROOT, 'public', 'pcm-capture-worklet.js'), 'utf8');
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const winSrc = fs.readFileSync(path.join(ROOT, 'electron', 'voice-audio-window.js'), 'utf8');

  // 1. Real pcm-capture-worklet execution at 192 kHz accepts full 5s (960,000 samples) without truncating at 720,000
  let RegisteredCap = null;
  const doneEvents = [];
  const sb = {
    Float32Array,
    Math,
    Number,
    sampleRate: 192000,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          postMessage(m) { if (m && m.type === 'done') doneEvents.push(m); },
          onmessage: null
        };
      }
    },
    registerProcessor: (_name, Cls) => { RegisteredCap = Cls; }
  };
  vm.runInNewContext(capSrc, sb);
  const cap = new RegisteredCap();
  cap.port.onmessage({ data: { type: 'start', maxSamples: 192000 * 5 } });
  assert.equal(cap.maxSamples, 960000);
  // Default omitted maxSamples also scales to current sampleRate * 30
  cap.port.onmessage({ data: { type: 'start' } });
  assert.equal(cap.maxSamples, 192000 * 30);
  // Confirm cap allows up to 192000 * 30 (5,760,000)
  cap.port.onmessage({ data: { type: 'start', maxSamples: 192000 * 40 } });
  assert.equal(cap.maxSamples, 192000 * 30);
  assert.equal(doneEvents.length, 0);

  // 2. Host stopSession clears activeMonitorSinkId & activeMonitorLabel, and applyMonitorOutput skips redundant setSinkId/play
  assert.match(hostSrc, /async function stopSession\(emitStopped = true\) \{[\s\S]*activeMonitorSinkId = '';[\s\S]*activeMonitorLabel = '';/);
  assert.match(hostSrc, /const sameActiveSink = monitorStatus === 'active'[\s\S]*if \(!sameActiveSink\) \{[\s\S]*await monitorAudio\.setSinkId\(nextSink\);/);

  // 3. Context capture-done status messages report live sample rate instead of hardcoded 48 kHz
  assert.equal(/Lossless \$\{durationSec\.toFixed\(1\)\}s 48 kHz WAV ready/.test(ctxSrc), false);
  assert.equal(/Lossless 48 kHz WAV samples ready/.test(ctxSrc), false);
  assert.match(ctxSrc, /const khzLabel = \(sr \/ 1000\)\.toFixed\(sr % 1000 === 0 \? 0 : 1\);/);

  // 4. voice-audio-window ready timeout resolves false (never silently true) and sendCommand aborts cleanly
  assert.match(winSrc, /readyTimer = setTimeout\(\(\) => \{\s*readyTimer = null;\s*resolve\(false\);\s*\}, 2500\);/);
  assert.match(winSrc, /const win = await ensureHostWindow\(\);\s*if \(!win\) \{/);
});

test('manual humFilterOn engages all 7 mains/harmonic notches and detectHum follows harmonics in wiring buzz', () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');

  // Manual humFilterOn drives hum50/60/100/120/150/180/240 (not just 50/60/120)
  assert.match(hostSrc, /const manualHum = !bypass && Boolean\(currentCfg\.humFilterOn\);/);
  for (const hz of [50, 60, 100, 120, 150, 180, 240]) {
    const cond = hz === 50 ? 'has50' : (hz === 60 ? 'has60' : `activeHumHz\\.includes\\(${hz}\\)`);
    assert.match(
      hostSrc,
      new RegExp(`setHumFilterState\\(hum${hz}, manualHum \\|\\| \\(autoHum && ${cond}\\)`),
      `hum${hz} must engage under manual humFilterOn`
    );
  }

  // Extract and execute real detectHum() with 50 Hz fundamental + weaker 100/150 Hz harmonics + deterministic hiss
  const detMatch = hostSrc.match(/function detectHum\(samples, sr\) \{[\s\S]*?\n  \}/);
  assert.ok(detMatch, 'Could not find detectHum in voice-audio-host.js');
  const detectHum = vm.runInNewContext(`(${detMatch[0]})`, {
    HUM_FREQS: [50, 60, 100, 120, 150, 180, 240],
    Math
  });

  const sr = 48000;
  const n = 8192;
  let seed = 0x12345678;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  const buzz = new Float32Array(n);
  const pureHiss = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const hiss = nextRand() * 0.012;
    pureHiss[i] = hiss;
    const t = i / sr;
    buzz[i] = hiss
      + 0.015 * Math.sin(2 * Math.PI * 50 * t)
      + 0.002 * Math.sin(2 * Math.PI * 100 * t)
      + 0.0018 * Math.sin(2 * Math.PI * 150 * t);
  }
  const detectedBuzz = Array.from(detectHum(buzz, sr));
  assert.ok(detectedBuzz.includes(50), `expected 50 Hz detected, got [${detectedBuzz}]`);
  assert.ok(detectedBuzz.includes(100), `expected 100 Hz harmonic detected, got [${detectedBuzz}]`);
  assert.ok(detectedBuzz.includes(150), `expected 150 Hz harmonic detected, got [${detectedBuzz}]`);
  assert.deepEqual(Array.from(detectHum(pureHiss, sr)), [], 'pure broadband hiss without fundamental must not trigger notches');
});
