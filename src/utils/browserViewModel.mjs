/**
 * Pure view-model helpers for the Browsers Optimizer & Fault Doctor UI.
 * Decoupled from React/DOM so every calculation and filter is unit-testable.
 */

export function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  if (n < 1024 * 1024) {
    return `${Math.max(1, Math.round(n / 1024))} KB`;
  }
  if (n < 1024 * 1024 * 1024) {
    return `${(n / (1024 * 1024)).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
  }
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRamMb(mb) {
  const n = Number(mb || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  if (n >= 1024) return `${(n / 1024).toFixed(2)} GB`;
  return `${Math.round(n)} MB`;
}

export function formatPolicySupportLabel(support) {
  if (support === 'hkcu_full') return 'HKCU Policies';
  if (support === 'gecko_policies') return 'Gecko Policies + user.js';
  return 'Maintenance Only';
}

export function formatPresetLabel(preset) {
  switch (preset) {
    case 'safe_balanced': return 'Safe Balanced';
    case 'pro': return 'Pro Mode';
    case 'custom': return 'Custom';
    case 'maintenance_only': return 'Maintenance Mode';
    default: return 'OS Default';
  }
}

export function formatPolicyValueLabel(def, val) {
  if (!def) return String(val ?? 'Default');
  if (def.controlType === 'select' && Array.isArray(def.options)) {
    const found = def.options.find((o) => o.value === val || (o.value === null && (val === null || val === undefined)));
    if (found) return found.label;
  }
  if (def.controlType === 'toggle') {
    const isEnabled = val === def.enabledValue;
    return isEnabled ? 'Enabled' : 'Default';
  }
  if (val === null || val === undefined) return 'Default';
  return String(val);
}

export function computeFleetTotals(browsers = []) {
  let totalRamMb = 0;
  let totalProcesses = 0;
  let runningCount = 0;
  let reclaimableBytes = 0;
  let totalFaults = 0;
  let criticalFaults = 0;
  let managedChanges = 0;
  let proCount = 0;
  let safeCount = 0;

  for (const b of browsers) {
    if (!b) continue;
    if (b.isRunning) runningCount++;
    totalRamMb += Number(b.metrics?.ramMb || 0);
    totalProcesses += Number(b.metrics?.processCount || 0);
    reclaimableBytes += Number(b.totalCacheBytes || 0);
    totalFaults += Number(b.health?.totalFaults || 0);
    criticalFaults += Number(b.health?.criticalCount || 0);
    managedChanges += Array.isArray(b.managedEntries) ? b.managedEntries.length : 0;
    if (b.activePreset === 'pro') proCount++;
    else if (b.activePreset === 'safe_balanced') safeCount++;
  }

  return {
    browserCount: browsers.length,
    runningCount,
    totalRamMb,
    totalProcesses,
    reclaimableBytes,
    totalFaults,
    criticalFaults,
    managedChanges,
    proCount,
    safeCount
  };
}

export function filterBrowsers(browsers = [], filter = 'all', query = '') {
  const q = String(query || '').trim().toLowerCase();
  return browsers.filter((b) => {
    if (!b) return false;
    if (filter === 'chromium' && b.family !== 'chromium') return false;
    if (filter === 'gecko' && b.family !== 'gecko') return false;
    if (filter === 'running' && !b.isRunning) return false;
    if (filter === 'needs_fix' && Number(b.health?.totalFaults || 0) === 0) return false;
    if (filter === 'policy' && b.policySupport === 'maintenance_only') return false;
    if (q) {
      const hay = `${b.name} ${b.family} ${b.tier} ${b.policySupport} ${b.activePreset}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function classifyPresetLocal(browser) {
  const defs = (browser?.optimizations || []).filter((d) => d.kind !== 'maintenance');
  if (defs.length === 0) return 'maintenance_only';
  const cur = browser?.currentValues || {};
  const matches = (presetName) => defs.every((d) => {
    const cv = cur[d.id] === undefined ? null : cur[d.id];
    const tv = d.presetDefaults?.[presetName] === undefined ? null : d.presetDefaults[presetName];
    return cv === tv;
  });
  if (matches('pro')) return 'pro';
  if (matches('safe_balanced')) return 'safe_balanced';
  if (matches('default')) return 'default';
  return 'custom';
}

export function computePresetDeltaLocal(browser, targetPreset = 'pro') {
  const defs = browser?.optimizations || [];
  const cur = browser?.currentValues || {};
  const items = [];
  let requiresClosed = false;

  for (const d of defs) {
    const targetVal = d.presetDefaults?.[targetPreset] ?? null;
    if (d.kind === 'maintenance') {
      if (targetVal === true) {
        items.push({
          id: d.id,
          label: d.label,
          kind: d.kind,
          fromLabel: 'Skip',
          toLabel: 'Run Safely',
          impactTags: d.impactTags || [],
          requiresClosed: Boolean(d.requiresClosed),
          needsAdmin: Boolean(d.needsAdmin),
          tradeoff: d.tradeoff || ''
        });
        if (d.requiresClosed) requiresClosed = true;
      }
      continue;
    }
    const curVal = cur[d.id] === undefined ? null : cur[d.id];
    if (curVal !== targetVal) {
      items.push({
        id: d.id,
        label: d.label,
        kind: d.kind,
        fromLabel: formatPolicyValueLabel(d, curVal),
        toLabel: formatPolicyValueLabel(d, targetVal),
        impactTags: d.impactTags || [],
        requiresClosed: Boolean(d.requiresClosed),
        needsAdmin: Boolean(d.needsAdmin),
        tradeoff: d.tradeoff || ''
      });
      if (d.requiresClosed) requiresClosed = true;
    }
  }

  return {
    browserId: browser?.id,
    browserName: browser?.name,
    isRunning: Boolean(browser?.isRunning),
    targetPreset,
    items,
    requiresClosed
  };
}
