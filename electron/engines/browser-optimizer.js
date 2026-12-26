const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { buildCandidateBrowsers } = require('./cleaner-browsers');
const extensionsAudit = require('./extensions-audit');
const configLedger = require('./config-ledger');
const { resolveSystemBinary, parseLastJsonPayload, writeJsonAtomicSync } = require('./engine-utils');
const matrix = require('./browser-policy-matrix');

const execFileAsync = promisify(execFile);

const MANAGED_USERJS_START = '// >>> SKULLNEEL_BROWSER_OPT_START (managed - do not edit manually)';
const MANAGED_USERJS_END = '// <<< SKULLNEEL_BROWSER_OPT_END';

const CHROMIUM_CACHE_SUBDIRS = {
  http: ['Cache\\Cache_Data', 'Cache', 'Media Cache', 'Code Cache\\wasm'],
  codeCache: ['Code Cache\\js', 'Code Cache'],
  gpuShader: ['GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'ShaderCache', 'GrShaderCache'],
  serviceWorker: ['Service Worker\\CacheStorage'],
  crashReports: ['Crashpad\\reports']
};

const CHROMIUM_LOCK_FILES = ['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'LOCK'];
const GECKO_LOCK_FILES = ['parent.lock', '.parentlock', 'lock'];
const CHROMIUM_SQLITE_DBS = ['History', 'Favicons', 'Web Data'];
const GECKO_SQLITE_DBS = ['places.sqlite', 'favicons.sqlite'];

const browserActionLocks = new Set();

async function withBrowserLock(browserId, fn) {
  const key = String(browserId || '').toLowerCase();
  if (browserActionLocks.has(key)) {
    return { ok: false, error: `Another operation is already running for ${browserId}.` };
  }
  browserActionLocks.add(key);
  try {
    return await fn();
  } finally {
    browserActionLocks.delete(key);
  }
}

function isStrictlyInside(targetPath, baseDir) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedBase = path.resolve(baseDir);
  const cmpTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const cmpBase = process.platform === 'win32' ? resolvedBase.toLowerCase() : resolvedBase;
  return cmpTarget === cmpBase || cmpTarget.startsWith(cmpBase + path.sep);
}

function findFirstExisting(paths = []) {
  for (const p of paths) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch {}
  }
  return null;
}

function discoverGeckoProfiles(browserMeta) {
  const found = [];
  const seen = new Set();
  const roots = [browserMeta.profilesDir, browserMeta.localProfilesDir].filter(Boolean);
  for (const root of roots) {
    try {
      if (!fs.existsSync(root)) continue;
      for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const full = path.join(root, ent.name);
        const key = full.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          found.push(full);
        }
      }
    } catch {}
  }
  return found;
}

function resolveInstalledBrowsers(env = process.env) {
  const candidates = buildCandidateBrowsers(env);
  const installed = [];
  for (const b of candidates) {
    const exePath = findFirstExisting(b.executables);
    const profiles = b.isFirefox ? discoverGeckoProfiles(b) : (b.profiles || []).filter((p) => {
      try { return p && fs.existsSync(p); } catch { return false; }
    });
    if (exePath || profiles.length > 0) {
      const caps = matrix.getBrowserCapabilities(b.id);
      installed.push({
        ...b,
        exePath: exePath || null,
        profilePaths: profiles,
        roamingProfiles: b.isFirefox && b.profilesDir && fs.existsSync(b.profilesDir)
          ? fs.readdirSync(b.profilesDir, { withFileTypes: true })
            .filter((e) => e.isDirectory())
            .map((e) => path.join(b.profilesDir, e.name))
          : profiles,
        caps
      });
    }
  }
  return installed;
}

async function getDirectorySizeBytes(dirPath, maxFiles = 15000) {
  let total = 0;
  let files = 0;
  const stack = [dirPath];
  while (stack.length > 0 && files < maxFiles) {
    const cur = stack.pop();
    let entries;
    try {
      entries = await fs.promises.readdir(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (ent.isFile()) {
        files++;
        try {
          const st = await fs.promises.stat(full);
          total += st.size;
        } catch {}
      }
      if (files >= maxFiles) break;
    }
  }
  return total;
}

/**
 * Empties the CONTENTS of a directory strictly inside profileRoot while keeping
 * the root cache directory intact so browsers never hit missing-path errors.
 */
async function emptyDirContentsSafe(dirPath, profileRoot) {
  if (!isStrictlyInside(dirPath, profileRoot)) {
    return { freedBytes: 0, error: 'Refused path outside browser profile root.' };
  }
  let freedBytes = 0;
  let entries;
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return { freedBytes: 0 };
  }
  for (const ent of entries) {
    const full = path.join(dirPath, ent.name);
    if (!isStrictlyInside(full, dirPath)) continue;
    try {
      if (ent.isDirectory()) {
        freedBytes += await getDirectorySizeBytes(full, 8000);
        await fs.promises.rm(full, { recursive: true, force: true });
      } else {
        const st = await fs.promises.stat(full);
        freedBytes += st.size;
        await fs.promises.unlink(full);
      }
    } catch {}
  }
  return { freedBytes };
}

/**
 * Demand-gated user-mode query for running browser processes on Windows.
 * Never touches protected handles, memory, or injects anything.
 */
