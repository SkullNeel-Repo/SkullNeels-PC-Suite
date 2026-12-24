const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFile } = require('child_process');
const { StringDecoder } = require('string_decoder');
const {
  isProtectedProcessName,
  isProtectedPath,
  isProtectedService
} = require('./anticheat-guard');
const { isPrivateOrRestrictedHost } = require('./system-info');
const { getRigProfile } = require('./rig-profile');
const { getSafetyMetadata } = require('./safety-metadata');

const WINGET_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{1,127}$/;
const WINGET_SOURCE_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,31}$/;
const UNSTABLE_RELEASE_REGEX = /(?:^|[\s\-_.])(alpha|beta|rc\d*|preview|canary|nightly|dev|insiders|ptb|pre)(?:$|[\s.\-_0-9])/i;
const ANSI_REGEX = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07]*\x07/g;
const SEPARATOR_LINE_REGEX = /^-{10,}\s*$/;
const SPINNER_OR_BAR_REGEX = /^(?:[\s\\|/=]{1,16}|[\s\-\\|/]{1,10}|[\s█▓▒░▄▀■]+(?:\d{1,3}%\s*)?)$/;

const BUNDLED_ADVISORIES_PATH = path.join(__dirname, '..', '..', 'advisories', 'update-advisories.json');
const DEFAULT_ADVISORY_URL = 'https://raw.githubusercontent.com/SkullNeel-Repo/SkullNeels-PC-Suite/main/advisories/update-advisories.json';
const ADVISORY_FETCH_TIMEOUT_MS = 2500;
const ADVISORY_CACHE_TTL_MS = 10 * 60 * 1000;
const LOW_DISK_THRESHOLD_GB = 2;

let remoteAdvisoryCache = null;

const GAMES_LAUNCHERS_REGEX = /(steam|epicgames|epic\s*games|riot|valorant|league\s*of\s*legends|battle\.?net|blizzard|electronic\s*arts|eadesktop|origin|ubisoft|uplay|gog\.com|gog\s*galaxy|galaxyclient|playnite|rockstar|wargaming|minecraft|roblox|hoyoverse|curseforge|heroic|xbox|gamingservices|gamingapp|vanguard|easyanticheat|battleye|faceit|anticheat)/i;
const DRIVERS_HARDWARE_REGEX = /\b(driver|vigembus|bus\s+driver|hidhide|winfsp|npcap|vb-cable|chipset|nvidia|geforce|cuda|physx|amd|radeon|ryzen|intel|realtek|razer|logitech|logi|corsair|icue|steelseries|asus|armoury|aura|msi|dragon\s*center|afterburner|gigabyte|aorus|nzxt|elgato|hyperx|wacom|creative|synaptics|displaylink|killer|samsung\.magician)\b/i;
const SYSTEM_RUNTIME_REGEX = /^Microsoft\./i;
const SYSTEM_RUNTIME_KEYWORDS_REGEX = /\b(vc\+\+|visual\s*c\+\+|redistributable|\.net|dotnet|webview2|powershell|windows\s*terminal|directx|openal|vulkan\s*runtime|windows\s*app\s*runtime|desktop\s*runtime)\b/i;

const KNOWN_PROCESS_ALIASES = {
  'microsoft.visualstudiocode': ['code'],
  '7zip.7zip': ['7zfm', '7zg', '7z'],
  'notepad++.notepad++': ['notepad++'],
  'obsproject.obsstudio': ['obs64', 'obs32'],
  'mozilla.firefox': ['firefox'],
  'google.chrome': ['chrome'],
  'microsoft.edge': ['msedge'],
  'brave.brave': ['brave'],
  'videolan.vlc': ['vlc'],
  'discord.discord': ['discord'],
  'spotify.spotify': ['spotify'],
  'valve.steam': ['steam'],
  'epicgames.epicgameslauncher': ['epicgameslauncher'],
  'git.git': ['git'],
  'openjs.nodejs.lts': ['node'],
  'openjs.nodejs': ['node'],
  'docker.dockerdesktop': ['docker desktop', 'com.docker.backend'],
  'nvidia.geforceexperience': ['geforceexperience', 'nvcontainer'],
  'nvidia.app': ['nvidia app', 'nvidia overlay'],
  'logitech.ghub': ['lghub', 'lghub_agent'],
  'corsair.icue.5': ['icue'],
  'microsoft.windowsterminal': ['windowsterminal']
};

const GENERIC_PROCESS_TOKENS = new Set([
  'microsoft', 'windows', 'adobe', 'google', 'apple', 'oracle', 'mozilla', 'openjs',
  'python', 'software', 'system', 'runtime', 'redistributable', 'desktop', 'player',
  'media', 'update', 'updater', 'client', 'launcher', 'suite', 'tools', 'tool',
  'utility', 'app', 'apps', 'driver', 'drivers', 'control', 'panel', 'service',
  'services', 'helper', 'installer', 'setup', 'manager', 'edition', 'standard',
  'home', 'pro', 'plus', 'free', 'core', 'common', 'x64', 'x86', 'arm64', 'lts'
]);

let activeUpdateAbort = null;

function isValidWingetId(id) {
  return typeof id === 'string' && WINGET_ID_REGEX.test(id);
}

function isUnstableRelease(pkgOrFields = {}) {
  const fields = [
    pkgOrFields.id,
    pkgOrFields.name,
    pkgOrFields.version,
    pkgOrFields.available
  ];
  return fields.some(val => typeof val === 'string' && UNSTABLE_RELEASE_REGEX.test(val));
}

function isProtectedWingetPackage(id, name = '') {
  const candidates = new Set();
  for (const raw of [id, name]) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    candidates.add(raw.trim());
    for (const tok of raw.split(/[\s._-]+/)) {
      if (tok && tok.length >= 2) candidates.add(tok);
    }
  }
  for (const token of candidates) {
    if (isProtectedProcessName(token) || isProtectedPath(token) || isProtectedService(token)) {
      return true;
    }
  }
  return false;
}

function normalizeWingetLine(rawLine) {
  const stripped = String(rawLine || '').replace(ANSI_REGEX, '');
  if (!stripped.includes('\r')) {
    const trimmedEnd = stripped.replace(/\s+$/, '');
    if (!trimmedEnd) return '';
    if (SEPARATOR_LINE_REGEX.test(trimmedEnd)) return trimmedEnd;
    if (SPINNER_OR_BAR_REGEX.test(trimmedEnd)) return '';
    return trimmedEnd;
  }
  const segments = stripped.split('\r');
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i].replace(/\s+$/, '');
    if (!seg) continue;
    if (SEPARATOR_LINE_REGEX.test(seg)) return seg;
    if (SPINNER_OR_BAR_REGEX.test(seg)) continue;
    return seg;
  }
  return '';
}

function extractColumnOffsets(headerLine) {
  const groupMatches = [...headerLine.matchAll(/\S+(?:\s\S+)*/g)];
  if (groupMatches.length >= 4) {
    return groupMatches.map(m => m.index);
  }
  const wordMatches = [...headerLine.matchAll(/\S+/g)];
  return wordMatches.map(m => m.index);
}

function snapTokenStart(line, expectedPos, allowForward = false) {
  if (expectedPos <= 0) return 0;
  if (expectedPos >= line.length) return line.length;
  const pos = expectedPos;

  if (!/\s/.test(line[pos]) && !/\s/.test(line[pos - 1])) {
    let left = pos;
    let steps = 0;
    while (left > 0 && !/\s/.test(line[left - 1]) && steps < 8) {
      left--;
      steps++;
    }
    if (left === 0 || /\s/.test(line[left - 1])) {
      return left;
    }
  }

  if (allowForward && /\s/.test(line[pos])) {
    let right = pos;
    let steps = 0;
    while (right < line.length && /\s/.test(line[right]) && steps < 6) {
      right++;
      steps++;
    }
    if (right < line.length && !/\s/.test(line[right])) {
      return right;
    }
  }

  return pos;
}

/**
 * Locale-independent column-offset parser for `winget.exe upgrade` table output.
 * Permanently excludes alpha/beta/rc/preview/canary/nightly/dev/insiders/ptb/pre entries
 * and preserves the exact `{ name, id, version, available, source, protected }` object shape.
 */
