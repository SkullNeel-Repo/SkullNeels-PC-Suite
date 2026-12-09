/**
 * 1-Click System Health Score & Guided Maintenance Wizard Engine.
 * Evaluates system telemetry, storage, startup load, crash stability, SMART health,
 * and DNS privacy into a 0-100 score + safe-by-default remediation plan.
 */

function clampScore(n) {
  return Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
}

/**
 * Pure health score and guided maintenance planner.
 * Strictly honors the 4-tier safety model: only safe_recommended items are pre-selected by default.
 */
function computeSystemHealthScore(snapshot = {}) {
  const deductions = [];
  const actions = [];
  let score = 100;

  // 1. Storage Free Space (OS drive & data drives)
  const drives = Array.isArray(snapshot.drives) ? snapshot.drives : [];
  const criticalDrives = drives.filter(d => Number(d.usedPercent) >= 90);
  const tightDrives = drives.filter(d => Number(d.usedPercent) >= 80 && Number(d.usedPercent) < 90);
  if (criticalDrives.length > 0) {
    score -= 18;
    deductions.push({ area: 'Storage', points: -18, detail: `${criticalDrives.map(d => d.root || d.drive).join(', ')} over 90% full.` });
    actions.push({
      id: 'wizard_quick_clean',
      title: 'Run Safe Quick Clean Cache',
      description: 'Clears Windows temp, browser caches, thumbnails, and stale logs safely without touching personal files.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'quick_clean',
      impact: 'High'
    });
  } else if (tightDrives.length > 0) {
    score -= 8;
    deductions.push({ area: 'Storage', points: -8, detail: `${tightDrives.map(d => d.root || d.drive).join(', ')} above 80% capacity.` });
    actions.push({
      id: 'wizard_quick_clean',
      title: 'Run Safe Quick Clean Cache',
      description: 'Reclaims temporary cache clutter and keeps SSD free-space headroom healthy.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'quick_clean',
      impact: 'Medium'
    });
  } else {
    actions.push({
      id: 'wizard_quick_clean',
      title: 'Quick Cache Sweep',
      description: 'Light user-mode cleanup of temporary files and Explorer thumbnails.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'quick_clean',
      impact: 'Low'
    });
  }

  // 2. Startup App Bloat
  const startups = Array.isArray(snapshot.startups) ? snapshot.startups : [];
  const enabledStartups = startups.filter(s => s && s.Enabled !== false);
  if (enabledStartups.length >= 10) {
    score -= 12;
    deductions.push({ area: 'Startup', points: -12, detail: `${enabledStartups.length} enabled startup apps slowing boot.` });
    actions.push({
      id: 'wizard_review_startup',
      title: 'Review Heavy Startup Apps',
      description: `You have ${enabledStartups.length} active startup apps. Disable non-essential entries non-destructively via StartupApproved.`,
      tier: 'moderate_optional',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'optimizer',
      impact: 'Medium'
    });
  } else if (enabledStartups.length >= 6) {
    score -= 5;
    deductions.push({ area: 'Startup', points: -5, detail: `${enabledStartups.length} startup apps active.` });
  }

  // 3. RAM Pressure
  const memPct = Number(snapshot.memUsagePercent) || 0;
  if (memPct >= 85) {
    score -= 10;
    deductions.push({ area: 'Memory', points: -10, detail: `High RAM utilization (${memPct}%).` });
    actions.push({
      id: 'wizard_ram_trim',
      title: 'Safe Working-Set RAM Trim',
      description: 'Reclaims idle standby memory outside active games (100% user-mode, skips anti-cheat/game processes).',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'flush_ram',
      impact: 'Medium'
    });
  }

  // 4. SMART Disk Health
  const smartDrives = Array.isArray(snapshot.smartDrives) ? snapshot.smartDrives : [];
  const badSmart = smartDrives.filter(d => d.grade === 'Critical');
  const warnSmart = smartDrives.filter(d => d.grade === 'Warning');
  if (badSmart.length > 0) {
    score -= 22;
    deductions.push({ area: 'Drive Health', points: -22, detail: `${badSmart.length} drive(s) reporting Critical SMART health.` });
    actions.push({
      id: 'wizard_backup_alert',
      title: 'Back Up Drive & Inspect SMART Telemetry',
      description: `Critical SMART health detected on ${badSmart.map(d => d.friendlyName).join(', ')}.`,
      tier: 'caution_advanced',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'overview',
      impact: 'Critical'
    });
  } else if (warnSmart.length > 0) {
    score -= 10;
    deductions.push({ area: 'Drive Health', points: -10, detail: `${warnSmart.length} drive(s) showing elevated wear or temperature.` });
  }

  // 5. Recent System Crashes / BSODs
  const crashCounts = snapshot.crashCounts || {};
  const severeCrashes = (Number(crashCounts.bsodCount) || 0) + (Number(crashCounts.kernelPowerCount) || 0);
  if (severeCrashes >= 2) {
    score -= 15;
    deductions.push({ area: 'Stability', points: -15, detail: `${severeCrashes} BSOD or unexpected Kernel-Power reboot(s) in last 30 days.` });
    actions.push({
      id: 'wizard_crash_doctor',
      title: 'Inspect BSOD & Crash Doctor Report',
      description: 'Review decoded stop codes and recommended driver/BIOS stability fixes.',
      tier: 'moderate_optional',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'checkpoints',
      impact: 'High'
    });
  } else if (severeCrashes === 1) {
    score -= 6;
    deductions.push({ area: 'Stability', points: -6, detail: '1 crash/unexpected reboot logged in the last 30 days.' });
  }

  // 6. DNS Encryption / Privacy
  if (snapshot.dnsDohActive === false) {
    score -= 6;
    deductions.push({ area: 'Network Privacy', points: -6, detail: 'Encrypted DNS-over-HTTPS (DoH) is not active on primary adapter.' });
    actions.push({
      id: 'wizard_dns_flush',
      title: 'Flush Stale Windows DNS Resolver Cache',
      description: 'Clears stale DNS lookups cleanly without disrupting active connections.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'flush_dns',
      impact: 'Low'
    });
  }

  // 7. System Restore Checkpoint Hygiene
  if (snapshot.hasRecentRestorePoint === false) {
    score -= 7;
    deductions.push({ area: 'Recovery', points: -7, detail: 'No recent System Restore checkpoint found.' });
    actions.push({
      id: 'wizard_restore_point',
      title: 'Create Fresh System Restore Point',
      description: 'Captures a native Windows restore snapshot before performing deeper tweaks.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'create_restore_point',
      impact: 'High'
    });
  }

  const finalScore = clampScore(score);
  const grade = finalScore >= 90 ? 'A+'
    : finalScore >= 80 ? 'A'
    : finalScore >= 70 ? 'B'
    : finalScore >= 55 ? 'C'
    : 'D';

  const statusLabel = finalScore >= 85
    ? 'Peak Condition'
    : finalScore >= 70
      ? 'Good — Minor Tuning Available'
      : 'Maintenance Recommended';

  return {
    score: finalScore,
    grade,
    statusLabel,
    deductions,
    actions,
    evaluatedAt: new Date().toISOString()
  };
}

module.exports = {
  computeSystemHealthScore
};
