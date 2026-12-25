const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const appPaths = require('./app-paths');

const SESSION_HISTORY_VERSION = 1;
const SESSION_HISTORY_FILENAME = 'gaming_session_history.json';
const MAX_SESSION_HISTORY = 100;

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

function getHistoryFilePath(opts = {}) {
  return path.join(resolveUserDataDir(opts), SESSION_HISTORY_FILENAME);
}

function getHistoryBackupPath(opts = {}) {
  return `${getHistoryFilePath(opts)}.bak`;
}

function toFiniteNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toNonNegNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function safeLabel(value, maxLen = 120) {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

function normalizeSessionEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const gameName = safeLabel(raw.gameName || raw.profileName || raw.processName || 'Unknown Game', 120);
  const profileId = raw.profileId ? safeLabel(String(raw.profileId), 80) : null;
  const nowIso = new Date().toISOString();
  const parsedTs = typeof raw.timestamp === 'string' && !Number.isNaN(Date.parse(raw.timestamp))
    ? raw.timestamp
    : nowIso;
  const id = raw.id && typeof raw.id === 'string' && raw.id.trim()
    ? safeLabel(raw.id, 80)
    : `gs-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  return {
    id,
    gameName,
    profileId,
    timestamp: parsedTs,
    durationSec: Math.round(toNonNegNumber(raw.durationSec, 0)),
    avgFps: toFiniteNumberOrNull(raw.avgFps),
    fps1Low: toFiniteNumberOrNull(raw.fps1Low),
    fps01Low: toFiniteNumberOrNull(raw.fps01Low),
    peakCpuTempC: toFiniteNumberOrNull(raw.peakCpuTempC ?? raw.peakCpuTemp),
    peakGpuTempC: toFiniteNumberOrNull(raw.peakGpuTempC ?? raw.peakGpuTemp),
    activeProfile: safeLabel(String(raw.activeProfile || ''), 80) || null,
    ultraEnabled: Boolean(raw.ultraEnabled)
  };
}

function parseHistoryText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (!Array.isArray(parsed.entries)) return null;

  const entries = parsed.entries
    .map(normalizeSessionEntry)
    .filter(Boolean)
    .slice(0, MAX_SESSION_HISTORY);

  return {
    version: Number(parsed.version) || SESSION_HISTORY_VERSION,
    enabled: Boolean(parsed.enabled),
    updatedAt: parsed.updatedAt ? String(parsed.updatedAt) : null,
    entries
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
  const filePath = getHistoryFilePath(opts);
  const bakPath = getHistoryBackupPath(opts);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const normalized = {
    version: SESSION_HISTORY_VERSION,
    enabled: Boolean(state.enabled),
    updatedAt: state.updatedAt || new Date().toISOString(),
    entries: (Array.isArray(state.entries) ? state.entries : [])
      .map(normalizeSessionEntry)
      .filter(Boolean)
      .slice(0, MAX_SESSION_HISTORY)
  };
  const json = JSON.stringify(normalized, null, 2);

  const tmpPath = `${filePath}.${process.pid}.tmp`;
  writeFileDurableSync(tmpPath, json);
  fs.renameSync(tmpPath, filePath);

  // Sync verified .bak atomically (do not clobber populated backup with empty entries)
  let skipBak = false;
  if (normalized.entries.length === 0 && fs.existsSync(bakPath)) {
    try {
      const existingBak = parseHistoryText(fs.readFileSync(bakPath, 'utf8'));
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
  const filePath = getHistoryFilePath(opts);
  const bakPath = getHistoryBackupPath(opts);

  if (fs.existsSync(filePath)) {
    try {
      const parsed = parseHistoryText(fs.readFileSync(filePath, 'utf8'));
      if (parsed) return { ...parsed, recoveredFromBackup: false };
    } catch {}
  }

  if (fs.existsSync(bakPath)) {
    try {
      const recovered = parseHistoryText(fs.readFileSync(bakPath, 'utf8'));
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
    version: SESSION_HISTORY_VERSION,
    enabled: false,
    updatedAt: null,
    entries: [],
    recoveredFromBackup: false
  };
}

function isGamingSessionHistoryEnabled(opts = {}) {
  return Boolean(readState(opts).enabled);
}

function setGamingSessionHistoryEnabled(enabled, opts = {}) {
  const state = readState(opts);
  const next = writeStateAtomicSync({
    ...state,
    enabled: Boolean(enabled),
    updatedAt: new Date().toISOString()
  }, opts);
  return {
    success: true,
    enabled: next.enabled,
    filePath: getHistoryFilePath(opts),
    updatedAt: next.updatedAt
  };
}

function recordGamingSession(entry, opts = {}) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return { recorded: false, reason: 'invalid_entry' };
  }
  const state = readState(opts);
  if (!state.enabled && opts?.force !== true) {
    return { recorded: false, reason: 'disabled' };
  }
  const normalized = normalizeSessionEntry(entry);
  if (!normalized) {
    return { recorded: false, reason: 'invalid_entry' };
  }
  const deduped = state.entries.filter(e => e.id !== normalized.id);
  const entries = [normalized, ...deduped].slice(0, MAX_SESSION_HISTORY);
  const next = writeStateAtomicSync({
    ...state,
    entries,
    updatedAt: new Date().toISOString()
  }, opts);

  return {
    recorded: true,
    entry: normalized,
    totalCount: next.entries.length,
    filePath: getHistoryFilePath(opts)
  };
}

function getGamingSessionHistory(opts = {}) {
  const state = readState(opts);
  let entries = state.entries;
  if (opts?.profileId) {
    const pid = String(opts.profileId).trim();
    entries = entries.filter(e => e.profileId === pid);
  }
  if (opts?.gameName) {
    const target = String(opts.gameName).trim().toLowerCase();
    entries = entries.filter(e => e.gameName.toLowerCase().includes(target));
  }
  const limit = Number.isInteger(opts?.limit) && opts.limit > 0
    ? Math.min(opts.limit, MAX_SESSION_HISTORY)
    : MAX_SESSION_HISTORY;
  const sliced = entries.slice(0, limit);

  return {
    version: state.version,
    enabled: state.enabled,
    filePath: getHistoryFilePath(opts),
    updatedAt: state.updatedAt,
    recoveredFromBackup: Boolean(state.recoveredFromBackup),
    totalCount: state.entries.length,
    entries: sliced
  };
}

function computeDelta(a, b) {
  if (typeof a !== 'number' || !Number.isFinite(a) || typeof b !== 'number' || !Number.isFinite(b)) {
    return null;
  }
  return Number((b - a).toFixed(2));
}

function compareGamingSessions(idA, idB, opts = {}) {
  if (!idA || !idB || typeof idA !== 'string' || typeof idB !== 'string') {
    return { ok: false, error: 'Two valid session IDs are required.' };
  }
  const state = readState(opts);
  const sessionA = state.entries.find(e => e.id === idA.trim());
  const sessionB = state.entries.find(e => e.id === idB.trim());
  if (!sessionA || !sessionB) {
    return { ok: false, error: 'One or both session IDs were not found in history.' };
  }

  const deltas = {
    durationSec: computeDelta(sessionA.durationSec, sessionB.durationSec),
    avgFps: computeDelta(sessionA.avgFps, sessionB.avgFps),
    fps1Low: computeDelta(sessionA.fps1Low, sessionB.fps1Low),
    fps01Low: computeDelta(sessionA.fps01Low, sessionB.fps01Low),
    peakCpuTempC: computeDelta(sessionA.peakCpuTempC, sessionB.peakCpuTempC),
    peakGpuTempC: computeDelta(sessionA.peakGpuTempC, sessionB.peakGpuTempC)
  };

  const parts = [];
  if (deltas.avgFps !== null) parts.push(`Avg FPS ${deltas.avgFps >= 0 ? '+' : ''}${deltas.avgFps}`);
  if (deltas.fps1Low !== null) parts.push(`1% Low ${deltas.fps1Low >= 0 ? '+' : ''}${deltas.fps1Low}`);
  if (deltas.peakGpuTempC !== null) parts.push(`GPU Peak ${deltas.peakGpuTempC >= 0 ? '+' : ''}${deltas.peakGpuTempC}°C`);
  if (deltas.peakCpuTempC !== null) parts.push(`CPU Peak ${deltas.peakCpuTempC >= 0 ? '+' : ''}${deltas.peakCpuTempC}°C`);

  return {
    ok: true,
    sessionA,
    sessionB,
    deltas,
    summary: parts.length > 0 ? parts.join(' | ') : 'Comparable numeric telemetry unavailable.'
  };
}

function clearGamingSessionHistory(opts = {}) {
  const state = readState(opts);
  const next = writeStateAtomicSync({
    ...state,
    entries: [],
    updatedAt: new Date().toISOString()
  }, opts);
  return {
    success: true,
    enabled: next.enabled,
    totalCount: 0,
    filePath: getHistoryFilePath(opts)
  };
}

module.exports = {
  SESSION_HISTORY_VERSION,
  SESSION_HISTORY_FILENAME,
  MAX_SESSION_HISTORY,
  isGamingSessionHistoryEnabled,
  setGamingSessionHistoryEnabled,
  recordGamingSession,
  getGamingSessionHistory,
  compareGamingSessions,
  clearGamingSessionHistory
};
