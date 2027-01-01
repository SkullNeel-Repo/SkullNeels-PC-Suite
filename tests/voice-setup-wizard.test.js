'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('VOICE_SETUP_STEPS defines the 4 guided wizard stages in order', async () => {
  const { VOICE_SETUP_STEPS } = await import('../src/utils/voiceSetupWizard.mjs');
  assert.deepEqual(VOICE_SETUP_STEPS.map((s) => s.id), ['mic', 'tune', 'shield', 'summary']);
});

test('buildWizardSummaryPatch merges preset, Auto-Tune, Echo Shield, and Eco cleanly with accurate sources', async () => {
  const { buildWizardSummaryPatch } = await import('../src/utils/voiceSetupWizard.mjs');
  const { DEFAULT_VOICE_PREFS } = await import('../src/utils/voiceDspMath.mjs');

  const res = buildWizardSummaryPatch({
    currentPrefs: { ...DEFAULT_VOICE_PREFS, latencyProfile: 'ultra_low', uiSpectrogramOpen: true },
    selectedPresetId: 'usb_desk_mic',
    applyPresetStep: true,
    calibration: {
      quality: 'ok',
      recommendedGateDb: -49,
      recommendedGateFloorDb: -30,
      recommendedGainDb: 2.5
    },
    applyTuneStep: true,
    leakShieldId: 'zero_leak',
    applyShieldStep: true,
    ecoOptimize: true
  });

  assert.ok(res.changedCount > 0);
  // Auto-Tune overrides preset gateThresholdDb & inputGainDb
  assert.equal(res.patch.gateThresholdDb, -49);
  assert.equal(res.patch.inputGainDb, 2.5);
  const gateRow = res.diffRows.find((r) => r.key === 'gateThresholdDb');
  assert.equal(gateRow.source, 'Auto-Tune');
  assert.equal(res.previous.gateThresholdDb, DEFAULT_VOICE_PREFS.gateThresholdDb);

  // Echo Shield overrides preset zeroLeakMode back to Zero-Leak
  assert.equal(res.patch.zeroLeakMode, undefined); // already true in DEFAULT_VOICE_PREFS
  // Eco hides waterfall and relaxes ultra_low to balanced
  assert.equal(res.patch.uiSpectrogramOpen, false);
  assert.equal(res.patch.latencyProfile, 'balanced');
  assert.equal(res.previous.latencyProfile, 'ultra_low');
});

test('buildWizardSummaryPatch respects skipped steps, ignores failed calibration, and preserves safe_burst buffer', async () => {
  const { buildWizardSummaryPatch } = await import('../src/utils/voiceSetupWizard.mjs');
  const { DEFAULT_VOICE_PREFS } = await import('../src/utils/voiceDspMath.mjs');

  const skippedAll = buildWizardSummaryPatch({
    currentPrefs: { ...DEFAULT_VOICE_PREFS, latencyProfile: 'safe_burst', uiSpectrogramOpen: false },
    selectedPresetId: 'loud_room_ac',
    applyPresetStep: false,
    calibration: { quality: 'low_signal', recommendedGateDb: -20, recommendedGainDb: 12 },
    applyTuneStep: true,
    leakShieldId: 'off',
    applyShieldStep: false,
    ecoOptimize: true
  });
  // Nothing changes: uiSpectrogramOpen already false and safe_burst is never downgraded
  assert.equal(skippedAll.changedCount, 0);
  assert.deepEqual(skippedAll.patch, {});
  assert.deepEqual(skippedAll.previous, {});
});

test('buildWizardSummaryPatch keeps balanced echo shield settings when selected', async () => {
  const { buildWizardSummaryPatch } = await import('../src/utils/voiceSetupWizard.mjs');
  const { DEFAULT_VOICE_PREFS } = await import('../src/utils/voiceDspMath.mjs');

  const res = buildWizardSummaryPatch({
    currentPrefs: DEFAULT_VOICE_PREFS,
    applyPresetStep: false,
    applyTuneStep: false,
    leakShieldId: 'balanced',
    applyShieldStep: true,
    ecoOptimize: false
  });

  assert.equal(res.patch.loopbackAecMode, 'balanced');
  assert.equal(res.patch.zeroLeakMode, false);
  assert.equal(res.patch.zeroLeakFloorDb, -32);
  assert.equal(res.previous.zeroLeakMode, true);
});

test('VoiceSetupWizardModal, VoiceStudioWalkthrough, VoiceInputStudioPanel, and AppGuideModal wiring contracts', () => {
  const modal = read('src/components/discord/VoiceSetupWizardModal.jsx');
  const walkthrough = read('src/components/discord/VoiceStudioWalkthrough.jsx');
  const panel = read('src/components/discord/VoiceInputStudioPanel.jsx');
  const guide = read('src/components/AppGuideModal.jsx');

  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby="voice-setup-wizard-title"/);
  assert.match(modal, /id="voice-setup-wizard-apply-btn"/);
  assert.match(modal, /id="voice-setup-wizard-undo-btn"/);
  assert.match(modal, /e\.key === 'Escape'/);
  assert.match(modal, /Back/);
  assert.match(modal, /Skip/);
  assert.match(modal, /buildWizardSummaryPatch\(/);

  assert.match(walkthrough, /onOpenSetupWizard/);
  assert.match(walkthrough, /id="voice-setup-wizard-btn"/);
  assert.match(walkthrough, /60s Setup Wizard/);

  assert.match(panel, /import VoiceSetupWizardModal from '\.\/VoiceSetupWizardModal';/);
  assert.match(panel, /<VoiceSetupWizardModal/);
  assert.match(panel, /onOpenSetupWizard=\{\(\) => setSetupWizardOpen\(true\)\}/);

  assert.match(guide, /60-Second Voice Setup Wizard/i);
  assert.match(guide, /60s setup wizard/);
});