function parseWingetUpgradeOutput(rawStdout) {
  const raw = String(rawStdout || '').replace(/\r\n/g, '\n');
  const lines = raw.split('\n').map(normalizeWingetLine);
  const packages = [];
  const seenIds = new Set();

  let cols = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    if (SEPARATOR_LINE_REGEX.test(line)) {
      let hIdx = i - 1;
      while (hIdx >= 0 && !lines[hIdx]) hIdx--;
      const headerLine = hIdx >= 0 ? lines[hIdx] : '';
      if (headerLine) {
        const extracted = extractColumnOffsets(headerLine);
        if (extracted.length >= 4) {
          cols = extracted;
          continue;
        }
      }
      cols = null;
      continue;
    }

    if (!cols || cols.length < 4) continue;
    let nextNonEmpty = i + 1;
    while (nextNonEmpty < lines.length && !lines[nextNonEmpty]) nextNonEmpty++;
    if (nextNonEmpty < lines.length && SEPARATOR_LINE_REGEX.test(lines[nextNonEmpty])) continue;
    if (line.length <= cols[1]) continue;

    const b1 = snapTokenStart(line, cols[1], true);
    const drift = Math.max(-4, Math.min(4, b1 - cols[1]));
    const b2 = snapTokenStart(line, cols[2] + drift, false);
    const b3 = snapTokenStart(line, cols[3] + drift, false);
    const b4 = cols.length >= 5 ? snapTokenStart(line, cols[4] + drift, false) : line.length;

    if (b1 <= 0 || b2 <= b1 || b3 <= b2) continue;

    const name = line.slice(0, b1).trim();
    const id = line.slice(b1, b2).trim();
    const version = line.slice(b2, b3).trim();
    const available = line.slice(b3, b4).trim();
    const source = cols.length >= 5 ? line.slice(b4).trim() : '';

    if (!name || !isValidWingetId(id) || !version || !available) continue;
    if (isUnstableRelease({ name, id, version, available })) continue;
    if (seenIds.has(id.toLowerCase())) continue;
    seenIds.add(id.toLowerCase());

    const isProtected = isProtectedWingetPackage(id, name);
    packages.push({
      name,
      id,
      version,
      available,
      source: source || 'winget',
      protected: isProtected
    });
  }

  return packages;
}

function loadBundledAdvisories(advisoriesPath = BUNDLED_ADVISORIES_PATH) {
  try {
    if (!fs.existsSync(advisoriesPath)) {
      return { schemaVersion: 1, updatedAt: null, advisories: [] };
    }
    const raw = fs.readFileSync(advisoriesPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.advisories)) {
      return parsed;
    }
  } catch {}
  return { schemaVersion: 1, updatedAt: null, advisories: [] };
}

function isValidAdvisoriesPayload(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.schemaVersion !== 1 || !Array.isArray(payload.advisories)) return false;
  return payload.advisories.every(a =>
    a &&
    typeof a.packageId === 'string' &&
    (a.severity === 'hold_off' || a.severity === 'caution') &&
    typeof a.summary === 'string'
  );
}

