/**
 * Pure Eco Resource Optimizer engine for Voice Input Studio.
 * Identifies optional UI and DSP overhead that can be trimmed while strictly
 * keeping Zero-Leak Headset Shield and RNNoise suppression at full strength.
 * Uses honest qualitative impact labels — never fabricates fake CPU percentages.
 */

import { normalizeHumDetectedHz } from './voiceDspMath.mjs';

export function formatEcoBadgeLabel(optimizationCount = 0) {
  const n = Math.max(0, Math.round(Number(optimizationCount) || 0));
  if (n === 0) return 'Eco Optimal';
  return `Eco · ${n} tweak${n === 1 ? '' : 's'}`;
}

/**
 * Computes recommended Eco changes from real current Voice Studio prefs.
 * Never modifies: loopbackAecOn, loopbackAecMode, zeroLeakMode, zeroLeakFloorDb,
 * hfLeakSuppress, rnnoiseOn, rnnoiseStrength, voiceFocusMode, or inputGainDb.
 */
export function computeEcoOptimizationPlan(
  prefs = {},
  { humDetectedHz = 0, gpuOffloadActive = false, isActive = false, inTray = false } = {}
) {
  const recommendations = [];

  if (prefs.uiSpectrogramOpen !== false) {
    const liveFeedRunning = Boolean(isActive && !inTray);
    recommendations.push({
      key: 'uiSpectrogramOpen',
      label: 'Live Spectrogram Waterfall',
      category: 'UI Overhead',
      currentFormatted: liveFeedRunning ? 'On (15 Hz live)' : 'On (0 Hz while idle)',
      recommendedValue: false,
      recommendedFormatted: 'Hidden',
      impact: 'High UI savings',
      reason: 'Pauses the live FFT IPC stream and canvas redraws completely while keeping voice cleanup active.',
      defaultSelected: true
    });
  }

  if (prefs.latencyProfile === 'ultra_low') {
    recommendations.push({
      key: 'latencyProfile',
      label: 'Audio Buffer Profile',
      category: 'Wakeups',
      currentFormatted: 'Ultra-Low (10 ms)',
      recommendedValue: 'balanced',
      recommendedFormatted: 'Gaming Smooth (20 ms)',
      impact: 'Fewer wakeups',
      reason: 'Halves wakeups per second and adds burst headroom during heavy gaming with negligible voice delay.',
      defaultSelected: true
    });
  }

  const hasDetectedHum = normalizeHumDetectedHz(humDetectedHz) > 0;
  if (prefs.humAutoDetect !== false && !prefs.humFilterOn && !hasDetectedHum) {
    recommendations.push({
      key: 'humAutoDetect',
      label: 'Background Hum Scanner',
      category: 'Idle DSP',
      currentFormatted: 'Scanning',
      recommendedValue: false,
      recommendedFormatted: 'Paused',
      impact: 'Skips idle scan',
      reason: 'No 50/60/120 Hz hum is currently detected; pausing automatic scans removes periodic analysis work.',
      defaultSelected: true
    });
  }

  if (prefs.eqOn === true) {
    recommendations.push({
      key: 'eqOn',
      label: '3-Band Vocal EQ',
      category: 'Optional DSP',
      currentFormatted: 'On',
      recommendedValue: false,
      recommendedFormatted: 'Off',
      impact: 'Skips EQ nodes',
      reason: 'Optional tonal shaping — turning it off skips extra biquad filters while preserving natural voice.',
      defaultSelected: false
    });
  }

  if (prefs.dynamicDeEsserOn === true) {
    recommendations.push({
      key: 'dynamicDeEsserOn',
      label: 'Dynamic De-Esser',
      category: 'Optional DSP',
      currentFormatted: 'On',
      recommendedValue: false,
      recommendedFormatted: 'Off',
      impact: 'Skips sidechain',
      reason: 'Optional sibilance ducker — bypass when harsh "S" sounds are not an issue.',
      defaultSelected: false
    });
  }

  if (Number(prefs.deReverbStrength) > 0.005) {
    recommendations.push({
      key: 'deReverbStrength',
      label: 'Room De-Reverb',
      category: 'Optional DSP',
      currentFormatted: `${Math.round(Number(prefs.deReverbStrength) * 100)}%`,
      recommendedValue: 0,
      recommendedFormatted: '0%',
      impact: 'Skips envelope',
      reason: 'Optional echo tightener — set to 0% to trim extra envelope tracking in dry rooms.',
      defaultSelected: false
    });
  }

  if (Number(prefs.clarityRestore) > 0.005) {
    recommendations.push({
      key: 'clarityRestore',
      label: 'Clarity Restore (>3.5 kHz)',
      category: 'Optional DSP',
      currentFormatted: `${Math.round(Number(prefs.clarityRestore) * 100)}%`,
      recommendedValue: 0,
      recommendedFormatted: '0%',
      impact: 'Skips air band',
      reason: 'Optional high-band air enhancer — leave at 0% for lowest DSP cost.',
      defaultSelected: false
    });
  }

  const defaultSelectedCount = recommendations.filter((r) => r.defaultSelected).length;
  const ecoScore = recommendations.length === 0
    ? 'optimal'
    : (defaultSelectedCount === 0 ? 'good' : 'heavy');

  return {
    recommendations,
    optimizationCount: recommendations.length,
    defaultSelectedCount,
    ecoScore,
    protectedNote: gpuOffloadActive
      ? 'Zero-Leak Shield & active GPU denoising remain untouched at full strength.'
      : 'Zero-Leak Shield & RNNoise suppression remain untouched at full strength.'
  };
}

/**
 * Builds a clean minimal prefs patch and undo snapshot for only checked Eco tweaks.
 */
export function buildEcoPatch(currentPrefs = {}, recommendations = [], selectedKeys = null) {
  const selectedSet = selectedKeys instanceof Set
    ? selectedKeys
    : new Set(
      Array.isArray(selectedKeys)
        ? selectedKeys
        : recommendations.filter((r) => r.defaultSelected).map((r) => r.key)
    );

  const patch = {};
  const previous = {};
  for (const item of recommendations) {
    if (!selectedSet.has(item.key)) continue;
    patch[item.key] = item.recommendedValue;
    previous[item.key] = currentPrefs[item.key];
  }

  return {
    patch,
    previous,
    appliedCount: Object.keys(patch).length
  };
}
