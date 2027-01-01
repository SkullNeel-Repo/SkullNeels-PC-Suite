'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('computeTwoStepCalibration returns Soft gate depth and legacy fields for quiet room', async () => {
  const {
    computeTwoStepCalibration,
    MIN_GATE_THRESHOLD_DB,
    MAX_GATE_THRESHOLD_DB
  } = await import('../src/utils/voiceDspMath.mjs');

  const res = computeTwoStepCalibration(
    [-68, -66, -65, -65, -64, -65],
    [-24, -20, -16, -14, -12, -11]
  );

  for (const key of [
    'noiseFloorDb',
    'speechPeakDb',
    'snrDb',
    'recommendedGateDb',
    'recommendedGainDb',
    'discordSensitivityDb',
    'rating',
    'voiceLevelRating'
  ]) {
    assert.ok(key in res, `missing legacy field ${key}`);
  }

  assert.equal(res.quality, 'ok');
  assert.equal(res.warning, '');
  assert.equal(res.rating, 'Quiet room');
  assert.equal(res.recommendedGateFloorDb, -16);
  assert.equal(res.recommendedGateFloorLabel, 'Soft');
  assert.ok(res.recommendedGateDb >= MIN_GATE_THRESHOLD_DB && res.recommendedGateDb <= MAX_GATE_THRESHOLD_DB);
  assert.equal(res.discordSensitivityDb, res.recommendedGateDb);
  assert.equal(res.quietSampleCount, 6);
  assert.equal(res.speechSampleCount, 6);
});

test('computeTwoStepCalibration recommends Tight depth for moderate room and boosts quiet speech', async () => {
  const { computeTwoStepCalibration } = await import('../src/utils/voiceDspMath.mjs');
  const res = computeTwoStepCalibration(
    [-50, -49, -48, -48, -47],
    [-36, -34, -32, -30, -29]
  );
  assert.equal(res.quality, 'ok');
  assert.equal(res.rating, 'Moderate ambient noise');
  assert.equal(res.recommendedGateFloorDb, -30);
  assert.equal(res.recommendedGateFloorLabel, 'Tight');
  assert.ok(res.recommendedGainDb > 0, `expected positive gain trim for quiet mic, got ${res.recommendedGainDb}`);
  assert.match(res.voiceLevelRating, /quiet/i);
});

test('computeTwoStepCalibration recommends Deep depth for loud room and trims hot speech', async () => {
  const {
    computeTwoStepCalibration,
    MIN_GATE_THRESHOLD_DB,
    MAX_GATE_THRESHOLD_DB
  } = await import('../src/utils/voiceDspMath.mjs');
  const res = computeTwoStepCalibration(
    [-37, -36, -35, -35, -34],
    [-10, -7, -5, -4, -3]
  );
  assert.equal(res.quality, 'ok');
  assert.match(res.rating, /Loud room/i);
  assert.equal(res.recommendedGateFloorDb, -48);
  assert.equal(res.recommendedGateFloorLabel, 'Deep');
  assert.ok(res.recommendedGainDb < 0, `expected negative gain trim for hot mic, got ${res.recommendedGainDb}`);
  assert.match(res.voiceLevelRating, /Hot/i);
  assert.ok(res.recommendedGateDb >= MIN_GATE_THRESHOLD_DB && res.recommendedGateDb <= MAX_GATE_THRESHOLD_DB);
});

test('computeTwoStepCalibration flags empty, low_signal, and low_snr captures honestly', async () => {
  const { computeTwoStepCalibration } = await import('../src/utils/voiceDspMath.mjs');

  const emptyRes = computeTwoStepCalibration([], []);
  assert.equal(emptyRes.quality, 'empty');
  assert.ok(emptyRes.warning.length > 0);
  assert.equal(emptyRes.quietSampleCount, 0);
  assert.equal(emptyRes.speechSampleCount, 0);

  const mutedRes = computeTwoStepCalibration([-70, -68, -69], [-90, -88, -86]);
  assert.equal(mutedRes.quality, 'low_signal');
  assert.match(mutedRes.warning, /unmuted|No speech/i);

  const lowSnrRes = computeTwoStepCalibration([-45, -44, -44], [-40, -39, -38]);
  assert.equal(lowSnrRes.quality, 'low_snr');
  assert.match(lowSnrRes.warning, /Room noise is close/i);
});