function defaultHttpsGetJson(url, timeoutMs = ADVISORY_FETCH_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
      if (parsed.protocol !== 'https:' || !parsed.hostname || isPrivateOrRestrictedHost(parsed.hostname)) {
        return reject(new Error('Advisory URL must be a public HTTPS endpoint.'));
      }
    } catch (err) {
      return reject(err);
    }

    let settled = false;
    const req = https.get(parsed, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        if (!settled) {
          settled = true;
          reject(new Error(`HTTP ${res.statusCode}`));
        }
        return;
      }
      const chunks = [];
      let totalBytes = 0;
      res.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > 512 * 1024) {
          req.destroy(new Error('Advisory response too large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        if (settled) return;
        settled = true;
        try {
          const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve(json);
        } catch (err) {
          reject(err);
        }
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Advisory refresh timed out'));
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

function clearAdvisoryCache() {
  remoteAdvisoryCache = null;
}

async function loadAdvisories(options = {}) {
  if (options.advisoriesData && isValidAdvisoriesPayload(options.advisoriesData)) {
    return { ...options.advisoriesData, source: 'override' };
  }

  const bundled = loadBundledAdvisories(options.bundledPath || BUNDLED_ADVISORIES_PATH);
  const shouldTryRemote =
    !options.skipNetwork &&
    (
      options.refreshAdvisories === true ||
      Boolean(options.advisoryUrl) ||
      typeof options.httpsGetFn === 'function' ||
      typeof options.execFileFn !== 'function'
    );

  if (!shouldTryRemote) {
    return { ...bundled, source: 'bundled' };
  }

  const targetUrl = options.advisoryUrl || DEFAULT_ADVISORY_URL;
  const allowCache = typeof options.httpsGetFn !== 'function' && !options.forceAdvisoryRefresh && !options.forceRefresh;
  const now = Date.now();
  if (
    allowCache &&
    remoteAdvisoryCache &&
    remoteAdvisoryCache.url === targetUrl &&
    (now - remoteAdvisoryCache.fetchedAt) < ADVISORY_CACHE_TTL_MS
  ) {
    return { ...remoteAdvisoryCache.data, source: 'remote-cache' };
  }

  const timeoutMs = typeof options.advisoryTimeoutMs === 'number'
    ? Math.min(ADVISORY_FETCH_TIMEOUT_MS, Math.max(100, options.advisoryTimeoutMs))
    : ADVISORY_FETCH_TIMEOUT_MS;

  let timeoutId = null;
  try {
    const remotePromise = typeof options.httpsGetFn === 'function'
      ? Promise.resolve(options.httpsGetFn(targetUrl, timeoutMs))
      : defaultHttpsGetJson(targetUrl, timeoutMs);

    const remoteData = await Promise.race([
      remotePromise,
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Advisory refresh timeout')), timeoutMs);
      })
    ]);

    if (isValidAdvisoriesPayload(remoteData)) {
      if (allowCache) {
        remoteAdvisoryCache = { url: targetUrl, data: remoteData, fetchedAt: Date.now() };
      }
      return { ...remoteData, source: 'remote' };
    }
  } catch {} finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  return { ...bundled, source: 'bundled' };
}

function detectPackageDriverVendor(pkg) {
  const haystack = `${pkg?.id || ''} ${pkg?.name || ''}`;
  const vendorPatterns = [
    ['NVIDIA', /\b(nvidia|geforce|cuda|physx)\b/i],
    ['AMD', /\b(amd|radeon|ryzen)\b/i],
    ['Intel', /\bintel\b/i],
    ['Realtek', /\brealtek\b/i],
    ['Razer', /\brazer\b/i],
    ['Logitech', /\b(logitech|logi)\b/i],
    ['Corsair', /\b(corsair|icue)\b/i],
    ['SteelSeries', /\bsteelseries\b/i],
    ['ASUS', /\b(asus|armoury|aura)\b/i],
    ['MSI', /\b(msi|afterburner|dragon\s*center)\b/i],
    ['Gigabyte', /\b(gigabyte|aorus)\b/i]
  ];
  for (const [vendor, re] of vendorPatterns) {
    if (re.test(haystack)) return vendor;
  }
  return null;
}

function getRigVendorsSet(rigProfile) {
  const vendors = new Set();
  if (!rigProfile || typeof rigProfile !== 'object') return vendors;

  if (Array.isArray(rigProfile.gpuVendors)) {
    for (const v of rigProfile.gpuVendors) {
      if (v && v !== 'Microsoft') vendors.add(String(v).toUpperCase());
    }
  }
  if (Array.isArray(rigProfile.gpus)) {
    for (const g of rigProfile.gpus) {
      if (g?.vendor && g.vendor !== 'Microsoft') vendors.add(String(g.vendor).toUpperCase());
    }
  }
  if (rigProfile.motherboard?.vendor && rigProfile.motherboard.vendor !== 'Unknown') {
    vendors.add(String(rigProfile.motherboard.vendor).toUpperCase());
  }
  if (rigProfile.motherboard?.manufacturer && rigProfile.motherboard.manufacturer !== 'Unknown') {
    vendors.add(String(rigProfile.motherboard.manufacturer).toUpperCase());
  }
  if (rigProfile.cpu?.name) {
    if (/\bamd\b/i.test(rigProfile.cpu.name)) vendors.add('AMD');
    if (/\bintel\b/i.test(rigProfile.cpu.name)) vendors.add('INTEL');
  }
  return vendors;
}

function findMatchingAdvisory(pkg, advisoriesInput) {
  const list = Array.isArray(advisoriesInput)
    ? advisoriesInput
    : (Array.isArray(advisoriesInput?.advisories) ? advisoriesInput.advisories : []);
  if (list.length === 0 || !pkg?.id) return null;

  const pkgIdLower = String(pkg.id).trim().toLowerCase();
  const avail = String(pkg.available || '').trim();
  const matches = [];

  for (const adv of list) {
    if (!adv || typeof adv.packageId !== 'string') continue;
    if (adv.packageId.trim().toLowerCase() !== pkgIdLower) continue;

    const pattern = String(adv.affectedVersionPattern || '').trim();
    if (!pattern || pattern === '*') {
      matches.push(adv);
      continue;
    }
    try {
      const re = new RegExp(pattern, 'i');
      if (re.test(avail)) {
        matches.push(adv);
      }
    } catch {}
  }

  if (matches.length === 0) return null;
  return matches.find(m => m.severity === 'hold_off') || matches[0];
}

/**
 * Classifies a Winget package into one of 4 strict categories (`third_party`, `system_runtime`,
 * `drivers_hardware`, `games_launchers`), enriches safety metadata, matches rig hardware vendors,
 * and evaluates known update advisories.
 */
function classifyWingetPackage(pkg, rigProfile = null, advisories = null) {
  const id = String(pkg?.id || '').trim();
  const name = String(pkg?.name || '').trim();
  const isProtected = typeof pkg?.protected === 'boolean'
    ? pkg.protected
    : isProtectedWingetPackage(id, name);

  const combined = `${id} ${name}`;
  let category = 'third_party';
  let categoryLabel = '3rd-Party Apps & Tools';
  let tier = 'safe_recommended';
  let defaultSelected = !isProtected;
  let interactiveRecommended = false;
  let advisory = null;
  let vendorMatch = false;
  let driverVendor = null;
  let chips = [];

  if (isProtected || GAMES_LAUNCHERS_REGEX.test(combined)) {
    category = 'games_launchers';
    categoryLabel = 'Games & Launchers';
    tier = 'caution';
    defaultSelected = false;
    interactiveRecommended = false;
    advisory = isProtected
      ? 'Protected by anti-cheat / game launcher safety policy — updates are hard-blocked.'
      : 'Self-updating launcher — unchecked by default';
    chips = ['Close App First'];
  } else if (DRIVERS_HARDWARE_REGEX.test(combined)) {
    category = 'drivers_hardware';
    categoryLabel = 'Drivers & Hardware';
    tier = 'caution';
    defaultSelected = false;
    interactiveRecommended = true;
    driverVendor = detectPackageDriverVendor(pkg);
    const rigVendors = getRigVendorsSet(rigProfile);
    vendorMatch = Boolean(driverVendor && rigVendors.has(driverVendor.toUpperCase()));
    advisory = 'Driver update — fresh releases can cause game stutters or crashes; check notes & make Restore Point first';
    chips = ['Make Restore Point First', 'Interactive Installer', 'Reboot May Be Required'];
  } else if (SYSTEM_RUNTIME_REGEX.test(id) || SYSTEM_RUNTIME_KEYWORDS_REGEX.test(combined)) {
    category = 'system_runtime';
    categoryLabel = 'System & Runtimes';
    tier = 'safe_recommended';
    defaultSelected = !isProtected;
    chips = ['Reboot May Be Required'];
  } else {
    category = 'third_party';
    categoryLabel = '3rd-Party Apps & Tools';
    tier = 'safe_recommended';
    defaultSelected = !isProtected;
    chips = [];
  }

  let holdOff = false;
  let cautionAdvisory = false;
  let advisoryIssueType = null;
  let advisorySeverity = null;
  let advisoryRecommendation = null;
  let advisoryMatch = null;

  const matched = findMatchingAdvisory(pkg, advisories);
  if (matched) {
    advisoryMatch = {
      packageId: matched.packageId,
      affectedVersionPattern: matched.affectedVersionPattern,
      severity: matched.severity,
      issueType: matched.issueType,
      summary: matched.summary,
      recommendation: matched.recommendation
    };
    advisorySeverity = matched.severity;
    advisoryIssueType = matched.issueType || null;
    advisoryRecommendation = matched.recommendation || null;
    advisory = matched.summary;

    if (matched.severity === 'hold_off') {
      holdOff = true;
      tier = 'caution';
      defaultSelected = false;
      if (!chips.includes('Make Restore Point First')) {
        chips.push('Make Restore Point First');
      }
    } else if (matched.severity === 'caution') {
      cautionAdvisory = true;
      tier = 'caution';
      defaultSelected = false;
    }
  }

  if (tier !== 'safe_recommended' || isProtected || holdOff) {
    defaultSelected = false;
  }

  const safetyKey = `winget_${category}`;
  const baseSafety = getSafetyMetadata(safetyKey);
  const safety = baseSafety
    ? {
        ...baseSafety,
        tier,
        defaultSelected,
        chips: [...new Set([...(baseSafety.chips || []), ...chips])]
      }
    : null;

  return {
    ...pkg,
    protected: isProtected,
    category,
    categoryLabel,
    tier,
    defaultSelected,
    interactiveRecommended,
    recommendedMode: interactiveRecommended ? 'interactive' : 'silent',
    vendorMatch,
    driverVendor,
    holdOff,
    cautionAdvisory,
    advisory,
    advisorySeverity,
    advisoryIssueType,
    advisoryRecommendation,
    advisoryMatch,
    chips,
    safety
  };
}

function parsePinnedIdsOutput(rawStdout) {
  const pinned = new Set();
  const raw = String(rawStdout || '').replace(/\r\n/g, '\n');
  const lines = raw.split('\n').map(normalizeWingetLine);
  let cols = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    if (SEPARATOR_LINE_REGEX.test(line)) {
      let hIdx = i - 1;
      while (hIdx >= 0 && !lines[hIdx]) hIdx--;
      const headerLine = hIdx >= 0 ? lines[hIdx] : '';
      if (headerLine) {
        if (/available|verfügbar/i.test(headerLine)) return new Set();
        const extracted = extractColumnOffsets(headerLine);
        if (extracted.length >= 2) {
          cols = extracted;
          continue;
        }
      }
      cols = null;
      continue;
    }
    if (!cols || cols.length < 2) continue;
    if (line.length <= cols[1]) continue;
    const b1 = snapTokenStart(line, cols[1], true);
    const drift = Math.max(-4, Math.min(4, b1 - cols[1]));
    const b2 = cols.length >= 3 ? snapTokenStart(line, cols[2] + drift, false) : line.length;
    if (b1 <= 0 || b2 <= b1) continue;
    const id = line.slice(b1, b2).trim();
    if (isValidWingetId(id)) {
      pinned.add(id.toLowerCase());
    }
  }
  return pinned;
}

async function getPinnedPackageIds(options = {}) {
  if (options.pinnedIds instanceof Set) {
    return new Set([...options.pinnedIds].map(s => String(s).toLowerCase()));
  }
  if (Array.isArray(options.pinnedIds)) {
    return new Set(options.pinnedIds.map(s => String(s).toLowerCase()));
  }
  if (options.skipPins) return new Set();

  const execFileFn = typeof options.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  return await new Promise((resolve) => {
    try {
      execFileFn(
        'winget.exe',
        ['pin', 'list', '--accept-source-agreements'],
        { windowsHide: true, timeout: options.pinTimeoutMs || 12000, maxBuffer: 2 * 1024 * 1024 },
        (err, stdout) => {
          if (err || !stdout) return resolve(new Set());
          resolve(parsePinnedIdsOutput(stdout));
        }
      );
    } catch {
      resolve(new Set());
    }
  });
}

async function getRunningProcessSet(options = {}) {
  if (options.runningProcesses instanceof Set) {
    return new Set([...options.runningProcesses].map(s => String(s).toLowerCase().replace(/\.exe$/i, '')));
  }
  if (Array.isArray(options.runningProcesses)) {
    return new Set(options.runningProcesses.map(s => String(s).toLowerCase().replace(/\.exe$/i, '')));
  }

  return await new Promise((resolve) => {
    try {
      execFile('tasklist.exe', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 4000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
        if (err || !stdout) return resolve(new Set());
        const names = new Set();
        for (const line of String(stdout).split(/\r?\n/)) {
          const m = line.match(/^"([^"]+)"/);
          if (m && m[1]) {
            names.add(m[1].trim().toLowerCase().replace(/\.exe$/i, ''));
          }
        }
        resolve(names);
      });
    } catch {
      resolve(new Set());
    }
  });
}

