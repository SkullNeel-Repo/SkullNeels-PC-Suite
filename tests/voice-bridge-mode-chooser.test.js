'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('resolveAutoVoiceRoute returns strictly detected availableBridgeModes and hasVendorGpuDriver', async () => {
  const { resolveAutoVoiceRoute } = await import('../src/utils/webGpuVoiceEngine.mjs');

  // 1. Clean rig: zero vendor GPU mics and zero virtual bridges
  const clean = resolveAutoVoiceRoute({
    inputDevices: [{ deviceId: 'mic1', label: 'HyperX SoloCast' }],
    outputDevices: [{ deviceId: 'spk1', label: 'Speakers (USB Audio)' }],
    rnnoiseActive: true
  });
  assert.deepEqual(clean.availableBridgeModes, []);
  assert.equal(clean.hasVendorGpuDriver, false);

  // 2. Rig with VB-CABLE only (no GPU mic driver)
  const vbOnly = resolveAutoVoiceRoute({
    inputDevices: [{ deviceId: 'mic1', label: 'HyperX SoloCast' }],
    outputDevices: [
      { deviceId: 'spk1', label: 'Speakers (USB Audio)' },
      { deviceId: 'cab1', label: 'CABLE Input (VB-Audio Virtual Cable)' }
    ],
    rnnoiseActive: true
  });
  assert.deepEqual(vbOnly.availableBridgeModes.map((m) => m.id), ['vb_cable']);
  assert.equal(vbOnly.hasVendorGpuDriver, false);

  // 3. Rig with NVIDIA Broadcast + VB-CABLE + Voicemeeter (no AMD or Intel)
  const multi = resolveAutoVoiceRoute({
    inputDevices: [
      { deviceId: 'mic1', label: 'HyperX SoloCast' },
      { deviceId: 'nv1', label: 'Microphone (NVIDIA Broadcast)' }
    ],
    outputDevices: [
      { deviceId: 'cab1', label: 'CABLE Input (VB-Audio Virtual Cable)' },
      { deviceId: 'vm1', label: 'Voicemeeter Input (VB-Audio Voicemeeter VAIO)' }
    ],
    rnnoiseActive: true
  });
  assert.deepEqual(multi.availableBridgeModes.map((m) => m.id), ['nvidia_broadcast', 'vb_cable', 'voicemeeter']);
  assert.equal(multi.hasVendorGpuDriver, true);

  // 4. Rig with AMD + Intel only
  const amdIntel = resolveAutoVoiceRoute({
    inputDevices: [
      { deviceId: 'amd1', label: 'AMD Streaming Audio Device' },
      { deviceId: 'in1', label: 'Intel Smart Sound Audio' }
    ],
    outputDevices: [{ deviceId: 'spk1', label: 'Speakers (Realtek)' }],
    rnnoiseActive: true
  });
  assert.deepEqual(amdIntel.availableBridgeModes.map((m) => m.id), ['amd_noise_suppression', 'intel_ai_audio']);
  assert.equal(amdIntel.hasVendorGpuDriver, true);
});

test('Bridge Mode Chooser and unavailable GPU Driver toggle are wired in Step 1, Wizard Step 0 & Context', () => {
  const ctx = readText('src/context/VoiceStudioContext.jsx');
  assert.match(ctx, /const selectBridgeMode = useCallback/);
  assert.match(ctx, /selectBridgeMode,/);

  const studio = readText('src/components/discord/VoiceInputStudioPanel.jsx');
  assert.match(studio, /aria-label="Detected bridge modes"/);
  assert.match(studio, /selectBridgeMode\?\.\(m\)/);
  assert.match(studio, /opt\.id !== 'gpu_driver' \|\| autoVoiceRoute\?\.hasVendorGpuDriver/);
  assert.equal(/\(N\/A\)/.test(studio), false, 'dead GPU Driver (N/A) toggle must stay hidden in calm UI');

  const wizard = readText('src/components/discord/DiscordBridgeWizardModal.jsx');
  assert.match(wizard, /aria-label="Detected bridge modes"/);
  assert.match(wizard, /selectBridgeMode\?\.\(m\)/);
  assert.match(wizard, /showInstallChoices/);
  assert.match(wizard, /Get VB-CABLE \(Recommended\)/);
  assert.match(wizard, /Optional: Install Voicemeeter/);
  assert.match(wizard, /Add Virtual Cable/);
});