async function queryRunningBrowserProcesses(processNames = []) {
  if (process.platform !== 'win32' || processNames.length === 0) {
    return new Map();
  }
  const uniqueNames = [...new Set(processNames.map((n) => String(n).replace(/\.exe$/i, '')))];
  const psBin = resolveSystemBinary('powershell.exe');
  const nameFilter = uniqueNames.map((n) => `'${n.replace(/'/g, "''")}'`).join(',');
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $names = @(${nameFilter})
    $procs = Get-Process -Name $names | Select-Object Id, ProcessName, WorkingSet64, CPU, Path
    $out = @()
    foreach ($p in $procs) {
      $out += [pscustomobject]@{
        pid = [int]$p.Id
        name = [string]$p.ProcessName
        ws = [double]$p.WorkingSet64
        cpu = if ($null -ne $p.CPU) { [double]$p.CPU } else { 0 }
        path = if ($p.Path) { [string]$p.Path } else { '' }
      }
    }
    $out | ConvertTo-Json -Compress
  `;
  try {
    const { stdout } = await execFileAsync(psBin, ['-NoProfile', '-NonInteractive', '-Command', script], {
      timeout: 5000,
      windowsHide: true,
      maxBuffer: 2 * 1024 * 1024
    });
    const parsed = parseLastJsonPayload(stdout, []);
    const list = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
    const map = new Map();
    for (const p of list) {
      const key = `${String(p.name || '').toLowerCase()}.exe`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    }
    return map;
  } catch {
    return new Map();
  }
}

function splitMatchingProcesses(browser, procMap) {
  const candidates = procMap.get(String(browser.processName || '').toLowerCase()) || [];
  if (candidates.length === 0) return [];
  // Opera and Opera GX share opera.exe — distinguish by executable install path when possible
  if (browser.id === 'opera' || browser.id === 'operagx') {
    const gxMatch = candidates.filter((p) => String(p.path || '').toLowerCase().includes('opera gx'));
    const stdMatch = candidates.filter((p) => !String(p.path || '').toLowerCase().includes('opera gx'));
    return browser.id === 'operagx' ? gxMatch : stdMatch;
  }
  return candidates;
}

const POLICY_AUTO_FIX_ALLOWLIST = new Set([
  'HighEfficiencyModeEnabled',
  'EfficiencyModeEnabled',
  'BrowserSignin',
  'SigninAllowed',
  'BlockThirdPartyCookies',
  'ForceYouTubeRestrict'
]);

async function readHkcuDwordRaw(policyRoot, valueName) {
  if (process.platform !== 'win32' || !policyRoot || !valueName) return null;
  if (!policyRoot.startsWith('HKCU\\SOFTWARE\\Policies\\')) return null;
  const regBin = resolveSystemBinary('reg.exe');
  try {
    const { stdout } = await execFileAsync(regBin, ['query', policyRoot, '/v', valueName], {
      timeout: 3000,
      windowsHide: true
    });
    const re = new RegExp(`^\\s*${valueName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+REG_DWORD\\s+0x([0-9a-fA-F]+)`, 'mi');
    const m = stdout.match(re);
    if (!m) return null;
    return parseInt(m[1], 16);
  } catch {
    return null;
  }
}

async function deleteHkcuValueRaw(policyRoot, valueName) {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Windows registry policies are only available on Windows.' };
  }
  if (!policyRoot || !policyRoot.startsWith('HKCU\\SOFTWARE\\Policies\\')) {
    return { ok: false, error: 'Refused non-allowlisted registry hive/path.' };
  }
  if (!POLICY_AUTO_FIX_ALLOWLIST.has(valueName)) {
    return { ok: false, error: `Refused non-allowlisted policy delete: ${valueName}` };
  }
  const regBin = resolveSystemBinary('reg.exe');
  try {
    await execFileAsync(regBin, ['delete', policyRoot, '/v', valueName, '/f'], {
      timeout: 4000,
      windowsHide: true
    });
    return { ok: true };
  } catch {
    return { ok: true };
  }
}

async function readHkcuDword(policyRoot, valueName) {
  if (process.platform !== 'win32' || !policyRoot || !valueName) return null;
  if (matrix.isRejectedLegacyPolicy(valueName)) return null;
  return await readHkcuDwordRaw(policyRoot, valueName);
}

async function writeHkcuDword(policyRoot, valueName, value) {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Windows registry policies are only available on Windows.' };
  }
  if (!policyRoot || !policyRoot.startsWith('HKCU\\SOFTWARE\\Policies\\')) {
    return { ok: false, error: 'Refused non-allowlisted registry hive/path.' };
  }
  if (matrix.isRejectedLegacyPolicy(valueName)) {
    return { ok: false, error: `Refused deprecated or unsafe policy key: ${valueName}` };
  }
  const regBin = resolveSystemBinary('reg.exe');
  try {
    if (value === null || value === undefined) {
      try {
        await execFileAsync(regBin, ['delete', policyRoot, '/v', valueName, '/f'], {
          timeout: 4000,
          windowsHide: true
        });
      } catch {
        // Already absent — deleting a non-existent value is idempotent success
      }
      return { ok: true, value: null };
    }
    const intVal = Number(value);
    if (!Number.isInteger(intVal) || intVal < 0 || intVal > 86400) {
      return { ok: false, error: `Invalid DWORD policy value for ${valueName}: ${value}` };
    }
    await execFileAsync(regBin, ['add', policyRoot, '/v', valueName, '/t', 'REG_DWORD', '/d', String(intVal), '/f'], {
      timeout: 4000,
      windowsHide: true
    });
    const readback = await readHkcuDword(policyRoot, valueName);
    if (readback !== intVal) {
      return { ok: false, error: `Registry readback mismatch for ${valueName} (expected ${intVal}, got ${readback}).` };
    }
    return { ok: true, value: readback };
  } catch (err) {
    return { ok: false, error: err?.message || `Failed to update ${valueName}.` };
  }
}

function getGeckoPoliciesPath(exePath) {
  if (!exePath) return null;
  return path.join(path.dirname(exePath), 'distribution', 'policies.json');
}

function readGeckoPoliciesJson(exePath) {
  const p = getGeckoPoliciesPath(exePath);
  if (!p || !fs.existsSync(p)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return (parsed && typeof parsed.policies === 'object' && parsed.policies) ? parsed : { policies: {} };
  } catch {
    return { policies: {} };
  }
}

function writeGeckoPoliciesBundle(exePath, bundleObj, remove = false) {
  const p = getGeckoPoliciesPath(exePath);
  if (!p) return { ok: false, error: 'Browser executable directory not found.' };
  const doc = readGeckoPoliciesJson(exePath);
  const policies = { ...(doc.policies || {}) };
  for (const [key, val] of Object.entries(bundleObj || {})) {
    if (remove || val === null || val === undefined) {
      delete policies[key];
    } else {
      policies[key] = val;
    }
  }
  try {
    writeJsonAtomicSync(p, { ...doc, policies }, { backup: true, spaces: 2 });
    return { ok: true, path: p };
  } catch (err) {
    return { ok: false, error: err?.code === 'EACCES' || err?.code === 'EPERM'
      ? 'Administrator permission is required to write distribution/policies.json inside Program Files.'
      : (err?.message || 'Failed to write Gecko policies.json.') };
  }
}

function parseManagedUserJs(profilePath) {
  const userJsPath = path.join(profilePath, 'user.js');
  if (!fs.existsSync(userJsPath)) return { exists: false, raw: '', prefs: {} };
  const raw = fs.readFileSync(userJsPath, 'utf8');
  const startIdx = raw.indexOf(MANAGED_USERJS_START);
  const endIdx = raw.indexOf(MANAGED_USERJS_END);
  const prefs = {};
  if (startIdx >= 0 && endIdx > startIdx) {
    const block = raw.slice(startIdx + MANAGED_USERJS_START.length, endIdx);
    const re = /user_pref\(\s*"([^"]+)"\s*,\s*([^)]+)\s*\)\s*;/g;
    let m;
    while ((m = re.exec(block)) !== null) {
      try {
        prefs[m[1]] = JSON.parse(m[2].trim());
      } catch {}
    }
  }
  return { exists: true, raw, prefs };
}

function writeManagedUserJsPref(profilePath, prefKey, value) {
  const userJsPath = path.join(profilePath, 'user.js');
  const { raw, prefs } = parseManagedUserJs(profilePath);
  const nextPrefs = { ...prefs };
  if (value === null || value === undefined) {
    delete nextPrefs[prefKey];
  } else {
    nextPrefs[prefKey] = value;
  }

  let before = raw;
  let after = '';
  const startIdx = raw.indexOf(MANAGED_USERJS_START);
  const endIdx = raw.indexOf(MANAGED_USERJS_END);
  if (startIdx >= 0 && endIdx > startIdx) {
    before = raw.slice(0, startIdx).trimEnd();
    after = raw.slice(endIdx + MANAGED_USERJS_END.length).trimStart();
  }

  const lines = Object.entries(nextPrefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`);
  const managedBlock = lines.length > 0
    ? `${MANAGED_USERJS_START}\n${lines.join('\n')}\n${MANAGED_USERJS_END}`
    : '';

  const merged = [before, managedBlock, after].filter(Boolean).join('\n\n') + (before || managedBlock || after ? '\n' : '');
  const tmpPath = `${userJsPath}.tmp.${process.pid}`;
  try {
    fs.writeFileSync(tmpPath, merged, 'utf8');
    fs.renameSync(tmpPath, userJsPath);
    return { ok: true, value: nextPrefs[prefKey] ?? null };
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    return { ok: false, error: err?.message || 'Failed to update user.js.' };
  }
}

