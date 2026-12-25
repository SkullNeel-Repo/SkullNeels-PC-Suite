const fs = require('fs');
const path = require('path');
const appPaths = require('./app-paths');

const LEDGER_VERSION = 1;
const LEDGER_FILENAME = 'suite_config_ledger.json';
const VALID_KINDS = new Set([
  'debloat_tweak',
  'service_mode',
  'gaming_ultra',
  'dns_adapter',
  'startup_item',
  'startup_delay',
  'startup_toggle',
  'work_profile',
  'browser_policy',
  'browser_pref'
]);

const writeQueues = new Map();
const inFlightReverts = new Set();

function resolveUserDataDir(userDataPath) {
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

function getLedgerFilePath(userDataPath) {
  return path.join(resolveUserDataDir(userDataPath), LEDGER_FILENAME);
}

function getLedgerBackupPath(userDataPath) {
  return `${getLedgerFilePath(userDataPath)}.bak`;
}

function cloneJson(value) {
  if (value === undefined) return null;
  return JSON.parse(JSON.stringify(value));
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (DANGEROUS_KEYS.has(key)) continue;
      if (value[key] !== undefined) {
        sorted[key] = canonicalize(value[key]);
      }
    }
    return sorted;
  }
  return value;
}

function areStatesEqual(a, b) {
  return JSON.stringify(canonicalize(a ?? null)) === JSON.stringify(canonicalize(b ?? null));
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = String(raw.kind || '').trim();
  const id = String(raw.id || '').trim();
  if (!id || !VALID_KINDS.has(kind)) return null;
  if (!raw.originalState || typeof raw.originalState !== 'object') return null;

  const originalState = cloneJson(raw.originalState);
  const currentState = (raw.currentState && typeof raw.currentState === 'object')
    ? cloneJson(raw.currentState)
    : cloneJson(originalState);

  const isReverted = raw.status === 'reverted' || areStatesEqual(originalState, currentState);

  return {
    id,
    kind,
    target: String(raw.target || ''),
    label: String(raw.label || raw.target || id),
    category: String(raw.category || 'System'),
    originalState,
    currentState,
    firstModifiedAt: String(raw.firstModifiedAt || raw.updatedAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || raw.firstModifiedAt || new Date().toISOString()),
    revertedAt: isReverted ? (raw.revertedAt || raw.updatedAt || new Date().toISOString()) : null,
    status: isReverted ? 'reverted' : 'modified',
    reversible: raw.reversible !== false,
    revertReason: String(raw.revertReason || '')
  };
}

function parseLedgerText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (!Array.isArray(parsed.entries)) return null;

  const deduped = new Map();
  for (const item of parsed.entries) {
    const norm = normalizeEntry(item);
    if (!norm) continue;
    const prev = deduped.get(norm.id);
    if (!prev) {
      deduped.set(norm.id, norm);
      continue;
    }
    const prevTs = Date.parse(prev.updatedAt || prev.firstModifiedAt || '') || 0;
    const nextTs = Date.parse(norm.updatedAt || norm.firstModifiedAt || '') || 0;
    if (nextTs >= prevTs) {
      deduped.set(norm.id, norm);
    }
  }

  return {
    version: Number(parsed.version) || LEDGER_VERSION,
    updatedAt: parsed.updatedAt ? String(parsed.updatedAt) : null,
    entries: Array.from(deduped.values())
  };
}

function writeFileDurableSync(filePath, content) {
  const fd = fs.openSync(filePath, 'w', 0o600);
  try {
    fs.writeFileSync(fd, content, 'utf8');
    try {
      fs.fsyncSync(fd);
    } catch {}
  } finally {
    fs.closeSync(fd);
  }
}

