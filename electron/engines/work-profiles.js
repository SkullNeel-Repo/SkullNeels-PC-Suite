const path = require('path');
const fs = require('fs');
const { getCanonicalUserDataDir } = require('./app-paths');
const { writeJsonAtomicSync, readJsonResilientSync } = require('./engine-utils');
const anticheatGuard = require('./anticheat-guard');
const configLedger = require('./config-ledger');
const universalSuite = require('./universal-suite');

const WORK_PROFILES_FILENAME = 'work_profiles.json';
const VALID_POWER_PLANS = new Set(['unchanged', 'balanced', 'high-performance', 'power-saver']);
const POWER_PLAN_GUID_HINTS = {
  balanced: '381b4222-f694-41f0-9685-ff5bb260df2e',
  'high-performance': '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c',
  'power-saver': 'a1841308-3541-4fab-bc81-f71556f20b4a'
};
const VALID_TRIGGERS = new Set(['manual', 'ac', 'battery', 'app']);

const DEFAULT_WORK_PROFILES = [
  {
    id: 'work-focus-ac',
    name: 'Focus Work (Plugged In)',
    triggerType: 'ac',
    triggerApps: ['Code.exe', 'devenv.exe'],
    powerPlan: 'balanced',
    focusAssistHint: true,
    pauseSyncAdvisory: false,
    enabled: false,
    isBuiltIn: true
  },
  {
    id: 'work-meeting-calls',
    name: 'Meetings & Calls',
    triggerType: 'app',
    triggerApps: ['Teams.exe', 'Zoom.exe', 'obs64.exe'],
    powerPlan: 'balanced',
    focusAssistHint: true,
    pauseSyncAdvisory: true,
    enabled: false,
    isBuiltIn: true
  },
  {
    id: 'work-battery-saver',
    name: 'On Battery Endurance',
    triggerType: 'battery',
    triggerApps: [],
    powerPlan: 'power-saver',
    focusAssistHint: false,
    pauseSyncAdvisory: true,
    enabled: false,
    isBuiltIn: true
  }
];

function getWorkProfilesPath(userDataPath) {
  const dir = (typeof userDataPath === 'string' && userDataPath.trim())
    ? path.resolve(userDataPath.trim())
    : getCanonicalUserDataDir();
  return path.join(dir, WORK_PROFILES_FILENAME);
}

function getActiveWorkStatePath(userDataPath) {
  const dir = (typeof userDataPath === 'string' && userDataPath.trim())
    ? path.resolve(userDataPath.trim())
    : getCanonicalUserDataDir();
  return path.join(dir, 'active_work_profile.json');
}

function normalizeWorkProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 60);
  if (!name) return null;

  const triggerType = VALID_TRIGGERS.has(raw.triggerType) ? raw.triggerType : 'manual';
  const powerPlan = VALID_POWER_PLANS.has(raw.powerPlan) ? raw.powerPlan : 'unchanged';
  const rawApps = Array.isArray(raw.triggerApps) ? raw.triggerApps : [];
  const triggerApps = [];
  const rejectedApps = [];

  for (const app of rawApps) {
    const clean = path.basename(String(app || '').trim());
    if (!clean) continue;
    const exeName = clean.toLowerCase().endsWith('.exe') ? clean : `${clean}.exe`;
    if (anticheatGuard.isProtectedProcessName(exeName)) {
      rejectedApps.push(exeName);
      continue;
    }
    if (!triggerApps.some((a) => a.toLowerCase() === exeName.toLowerCase())) {
      triggerApps.push(exeName.slice(0, 80));
    }
  }

  return {
    id: String(raw.id || `work-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`).trim().slice(0, 64),
    name,
    triggerType,
    triggerApps: triggerApps.slice(0, 12),
    rejectedApps,
    powerPlan,
    focusAssistHint: Boolean(raw.focusAssistHint),
    pauseSyncAdvisory: Boolean(raw.pauseSyncAdvisory),
    enabled: Boolean(raw.enabled),
    isBuiltIn: Boolean(raw.isBuiltIn)
  };
}

