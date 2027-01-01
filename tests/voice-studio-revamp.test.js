const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { CHANNEL_VALIDATORS } = require('../electron/ipc-validator');

async function loadDspMath() {
  const modPath = path.join(__dirname, '..', 'src', 'utils', 'voiceDspMath.mjs');
  return import(pathToFileURL(modPath).href);
}

test('resolveProcessingEngine strictly reports official GPU vendor drivers with zero CPU fallback', async () => {
  const { resolveProcessingEngine } = await loadDspMath();

  // RTX with NVIDIA Broadcast selected -> NVIDIA Tensor Active
  const rtxReady = resolveProcessingEngine({
    hasTensorCoreGpu: true,
    installedOptions: [{ id: 'nvidia_broadcast', installed: true }],
    inputDevices: [{ deviceId: 'nv1', label: 'Microphone (NVIDIA Broadcast)' }],
    selectedDeviceId: 'nv1'
  });
  assert.equal(rtxReady.mode, 'gpu_hardware');
  assert.equal(rtxReady.gpuOffloadActive, true);
  assert.equal(rtxReady.useCpuRnnoise, false);
  assert.equal(rtxReady.shortLabel, 'NVIDIA Tensor Active');

  // AMD RX with AMD Noise Suppression detected -> GPU offload active + suggested device
  const amdReady = resolveProcessingEngine({
    hasAmdRx: true,
    installedOptions: [{ id: 'amd_noise_suppression', installed: true }],
    inputDevices: [{ deviceId: 'amd1', label: 'AMD Streaming Audio Device' }],
    selectedDeviceId: ''
  });
  assert.equal(amdReady.mode, 'gpu_hardware');
  assert.equal(amdReady.gpuOffloadActive, true);
  assert.equal(amdReady.useCpuRnnoise, false);
  assert.equal(amdReady.shortLabel, 'GPU Mic Ready');
  assert.equal(amdReady.suggestedDeviceId, 'amd1');

  // Intel GPU audio driver detected -> Intel GPU Active
  const intelActive = resolveProcessingEngine({
    hasIntelGpu: true,
    installedOptions: [{ id: 'intel_ai_audio', installed: true }],
    inputDevices: [{ deviceId: 'in1', label: 'Intel OpenVINO Audio Mic' }],
    selectedDeviceId: 'in1'
  });
  assert.equal(intelActive.mode, 'gpu_hardware');
  assert.equal(intelActive.shortLabel, 'Intel GPU Active');
  assert.equal(intelActive.useCpuRnnoise, false);

  // RTX without Broadcast installed -> honest GPU Driver Ready, zero CPU fallback
  const rtxMissing = resolveProcessingEngine({
    hasTensorCoreGpu: true,
    installedOptions: [{ id: 'nvidia_broadcast', installed: false }]
  });
  assert.equal(rtxMissing.mode, 'gpu_driver_ready');
  assert.equal(rtxMissing.shortLabel, 'GPU Driver Ready');
  assert.equal(rtxMissing.useCpuRnnoise, false);
  assert.equal(rtxMissing.gpuOffloadActive, false);

  // Integrated / unknown GPU with no vendor mic driver -> honest No GPU Mic Driver
  const none = resolveProcessingEngine({
    gpuName: 'Intel Iris Xe Graphics'
  });
  assert.equal(none.mode, 'no_gpu_mic_driver');
  assert.equal(none.shortLabel, 'No GPU Mic Driver');
  assert.equal(none.useCpuRnnoise, false);
  assert.equal(none.gpuOffloadActive, false);
});

test('computeTwoStepCalibration calculates valid gate threshold, gain trim, and Discord sensitivity dB', async () => {
  const { computeTwoStepCalibration } = await loadDspMath();

  const quiet = Array.from({ length: 20 }, () => -60);
  const speech = Array.from({ length: 20 }, () => -20);
  const res = computeTwoStepCalibration(quiet, speech);
  assert.equal(res.noiseFloorDb, -60);
  assert.equal(res.speechPeakDb, -20);
  assert.ok(res.recommendedGateDb > -60 && res.recommendedGateDb < -20);
  assert.equal(res.recommendedGainDb, 8); // target -12 dBFS from -20 dBFS
  assert.equal(res.discordSensitivityDb, res.recommendedGateDb);
});

test('sanitizeVoicePrefs clamps out-of-range values and preserves defaults', async () => {
  const { sanitizeVoicePrefs, dbToGain, isVirtualCableLabel } = await loadDspMath();

  const sanitized = sanitizeVoicePrefs({
    presetId: 'nonexistent',
    enginePref: 'bogus',
    inputGainDb: 99,
    eqLowDb: -40,
    deEsserDb: 12,
    gateThresholdDb: -120,
    rnnoiseStrength: 4.5,
    vizMode: 'invalid'
  });

  assert.equal(sanitized.presetId, 'original');
  assert.equal(sanitized.enginePref, 'auto');
  assert.equal(sanitized.engineMode, 'auto');
  assert.equal(sanitized.inputGainDb, 18);
  assert.equal(sanitized.eqLowDb, -12);
  assert.equal(sanitized.deEsserDb, 0);
  assert.equal(sanitized.gateThresholdDb, -75);
  assert.equal(sanitized.rnnoiseStrength, 1);
  assert.equal(sanitized.vizMode, 'waveform');

  assert.ok(Math.abs(dbToGain(0) - 1) < 0.001);
  assert.ok(Math.abs(dbToGain(6) - 1.995) < 0.02);
  assert.equal(isVirtualCableLabel('CABLE Input (VB-Audio Virtual Cable)'), true);
  assert.equal(isVirtualCableLabel('Speakers (Realtek Audio)'), false);
});

test('RNNoise WASM bundle, AudioWorklet processor, and strict CSP are properly configured', () => {
  const root = path.join(__dirname, '..');
  const wasmPath = path.join(root, 'public', 'rnnoise.wasm');
  const workletPath = path.join(root, 'public', 'rnnoise-worklet.js');
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

  assert.equal(fs.existsSync(wasmPath), true, 'public/rnnoise.wasm must exist');
  assert.ok(fs.statSync(wasmPath).size > 50000, 'rnnoise.wasm must be a valid binary');
  assert.equal(fs.existsSync(workletPath), true, 'public/rnnoise-worklet.js must exist');

  const workletSrc = fs.readFileSync(workletPath, 'utf8');
  assert.match(workletSrc, /registerProcessor\('rnnoise-worklet'/);

  // Strict CSP: allows wasm-unsafe-eval for RNNoise WASM, strictly forbids JS unsafe-eval
  assert.match(indexHtml, /'wasm-unsafe-eval'/);
  assert.equal(/'unsafe-eval'/.test(indexHtml), false, 'JS unsafe-eval must never be present in CSP');
});

test('audio:setStudioActive IPC validator and Electron tray hibernation guard keep mainWindow throttled via hidden audio host', () => {
  assert.equal(CHANNEL_VALIDATORS['audio:setStudioActive']([true]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:setStudioActive']([false]).valid, true);

  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
  const hostSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'voice-audio-window.js'), 'utf8');
  assert.match(mainSrc, /backgroundThrottling:\s*true/, 'mainWindow must keep backgroundThrottling: true always');
  assert.equal(/mainWindow\.webContents\.setBackgroundThrottling\(/.test(mainSrc), false, 'mainWindow must NEVER disable backgroundThrottling');
  assert.match(mainSrc, /audioIsolated = Boolean\(voiceAudioHost\?\.isHostAlive\?\.\(\)\)/, 'Tray hibernation must allow mainWindow to sleep while hidden audio host stays alive');
  assert.match(hostSrc, /contextIsolation:\s*true/);
  assert.match(hostSrc, /nodeIntegration:\s*false/);
  assert.match(hostSrc, /sandbox:\s*true/);
});

test('rnnoise-worklet uses power-of-2 bitmask ring buffers, dryFrame scratchpad, frame-aligned overrun drop, and latency profiles', () => {
  const workletSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'rnnoise-worklet.js'), 'utf8');
  assert.match(workletSrc, /const BUF_SIZE = 8192;/);
  assert.match(workletSrc, /const BUF_MASK = BUF_SIZE - 1;/);
  assert.match(workletSrc, /this\.dryFrame = new Float32Array\(FRAME_SIZE\)/);
  assert.match(workletSrc, /this\.u8View\.copyWithin/);
  assert.equal(/% bufLen/.test(workletSrc), false, 'Hot audio loops must use & BUF_MASK instead of % bufLen modulo');
  assert.match(workletSrc, /ultra_low:/);
  assert.match(workletSrc, /balanced:/);
  assert.match(workletSrc, /safe_burst:/);
  assert.match(workletSrc, /type: 'stats'/);
  assert.match(workletSrc, /this\.underruns/);
  assert.match(workletSrc, /this\.overruns/);
});

