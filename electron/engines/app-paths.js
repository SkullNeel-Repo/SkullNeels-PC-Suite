const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CANONICAL_APP_DIR_NAME = 'SkullNeelsPCSuite';

const LEGACY_USER_FILES = [
  'tray_settings.json',
  'dns_profiles.json',
  'speedtest_history.json',
  'action_checkpoints.json',
  'suite_config_ledger.json',
  'suite_config_ledger.json.bak',
  'network_security_policy.json',
  'game_profiles.json',
  'game_watcher_settings.json',
  'game_session_digests.json',
  'scheduler_config.json',
  'last_maintenance.json',
  'maintenance_history.json'
];

function normalizeDirKey(dirPath) {
  return path.resolve(String(dirPath || '')).replace(/[\\/]+$/, '').toLowerCase();
}

function ensureDirExists(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch {}
  return dirPath;
}

/**
 * Returns the single canonical user-data directory for SkullNeel's PC Suite
 * (`%LOCALAPPDATA%\SkullNeelsPCSuite` unless overridden).
 */
function getCanonicalUserDataDir(overrideDir) {
  if (typeof overrideDir === 'string' && overrideDir.trim()) {
    return path.resolve(overrideDir.trim());
  }
  const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.tmpdir();
  return path.join(base, CANONICAL_APP_DIR_NAME);
}

/**
 * Returns deduplicated legacy user-data directory candidates (`PCCleanerSuite`, `.pccleaner`),
 * excluding the canonical directory itself.
 */
function getLegacyCandidateDirs(canonicalDir) {
  const resolvedCanonical = normalizeDirKey(canonicalDir || getCanonicalUserDataDir());
  const candidates = [];

  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'PCCleanerSuite'));
  }
  if (process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, 'PCCleanerSuite'));
    candidates.push(path.join(process.env.APPDATA, '.pccleaner'));
  }
  if (process.env.USERPROFILE) {
    candidates.push(path.join(process.env.USERPROFILE, '.pccleaner'));
  }
  const homeDir = os.homedir();
  if (homeDir) {
    candidates.push(path.join(homeDir, '.pccleaner'));
  }
  if (!process.env.LOCALAPPDATA && !process.env.APPDATA) {
    candidates.push(path.join(os.tmpdir(), 'PCCleanerSuite'));
  }

  const seen = new Set([resolvedCanonical]);
  const unique = [];
  for (const dir of candidates) {
    if (!dir || typeof dir !== 'string') continue;
    const resolved = path.resolve(dir);
    const key = normalizeDirKey(resolved);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(resolved);
    }
  }
  return unique;
}

/**
 * Non-destructively copies legacy persisted user files into the canonical user-data directory.
 * Idempotent: never deletes originals and never overwrites files already in the canonical directory.
 */
function migrateLegacyUserData(options = {}) {
  const canonicalDir = getCanonicalUserDataDir(options.canonicalDir);
  const canonicalKey = normalizeDirKey(canonicalDir);
  const legacyDirs = Array.isArray(options.legacyDirs)
    ? options.legacyDirs
        .filter((d) => typeof d === 'string' && d.trim())
        .map((d) => path.resolve(d.trim()))
        .filter((d) => normalizeDirKey(d) !== canonicalKey)
    : getLegacyCandidateDirs(canonicalDir);

  ensureDirExists(canonicalDir);

  const migrated = [];
  const skipped = [];
  const errors = [];

  for (const fileName of LEGACY_USER_FILES) {
    const destPath = path.join(canonicalDir, fileName);
    if (fs.existsSync(destPath)) {
      skipped.push(fileName);
      continue;
    }

    let copied = false;
    for (const legacyDir of legacyDirs) {
      const srcPath = path.join(legacyDir, fileName);
      let tmpPath = null;
      try {
        if (!fs.existsSync(srcPath)) continue;
        const stat = fs.lstatSync(srcPath);
        if (stat.isSymbolicLink() || !stat.isFile()) continue;

        const data = fs.readFileSync(srcPath);
        tmpPath = path.join(canonicalDir, `.${fileName}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`);
        fs.writeFileSync(tmpPath, data, { flag: 'wx', mode: 0o600 });
        try {
          fs.linkSync(tmpPath, destPath);
        } catch (linkErr) {
          if (linkErr && (linkErr.code === 'EEXIST')) {
            throw linkErr;
          }
          if (fs.existsSync(destPath)) {
            const existsErr = /** @type {NodeJS.ErrnoException} */ (new Error('Destination already exists'));
            existsErr.code = 'EEXIST';
            throw existsErr;
          }
          fs.renameSync(tmpPath, destPath);
          tmpPath = null;
        }
        migrated.push({ file: fileName, from: srcPath, to: destPath });
        copied = true;
        break;
      } catch (err) {
        if (err && err.code === 'EEXIST') {
          skipped.push(fileName);
          copied = true;
          break;
        }
        errors.push({ file: fileName, from: srcPath, error: err?.message || String(err) });
      } finally {
        if (tmpPath) {
          try { fs.unlinkSync(tmpPath); } catch {}
        }
      }
    }

    if (!copied) {
      skipped.push(fileName);
    }
  }

  return {
    canonicalDir,
    migrated,
    skipped,
    errors
  };
}

/**
 * Resolves a canonical file path inside the canonical user-data directory (or an explicit override).
 */
function getCanonicalFilePath(fileName, overrideDir) {
  const dir = ensureDirExists(getCanonicalUserDataDir(overrideDir));
  return path.join(dir, String(fileName || ''));
}

/**
 * Returns the dev-mode user-mode telemetry helper cache directory (`<canonicalUserData>/bin`).
 */
function getTelemetryBinDir(overrideDir) {
  return ensureDirExists(path.join(getCanonicalUserDataDir(overrideDir), 'bin'));
}

/**
 * Returns the user-writable scheduled maintenance data directory (`<canonicalUserData>`).
 */
function getMaintenanceDir(overrideDir) {
  return getCanonicalUserDataDir(overrideDir);
}

module.exports = {
  CANONICAL_APP_DIR_NAME,
  LEGACY_USER_FILES,
  getCanonicalUserDataDir,
  getLegacyCandidateDirs,
  migrateLegacyUserData,
  getCanonicalFilePath,
  getTelemetryBinDir,
  getMaintenanceDir
};
