'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

async function loadDiagnostics() {
  return import('../src/utils/voiceAudioDiagnostics.mjs');
}

test('M6: buildRedactedSupportBundle strictly redacts usernames, paths, tokens, emails, MACs, and IPs', async () => {
  const { buildRedactedSupportBundle, redactDiagnosticText } = await loadDiagnostics();

  const fakeGhToken = ['ghp', 'a'.repeat(28)].join('_');
  const fakeSkToken = ['sk', 'b'.repeat(22)].join('-');
  const fakeJwt = ['eyJhbGciOiJIUzI1NiJ9', 'abcdef'].join('.');
  const dirty = `ERR C:\\Users\\AliceSmith\\AppData\\Local\\foo /home/bob/bar ${fakeGhToken} ${fakeSkToken} Bearer ${fakeJwt} alice@example.com AA:BB:CC:DD:EE:FF 192.168.1.42`;
  const cleaned = redactDiagnosticText(dirty);
  assert.ok(!/AliceSmith/i.test(cleaned), `username leaked: ${cleaned}`);
  assert.ok(!/\/home\/bob/i.test(cleaned), `linux home leaked: ${cleaned}`);
  assert.ok(!/ghp_/i.test(cleaned), `ghp token leaked: ${cleaned}`);
  assert.ok(!/sk-abc/i.test(cleaned), `sk token leaked: ${cleaned}`);
  assert.ok(!/eyJhbGci/i.test(cleaned), `bearer token leaked: ${cleaned}`);
  assert.ok(!/alice@example\.com/i.test(cleaned), `email leaked: ${cleaned}`);
  assert.ok(!/AA:BB:CC:DD:EE:FF/i.test(cleaned), `MAC leaked: ${cleaned}`);
  assert.ok(!/192\.168\.1\.42/.test(cleaned), `IP leaked: ${cleaned}`);

  const bundle = buildRedactedSupportBundle({
    appVersion: '2.9.3',
    platform: 'Win32',
    gpuName: 'AMD Radeon RX 7800 XT',
    gpuBackend: 'AMD GPU Compute',
    liveRateHz: 48000,
    trackRateHz: 48000,
    micLabel: 'HyperX SoloCast',
    bridgeLabel: 'CABLE Input (VB-Audio Virtual Cable)',
    monitorLabel: 'Headphones (USB Audio)',
    isActive: true,
    bridgeStatus: 'active',
    listenMode: 'off',
    voicemeeterRunning: null,
    aecStatus: {
      ok: true,
      active: true,
      dualCapture: true,
      eventDriven: true,
      deviceName: 'Speakers (USB Audio)',
      commDeviceName: 'Headset (Bluetooth)',
      sampleRate: 48000,
      error: 'Opened C:\\Users\\SecretUser\\test.wav'
    },
    workletStats: {
      aecRefDb: -18.4,
      aecDelayMs: 22,
      aecEchoCutDb: -24.7,
      hfLeakCutDb: -12.3,
      aecDoubleTalk: false,
      underruns: 0,
      overruns: 1,
      driftPpm: 15
    },
    lastError: 'Failed for bob@corp.net at 10.0.0.9',
    leakRisks: [{ severity: 'warning', title: 'Stereo Mix enabled' }],
    prefs: {
      loopbackAecOn: true,
      loopbackAecMode: 'aggressive',
      zeroLeakMode: true,
      zeroLeakFloorDb: -60,
      hfLeakSuppress: true,
      noiseGateOn: true,
      gateThresholdDb: -48,
      gateFloorDb: -30,
      highPassHz: 80
    },
    renderDeviceCount: 3,
    inputDeviceCount: 2,
    outputDeviceCount: 4
  });

  const serialized = JSON.stringify(bundle);
  assert.equal(bundle.schema, 'skullneel-voice-support-v1');
  assert.equal(bundle.redacted, true);
  assert.equal(bundle.aec.dualCapture, true);
  assert.equal(bundle.aec.eventDriven, true);
  assert.equal(bundle.aec.refDb, -18.4);
  assert.equal(bundle.aec.delayMs, 22);
  assert.equal(bundle.aec.cutDb, -24.7);
  assert.equal(bundle.session.voicemeeterRunning, null);
  assert.ok(!/SecretUser/i.test(serialized));
  assert.ok(!/bob@corp\.net/i.test(serialized));
  assert.ok(!/10\.0\.0\.9/.test(serialized));
  assert.ok(/<USER_DIR>/.test(serialized));
});

