const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const appPaths = require('./app-paths');

const CRASH_LOG_VERSION = 1;
const CRASH_LOG_FILENAME = 'offline_crash_log.json';
const MAX_CRASH_LOG_ENTRIES = 50;

const KNOWN_SOURCES = new Set([
  'main_uncaught',
  'main_unhandled_rejection',
  'render_process_gone',
  'telemetry_abnormal_exit',
  'child_process_gone',
  'preload_error',
  'unknown'
]);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function resolveUserDataDir(opts = {}) {
  const userDataPath = typeof opts === 'string' ? opts : opts?.userDataPath;
  if (typeof userDataPath === 'string' && userDataPath.trim()) {
    return path.resolve(userDataPath.trim());
  }
  try {
    const electronMod = require('electron');
    if (electronMod && typeof electronMod === 'object' && electronMod.app && typeof electronMod.app.getPath === 'function') {
      const electronUserData = electronMod.app.getPath('userData');
      if (electronUserData) return path.resolve(electronUserData);
    }
  } catch {}
  return appPaths.getCanonicalUserDataDir();
}

function getCrashLogFilePath(opts = {}) {
  return path.join(resolveUserDataDir(opts), CRASH_LOG_FILENAME);
}

function getCrashLogBackupPath(opts = {}) {
  return `${getCrashLogFilePath(opts)}.bak`;
}

/**
 * Self-contained privacy redactor for crash logs (zero circular imports).
 */
