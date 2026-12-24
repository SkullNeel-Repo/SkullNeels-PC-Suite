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
const MAX_BACKUP_BYTES = 512 * 1024;
const ALLOWED_APP_SETTINGS_KEYS = new Set([
  'theme',
  'hudStyle',
  'hudOpacity',
  'hudBlur',
  'hudScale',
  'hudCompact',
  'hudEnabled',
  'hudPosition',
  'hudMetrics',
  'hudPreset',
  'hudCorner',
  'hudFontSize',
  'hudAccent',
  'hudMode',
  'hudLiteMode',
  'hudPerGameRemember',
  'hudAutoRestore',
  'minimizeToTray',
  'closeToTray',
  'startWithWindows',
  'startMinimized',
  'autoCheckUpdates',
  'checkUpdates',
  'notificationsEnabled',
  'reducedMotion',
  'accentColor',
  'uiScale',
  'compactMode',
  'defaultTab',
  'sidebarCollapsed',
  'language',
  'dnsAutoRollback',
  'gamingAutoHud',
  'gamingAutoProfile',
  'lastNotifiedMaintenanceRunAt',
  'schedulerEnabled',
  'telemetryIntervalMs',
  'units',
  'tempUnit'
]);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeAppSettings(rawSettings) {
  const clean = {};
  for (const key of Object.keys(rawSettings)) {
    if (DANGEROUS_KEYS.has(key) || !ALLOWED_APP_SETTINGS_KEYS.has(key)) continue;
    const val = rawSettings[key];
    if (val === null || typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      if (typeof val === 'string' && val.length > 512) continue;
      clean[key] = val;
    } else if (Array.isArray(val) && val.length <= 64 && val.every(v => typeof v === 'string' && v.length <= 128)) {
      clean[key] = [...val];
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      const entries = Object.entries(val).filter(([k, v]) =>
        !DANGEROUS_KEYS.has(k) &&
        k.length <= 64 &&
        (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
      ).slice(0, 32);
      clean[key] = Object.fromEntries(entries);
    }
  }
  return clean;
}

function isValidIpString(val) {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  if (!s || s.length > 64) return false;
  return /^[0-9a-fA-F:.]+$/.test(s);
}

function sanitizeDnsProfiles(list) {
  return list
    .filter(p => p && typeof p === 'object' && !Array.isArray(p) && typeof p.name === 'string' && p.name.trim())
    .slice(0, 64)
    .map(p => {
      const clean = {
        id: typeof p.id === 'string' ? p.id.slice(0, 80) : undefined,
        name: p.name.trim().slice(0, 80),
        ipv4: Array.isArray(p.ipv4) ? p.ipv4.filter(isValidIpString).slice(0, 4) : [],
        ipv6: Array.isArray(p.ipv6) ? p.ipv6.filter(isValidIpString).slice(0, 4) : []
      };
      if (typeof p.dohTemplate === 'string' && p.dohTemplate.trim()) {
        clean.dohTemplate = p.dohTemplate.trim().slice(0, 256);
      }
      if (typeof p.linkIpUrl === 'string' && p.linkIpUrl.trim()) {
        clean.linkIpUrl = p.linkIpUrl.trim().slice(0, 512);
      }
      if (typeof p.description === 'string') {
        clean.description = p.description.slice(0, 240);
      }
      return clean;
    });
}

function sanitizeGameProfiles(list) {
  return list
    .filter(g => g && typeof g === 'object' && !Array.isArray(g))
    .filter(g => (typeof g.exeName === 'string' && g.exeName.trim()) || (typeof g.name === 'string' && g.name.trim()))
    .slice(0, 200)
    .map(g => {
      const out = {};
      for (const [k, v] of Object.entries(g)) {
        if (DANGEROUS_KEYS.has(k) || k.length > 64) continue;
        if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          out[k] = typeof v === 'string' ? v.slice(0, 512) : v;
        }
      }
      return out;
    });
}

function sanitizeSocketPolicyList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(item => {
      if (typeof item === 'string') return item.trim().length > 0 && item.length <= 260;
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return typeof item.processName === 'string' || typeof item.path === 'string' || typeof item.remoteIp === 'string' || typeof item.id === 'string';
      }
      return false;
    })
    .slice(0, 200)
    .map(item => {
      if (typeof item === 'string') return item.trim();
      const out = {};
      for (const [k, v] of Object.entries(item)) {
        if (DANGEROUS_KEYS.has(k) || k.length > 64) continue;
        if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          out[k] = typeof v === 'string' ? v.slice(0, 512) : v;
        }
      }
      return out;
    });
}