function isPackageRunning(pkg, runningProcSet) {
  if (!runningProcSet || runningProcSet.size === 0 || !pkg) return false;
  const idLower = String(pkg.id || '').trim().toLowerCase();
  const aliases = KNOWN_PROCESS_ALIASES[idLower];
  if (aliases) {
    for (const a of aliases) {
      if (runningProcSet.has(a)) return true;
    }
  }

  // Exact/normalized executable-name matching only (avoid loose single-word substring false positives)
  const candidates = new Set();
  const idParts = idLower.split('.').filter(Boolean);
  if (idParts.length > 0) {
    const productSeg = idParts[idParts.length - 1];
    if (productSeg && productSeg.length >= 3 && !GENERIC_PROCESS_TOKENS.has(productSeg) && !/^\d+$/.test(productSeg)) {
      candidates.add(productSeg);
    }
    if (idParts.length >= 2) {
      const compactId = idParts.slice(1).join('');
      if (compactId.length >= 4 && !GENERIC_PROCESS_TOKENS.has(compactId)) {
        candidates.add(compactId);
      }
    }
  }

  const nameClean = String(pkg.name || '')
    .trim()
    .toLowerCase()
    .replace(/\((?:x64|x86|arm64|64-bit|32-bit)\)/gi, '')
    .replace(/\b(?:v?\d+(?:\.\d+)+)\b/g, '')
    .trim();
  if (nameClean) {
    const compactName = nameClean.replace(/[^a-z0-9+]+/g, '');
    if (compactName.length >= 4 && !GENERIC_PROCESS_TOKENS.has(compactName)) {
      candidates.add(compactName);
    }
    if (!/\s/.test(nameClean) && nameClean.length >= 3 && !GENERIC_PROCESS_TOKENS.has(nameClean)) {
      candidates.add(nameClean);
    }
  }

  for (const cand of candidates) {
    if (runningProcSet.has(cand)) return true;
  }
  return false;
}

function computeDiskSpaceResult(freeBytes) {
  const safeBytes = Math.max(0, freeBytes);
  const freeDiskGB = Number((safeBytes / (1024 ** 3)).toFixed(2));
  return {
    freeDiskBytes: safeBytes,
    freeDiskGB,
    lowDiskSpace: freeDiskGB < LOW_DISK_THRESHOLD_GB
  };
}

function checkSystemDriveFreeSpaceSync(options = {}) {
  if (typeof options.freeDiskBytes === 'number' && Number.isFinite(options.freeDiskBytes)) {
    return computeDiskSpaceResult(options.freeDiskBytes);
  }
  if (typeof fs.statfsSync !== 'function') {
    return { freeDiskBytes: null, freeDiskGB: null, lowDiskSpace: false };
  }
  try {
    const driveRoot = process.env.SystemDrive ? `${process.env.SystemDrive.replace(/\\+$/, '')}\\` : 'C:\\';
    const st = fs.statfsSync(driveRoot);
    const bsize = Number(st?.bsize) || 0;
    const bavail = Number(st?.bavail ?? st?.bfree) || 0;
    if (bsize > 0) {
      return computeDiskSpaceResult(bsize * bavail);
    }
  } catch {}
  return { freeDiskBytes: null, freeDiskGB: null, lowDiskSpace: false };
}

async function checkSystemDriveFreeSpace(options = {}) {
  if (typeof options.freeDiskBytes === 'number' && Number.isFinite(options.freeDiskBytes)) {
    return computeDiskSpaceResult(options.freeDiskBytes);
  }
  if (typeof fs.promises?.statfs !== 'function') {
    return checkSystemDriveFreeSpaceSync(options);
  }
  try {
    const driveRoot = process.env.SystemDrive ? `${process.env.SystemDrive.replace(/\\+$/, '')}\\` : 'C:\\';
    const st = await fs.promises.statfs(driveRoot);
    const bsize = Number(st?.bsize) || 0;
    const bavail = Number(st?.bavail ?? st?.bfree) || 0;
    if (bsize > 0) {
      return computeDiskSpaceResult(bsize * bavail);
    }
  } catch {}
  return { freeDiskBytes: null, freeDiskGB: null, lowDiskSpace: false };
}

function defaultExecFile(file, args, options, callback) {
  return execFile(file, args, options, callback);
}

/**
 * Checks whether Windows Package Manager (`winget.exe`) is available on the host.
 */
async function checkWingetAvailable(options = {}) {
  const execFileFn = typeof options.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  return await new Promise((resolve) => {
    try {
      execFileFn(
        'winget.exe',
        ['--version'],
        { windowsHide: true, timeout: options.timeoutMs || 6000 },
        (err, stdout, stderr) => {
          const ver = String(stdout || '').trim();
          if (err || !ver) {
            return resolve({
              available: false,
              version: '',
              error: String(stderr || err?.message || 'winget.exe is not available on this system.').trim()
            });
          }
          resolve({ available: true, version: ver, error: null });
        }
      );
    } catch (err) {
      resolve({ available: false, version: '', error: err?.message || 'winget.exe not found.' });
    }
  });
}

