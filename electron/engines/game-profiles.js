const path = require('path');
const appPaths = require('./app-paths');
const { writeJsonAtomicSync, readJsonResilientSync } = require('./engine-utils');
const { isProtectedProcessName } = require('./anticheat-guard');

const PROFILE_FILE_NAME = 'game_profiles.json';
const VALID_POWER_PLANS = new Set(['unchanged', 'balanced', 'high_performance', 'ultimate_performance']);
const VALID_HUD_CORNERS = new Set(['unchanged', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'hidden']);
const PROCESS_NAME_RE = /^[a-zA-Z0-9._\- ]{2,96}$/;

function getProfilesPath(userDataPath) {
  return appPaths.getCanonicalFilePath(PROFILE_FILE_NAME, userDataPath);
}

/**
 * Sanitizes and normalizes a per-game profile entry.
 * Strictly read-only foreground watcher rules — never modifies game processes or anti-cheat services.
 */
function normalizeGameProfile(raw, idx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const rawProc = String(raw.processName || '').trim();
  if (!rawProc || !PROCESS_NAME_RE.test(rawProc)) return null;
  const baseProc = path.basename(rawProc).replace(/\.exe$/i, '').trim();
  if (!baseProc || isProtectedProcessName(baseProc)) return null;

  const powerPlan = VALID_POWER_PLANS.has(raw.powerPlan) ? raw.powerPlan : 'unchanged';
  const hudCorner = VALID_HUD_CORNERS.has(raw.hudCorner) ? raw.hudCorner : 'unchanged';

  return {
    id: String(raw.id || `gp-${baseProc.toLowerCase()}-${idx}`).slice(0, 64),
    name: String(raw.name || baseProc).trim().slice(0, 80),
    processName: `${baseProc}.exe`,
    enabled: raw.enabled !== false,
    powerPlan,
    hudCorner,
    dnsPresetId: String(raw.dnsPresetId || 'unchanged').trim().slice(0, 64),
    autoShowHud: Boolean(raw.autoShowHud),
    notes: String(raw.notes || '').trim().slice(0, 180)
  };
}

function loadGameProfiles(userDataPath) {
  const file = getProfilesPath(userDataPath);
  const raw = readJsonResilientSync(file, []);
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => normalizeGameProfile(item, idx)).filter(Boolean);
}

function saveGameProfiles(profiles, userDataPath) {
  const file = getProfilesPath(userDataPath);
  const clean = (Array.isArray(profiles) ? profiles : [])
    .slice(0, 64)
    .map((item, idx) => normalizeGameProfile(item, idx))
    .filter(Boolean);
  writeJsonAtomicSync(file, clean);
  return { success: true, profiles: clean };
}

/**
 * Pure read-only foreground watcher matcher.
 * Given the currently active foreground process name (from user-mode GetForegroundWindow/telemetry),
 * returns the matched enabled game profile or null.
 */
function evaluateActiveGameProfile(foregroundProcessName, profiles = []) {
  const proc = String(foregroundProcessName || '').trim().toLowerCase().replace(/\.exe$/i, '');
  if (!proc || !Array.isArray(profiles) || profiles.length === 0) {
    return { matched: false, profile: null };
  }
  for (const p of profiles) {
    if (!p || p.enabled === false) continue;
    const target = String(p.processName || '').trim().toLowerCase().replace(/\.exe$/i, '');
    if (target && target === proc) {
      return { matched: true, profile: p };
    }
  }
  return { matched: false, profile: null };
}

module.exports = {
  normalizeGameProfile,
  loadGameProfiles,
  saveGameProfiles,
  evaluateActiveGameProfile
};
