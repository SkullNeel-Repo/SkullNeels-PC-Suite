const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const appPaths = require('./app-paths');

const DPAPI_PREFIX = 'dpapi:v1:';
const LOG_MAX_BYTES = 2 * 1024 * 1024; // 2 MB bounded log file
const LOG_DEFAULT_TAIL = 80;

/**
 * Resolves a Windows system binary to its absolute %SystemRoot%\System32 path
 * to prevent PATH search-order hijacking when running elevated.
 * Falls back to the bare executable name on non-Windows hosts or if missing.
 */
function resolveSystemBinary(binaryName) {
  const clean = String(binaryName || '').trim();
  if (!clean) return '';
  if (process.platform !== 'win32') return clean;

  const winDir = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const lower = clean.toLowerCase();
  const candidates = [];

  if (lower === 'powershell.exe' || lower === 'powershell') {
    candidates.push(path.join(winDir, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'));
  } else {
    const exeName = lower.endsWith('.exe') ? clean : `${clean}.exe`;
    candidates.push(path.join(winDir, 'System32', exeName));
    candidates.push(path.join(winDir, exeName));
  }

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return clean;
}

/**
 * Resiliently extracts and parses the last valid JSON object or array from noisy
 * PowerShell / CLI stdout (tolerates UTF-8 BOM, warning lines, progress text).
 */
function parseLastJsonPayload(rawOutput, fallback = null) {
  if (typeof rawOutput !== 'string') return fallback;
  const cleaned = rawOutput.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return fallback;

  // Fast path: entire stdout is valid JSON
  try {
    return JSON.parse(cleaned);
  } catch {}

  // Scan backwards for balanced JSON object/array blocks
  for (let end = cleaned.length - 1; end >= 0; end--) {
    const endChar = cleaned[end];
    if (endChar !== '}' && endChar !== ']') continue;
    const openChar = endChar === '}' ? '{' : '[';

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = end; i >= 0; i--) {
      const ch = cleaned[i];
      if (inString) {
        if (ch === '"' && !isPrecededByOddBackslashes(cleaned, i)) {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === endChar) {
        depth++;
      } else if (ch === openChar) {
        depth--;
        if (depth === 0) {
          const slice = cleaned.slice(i, end + 1);
          try {
            return JSON.parse(slice);
          } catch {
            break;
          }
        }
      }
    }
  }

  return fallback;
}

function isPrecededByOddBackslashes(str, index) {
  let count = 0;
  for (let i = index - 1; i >= 0 && str[i] === '\\'; i--) {
    count++;
  }
  return (count % 2) === 1;
}

/**
 * Atomically writes a JSON file via temp-file + optional .bak rotation + rename,
 * preventing config corruption if power fails or the process crashes mid-write.
 */
function writeJsonAtomicSync(filePath, data, options = {}) {
  const { backup = true, mode = 0o600, spaces = 2 } = options;
  const targetPath = path.resolve(String(filePath));
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const payload = JSON.stringify(data, null, spaces);
  const tmpPath = `${targetPath}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  try {
    fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode });
    if (backup && fs.existsSync(targetPath)) {
      try {
        fs.copyFileSync(targetPath, `${targetPath}.bak`);
      } catch {}
    }
    fs.renameSync(tmpPath, targetPath);
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

/**
 * Reads a JSON file and automatically recovers from `<file>.bak` if primary is corrupted.
 */
function readJsonResilientSync(filePath, fallback = null) {
  const targetPath = path.resolve(String(filePath));
  for (const candidate of [targetPath, `${targetPath}.bak`]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const raw = fs.readFileSync(candidate, 'utf8').replace(/^\uFEFF/, '');
      if (!raw.trim()) continue;
      return JSON.parse(raw);
    } catch {}
  }
  return fallback;
}

function getSafeStorageApi() {
  try {
    const electron = require('electron');
    if (electron && typeof electron === 'object' && electron.safeStorage) {
      return electron.safeStorage;
    }
  } catch {}
  return null;
}

/**
 * Encrypts a sensitive string using Electron's safeStorage (Windows DPAPI) when available.
 * Returns the original string untouched if empty or already encrypted, or when safeStorage is unavailable.
 */
function encryptSecretValue(plaintext, safeStorageOverride = null) {
  const raw = typeof plaintext === 'string' ? plaintext.trim() : '';
  if (!raw) return '';
  if (raw.startsWith(DPAPI_PREFIX)) return raw;
  const api = safeStorageOverride || getSafeStorageApi();
  try {
    if (api && typeof api.isEncryptionAvailable === 'function' && api.isEncryptionAvailable()) {
      const encryptedBuf = api.encryptString(raw);
      return `${DPAPI_PREFIX}${Buffer.from(encryptedBuf).toString('base64')}`;
    }
  } catch {}
  return raw;
}

/**
 * Decrypts a value produced by encryptSecretValue(), gracefully tolerating legacy plaintext values.
 */
function decryptSecretValue(stored, safeStorageOverride = null) {
  const raw = typeof stored === 'string' ? stored.trim() : '';
  if (!raw) return '';
  if (!raw.startsWith(DPAPI_PREFIX)) return raw;
  const b64 = raw.slice(DPAPI_PREFIX.length);
  const api = safeStorageOverride || getSafeStorageApi();
  try {
    if (api && typeof api.decryptString === 'function') {
      return api.decryptString(Buffer.from(b64, 'base64'));
    }
  } catch {}
  return '';
}

function isEncryptedSecretValue(val) {
  return typeof val === 'string' && val.startsWith(DPAPI_PREFIX);
}

/**
 * Redacts known sensitive URLs/keys before writing structured diagnostic log entries.
 */
function redactLogPayload(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/https?:\/\/link-ip\.nextdns\.io\/[^\s"'`<>)]+/gi, 'https://link-ip.nextdns.io/<REDACTED>')
    .replace(/<keyMaterial>[\s\S]*?<\/keyMaterial>/gi, '<keyMaterial><REDACTED></keyMaterial>')
    .replace(/(Key\s*Content\s*:\s*)([^\r\n"]+)/gi, '$1<REDACTED>');
}

/**
 * Bounded structured JSONL rotating logger (`<userData>/logs/suite.log`, max 2 MB + 1 backup).
 */
function createSuiteLogger(options = {}) {
  const maxBytes = typeof options.maxBytes === 'number' && options.maxBytes >= 1024 ? options.maxBytes : LOG_MAX_BYTES;
  const resolveLogDir = () => {
    const base = options.userDataPath || appPaths.getCanonicalUserDataDir();
    return path.join(base, 'logs');
  };

  function getLogPath() {
    return path.join(resolveLogDir(), 'suite.log');
  }

  function rotateIfNeeded(logPath) {
    try {
      if (!fs.existsSync(logPath)) return;
      const st = fs.statSync(logPath);
      if (st.size < maxBytes) return;
      const backupPath = `${logPath}.1`;
      try {
        if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
      } catch {}
      fs.renameSync(logPath, backupPath);
    } catch {}
  }

  function write(level, scope, message, meta = null) {
    try {
      const logDir = resolveLogDir();
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }
      const logPath = getLogPath();
      rotateIfNeeded(logPath);
      const safeMsg = redactLogPayload(String(message || ''));
      const entry = {
        ts: new Date().toISOString(),
        level: String(level || 'info').toLowerCase(),
        scope: String(scope || 'suite'),
        msg: safeMsg
      };
      if (meta && typeof meta === 'object') {
        try {
          entry.meta = JSON.parse(redactLogPayload(JSON.stringify(meta)));
        } catch {}
      }
      fs.appendFileSync(logPath, JSON.stringify(entry) + '\n', { encoding: 'utf8', mode: 0o600 });
      return true;
    } catch {
      return false;
    }
  }

  function readRecent(maxLines = LOG_DEFAULT_TAIL) {
    try {
      const logPath = getLogPath();
      if (!fs.existsSync(logPath)) return [];
      const raw = fs.readFileSync(logPath, 'utf8');
      const lines = raw.split(/\r?\n/).filter(Boolean);
      const tail = lines.slice(-Math.max(1, Math.min(500, maxLines)));
      return tail.map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return { ts: '', level: 'info', scope: 'raw', msg: redactLogPayload(line) };
        }
      });
    } catch {
      return [];
    }
  }

  return {
    getLogPath,
    info: (scope, msg, meta) => write('info', scope, msg, meta),
    warn: (scope, msg, meta) => write('warn', scope, msg, meta),
    error: (scope, msg, meta) => write('error', scope, msg, meta),
    readRecent
  };
}

const suiteLogger = createSuiteLogger();

function readPackageVersionSafe(pkgPath = path.join(__dirname, '..', '..', 'package.json')) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) {
      return pkg.version.trim();
    }
  } catch {}
  return '0.0.0';
}

module.exports = {
  DPAPI_PREFIX,
  LOG_MAX_BYTES,
  resolveSystemBinary,
  parseLastJsonPayload,
  writeJsonAtomicSync,
  readJsonResilientSync,
  encryptSecretValue,
  decryptSecretValue,
  isEncryptedSecretValue,
  redactLogPayload,
  createSuiteLogger,
  suiteLogger,
  readPackageVersionSafe
};
