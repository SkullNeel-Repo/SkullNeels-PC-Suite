/**
 * Pure helpers for the Voice Input Studio Raw vs Cleaned quick test loop.
 * Keeps flip targeting, timestamp sync, progress math, and summary formatting
 * strictly deterministic and DOM-free.
 */

export function resolveFlipTarget({
  activePlayback = 'none',
  rawPaused = true,
  cleanPaused = true
} = {}) {
  if (activePlayback === 'raw') return 'clean';
  if (activePlayback === 'clean') return 'raw';
  if (!rawPaused) return 'clean';
  if (!cleanPaused) return 'raw';
  // When stopped, start on Cleaned so users immediately audition the processed output
  return 'clean';
}

export function computeSyncFlipPosition({
  fromTime = 0,
  targetDuration = NaN,
  loop = false
} = {}) {
  const pos = Number.isFinite(fromTime) && fromTime > 0 ? fromTime : 0;
  if (!Number.isFinite(targetDuration) || targetDuration <= 0) return pos;
  if (pos < targetDuration - 0.05) return pos;
  return loop ? pos % targetDuration : 0;
}

export function computeRecordProgressScale(recordSecondsLeft, totalSeconds = 5) {
  const total = Math.max(1, Number(totalSeconds) || 5);
  const left = Number.isFinite(recordSecondsLeft) ? recordSecondsLeft : total;
  const elapsed = Math.max(0, Math.min(total, total - left));
  return Math.max(0.06, Math.min(1, elapsed / total));
}

export function formatTakeSummary({
  captureInfo = null,
  loudnessMatch = null,
  rawDuration = 0,
  cleanDuration = 0
} = {}) {
  const parts = [];
  const dur = Number(captureInfo?.durationSec) || Math.max(Number(rawDuration) || 0, Number(cleanDuration) || 0);
  if (dur > 0) parts.push(`${dur.toFixed(1)}s take`);

  if (captureInfo?.isSilent) {
    parts.push('Silent input');
  } else if (Number.isFinite(captureInfo?.rawPeakDb)) {
    parts.push(`Peak ${captureInfo.rawPeakDb} dBFS`);
  }

  if (loudnessMatch?.matched && Number.isFinite(loudnessMatch.deltaDb)) {
    const absDelta = Math.abs(loudnessMatch.deltaDb);
    parts.push(absDelta >= 0.3 ? `Level matched (${absDelta.toFixed(1)} dB)` : 'Level matched');
  }

  return parts.length > 0 ? parts.join(' · ') : '30-second comparison ready';
}