async function computeCacheBreakdown(browser) {
  const sizes = { http: 0, codeCache: 0, gpuShader: 0, serviceWorker: 0, crashReports: 0 };
  if (browser.isFirefox) {
    for (const p of browser.profilePaths) {
      sizes.http += await getDirectorySizeBytes(path.join(p, 'cache2'), 8000);
      sizes.crashReports += await getDirectorySizeBytes(path.join(p, 'crashes'), 2000);
    }
    return sizes;
  }
  const seen = new Set();
  for (const p of browser.profilePaths) {
    for (const [bucket, rels] of Object.entries(CHROMIUM_CACHE_SUBDIRS)) {
      for (const rel of rels) {
        const full = path.join(p, rel);
        const key = full.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        sizes[bucket] += await getDirectorySizeBytes(full, 6000);
      }
    }
  }
  return sizes;
}

async function detectBrowserFaults(browser, isRunning, cacheSizes, extCountMap) {
  const findings = [];
  const lockNames = browser.isFirefox ? GECKO_LOCK_FILES : CHROMIUM_LOCK_FILES;
  const jsonTargets = browser.isFirefox ? ['policies.json'] : ['Preferences'];
  const dbTargets = browser.isFirefox ? GECKO_SQLITE_DBS : CHROMIUM_SQLITE_DBS;

  // 1. Corrupt JSON preference/policy validation
  if (browser.isFirefox) {
    const polPath = getGeckoPoliciesPath(browser.exePath);
    if (polPath && fs.existsSync(polPath)) {
      try {
        const raw = fs.readFileSync(polPath, 'utf8');
        const check = matrix.validateJsonHealth(raw);
        if (!check.valid) {
          findings.push({
            id: `${browser.id}:corrupt_json:policies`,
            browserId: browser.id,
            severity: 'critical',
            kind: 'corrupt_json',
            title: 'Corrupt distribution/policies.json',
            summary: `Syntax error detected (${check.error}).`,
            reclaimableBytes: 0,
            requiresClosed: true,
            safeAutoFix: true,
            filePath: polPath,
            recommendedAction: 'Back up corrupt file and reset valid empty policy container'
          });
        }
      } catch {}
    }
  } else {
    for (const p of browser.profilePaths) {
      for (const jn of jsonTargets) {
        const full = path.join(p, jn);
        if (!fs.existsSync(full)) continue;
        try {
          const raw = fs.readFileSync(full, 'utf8');
          const check = matrix.validateJsonHealth(raw);
          if (!check.valid) {
            findings.push({
              id: `${browser.id}:corrupt_json:${path.basename(p)}:${jn}`,
              browserId: browser.id,
              severity: 'critical',
              kind: 'corrupt_json',
              title: `Corrupt ${path.basename(p)}\\${jn}`,
              summary: `Malformed JSON (${check.error}).`,
              reclaimableBytes: 0,
              requiresClosed: true,
              safeAutoFix: true,
              filePath: full,
              recommendedAction: 'Save timestamped backup before regenerating clean Preferences'
            });
          }
        } catch {}
      }
    }
  }

  // 2. Stale lock files when zero matching processes exist
  if (!isRunning) {
    for (const p of browser.profilePaths) {
      for (const lf of lockNames) {
        const full = path.join(p, lf);
        if (fs.existsSync(full)) {
          findings.push({
            id: `${browser.id}:stale_lock:${path.basename(p)}:${lf}`,
            browserId: browser.id,
            severity: 'warning',
            kind: 'stale_lock',
            title: `Stale profile lock (${lf})`,
            summary: `Orphaned lock left in ${path.basename(p)} with no running ${browser.name} process.`,
            reclaimableBytes: 0,
            requiresClosed: true,
            safeAutoFix: true,
            filePath: full,
            recommendedAction: 'Remove orphaned lock file safely'
          });
        }
      }
    }
  }

  // 3. Cache bloat checks
  if (cacheSizes.http > 150 * 1024 * 1024) {
    findings.push({
      id: `${browser.id}:bloat_cache:http`,
      browserId: browser.id,
      severity: cacheSizes.http > 700 * 1024 * 1024 ? 'warning' : 'info',
      kind: 'bloat_cache',
      title: 'Large HTTP web cache',
      summary: `${Math.round(cacheSizes.http / (1024 * 1024))} MB accumulated in disposable web cache.`,
      reclaimableBytes: cacheSizes.http,
      requiresClosed: true,
      safeAutoFix: true,
      recommendedAction: 'Clear cache contents while keeping logins and history'
    });
  }
  if (cacheSizes.codeCache > 100 * 1024 * 1024) {
    findings.push({
      id: `${browser.id}:bloat_cache:code`,
      browserId: browser.id,
      severity: cacheSizes.codeCache > 350 * 1024 * 1024 ? 'warning' : 'info',
      kind: 'bloat_cache',
      title: 'Large compiled JS Code Cache',
      summary: `${Math.round(cacheSizes.codeCache / (1024 * 1024))} MB of stale compiled JS bytecode cache.`,
      reclaimableBytes: cacheSizes.codeCache,
      requiresClosed: true,
      safeAutoFix: true,
      recommendedAction: 'Prune stale V8 Code Cache (rebuilds cleanly on next visit)'
    });
  }
  if (cacheSizes.gpuShader > 64 * 1024 * 1024) {
    findings.push({
      id: `${browser.id}:shader_bloat:gpu`,
      browserId: browser.id,
      severity: 'info',
      kind: 'shader_bloat',
      title: 'Bloated GPU / Dawn shader cache',
      summary: `${Math.round(cacheSizes.gpuShader / (1024 * 1024))} MB of compiled GPU/WebGPU shaders.`,
      reclaimableBytes: cacheSizes.gpuShader,
      requiresClosed: true,
      safeAutoFix: true,
      recommendedAction: 'Rebuild clean GPUCache and DawnCache pipelines'
    });
  }
  if (cacheSizes.serviceWorker > 128 * 1024 * 1024) {
    findings.push({
      id: `${browser.id}:bloat_cache:sw`,
      browserId: browser.id,
      severity: 'warning',
      kind: 'bloat_cache',
      title: 'Large Service Worker CacheStorage',
      summary: `${Math.round(cacheSizes.serviceWorker / (1024 * 1024))} MB stored by offline PWAs/sites.`,
      reclaimableBytes: cacheSizes.serviceWorker,
      requiresClosed: true,
      safeAutoFix: true,
      recommendedAction: 'Prune offline CacheStorage contents (keeps cookies & logins)'
    });
  }
  if (cacheSizes.crashReports > 10 * 1024 * 1024) {
    findings.push({
      id: `${browser.id}:crash_dumps`,
      browserId: browser.id,
      severity: 'warning',
      kind: 'crash_dumps',
      title: 'Oversized crash dump reports',
      summary: `${Math.round(cacheSizes.crashReports / (1024 * 1024))} MB of crash reports detected — review GPU/extension stability.`,
      reclaimableBytes: cacheSizes.crashReports,
      requiresClosed: true,
      safeAutoFix: true,
      recommendedAction: 'Clear old crash dumps and check risky extensions'
    });
  }

  // 4. SQLite DB compaction candidates (> 8 MB)
  let dbBytes = 0;
  for (const p of browser.profilePaths) {
    for (const dbName of dbTargets) {
      const full = path.join(p, dbName);
      try {
        const st = fs.statSync(full);
        if (st.size > 8 * 1024 * 1024) dbBytes += st.size;
      } catch {}
    }
  }
  if (dbBytes > 0) {
    findings.push({
      id: `${browser.id}:sqlite_fragmented`,
      browserId: browser.id,
      severity: 'info',
      kind: 'sqlite_fragmented',
      title: 'SQLite profile DBs eligible for compaction',
      summary: `${Math.round(dbBytes / (1024 * 1024))} MB across History/Favicons/Places databases.`,
      reclaimableBytes: Math.round(dbBytes * 0.12),
      requiresClosed: true,
      safeAutoFix: true,
      recommendedAction: 'Backup, verify integrity, and VACUUM while closed'
    });
  }

  // 5. Risky extensions cross-link
  const extInfo = extCountMap.get(browser.id);
  if (extInfo && extInfo.highRisk > 0) {
    findings.push({
      id: `${browser.id}:risky_extensions`,
      browserId: browser.id,
      severity: 'warning',
      kind: 'risky_extensions',
      title: `${extInfo.highRisk} high-permission extension(s)`,
      summary: `Audited ${extInfo.total} extensions; review broad-permission add-ons that increase RAM/CPU.`,
      reclaimableBytes: 0,
      requiresClosed: false,
      safeAutoFix: false,
      recommendedAction: 'Inspect inside the Extensions panel and disable unused add-ons'
    });
  }

  // 6. Deprecated/legacy or sign-in blocking HKCU policies
  if (browser.caps.policySupport === 'hkcu_full' && process.platform === 'win32') {
    const deprecatedKeys = ['HighEfficiencyModeEnabled', 'EfficiencyModeEnabled'];
    for (const dk of deprecatedKeys) {
      const val = await readHkcuDwordRaw(browser.caps.policyRoot, dk);
      if (val !== null) {
        findings.push({
          id: `${browser.id}:policy_fix:${dk}`,
          browserId: browser.id,
          severity: 'warning',
          kind: 'policy_conflict',
          title: `Deprecated legacy policy (${dk})`,
          summary: `${dk} = ${val} is obsolete in current Chromium builds and should be removed.`,
          reclaimableBytes: 0,
          requiresClosed: false,
          safeAutoFix: true,
          recommendedAction: `Remove deprecated ${dk} registry policy`
        });
      }
    }
    const authBlockingChecks = [
      { key: 'BrowserSignin', badValue: 0, label: 'Browser sign-in disabled by policy' },
      { key: 'SigninAllowed', badValue: 0, label: 'Account sign-in blocked by policy' },
      { key: 'BlockThirdPartyCookies', badValue: 1, label: 'Third-party cookies blocked by policy (breaks Google/YouTube login)' },
      { key: 'ForceYouTubeRestrict', badValue: 2, label: 'YouTube strict restriction forced by policy' }
    ];
    for (const chk of authBlockingChecks) {
      const val = await readHkcuDwordRaw(browser.caps.policyRoot, chk.key);
      if (val === chk.badValue) {
        findings.push({
          id: `${browser.id}:policy_fix:${chk.key}`,
          browserId: browser.id,
          severity: 'warning',
          kind: 'policy_conflict',
          title: chk.label,
          summary: `${chk.key} = ${val} in ${browser.caps.policyRoot} can cause YouTube / Google login errors (youtube.com/oops).`,
          reclaimableBytes: 0,
          requiresClosed: false,
          safeAutoFix: true,
          recommendedAction: `Remove conflicting ${chk.key} policy override`
        });
      }
    }
  }

  // 7. Conflicting ad-blocker notice on Brave (advisory only — never auto-disable user extensions)
  if (browser.id === 'brave' && extInfo && extInfo.adblockOverlap) {
    findings.push({
      id: `${browser.id}:adblock_overlap`,
      browserId: browser.id,
      severity: 'warning',
      kind: 'extension_conflict',
      title: 'Third-party adblocker overlaps with Brave Shields',
      summary: `${extInfo.adblockOverlap} requests cookie/all-site access alongside Brave Shields, which can trigger YouTube login redirects (youtube.com/oops).`,
      reclaimableBytes: 0,
      requiresClosed: false,
      safeAutoFix: false,
      recommendedAction: 'Temporarily disable the extra adblocker on youtube.com / accounts.google.com or rely on Brave Shields'
    });
  }

  return findings;
}