function redactCrashText(rawText, opts = {}) {
  if (typeof rawText !== 'string') return '';
  if (typeof opts?.sanitizer === 'function') {
    try {
      const res = opts.sanitizer(rawText);
      if (typeof res === 'string') return res;
    } catch {}
  }

  let out = rawText.replace(/\0/g, '');
  // Wi-Fi keys
  out = out.replace(/<keyMaterial>[\s\S]*?<\/keyMaterial>/gi, '<keyMaterial><REDACTED_WIFI_KEY></keyMaterial>');
  out = out.replace(/(\bKey\s*Content\s*[:=]\s*)([^\r\n"]+)/gi, '$1<REDACTED_WIFI_KEY>');
  // NextDNS / private DoH URLs
  out = out.replace(/https?:\/\/link-ip\.nextdns\.io\/[^\s"'`<>)]+/gi, 'https://link-ip.nextdns.io/<REDACTED>');
  out = out.replace(
    /https?:\/\/(?:[a-z0-9-]+\.)?dns\.nextdns\.io\/(?!dns-query(?:[/?#\s"'`<>)]|$))[^\s"'`<>)]+/gi,
    'https://dns.nextdns.io/<REDACTED>'
  );
  out = out.replace(/\b([a-z0-9]{4,24})\.dns\.nextdns\.io\b/gi, '<REDACTED>.dns.nextdns.io');
  out = out.replace(/\b(2a07:a8c[01]::)[a-z0-9:]+\b/gi, '$1<REDACTED>');
  // Credentials & tokens
  out = out.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^@\s/"'<>:]+:[^@\s/"'<>]+)@/g, '$1<REDACTED>@');
  out = out.replace(/(\bBearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1<REDACTED>');
  out = out.replace(/(--(?:token|api[-_]?key|auth[-_]?token|password|secret)\s*[=:]\s*["']?)([^\s"'`<>]+)/gi, '$1<REDACTED>');
  out = out.replace(
    /(\b(?:api[-_]?key|auth[-_]?token|access[-_]?token|refresh[-_]?token|client[-_]?secret|password|passphrase|pwd|secret)\s*[:=]\s*["']?)([^\s"'`,;&<>)]+)/gi,
    '$1<REDACTED>'
  );
  // Emails
  out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<REDACTED_EMAIL>');
  // Windows & Unix Users paths
  out = out.replace(/([A-Za-z]:[\\/]+Users[\\/]+)([^\\/\r\n"']+)/gi, '$1<REDACTED>');
  out = out.replace(/(\\\\[^\\/\r\n"']+[\\/]+Users[\\/]+)([^\\/\r\n"']+)/gi, '$1<REDACTED>');
  out = out.replace(/(\/Users\/)([^/\r\n"']+)/gi, '$1<REDACTED>');
  // MAC addresses (mask last 3 octets)
  out = out.replace(
    /\b([0-9A-Fa-f]{2})([:-])([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\2([0-9A-Fa-f]{2})\b/g,
    (_m, o1, sep, o2, o3) => `${o1}${sep}${o2}${sep}${o3}${sep}XX${sep}XX${sep}XX`
  );
  // Hostname
  try {
    const h = os.hostname();
    if (h && h.length >= 2 && h.toLowerCase() !== 'localhost') {
      const escaped = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, 'gi'), '<REDACTED_HOST>');
    }
  } catch {}
  return out;
}

function sanitizeMeta(meta, opts = {}) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(meta)) {
    if (DANGEROUS_KEYS.has(k) || count >= 16) continue;
    const safeKey = String(k).replace(/\0/g, '').slice(0, 48);
    if (!safeKey) continue;
    if (/^(?:password|passphrase|token|secret|apiKey|api_key|authToken|authorization|cookie|keyMaterial|wifiKey|linkIpUrl)$/i.test(safeKey)) {
      out[safeKey] = '<REDACTED>';
    } else if (typeof v === 'string') {
      out[safeKey] = redactCrashText(v, opts).slice(0, 240);
    } else if (typeof v === 'number') {
      out[safeKey] = Number.isFinite(v) ? v : null;
    } else if (typeof v === 'boolean' || v === null) {
      out[safeKey] = v;
    }
    count++;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function normalizeSource(source) {
  const s = String(source || 'unknown').replace(/\0/g, '').trim().toLowerCase().replace(/[^a-z0-9_:-]+/g, '_').slice(0, 48);
  if (!s) return 'unknown';
  return KNOWN_SOURCES.has(s) ? s : s;
}

function normalizeCrashEntry(raw, opts = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const nowIso = new Date().toISOString();
  const timestamp = typeof raw.timestamp === 'string' && !Number.isNaN(Date.parse(raw.timestamp))
    ? raw.timestamp
    : nowIso;
  const id = raw.id && typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.replace(/\0/g, '').trim().slice(0, 80)
    : `cr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const exitCodeNum = Number(raw.exitCode);
  return {
    id,
    timestamp,
    source: normalizeSource(raw.source),
    reason: redactCrashText(String(raw.reason || ''), opts).slice(0, 120) || null,
    exitCode: raw.exitCode !== null && raw.exitCode !== undefined && Number.isFinite(exitCodeNum) ? exitCodeNum : null,
    message: redactCrashText(String(raw.message || ''), opts).slice(0, 600),
    stack: redactCrashText(String(raw.stack || ''), opts).slice(0, 2000) || null,
    meta: sanitizeMeta(raw.meta, opts)
  };
}

function parseCrashLogText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (!Array.isArray(parsed.entries)) return null;
  return {
    version: Number(parsed.version) || CRASH_LOG_VERSION,
    updatedAt: parsed.updatedAt ? String(parsed.updatedAt) : null,
    entries: parsed.entries
      .map(e => normalizeCrashEntry(e))
      .filter(Boolean)
      .slice(0, MAX_CRASH_LOG_ENTRIES)
  };
}

function writeFileDurableSync(filePath, content) {
  const fd = fs.openSync(filePath, 'w', 0o600);
  try {
    fs.writeFileSync(fd, content, 'utf8');
    try { fs.fsyncSync(fd); } catch {}
  } finally {
    fs.closeSync(fd);
  }
}

function writeStateAtomicSync(state, opts = {}) {
  const filePath = getCrashLogFilePath(opts);
  const bakPath = getCrashLogBackupPath(opts);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const normalized = {
    version: CRASH_LOG_VERSION,
    updatedAt: state.updatedAt || new Date().toISOString(),
    entries: (Array.isArray(state.entries) ? state.entries : []).slice(0, MAX_CRASH_LOG_ENTRIES)
  };
  const json = JSON.stringify(normalized, null, 2);

  const tmpPath = `${filePath}.${process.pid}.tmp`;
  writeFileDurableSync(tmpPath, json);
  fs.renameSync(tmpPath, filePath);

  let skipBak = false;
  if (normalized.entries.length === 0 && fs.existsSync(bakPath)) {
    try {
      const existingBak = parseCrashLogText(fs.readFileSync(bakPath, 'utf8'));
      if (existingBak && existingBak.entries.length > 0) skipBak = true;
    } catch {}
  }
  if (!skipBak) {
    const bakTmp = `${bakPath}.${process.pid}.tmp`;
    try {
      writeFileDurableSync(bakTmp, json);
      fs.renameSync(bakTmp, bakPath);
    } catch {
      try { if (fs.existsSync(bakTmp)) fs.unlinkSync(bakTmp); } catch {}
    }
  }

  return normalized;
}

function readState(opts = {}) {
  const filePath = getCrashLogFilePath(opts);
  const bakPath = getCrashLogBackupPath(opts);

  if (fs.existsSync(filePath)) {
    try {
      const parsed = parseCrashLogText(fs.readFileSync(filePath, 'utf8'));
      if (parsed) return { ...parsed, recoveredFromBackup: false };
    } catch {}
  }

  if (fs.existsSync(bakPath)) {
    try {
      const recovered = parseCrashLogText(fs.readFileSync(bakPath, 'utf8'));
      if (recovered) {
        try {
          const dir = path.dirname(filePath);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          const tmpPath = `${filePath}.${process.pid}.tmp`;
          writeFileDurableSync(tmpPath, JSON.stringify(recovered, null, 2));
          fs.renameSync(tmpPath, filePath);
        } catch {}
        return { ...recovered, recoveredFromBackup: true };
      }
    } catch {}
  }

  return {
    version: CRASH_LOG_VERSION,
    updatedAt: null,
    entries: [],
    recoveredFromBackup: false
  };
}

function recordCrashEvent(event = {}, opts = {}) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return { recorded: false, reason: 'invalid_event' };
  }
  const state = readState(opts);
  const normalized = normalizeCrashEntry({
    source: event.source,
    reason: event.reason,
    exitCode: event.exitCode,
    message: event.message,
    stack: event.stack,
    meta: event.meta,
    timestamp: event.timestamp
  }, opts);
  if (!normalized) {
    return { recorded: false, reason: 'invalid_event' };
  }

  const entries = [normalized, ...state.entries].slice(0, MAX_CRASH_LOG_ENTRIES);
  const next = writeStateAtomicSync({
    entries,
    updatedAt: new Date().toISOString()
  }, opts);

  return {
    recorded: true,
    entry: normalized,
    totalCount: next.entries.length,
    filePath: getCrashLogFilePath(opts)
  };
}

function getCrashLog(opts = {}) {
  const state = readState(opts);
  const limit = Number.isInteger(opts?.limit) && opts.limit > 0
    ? Math.min(opts.limit, MAX_CRASH_LOG_ENTRIES)
    : MAX_CRASH_LOG_ENTRIES;
  const bySource = {};
  for (const e of state.entries) {
    bySource[e.source] = (bySource[e.source] || 0) + 1;
  }
  return {
    version: state.version,
    filePath: getCrashLogFilePath(opts),
    updatedAt: state.updatedAt,
    recoveredFromBackup: Boolean(state.recoveredFromBackup),
    totalCount: state.entries.length,
    entries: state.entries.slice(0, limit),
    summary: {
      totalCount: state.entries.length,
      bySource,
      lastCrashAt: state.entries[0]?.timestamp || null
    }
  };
}

function clearCrashLog(opts = {}) {
  writeStateAtomicSync({
    entries: [],
    updatedAt: new Date().toISOString()
  }, opts);
  return {
    success: true,
    totalCount: 0,
    filePath: getCrashLogFilePath(opts)
  };
}

module.exports = {
  CRASH_LOG_VERSION,
  CRASH_LOG_FILENAME,
  MAX_CRASH_LOG_ENTRIES,
  KNOWN_SOURCES,
  redactCrashText,
  recordCrashEvent,
  getCrashLog,
  clearCrashLog
};
