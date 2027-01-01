const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function loadSpectrogramMath() {
  const modPath = path.join(__dirname, '..', 'src', 'utils', 'spectrogramMath.mjs');
  return import(pathToFileURL(modPath).href);
}

test('frequencyToRow and rowToFrequency round-trip accurately on log and linear scales', async () => {
  const { frequencyToRow, rowToFrequency, computeSpectrogramTicks } = await loadSpectrogramMath();

  for (const scale of ['log', 'linear']) {
    for (const freq of [60, 100, 500, 1800, 6000, 16000]) {
      const y = frequencyToRow(freq, 224, scale, 20, 24000);
      const back = rowToFrequency(y, 224, scale, 20, 24000);
      const tolerance = scale === 'log' ? Math.max(2, freq * 0.015) : 12;
      assert.ok(Math.abs(back - freq) <= tolerance, `Expected ${back} ≈ ${freq} for ${scale} scale`);
    }
  }

  // Higher frequencies map closer to row 0 (top of canvas)
  assert.ok(frequencyToRow(12000, 200, 'log') < frequencyToRow(120, 200, 'log'));

  const ticks = computeSpectrogramTicks(48000, 'log');
  assert.ok(ticks.length >= 6);
  assert.ok(ticks[0].yNorm > ticks[ticks.length - 1].yNorm);
});

test('computeBandIsolationMetrics detects rumble/hiss attenuation and vocal preservation accurately', async () => {
  const { computeBandIsolationMetrics, findBandForFrequency } = await loadSpectrogramMath();
  const binCount = 512;
  const sampleRate = 48000;
  const nyquist = sampleRate / 2;
  const rawBins = new Uint8Array(binCount);
  const cleanBins = new Uint8Array(binCount);

  for (let i = 0; i < binCount; i += 1) {
    const hz = (i / (binCount - 1)) * nyquist;
    if (hz < 100) {
      rawBins[i] = 200;   // heavy rumble/hum
      cleanBins[i] = 35;  // suppressed
    } else if (hz < 3500) {
      rawBins[i] = 180;   // speech core
      cleanBins[i] = 172; // preserved
    } else if (hz < 8000) {
      rawBins[i] = 120;   // sibilance
      cleanBins[i] = 85;  // gently tamed
    } else {
      rawBins[i] = 150;   // fan hiss
      cleanBins[i] = 20;  // suppressed
    }
  }

  const metrics = computeBandIsolationMetrics(rawBins, cleanBins, sampleRate);
  assert.equal(metrics.bands.length, 4);

  const rumble = metrics.bands.find((b) => b.id === 'rumble');
  const vocal = metrics.bands.find((b) => b.id === 'vocal');
  const air = metrics.bands.find((b) => b.id === 'air');

  assert.equal(rumble.status, 'suppressed');
  assert.ok(rumble.attenuationDb > 25);
  assert.equal(vocal.status, 'preserved');
  assert.ok(metrics.vocalPreservationPct >= 90);
  assert.equal(air.status, 'suppressed');
  assert.ok(metrics.noiseOnlySuppressionDb > 30);
  assert.ok(metrics.overallSuppressionDb > 15);

  assert.equal(findBandForFrequency(60).id, 'rumble');
  assert.equal(findBandForFrequency(800).id, 'vocal');
  assert.equal(findBandForFrequency(5500).id, 'presence');
  assert.equal(findBandForFrequency(14000).id, 'air');
});

test('mapEnergyToRgba returns valid RGBA bytes and dims out-of-band frequencies cleanly', async () => {
  const { mapEnergyToRgba, sampleSpectrumAtFrequency } = await loadSpectrogramMath();

  for (const mode of ['raw', 'clean', 'delta']) {
    for (const val of [0, 0.25, 0.6, 1.0]) {
      const rgba = mapEnergyToRgba(val, mode, false, false);
      assert.equal(rgba.length, 4);
      assert.ok(rgba.every((c) => Number.isInteger(c) && c >= 0 && c <= 255));
    }
  }

  const bright = mapEnergyToRgba(0.95, 'clean', false, false);
  const dimmed = mapEnergyToRgba(0.95, 'clean', true, false);
  assert.ok(dimmed[0] < bright[0], 'Out-of-band frequencies should be dimmed');

  const bins = new Uint8Array([0, 255, 0, 0]);
  assert.ok(sampleSpectrumAtFrequency(bins, 8000, 48000) > 0.9);
  assert.equal(sampleSpectrumAtFrequency(null, 1000, 48000), 0);
});

test('VoiceInputStudioPanel mounts SpectrogramTestBench and passes static honesty checks', () => {
  const root = path.join(__dirname, '..');
  const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'VoiceInputStudioPanel.jsx'), 'utf8');
  const benchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'discord', 'SpectrogramTestBench.jsx'), 'utf8');

  assert.match(panelSrc, /<SpectrogramTestBench\s*\/>/);
  assert.match(benchSrc, /data-testid="spectrogram-test-bench"/);
  assert.match(benchSrc, /data-testid="spectrogram-canvas"/);
  assert.match(benchSrc, /rawAnalyserRef/);
  assert.match(benchSrc, /cleanAnalyserRef/);
  assert.equal(/https?:\/\//i.test(benchSrc), false, 'SpectrogramTestBench must contain zero external URLs');
  assert.equal(/CPU Fallback/i.test(benchSrc), false, 'SpectrogramTestBench must never show CPU Fallback');
});