function extractValidHttpUrl(rawUrl) {
  const s = String(rawUrl || '').trim().replace(/^<|>$/g, '');
  if (!s || /\s/.test(s)) return null;
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function parseShowOutputUrls(stdout) {
  const text = String(stdout || '').replace(ANSI_REGEX, '');
  const pickField = (labelRegex) => {
    const match = text.match(labelRegex);
    return match && match[1] ? extractValidHttpUrl(match[1]) : null;
  };
  const releaseNotesUrl = pickField(/^\s*Release\s*Notes\s*Url\s*:\s*(\S+)/im);
  const packageUrl = pickField(/^\s*Package\s*Url\s*:\s*(\S+)/im);
  const homepage = pickField(/^\s*Homepage\s*:\s*(\S+)/im);
  const publisherUrl = pickField(/^\s*Publisher\s*Url\s*:\s*(\S+)/im);
  const url = releaseNotesUrl || packageUrl || homepage || publisherUrl || null;
  return { releaseNotesUrl, packageUrl, homepage, publisherUrl, url };
}

/**
 * Fetches official Release Notes / Package / Homepage URL via strict `execFile('winget.exe', ['show', ...])`.
 */
async function getPackageReleaseNotesUrl(packageId, options = {}) {
  if (!isValidWingetId(packageId)) {
    return {
      success: false,
      id: typeof packageId === 'string' ? packageId : '',
      releaseNotesUrl: null,
      packageUrl: null,
      homepage: null,
      url: null,
      error: 'Invalid Winget package ID format.'
    };
  }

  const execFileFn = typeof options.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  return await new Promise((resolve) => {
    try {
      execFileFn(
        'winget.exe',
        ['show', '--id', packageId, '--exact', '--accept-source-agreements'],
        {
          windowsHide: true,
          timeout: options.timeoutMs || 15000,
          maxBuffer: 4 * 1024 * 1024
        },
        (err, stdout, stderr) => {
          const urls = parseShowOutputUrls(stdout);
          if (err && !urls.url) {
            return resolve({
              success: false,
              id: packageId,
              releaseNotesUrl: null,
              packageUrl: null,
              homepage: null,
              url: null,
              error: String(stderr || err?.message || `Failed to fetch metadata for ${packageId}.`).trim()
            });
          }
          resolve({
            success: Boolean(urls.url),
            id: packageId,
            releaseNotesUrl: urls.releaseNotesUrl,
            packageUrl: urls.packageUrl,
            homepage: urls.homepage,
            url: urls.url,
            error: urls.url ? null : `No release notes or homepage URL published for ${packageId}.`
          });
        }
      );
    } catch (err) {
      resolve({
        success: false,
        id: packageId,
        releaseNotesUrl: null,
        packageUrl: null,
        homepage: null,
        url: null,
        error: err?.message || 'Failed to invoke winget.exe show.'
      });
    }
  });
}

/**
 * Scans outdated installed packages using `execFile('winget.exe', ['upgrade', '--accept-source-agreements'])`,
 * strictly excludes unstable builds, classifies into 4 categories, checks advisories, pins, running processes,
 * and system drive free space.
 */
async function scanOutdatedApps(options = {}) {
  const execFileFn = typeof options.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  const args = ['upgrade', '--accept-source-agreements'];

  const upgradePromise = new Promise((resolve) => {
    try {
      execFileFn(
        'winget.exe',
        args,
        {
          windowsHide: true,
          timeout: options.timeoutMs || 45000,
          maxBuffer: 8 * 1024 * 1024
        },
        (err, stdout, stderr) => {
          resolve({ err, rawOut: String(stdout || ''), rawErr: String(stderr || '') });
        }
      );
    } catch (err) {
      resolve({ err, rawOut: '', rawErr: err?.message || 'Failed to execute winget.exe.' });
    }
  });

  const [upgradeRes, pinnedIds, runningProcs, diskInfo, rigProfile, advisoriesData] = await Promise.all([
    upgradePromise,
    getPinnedPackageIds(options),
    getRunningProcessSet(options),
    checkSystemDriveFreeSpace(options),
    options.rigProfile !== undefined ? Promise.resolve(options.rigProfile) : getRigProfile().catch(() => null),
    loadAdvisories(options)
  ]);

  const parsedApps = parseWingetUpgradeOutput(upgradeRes.rawOut);

  if (upgradeRes.err && parsedApps.length === 0 && upgradeRes.rawOut.trim().length === 0) {
    return {
      success: false,
      apps: [],
      lowDiskSpace: diskInfo.lowDiskSpace,
      freeDiskGB: diskInfo.freeDiskGB,
      advisoriesUpdatedAt: advisoriesData.updatedAt || null,
      error: upgradeRes.rawErr.trim() || upgradeRes.err.message || 'Failed to scan outdated applications via winget.exe.'
    };
  }

  const enrichedApps = parsedApps.map((pkg) => {
    const classified = classifyWingetPackage(pkg, rigProfile, advisoriesData);
    const isRunning = isPackageRunning(pkg, runningProcs);
    const pinned = pinnedIds.has(pkg.id.toLowerCase());
    const chips = Array.isArray(classified.chips) ? [...classified.chips] : [];
    let defaultSelected = classified.defaultSelected;

    if (isRunning) {
      if (!chips.includes('Close App First')) chips.push('Close App First');
      defaultSelected = false;
    }
    if (pinned) {
      defaultSelected = false;
    }
    if (diskInfo.lowDiskSpace) {
      defaultSelected = false;
    }

    const safety = classified.safety
      ? {
          ...classified.safety,
          defaultSelected,
          chips: [...new Set([...(classified.safety.chips || []), ...chips])]
        }
      : null;

    return {
      ...classified,
      isRunning,
      pinned,
      defaultSelected,
      chips,
      safety
    };
  });

  return {
    success: true,
    apps: enrichedApps,
    lowDiskSpace: diskInfo.lowDiskSpace,
    freeDiskGB: diskInfo.freeDiskGB,
    advisoriesUpdatedAt: advisoriesData.updatedAt || null,
    error: null
  };
}

function parseProgressChunk(chunkText) {
  const text = String(chunkText || '').replace(ANSI_REGEX, '');
  const parts = text.split(/[\r\n]+/);
  let latestLine = '';
  let percent = null;
  let stage = null;

  for (const part of parts) {
    const clean = part.trim();
    if (!clean || SPINNER_OR_BAR_REGEX.test(clean)) continue;
    latestLine = clean;

    const pctMatch = clean.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (pctMatch) {
      const p = Math.round(Number(pctMatch[1]));
      if (p >= 0 && p <= 100) percent = p;
    } else {
      const mbMatch = clean.match(/(\d+(?:\.\d+)?)\s*(KB|MB|GB)\s*\/\s*(\d+(?:\.\d+)?)\s*(KB|MB|GB)/i);
      if (mbMatch) {
        const toMb = (val, unit) => {
          const n = Number(val);
          const u = unit.toUpperCase();
          if (u === 'GB') return n * 1024;
          if (u === 'KB') return n / 1024;
          return n;
        };
        const cur = toMb(mbMatch[1], mbMatch[2]);
        const tot = toMb(mbMatch[3], mbMatch[4]);
        if (tot > 0) {
          percent = Math.min(100, Math.max(0, Math.round((cur / tot) * 100)));
        }
      }
    }

    if (/download/i.test(clean)) stage = 'downloading';
    else if (/install|extract|verif/i.test(clean)) stage = 'installing';
    else if (/successfully installed/i.test(clean)) stage = 'completed';
  }

  return { line: latestLine, percent, stage };
}

function killChildProcessTree(child) {
  if (!child) return;
  const pid = Number(child.pid);
  if (process.platform === 'win32' && Number.isInteger(pid) && pid > 0) {
    try {
      execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 4000 }, () => {});
      return;
    } catch {}
  }
  try { child.kill?.(); } catch {}
}

/**
 * Aborts any active Winget package update process cleanly.
 */
function abortWingetUpdate() {
  if (activeUpdateAbort) {
    try {
      activeUpdateAbort.abort();
      return { aborted: true };
    } catch {
      return { aborted: false };
    }
  }
  return { aborted: false };
}

const WINGET_HRESULT_MAP = {
  '0x8A150019': {
    summary: 'Administrator privileges required — click Elevate Admin or use Interactive mode.',
    requiresAdmin: true
  },
  '0x8A150010': {
    summary: 'No applicable installer found for this system/architecture — try Interactive mode or vendor installer.'
  },
  '0x8A15002B': {
    summary: 'No applicable update found (already up to date or silent upgrade unsupported) — try Interactive mode.'
  },
  '0x8A150006': {
    summary: 'Installer launch or execution failed — try Interactive mode to see vendor prompt.'
  },
  '0x8A150003': {
    summary: 'Installer launch or execution failed — try Interactive mode to see vendor prompt.'
  },
  '0x8A150008': {
    summary: 'Installer download failed — check network/DNS and retry.'
  },
  '0x8A150011': {
    summary: 'Installer SHA-256 hash mismatch — skipped for safety; retry later when vendor updates manifest.'
  },
  '0x8A150109': {
    summary: 'Update succeeded — Windows reboot required to finish.',
    rebootRequired: true,
    treatAsSuccess: true
  },
  '0x8A15010D': {
    summary: 'Another version is already installed — use Interactive mode or uninstall old version first.'
  },
  '0x8A150005': {
    summary: 'Update cancelled.'
  }
};