test('classifyGpuHardware and resolveProcessingEngine detect discrete GPUs (CUDA/AMD/DirectML/Vulkan) and sanitize latency profiles', async () => {
  const voiceAudio = require('../electron/engines/voice-audio-optimizer');
  const { resolveProcessingEngine, sanitizeVoicePrefs } = await loadDspMath();

  const rtx = voiceAudio.classifyGpuHardware({ name: 'NVIDIA GeForce RTX 4080' });
  assert.equal(rtx.isDiscreteGpu, true);
  assert.equal(rtx.preferredBackend, 'cuda_tensor');

  const gtx = voiceAudio.classifyGpuHardware({ name: 'NVIDIA GeForce GTX 1660 Ti' });
  assert.equal(gtx.isDiscreteGpu, true);
  assert.equal(gtx.preferredBackend, 'directml_vulkan');

  const amd = voiceAudio.classifyGpuHardware({ name: 'AMD Radeon RX 7800 XT' });
  assert.equal(amd.isDiscreteGpu, true);
  assert.equal(amd.preferredBackend, 'amd_compute');

  const arc = voiceAudio.classifyGpuHardware({ name: 'Intel Arc A770 Graphics' });
  assert.equal(arc.isDiscreteGpu, true);
  assert.equal(arc.preferredBackend, 'intel_gpu');

  const igpu = voiceAudio.classifyGpuHardware({ name: 'Intel UHD Graphics 770' });
  assert.equal(igpu.isDiscreteGpu, false);
  assert.equal(igpu.preferredBackend, 'intel_gpu');

  const webGpuDiscrete = resolveProcessingEngine({
    webGpuAdapter: { available: true, isFallback: false, label: 'vulkan discrete' }
  });
  assert.equal(webGpuDiscrete.isDiscreteGpu, true);
  assert.equal(webGpuDiscrete.computeBackend, 'directml_vulkan');
  assert.equal(webGpuDiscrete.useCpuRnnoise, false);
  assert.equal(webGpuDiscrete.shortLabel, 'GPU Driver Ready');

  assert.equal(sanitizeVoicePrefs({ latencyProfile: 'ultra_low' }).latencyProfile, 'ultra_low');
  assert.equal(sanitizeVoicePrefs({ latencyProfile: 'safe_burst' }).latencyProfile, 'safe_burst');
  assert.equal(sanitizeVoicePrefs({ latencyProfile: 'invalid' }).latencyProfile, 'balanced');
});

test('custom presets sanitize cleanly, support rename/lookup IDs, and reject malformed entries', async () => {
  const { createCustomPreset, sanitizeCustomPresets, sanitizeVoicePrefs, sanitizePresetName } = await loadDspMath();

  const p1 = createCustomPreset('  Late   Night  Stream  ', {
    rnnoiseStrength: 0.9,
    inputGainDb: 3.5,
    eqLowDb: 1.5,
    eqMidDb: 2.0,
    eqHighDb: 1.0,
    deEsserDb: -5,
    gateThresholdDb: -45
  }, 'night1');

  assert.equal(p1.id, 'custom:night1');
  assert.equal(p1.label, 'Late Night Stream');
  assert.equal(p1.inputGainDb, 3.5);
  assert.equal(sanitizeVoicePrefs({ presetId: p1.id }).presetId, p1.id);
  assert.equal(sanitizePresetName('   ', 'Fallback'), 'Fallback');

  const cleaned = sanitizeCustomPresets([
    p1,
    p1, // duplicate rejected
    { id: 'bad_id', label: 'Nope' },
    null
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].id, 'custom:night1');
});

test('matchReconnectMic finds unplugged USB mic by deviceId or rotated label, and checkSampleRateMismatch flags non-48 kHz rates', async () => {
  const { matchReconnectMic, checkSampleRateMismatch } = await loadDspMath();

  const devices = [
    { deviceId: 'new-usb-id', label: 'HyperX QuadCast S (USB Audio)' },
    { deviceId: 'cam-id', label: 'Webcam Mic' }
  ];
  assert.equal(matchReconnectMic(devices, 'new-usb-id', '')?.label, 'HyperX QuadCast S (USB Audio)');
  assert.equal(matchReconnectMic(devices, 'old-usb-id', '  hyperx  quadcast s (usb audio) ')?.deviceId, 'new-usb-id');
  assert.equal(matchReconnectMic(devices, 'missing', 'Blue Yeti'), null);

  assert.equal(checkSampleRateMismatch({ contextRateHz: 48000, trackRateHz: 48000, windowsDefaultRateHz: 48000 }).mismatch, false);
  const warn44 = checkSampleRateMismatch({ contextRateHz: 48000, trackRateHz: 44100 });
  assert.equal(warn44.mismatch, true);
  assert.equal(warn44.actualHz, 44100);
  assert.match(warn44.title, /44\.1 kHz/);
  const warnWin = checkSampleRateMismatch({ contextRateHz: 48000, trackRateHz: 48000, windowsDefaultRateHz: 16000 });
  assert.equal(warnWin.mismatch, true);
  assert.match(warnWin.title, /16 kHz/);
});

test('exportPresetsJson and parseImportedPresetsJson handle round-trip, duplicates, invalid files, and max-12 cap', async () => {
  const { createCustomPreset, exportPresetsJson, parseImportedPresetsJson, sanitizeVoicePrefs } = await loadDspMath();

  // Verify new preference defaults & sanitization
  const defaults = sanitizeVoicePrefs({});
  assert.equal(defaults.rnnoiseOn, true);
  assert.equal(defaults.autoLevelOn, false);
  assert.equal(defaults.inputGainDb, 0);
  assert.equal(defaults.eqLowDb, 0);
  assert.equal(defaults.bridgeAutoOn, true);
  assert.equal(defaults.hotkeysEnabled, true);
  assert.equal(defaults.autoStartBridge, false);

  const p1 = createCustomPreset('Stream Mic', { eqMidDb: 3.0, autoLevelOn: true, inputGainDb: 2.5 }, 's1');
  const json = exportPresetsJson([p1]);
  assert.match(json, /skullneel-voice-presets/);

  // Invalid files rejected cleanly
  assert.equal(parseImportedPresetsJson('', []).ok, false);
  assert.equal(parseImportedPresetsJson('{bad json', []).ok, false);
  assert.equal(parseImportedPresetsJson('{"presets":[]}', []).ok, false);

  // Importing matching label auto-suffixes cleanly without duplicating IDs
  const merged = parseImportedPresetsJson(json, [p1]);
  assert.equal(merged.ok, true);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.presets.length, 2);
  assert.equal(merged.presets[1].label, 'Stream Mic (2)');
  assert.notEqual(merged.presets[1].id, p1.id);

  // Cap at 12 custom presets
  const full = Array.from({ length: 12 }, (_, idx) => createCustomPreset(`P${idx}`, {}, `cap${idx}`));
  const blocked = parseImportedPresetsJson(json, full);
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /limit reached/i);
});