function importSuiteProfile(rawPayload, userDataPath) {
  let payload = rawPayload;
  if (typeof rawPayload === 'string') {
    if (Buffer.byteLength(rawPayload, 'utf8') > MAX_BACKUP_BYTES) {
      return { success: false, error: 'Profile backup exceeds maximum allowed size (512 KB).' };
    }
    try {
      payload = JSON.parse(rawPayload);
    } catch {
      return { success: false, error: 'Invalid JSON syntax in profile backup.' };
    }
  } else if (rawPayload && typeof rawPayload === 'object') {
    let serializedBytes = 0;
    try {
      serializedBytes = Buffer.byteLength(JSON.stringify(rawPayload), 'utf8');
    } catch {
      return { success: false, error: 'Profile backup payload could not be serialized.' };
    }
    if (serializedBytes > MAX_BACKUP_BYTES) {
      return { success: false, error: 'Profile backup exceeds maximum allowed size (512 KB).' };
    }
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { success: false, error: 'Profile backup must be a JSON object.' };
  }
  if (
    Number(payload.schemaVersion) !== BACKUP_SCHEMA_VERSION ||
    !payload.data ||
    typeof payload.data !== 'object' ||
    Array.isArray(payload.data)
  ) {
    return { success: false, error: 'Unsupported or missing Suite profile schemaVersion.' };
  }

  const importedSections = [];
  const { appSettings, customDnsProfiles, gameProfiles: importedGames, socketPolicy } = payload.data;

  const appSettingsPath = appPaths.getCanonicalFilePath('app_settings.json', userDataPath);
  const socketPolicyPath = appPaths.getCanonicalFilePath('socket_guard_policy.json', userDataPath);
  const dnsProfilesPath = appPaths.getCanonicalFilePath('custom_dns_profiles.json', userDataPath);
  const gameProfilesPath = appPaths.getCanonicalFilePath('game_profiles.json', userDataPath);

  const fileSnapshots = new Map();
  const snapshotFile = (filePath) => {
    if (fileSnapshots.has(filePath)) return;
    try {
      if (fs.existsSync(filePath)) {
        fileSnapshots.set(filePath, { exists: true, content: fs.readFileSync(filePath, 'utf8') });
      } else {
        fileSnapshots.set(filePath, { exists: false, content: '' });
      }
    } catch {}
  };

  try {
    if (appSettings && typeof appSettings === 'object' && !Array.isArray(appSettings)) {
      snapshotFile(appSettingsPath);
      const existing = readJsonResilientSync(appSettingsPath, {});
      const cleanIncoming = sanitizeAppSettings(appSettings);
      const merged = { ...(existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}), ...cleanIncoming };
      writeJsonAtomicSync(appSettingsPath, merged);
      importedSections.push('appSettings');
    }

    if (Array.isArray(customDnsProfiles)) {
      snapshotFile(dnsProfilesPath);
      const safeProfiles = sanitizeDnsProfiles(customDnsProfiles);
      dns.saveCustomProfiles(safeProfiles, userDataPath);
      importedSections.push('customDnsProfiles');
    }

    if (Array.isArray(importedGames)) {
      snapshotFile(gameProfilesPath);
      const safeGames = sanitizeGameProfiles(importedGames);
      gameProfiles.saveGameProfiles(safeGames, userDataPath);
      importedSections.push('gameProfiles');
    }

    if (socketPolicy && typeof socketPolicy === 'object' && !Array.isArray(socketPolicy)) {
      snapshotFile(socketPolicyPath);
      const cleanPolicy = {
        blocked: sanitizeSocketPolicyList(socketPolicy.blocked),
        trustedFalsePositives: sanitizeSocketPolicyList(socketPolicy.trustedFalsePositives)
      };
      writeJsonAtomicSync(socketPolicyPath, cleanPolicy);
      importedSections.push('socketPolicy');
    }
  } catch (err) {
    for (const [filePath, snap] of fileSnapshots.entries()) {
      try {
        if (snap.exists) {
          fs.writeFileSync(filePath, snap.content, 'utf8');
        } else if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch {}
    }
    return { success: false, error: `Failed to import profile backup; changes rolled back: ${err?.message || 'write error'}` };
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