function writeLedgerAtomicSync(ledgerData, userDataPath) {
  const filePath = getLedgerFilePath(userDataPath);
  const bakPath = getLedgerBackupPath(userDataPath);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const normalized = {
    version: LEDGER_VERSION,
    updatedAt: ledgerData.updatedAt || new Date().toISOString(),
    entries: (Array.isArray(ledgerData.entries) ? ledgerData.entries : [])
      .map(normalizeEntry)
      .filter(Boolean)
  };
  const json = JSON.stringify(normalized, null, 2);

  const tmpPath = `${filePath}.tmp`;
  writeFileDurableSync(tmpPath, json);
  fs.renameSync(tmpPath, filePath);

  // Sync verified last-known-good backup atomically, never clobbering a populated .bak with an empty ledger
  let skipBackupOverwrite = false;
  if (normalized.entries.length === 0 && fs.existsSync(bakPath)) {
    try {
      const existingBak = parseLedgerText(fs.readFileSync(bakPath, 'utf8'));
      if (existingBak && existingBak.entries.length > 0) {
        skipBackupOverwrite = true;
      }
    } catch {}
  }
  if (!skipBackupOverwrite) {
    const bakTmpPath = `${bakPath}.tmp`;
    try {
      writeFileDurableSync(bakTmpPath, json);
      fs.renameSync(bakTmpPath, bakPath);
    } catch {
      try {
        if (fs.existsSync(bakTmpPath)) fs.unlinkSync(bakTmpPath);
      } catch {}
    }
  }

  return normalized;
}

function readLedger(userDataPath) {
  const filePath = getLedgerFilePath(userDataPath);
  const bakPath = getLedgerBackupPath(userDataPath);

  if (fs.existsSync(filePath)) {
    try {
      const parsed = parseLedgerText(fs.readFileSync(filePath, 'utf8'));
      if (parsed) {
        return { ...parsed, recoveredFromBackup: false };
      }
    } catch {}
  }

  // Primary missing or corrupted: attempt recovery from .bak
  if (fs.existsSync(bakPath)) {
    try {
      const recovered = parseLedgerText(fs.readFileSync(bakPath, 'utf8'));
      if (recovered) {
        try {
          const dir = path.dirname(filePath);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          const tmpPath = `${filePath}.tmp`;
          writeFileDurableSync(tmpPath, JSON.stringify(recovered, null, 2));
          fs.renameSync(tmpPath, filePath);
        } catch {}
        return { ...recovered, recoveredFromBackup: true };
      }
    } catch {}
  }

  return {
    version: LEDGER_VERSION,
    updatedAt: null,
    entries: [],
    recoveredFromBackup: false
  };
}

function withLedgerLock(userDataPath, taskFn) {
  const lockKey = getLedgerFilePath(userDataPath).toLowerCase();
  const prev = writeQueues.get(lockKey) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => taskFn());
  const tail = next.then(
    () => {
      if (writeQueues.get(lockKey) === tail) writeQueues.delete(lockKey);
    },
    () => {
      if (writeQueues.get(lockKey) === tail) writeQueues.delete(lockKey);
    }
  );
  writeQueues.set(lockKey, tail);
  return next;
}

function hasLedgerEntry(id, userDataPath) {
  if (!id || typeof id !== 'string') return false;
  const ledger = readLedger(userDataPath);
  return ledger.entries.some(e => e.id === id);
}

function buildEntryId(kind, target, explicitId) {
  if (explicitId && typeof explicitId === 'string' && explicitId.trim()) {
    return explicitId.trim();
  }
  return `${kind}:${String(target || '').trim()}`;
}

/**
 * Records a suite modification obeying the First-Touch Original-Baseline Rule:
 * captures `originalState` only on the first modification for an entry ID;
 * repeat toggles update `currentState` and `updatedAt` without overwriting `originalState`.
 */