test('audio:setHotkeys validator and main.js dynamic globalShortcut registration stay strictly scoped to active studio', () => {
  assert.equal(CHANNEL_VALIDATORS['audio:setHotkeys']([true]).valid, true);
  assert.equal(CHANNEL_VALIDATORS['audio:setHotkeys']([false]).valid, true);

  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
  assert.match(mainSrc, /CommandOrControl\+Shift\+M/);
  assert.match(mainSrc, /CommandOrControl\+Shift\+B/);
  assert.match(mainSrc, /ipcMain\.handle\('audio:setHotkeys'/);
  assert.match(mainSrc, /if \(!voiceStudioActive \|\| !voiceHotkeysEnabled \|\| isQuitting\) return \[\];/);
});

test('resolveAutoVoiceRoute enforces NVIDIA Broadcast -> AMD Noise Suppression -> RNNoise WASM -> Transparent priority', async () => {
  const modPath = path.join(__dirname, '..', 'src', 'utils', 'webGpuVoiceEngine.mjs');
  const {
    resolveAutoVoiceRoute,
    sortInputDevicesByPriority,
    computeAutoStudioStages,
    clampManualGainDb,
    applyManualGainSoftKnee,
    ENGINE_MODE_OPTIONS,
    VOICEMEETER_WINGET_ID,
    VB_CABLE_OFFICIAL_URL
  } = await import(pathToFileURL(modPath).href);

  const devices = [
    { deviceId: 'hw1', label: 'HyperX QuadCast S' },
    { deviceId: 'amd1', label: 'AMD Streaming Audio Device' },
    { deviceId: 'nv1', label: 'Microphone (NVIDIA Broadcast)' }
  ];
  const sorted = sortInputDevicesByPriority(devices);
  assert.deepEqual(sorted.map((d) => d.deviceId), ['nv1', 'amd1', 'hw1']);

  // Priority 1: NVIDIA Broadcast wins over AMD and hardware mic
  const r1 = resolveAutoVoiceRoute({ inputDevices: devices, rnnoiseActive: true });
  assert.equal(r1.routeId, 'nvidia_broadcast');
  assert.equal(r1.autoPickedDeviceId, 'nv1');
  assert.equal(r1.needsVirtualBridge, false);
  assert.equal(r1.gpuComputeActive, true);
  assert.equal(r1.shortLabel, 'GPU Vendor Driver');

  // Priority 2: AMD Noise Suppression wins when NVIDIA Broadcast absent
  const r2 = resolveAutoVoiceRoute({
    inputDevices: [devices[0], devices[1]],
    rnnoiseActive: true
  });
  assert.equal(r2.routeId, 'amd_noise_suppression');
  assert.equal(r2.autoPickedDeviceId, 'amd1');
  assert.equal(r2.needsVirtualBridge, false);

  // Priority 3a: Hardware mic + RNNoise WASM + missing bridge -> prompts for VB-CABLE / Voicemeeter
  const r3a = resolveAutoVoiceRoute({
    inputDevices: [devices[0]],
    outputDevices: [{ deviceId: 'spk1', label: 'Speakers (Realtek Audio)' }],
    selectedDeviceId: 'hw1',
    rnnoiseActive: true
  });
  assert.equal(r3a.routeId, 'rnnoise_needs_bridge');
  assert.equal(r3a.needsVirtualBridge, true);
  assert.equal(r3a.gpuComputeActive, false);
  assert.equal(r3a.shortLabel, 'RNNoise WASM');

  // Priority 3b: Hardware mic + RNNoise WASM + virtual cable -> bridge ready
  const r3b = resolveAutoVoiceRoute({
    inputDevices: [devices[0]],
    outputDevices: [{ deviceId: 'cab1', label: 'CABLE Input (VB-Audio Virtual Cable)' }],
    selectedDeviceId: 'hw1',
    rnnoiseActive: true
  });
  assert.equal(r3b.routeId, 'rnnoise_bridge_ready');
  assert.equal(r3b.needsVirtualBridge, false);
  assert.match(r3b.discordInputDevice, /CABLE Output/i);

  // Priority 4: No vendor mic & denoiser off -> honest Transparent DSP
  const r4 = resolveAutoVoiceRoute({
    inputDevices: [devices[0]],
    selectedDeviceId: 'hw1',
    rnnoiseActive: false
  });
  assert.equal(r4.routeId, 'transparent_dsp');
  assert.equal(r4.shortLabel, 'Transparent DSP');
  assert.equal(r4.gpuComputeActive, false);

  // Explicit engineMode options override auto-pick cleanly
  assert.deepEqual(ENGINE_MODE_OPTIONS.map((o) => o.id), ['auto', 'rnnoise_wasm', 'gpu_driver', 'transparent']);
  const forcedTrans = resolveAutoVoiceRoute({ inputDevices: devices, engineMode: 'transparent' });
  assert.equal(forcedTrans.routeId, 'transparent_dsp');
  const forcedGpuMissing = resolveAutoVoiceRoute({ inputDevices: [devices[0]], engineMode: 'gpu_driver' });
  assert.equal(forcedGpuMissing.routeId, 'gpu_driver_missing');

  // Auto-stages reflect real active RNNoise / Auto Hum Guard / Echo Cancel state cleanly
  const stages = computeAutoStudioStages({
    isActive: true,
    bypassAll: false,
    route: r3b,
    rnnoiseActive: true,
    humDetectedHz: [60],
    leakCancelMode: 'aec',
    autoLevelOn: true,
    toneGuardOn: true,
    bridgeActive: true
  });
  assert.equal(stages.length, 6);
  assert.ok(stages.every((s) => s.state === 'active'));

  // Single manual Gain clamps to [-12, +18] dB and soft-knee limits <= -0.5 dBFS
  assert.equal(clampManualGainDb(-99), -12);
  assert.equal(clampManualGainDb(99), 18);
  assert.ok(Math.abs(applyManualGainSoftKnee(0.8, 18)) <= 0.945);

  assert.equal(VOICEMEETER_WINGET_ID, 'VB-Audio.Voicemeeter');
  assert.equal(VB_CABLE_OFFICIAL_URL, 'https://vb-audio.com/Cable/');

  const catalog = require('../electron/engines/appstore-catalog.json');
  const vmEntry = catalog.apps.find((a) => a.id === 'voicemeeter');
  assert.ok(vmEntry, 'voicemeeter must exist in appstore-catalog.json');
  assert.equal(vmEntry.wingetId, 'VB-Audio.Voicemeeter');
});

test('VoiceInputStudioPanel integrates VirtualBridgeInstallerCard and RawVsCleanedPlayer cleanly', () => {
  const root = path.join(__dirname, '..');
  const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const bridgeCardSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VirtualBridgeInstallerCard.jsx'), 'utf8');
  const playerSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');

  assert.match(panelSrc, /<RawVsCleanedPlayer\s*\/>/);
  assert.match(panelSrc, /<VirtualBridgeInstallerCard/);
  assert.match(bridgeCardSrc, /installVoicemeeterBridge/);
  assert.match(bridgeCardSrc, /openVbCableUrl/);
  assert.match(bridgeCardSrc, /VB-Audio\.Voicemeeter/);
  assert.match(playerSrc, /recordSideBySideSample/);
  assert.match(playerSrc, /handleInstantFlip/);
  assert.match(playerSrc, /clearComparisonSamples/);
});

test('validateDiscordVoiceReadiness and computeGpuComputeTelemetry produce honest accurate statuses with zero fake values', async () => {
  const modPath = path.join(__dirname, '..', 'src', 'utils', 'webGpuVoiceEngine.mjs');
  const { validateDiscordVoiceReadiness, computeGpuComputeTelemetry } = await import(pathToFileURL(modPath).href);

  // Ready state with NVIDIA Broadcast + confirmed binding + HW accel on + OpenH264 off
  const ready = validateDiscordVoiceReadiness({
    discordScan: {
      channels: [{
        id: 'stable',
        label: 'Discord Stable',
        running: true,
        settings: [
          { key: 'hardware_acceleration', currentValue: true },
          { key: 'openh264_enabled', currentValue: false }
        ]
      }]
    },
    audioStatus: { micPrivacy: { status: 'allow' } },
    autoVoiceRoute: {
      routeId: 'nvidia_broadcast',
      discordInputDevice: 'Microphone (NVIDIA Broadcast)',
      needsVirtualBridge: false
    },
    inputDevices: [{ deviceId: 'nv1', label: 'Microphone (NVIDIA Broadcast)' }],
    outputDevices: [],
    prefs: { webrtcNs: false },
    bridgeStatus: 'idle',
    sampleRateWarning: null,
    confirmedDiscordMic: 'Microphone (NVIDIA Broadcast)'
  });
  assert.equal(ready.overall, 'ready');
  assert.equal(ready.passedCount, 5);
  assert.equal(ready.isConfirmed, true);

  // Unconfirmed binding with missing bridge flags needs_fix honestly
  const needsFix = validateDiscordVoiceReadiness({
    discordScan: { channels: [{ id: 'stable', label: 'Discord Stable', running: false, settings: [{ key: 'openh264_enabled', currentValue: true }] }] },
    audioStatus: { micPrivacy: { status: 'deny' } },
    autoVoiceRoute: { routeId: 'webgpu_needs_bridge', discordInputDevice: 'Voicemeeter Out', needsVirtualBridge: true },
    inputDevices: [{ deviceId: 'hw1', label: 'USB Mic' }],
    outputDevices: [],
    prefs: { webrtcNs: true },
    confirmedDiscordMic: ''
  });
  assert.equal(needsFix.overall, 'needs_fix');
  assert.equal(needsFix.checks.find((c) => c.id === 'discord_input_binding').status, 'verify');
  assert.equal(needsFix.checks.find((c) => c.id === 'discord_gpu_settings').status, 'warn');
  assert.equal(needsFix.checks.find((c) => c.id === 'audio_hygiene').status, 'warn');

  // Honest live telemetry reports ONLY the active live engine (zero fake WebGPU shader claims)
  const rnnoiseLive = computeGpuComputeTelemetry({
    isActive: true,
    bypassAll: false,
    route: { routeId: 'rnnoise_bridge_ready', activeEngine: 'rnnoise_wasm' },
    rnnoiseActive: true,
    workletBudgetPct: 12.5,
    workletAvgUs: 330,
    systemGpuUsage: 22
  });
  assert.equal(rnnoiseLive.engineLabel, 'RNNoise + AEC');
  assert.equal(rnnoiseLive.meterPct, 13);
  assert.equal(rnnoiseLive.tone, 'emerald');
  assert.match(rnnoiseLive.readout, /12\.5% thread/);

  const nvDriver = computeGpuComputeTelemetry({
    isActive: true,
    bypassAll: false,
    route: { routeId: 'nvidia_broadcast', label: 'GPU Vendor Driver · NVIDIA Broadcast' },
    rnnoiseActive: false,
    systemGpuUsage: 31
  });
  assert.equal(nvDriver.engineLabel, 'GPU Vendor Driver');
  assert.equal(nvDriver.meterPct, 31);
  assert.equal(nvDriver.readout, '31% GPU');

  const unavail = computeGpuComputeTelemetry({
    isActive: true,
    bypassAll: false,
    route: { routeId: 'transparent_dsp' },
    rnnoiseActive: false,
    systemGpuUsage: null
  });
  assert.equal(unavail.engineLabel, 'Transparent DSP');
  assert.equal(unavail.meterPct, 0);
  assert.equal(unavail.readout, 'Pass-Through');

  const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  assert.match(panelSrc, /<DiscordReadinessValidatorCard\s*\/>/);
  assert.match(panelSrc, /role="meter"/);
  assert.match(panelSrc, /audioHostCpuPct/);
});

test('VirtualBridgeInstallerCard separates Voicemeeter vs VB-CABLE detection, handles reboot/rescan, and uses GPU scaleX', () => {
  const cardSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VirtualBridgeInstallerCard.jsx'), 'utf8');
  assert.match(cardSrc, /hasVoicemeeter/);
  assert.match(cardSrc, /hasVbCable/);
  assert.match(cardSrc, /needsRescanAfterInstall/);
  assert.match(cardSrc, /Reboot \/ Re-Scan/);
  assert.match(cardSrc, /scaleX\(/);
  assert.equal(/width:\s*`\$\{bridgeInstallPct\}%`/.test(cardSrc), false, 'progress bar must use GPU scaleX instead of width');
  assert.match(cardSrc, /AlertTriangle/);
});

test('Electron main registers audio-only permission handlers and VoiceStudioContext unlocks empty device labels cleanly', () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  assert.match(mainSrc, /setPermissionCheckHandler/);
  assert.match(mainSrc, /setPermissionRequestHandler/);
  assert.match(mainSrc, /isAudioOnlyMedia/);
  assert.match(mainSrc, /mediaType === 'video'\) return false/);
  assert.match(mainSrc, /mediaTypes\.includes\('video'\)\) return false/);
  assert.match(mainSrc, /audioCapture/);
  assert.match(ctxSrc, /labelUnlockAttemptedRef/);
  assert.match(ctxSrc, /missingLabels/);
  assert.match(ctxSrc, /getUserMedia\(\{ audio: true \}\)/);
  assert.match(ctxSrc, /probeStream\.getTracks\(\)\.forEach/);
});