function loadWorkProfiles(userDataPath) {
  const raw = readJsonResilientSync(getWorkProfilesPath(userDataPath), null);
  const profiles = Array.isArray(raw) && raw.length > 0
    ? raw.map(normalizeWorkProfile).filter(Boolean)
    : DEFAULT_WORK_PROFILES.map((p) => ({ ...p }));
  const active = readJsonResilientSync(getActiveWorkStatePath(userDataPath), null);
  return {
    ok: true,
    profiles,
    activeProfile: active && active.profile ? active : null
  };
}

function saveWorkProfiles(profiles, userDataPath) {
  if (!Array.isArray(profiles)) {
    return { ok: false, error: 'Profiles must be an array.' };
  }
  const normalized = [];
  const rejectedApps = [];
  for (const raw of profiles.slice(0, 20)) {
    const p = normalizeWorkProfile(raw);
    if (!p) continue;
    if (p.rejectedApps.length > 0) rejectedApps.push(...p.rejectedApps);
    const { rejectedApps: _ignored, ...clean } = p;
    normalized.push(clean);
  }
  writeJsonAtomicSync(getWorkProfilesPath(userDataPath), normalized);
  return {
    ok: true,
    profiles: normalized,
    rejectedApps
  };
}

function evaluateWorkProfileTrigger(context = {}, userDataPath) {
  const { profiles } = loadWorkProfiles(userDataPath);
  const onAc = typeof context.onAcPower === 'boolean' ? context.onAcPower : null;
  const fgExe = path.basename(String(context.foregroundProcess || '').trim()).toLowerCase();

  // Never trigger on protected/anti-cheat/game-launcher processes
  if (fgExe && anticheatGuard.isProtectedProcessName(fgExe)) {
    return { matched: false, profile: null, reason: 'protected-process-ignored' };
  }

  // App-specific enabled profiles take precedence over power triggers
  if (fgExe) {
    const appMatch = profiles.find((p) =>
      p.enabled && p.triggerType === 'app' &&
      p.triggerApps.some((a) => a.toLowerCase() === fgExe || a.toLowerCase().replace(/\.exe$/i, '') === fgExe.replace(/\.exe$/i, ''))
    );
    if (appMatch) return { matched: true, profile: appMatch, reason: `app:${fgExe}` };
  }

  if (onAc === true) {
    const acMatch = profiles.find((p) => p.enabled && p.triggerType === 'ac');
    if (acMatch) return { matched: true, profile: acMatch, reason: 'ac-power' };
  } else if (onAc === false) {
    const batMatch = profiles.find((p) => p.enabled && p.triggerType === 'battery');
    if (batMatch) return { matched: true, profile: batMatch, reason: 'battery-power' };
  }

  return { matched: false, profile: null, reason: 'no-match' };
}

async function resolvePowerPlanGuid(planKey, listPlansFn) {
  if (!planKey || planKey === 'unchanged') return null;
  const listed = await listPlansFn();
  const plans = Array.isArray(listed?.plans) ? listed.plans : [];
  const activePlan = plans.find((p) => p.active) || null;
  const match = plans.find((p) => {
    if (planKey === 'balanced') return p.profileType === 'balanced' || /balanced/i.test(p.name);
    if (planKey === 'high-performance') return p.profileType === 'performance' || /high performance/i.test(p.name);
    if (planKey === 'power-saver') return p.profileType === 'saver' || /power saver|eco/i.test(p.name);
    return false;
  });
  return {
    targetGuid: match?.guid || POWER_PLAN_GUID_HINTS[planKey] || null,
    targetName: match?.name || planKey,
    previousGuid: activePlan?.guid || null,
    previousName: activePlan?.name || 'Balanced'
  };
}