async function recordSuiteChange(change, userDataPath) {
  if (!change || typeof change !== 'object') {
    return { success: false, error: 'Invalid change payload.' };
  }
  const kind = String(change.kind || '').trim();
  if (!VALID_KINDS.has(kind)) {
    return { success: false, error: `Unsupported ledger kind: ${kind}` };
  }
  const target = String(change.target || '').trim();
  const id = buildEntryId(kind, target, change.id);
  if (!id) {
    return { success: false, error: 'Ledger entry id cannot be empty.' };
  }

  return await withLedgerLock(userDataPath, async () => {
    const ledger = readLedger(userDataPath);
    const now = new Date().toISOString();
    const existingIdx = ledger.entries.findIndex(e => e.id === id);

    if (existingIdx !== -1) {
      const existing = ledger.entries[existingIdx];
      const nextCurrent = cloneJson(change.currentState ?? {});
      const isReverted = areStatesEqual(existing.originalState, nextCurrent);
      const updated = {
        ...existing,
        // First-Touch Rule: NEVER overwrite originalState or firstModifiedAt
        label: change.label ? String(change.label) : existing.label,
        category: change.category ? String(change.category) : existing.category,
        currentState: nextCurrent,
        updatedAt: now,
        revertedAt: isReverted ? now : null,
        status: isReverted ? 'reverted' : 'modified',
        reversible: existing.reversible === false ? false : (change.reversible !== false),
        revertReason: existing.revertReason || String(change.revertReason || '')
      };
      ledger.entries[existingIdx] = updated;
      ledger.updatedAt = now;
      writeLedgerAtomicSync(ledger, userDataPath);
      return { success: true, entry: updated, firstTouch: false };
    }

    const originalState = cloneJson(change.originalState ?? {});
    const currentState = cloneJson(change.currentState ?? {});
    const isReverted = areStatesEqual(originalState, currentState);

    const created = {
      id,
      kind,
      target,
      label: String(change.label || target || id),
      category: String(change.category || 'System'),
      originalState,
      currentState,
      firstModifiedAt: now,
      updatedAt: now,
      revertedAt: isReverted ? now : null,
      status: isReverted ? 'reverted' : 'modified',
      reversible: change.reversible !== false,
      revertReason: String(change.revertReason || '')
    };

    ledger.entries.push(created);
    ledger.updatedAt = now;
    writeLedgerAtomicSync(ledger, userDataPath);
    return { success: true, entry: created, firstTouch: true };
  });
}

function getSuiteConfigLedger(userDataPath) {
  const ledger = readLedger(userDataPath);
  const sorted = [...ledger.entries].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'modified' ? -1 : 1;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
  const active = sorted.filter(e => e.status !== 'reverted');
  return {
    version: ledger.version,
    filePath: getLedgerFilePath(userDataPath),
    updatedAt: ledger.updatedAt,
    recoveredFromBackup: Boolean(ledger.recoveredFromBackup),
    entries: sorted,
    totalCount: sorted.length,
    activeCount: active.length,
    reversibleActiveCount: active.filter(e => e.reversible !== false).length,
    revertedCount: sorted.length - active.length
  };
}

