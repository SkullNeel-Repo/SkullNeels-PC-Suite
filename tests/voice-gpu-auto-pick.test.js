const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');

async function loadEngine() {
  return import(pathToFileURL(path.join(ROOT, 'src', 'utils', 'webGpuVoiceEngine.mjs')).href);
}

test('resolveAutoPickVendorMic prioritizes NVIDIA Broadcast -> AMD and auto-switches when launched mid-session', async () => {
  const { sortInputDevicesByPriority, resolveAutoPickVendorMic } = await loadEngine();

  const usbOnly = sortInputDevicesByPriority([
    { deviceId: 'usb1', kind: 'audioinput', label: 'Microphone (USB Audio) (001f:0b21)' }
  ]);
  const r1 = resolveAutoPickVendorMic({
    prioritizedMics: usbOnly,
    seenVendorMicIds: new Set(),
    manualMicOverride: false,
    selectedDeviceId: 'usb1'
  });
  assert.equal(r1.pick, null);
  assert.equal(r1.currentVendorIds.size, 0);

  // Mid-session: NVIDIA Broadcast newly appears while user had manualMicOverride=true on USB mic
  const withNvAndAmd = sortInputDevicesByPriority([
    { deviceId: 'usb1', kind: 'audioinput', label: 'Microphone (USB Audio) (001f:0b21)' },
    { deviceId: 'amd1', kind: 'audioinput', label: 'AMD Streaming Audio Device' },
    { deviceId: 'nv1', kind: 'audioinput', label: 'Microphone (NVIDIA Broadcast)' }
  ]);
  const r2 = resolveAutoPickVendorMic({
    prioritizedMics: withNvAndAmd,
    seenVendorMicIds: r1.currentVendorIds,
    manualMicOverride: true,
    selectedDeviceId: 'usb1'
  });
  assert.equal(r2.pick?.deviceId, 'nv1', 'must auto-pick NVIDIA Broadcast over AMD and USB even when stale override was true');
  assert.equal(r2.clearOverride, true);
  assert.equal(r2.newlyAppeared, true);

  // User explicitly switches back to USB mic in-session while Broadcast was already seen -> respect manual choice
  const r3 = resolveAutoPickVendorMic({
    prioritizedMics: withNvAndAmd,
    seenVendorMicIds: r2.currentVendorIds,
    manualMicOverride: true,
    selectedDeviceId: 'usb1'
  });
  assert.equal(r3.pick, null, 'must respect explicit in-session manual USB choice when Broadcast was already present');
  assert.equal(r3.newlyAppeared, false);

  // AMD Noise Suppression newly appears mid-session without NVIDIA -> auto-picks AMD
  const withAmdOnly = sortInputDevicesByPriority([
    { deviceId: 'usb1', kind: 'audioinput', label: 'Microphone (USB Audio) (001f:0b21)' },
    { deviceId: 'amd1', kind: 'audioinput', label: 'AMD Streaming Audio Device' }
  ]);
  const r4 = resolveAutoPickVendorMic({
    prioritizedMics: withAmdOnly,
    seenVendorMicIds: new Set(),
    manualMicOverride: true,
    selectedDeviceId: 'usb1'
  });
  assert.equal(r4.pick?.deviceId, 'amd1');
  assert.equal(r4.clearOverride, true);
});

test('VoiceStudioContext wires mid-session devicechange settle scan + focus re-scan and VoiceInputStudioPanel never fakes GPU denoising', () => {
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');

  assert.match(ctxSrc, /resolveAutoPickVendorMic\(/);
  assert.match(ctxSrc, /window\.addEventListener\('focus', onFocusOrVisible\)/);
  assert.match(ctxSrc, /document\.addEventListener\('visibilitychange', onFocusOrVisible\)/);
  assert.match(ctxSrc, /deviceSettleTimerRef\.current = window\.setTimeout/);
  assert.match(ctxSrc, /if \(target\.kind === 'gpu_vendor'\) \{[\s\S]*manualMicOverride: false/);
  assert.match(panelSrc, /const gpuDenoiseActive = Boolean\(autoVoiceRoute\?\.gpuComputeActive\);/);
  assert.match(panelSrc, /gpuDenoiseActive \?/);
  assert.doesNotMatch(panelSrc, /\{engine\?\.gpuOffloadActive \? \(\s*<span[^>]*>\s*GPU Driver Handling Denoising/);
});
