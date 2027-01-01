const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

test('startSession never emits bogus stopped event that murders WASAPI loopback AEC', () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  const winSrc = fs.readFileSync(path.join(ROOT, 'electron', 'voice-audio-window.js'), 'utf8');

  // Host stopSession(emitStopped = true) suppresses 'stopped' when called internally by startSession
  assert.match(hostSrc, /async function stopSession\(emitStopped = true\)/);
  assert.match(hostSrc, /if \(emitStopped\) send\(\{ type: 'stopped' \}\);/);
  assert.match(hostSrc, /async function startSession\(cfg\) \{\s*await stopSession\(false\);/);

  // Controller tracks awaitingStart so stale internal 'stopped' never kills newly spawned loopback
  assert.match(winSrc, /let awaitingStart = false;/);
  assert.match(winSrc, /if \(command\.type === 'start'\) \{\s*awaitingStart = true;/);
  assert.match(winSrc, /if \(payload && \(payload\.type === 'started' \|\| payload\.type === 'error'\)\) \{\s*awaitingStart = false;/);
  assert.match(winSrc, /if \(payload && payload\.type === 'stopped' && \(!awaitingStart \|\| payload\.crashed\)\)/);
});

test('VoiceStudioContext clears stuck USB disconnected banner on host started and exports complete report fields', () => {
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');

  assert.match(
    ctxSrc,
    /if \(ev\.type === 'started'\) \{\s*reconnectTargetRef\.current = \{ active: false, deviceId: '', deviceLabel: '' \};\s*setReconnectState\('idle'\);\s*setIsActive\(true\);/
  );

  for (const field of [
    'gateThresholdDb: prefs.gateThresholdDb',
    'gateFloorDb: prefs.gateFloorDb',
    'zeroLeakMode: prefs.zeroLeakMode',
    'studioNsOn: prefs.studioNsOn',
    'transientSuppressOn: prefs.transientSuppressOn',
    'tonalCleanerOn: prefs.tonalCleanerOn',
    'comfortNoiseOn: prefs.comfortNoiseOn'
  ]) {
    assert.ok(ctxSrc.includes(field), `exportVoiceReport must include ${field}`);
  }
});

test('evaluateRingBufferHealth stops false-positive Minor jitter warnings on steady 36 ms Stage 2 fill with 0 glitches', async () => {
  const { evaluateRingBufferHealth } = await import(
    pathToFileURL(path.join(ROOT, 'src', 'utils', 'suppressorEngine.mjs')).href
  );
  const steady = evaluateRingBufferHealth({
    processUsAvg: 120,
    processUsPeak: 500,
    budgetPct: 4,
    queueDelayMs: 36.2,
    targetDelayMs: 20,
    underruns: 0,
    overruns: 0
  });
  assert.equal(steady.grade, 'optimal');
  assert.equal(steady.glitches, 0);

  const realGlitch = evaluateRingBufferHealth({
    processUsAvg: 120,
    processUsPeak: 500,
    budgetPct: 4,
    queueDelayMs: 36.2,
    targetDelayMs: 20,
    underruns: 1,
    overruns: 0
  });
  assert.equal(realGlitch.grade, 'warn');
});