function getDefaultHandlers(userDataPath) {
  return {
    async debloat_tweak(entry) {
      const optimizer = require('./optimizer');
      const targetApplied = Boolean(entry.originalState?.isApplied);
      return await optimizer.setDebloaterTweak(entry.target, targetApplied, {
        skipLedger: true,
        userDataPath,
        restoreValues: entry.originalState
      });
    },
    async service_mode(entry) {
      const optimizer = require('./optimizer');
      let origMode = String(entry.originalState?.startType || 'Manual');
      if (origMode === 'AutomaticDelayedStart') origMode = 'Automatic';
      if (!['Disabled', 'Manual', 'Automatic'].includes(origMode)) {
        origMode = 'Manual';
      }
      return await optimizer.setServiceMode(entry.target, origMode, {
        skipLedger: true,
        userDataPath,
        restoreStatus: entry.originalState?.status
      });
    },
    async gaming_ultra(entry) {
      const optimizer = require('./optimizer');
      const targetActive = Boolean(entry.originalState?.active);
      return await optimizer.setGamingUltraMode(targetActive, {
        skipLedger: true,
        userDataPath,
        restoreValues: entry.originalState
      });
    },
    async dns_adapter(entry) {
      const dns = require('./dns');
      const orig = entry.originalState || {};
      const v4 = Array.isArray(orig.ipv4) ? orig.ipv4 : [];
      const v6 = Array.isArray(orig.ipv6) ? orig.ipv6 : [];
      if (orig.isDhcp || (v4.length === 0 && v6.length === 0)) {
        return await dns.revertToDefaultDns(entry.target, {
          skipLedger: true,
          userDataPath
        });
      }
      return await dns.setDnsServers(entry.target, v4, v6, {
        dohTemplate: orig.dohTemplate || '',
        skipLedger: true,
        userDataPath
      });
    },
    async startup_item(entry) {
      const optimizer = require('./optimizer');
      if (typeof optimizer.restoreStartupProgram !== 'function') {
        return { success: false, error: 'Startup item restoration is unavailable.' };
      }
      return await optimizer.restoreStartupProgram(entry.originalState, {
        skipLedger: true,
        userDataPath
      });
    },
    async startup_delay(entry) {
      const optimizer = require('./optimizer');
      const loc = String(entry.originalState?.locationPath || entry.currentState?.locationPath || '').trim();
      const origEnabled = entry.originalState?.enabled !== false;
      if (typeof optimizer.cancelDelayedStartupLaunch !== 'function') {
        return { success: false, error: 'Delayed startup restoration is unavailable.' };
      }
      const res = await optimizer.cancelDelayedStartupLaunch(entry.target, loc, {
        skipLedger: true,
        userDataPath
      });
      if (res?.success && !origEnabled && typeof optimizer.setStartupProgramEnabled === 'function') {
        return await optimizer.setStartupProgramEnabled(entry.target, loc, false, {
          skipLedger: true,
          userDataPath
        });
      }
      return res;
    },
    async startup_toggle(entry) {
      const optimizer = require('./optimizer');
      const loc = String(entry.originalState?.locationPath || entry.currentState?.locationPath || '').trim();
      const origEnabled = Boolean(entry.originalState?.enabled);
      if (typeof optimizer.setStartupProgramEnabled !== 'function') {
        return { success: false, error: 'Startup toggle restoration is unavailable.' };
      }
      return await optimizer.setStartupProgramEnabled(entry.target, loc, origEnabled, {
        skipLedger: true,
        userDataPath
      });
    },
    async work_profile() {
      const workProfiles = require('./work-profiles');
      const res = await workProfiles.revertWorkProfile({ userDataPath });
      return { success: Boolean(res?.ok), error: res?.revertError || '', result: res };
    },
    async browser_policy(entry) {
      const browserOptimizer = require('./browser-optimizer');
      return await browserOptimizer.revertManagedLedgerEntry(entry, { userDataPath });
    },
    async browser_pref(entry) {
      const browserOptimizer = require('./browser-optimizer');
      return await browserOptimizer.revertManagedLedgerEntry(entry, { userDataPath });
    }
  };
}

