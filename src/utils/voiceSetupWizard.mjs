/**
 * Pure state, diff, and atomic patch helpers for the 60-Second Voice Setup Wizard.
 * Reuses existing micSetupPresets and voiceDspMath definitions so every setting
 * stays 100% consistent across Voice Input Studio.
 */

import { LEAK_SHIELD_PRESETS } from './voiceDspMath.mjs';
import {
  getMicPresetById,
  formatPrefValue
} from './micSetupPresets.mjs';

export const VOICE_SETUP_STEPS = Object.freeze([
  { id: 'mic', num: 1, label: 'Mic & Room' },
  { id: 'tune', num: 2, label: 'Auto-Tune' },
  { id: 'shield', num: 3, label: 'Shield & Eco' },
  { id: 'summary', num: 4, label: 'Review & Apply' }
]);

const WIZARD_KEY_LABELS = Object.freeze({
  voiceFocusMode: 'Voice Focus',
  rnnoiseOn: 'RNNoise Suppression',
  rnnoiseStrength: 'RNNoise Strength',
  tonePreserve: 'Tone Preservation',
  noiseGateOn: 'Noise Gate',
  gateThresholdDb: 'Gate Threshold',
  gateFloorDb: 'Gate Depth',
  inputGainDb: 'Input Gain',
  highPassOn: 'High-Pass Filter',
  highPassHz: 'High-Pass Cutoff',
  humAutoDetect: 'Auto Hum Guard',
  plosiveGuardOn: 'Plosive Guard (P/B)',
  dynamicDeEsserOn: 'Dynamic De-Esser',
  deReverbStrength: 'Room De-Reverb',
  clarityRestore: 'Clarity Restore',
  loopbackAecOn: 'Loopback Echo Shield',
  loopbackAecMode: 'Echo Shield Strength',
  zeroLeakMode: 'Zero-Leak Headset Mode',
  zeroLeakFloorDb: 'Leak Floor',
  hfLeakSuppress: 'HF Bleed Cut',
  echoCancel: 'Browser AEC Fallback',
  uiSpectrogramOpen: 'Live Waterfall',
  latencyProfile: 'Audio Buffer Profile'
});

function formatWizardValue(key, value) {
  if (key === 'inputGainDb') {
    const n = Number(value) || 0;
    return `${n >= 0 ? '+' : ''}${n.toFixed(1)} dB`;
  }
  if (key === 'uiSpectrogramOpen') {
    return value === false ? 'Hidden (Eco)' : 'On (15 Hz)';
  }
  if (key === 'latencyProfile') {
    if (value === 'ultra_low') return 'Ultra-Low (10 ms)';
    if (value === 'safe_burst') return 'Heavy AAA (30 ms)';
    return 'Gaming Smooth (20 ms)';
  }
  return formatPrefValue(key, value);
}

function valuesMatch(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) < 0.005;
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    return Boolean(a) === Boolean(b);
  }
  return a === b;
}

/**
 * Merges the user's wizard choices into a single atomic patch + undo snapshot +
 * ordered Current → New diff rows. Zero-Leak Shield and RNNoise are always respected.
 */
export function buildWizardSummaryPatch({
  currentPrefs = {},
  selectedPresetId = null,
  applyPresetStep = true,
  calibration = null,
  applyTuneStep = true,
  leakShieldId = 'zero_leak',
  applyShieldStep = true,
  ecoOptimize = false
} = {}) {
  const desired = {};
  const sourceByKey = {};

  const assign = (key, val, source) => {
    desired[key] = val;
    sourceByKey[key] = source;
  };

  if (applyPresetStep && selectedPresetId) {
    const preset = getMicPresetById(selectedPresetId);
    for (const [k, v] of Object.entries(preset.settings)) {
      assign(k, v, preset.name);
    }
  }

  if (applyTuneStep && calibration && calibration.quality !== 'empty' && calibration.quality !== 'low_signal') {
    assign('noiseGateOn', true, 'Auto-Tune');
    if (Number.isFinite(calibration.recommendedGateDb)) {
      assign('gateThresholdDb', calibration.recommendedGateDb, 'Auto-Tune');
    }
    if (Number.isFinite(calibration.recommendedGateFloorDb)) {
      assign('gateFloorDb', calibration.recommendedGateFloorDb, 'Auto-Tune');
    }
    if (Number.isFinite(calibration.recommendedGainDb)) {
      assign('inputGainDb', calibration.recommendedGainDb, 'Auto-Tune');
    }
  }

  if (applyShieldStep && leakShieldId) {
    const shield = LEAK_SHIELD_PRESETS.find((s) => s.id === leakShieldId);
    if (shield) {
      assign('loopbackAecOn', shield.loopbackAecOn, 'Echo Shield');
      assign('loopbackAecMode', shield.loopbackAecMode, 'Echo Shield');
      assign('zeroLeakMode', shield.zeroLeakMode, 'Echo Shield');
      assign('zeroLeakFloorDb', shield.zeroLeakFloorDb, 'Echo Shield');
      assign('hfLeakSuppress', shield.hfLeakSuppress, 'Echo Shield');
      if (shield.loopbackAecOn) {
        assign('echoCancel', false, 'Echo Shield');
      }
    }
  }

  if (ecoOptimize) {
    assign('uiSpectrogramOpen', false, 'Eco');
    if (currentPrefs.latencyProfile === 'ultra_low') {
      assign('latencyProfile', 'balanced', 'Eco');
    }
  }

  const patch = {};
  const previous = {};
  const diffRows = [];

  for (const [key, nextValue] of Object.entries(desired)) {
    const currentValue = currentPrefs[key];
    if (valuesMatch(currentValue, nextValue)) continue;
    patch[key] = nextValue;
    previous[key] = currentValue;
    diffRows.push({
      key,
      label: WIZARD_KEY_LABELS[key] || key,
      source: sourceByKey[key] || 'Setup',
      currentFormatted: formatWizardValue(key, currentValue),
      nextFormatted: formatWizardValue(key, nextValue)
    });
  }

  return {
    patch,
    previous,
    diffRows,
    changedCount: diffRows.length
  };
}