async function readCurrentOptimizationValues(browser) {
  const defs = matrix.getOptimizationDefinitions(browser.id);
  const values = {};
  if (browser.caps.policySupport === 'hkcu_full') {
    for (const d of defs) {
      if (d.kind === 'policy' && d.policyKey) {
        values[d.id] = await readHkcuDword(browser.caps.policyRoot, d.policyKey);
      }
    }
  } else if (browser.isFirefox) {
    const polDoc = readGeckoPoliciesJson(browser.exePath);
    const primaryProfile = browser.roamingProfiles[0] || browser.profilePaths[0];
    const userJs = primaryProfile ? parseManagedUserJs(primaryProfile).prefs : {};
    for (const d of defs) {
      if (d.kind === 'gecko_pref' && d.prefKey) {
        values[d.id] = userJs[d.prefKey] !== undefined ? userJs[d.prefKey] : null;
      } else if (d.kind === 'gecko_policy_bundle' && d.policyBundle) {
        const keys = Object.keys(d.policyBundle);
        const allPresent = keys.every((k) => polDoc.policies && polDoc.policies[k] !== undefined);
        values[d.id] = allPresent ? true : null;
      }
    }
  }
  return values;
}

async function scanInstalledBrowsers(options = {}) {
  const browsers = resolveInstalledBrowsers();
  const procNames = browsers.map((b) => b.processName);
  const [procMap, extAuditResult] = await Promise.all([
    queryRunningBrowserProcesses(procNames),
    Promise.resolve().then(() => extensionsAudit.auditBrowserExtensions()).catch(() => ({ extensions: [] }))
  ]);

  const extList = Array.isArray(extAuditResult?.extensions) ? extAuditResult.extensions : [];
  const extByBrowser = new Map();
  const extCounts = new Map();
  for (const ext of extList) {
    const bid = String(ext.browserId || '').toLowerCase();
    if (!extByBrowser.has(bid)) {
      extByBrowser.set(bid, []);
      extCounts.set(bid, { total: 0, highRisk: 0, adblockOverlap: null });
    }
    extByBrowser.get(bid).push(ext);
    const c = extCounts.get(bid);
    c.total++;
    const isHigh = ext.riskLevel === 'high' || ext.risk === 'high';
    if (isHigh) c.highRisk++;
    const extName = String(ext.name || '');
    const perms = Array.isArray(ext.flaggedPermissions) ? ext.flaggedPermissions : [];
    if (
      bid === 'brave'
      && /adblock/i.test(extName)
      && perms.includes('cookies')
      && !c.adblockOverlap
    ) {
      c.adblockOverlap = extName;
    }
  }

  const ledger = configLedger.getSuiteConfigLedger(options.userDataPath);
  const browserLedgerEntries = (ledger.entries || []).filter(
    (e) => e.kind === 'browser_policy' || e.kind === 'browser_pref'
  );

  const results = [];
  for (const b of browsers) {
    const procs = splitMatchingProcesses(b, procMap);
    const isRunning = procs.length > 0;
    const ramBytes = procs.reduce((acc, p) => acc + (Number(p.ws) || 0), 0);
    const cpuSec = procs.reduce((acc, p) => acc + (Number(p.cpu) || 0), 0);
    const cacheSizes = await computeCacheBreakdown(b);
    const currentValues = await readCurrentOptimizationValues(b);
    const defs = matrix.getOptimizationDefinitions(b.id);
    const preset = matrix.classifyBrowserPreset(b.id, currentValues);
    const findings = await detectBrowserFaults(b, isRunning, cacheSizes, extCounts);
    const health = matrix.scoreBrowserFaults(findings);

    const managedEntries = browserLedgerEntries.filter(
      (e) => e.status !== 'reverted' && String(e.target || '').startsWith(`${b.id}:`)
    );

    results.push({
      id: b.id,
      name: b.name,
      family: b.family || (b.isFirefox ? 'gecko' : 'chromium'),
      tier: b.tier || 'major',
      processName: b.processName,
      executablePath: b.exePath,
      profilePaths: b.profilePaths,
      policySupport: b.caps.policySupport,
      policyRoot: b.caps.policyRoot,
      policyNotice: b.caps.policyNotice,
      settingsHint: b.caps.settingsHint,
      isRunning,
      pids: procs.map((p) => p.pid),
      metrics: {
        ramMb: Math.round(ramBytes / (1024 * 1024)),
        cpuPct: null, // Reported honestly as null on single snapshot; delta-computed on UI poll
        cpuTimeSec: Math.round(cpuSec * 10) / 10,
        gpuPct: null,
        processCount: procs.length
      },
      cacheSizes,
      totalCacheBytes: Object.values(cacheSizes).reduce((a, v) => a + v, 0),
      activePreset: preset,
      currentValues,
      optimizations: defs,
      findings,
      health,
      extensions: (extByBrowser.get(b.id) || []).slice(0, 60),
      managedEntries
    });
  }

  return {
    ok: true,
    platform: process.platform,
    scannedAt: new Date().toISOString(),
    browsers: results,
    rejectedTweaks: matrix.REJECTED_TWEAKS_TRANSPARENCY
  };
}