async function revertLedgerEntry(id, options = {}) {
  const { userDataPath, dryRun = false, handlers } = options;
  if (!id || typeof id !== 'string') {
    return { success: false, error: 'Missing ledger entry ID.' };
  }

  const initialLedger = readLedger(userDataPath);
  const targetEntry = initialLedger.entries.find(e => e.id === id);
  if (!targetEntry) {
    return { success: false, id, error: `Ledger entry not found: ${id}` };
  }

  if (targetEntry.status === 'reverted') {
    return { success: true, alreadyReverted: true, id, entry: targetEntry };
  }

  if (targetEntry.reversible === false) {
    return {
      success: false,
      skipped: true,
      reversible: false,
      id,
      entry: targetEntry,
      error: targetEntry.revertReason || 'Entry cannot be reverted automatically.'
    };
  }

  if (dryRun) {
    return {
      success: true,
      dryRun: true,
      id: targetEntry.id,
      kind: targetEntry.kind,
      target: targetEntry.target,
      label: targetEntry.label,
      category: targetEntry.category,
      reversible: true,
      fromState: targetEntry.currentState,
      toState: targetEntry.originalState
    };
  }

  const handlerMap = handlers || getDefaultHandlers(userDataPath);
  const handler = handlerMap[targetEntry.kind];
  if (typeof handler !== 'function') {
    return { success: false, id, error: `No revert handler registered for kind "${targetEntry.kind}".` };
  }

  const revertKey = `${getLedgerFilePath(userDataPath).toLowerCase()}::${id}`;
  if (inFlightReverts.has(revertKey)) {
    return {
      success: false,
      inFlight: true,
      id,
      entry: targetEntry,
      error: `A revert is already in progress for "${targetEntry.label}".`
    };
  }
  inFlightReverts.add(revertKey);

  try {
    let res;
    try {
      res = await handler(cloneJson(targetEntry), { userDataPath });
    } catch (err) {
      res = { success: false, error: err?.message || 'Revert operation failed.' };
    }

    if (!res || !res.success) {
      return {
        success: false,
        id,
        entry: targetEntry,
        error: res?.error || `Failed to revert "${targetEntry.label}".`,
        result: res || null
      };
    }

    return await withLedgerLock(userDataPath, async () => {
      const ledger = readLedger(userDataPath);
      const idx = ledger.entries.findIndex(e => e.id === id);
      if (idx === -1) {
        return { success: true, id, result: res };
      }
      const cur = ledger.entries[idx];
      if (cur.status !== 'reverted' && !areStatesEqual(cur.currentState, targetEntry.currentState)) {
        return {
          success: false,
          conflict: true,
          id,
          entry: cur,
          error: `Entry "${cur.label}" changed while revert was running; state not marked reverted.`,
          result: res
        };
      }
      const now = new Date().toISOString();
      const updated = {
        ...cur,
        currentState: cloneJson(cur.originalState),
        status: 'reverted',
        revertedAt: now,
        updatedAt: now
      };
      ledger.entries[idx] = updated;
      ledger.updatedAt = now;
      writeLedgerAtomicSync(ledger, userDataPath);
      return { success: true, id, entry: updated, result: res };
    });
  } finally {
    inFlightReverts.delete(revertKey);
  }
}

async function revertAllSuiteChanges(options = {}) {
  const { dryRun = false, userDataPath, handlers } = options;
  const ledger = readLedger(userDataPath);
  const active = ledger.entries
    .filter(e => e.status !== 'reverted')
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  if (dryRun) {
    const plan = active.map(entry => ({
      id: entry.id,
      kind: entry.kind,
      target: entry.target,
      label: entry.label,
      category: entry.category,
      reversible: entry.reversible !== false,
      revertReason: entry.revertReason || '',
      fromState: entry.currentState,
      toState: entry.originalState
    }));
    return {
      success: true,
      dryRun: true,
      total: plan.length,
      reversibleCount: plan.filter(p => p.reversible).length,
      nonReversibleCount: plan.filter(p => !p.reversible).length,
      plan
    };
  }

  const results = [];
  let revertedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let requiresAdmin = false;

  for (const entry of active) {
    const r = await revertLedgerEntry(entry.id, { userDataPath, handlers });
    results.push({
      id: entry.id,
      kind: entry.kind,
      label: entry.label,
      ...r
    });
    if (r.success) {
      revertedCount++;
    } else if (r.skipped) {
      skippedCount++;
    } else {
      failedCount++;
      if (/admin|elevat|privilege|access is denied|unauthorized/i.test(String(r.error || ''))) {
        requiresAdmin = true;
      }
    }
  }

  return {
    success: failedCount === 0,
    dryRun: false,
    total: active.length,
    revertedCount,
    skippedCount,
    failedCount,
    requiresAdmin,
    results
  };
}

module.exports = {
  LEDGER_VERSION,
  LEDGER_FILENAME,
  VALID_KINDS,
  resolveUserDataDir,
  getLedgerFilePath,
  getLedgerBackupPath,
  areStatesEqual,
  readLedger,
  writeLedgerAtomicSync,
  hasLedgerEntry,
  recordSuiteChange,
  recordModification: recordSuiteChange,
  getSuiteConfigLedger,
  revertLedgerEntry,
  revertAllSuiteChanges
};