test('computeTwoStepCalibration ignores non-finite samples and stays within gate threshold bounds', async () => {
  const {
    computeTwoStepCalibration,
    MIN_GATE_THRESHOLD_DB,
    MAX_GATE_THRESHOLD_DB
  } = await import('../src/utils/voiceDspMath.mjs');
  const res = computeTwoStepCalibration([NaN, -120, Infinity, -110], [NaN, 5, -Infinity, 4]);
  assert.equal(res.quietSampleCount, 2);
  assert.equal(res.speechSampleCount, 2);
  assert.ok(res.recommendedGateDb >= MIN_GATE_THRESHOLD_DB);
  assert.ok(res.recommendedGateDb <= MAX_GATE_THRESHOLD_DB);
  assert.ok(res.recommendedGainDb >= -6 && res.recommendedGainDb <= 12);
});

test('computeAutoTuneHint returns smart hints only when appropriate', async () => {
  const { computeAutoTuneHint } = await import('../src/utils/voiceDspMath.mjs');

  assert.equal(computeAutoTuneHint({ isActive: false, inputDb: -2 }), null);
  assert.equal(computeAutoTuneHint({ isActive: true, muted: true, inputDb: -2 }), null);
  assert.equal(computeAutoTuneHint({ isActive: true, bypassAll: true, inputDb: -2 }), null);

  const micChanged = computeAutoTuneHint({ isActive: false, recalibrateHint: true });
  assert.equal(micChanged?.id, 'mic_changed');
  assert.equal(micChanged?.tone, 'accent');

  const hot = computeAutoTuneHint({ isActive: true, inputDb: -3 });
  assert.equal(hot?.id, 'clipping_hot');
  assert.equal(hot?.tone, 'amber');

  const noisy = computeAutoTuneHint({
    isActive: true,
    noiseGateOn: true,
    gateThresholdDb: -40,
    inputDb: -41
  });
  assert.equal(noisy?.id, 'noisy_floor');
  assert.equal(noisy?.tone, 'amber');

  assert.equal(
    computeAutoTuneHint({
      isActive: true,
      noiseGateOn: true,
      gateThresholdDb: -52,
      inputDb: -68
    }),
    null
  );
  assert.equal(
    computeAutoTuneHint({
      isActive: true,
      noiseGateOn: false,
      gateThresholdDb: -40,
      inputDb: -41
    }),
    null
  );
});

test('Auto-Tune wizard modal, VoiceInputStudioPanel, VoiceStudioContext, and AppGuide are wired properly', () => {
  const modal = read('src/components/discord/AutoTuneWizardModal.jsx');
  const panel = read('src/components/discord/VoiceInputStudioPanel.jsx');
  const ctx = read('src/context/VoiceStudioContext.jsx');
  const guide = read('src/components/AppGuideModal.jsx');

  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby="auto-tune-wizard-title"/);
  assert.match(modal, /applyCalibration\(\{ applyGate, applyDepth, applyGain \}\)/);
  assert.match(modal, /Start Studio &amp; Auto-Tune|Start Studio & Auto-Tune/);
  assert.match(modal, /Apply Selected/);
  assert.match(modal, /e\.key === 'Escape'/);
  assert.match(modal, /calibration\.recommendedGateFloorDb/);

  assert.match(panel, /import AutoTuneWizardModal from '\.\/AutoTuneWizardModal';/);
  assert.match(panel, /id="voice-auto-tune-btn"/);
  assert.match(panel, /computeAutoTuneHint\(/);
  assert.match(panel, /<AutoTuneWizardModal/);
  assert.match(panel, /recalibrateHint/);

  assert.match(ctx, /const applyCalibration = useCallback\(\(overrides = null\) =>/);
  assert.match(ctx, /overrides\?\.applyGain !== false/);
  assert.match(ctx, /overrides\?\.applyGate !== false/);
  assert.match(ctx, /overrides\?\.applyDepth !== false/);
  assert.match(ctx, /setRecalibrateHint\(false\)/);

  assert.match(guide, /Auto-Tune wizard/i);
  assert.match(guide, /auto-tune/);
});