test('M1-M3 & MED2: DiscordBridgeWizardModal uses StudioDialog, VB-CABLE primary, Copy Name & resets step', () => {
  const src = readText('src/components/discord/DiscordBridgeWizardModal.jsx');
  assert.match(src, /import StudioDialog from '\.\/StudioDialog'/);
  assert.match(src, /<StudioDialog[\s\S]*labelledBy="bridge-wizard-title"/);
  assert.match(src, /id="bridge-wizard-title"/);
  assert.ok(!/createPortal\(/.test(src), 'DiscordBridgeWizardModal should not use raw createPortal div dialog');
  assert.match(src, /Get VB-CABLE \(Recommended\)/);
  assert.match(src, /Optional: Install Voicemeeter/);
  assert.match(src, /expectedDevice/);
  assert.match(src, /Copy Name/);
  assert.match(src, /Voice Studio RNNoise \/ Echo Shield/);
  assert.match(src, /if \(isOpen\)[\s\S]*setStep\(0\)/);
});

test('M4, M5 & MED3: VirtualBridgeInstallerCard guards voicemeeterRunning===null, active reinstall & stale CTA', () => {
  const src = readText('src/components/discord/VirtualBridgeInstallerCard.jsx');
  assert.match(src, /voicemeeterRunning === null/);
  assert.match(src, /Checking status…/);
  assert.match(src, /disabled=\{isInstalling \|\| \(hasVoicemeeter && voicemeeterRunning === true\)\}/);
  assert.match(src, /needsRescanAfterInstall && !hasCable/);
});

test('M6-M8: DiscordReadinessValidatorCard has Copy Support Bundle, honest copyError & null Voicemeeter status', () => {
  const src = readText('src/components/discord/DiscordReadinessValidatorCard.jsx');
  assert.match(src, /Copy Support Bundle/);
  assert.match(src, /copyError/);
  assert.match(src, /Clipboard access blocked/);
  assert.match(src, /voicemeeterRunning === null/);
  assert.match(src, /Checking Voicemeeter process status…/);
});

test('C1: telemetry_native.cs has exponential backoff and plain-English Core Audio HRESULT diagnostics', () => {
  const cs = readText('electron/engines/telemetry_native.cs');
  assert.match(cs, /static string FormatAudioHResult/);
  assert.match(cs, /0x8889000Au/);
  assert.match(cs, /0x88890004u/);
  assert.match(cs, /0x88890017u/);
  assert.match(cs, /retryBackoffMs = Math\.Min\(2000, retryBackoffMs \* 2\)/);
});

test('C2, C3 & C7: host, validator, window & worklet wire plain-English errors and aec_reset_lag', () => {
  const host = readText('public/voice-audio-host.js');
  assert.match(host, /function formatUserMediaError/);
  assert.match(host, /NotReadableError/);
  assert.match(host, /NotFoundError/);
  assert.match(host, /NotAllowedError/);
  assert.match(host, /OverconstrainedError/);
  assert.match(host, /cmd\.type === 'aec_reset_lag'/);
  assert.match(host, /liveRateHz: ctx \? ctx\.sampleRate : null/);

  const worklet = readText('public/rnnoise-worklet.js');
  assert.match(worklet, /msg\.type === 'aec_reset_lag'/);
  assert.match(worklet, /_resetAecLag\(\)/);

  const validator = readText('electron/ipc-validator.js');
  assert.match(validator, /'aec_reset_lag'/);

  const win = readText('electron/voice-audio-window.js');
  assert.match(win, /lastAecEndpointKey/);
  assert.match(win, /type: 'aec_reset_lag'/);
});

test('C4, C5, C6 & H6: VoiceStudioContext refreshes renderDevices, tracks stale IDs & voice-audio-optimizer stays honest', () => {
  const ctx = readText('src/context/VoiceStudioContext.jsx');
  assert.match(ctx, /onDeviceChange = \(\) => \{\s*refreshDevices\(\);\s*refreshRenderDevices\(\);/);
  assert.match(ctx, /staleDeviceNotice/);
  assert.match(ctx, /copySupportBundle/);
  assert.match(ctx, /VB-CABLE is installed on disk/);
  assert.match(ctx, /Voicemeeter is not running — open Voicemeeter/);

  const voiceOpt = require('../electron/engines/voice-audio-optimizer');
  const amd = voiceOpt.buildVoiceCompanionGuidance({ name: 'AMD Radeon RX 6700 XT' }, {});
  assert.match(amd.options.find((o) => o.id === 'amd_noise_suppression').summary, /RNNoise WASM/);
  const intel = voiceOpt.buildVoiceCompanionGuidance({ name: 'Intel Iris Xe Graphics' }, {});
  assert.match(intel.options.find((o) => o.id === 'intel_ai_audio').summary, /RNNoise WASM/);
});

test('H1-H5, MED1 & MED4: floating pill, Krisp copy, hygiene clipboard, Dual Capture chip & Diagnostics bundle', () => {
  const pill = readText('src/components/discord/VoiceStudioFloatingPill.jsx');
  assert.match(pill, /max-w-\[calc\(100vw-2rem\)\]/);
  assert.match(pill, /aecRefSilent/);
  assert.match(pill, /<span>Cancel<\/span>/);

  const opt = readText('src/components/discord/DiscordOptimizerPanel.jsx');
  assert.match(opt, /Voice Studio RNNoise \/ Echo Shield/);

  const hygiene = readText('src/components/discord/WindowsAudioHygienePanel.jsx');
  assert.match(hygiene, /Clipboard access blocked/);

  const studio = readText('src/components/discord/VoiceInputStudioPanel.jsx');
  assert.match(studio, /Dual Capture:/);
  assert.match(studio, /diag-copy-support-bundle-btn/);
  assert.match(studio, /voice-setup-wizard-chip/);
  assert.match(studio, /staleDeviceNotice/);

  const guide = readText('src/components/AppGuideModal.jsx');
  assert.match(guide, /Copy Support Bundle/);
  assert.match(guide, /VB-CABLE-first/);
});