async function applySingleItem(browser, def, desiredValue, options = {}) {
  const { userDataPath, skipLedger = false } = options;
  const ledgerId = `browser:${browser.id}:${def.id}`;

  if (def.kind === 'policy' && browser.caps.policySupport === 'hkcu_full') {
    const prev = await readHkcuDword(browser.caps.policyRoot, def.policyKey);
    const res = await writeHkcuDword(browser.caps.policyRoot, def.policyKey, desiredValue);
    if (!res.ok) return res;
    if (!skipLedger) {
      await configLedger.recordSuiteChange({
        id: ledgerId,
        kind: 'browser_policy',
        target: `${browser.id}:${def.id}`,
        label: `${browser.name} — ${def.label}`,
        category: 'Browsers',
        reversible: true,
        originalState: { browserId: browser.id, itemId: def.id, policyRoot: browser.caps.policyRoot, policyKey: def.policyKey, value: prev },
        currentState: { browserId: browser.id, itemId: def.id, policyRoot: browser.caps.policyRoot, policyKey: def.policyKey, value: desiredValue }
      }, userDataPath);
    }
    return { ok: true, itemId: def.id, value: desiredValue };
  }

  if (def.kind === 'gecko_pref' && browser.isFirefox) {
    const primaryProfile = browser.roamingProfiles[0] || browser.profilePaths[0];
    if (!primaryProfile) return { ok: false, error: 'No Gecko profile directory found.' };
    const prev = parseManagedUserJs(primaryProfile).prefs[def.prefKey] ?? null;
    const res = writeManagedUserJsPref(primaryProfile, def.prefKey, desiredValue);
    if (!res.ok) return res;
    if (!skipLedger) {
      await configLedger.recordSuiteChange({
        id: ledgerId,
        kind: 'browser_pref',
        target: `${browser.id}:${def.id}`,
        label: `${browser.name} — ${def.label}`,
        category: 'Browsers',
        reversible: true,
        originalState: { browserId: browser.id, itemId: def.id, profilePath: primaryProfile, prefKey: def.prefKey, value: prev },
        currentState: { browserId: browser.id, itemId: def.id, profilePath: primaryProfile, prefKey: def.prefKey, value: desiredValue }
      }, userDataPath);
    }
    return { ok: true, itemId: def.id, value: desiredValue };
  }

  if (def.kind === 'gecko_policy_bundle' && browser.isFirefox) {
    const prevDoc = readGeckoPoliciesJson(browser.exePath);
    const prevPresent = Object.keys(def.policyBundle).every((k) => prevDoc.policies && prevDoc.policies[k] !== undefined);
    const remove = desiredValue !== true;
    const res = writeGeckoPoliciesBundle(browser.exePath, def.policyBundle, remove);
    if (!res.ok) return res;
    if (!skipLedger) {
      await configLedger.recordSuiteChange({
        id: ledgerId,
        kind: 'browser_policy',
        target: `${browser.id}:${def.id}`,
        label: `${browser.name} — ${def.label}`,
        category: 'Browsers',
        reversible: true,
        originalState: { browserId: browser.id, itemId: def.id, exePath: browser.exePath, policyBundle: def.policyBundle, applied: prevPresent },
        currentState: { browserId: browser.id, itemId: def.id, exePath: browser.exePath, policyBundle: def.policyBundle, applied: !remove }
      }, userDataPath);
    }
    return { ok: true, itemId: def.id, value: !remove ? true : null };
  }

  return { ok: false, error: `Unsupported optimization kind: ${def.kind}` };
}

