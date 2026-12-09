const fs = require('fs');
const appPaths = require('./app-paths');
const dns = require('./dns');
const gameProfiles = require('./game-profiles');
const { readJsonResilientSync, writeJsonAtomicSync, readPackageVersionSafe } = require('./engine-utils');

const BACKUP_SCHEMA_VERSION = 1;

/**
 * Exports user-configured Suite preferences (theme, HUD settings, custom DNS profiles,
 * per-game profiles, and socket trust policy) into a portable JSON payload.
 * Strips sensitive NextDNS Linked-IP secret URLs by default unless includeSecrets is explicitly true.
 */
function exportSuiteProfile(userDataPath, options = {}) {
  const includeSecrets = Boolean(options.includeSecrets);
  const appSettingsPath = appPaths.getCanonicalFilePath('app_settings.json', userDataPath);
  const socketPolicyPath = appPaths.getCanonicalFilePath('socket_guard_policy.json', userDataPath);

  const appSettings = readJsonResilientSync(appSettingsPath, {});
  const socketPolicy = readJsonResilientSync(socketPolicyPath, { blocked: [], trustedFalsePositives: [] });
  const rawDnsProfiles = dns.loadCustomProfiles(userDataPath);
  const sanitizedDnsProfiles = rawDnsProfiles.map(p => {
    const clone = { ...p };
    if (!includeSecrets) {
      delete clone.linkIpUrl;
      delete clone.linkIpUrlEnc;
    }
    return clone;
  });

  const savedGameProfiles = gameProfiles.loadGameProfiles(userDataPath);

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: "SkullNeel's PC Suite",
    appVersion: readPackageVersionSafe(),
    exportedAt: new Date().toISOString(),
    secretsIncluded: includeSecrets,
    data: {
      appSettings: (appSettings && typeof appSettings === 'object' && !Array.isArray(appSettings)) ? appSettings : {},
      customDnsProfiles: sanitizedDnsProfiles,
      gameProfiles: savedGameProfiles,
      socketPolicy: {
        blocked: Array.isArray(socketPolicy?.blocked) ? socketPolicy.blocked.slice(0, 200) : [],
        trustedFalsePositives: Array.isArray(socketPolicy?.trustedFalsePositives) ? socketPolicy.trustedFalsePositives.slice(0, 200) : []
      }
    }
  };
}

/**
 * Validates and imports a Suite profile JSON backup atomically.
 */
function importSuiteProfile(rawPayload, userDataPath) {
  let payload = rawPayload;
  if (typeof rawPayload === 'string') {
    if (rawPayload.length > 512 * 1024) {
      return { success: false, error: 'Profile backup exceeds maximum allowed size (512 KB).' };
    }
    try {
      payload = JSON.parse(rawPayload);
    } catch {
      return { success: false, error: 'Invalid JSON syntax in profile backup.' };
    }
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { success: false, error: 'Profile backup must be a JSON object.' };
  }
  if (Number(payload.schemaVersion) !== BACKUP_SCHEMA_VERSION || !payload.data || typeof payload.data !== 'object') {
    return { success: false, error: 'Unsupported or missing Suite profile schemaVersion.' };
  }

  const importedSections = [];
  const { appSettings, customDnsProfiles, gameProfiles: importedGames, socketPolicy } = payload.data;

  if (appSettings && typeof appSettings === 'object' && !Array.isArray(appSettings)) {
    const appSettingsPath = appPaths.getCanonicalFilePath('app_settings.json', userDataPath);
    const existing = readJsonResilientSync(appSettingsPath, {});
    const merged = { ...(existing && typeof existing === 'object' ? existing : {}), ...appSettings };
    writeJsonAtomicSync(appSettingsPath, merged);
    importedSections.push('appSettings');
  }

  if (Array.isArray(customDnsProfiles)) {
    const safeProfiles = customDnsProfiles
      .filter(p => p && typeof p === 'object' && typeof p.name === 'string')
      .slice(0, 64);
    dns.saveCustomProfiles(safeProfiles, userDataPath);
    importedSections.push('customDnsProfiles');
  }

  if (Array.isArray(importedGames)) {
    gameProfiles.saveGameProfiles(importedGames, userDataPath);
    importedSections.push('gameProfiles');
  }

  if (socketPolicy && typeof socketPolicy === 'object') {
    const socketPolicyPath = appPaths.getCanonicalFilePath('socket_guard_policy.json', userDataPath);
    const cleanPolicy = {
      blocked: Array.isArray(socketPolicy.blocked) ? socketPolicy.blocked.slice(0, 200) : [],
      trustedFalsePositives: Array.isArray(socketPolicy.trustedFalsePositives) ? socketPolicy.trustedFalsePositives.slice(0, 200) : []
    };
    writeJsonAtomicSync(socketPolicyPath, cleanPolicy);
    importedSections.push('socketPolicy');
  }

  return {
    success: true,
    importedSections,
    restoredAt: new Date().toISOString()
  };
}

module.exports = {
  BACKUP_SCHEMA_VERSION,
  exportSuiteProfile,
  importSuiteProfile
};