test('VoiceStudioWalkthrough stays clean and VoiceInputStudioPanel uses calm NVIDIA Broadcast-style layout', () => {
  const walkthroughSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceStudioWalkthrough.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');

  assert.equal(/<VoiceStudioWalkthrough/.test(panelSrc), false, 'duplicate walkthrough bar removed in calm v2.9.7 UI');
  assert.match(panelSrc, /Noise removal/);
  assert.match(panelSrc, /Echo &amp; leak shield/);
  assert.match(panelSrc, /Studio voice/);
  assert.match(walkthroughSrc, /Choose Mic/);
  assert.match(walkthroughSrc, /Voice Bridge/);
  assert.match(walkthroughSrc, /Noise Removal/);
  assert.match(walkthroughSrc, /Link Discord/);
  assert.match(walkthroughSrc, /refreshDevices\(\{ unlockLabels: true \}\)/);
  const playerSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'RawVsCleanedPlayer.jsx'), 'utf8');
  assert.match(walkthroughSrc, /Start Auto Studio/);
  assert.equal(/setListenMode/.test(walkthroughSrc), false, 'Duplicate monitor toggle must stay out of VoiceStudioWalkthrough');
  assert.match(playerSrc, /setListenMode/);
  assert.equal(/toggleBypassAll/.test(walkthroughSrc), false, 'Duplicate bypass toggle must stay out of VoiceStudioWalkthrough');
  assert.match(walkthroughSrc, /validateDiscordVoice/);
  assert.match(walkthroughSrc, /scaleX\(/);
  assert.match(walkthroughSrc, /Show Guide/);
  assert.match(walkthroughSrc, /Hide Guide/);
  assert.equal(/https?:\/\//.test(walkthroughSrc), false, 'walkthrough must not embed external URLs');
});

test('Input mic auto-select clears manualMicOverride and Discord bridge prefers real input device label', async () => {
  const { resolveAutoVoiceRoute } = await import('../src/utils/webGpuVoiceEngine.mjs');
  const ctxSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  assert.match(ctxSrc, /manualMicOverride: deviceId \? Boolean\(manual\) : false/);
  assert.match(panelSrc, /selectMicrophone\((?:val|e\.target\.value), Boolean\((?:val|e\.target\.value)\)\)/);

  // Real virtual input device label must take priority over "Speakers (...)" output label
  const route = resolveAutoVoiceRoute({
    inputDevices: [
      { deviceId: 'mic-1', label: 'Blue Yeti USB Mic' },
      { deviceId: 'vb-in', label: 'CABLE Output (VB-Audio Virtual Cable)' }
    ],
    outputDevices: [
      { deviceId: 'vb-out', label: 'Speakers (VB-Audio Virtual Cable)' }
    ],
    selectedDeviceId: 'mic-1',
    manualMicOverride: true,
    webGpuAvailable: true,
    webGpuIsFallback: false,
    webGpuLabel: 'RTX 4070'
  });
  assert.equal(route.discordInputDevice, 'CABLE Output (VB-Audio Virtual Cable)');

  // When no matching input is enumerated and output starts with Speakers, fall back cleanly instead of recommending "Speakers"
  const fallbackRoute = resolveAutoVoiceRoute({
    inputDevices: [{ deviceId: 'mic-1', label: 'Blue Yeti USB Mic' }],
    outputDevices: [{ deviceId: 'vb-out', label: 'Speakers (VB-Audio Virtual Cable)' }],
    selectedDeviceId: 'mic-1',
    manualMicOverride: true,
    webGpuAvailable: true,
    webGpuIsFallback: false,
    webGpuLabel: 'RTX 4070'
  });
  assert.equal(fallbackRoute.discordInputDevice, 'Voicemeeter Out B1 / CABLE Output');
});

test('Re-Scan buttons pass unlockLabels and VoiceStudioContext surfaces permission/scan feedback', () => {
  const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const walkthroughSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceStudioWalkthrough.jsx'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');

  assert.equal(/onClick=\{refreshDevices\}/.test(panelSrc), false, 'Re-Scan must pass { unlockLabels: true }');
  assert.match(panelSrc, /refreshDevices\(\{ unlockLabels: true \}\)/);
  assert.match(walkthroughSrc, /isScanningDevices/);
  assert.match(ctxSrc, /isScanningDevices/);
  assert.match(ctxSrc, /Windows or Electron blocked microphone label access/);
  assert.match(ctxSrc, /Re-scanned:/);
});

