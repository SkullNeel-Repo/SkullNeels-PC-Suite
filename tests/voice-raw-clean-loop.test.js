'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('resolveFlipTarget switches raw/clean accurately and defaults to clean when stopped', async () => {
  const { resolveFlipTarget } = await import('../src/utils/rawCleanTestLoop.mjs');

  assert.equal(resolveFlipTarget({ activePlayback: 'raw' }), 'clean');
  assert.equal(resolveFlipTarget({ activePlayback: 'clean' }), 'raw');
  assert.equal(resolveFlipTarget({ activePlayback: 'none', rawPaused: false, cleanPaused: true }), 'clean');
  assert.equal(resolveFlipTarget({ activePlayback: 'none', rawPaused: true, cleanPaused: false }), 'raw');
  assert.equal(resolveFlipTarget({ activePlayback: 'none', rawPaused: true, cleanPaused: true }), 'clean');
});

test('computeSyncFlipPosition clamps, wraps on loop, and handles unknown durations', async () => {
  const { computeSyncFlipPosition } = await import('../src/utils/rawCleanTestLoop.mjs');

  assert.equal(computeSyncFlipPosition({ fromTime: 2.3, targetDuration: 5.0, loop: false }), 2.3);
  assert.equal(computeSyncFlipPosition({ fromTime: 4.98, targetDuration: 5.0, loop: false }), 0);
  assert.ok(Math.abs(computeSyncFlipPosition({ fromTime: 6.2, targetDuration: 5.0, loop: true }) - 1.2) < 1e-6);
  assert.equal(computeSyncFlipPosition({ fromTime: 1.5, targetDuration: NaN }), 1.5);
  assert.equal(computeSyncFlipPosition({ fromTime: -2, targetDuration: 5.0 }), 0);
});

test('computeRecordProgressScale returns GPU scaleX clamped to [0.06, 1]', async () => {
  const { computeRecordProgressScale } = await import('../src/utils/rawCleanTestLoop.mjs');

  assert.equal(computeRecordProgressScale(5, 5), 0.06);
  assert.ok(Math.abs(computeRecordProgressScale(2.5, 5) - 0.5) < 1e-6);
  assert.equal(computeRecordProgressScale(0, 5), 1);
  assert.equal(computeRecordProgressScale(-1, 5), 1);
  assert.equal(computeRecordProgressScale(NaN, 5), 0.06);
});

test('formatTakeSummary formats peak, silent takes, and loudness match cleanly', async () => {
  const { formatTakeSummary } = await import('../src/utils/rawCleanTestLoop.mjs');

  assert.equal(
    formatTakeSummary({
      captureInfo: { durationSec: 5.0, rawPeakDb: -13.4, isSilent: false },
      loudnessMatch: { matched: true, deltaDb: -2.8 }
    }),
    '5.0s take · Peak -13.4 dBFS · Level matched (2.8 dB)'
  );
  assert.equal(
    formatTakeSummary({
      captureInfo: { durationSec: 4.8, rawPeakDb: -90, isSilent: true }
    }),
    '4.8s take · Silent input'
  );
  assert.equal(
    formatTakeSummary({ rawDuration: 5.0, cleanDuration: 5.0 }),
    '5.0s take'
  );
  assert.equal(formatTakeSummary({}), '30-second comparison ready');
});

test('Raw vs Cleaned Undo Clear, A/B Loop, GPU scaleX, and leak-free revocation wiring', () => {
  const ctx = read('src/context/VoiceStudioContext.jsx');
  const player = read('src/components/discord/RawVsCleanedPlayer.jsx');
  const guide = read('src/components/AppGuideModal.jsx');

  // Context holds cleared take without revoking immediately, revokes on new take / dismiss / unmount
  assert.match(ctx, /const clearedSampleUndoRef = useRef\(null\);/);
  assert.match(ctx, /const revokeClearedSampleUndo = useCallback\(/);
  assert.match(ctx, /const undoClearComparisonSamples = useCallback\(/);
  assert.match(ctx, /const dismissClearedSampleUndo = useCallback\(/);
  assert.match(ctx, /hasClearedSampleUndo/);
  // Revoke called on unmount + 3 capture completion points + inside clearComparisonSamples
  const revokeCalls = (ctx.match(/revokeClearedSampleUndo\(\);/g) || []).length;
  assert.ok(revokeCalls >= 5, `expected >= 5 revokeClearedSampleUndo() calls, found ${revokeCalls}`);

  // Player inline Undo bar, A/B Loop, GPU scaleX, pendingAutoRecordRef safety
  assert.match(player, /id="raw-clean-undo-clear-btn"/);
  assert.match(player, /Undo Clear/);
  assert.match(player, /A\/B Loop/);
  assert.match(player, /loop=\{loopPlayback\}/);
  assert.match(player, /computeRecordProgressScale\(/);
  assert.match(player, /resolveFlipTarget\(/);
  assert.match(player, /computeSyncFlipPosition\(/);
  assert.doesNotMatch(player, /width:\s*`\$\{Math\.max\(8/);
  assert.match(player, /catch \(err\) \{\s*pendingAutoRecordRef\.current = false;/);

  // App Guide synced
  assert.match(guide, /Raw vs Cleaned/i);
  assert.match(guide, /Undo Clear/);
});