async function applyWorkProfile(profileId, options = {}) {
  const userDataPath = options.userDataPath;
  const listPlansFn = options.listPowerPlans || universalSuite.listPowerPlans;
  const setPlanFn = options.setActivePowerPlan || universalSuite.setActivePowerPlan;

  const { profiles } = loadWorkProfiles(userDataPath);
  const profile = profiles.find((p) => p.id === profileId) || null;
  if (!profile) {
    return { ok: false, error: `Work profile not found: ${profileId}` };
  }

  const appliedActions = [];
  const advisories = [];
  const existingActive = readJsonResilientSync(getActiveWorkStatePath(userDataPath), null);
  const existingBaseline = existingActive && existingActive.profile && existingActive.baseline
    ? existingActive.baseline
    : null;

  let baseline = {
    powerPlanGuid: existingBaseline?.powerPlanGuid || null,
    powerPlanName: existingBaseline?.powerPlanName || null
  };

  if (profile.powerPlan && profile.powerPlan !== 'unchanged') {
    const resolved = await resolvePowerPlanGuid(profile.powerPlan, listPlansFn);
    if (resolved?.targetGuid) {
      if (!baseline.powerPlanGuid) {
        baseline.powerPlanGuid = resolved.previousGuid;
        baseline.powerPlanName = resolved.previousName;
      }
      const switchRes = await setPlanFn(resolved.targetGuid);
      if (!switchRes?.ok) {
        return { ok: false, error: switchRes?.error || 'Failed to switch Windows power plan.' };
      }
      appliedActions.push(`Power plan set to ${resolved.targetName}`);

      await configLedger.recordSuiteChange({
        id: `work_profile:${profile.id}`,
        kind: 'work_profile',
        target: profile.id,
        label: `Work Profile: ${profile.name}`,
        category: 'Work Profiles',
        originalState: {
          powerPlanGuid: baseline.powerPlanGuid,
          powerPlanName: baseline.powerPlanName,
          active: false
        },
        currentState: {
          powerPlanGuid: resolved.targetGuid,
          powerPlanName: resolved.targetName,
          active: true
        },
        reversible: Boolean(baseline.powerPlanGuid)
      }, userDataPath);
    }
  }

  if (profile.focusAssistHint) {
    advisories.push('Tip: Enable Windows Do Not Disturb (Win + N) to mute notifications during focus sessions.');
  }
  if (profile.pauseSyncAdvisory) {
    advisories.push('Tip: Consider pausing OneDrive/Dropbox sync temporarily while on calls or battery.');
  }

  const activeRecord = {
    profile,
    baseline,
    appliedActions,
    advisories,
    activatedAt: new Date().toISOString()
  };
  writeJsonAtomicSync(getActiveWorkStatePath(userDataPath), activeRecord);

  return {
    ok: true,
    activeProfile: activeRecord,
    appliedActions,
    advisories
  };
}

async function revertWorkProfile(options = {}) {
  const userDataPath = options.userDataPath;
  const setPlanFn = options.setActivePowerPlan || universalSuite.setActivePowerPlan;
  const active = readJsonResilientSync(getActiveWorkStatePath(userDataPath), null);

  if (!active || !active.profile) {
    return { ok: true, revertedCleanly: true, alreadyInactive: true };
  }

  let revertedCleanly = true;
  let revertError = '';

  if (active.baseline?.powerPlanGuid && !options.skipPowerRestore) {
    const res = await setPlanFn(active.baseline.powerPlanGuid);
    if (!res?.ok) {
      revertedCleanly = false;
      revertError = res?.error || 'Unable to restore previous Windows power plan.';
    }
  }

  if (revertedCleanly) {
    try {
      const statePath = getActiveWorkStatePath(userDataPath);
      if (fs.existsSync(statePath)) fs.unlinkSync(statePath);
    } catch {
      writeJsonAtomicSync(getActiveWorkStatePath(userDataPath), null);
    }
    if (active.baseline?.powerPlanGuid) {
      await configLedger.recordSuiteChange({
        id: `work_profile:${active.profile.id}`,
        kind: 'work_profile',
        target: active.profile.id,
        label: `Work Profile: ${active.profile.name}`,
        category: 'Work Profiles',
        originalState: {
          powerPlanGuid: active.baseline.powerPlanGuid,
          powerPlanName: active.baseline.powerPlanName,
          active: false
        },
        currentState: {
          powerPlanGuid: active.baseline.powerPlanGuid,
          powerPlanName: active.baseline.powerPlanName,
          active: false
        },
        reversible: true
      }, userDataPath);
    }
  }

  return {
    ok: revertedCleanly,
    revertedCleanly,
    revertError,
    profileId: active.profile.id,
    restoredPowerPlan: active.baseline?.powerPlanName || null
  };
}

module.exports = {
  WORK_PROFILES_FILENAME,
  DEFAULT_WORK_PROFILES,
  normalizeWorkProfile,
  loadWorkProfiles,
  saveWorkProfiles,
  evaluateWorkProfileTrigger,
  applyWorkProfile,
  revertWorkProfile
};