test('classifyWindowsEndpointNames separates real Windows Voicemeeter/VB-CABLE/mic inputs from outputs', () => {
  const voiceAudio = require('../electron/engines/voice-audio-optimizer');
  const res = voiceAudio.classifyWindowsEndpointNames([
    'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Input (VB-Audio Voicemeeter VAIO)',
    'CABLE Output (VB-Audio Virtual Cable)',
    'CABLE Input (VB-Audio Virtual Cable)',
    'Microphone (NVIDIA Broadcast)',
    'Microphone (USB Audio)',
    'Speakers (USB Audio)'
  ]);
  assert.equal(res.inputs.includes('Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)'), true);
  assert.equal(res.inputs.includes('CABLE Output (VB-Audio Virtual Cable)'), true);
  assert.equal(res.inputs.includes('Microphone (NVIDIA Broadcast)'), true);
  assert.equal(res.inputs.includes('Microphone (USB Audio)'), true);
  assert.equal(res.outputs.includes('Voicemeeter Input (VB-Audio Voicemeeter VAIO)'), true);
  assert.equal(res.outputs.includes('CABLE Input (VB-Audio Virtual Cable)'), true);
  assert.equal(res.outputs.includes('Speakers (USB Audio)'), true);
});

test('pickPreferredDiscordBridgeMic picks Voicemeeter Out B1 (never A1..A5 or B2/Default-) from exact Voicemeeter endpoint list', async () => {
  const {
    pickPreferredDiscordBridgeMic,
    pickPreferredBridgeOutput,
    isVirtualLoopbackMicLabel,
    stripChromiumDevicePrefix
  } = await import('../src/utils/webGpuVoiceEngine.mjs');

  assert.equal(stripChromiumDevicePrefix('Default - Voicemeeter Out B2 (VB-Audio Voicemeeter VAIO)'), 'Voicemeeter Out B2 (VB-Audio Voicemeeter VAIO)');
  assert.equal(isVirtualLoopbackMicLabel('Microphone (High Definition Audio Device)'), false);
  assert.equal(isVirtualLoopbackMicLabel('Voicemeeter Out A1 (VB-Audio Voicemeeter VAIO)'), true);
  assert.equal(isVirtualLoopbackMicLabel('Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)'), true);
  assert.equal(isVirtualLoopbackMicLabel('CABLE Output (VB-Audio Virtual Cable)'), true);

  const exactRigEndpoints = [
    'Microphone (High Definition Audio Device)',
    'Voicemeeter Out A1 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Out A2 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Out A3 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Out A4 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Out A5 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Out B2 (VB-Audio Voicemeeter VAIO)',
    'Voicemeeter Out B3 (VB-Audio Voicemeeter VAIO)'
  ];
  assert.equal(
    pickPreferredDiscordBridgeMic(
      [{ deviceId: 'd', label: 'Default - Voicemeeter Out B2 (VB-Audio Voicemeeter VAIO)' }],
      [{ deviceId: 'o1', label: 'Voicemeeter AUX Input (VB-Audio Voicemeeter VAIO)' }, { deviceId: 'o2', label: 'Voicemeeter Input (VB-Audio Voicemeeter VAIO)' }],
      exactRigEndpoints
    ),
    'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)'
  );
  assert.equal(
    pickPreferredBridgeOutput([
      { deviceId: 'o1', label: 'Voicemeeter AUX Input (VB-Audio Voicemeeter VAIO)' },
      { deviceId: 'o2', label: 'Voicemeeter Input (VB-Audio Voicemeeter VAIO)' }
    ]).deviceId,
    'o2'
  );
});

test('Input Mic excludes Voicemeeter/CABLE virtual outputs and populates Windows-detected physical mics', () => {
  const ctxSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const walkthroughSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceStudioWalkthrough.jsx'), 'utf8');

  // Context must enumerate while probeStream is still alive and never store virtual loopback as selectedDeviceLabel
  assert.match(ctxSrc, /getUserMedia\(\{ audio: true \}\)[\s\S]{0,220}enumerateDevices\(\)[\s\S]{0,300}finally/);
  assert.match(ctxSrc, /const isLoopbackTrack = isVirtualLoopbackMicLabel\(rawTrackLabel\);/);

  // Panel excludes virtual loopback mics from dropdown and shows Discord route cleanly
  assert.match(panelSrc, /set Discord Input to/);
  assert.match(panelSrc, /!isVirtualLoopbackMicLabel\(d\.label\)/);
  assert.match(panelSrc, /!isVirtualLoopbackMicLabel\(n\)/);

  // Walkthrough Step 1 must never show Voicemeeter Out / CABLE Output as the chosen physical mic
  assert.match(walkthroughSrc, /const safePrefLabel = prefs\?\.selectedDeviceLabel && !isLoopback\(prefs\.selectedDeviceLabel\)/);
});

test('sortInputDevicesByPriority preserves prototype-getter properties on real Chromium MediaDeviceInfo objects', async () => {
  const { sortInputDevicesByPriority } = await import('../src/utils/webGpuVoiceEngine.mjs');

  class FakeMediaDeviceInfo {
    constructor(deviceId, kind, label, groupId) {
      this._deviceId = deviceId;
      this._kind = kind;
      this._label = label;
      this._groupId = groupId;
    }
    get deviceId() { return this._deviceId; }
    get kind() { return this._kind; }
    get label() { return this._label; }
    get groupId() { return this._groupId; }
  }

  const devices = [
    new FakeMediaDeviceInfo('default', 'audioinput', 'Default - Microphone (NVIDIA Broadcast)', 'g2'),
    new FakeMediaDeviceInfo('communications', 'audioinput', 'Communications - Microphone (USB Audio) (001f:0b21)', 'g1'),
    new FakeMediaDeviceInfo('usb-1', 'audioinput', 'Microphone (USB Audio) (001f:0b21)', 'g1'),
    new FakeMediaDeviceInfo('nv-1', 'audioinput', 'Microphone (NVIDIA Broadcast)', 'g2'),
    new FakeMediaDeviceInfo('vm-b1', 'audioinput', 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)', 'g3')
  ];

  const sorted = sortInputDevicesByPriority(devices);
  assert.equal(sorted.length, 5);
  // Real hardware deviceId must rank ahead of Chromium 'default' / 'communications' aliases
  assert.equal(sorted[0].deviceId, 'nv-1');
  assert.equal(sorted[0].label, 'Microphone (NVIDIA Broadcast)');
  assert.equal(sorted[0].kind, 'audioinput');
  assert.equal(sorted[0].groupId, 'g2');
  assert.equal(sorted[0].vendorPriority, 'nvidia_broadcast');
  assert.equal(sorted[1].deviceId, 'default');
  assert.equal(sorted[2].deviceId, 'usb-1');
  assert.equal(sorted[2].label, 'Microphone (USB Audio) (001f:0b21)');
  assert.equal(sorted[3].deviceId, 'vm-b1');
  assert.equal(sorted[3].label, 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)');
  assert.equal(sorted[4].deviceId, 'communications');

  // resolveAutoVoiceRoute must pick real hardware deviceId and strip 'Default -' prefix from discordInputDevice
  const { resolveAutoVoiceRoute } = await import('../src/utils/webGpuVoiceEngine.mjs');
  const route = resolveAutoVoiceRoute({ inputDevices: devices, outputDevices: [] });
  assert.equal(route.routeId, 'nvidia_broadcast');
  assert.equal(route.autoPickedDeviceId, 'nv-1');
  assert.equal(route.discordInputDevice, 'Microphone (NVIDIA Broadcast)');
});

