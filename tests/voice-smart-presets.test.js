'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('MIC_SETUP_PRESETS only reference real DEFAULT_VOICE_PREFS keys within safe bounds', async () => {
  const { MIC_SETUP_PRESETS } = await import('../src/utils/micSetupPresets.mjs');
  const {
    DEFAULT_VOICE_PREFS,
    MIN_GATE_THRESHOLD_DB,
    MAX_GATE_THRESHOLD_DB
  } = await import('../src/utils/voiceDspMath.mjs');

  assert.equal(MIC_SETUP_PRESETS.length, 5);
  const validKeys = new Set(Object.keys(DEFAULT_VOICE_PREFS));
  const ids = new Set();

  for (const preset of MIC_SETUP_PRESETS) {
    assert.ok(preset.id && preset.name && preset.bestFor, `incomplete metadata for ${preset.id}`);
    assert.ok(!ids.has(preset.id), `duplicate preset id ${preset.id}`);
    ids.add(preset.id);

    for (const [key, value] of Object.entries(preset.settings)) {
      assert.ok(validKeys.has(key), `preset ${preset.id} uses unknown pref key ${key}`);
      if (key === 'gateThresholdDb') {
        assert.ok(value >= MIN_GATE_THRESHOLD_DB && value <= MAX_GATE_THRESHOLD_DB, `${preset.id}.gateThresholdDb out of bounds: ${value}`);
      }
      if (key === 'rnnoiseStrength' || key === 'tonePreserve' || key === 'deReverbStrength' || key === 'clarityRestore') {
        assert.ok(value >= 0 && value <= 1, `${preset.id}.${key} out of [0,1]: ${value}`);
      }
    }
  }
});

test('detectRecommendedPresetId classifies mic labels and diagnostic risks accurately', async () => {
  const { detectRecommendedPresetId } = await import('../src/utils/micSetupPresets.mjs');

  const digitalRisk = detectRecommendedPresetId('Blue Yeti USB Mic', { digitalLeakRisk: true });
  assert.equal(digitalRisk.presetId, 'iem_headset');
  assert.equal(digitalRisk.confidence, 'high');

  const xlr = detectRecommendedPresetId('Focusrite Scarlett Solo XLR');
  assert.equal(xlr.presetId, 'quiet_studio');
  assert.equal(xlr.confidence, 'high');

  const usb = detectRecommendedPresetId('HyperX QuadCast S USB Microphone');
  assert.equal(usb.presetId, 'usb_desk_mic');
  assert.equal(usb.confidence, 'high');

  const headset = detectRecommendedPresetId('Microphone (Realtek(R) Audio) Headset');
  assert.equal(headset.presetId, 'iem_headset');
  assert.equal(headset.confidence, 'high');

  const laptop = detectRecommendedPresetId('Intel Smart Sound Microphone Array');
  assert.equal(laptop.presetId, 'loud_room_ac');
  assert.equal(laptop.confidence, 'medium');

  const hum = detectRecommendedPresetId('Generic Audio Input', { humDetectedHz: 50 });
  assert.equal(hum.presetId, 'loud_room_ac');
  assert.match(hum.reason, /50 Hz/);

  const fallback = detectRecommendedPresetId('');
  assert.equal(fallback.presetId, 'iem_headset');
  assert.equal(fallback.confidence, 'default');
});

test('computePresetDiffRows and formatPrefValue compute exact Current → Recommended rows', async () => {
  const {
    getMicPresetById,
    computePresetDiffRows,
    formatPrefValue
  } = await import('../src/utils/micSetupPresets.mjs');
  const { DEFAULT_VOICE_PREFS } = await import('../src/utils/voiceDspMath.mjs');

  const preset = getMicPresetById('quiet_studio');
  const diff = computePresetDiffRows(
    { ...DEFAULT_VOICE_PREFS, rnnoiseStrength: 0.9001 },
    preset.settings
  );

  assert.ok(diff.totalCount >= 18);
  assert.ok(diff.changedCount > 0 && diff.changedCount < diff.totalCount);

  const gateRow = diff.rows.find((r) => r.key === 'noiseGateOn');
  assert.equal(gateRow.changed, true);
  assert.equal(gateRow.currentFormatted, 'On');
  assert.equal(gateRow.nextFormatted, 'Off');

  const floorRow = diff.rows.find((r) => r.key === 'gateFloorDb');
  assert.equal(floorRow.changed, false);
  assert.equal(floorRow.currentFormatted, 'Soft (-16 dB)');

  const zeroLeakSame = computePresetDiffRows(
    { ...DEFAULT_VOICE_PREFS, ...getMicPresetById('iem_headset').settings },
    getMicPresetById('iem_headset').settings
  );
  assert.equal(zeroLeakSame.changedCount, 0);

  assert.equal(formatPrefValue('rnnoiseStrength', 0.92), '92%');
  assert.equal(formatPrefValue('highPassHz', 110), '110 Hz');
  assert.equal(formatPrefValue('gateFloorDb', -48), 'Deep (-48 dB)');
  assert.equal(formatPrefValue('gateFloorDb', -30), 'Tight (-30 dB)');
  assert.equal(formatPrefValue('loopbackAecMode', 'aggressive'), 'Aggressive');
  assert.equal(formatPrefValue('voiceFocusMode', 'gentle'), 'Gentle');
});

test('buildPresetPatch applies only checked changed keys and captures exact undo snapshot', async () => {
  const {
    getMicPresetById,
    computePresetDiffRows,
    buildPresetPatch
  } = await import('../src/utils/micSetupPresets.mjs');
  const { DEFAULT_VOICE_PREFS } = await import('../src/utils/voiceDspMath.mjs');

  const diff = computePresetDiffRows(DEFAULT_VOICE_PREFS, getMicPresetById('mechanical_keyboard').settings);
  const { patch, previous, appliedCount } = buildPresetPatch(diff.rows, new Set(['gateThresholdDb', 'highPassHz', 'humAutoDetect']));

  // humAutoDetect is unchanged (true -> true), so it must NOT be included
  assert.equal(appliedCount, 2);
  assert.deepEqual(Object.keys(patch).sort(), ['gateThresholdDb', 'highPassHz']);
  assert.equal(patch.gateThresholdDb, -46);
  assert.equal(previous.gateThresholdDb, DEFAULT_VOICE_PREFS.gateThresholdDb);
  assert.equal(patch.highPassHz, 110);
  assert.equal(previous.highPassHz, DEFAULT_VOICE_PREFS.highPassHz);
});

test('SmartPresetModal, VoiceInputStudioPanel, and AppGuideModal wiring contracts', () => {
  const modal = read('src/components/discord/SmartPresetModal.jsx');
  const panel = read('src/components/discord/VoiceInputStudioPanel.jsx');
  const guide = read('src/components/AppGuideModal.jsx');

  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby="smart-preset-modal-title"/);
  assert.match(modal, /<table/);
  assert.match(modal, /type="checkbox"/);
  assert.match(modal, /Undo Last Preset/);
  assert.match(modal, /Apply Selected/);
  assert.match(modal, /e\.key === 'Escape'/);
  assert.match(modal, /buildPresetPatch\(/);

  assert.match(panel, /import SmartPresetModal from '\.\/SmartPresetModal';/);
  assert.match(panel, /id="voice-smart-preset-btn"/);
  assert.match(panel, /<SmartPresetModal/);
  assert.match(panel, /activeMicLabel=/);

  assert.match(guide, /Smart Mic Setup Presets/i);
  assert.match(guide, /smart preset/);
});
