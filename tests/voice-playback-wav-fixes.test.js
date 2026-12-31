const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadDiagnostics() {
  return import(pathToFileURL(path.join(ROOT, 'src', 'utils', 'voiceAudioDiagnostics.mjs')).href);
}

test('P0: index.html strict CSP allows local blob: and mediastream: media playback without unsafe-eval', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const cspMatch = html.match(/http-equiv=["']Content-Security-Policy["'][^>]*content="([^"]+)"/i);
  assert.ok(cspMatch, 'index.html must define Content-Security-Policy');
  const csp = cspMatch[1];
  assert.match(csp, /media-src\s+[^;]*'self'[^;]*\bblob:[^;]*\bmediastream:/);
  assert.equal(/['"]unsafe-eval['"]/.test(csp), false);
});

test('P0: electron/main.js enables autoplay-policy for hidden host and rejects empty header-only WAV exports', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  assert.match(mainSrc, /appendSwitch\('autoplay-policy',\s*'no-user-gesture-required'\)/);
  assert.match(mainSrc, /buf\.length\s*<=\s*44/);
  assert.match(mainSrc, /dataChunkSize\s*<\s*960/);
  assert.match(mainSrc, /durationSec/);
});

test('P0: bytesToFloat32Array preserves float32 samples across ArrayBuffer, aligned Uint8Array, and sliced Buffer views', async () => {
  const { bytesToFloat32Array, encodeMonoWavPcm16 } = await loadDiagnostics();
  const src = new Float32Array([0.1, -0.25, 0.5, -0.75]);

  // Direct ArrayBuffer
  const fromAb = bytesToFloat32Array(src.buffer);
  assert.equal(fromAb.length, 4);
  assert.ok(Math.abs(fromAb[0] - 0.1) < 1e-6);
  assert.ok(Math.abs(fromAb[1] + 0.25) < 1e-6);

  // Uint8Array view (simulates Electron IPC Buffer serialization)
  const u8 = new Uint8Array(src.buffer);
  const fromU8 = bytesToFloat32Array(u8);
  assert.equal(fromU8.length, 4);
  assert.ok(Math.abs(fromU8[2] - 0.5) < 1e-6);
  assert.ok(Math.abs(fromU8[3] + 0.75) < 1e-6);

  // Sliced view with non-zero byteOffset (Node Buffer pool slice!)
  const padded = new Uint8Array(3 + u8.byteLength + 2);
  padded.set(u8, 3);
  const sliced = padded.subarray(3, 3 + u8.byteLength);
  const fromSliced = bytesToFloat32Array(sliced);
  assert.equal(fromSliced.length, 4);
  assert.ok(Math.abs(fromSliced[0] - 0.1) < 1e-6);
  assert.ok(Math.abs(fromSliced[3] + 0.75) < 1e-6);

  // Empty / misaligned / null inputs never throw
  assert.equal(bytesToFloat32Array(null).length, 0);
  assert.equal(bytesToFloat32Array(new Uint8Array(3)).length, 0);

  // Encoded WAV from decoded slice keeps exact duration & non-silent peak
  const wav = encodeMonoWavPcm16(fromSliced, 48000, 1.0);
  assert.equal(wav.byteLength, 44 + 4 * 2);
  const dv = new DataView(wav);
  assert.ok(Math.abs(dv.getInt16(44, true)) > 2000);
});

test('P1: voice-audio-host surfaces real addModule/suspend errors, aligns buffers, and sends wavePreview only when visible', () => {
  const hostSrc = fs.readFileSync(path.join(ROOT, 'public', 'voice-audio-host.js'), 'utf8');
  assert.match(hostSrc, /AudioContextSuspended/);
  assert.match(hostSrc, /RnnoiseWorkletError/);
  assert.match(hostSrc, /Lossless PCM capture worklet failed to load/);
  assert.match(hostSrc, /rawPeakDb/);
  assert.match(hostSrc, /rawPcm\.buffer\.slice\(rawPcm\.byteOffset,\s*rawPcm\.byteOffset\s*\+\s*rawPcm\.byteLength\)/);
  assert.match(hostSrc, /if\s*\(!wantMeters\)\s*return;[\s\S]*wavePreview/);
});

test('P1: RawVsCleanedPlayer, VirtualBridgeInstallerCard, Context, and live waveform wire all fixes cleanly', () => {
  const playerSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VirtualBridgeInstallerCard.jsx'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const opt = require('../electron/engines/voice-audio-optimizer');

  // RawVsCleanedPlayer: metadata preload, error handlers, no silent play().catch(() => {})
  assert.match(playerSrc, /preload="metadata"/);
  assert.match(playerSrc, /onError=/);
  assert.match(playerSrc, /playbackError/);
  assert.equal(/\.play\(\)\.catch\(\(\) => \{\}\)/.test(playerSrc), false);

  // Context: safe decoder, silent take warning, fail-safe timer cleanup, hostWavePreview
  assert.match(ctxSrc, /bytesToFloat32Array\(ev\.rawPcm\)/);
  assert.match(ctxSrc, /bytesToFloat32Array\(ev\.cleanPcm\)/);
  assert.match(ctxSrc, /recFailSafeTimerRef/);
  assert.match(ctxSrc, /enrollFailSafeTimerRef/);
  assert.match(ctxSrc, /hostWavePreview/);

  // Optimizer: VB-CABLE vs Voicemeeter disk detection split
  const companions = opt.detectInstalledAudioCompanions(
    { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)' },
    { existsSync: (p) => String(p).includes('VBCABLE_ControlPanel.exe') }
  );
  assert.equal(companions.vbCableInstalledOnDisk, true);
  assert.equal(companions.voicemeeterInstalledOnDisk, false);
  assert.equal(companions.vbCable, true);
  assert.match(bridgeSrc, /Restart PC to Activate/);

  // Panel mounts live SpectrogramTestBench in Step 1 consuming ref-backed hostSpectrogramRef
  const specSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'SpectrogramTestBench.jsx'), 'utf8');
  assert.match(panelSrc, /<SpectrogramTestBench \/>/);
  assert.match(specSrc, /hostSpectrogramRef/);
});