test('getCleanVirtualBridgeOutputs filters monitors/headphones/In 1..5 clutter and pairs 1:1 with Discord input', async () => {
  const {
    getCleanVirtualBridgeOutputs,
    isValidVirtualBridgeOutputLabel,
    getDiscordPairForBridgeOutput
  } = await import('../src/utils/webGpuVoiceEngine.mjs');

  assert.equal(isValidVirtualBridgeOutputLabel('Voicemeeter In 1 (VB-Audio Voicemeeter VAIO)'), false);
  assert.equal(isValidVirtualBridgeOutputLabel('VG271U M3 (NVIDIA High Definition Audio)'), false);
  assert.equal(isValidVirtualBridgeOutputLabel('Headphones (High Definition Audio Device)'), false);
  assert.equal(isValidVirtualBridgeOutputLabel('Voicemeeter Input (VB-Audio Voicemeeter VAIO)'), true);
  assert.equal(isValidVirtualBridgeOutputLabel('CABLE Input (VB-Audio Virtual Cable)'), true);

  assert.equal(
    getDiscordPairForBridgeOutput('Voicemeeter Input (VB-Audio Voicemeeter VAIO)'),
    'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)'
  );
  assert.equal(
    getDiscordPairForBridgeOutput('CABLE Input (VB-Audio Virtual Cable)'),
    'CABLE Output (VB-Audio Virtual Cable)'
  );

  const messyRigOutputs = [
    { deviceId: 'default', label: 'Default - Headphones (High Definition Audio Device)' },
    { deviceId: 'communications', label: 'Communications - Headphones (High Definition Audio Device)' },
    { deviceId: 'vm-in5', label: 'Voicemeeter In 5 (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'vm-in1', label: 'Voicemeeter In 1 (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'mon', label: 'VG271U M3 (NVIDIA High Definition Audio)' },
    { deviceId: 'vm-vaio3', label: 'Voicemeeter VAIO3 Input (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'vm-main', label: 'Voicemeeter Input (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'vm-aux', label: 'Voicemeeter AUX Input (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'hp', label: 'Headphones (High Definition Audio Device)' }
  ];

  const clean = getCleanVirtualBridgeOutputs(messyRigOutputs);
  assert.deepEqual(
    clean.map((d) => d.deviceId),
    ['vm-main', 'vm-aux', 'vm-vaio3']
  );
  assert.equal(clean[0].discordPair, 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)');
  assert.equal(clean[1].discordPair, 'Voicemeeter Out B2 (VB-Audio Voicemeeter AUX VAIO)');
  assert.equal(clean[2].discordPair, 'Voicemeeter Out B3 (VB-Audio Voicemeeter VAIO3)');
});

test('VoiceStudio eliminates bass pumping, enables RNNoise only when GPU driver absent, and hot-switches mic', () => {
  const workletSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'rnnoise-worklet.js'), 'utf8');
  const ctxSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');

  // Worklet auto-leveler must be gentle & slow so low-end bass never pumps on gain changes
  assert.match(workletSrc, /LEVELER_MIN_GAIN = 0\.75/);
  assert.match(workletSrc, /LEVELER_MAX_GAIN = 1\.45/);
  assert.match(workletSrc, /desired < this\.levelerGain \? 0\.025 : 0\.012/);

  // Limiter must be a transparent -0.8 dBFS true-peak safety ceiling (not -6 dB ratio 12)
  assert.match(ctxSrc, /limiter\.threshold\.value = curPrefs\.limiterOn \? -0\.8 : 0;/);
  assert.match(ctxSrc, /const thresh = !useLim \? 0 : -0\.8;/);

  // RNNoise worklet must run when no GPU vendor driver is active (zero double suppression)
  assert.match(ctxSrc, /const useWorkletDenoise = !activeBypass && !engine\.gpuOffloadActive && Boolean\(prefs\.rnnoiseOn\);/);
  assert.match(ctxSrc, /const useWorkletDenoise = !liveSettingsRef\.current\.bypassAll && !curEngine\.gpuOffloadActive && Boolean\(curPrefs\.rnnoiseOn\);/);

  // Switching Input Mic while Studio is live must hot-switch the capture stream
  assert.match(ctxSrc, /if \(isActive && startSessionRef\.current && teardownAudioGraphRef\.current\)/);
  assert.match(ctxSrc, /autoLevelOn: Boolean\(prefs\.autoLevelOn && Math\.abs\(prefs\.inputGainDb\) < 0\.5\)/);

  // UI shows honest Idle / live dB level readout instead of silent flatline
  assert.match(panelSrc, /isActive \? `\$\{Math\.round\(outputDb\)\} dB` : 'Idle'/);

  // DiscordBridgeWizardModal must also use getCleanVirtualBridgeOutputs and unlockLabels on Re-scan
  const wizardSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'DiscordBridgeWizardModal.jsx'), 'utf8');
  assert.match(wizardSrc, /getCleanVirtualBridgeOutputs\(outputDevices\)/);
  assert.match(wizardSrc, /refreshDevices\(\{ unlockLabels: true \}\)/);
  assert.equal(/onClick=\{refreshDevices\}/.test(wizardSrc), false);
});

