'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('dual eConsole + eCommunications loopback emits on symmetric 10 ms monotonic scheduler', () => {
  const cs = readText('electron/engines/telemetry_native.cs');
  assert.match(cs, /long nextEmitMs = lastEmitMs \+ 10;/);
  assert.match(cs, /primary\.RingCount >= FRAME_SAMPLES\s*\|\|\s*\(comm != null && comm\.RingCount >= FRAME_SAMPLES\)\s*\|\|\s*nowMs >= nextEmitMs/);
  assert.match(cs, /if \(primary\.RingCount < FRAME_SAMPLES && \(comm == null \|\| comm\.RingCount < FRAME_SAMPLES\)\)/);
});

test('rnnoise-worklet eliminates silence dry-bleed hiss and detects quiet Zero-Leak playback', () => {
  const src = readText('public/rnnoise-worklet.js');
  assert.match(src, /else if \(!isSpeechActive && this\.strength >= 0\.75\)\s*\{\s*targetMix = 1\.0;\s*\}/);
  assert.match(src, /const idleFarFloor = this\.loopbackAecMode === 'aggressive' \? 0\.00035 : 0\.0008;/);
  assert.match(src, /const farActiveFloor = isZeroLeak \? 0\.0006 : \(isAggressive \? 0\.0010 : 0\.0018\);/);
  assert.match(src, /const adaptFloor = isZeroLeak \? 0\.0006 : 0\.0012;/);
  assert.match(src, /const lagSearchFloor = isAggPre \? 0\.0010 : 0\.0020;/);
});

test('voice-audio-host detects Hann-windowed 50/60/100/120/150/180/240 Hz electric buzz and keeps notches flat when idle', () => {
  const hostSrc = readText('public/voice-audio-host.js');
  assert.match(hostSrc, /const HUM_FREQS = \[50, 60, 100, 120, 150, 180, 240\];/);
  assert.match(hostSrc, /hum100 = mkNotch\(100\);/);
  assert.match(hostSrc, /hum150 = mkNotch\(150\);/);
  assert.match(hostSrc, /hum180 = mkNotch\(180\);/);
  assert.match(hostSrc, /hum240 = mkNotch\(240\);/);
  assert.match(hostSrc, /let chainTail = hum240;/);
  assert.match(hostSrc, /chainTail\.connect\(rnnoiseNode\);/);

  // Extract detectHum and prove it catches low-level 60 Hz + 120 Hz + 180 Hz electric buzz
  const fnMatch = hostSrc.match(/function detectHum\(samples, sr\) \{[\s\S]*?\n  \}/);
  assert.ok(fnMatch, 'detectHum helper must exist');
  const detectHum = vm.runInNewContext(`(${fnMatch[0]})`, {
    HUM_FREQS: [50, 60, 100, 120, 150, 180, 240]
  });

  const sr = 48000;
  const n = 8192;
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    // Simulated USB/3.5mm ground-loop buzz (~-60 dBFS) + quiet hiss floor
    buf[i] = 0.0012 * Math.sin(2 * Math.PI * 60 * t)
      + 0.0010 * Math.sin(2 * Math.PI * 120 * t)
      + 0.0008 * Math.sin(2 * Math.PI * 180 * t)
      + 0.0002 * Math.sin(i * 1.7);
  }
  const detected = detectHum(buf, sr);
  assert.ok(detected.includes(60), `expected 60 Hz detected, got ${JSON.stringify(detected)}`);
  assert.ok(detected.includes(120), `expected 120 Hz detected, got ${JSON.stringify(detected)}`);
  assert.ok(detected.includes(180), `expected 180 Hz detected, got ${JSON.stringify(detected)}`);
  assert.ok(!detected.includes(50), `must not falsely detect 50 Hz alongside 60 Hz: ${JSON.stringify(detected)}`);

  // Pure silence must detect zero hum frequencies (filters stay exact 0.0 dB flat no-ops)
  const silence = new Float32Array(n);
  assert.deepEqual(Array.from(detectHum(silence, sr)), []);
});

test('Auto-Tune in both modals explicitly enables want_meters, handles 0 dBFS, clears stale timers & surfaces errorNote', () => {
  const ctxSrc = readText('src/context/VoiceStudioContext.jsx');
  assert.match(ctxSrc, /const parsedInDb = Number\(ev\.inputDb\);\s*const rawDbVal = Number\.isFinite\(parsedInDb\) \? parsedInDb : -90;/);
  assert.match(ctxSrc, /sendAudioHostCommand\(\{ type: 'want_meters', enabled: true \}\)/);
  assert.match(ctxSrc, /return \{ ok: false, error: msg \};/);
  assert.match(ctxSrc, /return \{ ok: true \};/);

  for (const rel of ['src/components/discord/AutoTuneWizardModal.jsx', 'src/components/discord/VoiceSetupWizardModal.jsx']) {
    const s = readText(rel);
    assert.match(s, /errorNote/, `${rel} must surface errorNote immediately`);
    assert.match(s, /startTimerRef/, `${rel} must track and clear start timeout ref`);
    assert.match(s, /res && res\.ok === false/, `${rel} must abort immediately when startSession returns ok:false`);
  }

  const bridgeSrc = readText('src/components/discord/DiscordBridgeWizardModal.jsx');
  assert.match(bridgeSrc, /labelledBy="bridge-wizard-title"/);
  assert.match(bridgeSrc, /<h2 id="bridge-wizard-title"/);
});

test('Reset Defaults reverts all DSP prefs cleanly while preserving device selections & supporting Undo', () => {
  const ctxSrc = readText('src/context/VoiceStudioContext.jsx');
  assert.match(ctxSrc, /const resetPrefsToDefaults = useCallback/);
  assert.match(ctxSrc, /applyPrefsWithUndo\('Reset to Defaults', patch, prev\)/);
  assert.match(ctxSrc, /'selectedDeviceId'/);
  assert.match(ctxSrc, /'selectedOutputId'/);
  assert.match(ctxSrc, /'monitorOutputId'/);
  assert.match(ctxSrc, /hasModifiedDspDefaults/);

  const studioSrc = readText('src/components/discord/VoiceInputStudioPanel.jsx');
  assert.match(studioSrc, /id="voice-reset-defaults-btn"/);
  assert.match(studioSrc, /Reset Defaults/);

  const proSrc = readText('src/components/discord/ProModeToneDrawer.jsx');
  assert.match(proSrc, /id="pro-reset-defaults-btn"/);
  assert.match(proSrc, /Reset DSP Defaults/);

  // Auto-Tune Undo must pass real patch (not {}) so applyPrefsWithUndo records it
  const autoTuneSrc = readText('src/components/discord/AutoTuneWizardModal.jsx');
  assert.match(autoTuneSrc, /applyPrefsWithUndo\('Auto-Tune', patch, prev\)/);
  assert.ok(!/applyPrefsWithUndo\('Auto-Tune', \{\}, prev\)/.test(autoTuneSrc));
});
