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