function toUnsignedHexCode(code) {
  const num = Number(code);
  if (!Number.isFinite(num)) return null;
  return `0x${(num >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

function extractMeaningfulWingetLines(stdout = '', stderr = '') {
  const combined = `${String(stdout || '')}\n${String(stderr || '')}`;
  const rawLines = combined.split(/\r?\n/);
  const cleaned = [];
  for (const raw of rawLines) {
    const line = normalizeWingetLine(raw);
    if (!line) continue;
    if (SPINNER_OR_BAR_REGEX.test(line)) continue;
    if (SEPARATOR_LINE_REGEX.test(line)) continue;
    if (/^\d+\s*(?:KB|MB|GB|B)\s*\/\s*\d+/i.test(line)) continue;
    cleaned.push(line);
  }
  return cleaned.slice(-3);
}

function decodeWingetError(code, stdout = '', stderr = '', err = null) {
  const outText = String(stdout || '');
  const errText = String(stderr || '');
  const combined = `${outText}\n${errText}\n${String(err?.message || '')}`;

  const hexFromOutputMatch = combined.match(/0x(?:8A15[0-9A-F]{4}|8007[0-9A-F]{4})/i);
  const numericCode = typeof code === 'number' && Number.isFinite(code) ? code : null;
  const hexFromCode = numericCode !== null ? toUnsignedHexCode(numericCode) : null;
  const hexCode = (hexFromCode && WINGET_HRESULT_MAP[hexFromCode])
    ? hexFromCode
    : (hexFromOutputMatch ? `0x${hexFromOutputMatch[0].slice(2).toUpperCase()}` : hexFromCode);

  const tailLines = extractMeaningfulWingetLines(outText, errText);
  const tailText = tailLines.length > 0 ? ` (${tailLines.join(' | ')})` : '';

  if (numericCode === 3010 || hexCode === '0x00000BC2' || hexCode === '0x8A150109') {
    const entry = WINGET_HRESULT_MAP['0x8A150109'];
    return {
      hexCode: hexCode || '0x00000BC2',
      code: numericCode,
      rebootRequired: true,
      treatAsSuccess: true,
      requiresAdmin: false,
      summary: entry.summary,
      message: entry.summary
    };
  }

  if (hexCode && WINGET_HRESULT_MAP[hexCode]) {
    const entry = WINGET_HRESULT_MAP[hexCode];
    return {
      hexCode,
      code: numericCode,
      rebootRequired: Boolean(entry.rebootRequired),
      treatAsSuccess: Boolean(entry.treatAsSuccess),
      requiresAdmin: Boolean(entry.requiresAdmin),
      summary: entry.summary,
      message: `${entry.summary} [${hexCode}]${tailText}`
    };
  }

  if (
    numericCode === 1603 ||
    numericCode === 1618 ||
    numericCode === 5 ||
    /in use|being used by another process|file is locked|close.*application|another installation is already in progress/i.test(combined)
  ) {
    const summary = 'Installer failed, another install is running, or app files are locked — close the app and retry Interactive.';
    return {
      hexCode,
      code: numericCode,
      rebootRequired: false,
      treatAsSuccess: false,
      requiresAdmin: numericCode === 5,
      summary,
      message: `${summary}${numericCode !== null ? ` [Code ${numericCode}]` : ''}${tailText}`
    };
  }

  const codeTag = hexCode && /^0x8A15/i.test(hexCode)
    ? ` [${hexCode}]`
    : (numericCode !== null ? ` [Code ${numericCode}]` : '');
  const summary = tailLines.length > 0
    ? tailLines.join(' | ')
    : (String(err?.message || '').replace(/^Command failed:\s*winget(?:\.exe)?[^\r\n]*/i, '').trim() || 'Winget upgrade failed.');

  return {
    hexCode,
    code: numericCode,
    rebootRequired: false,
    treatAsSuccess: false,
    requiresAdmin: /access is denied|administrator|elevation/i.test(combined),
    summary,
    message: `${summary}${codeTag}`
  };
}

async function lookupWingetErrorCodeText(hexCode, execFileFn = defaultExecFile) {
  if (!hexCode || !/^0x8A15[0-9A-F]{4}$/i.test(hexCode)) return '';
  return await new Promise((resolve) => {
    try {
      execFileFn(
        'winget.exe',
        ['error', hexCode],
        { windowsHide: true, timeout: 2000, maxBuffer: 64 * 1024 },
        (err, stdout) => {
          if (err) return resolve('');
          const lines = extractMeaningfulWingetLines(stdout, '');
          resolve(lines.join(' '));
        }
      );
    } catch {
      resolve('');
    }
  });
}

/**
 * Updates a single Winget package by strict exact ID, enforcing anti-cheat protection,
 * unstable-build exclusion, advisory hold-off blocks, low-disk guard, driver interactive defaults,
 * streaming progress callbacks, cooperative abort, and official HRESULT decoding.
 */
async function updateWingetPackage(id, options = {}, onProgress) {
  if (!isValidWingetId(id)) {
    return {
      success: false,
      id: typeof id === 'string' ? id : '',
      error: 'Invalid Winget package ID format.'
    };
  }

  const pkgName = typeof options?.name === 'string' ? options.name : '';
  const pkgVersion = typeof options?.version === 'string' ? options.version : '';
  const pkgAvailable = typeof options?.available === 'string' ? options.available : '';
  const rawSource = typeof options?.source === 'string' ? options.source.trim() : '';
  const safeSource = WINGET_SOURCE_REGEX.test(rawSource) ? rawSource : '';

  if (isProtectedWingetPackage(id, pkgName)) {
    return {
      success: false,
      protected: true,
      refused: true,
      id,
      error: `Refused: "${pkgName || id}" is protected by anti-cheat, game launcher, or security policy.`
    };
  }

  if (isUnstableRelease({ id, name: pkgName, version: pkgVersion, available: pkgAvailable })) {
    return {
      success: false,
      unstableBlocked: true,
      refused: true,
      id,
      error: `Refused: "${pkgName || id}" is an unstable alpha/beta/preview/dev/PTB release and is permanently excluded.`
    };
  }

  const diskInfo = await checkSystemDriveFreeSpace(options);
  if (diskInfo.lowDiskSpace) {
    return {
      success: false,
      lowDiskSpace: true,
      freeDiskGB: diskInfo.freeDiskGB,
      refused: true,
      id,
      error: `Blocked: Only ${diskInfo.freeDiskGB} GB free on C:\\ (minimum ${LOW_DISK_THRESHOLD_GB} GB required before installing updates).`
    };
  }

  const advisoriesData = options.advisoriesData && isValidAdvisoriesPayload(options.advisoriesData)
    ? options.advisoriesData
    : (remoteAdvisoryCache && (Date.now() - remoteAdvisoryCache.fetchedAt) < ADVISORY_CACHE_TTL_MS && isValidAdvisoriesPayload(remoteAdvisoryCache.data)
      ? remoteAdvisoryCache.data
      : await loadAdvisories({
          ...options,
          skipNetwork: options.skipNetwork ?? (typeof options.execFileFn === 'function' && !options.advisoryUrl && !options.httpsGetFn && !options.refreshAdvisories)
        }));
  const classified = classifyWingetPackage(
    { id, name: pkgName, version: pkgVersion, available: pkgAvailable, source: safeSource || 'winget' },
    options.rigProfile || null,
    advisoriesData
  );

  if (classified.holdOff) {
    if (options.isBatch) {
      return {
        success: false,
        holdOff: true,
        refused: true,
        id,
        error: `Blocked from batch update: "${pkgName || id}" has an active HOLD OFF advisory (${classified.advisory}).`
      };
    }
    if (!options.confirmHoldOff && options.interactive !== true) {
      return {
        success: false,
        holdOff: true,
        refused: true,
        requiresConfirmation: true,
        id,
        error: `Blocked silent update: "${pkgName || id}" has a HOLD OFF advisory (${classified.advisory}). Confirm manually or run interactively.`
      };
    }
  }

  if (activeUpdateAbort) {
    return {
      success: false,
      id,
      error: 'Another Winget package update is already running.'
    };
  }

  const interactive = options.interactive !== undefined
    ? Boolean(options.interactive)
    : (classified.category === 'drivers_hardware');

  const execFileFn = typeof options?.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  const emitProgress = typeof onProgress === 'function' ? onProgress : () => {};

  const args = [
    'upgrade',
    '--id',
    id,
    '--exact',
    ...(safeSource ? ['--source', safeSource] : []),
    interactive ? '--interactive' : '--silent',
    ...(!interactive ? ['--disable-interactivity'] : []),
    '--accept-package-agreements',
    '--accept-source-agreements'
  ];

  const controller = new AbortController();
  activeUpdateAbort = controller;
  let extAbortListener = null;
  if (options?.signal) {
    if (options.signal.aborted) {
      activeUpdateAbort = null;
      return { success: false, aborted: true, id, error: 'Package update aborted before start.' };
    }
    extAbortListener = () => controller.abort();
    options.signal.addEventListener('abort', extAbortListener, { once: true });
  }

  emitProgress({
    id,
    stage: 'starting',
    percent: 0,
    line: `Launching winget ${interactive ? 'interactive' : 'silent'} upgrade for ${id}...`
  });

  return await new Promise((resolve) => {
    let settled = false;
    let child = null;

    const cleanup = () => {
      if (activeUpdateAbort === controller) activeUpdateAbort = null;
      if (options?.signal && extAbortListener) {
        try { options.signal.removeEventListener('abort', extAbortListener); } catch {}
      }
    };

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(payload);
    };

    const onAbort = () => {
      killChildProcessTree(child);
      emitProgress({ id, stage: 'aborted', percent: null, line: `Aborted update for ${id}.` });
      finish({
        success: false,
        aborted: true,
        id,
        error: 'Package update aborted by user.'
      });
    };
    controller.signal.addEventListener('abort', onAbort, { once: true });

    try {
      const stdoutDecoder = new StringDecoder('utf8');
      const stderrDecoder = new StringDecoder('utf8');
      child = execFileFn(
        'winget.exe',
        args,
        {
          windowsHide: true,
          timeout: options?.timeoutMs || 10 * 60 * 1000,
          maxBuffer: 10 * 1024 * 1024,
          signal: controller.signal
        },
        async (err, stdout, stderr) => {
          const outText = String(stdout || '');
          const errText = String(stderr || '');
          if (controller.signal.aborted || err?.name === 'AbortError') {
            emitProgress({ id, stage: 'aborted', percent: null, line: `Aborted update for ${id}.` });
            return finish({
              success: false,
              aborted: true,
              id,
              error: 'Package update aborted by user.'
            });
          }
          if (err?.killed) {
            const msg = 'Package update timed out waiting for winget.exe to finish.';
            emitProgress({ id, stage: 'failed', percent: null, line: msg });
            return finish({
              success: false,
              timedOut: true,
              id,
              error: msg
            });
          }
          if (err) {
            const numericCode = typeof err.code === 'number' ? err.code : 1;
            const decoded = decodeWingetError(numericCode, outText, errText, err);
            if (decoded.treatAsSuccess) {
              emitProgress({ id, stage: 'completed', percent: 100, line: decoded.message });
              return finish({
                success: true,
                rebootRequired: Boolean(decoded.rebootRequired),
                id,
                code: numericCode,
                hexCode: decoded.hexCode,
                interactive,
                message: decoded.message,
                stdout: outText
              });
            }
            let msg = decoded.message;
            if (decoded.hexCode && /^0x8A15/i.test(decoded.hexCode) && !WINGET_HRESULT_MAP[decoded.hexCode] && options?.lookupUnknownError !== false) {
              const extraText = await lookupWingetErrorCodeText(decoded.hexCode, execFileFn);
              if (extraText) {
                msg = `${extraText} [${decoded.hexCode}]`;
              }
            }
            emitProgress({ id, stage: 'failed', percent: null, line: msg });
            return finish({
              success: false,
              id,
              code: numericCode,
              hexCode: decoded.hexCode,
              requiresAdmin: decoded.requiresAdmin,
              error: msg,
              stdout: outText,
              stderr: errText
            });
          }
          emitProgress({ id, stage: 'completed', percent: 100, line: `Successfully updated ${id}.` });
          finish({
            success: true,
            id,
            code: 0,
            interactive,
            stdout: outText
          });
        }
      );

      if (child && child.stdout && typeof child.stdout.on === 'function') {
        child.stdout.on('data', (chunk) => {
          if (controller.signal.aborted) return;
          const text = Buffer.isBuffer(chunk) ? stdoutDecoder.write(chunk) : String(chunk || '');
          const info = parseProgressChunk(text);
          if (info.line || info.percent !== null) {
            emitProgress({
              id,
              stage: info.stage || 'downloading',
              percent: info.percent,
              line: info.line
            });
          }
        });
      }
      if (child && child.stderr && typeof child.stderr.on === 'function') {
        child.stderr.on('data', (chunk) => {
          if (controller.signal.aborted) return;
          const text = Buffer.isBuffer(chunk) ? stderrDecoder.write(chunk) : String(chunk || '');
          const info = parseProgressChunk(text);
          if (info.line) {
            emitProgress({
              id,
              stage: info.stage || 'installing',
              percent: info.percent,
              line: info.line
            });
          }
        });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return finish({ success: false, aborted: true, id, error: 'Package update aborted by user.' });
      }
      const msg = err?.message || 'Failed to launch winget.exe.';
      emitProgress({ id, stage: 'failed', percent: null, line: msg });
      finish({ success: false, id, error: msg });
    }
  });
}

const PROTECTED_INSTALL_ROOTS = new Set([
  'c:',
  'c:\\',
  'c:\\windows',
  'c:\\windows\\system32',
  'c:\\windows\\syswow64',
  'c:\\program files',
  'c:\\program files (x86)',
  'c:\\programdata',
  'c:\\users'
]);

const INSTALL_DISALLOWED_SYSTEM_OR_AC_REGEX = /(?:^|[\\/._\-\s])(?:windows[\\/](?:system32|syswow64|winsxs|servicing|boot)(?:[\\/]|$)|(?:windows[\s._-]*defender|windefend|securityhealth|smartscreen)(?:[\\/._\-\s]|$)|riot[\s._-]*vanguard|vanguard[^\\/]*|(?:vgc|vgk|vgtray)(?:[\\/._\-\s]|$)|faceit[^\\/]*|easyanticheat[^\\/]*|battleye[^\\/]*|ricochet[^\\/]*|punkbuster[^\\/]*|nprotect[^\\/]*|gameguard[^\\/]*|xigncode[^\\/]*|wellbia[^\\/]*|hoyokprotect[^\\/]*|mhyprot[^\\/]*|sguard[^\\/]*|tenprotect[^\\/]*|eaanticheat[^\\/]*|javelin[^\\/]*|blackcipher[^\\/]*|denuvo[^\\/]*|hyperion[^\\/]*|byfron[^\\/]*|[^\\/]*anti[\s._-]*cheat[^\\/]*)/i;

function validateCustomInstallPath(rawPath) {
  if (rawPath === undefined || rawPath === null || String(rawPath).trim() === '') {
    return { valid: true, normalized: '' };
  }
  const str = String(rawPath).trim().replace(/^"+|"+$/g, '');
  if (!str || str.indexOf('\0') !== -1 || /[\x00-\x1f\x7f]/.test(str)) {
    return { valid: false, normalized: '', error: 'Install path contains invalid control characters.' };
  }
  if (/^\\\\/.test(str)) {
    return { valid: false, normalized: '', error: 'Network UNC paths are not supported for app installation.' };
  }
  if (!/^[A-Za-z]:\\/.test(str)) {
    return { valid: false, normalized: '', error: 'Custom install path must be an absolute local drive path (e.g. D:\\Apps\\VLC).' };
  }
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(str)) {
    return { valid: false, normalized: '', error: 'Install path must not contain parent directory traversal (..).' };
  }
  const body = str.slice(2);
  if (/[:*?"<>|]/.test(body)) {
    return { valid: false, normalized: '', error: 'Install path contains illegal Windows filename characters.' };
  }
  const normalized = str.replace(/\//g, '\\').replace(/\\+$/, '') || str.slice(0, 3);
  const lower = normalized.toLowerCase();
  if (/^[a-z]:$/.test(lower) || /^[a-z]:\\$/.test(lower)) {
    return { valid: false, normalized: '', error: 'Choose a dedicated subfolder rather than a bare drive root.' };
  }
  if (PROTECTED_INSTALL_ROOTS.has(lower) || /^[a-z]:\\(?:windows|program files|program files \(x86\)|programdata|users)(?:\\|$)/.test(lower)) {
    return { valid: false, normalized: '', error: 'Choose a dedicated subfolder inside Program Files or another drive, not an OS root folder.' };
  }
  if (/[\\/](?:[^\\/]*~\d+)(?:[\\/]|$)/.test(normalized)) {
    return { valid: false, normalized: '', error: 'Short 8.3 path aliases are not allowed for custom install paths.' };
  }
  if (INSTALL_DISALLOWED_SYSTEM_OR_AC_REGEX.test(normalized)) {
    return { valid: false, normalized: '', error: 'Install path overlaps a protected Windows system or anti-cheat directory.' };
  }
  return { valid: true, normalized };
}

function buildWingetInstallArgs(id, options = {}) {
  const safeSource = WINGET_SOURCE_REGEX.test(String(options.source || '').trim())
    ? String(options.source).trim()
    : '';
  const interactive = Boolean(options.interactive);
  const args = [
    'install',
    '--id',
    id,
    '--exact',
    ...(safeSource ? ['--source', safeSource] : []),
    interactive ? '--interactive' : '--silent',
    ...(!interactive ? ['--disable-interactivity'] : []),
    '--accept-package-agreements',
    '--accept-source-agreements'
  ];
  if (options.installPath && String(options.installPath).trim()) {
    args.push('--location', String(options.installPath).trim());
  }
  return args;
}

function isKernelAntiCheatInstallBlock(id, name = '') {
  const combined = `${id || ''} ${name || ''}`;
  return /\b(vgc|vgk|vanguard|easyanticheat|battleye|faceit|ricochet|denuvo|wellbia|xigncode)\b/i.test(combined);
}

/**
 * Installs a Winget package by exact ID with optional validated custom install folder (`--location`),
 * automatic fallback to default path when an installer does not support `--location`, and clear diagnostics.
 */
async function installWingetPackage(id, options = {}, onProgress) {
  if (!isValidWingetId(id)) {
    return {
      success: false,
      id: typeof id === 'string' ? id : '',
      error: 'Invalid Winget package ID format.'
    };
  }

  const pkgName = typeof options?.name === 'string' ? options.name : id;
  if (isKernelAntiCheatInstallBlock(id, pkgName) || isProtectedWingetPackage(id, pkgName)) {
    return {
      success: false,
      protected: true,
      refused: true,
      id,
      error: `Refused: "${pkgName}" is protected by anti-cheat, game launcher, or security policy.`
    };
  }

  if (isUnstableRelease({ id, name: pkgName })) {
    return {
      success: false,
      unstableBlocked: true,
      refused: true,
      id,
      error: `Refused: "${pkgName}" is an unstable alpha/beta/preview release and is excluded.`
    };
  }

  const pathCheck = validateCustomInstallPath(options?.installPath);
  if (!pathCheck.valid) {
    return {
      success: false,
      id,
      invalidPath: true,
      error: pathCheck.error
    };
  }

  const diskInfo = await checkSystemDriveFreeSpace(options);
  if (diskInfo.lowDiskSpace && !options.ignoreLowDisk) {
    return {
      success: false,
      lowDiskSpace: true,
      freeDiskGB: diskInfo.freeDiskGB,
      refused: true,
      id,
      error: `Blocked: Only ${diskInfo.freeDiskGB} GB free on C:\\ (minimum ${LOW_DISK_THRESHOLD_GB} GB required).`
    };
  }

  if (activeUpdateAbort) {
    return {
      success: false,
      id,
      error: 'Another Winget install or update operation is already running.'
    };
  }

  const execFileFn = typeof options?.execFileFn === 'function' ? options.execFileFn : defaultExecFile;
  const emitProgress = typeof onProgress === 'function' ? onProgress : () => {};
  const interactive = Boolean(options?.interactive);
  const customLocation = pathCheck.normalized;

  const runSingleAttempt = async (locationToUse) => {
    const args = buildWingetInstallArgs(id, {
      interactive,
      source: options?.source || '',
      installPath: locationToUse
    });

    const controller = new AbortController();
    activeUpdateAbort = controller;
    let extAbortListener = null;
    if (options?.signal) {
      if (options.signal.aborted) {
        activeUpdateAbort = null;
        return { success: false, aborted: true, id, error: 'Package install aborted before start.' };
      }
      extAbortListener = () => controller.abort();
      options.signal.addEventListener('abort', extAbortListener, { once: true });
    }

    emitProgress({
      id,
      stage: 'starting',
      percent: 0,
      line: locationToUse
        ? `Installing ${pkgName} into ${locationToUse}...`
        : `Installing ${pkgName} using default system path...`
    });

    return await new Promise((resolve) => {
      let settled = false;
      let child = null;

      const cleanup = () => {
        if (activeUpdateAbort === controller) activeUpdateAbort = null;
        if (options?.signal && extAbortListener) {
          try { options.signal.removeEventListener('abort', extAbortListener); } catch {}
        }
      };

      const finish = (payload) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(payload);
      };

      const onAbort = () => {
        killChildProcessTree(child);
        emitProgress({ id, stage: 'aborted', percent: null, line: `Aborted install for ${pkgName}.` });
        finish({
          success: false,
          aborted: true,
          id,
          error: 'Package installation aborted by user.'
        });
      };
      controller.signal.addEventListener('abort', onAbort, { once: true });

      try {
        const stdoutDecoder = new StringDecoder('utf8');
        const stderrDecoder = new StringDecoder('utf8');
        child = execFileFn(
          'winget.exe',
          args,
          {
            windowsHide: true,
            timeout: options?.timeoutMs || 10 * 60 * 1000,
            maxBuffer: 10 * 1024 * 1024,
            signal: controller.signal
          },
          async (err, stdout, stderr) => {
            const outText = String(stdout || '');
            const errText = String(stderr || '');
            const combined = `${outText}\n${errText}`;
            if (controller.signal.aborted || err?.name === 'AbortError') {
              emitProgress({ id, stage: 'aborted', percent: null, line: `Aborted install for ${pkgName}.` });
              return finish({
                success: false,
                aborted: true,
                id,
                error: 'Package installation aborted by user.'
              });
            }
            if (err?.killed) {
              const msg = 'Package installation timed out waiting for winget.exe to finish.';
              emitProgress({ id, stage: 'failed', percent: null, line: msg });
              return finish({
                success: false,
                timedOut: true,
                id,
                error: msg
              });
            }

            if (err) {
              const numericCode = typeof err.code === 'number' ? err.code : 1;
              const decoded = decodeWingetError(numericCode, outText, errText, err);

              // Already installed or newer version present -> treat cleanly as installed
              if (
                decoded.hexCode === '0x8A15010D' ||
                /found an existing package already installed|already installed/i.test(combined)
              ) {
                const msg = `${pkgName} is already installed.`;
                emitProgress({ id, stage: 'completed', percent: 100, line: msg });
                return finish({
                  success: true,
                  alreadyInstalled: true,
                  id,
                  installPath: locationToUse || 'default',
                  message: msg,
                  stdout: outText
                });
              }

              if (decoded.treatAsSuccess) {
                emitProgress({ id, stage: 'completed', percent: 100, line: decoded.message });
                return finish({
                  success: true,
                  rebootRequired: Boolean(decoded.rebootRequired),
                  id,
                  code: numericCode,
                  hexCode: decoded.hexCode,
                  interactive,
                  installPath: locationToUse || 'default',
                  message: decoded.message,
                  stdout: outText
                });
              }

              let msg = decoded.message;
              if (decoded.hexCode && /^0x8A15/i.test(decoded.hexCode) && !WINGET_HRESULT_MAP[decoded.hexCode] && options?.lookupUnknownError !== false) {
                const extraText = await lookupWingetErrorCodeText(decoded.hexCode, execFileFn);
                if (extraText) msg = `${extraText} [${decoded.hexCode}]`;
              }
              emitProgress({ id, stage: 'failed', percent: null, line: msg });
              return finish({
                success: false,
                id,
                code: numericCode,
                hexCode: decoded.hexCode,
                requiresAdmin: decoded.requiresAdmin,
                error: msg,
                stdout: outText,
                stderr: errText
              });
            }

            emitProgress({ id, stage: 'completed', percent: 100, line: `Successfully installed ${pkgName}.` });
            finish({
              success: true,
              id,
              code: 0,
              interactive,
              installPath: locationToUse || 'default',
              stdout: outText
            });
          }
        );

        if (child && child.stdout && typeof child.stdout.on === 'function') {
          child.stdout.on('data', (chunk) => {
            if (controller.signal.aborted) return;
            const text = Buffer.isBuffer(chunk) ? stdoutDecoder.write(chunk) : String(chunk || '');
            const info = parseProgressChunk(text);
            if (info.line || info.percent !== null) {
              emitProgress({
                id,
                stage: info.stage || 'downloading',
                percent: info.percent,
                line: info.line
              });
            }
          });
        }
        if (child && child.stderr && typeof child.stderr.on === 'function') {
          child.stderr.on('data', (chunk) => {
            if (controller.signal.aborted) return;
            const text = Buffer.isBuffer(chunk) ? stderrDecoder.write(chunk) : String(chunk || '');
            const info = parseProgressChunk(text);
            if (info.line) {
              emitProgress({
                id,
                stage: info.stage || 'installing',
                percent: info.percent,
                line: info.line
              });
            }
          });
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return finish({ success: false, aborted: true, id, error: 'Package installation aborted by user.' });
        }
        const msg = err?.message || 'Failed to launch winget.exe install.';
        emitProgress({ id, stage: 'failed', percent: null, line: msg });
        finish({ success: false, id, error: msg });
      }
    });
  };

  let res = await runSingleAttempt(customLocation);

  // Fallback-safe recovery: if a custom --location failed because the installer doesn't support custom location,
  // automatically retry using the vendor's default path when allowed.
  if (
    !res.success &&
    !res.aborted &&
    customLocation &&
    options?.fallbackToDefaultOnLocationUnsupported !== false &&
    (
      res.hexCode === '0x8A150010' ||
      res.hexCode === '0x8A150006' ||
      /(?:--location|custom\s+(?:location|install(?:ation)?\s+(?:path|dir|directory|folder))).*(?:not\s+support|unrecognized|unknown|invalid|cannot|ignored)|(?:does\s+not\s+support|unsupported)\s+(?:custom\s+)?(?:location|install(?:ation)?\s+(?:path|dir|directory|folder))/i.test(`${res.error || ''} ${res.stdout || ''} ${res.stderr || ''}`)
    )
  ) {
    emitProgress({
      id,
      stage: 'starting',
      percent: 0,
      line: `Custom folder rejected by installer — retrying ${pkgName} at default location...`
    });
    const retryRes = await runSingleAttempt('');
    return {
      ...retryRes,
      usedFallbackDefaultPath: retryRes.success,
      requestedInstallPath: customLocation
    };
  }

  return res;
}

module.exports = {
  WINGET_ID_REGEX,
  UNSTABLE_RELEASE_REGEX,
  LOW_DISK_THRESHOLD_GB,
  DEFAULT_ADVISORY_URL,
  isValidWingetId,
  isUnstableRelease,
  isProtectedWingetPackage,
  classifyWingetPackage,
  loadBundledAdvisories,
  loadAdvisories,
  clearAdvisoryCache,
  parseWingetUpgradeOutput,
  parsePinnedIdsOutput,
  checkWingetAvailable,
  getPackageReleaseNotesUrl,
  checkSystemDriveFreeSpace,
  scanOutdatedApps,
  updateWingetPackage,
  installWingetPackage,
  validateCustomInstallPath,
  buildWingetInstallArgs,
  parseProgressChunk,
  abortWingetUpdate,
  decodeWingetError,
  toUnsignedHexCode,
  isPackageRunning
};