async function applyMaintenanceAction(browser, maintId) {
  let freedBytes = 0;
  if (maintId === 'maint_http_cache') {
    for (const p of browser.profilePaths) {
      if (browser.isFirefox) {
        freedBytes += (await emptyDirContentsSafe(path.join(p, 'cache2'), p)).freedBytes;
        freedBytes += (await emptyDirContentsSafe(path.join(p, 'crashes'), p)).freedBytes;
      } else {
        for (const rel of [...CHROMIUM_CACHE_SUBDIRS.http, ...CHROMIUM_CACHE_SUBDIRS.crashReports]) {
          freedBytes += (await emptyDirContentsSafe(path.join(p, rel), p)).freedBytes;
        }
      }
    }
    return { ok: true, freedBytes, detail: `Cleared ${Math.round(freedBytes / (1024 * 1024))} MB cache & crash dumps.` };
  }
  if (maintId === 'maint_gpu_shader_cache' && !browser.isFirefox) {
    for (const p of browser.profilePaths) {
      for (const rel of CHROMIUM_CACHE_SUBDIRS.gpuShader) {
        freedBytes += (await emptyDirContentsSafe(path.join(p, rel), p)).freedBytes;
      }
    }
    return { ok: true, freedBytes, detail: `Rebuilt GPU/Dawn shaders (${Math.round(freedBytes / (1024 * 1024))} MB freed).` };
  }
  if (maintId === 'maint_code_cache' && !browser.isFirefox) {
    for (const p of browser.profilePaths) {
      for (const rel of CHROMIUM_CACHE_SUBDIRS.codeCache) {
        freedBytes += (await emptyDirContentsSafe(path.join(p, rel), p)).freedBytes;
      }
    }
    return { ok: true, freedBytes, detail: `Pruned compiled JS Code Cache (${Math.round(freedBytes / (1024 * 1024))} MB freed).` };
  }
  if (maintId === 'maint_service_worker_cache' && !browser.isFirefox) {
    for (const p of browser.profilePaths) {
      for (const rel of CHROMIUM_CACHE_SUBDIRS.serviceWorker) {
        freedBytes += (await emptyDirContentsSafe(path.join(p, rel), p)).freedBytes;
      }
    }
    return { ok: true, freedBytes, detail: `Cleared Service Worker CacheStorage (${Math.round(freedBytes / (1024 * 1024))} MB freed).` };
  }
  if (maintId === 'maint_sqlite_vacuum') {
    return await vacuumBrowserSqliteDbs(browser);
  }
  return { ok: false, error: `Unsupported maintenance action: ${maintId}` };
}

async function vacuumBrowserSqliteDbs(browser) {
  let sqliteMod = null;
  try {
    sqliteMod = require('node:sqlite');
  } catch {
    sqliteMod = null;
  }
  if (!sqliteMod || typeof sqliteMod.DatabaseSync !== 'function') {
    return {
      ok: true,
      skipped: true,
      freedBytes: 0,
      detail: 'SQLite runtime unavailable on this build — skipped safely with zero changes.'
    };
  }
  const dbTargets = browser.isFirefox ? GECKO_SQLITE_DBS : CHROMIUM_SQLITE_DBS;
  let totalFreed = 0;
  let compacted = 0;

  for (const p of browser.profilePaths) {
    for (const dbName of dbTargets) {
      const dbPath = path.join(p, dbName);
      if (!fs.existsSync(dbPath) || !isStrictlyInside(dbPath, p)) continue;
      const bakPath = `${dbPath}.sn_bak_${Date.now()}`;
      try {
        const beforeSize = fs.statSync(dbPath).size;
        if (beforeSize < 1024 * 1024) continue;
        fs.copyFileSync(dbPath, bakPath);
        const db = new sqliteMod.DatabaseSync(dbPath);
        try {
          const check = db.prepare('PRAGMA integrity_check;').get();
          const status = Object.values(check || {})[0];
          if (String(status).toLowerCase() !== 'ok') {
            throw new Error(`Integrity check failed: ${status}`);
          }
          db.exec('VACUUM;');
          db.exec('PRAGMA optimize;');
        } finally {
          db.close();
        }
        const afterSize = fs.statSync(dbPath).size;
        totalFreed += Math.max(0, beforeSize - afterSize);
        compacted++;
        try { fs.unlinkSync(bakPath); } catch {}
      } catch {
        // Restore verified backup immediately on any error
        try {
          if (fs.existsSync(bakPath)) {
            fs.copyFileSync(bakPath, dbPath);
            fs.unlinkSync(bakPath);
          }
        } catch {}
      }
    }
  }
  return {
    ok: true,
    freedBytes: totalFreed,
    detail: `Compacted ${compacted} SQLite database(s), freed ${Math.round(totalFreed / (1024 * 1024))} MB.`
  };
}

