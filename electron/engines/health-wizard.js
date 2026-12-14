/**
 * 1-Click System Health Score & Guided Maintenance Wizard Engine.
 * Evaluates system telemetry, storage, cache/DNS hygiene, startup load, crash stability,
 * SMART health, DNS privacy, and restore checkpoint hygiene into a 0-100 score +
 * actionable safe-by-default remediation plan that genuinely updates & clears resolved items.
 */

const appPaths = require('./app-paths');
const { writeJsonAtomicSync, readJsonResilientSync } = require('./engine-utils');

const HEALTH_STATE_FILE = 'health_wizard_state.json';
const FRESH_24H_MS = 24 * 60 * 60 * 1000;
const FRESH_2H_MS = 2 * 60 * 60 * 1000;

function clampScore(n) {
  return Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
}

function getStateFilePath(userDataPath) {
  return appPaths.getCanonicalFilePath(HEALTH_STATE_FILE, userDataPath);
}

function loadMaintenanceState(userDataPath) {
  const empty = {
    lastQuickCleanAt: 0,
    lastQuickCleanNote: '',
    lastDnsFlushAt: 0,
    lastDnsFlushNote: '',
    lastRamTrimAt: 0,
    lastRamTrimNote: '',
    lastRestorePointAt: 0,
    lastRestorePointNote: ''
  };
  if (!userDataPath) return empty;
  try {
    const raw = readJsonResilientSync(getStateFilePath(userDataPath), empty);
    return { ...empty, ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch {
    return empty;
  }
}

function recordMaintenanceCompletion(kind, userDataPath, meta = {}) {
  const current = loadMaintenanceState(userDataPath);
  const now = Number(meta.timestamp) || Date.now();
  const note = String(meta.note || '').trim();
  const next = { ...current };

  if (kind === 'quick_clean') {
    next.lastQuickCleanAt = now;
    next.lastQuickCleanNote = note || 'Cache cleaned';
  } else if (kind === 'flush_dns') {
    next.lastDnsFlushAt = now;
    next.lastDnsFlushNote = note || 'DNS resolver cache flushed';
  } else if (kind === 'trim_ram' || kind === 'flush_ram') {
    next.lastRamTrimAt = now;
    next.lastRamTrimNote = note || 'Idle working sets trimmed';
  } else if (kind === 'create_restore_point') {
    next.lastRestorePointAt = now;
    next.lastRestorePointNote = note || 'Restore checkpoint verified';
  }

  if (userDataPath) {
    try {
      writeJsonAtomicSync(getStateFilePath(userDataPath), next);
    } catch {}
  }
  return next;
}

function isFreshTimestamp(ts, windowMs, nowMs = Date.now()) {
  const n = Number(ts) || 0;
  return n > 0 && (nowMs - n) >= 0 && (nowMs - n) <= windowMs;
}

/**
 * Pure health score and guided maintenance planner.
 * Strictly honors the 4-tier safety model: only safe_recommended items are pre-selected by default.
 * Completed safe maintenance steps clear their deductions, increase the score, and move from
 * pending `actions` into `resolvedActions`.
 */
function computeSystemHealthScore(snapshot = {}) {
  const deductions = [];
  const actions = [];
  const resolvedActions = [];
  let score = 100;
  const nowMs = Number(snapshot.nowMs) || Date.now();
  const maint = (snapshot.maintenanceState && typeof snapshot.maintenanceState === 'object')
    ? snapshot.maintenanceState
    : {};

  const quickCleanFresh = isFreshTimestamp(maint.lastQuickCleanAt, FRESH_24H_MS, nowMs);
  const dnsFlushFresh = isFreshTimestamp(maint.lastDnsFlushAt, FRESH_24H_MS, nowMs);
  const ramTrimFresh = isFreshTimestamp(maint.lastRamTrimAt, FRESH_2H_MS, nowMs);
  const restorePointFresh = isFreshTimestamp(maint.lastRestorePointAt, FRESH_24H_MS, nowMs);

  // 1. Storage Free Space & Temp Cache Hygiene
  const drives = Array.isArray(snapshot.drives) ? snapshot.drives : [];
  const criticalDrives = drives.filter((d) => Number(d.usedPercent) >= 90);
  const tightDrives = drives.filter((d) => Number(d.usedPercent) >= 80 && Number(d.usedPercent) < 90);

  if (criticalDrives.length > 0) {
    const penalty = quickCleanFresh ? 13 : 18;
    score -= penalty;
    deductions.push({
      id: 'ded_storage_critical',
      area: 'Storage',
      points: -penalty,
      detail: `${criticalDrives.map((d) => d.root || d.drive).join(', ')} over 90% full${quickCleanFresh ? ' (temp cache swept)' : ''}.`
    });
    if (quickCleanFresh) {
      resolvedActions.push({
        id: 'wizard_quick_clean',
        title: 'Safe Quick Clean Cache',
        pointsRecovered: 5,
        note: maint.lastQuickCleanNote || 'Temp & browser caches swept',
        completedAt: new Date(maint.lastQuickCleanAt).toISOString()
      });
    } else {
      actions.push({
        id: 'wizard_quick_clean',
        title: 'Run Safe Quick Clean Cache',
        description: 'Clears Windows temp, browser caches, thumbnails, and stale logs safely without touching personal files.',
        tier: 'safe_recommended',
        defaultSelected: true,
        actionKind: 'quick_clean',
        pointsValue: 5,
        impact: 'High'
      });
    }
  } else if (tightDrives.length > 0) {
    const penalty = quickCleanFresh ? 3 : 8;
    score -= penalty;
    deductions.push({
      id: 'ded_storage_tight',
      area: 'Storage',
      points: -penalty,
      detail: `${tightDrives.map((d) => d.root || d.drive).join(', ')} above 80% capacity${quickCleanFresh ? ' (cache cleaned)' : ''}.`
    });
    if (quickCleanFresh) {
      resolvedActions.push({
        id: 'wizard_quick_clean',
        title: 'Safe Quick Clean Cache',
        pointsRecovered: 5,
        note: maint.lastQuickCleanNote || 'Cache clutter cleared',
        completedAt: new Date(maint.lastQuickCleanAt).toISOString()
      });
    } else {
      actions.push({
        id: 'wizard_quick_clean',
        title: 'Run Safe Quick Clean Cache',
        description: 'Reclaims temporary cache clutter and keeps SSD free-space headroom healthy.',
        tier: 'safe_recommended',
        defaultSelected: true,
        actionKind: 'quick_clean',
        pointsValue: 5,
        impact: 'Medium'
      });
    }
  } else if (quickCleanFresh) {
    resolvedActions.push({
      id: 'wizard_quick_clean',
      title: 'Safe Quick Clean Cache',
      pointsRecovered: 5,
      note: maint.lastQuickCleanNote || 'Temp & thumbnail caches swept',
      completedAt: new Date(maint.lastQuickCleanAt).toISOString()
    });
  } else {
    score -= 5;
    deductions.push({
      id: 'ded_cache_hygiene',
      area: 'Cache Hygiene',
      points: -5,
      detail: 'Temporary Windows & thumbnail cache sweep due.'
    });
    actions.push({
      id: 'wizard_quick_clean',
      title: 'Run Safe Quick Clean Cache',
      description: 'Light user-mode sweep of Windows temp files, stale logs, and Explorer thumbnails.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'quick_clean',
      pointsValue: 5,
      impact: 'Medium'
    });
  }

  // 2. Startup App Bloat (counts only active/immediate startups — delayed or paused apps do not penalize boot)
  const startups = Array.isArray(snapshot.startups) ? snapshot.startups : [];
  const enabledStartups = startups.filter((s) => {
    if (!s) return false;
    if (s.Status === 'paused' || s.Status === 'delayed') return false;
    if (Number(s.DelayedSeconds) > 0) return false;
    return s.Enabled !== false;
  });
  if (enabledStartups.length >= 10) {
    score -= 12;
    deductions.push({
      id: 'ded_startup_high',
      area: 'Startup',
      points: -12,
      detail: `${enabledStartups.length} active startup apps slowing boot.`
    });
    actions.push({
      id: 'wizard_review_startup',
      title: 'Review Heavy Startup Apps',
      description: `You have ${enabledStartups.length} active startup apps. Delay or pause non-essential entries non-destructively via StartupApproved.`,
      tier: 'optional',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'optimizer',
      targetSubTab: 'startup',
      pointsValue: 12,
      impact: 'Medium'
    });
  } else if (enabledStartups.length >= 6) {
    score -= 5;
    deductions.push({
      id: 'ded_startup_med',
      area: 'Startup',
      points: -5,
      detail: `${enabledStartups.length} startup apps active at sign-in.`
    });
    actions.push({
      id: 'wizard_review_startup',
      title: 'Trim Boot Startup Queue',
      description: `${enabledStartups.length} apps launch immediately at logon. Set non-critical entries to +45s Delayed or Paused.`,
      tier: 'optional',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'optimizer',
      targetSubTab: 'startup',
      pointsValue: 5,
      impact: 'Low'
    });
  }

  // 3. RAM Pressure
  const memPct = Number(snapshot.memUsagePercent) || 0;
  if (memPct >= 85 && !ramTrimFresh) {
    score -= 10;
    deductions.push({
      id: 'ded_memory_pressure',
      area: 'Memory',
      points: -10,
      detail: `High RAM utilization (${memPct}%).`
    });
    actions.push({
      id: 'wizard_ram_trim',
      title: 'Safe Working-Set RAM Trim',
      description: 'Reclaims idle standby memory outside active games (100% user-mode, skips anti-cheat/game processes).',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'trim_ram',
      pointsValue: 10,
      impact: 'Medium'
    });
  } else if (ramTrimFresh) {
    resolvedActions.push({
      id: 'wizard_ram_trim',
      title: 'Safe Working-Set RAM Trim',
      pointsRecovered: memPct >= 85 ? 10 : 4,
      note: maint.lastRamTrimNote || 'Idle working sets compacted',
      completedAt: new Date(maint.lastRamTrimAt).toISOString()
    });
  }

  // 4. SMART Disk Health
  const smartDrives = Array.isArray(snapshot.smartDrives) ? snapshot.smartDrives : [];
  const badSmart = smartDrives.filter((d) => d.grade === 'Critical');
  const warnSmart = smartDrives.filter((d) => d.grade === 'Warning');
  if (badSmart.length > 0) {
    score -= 22;
    deductions.push({
      id: 'ded_smart_critical',
      area: 'Drive Health',
      points: -22,
      detail: `${badSmart.length} drive(s) reporting Critical SMART health.`
    });
    actions.push({
      id: 'wizard_backup_alert',
      title: 'Back Up Drive & Inspect SMART Telemetry',
      description: `Critical SMART health detected on ${badSmart.map((d) => d.friendlyName).join(', ')}.`,
      tier: 'caution',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'overview',
      pointsValue: 22,
      impact: 'Critical'
    });
  } else if (warnSmart.length > 0) {
    score -= 10;
    deductions.push({
      id: 'ded_smart_warn',
      area: 'Drive Health',
      points: -10,
      detail: `${warnSmart.length} drive(s) showing elevated wear or temperature.`
    });
  }

  // 5. Recent System Crashes / BSODs
  const crashCounts = snapshot.crashCounts || {};
  const severeCrashes = (Number(crashCounts.bsodCount) || 0) + (Number(crashCounts.kernelPowerCount) || 0);
  if (severeCrashes >= 2) {
    score -= 15;
    deductions.push({
      id: 'ded_crashes_high',
      area: 'Stability',
      points: -15,
      detail: `${severeCrashes} BSOD or unexpected Kernel-Power reboot(s) in last 30 days.`
    });
    actions.push({
      id: 'wizard_crash_doctor',
      title: 'Inspect BSOD & Crash Doctor Report',
      description: 'Review decoded stop codes and recommended driver/BIOS stability fixes.',
      tier: 'optional',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'checkpoints',
      pointsValue: 15,
      impact: 'High'
    });
  } else if (severeCrashes === 1) {
    score -= 6;
    deductions.push({
      id: 'ded_crashes_one',
      area: 'Stability',
      points: -6,
      detail: '1 crash/unexpected reboot logged in the last 30 days.'
    });
  }

  // 6. DNS Resolver Cache Hygiene (safe 1-click flush) + Optional Encrypted DoH check
  if (dnsFlushFresh) {
    resolvedActions.push({
      id: 'wizard_dns_flush',
      title: 'Windows DNS Cache Flush',
      pointsRecovered: 4,
      note: maint.lastDnsFlushNote || 'Stale resolver entries flushed',
      completedAt: new Date(maint.lastDnsFlushAt).toISOString()
    });
  } else {
    score -= 4;
    deductions.push({
      id: 'ded_dns_cache',
      area: 'DNS Cache',
      points: -4,
      detail: 'Windows DNS resolver cache has not been refreshed recently.'
    });
    actions.push({
      id: 'wizard_dns_flush',
      title: 'Flush Stale Windows DNS Resolver Cache',
      description: 'Clears stale DNS lookups cleanly without disrupting active connections.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'flush_dns',
      pointsValue: 4,
      impact: 'Low'
    });
  }

  if (snapshot.dnsDohActive === false) {
    score -= 6;
    deductions.push({
      id: 'ded_dns_doh',
      area: 'Network Privacy',
      points: -6,
      detail: 'Encrypted DNS-over-HTTPS (DoH) is not active on primary adapter.'
    });
    actions.push({
      id: 'wizard_enable_doh',
      title: 'Enable Encrypted DNS-over-HTTPS (DoH)',
      description: 'Switch to Cloudflare, Quad9, or AdGuard DoH in DNS & Security to encrypt DNS lookups.',
      tier: 'optional',
      defaultSelected: false,
      actionKind: 'navigate_tab',
      targetTab: 'dns',
      pointsValue: 6,
      impact: 'Medium'
    });
  }

  // 7. System Restore Checkpoint Hygiene
  const hasCheckpoint = snapshot.hasRecentRestorePoint === true || restorePointFresh;
  if (!hasCheckpoint) {
    score -= 7;
    deductions.push({
      id: 'ded_restore_point',
      area: 'Recovery',
      points: -7,
      detail: 'No recent System Restore checkpoint found.'
    });
    actions.push({
      id: 'wizard_restore_point',
      title: 'Create Fresh System Restore Point',
      description: 'Captures a native Windows restore snapshot before performing deeper tweaks.',
      tier: 'safe_recommended',
      defaultSelected: true,
      actionKind: 'create_restore_point',
      pointsValue: 7,
      impact: 'High'
    });
  } else if (restorePointFresh) {
    resolvedActions.push({
      id: 'wizard_restore_point',
      title: 'System Restore Checkpoint',
      pointsRecovered: 7,
      note: maint.lastRestorePointNote || 'Fresh checkpoint verified',
      completedAt: new Date(maint.lastRestorePointAt).toISOString()
    });
  }

  const finalScore = clampScore(score);
  const grade = finalScore >= 90 ? 'A+'
    : finalScore >= 80 ? 'A'
    : finalScore >= 70 ? 'B'
    : finalScore >= 55 ? 'C'
    : 'D';

  const statusLabel = finalScore >= 90
    ? 'Peak Condition'
    : finalScore >= 78
      ? 'Healthy — Quick Polish Ready'
      : 'Maintenance Recommended';

  const executableSafeActions = actions.filter(
    (a) => a.tier === 'safe_recommended' && ['quick_clean', 'flush_dns', 'trim_ram', 'flush_ram', 'create_restore_point'].includes(a.actionKind)
  );
  const potentialSafeGain = executableSafeActions.reduce((acc, a) => acc + (Number(a.pointsValue) || 0), 0);

  return {
    score: finalScore,
    grade,
    statusLabel,
    deductions,
    actions,
    resolvedActions,
    pendingSafeCount: executableSafeActions.length,
    potentialSafeGain,
    evaluatedAt: new Date(nowMs).toISOString()
  };
}

module.exports = {
  computeSystemHealthScore,
  loadMaintenanceState,
  recordMaintenanceCompletion,
  FRESH_24H_MS,
  FRESH_2H_MS
};
