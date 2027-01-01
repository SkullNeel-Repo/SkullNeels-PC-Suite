/**
 * Pure sorting, summarizing, filtering, and plain-text copy helpers
 * for the Windows Microphone & Audio Hygiene panel.
 */

const STATUS_PRIORITY = Object.freeze({
  needs_attention: 0,
  advisory: 1,
  optimal: 2
});

export function summarizeMicChecks(checks = []) {
  const list = Array.isArray(checks) ? checks : [];
  let optimalCount = 0;
  let attentionCount = 0;
  let advisoryCount = 0;

  for (const c of list) {
    if (c?.status === 'optimal') optimalCount += 1;
    else if (c?.status === 'needs_attention') attentionCount += 1;
    else advisoryCount += 1;
  }

  const total = list.length;
  const actionableTotal = optimalCount + attentionCount;
  const progressScale = actionableTotal > 0 ? optimalCount / actionableTotal : (total > 0 ? 1 : 0);
  const scorePct = Math.round(progressScale * 100);

  return {
    total,
    optimalCount,
    attentionCount,
    advisoryCount,
    scorePct,
    progressScale
  };
}

export function sortMicChecksByPriority(checks = []) {
  if (!Array.isArray(checks)) return [];
  return checks
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const pa = STATUS_PRIORITY[a.item?.status] ?? 1;
      const pb = STATUS_PRIORITY[b.item?.status] ?? 1;
      if (pa !== pb) return pa - pb;
      return a.idx - b.idx;
    })
    .map((x) => x.item);
}

export function filterMicChecks(checks = [], mode = 'all') {
  const sorted = sortMicChecksByPriority(checks);
  if (mode === 'attention') {
    return sorted.filter((c) => c?.status === 'needs_attention');
  }
  return sorted;
}

export function filterTroubleshootingItems(items = [], query = '') {
  if (!Array.isArray(items)) return [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => {
    const hay = `${item?.symptom || ''} ${item?.cause || ''} ${item?.fix || ''}`.toLowerCase();
    return hay.includes(q);
  });
}

export function buildHygieneSummaryText({
  checks = [],
  gpuName = '',
  detectedDriverCount = 0,
  totalDriverCount = 0
} = {}) {
  const summary = summarizeMicChecks(checks);
  const lines = [
    "SkullNeel's PC Suite — Mic & Audio Hygiene Summary",
    `Checks: ${summary.optimalCount} optimal · ${summary.attentionCount} need attention · ${summary.advisoryCount} advisory`
  ];
  if (gpuName) {
    lines.push(`GPU: ${gpuName} (${detectedDriverCount}/${totalDriverCount} local audio drivers detected)`);
  }
  for (const chk of sortMicChecksByPriority(checks)) {
    const tag = chk.status === 'optimal' ? 'OK' : (chk.status === 'needs_attention' ? 'FIX' : 'INFO');
    lines.push(`[${tag}] ${chk.title}: ${chk.currentLabel}`);
  }
  return lines.join('\n');
}