async function applyBrowserPreset(browserId, preset = 'safe_balanced', options = {}) {
  return await withBrowserLock(browserId, async () => {
    const browsers = resolveInstalledBrowsers();
    const browser = browsers.find((b) => b.id === browserId);
    if (!browser) return { ok: false, error: `Browser not installed: ${browserId}` };

    const procMap = await queryRunningBrowserProcesses([browser.processName]);
    const isRunning = splitMatchingProcesses(browser, procMap).length > 0;
    const targets = matrix.getPresetTargets(browserId, preset);
    const defs = matrix.getOptimizationDefinitions(browserId);

    const applied = [];
    const deferred = [];
    const errors = [];
    let freedBytes = 0;

    for (const def of defs) {
      const targetVal = targets[def.id];
      if (def.kind === 'maintenance') {
        if (targetVal !== true) continue;
        if (isRunning && options.liveSafeOnly !== false) {
          deferred.push({ itemId: def.id, label: def.label, reason: 'Browser is running' });
          continue;
        }
        if (isRunning) {
          deferred.push({ itemId: def.id, label: def.label, reason: 'Browser must be closed first' });
          continue;
        }
        const mRes = await applyMaintenanceAction(browser, def.id);
        if (mRes.ok) {
          freedBytes += Number(mRes.freedBytes || 0);
          applied.push({ itemId: def.id, label: def.label, detail: mRes.detail || 'Completed' });
        } else {
          errors.push({ itemId: def.id, label: def.label, error: mRes.error });
        }
        continue;
      }

      if (def.requiresClosed && isRunning) {
        deferred.push({ itemId: def.id, label: def.label, reason: 'Browser is running (user.js edit deferred)' });
        continue;
      }

      try {
        const res = await applySingleItem(browser, def, targetVal, { userDataPath: options.userDataPath });
        if (res.ok) applied.push({ itemId: def.id, label: def.label, value: targetVal });
        else errors.push({ itemId: def.id, label: def.label, error: res.error });
      } catch (err) {
        errors.push({ itemId: def.id, label: def.label, error: err?.message || `Failed to apply ${def.label}.` });
      }
    }

    return {
      ok: errors.length === 0,
      browserId,
      preset,
      isRunning,
      applied,
      deferred,
      errors,
      freedBytes
    };
  });
}

async function setBrowserOptimizationToggle(browserId, itemId, value, options = {}) {
  return await withBrowserLock(browserId, async () => {
    const browsers = resolveInstalledBrowsers();
    const browser = browsers.find((b) => b.id === browserId);
    if (!browser) return { ok: false, error: `Browser not installed: ${browserId}` };
    const def = matrix.getOptimizationDefinitions(browserId).find((d) => d.id === itemId);
    if (!def) return { ok: false, error: `Unknown optimization item: ${itemId}` };

    const procMap = await queryRunningBrowserProcesses([browser.processName]);
    const isRunning = splitMatchingProcesses(browser, procMap).length > 0;
    if (def.requiresClosed && isRunning) {
      return { ok: false, deferred: true, error: `Close ${browser.name} gracefully before changing "${def.label}".` };
    }
    if (def.kind === 'maintenance') {
      return await applyMaintenanceAction(browser, def.id);
    }
    return await applySingleItem(browser, def, value, { userDataPath: options.userDataPath });
  });
}

async function fixBrowserFaults(browserId, faultIds = [], options = {}) {
  return await withBrowserLock(browserId, async () => {
    const browsers = resolveInstalledBrowsers();
    const browser = browsers.find((b) => b.id === browserId);
    if (!browser) return { ok: false, error: `Browser not installed: ${browserId}` };
    const procMap = await queryRunningBrowserProcesses([browser.processName]);
    const isRunning = splitMatchingProcesses(browser, procMap).length > 0;
    const allLiveSafePolicyFixes = Array.isArray(faultIds)
      && faultIds.length > 0
      && faultIds.every((fid) => String(fid).includes(':policy_fix:'));
    if (isRunning && !allLiveSafePolicyFixes) {
      return { ok: false, requiresClose: true, error: `${browser.name} is still running. Close it gracefully first.` };
    }

    const fixed = [];
    const errors = [];
    let freedBytes = 0;

    for (const fid of faultIds) {
      if (fid.includes(':bloat_cache:http') || fid.includes(':crash_dumps')) {
        const res = await applyMaintenanceAction(browser, 'maint_http_cache');
        if (res.ok) { freedBytes += res.freedBytes || 0; fixed.push(fid); }
        else errors.push({ id: fid, error: res.error });
      } else if (fid.includes(':shader_bloat:gpu')) {
        const res = await applyMaintenanceAction(browser, 'maint_gpu_shader_cache');
        if (res.ok) { freedBytes += res.freedBytes || 0; fixed.push(fid); }
        else errors.push({ id: fid, error: res.error });
      } else if (fid.includes(':bloat_cache:code')) {
        const res = await applyMaintenanceAction(browser, 'maint_code_cache');
        if (res.ok) { freedBytes += res.freedBytes || 0; fixed.push(fid); }
        else errors.push({ id: fid, error: res.error });
      } else if (fid.includes(':policy_fix:')) {
        const policyKey = fid.split(':').pop();
        if (!POLICY_AUTO_FIX_ALLOWLIST.has(policyKey) || browser.caps.policySupport !== 'hkcu_full') {
          errors.push({ id: fid, error: `Refused non-allowlisted policy repair: ${policyKey}` });
          continue;
        }
        const res = await deleteHkcuValueRaw(browser.caps.policyRoot, policyKey);
        if (res.ok) fixed.push(fid);
        else errors.push({ id: fid, error: res.error });
      } else if (fid.includes(':bloat_cache:sw')) {
        const res = await applyMaintenanceAction(browser, 'maint_service_worker_cache');
        if (res.ok) { freedBytes += res.freedBytes || 0; fixed.push(fid); }
        else errors.push({ id: fid, error: res.error });
      } else if (fid.includes(':sqlite_fragmented')) {
        const res = await applyMaintenanceAction(browser, 'maint_sqlite_vacuum');
        if (res.ok) { freedBytes += res.freedBytes || 0; fixed.push(fid); }
        else errors.push({ id: fid, error: res.error });
      } else if (fid.includes(':stale_lock:')) {
        const parts = fid.split(':');
        const lockName = parts.pop();
        const targetProfileBase = parts.length >= 3 ? parts[2] : null;
        const allowedLockNames = new Set(browser.isFirefox ? GECKO_LOCK_FILES : CHROMIUM_LOCK_FILES);
        if (!allowedLockNames.has(lockName)) {
          errors.push({ id: fid, error: `Refused to delete non-allowlisted lock file name: ${lockName}` });
          continue;
        }
        for (const p of browser.profilePaths) {
          if (targetProfileBase && path.basename(p).toLowerCase() !== targetProfileBase.toLowerCase()) continue;
          const target = path.join(p, lockName);
          if (fs.existsSync(target) && isStrictlyInside(target, p)) {
            try { fs.unlinkSync(target); fixed.push(fid); } catch (err) { errors.push({ id: fid, error: err.message }); }
          }
        }
      } else if (fid.includes(':corrupt_json:')) {
        const targetFile = browser.isFirefox
          ? getGeckoPoliciesPath(browser.exePath)
          : browser.profilePaths
            .map((p) => path.join(p, 'Preferences'))
            .find((fp) => {
              try {
                if (!fs.existsSync(fp)) return false;
                return !matrix.validateJsonHealth(fs.readFileSync(fp, 'utf8')).valid;
              } catch {
                return false;
              }
            });
        if (targetFile) {
          const bak = `${targetFile}.corrupt.${Date.now()}.bak`;
          try {
            fs.copyFileSync(targetFile, bak);
            writeJsonAtomicSync(targetFile, browser.isFirefox ? { policies: {} } : {}, { backup: false });
            fixed.push(fid);
          } catch (err) {
            errors.push({ id: fid, error: err.message });
          }
        }
      }
    }

    return { ok: errors.length === 0, browserId, fixed, errors, freedBytes };
  });
}