test('Verify Voice Pipeline: Voice Focus modes, linear Gain flatness, Auto-Find Live Mic, and Rig A/B matrix', async () => {
  const { VOICE_FOCUS_MODES, sanitizeVoicePrefs } = await loadDspMath();
  const {
    applyManualGainSoftKnee,
    sortInputDevicesByPriority,
    getCleanVirtualBridgeOutputs,
    resolveAutoVoiceRoute
  } = await import('../src/utils/webGpuVoiceEngine.mjs');

  // 1. Voice Focus modes map cleanly
  assert.deepEqual(VOICE_FOCUS_MODES.map((m) => m.id), ['gentle', 'balanced', 'strong']);
  assert.equal(VOICE_FOCUS_MODES[0].strength, 0.65);
  assert.equal(VOICE_FOCUS_MODES[1].strength, 0.85);
  assert.equal(VOICE_FOCUS_MODES[2].strength, 0.96);
  assert.equal(sanitizeVoicePrefs({ voiceFocusMode: 'strong' }).voiceFocusMode, 'strong');
  assert.equal(sanitizeVoicePrefs({ voiceFocusMode: 'invalid' }).voiceFocusMode, 'strong');
  assert.equal(sanitizeVoicePrefs({ rnnoiseOn: false }).rnnoiseOn, false);
  assert.equal(sanitizeVoicePrefs({}).rnnoiseOn, true);

  // 2. Linear gain sweep stays strictly proportional below soft-knee (zero bass pumping/tilt)
  const quietSample = 0.05;
  const g0 = applyManualGainSoftKnee(quietSample, 0);
  const gPlus6 = applyManualGainSoftKnee(quietSample, 6);
  const gMinus6 = applyManualGainSoftKnee(quietSample, -6);
  assert.ok(Math.abs(gPlus6 / g0 - Math.pow(10, 6 / 20)) < 0.005);
  assert.ok(Math.abs(gMinus6 / g0 - Math.pow(10, -6 / 20)) < 0.005);

  // 3. Rig A (RTX + NVIDIA Broadcast + USB mic) & Rig B (Turing + Voicemeeter + HDA mic + monitors)
  const rigA = resolveAutoVoiceRoute({
    inputDevices: [
      { deviceId: 'default', kind: 'audioinput', label: 'Default - Microphone (NVIDIA Broadcast)' },
      { deviceId: 'nv-1', kind: 'audioinput', label: 'Microphone (NVIDIA Broadcast)' },
      { deviceId: 'usb-1', kind: 'audioinput', label: 'Microphone (USB Audio)' }
    ],
    outputDevices: [{ deviceId: 'spk', kind: 'audiooutput', label: 'Speakers (USB Audio)' }]
  });
  assert.equal(rigA.routeId, 'nvidia_broadcast');
  assert.equal(rigA.autoPickedDeviceId, 'nv-1');
  assert.equal(rigA.discordInputDevice, 'Microphone (NVIDIA Broadcast)');

  const rigBOuts = getCleanVirtualBridgeOutputs([
    { deviceId: 'default', kind: 'audiooutput', label: 'Default - Headphones (High Definition Audio Device)' },
    { deviceId: 'mon', kind: 'audiooutput', label: 'VG271U M3 (NVIDIA High Definition Audio)' },
    { deviceId: 'vm-in1', kind: 'audiooutput', label: 'Voicemeeter In 1 (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'vm-main', kind: 'audiooutput', label: 'Voicemeeter Input (VB-Audio Voicemeeter VAIO)' },
    { deviceId: 'vm-aux', kind: 'audiooutput', label: 'Voicemeeter AUX Input (VB-Audio Voicemeeter VAIO)' }
  ]);
  assert.deepEqual(rigBOuts.map((o) => o.deviceId), ['vm-main', 'vm-aux']);
  assert.equal(rigBOuts[0].discordPair, 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)');

  const rigBMics = sortInputDevicesByPriority([
    { deviceId: 'hda', kind: 'audioinput', label: 'Microphone (High Definition Audio Device)' },
    { deviceId: 'b1', kind: 'audioinput', label: 'Voicemeeter Out B1 (VB-Audio Voicemeeter VAIO)' }
  ]);
  assert.equal(rigBMics[0].deviceId, 'hda');

  // 4. Context & UI wire Auto-Find Live Mic, Voice Focus, Test My Mic (3s), and bridge speaker safety
  const ctxSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  assert.match(ctxSrc, /const autoFindLiveMic = useCallback/);
  assert.match(ctxSrc, /const setVoiceFocusMode = useCallback/);
  assert.match(ctxSrc, /audioEl\.muted = false;/);
  assert.match(panelSrc, /refreshDevices\(\{ unlockLabels: true \}\)/);
  assert.match(panelSrc, /autoVoiceRoute/);
  assert.match(panelSrc, /Test microphone/);
  assert.match(panelSrc, /STUDIO_VOICE_PROFILES\.map/);
});

test('Pillar 1: Voicemeeter user-mode detection, safe Program Files-only launch, IPC parity, and VB-CABLE primary recommendation', async () => {
  const voiceAudio = require('../electron/engines/voice-audio-optimizer');
  const root = path.join(__dirname, '..');

  // 1. findVoicemeeterExePath checks ONLY Program Files / Program Files (x86), never LOCALAPPDATA/TEMP
  const fakeEnv = {
    ProgramFiles: 'C:\\FakePF',
    'ProgramFiles(x86)': 'C:\\FakePF86',
    LOCALAPPDATA: 'C:\\FakeLocalAppData',
    TEMP: 'C:\\FakeTemp'
  };
  const checkedPaths = [];
  const fakeFs = {
    existsSync(p) {
      checkedPaths.push(p);
      return p.endsWith(path.join('FakePF', 'VB', 'Voicemeeter', 'voicemeeterpro.exe'));
    }
  };
  const foundExe = voiceAudio.findVoicemeeterExePath(fakeEnv, fakeFs);
  assert.equal(foundExe, path.join('C:\\FakePF', 'VB', 'Voicemeeter', 'voicemeeterpro.exe'));
  assert.equal(checkedPaths.some((p) => /FakeLocalAppData|FakeTemp/i.test(p)), false);

  const missingExe = voiceAudio.findVoicemeeterExePath(fakeEnv, { existsSync: () => false });
  assert.equal(missingExe, '');

  // 2. detectVoicemeeterRunning parses CSV/array process lists safely in user-mode
  assert.equal(await voiceAudio.detectVoicemeeterRunning({ listProcesses: async () => '"explorer.exe","123"\n"voicemeeterpro.exe","456"' }), true);
  assert.equal(await voiceAudio.detectVoicemeeterRunning({ listProcesses: async () => ['voicemeeter8.exe'] }), true);
  assert.equal(await voiceAudio.detectVoicemeeterRunning({ listProcesses: async () => ['voicemeeter.exe'] }), true);
  assert.equal(await voiceAudio.detectVoicemeeterRunning({ listProcesses: async () => ['discord.exe', 'notvoicemeeter.exe'] }), false);
  assert.equal(await voiceAudio.detectVoicemeeterRunning({ listProcesses: async () => { throw new Error('boom'); } }), false);

  // 3. launchVoicemeeter spawns ONLY verified Program Files exe (detached + unref) and refuses when missing
  let spawnCall = null;
  let unreffed = false;
  const okLaunch = await voiceAudio.launchVoicemeeter({
    env: fakeEnv,
    fs: fakeFs,
    spawn: (cmd, args, opts) => {
      spawnCall = { cmd, args, opts };
      return { on() {}, unref() { unreffed = true; } };
    }
  });
  assert.deepEqual(okLaunch, { ok: true, error: '' });
  assert.equal(spawnCall.cmd, foundExe);
  assert.deepEqual(spawnCall.args, []);
  assert.equal(spawnCall.opts.detached, true);
  assert.equal(spawnCall.opts.stdio, 'ignore');
  assert.equal(unreffed, true);

  const failLaunch = await voiceAudio.launchVoicemeeter({
    env: fakeEnv,
    fs: { existsSync: () => false },
    spawn: () => { throw new Error('should not spawn'); }
  });
  assert.equal(failLaunch.ok, false);
  assert.match(failLaunch.error, /not found/i);

  // 4. Validator, handler, preload, and webElectronShim parity for audio:launchVoicemeeter
  const validated = CHANNEL_VALIDATORS['audio:launchVoicemeeter'](['C:\\evil.exe']);
  assert.equal(validated.valid, true);
  assert.deepEqual(validated.value, []);

  const routesSrc = fs.readFileSync(path.join(root, 'electron', 'ipc-extended-routes.js'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(root, 'electron', 'preload.js'), 'utf8');
  const shimSrc = fs.readFileSync(path.join(root, 'src', 'utils', 'webElectronShim.mjs'), 'utf8');
  assert.match(routesSrc, /ipcMain\.handle\('audio:launchVoicemeeter'/);
  assert.match(preloadSrc, /launchVoicemeeter:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('audio:launchVoicemeeter'\)/);
  assert.match(shimSrc, /launchVoicemeeter:\s*async/);
  assert.match(shimSrc, /voicemeeterRunning:\s*Boolean\(st\.voicemeeterRunning\)/);

  // 5. VirtualBridgeInstallerCard recommends VB-CABLE as primary & shows Voicemeeter status/launch
  const cardSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VirtualBridgeInstallerCard.jsx'), 'utf8');
  assert.match(cardSrc, /Recommended \(Direct Wire\)/);
  assert.match(cardSrc, /Voicemeeter Running/);
  assert.match(cardSrc, /Voicemeeter Not Running — B1 won't send audio/);
  assert.match(cardSrc, /Open Voicemeeter/);
  assert.match(cardSrc, /launchVoicemeeter\?\.\(\)/);
});

test('Pillar 2: computeGateTargetGain soft-expander never crushes -57 dB speech and DEFAULT_VOICE_PREFS enables gentle -52 dB soft gate', async () => {
  const { DEFAULT_VOICE_PREFS, sanitizeVoicePrefs, computeGateTargetGain } = await loadDspMath();

  assert.equal(DEFAULT_VOICE_PREFS.noiseGateOn, true);
  assert.equal(DEFAULT_VOICE_PREFS.gateThresholdDb, -52);
  assert.equal(sanitizeVoicePrefs({}).noiseGateOn, true);

  // With RNNoise active and noiseGateOn false: soft expander never drops below 0.5 (-6 dB)
  assert.equal(computeGateTargetGain(-57, { noiseGateOn: false, gateThresholdDb: -60, rnnoiseActive: true }), 1.0);
  assert.equal(computeGateTargetGain(-60, { noiseGateOn: false, gateThresholdDb: -60, rnnoiseActive: true }), 1.0);
  const mid = computeGateTargetGain(-69, { noiseGateOn: false, gateThresholdDb: -60, rnnoiseActive: true });
  assert.ok(mid > 0.7 && mid < 0.8, `expected mid soft-expander gain ~0.75, got ${mid}`);
  assert.equal(computeGateTargetGain(-90, { noiseGateOn: false, gateThresholdDb: -60, rnnoiseActive: true }), 0.5);

  // Bypass always returns 1.0
  assert.equal(computeGateTargetGain(-90, { noiseGateOn: true, gateThresholdDb: -40, bypassAll: true, rnnoiseActive: false }), 1.0);

  // Explicit noiseGateOn defaults to -16 dB Soft floor (~0.1585) and honors configurable deep floor
  assert.equal(computeGateTargetGain(-57, { noiseGateOn: true, gateThresholdDb: -60, rnnoiseActive: false }), 1.0);
  const softG = computeGateTargetGain(-70, { noiseGateOn: true, gateThresholdDb: -60, rnnoiseActive: false });
  assert.ok(Math.abs(softG - Math.pow(10, -16 / 20)) < 0.005, `expected -16 dB soft floor, got ${softG}`);

  // Both off -> unity gain
  assert.equal(computeGateTargetGain(-90, { noiseGateOn: false, gateThresholdDb: -60, rnnoiseActive: false }), 1.0);

  // Context 80ms loop calls computeGateTargetGain
  const ctxSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  assert.match(ctxSrc, /computeGateTargetGain\(rawDbVal,[\s\S]{0,200}rnnoiseActive\b/);
});

test('Pillar 3: verifyBridgeLoopback sends tone to bridge output, reads exact paired mic, cleans up in finally, and UI surfaces status', () => {
  const root = path.join(__dirname, '..');
  const ctxSrc = fs.readFileSync(path.join(root, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const validatorSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'DiscordReadinessValidatorCard.jsx'), 'utf8');

  assert.match(ctxSrc, /const verifyBridgeLoopback = useCallback/);
  assert.match(ctxSrc, /getDiscordPairForBridgeOutput\(effectiveTarget\.label\)/);
  assert.match(ctxSrc, /osc\.frequency\.value = 440;/);
  assert.match(ctxSrc, /toneGain\.gain\.value = 0\.18;/);
  assert.match(ctxSrc, /await tempAudio\.setSinkId\(effectiveTarget\.deviceId\)/);
  assert.match(ctxSrc, /deviceId: \{ exact: pairedMic\.deviceId \}/);
  assert.match(ctxSrc, /const ok = peakDb > -52;/);
  assert.match(ctxSrc, /finally \{[\s\S]*osc\.stop\(\)[\s\S]*captureStream\.getTracks\(\)\.forEach[\s\S]*tempCtx\.close\(\)/);

  assert.match(panelSrc, /Verify Loopback/);
  assert.match(panelSrc, /verifyBridgeLoopback\?\.\(\)/);
  assert.match(validatorSrc, /Verify Bridge Loopback/);
  assert.match(validatorSrc, /verifyBridgeLoopback\?\.\(\)/);
  assert.match(validatorSrc, /FAIL — check Voicemeeter B1 or use VB-CABLE/);
  assert.match(validatorSrc, /Voicemeeter Not Running — B1 won&apos;t send audio/);
  assert.match(validatorSrc, /Open Voicemeeter/);
});

test('Podcast DSP quality benchmark: 50/60/120 Hz hum notches >=18 dB, natural vowel band, 180 ms VAD hangtime, zero allocs', async () => {
  const { PODCAST_MASTERING_PROFILE, computeBiquadMagnitudeDb, DEFAULT_VOICE_PREFS, sanitizeVoicePrefs } = await loadDspMath();
  const root = path.join(__dirname, '..');
  const sr = 48000;

  // Default audible cleanup keeps EQ/hum off while enabling 80 Hz HPF + gentle -52 dB soft gate
  assert.equal(DEFAULT_VOICE_PREFS.presetId, 'original');
  assert.equal(DEFAULT_VOICE_PREFS.humFilterOn, false);
  assert.equal(DEFAULT_VOICE_PREFS.humAutoDetect, true);
  assert.equal(DEFAULT_VOICE_PREFS.eqOn, false);
  assert.equal(DEFAULT_VOICE_PREFS.highPassOn, true);
  assert.equal(DEFAULT_VOICE_PREFS.deEsserOn, false);
  assert.equal(DEFAULT_VOICE_PREFS.highPassHz, 80);
  assert.equal(sanitizeVoicePrefs({}).humFilterOn, false);
  assert.equal(sanitizeVoicePrefs({}).humAutoDetect, true);
  assert.equal(sanitizeVoicePrefs({ humFilterOn: true }).humFilterOn, true);

  // 1. Surgical 50/60/120 Hz hum notch rejection >= 18 dB at exact hum frequencies
  for (const hz of PODCAST_MASTERING_PROFILE.humNotchHz) {
    const attenDb = computeBiquadMagnitudeDb('notch', hz, PODCAST_MASTERING_PROFILE.humNotchQ, 0, sr, hz);
    assert.ok(attenDb <= -18, `expected ${hz} Hz notch attenuation <= -18 dB, got ${attenDb.toFixed(2)} dB`);
  }

  // 2. Natural vowel core (500 Hz & 1000 Hz) stays within +-1.5 dB of flat across full chain
  const totalChainDb = (f) => (
    computeBiquadMagnitudeDb('highpass', PODCAST_MASTERING_PROFILE.hpHz, 0.707, 0, sr, f) +
    computeBiquadMagnitudeDb('notch', 50, PODCAST_MASTERING_PROFILE.humNotchQ, 0, sr, f) +
    computeBiquadMagnitudeDb('notch', 60, PODCAST_MASTERING_PROFILE.humNotchQ, 0, sr, f) +
    computeBiquadMagnitudeDb('notch', 120, PODCAST_MASTERING_PROFILE.humNotchQ, 0, sr, f) +
    computeBiquadMagnitudeDb('peaking', PODCAST_MASTERING_PROFILE.mudCutHz, PODCAST_MASTERING_PROFILE.mudCutQ, PODCAST_MASTERING_PROFILE.mudCutDb, sr, f) +
    computeBiquadMagnitudeDb('peaking', PODCAST_MASTERING_PROFILE.presenceHz, PODCAST_MASTERING_PROFILE.presenceQ, PODCAST_MASTERING_PROFILE.presenceDb, sr, f) +
    computeBiquadMagnitudeDb('peaking', PODCAST_MASTERING_PROFILE.deEsserHz, PODCAST_MASTERING_PROFILE.deEsserQ, PODCAST_MASTERING_PROFILE.deEsserDb, sr, f)
  );
  assert.ok(Math.abs(totalChainDb(500)) <= 1.5, `500 Hz vowel band drifted: ${totalChainDb(500).toFixed(2)} dB`);
  assert.ok(Math.abs(totalChainDb(1000)) <= 1.5, `1000 Hz vowel band drifted: ${totalChainDb(1000).toFixed(2)} dB`);

  // 3. Mud cut clears boxiness around 280 Hz & presence lifts speech clarity around 3200 Hz
  const mud = totalChainDb(280);
  const pres = totalChainDb(3200);
  assert.ok(mud <= -1.0 && mud >= -2.0, `expected 280 Hz mud cut in [-2.0, -1.0], got ${mud.toFixed(2)} dB`);
  assert.ok(pres >= 0.8 && pres <= 1.6, `expected 3200 Hz presence in [0.8, 1.6], got ${pres.toFixed(2)} dB`);

  // 4. Worklet implements 200 ms VAD hangtime, vowel suppression cap (0.88), and zero allocations inside process()
  const workletSrc = fs.readFileSync(path.join(root, 'public', 'rnnoise-worklet.js'), 'utf8');
  assert.match(workletSrc, /const VAD_HANG_FRAMES = (18|20);/);
  assert.match(workletSrc, /const MAX_ACTIVE_VOWEL_MIX = 0\.88;/);
  const processMatch = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(processMatch, 'process() method must exist');
  assert.equal(/\bnew\s+/.test(processMatch[0]), false, 'process() must perform zero heap allocations');

  // 5. Context wires & cleanly tears down all 3 hum notches + mud cut
  const ctxSrc = fs.readFileSync(path.join(root, 'src', 'context', 'VoiceStudioContext.jsx'), 'utf8');
  assert.match(ctxSrc, /hp\.connect\(hum50\);/);
  assert.match(ctxSrc, /hum50\.connect\(hum60\);/);
  assert.match(ctxSrc, /hum60\.connect\(hum120\);/);
  assert.match(ctxSrc, /mudCut\.connect\(eqLow\);/);
  assert.match(ctxSrc, /hum50Ref\.current = null;/);
  assert.match(ctxSrc, /mudCutRef\.current = null;/);
});

test('Zero-dropout underrun crossfade & headset-safe echoCancel default prevent eaten words', async () => {
  const { DEFAULT_VOICE_PREFS, sanitizeVoicePrefs } = await loadDspMath();
  const root = path.join(__dirname, '..');

  assert.equal(DEFAULT_VOICE_PREFS.echoCancel, false);
  assert.equal(sanitizeVoicePrefs({}).echoCancel, false);
  assert.equal(sanitizeVoicePrefs({ echoCancel: true }).echoCancel, true);

  const workletSrc = fs.readFileSync(path.join(root, 'public', 'rnnoise-worklet.js'), 'utf8');
  assert.equal(/s \*= 0\.92;/.test(workletSrc), false, 'Underrun must NEVER decay live voice to silence');
  assert.match(workletSrc, /balanced:\s*\{\s*prefillSamples:\s*FRAME_SIZE \* 3,\s*maxQueuedSamples:\s*FRAME_SIZE \* 6/);
  assert.match(workletSrc, /this\.primed = false;/);
  assert.match(workletSrc, /const dry = this\._applyTonePreservingGain\(rawS\);/);
  assert.match(workletSrc, /this\.fadeInRemaining = 128;/);
  const processMatch = workletSrc.match(/process\(inputs, outputs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(processMatch && !/\bnew\s+/.test(processMatch[0]), 'process() must stay allocation-free');

  const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  assert.match(panelSrc, /Echo &amp; leak shield/);
});




