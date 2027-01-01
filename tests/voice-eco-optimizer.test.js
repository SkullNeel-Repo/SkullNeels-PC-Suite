'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('computeEcoOptimizationPlan NEVER touches Zero-Leak Shield or RNNoise suppression keys', async () => {
  const { computeEcoOptimizationPlan } = await import('../src/utils/ecoOptimizer.mjs');
  const { DEFAULT_VOICE_PREFS } = await import('../src/utils/voiceDspMath.mjs');

  const protectedKeys = new Set([
    'loopbackAecOn',
    'loopbackAecMode',
    'zeroLeakMode',
    'zeroLeakFloorDb',
    'hfLeakSuppress',
    'rnnoiseOn',
    'rnnoiseStrength',
    'voiceFocusMode',
    'inputGainDb'
  ]);

  const plan = computeEcoOptimizationPlan({
    ...DEFAULT_VOICE_PREFS,
    uiSpectrogramOpen: true,
    latencyProfile: 'ultra_low',
    humAutoDetect: true,
    eqOn: true,
    dynamicDeEsserOn: true,
    deReverbStrength: 0.4,
    clarityRestore: 0.25
  });

  assert.equal(plan.ecoScore, 'heavy');
  assert.equal(plan.optimizationCount, 7);
  assert.equal(plan.defaultSelectedCount, 3);
  for (const rec of plan.recommendations) {
    assert.ok(!protectedKeys.has(rec.key), `Eco Optimizer must NEVER modify protected key ${rec.key}`);
  }
  assert.match(plan.protectedNote, /Zero-Leak Shield/i);
});

test('computeEcoOptimizationPlan leaves humAutoDetect enabled when real hum is detected and reports optimal when clean', async () => {
  const { computeEcoOptimizationPlan, formatEcoBadgeLabel } = await import('../src/utils/ecoOptimizer.mjs');

  const withHum = computeEcoOptimizationPlan(
    {
      uiSpectrogramOpen: false,
      latencyProfile: 'balanced',
      humAutoDetect: true,
      humFilterOn: false,
      eqOn: false,
      dynamicDeEsserOn: false,
      deReverbStrength: 0,
      clarityRestore: 0
    },
    { humDetectedHz: 60 }
  );
  assert.equal(withHum.optimizationCount, 0);
  assert.equal(withHum.ecoScore, 'optimal');
  assert.equal(formatEcoBadgeLabel(0), 'Eco Optimal');

  const gpuNote = computeEcoOptimizationPlan({}, { gpuOffloadActive: true });
  assert.match(gpuNote.protectedNote, /GPU denoising/i);
  assert.equal(formatEcoBadgeLabel(1), 'Eco · 1 tweak');
  assert.equal(formatEcoBadgeLabel(3), 'Eco · 3 tweaks');
});

test('buildEcoPatch builds selective patch and exact undo snapshot without mutating untouched keys', async () => {
  const { computeEcoOptimizationPlan, buildEcoPatch } = await import('../src/utils/ecoOptimizer.mjs');

  const currentPrefs = {
    uiSpectrogramOpen: true,
    latencyProfile: 'ultra_low',
    humAutoDetect: true,
    humFilterOn: false,
    eqOn: true,
    dynamicDeEsserOn: false,
    deReverbStrength: 0,
    clarityRestore: 0
  };
  const plan = computeEcoOptimizationPlan(currentPrefs);

  const defaultResult = buildEcoPatch(currentPrefs, plan.recommendations);
  assert.deepEqual(Object.keys(defaultResult.patch).sort(), ['humAutoDetect', 'latencyProfile', 'uiSpectrogramOpen']);
  assert.equal(defaultResult.patch.uiSpectrogramOpen, false);
  assert.equal(defaultResult.previous.uiSpectrogramOpen, true);
  assert.equal(defaultResult.patch.latencyProfile, 'balanced');
  assert.equal(defaultResult.previous.latencyProfile, 'ultra_low');
  assert.equal(defaultResult.appliedCount, 3);

  const customResult = buildEcoPatch(currentPrefs, plan.recommendations, new Set(['eqOn']));
  assert.deepEqual(Object.keys(customResult.patch), ['eqOn']);
  assert.equal(customResult.patch.eqOn, false);
  assert.equal(customResult.previous.eqOn, true);
});

test('EcoOptimizerCard, VoiceInputStudioPanel, and AppGuideModal wiring contracts', () => {
  const card = read('src/components/discord/EcoOptimizerCard.jsx');
  const panel = read('src/components/discord/VoiceInputStudioPanel.jsx');
  const guide = read('src/components/AppGuideModal.jsx');

  assert.match(card, /id="voice-eco-optimizer-card"/);
  assert.match(card, /id="voice-eco-apply-btn"/);
  assert.match(card, /applyPrefsWithUndo/);
  assert.match(card, /<table/);
  assert.match(card, /type="checkbox"/);
  assert.match(card, /buildEcoPatch\(/);

  assert.match(panel, /import EcoOptimizerCard from '\.\/EcoOptimizerCard';/);
  assert.match(panel, /id="voice-eco-optimizer-btn"/);
  assert.match(panel, /id="voice-unified-undo-btn"/);
  assert.match(panel, /aria-expanded=\{ecoOpen\}/);
  assert.match(panel, /<EcoOptimizerCard/);

  assert.match(guide, /Eco Resource Optimizer/i);
  assert.match(guide, /persistent Undo/i);
});