async function closeBrowserGracefully(browserId, options = {}) {
  const timeoutMs = Math.min(20000, Math.max(2000, Number(options.timeoutMs || 8000)));
  const browsers = resolveInstalledBrowsers();
  const browser = browsers.find((b) => b.id === browserId);
  if (!browser) return { ok: false, error: `Browser not installed: ${browserId}` };
  if (process.platform !== 'win32') {
    return { ok: true, closed: true, remainingPids: [], exePath: browser.exePath };
  }

  const procMap = await queryRunningBrowserProcesses([browser.processName]);
  const initialProcs = splitMatchingProcesses(browser, procMap);
  if (initialProcs.length === 0) {
    return { ok: true, closed: true, remainingPids: [], exePath: browser.exePath };
  }

  const pidList = initialProcs.map((p) => Number(p.pid)).filter((n) => Number.isInteger(n) && n > 0);
  const psBin = resolveSystemBinary('powershell.exe');
  const script = `
    $pids = @(${pidList.join(',')})
    foreach ($id in $pids) {
      $p = Get-Process -Id $id -ErrorAction SilentlyContinue
      if ($p -and $p.MainWindowHandle -ne 0) {
        [void]$p.CloseMainWindow()
      }
    }
  `;
  try {
    await execFileAsync(psBin, ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 5000, windowsHide: true });
  } catch {}

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 400));
    const check = splitMatchingProcesses(browser, await queryRunningBrowserProcesses([browser.processName]));
    if (check.length === 0) {
      return { ok: true, closed: true, remainingPids: [], exePath: browser.exePath };
    }
  }

  const remaining = splitMatchingProcesses(browser, await queryRunningBrowserProcesses([browser.processName]));
  if (remaining.length > 0 && options.confirmForce === true) {
    const remPids = remaining.map((p) => Number(p.pid)).filter((n) => Number.isInteger(n) && n > 0);
    const forceScript = `Stop-Process -Id @(${remPids.join(',')}) -Force -ErrorAction SilentlyContinue`;
    try {
      await execFileAsync(psBin, ['-NoProfile', '-NonInteractive', '-Command', forceScript], { timeout: 5000, windowsHide: true });
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
    const afterForce = splitMatchingProcesses(browser, await queryRunningBrowserProcesses([browser.processName]));
    return {
      ok: afterForce.length === 0,
      closed: afterForce.length === 0,
      remainingPids: afterForce.map((p) => p.pid),
      exePath: browser.exePath
    };
  }

  return {
    ok: false,
    closed: false,
    remainingPids: remaining.map((p) => p.pid),
    exePath: browser.exePath,
    error: `${browser.name} still has ${remaining.length} open process(es). Save any unsaved tabs and retry.`
  };
}

async function relaunchBrowser(browserId) {
  const browsers = resolveInstalledBrowsers();
  const browser = browsers.find((b) => b.id === browserId);
  if (!browser || !browser.exePath) {
    return { ok: false, error: `Executable not found for ${browserId}.` };
  }
  if (process.platform !== 'win32') {
    return { ok: true, relaunched: true, exePath: browser.exePath };
  }
  const { spawn } = require('child_process');
  const args = browser.isFirefox ? [] : ['--restore-last-session'];
  try {
    const child = spawn(browser.exePath, args, { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    return { ok: true, relaunched: true, exePath: browser.exePath };
  } catch (err) {
    return { ok: false, error: err?.message || `Failed to relaunch ${browser.name}.` };
  }
}

async function revertManagedLedgerEntry(entry, options = {}) {
  const orig = entry?.originalState || {};
  if (entry?.kind === 'browser_policy' && orig.policyRoot && orig.policyKey) {
    const res = await writeHkcuDword(orig.policyRoot, orig.policyKey, orig.value ?? null);
    return { success: Boolean(res.ok), error: res.error || '' };
  }
  if (entry?.kind === 'browser_policy' && orig.exePath && orig.policyBundle) {
    const res = writeGeckoPoliciesBundle(orig.exePath, orig.policyBundle, !orig.applied);
    return { success: Boolean(res.ok), error: res.error || '' };
  }
  if (entry?.kind === 'browser_pref' && orig.profilePath && orig.prefKey) {
    const res = writeManagedUserJsPref(orig.profilePath, orig.prefKey, orig.value ?? null);
    return { success: Boolean(res.ok), error: res.error || '' };
  }
  return { success: false, error: 'Unsupported browser ledger entry state.' };
}

async function revertBrowserChanges(browserId, options = {}) {
  const ledger = configLedger.getSuiteConfigLedger(options.userDataPath);
  const targets = (ledger.entries || []).filter(
    (e) => (e.kind === 'browser_policy' || e.kind === 'browser_pref')
      && e.status !== 'reverted'
      && String(e.target || '').startsWith(`${browserId}:`)
  );
  const reverted = [];
  const errors = [];
  for (const e of targets) {
    const r = await configLedger.revertLedgerEntry(e.id, { userDataPath: options.userDataPath });
    if (r.success) reverted.push(e.id);
    else errors.push({ id: e.id, error: r.error });
  }
  return { ok: errors.length === 0, browserId, reverted, errors };
}

async function revertAllBrowserChanges(options = {}) {
  const ledger = configLedger.getSuiteConfigLedger(options.userDataPath);
  const targets = (ledger.entries || []).filter(
    (e) => (e.kind === 'browser_policy' || e.kind === 'browser_pref') && e.status !== 'reverted'
  );
  const reverted = [];
  const errors = [];
  for (const e of targets) {
    const r = await configLedger.revertLedgerEntry(e.id, { userDataPath: options.userDataPath });
    if (r.success) reverted.push(e.id);
    else errors.push({ id: e.id, error: r.error });
  }
  return { ok: errors.length === 0, reverted, errors };
}

module.exports = {
  resolveInstalledBrowsers,
  scanInstalledBrowsers,
  applyBrowserPreset,
  setBrowserOptimizationToggle,
  fixBrowserFaults,
  closeBrowserGracefully,
  relaunchBrowser,
  revertManagedLedgerEntry,
  revertBrowserChanges,
  revertAllBrowserChanges
};
