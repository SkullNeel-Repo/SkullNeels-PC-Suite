const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const appPaths = require('./app-paths');
const { isPrivateOrRestrictedHost } = require('./system-info');

const RELEASES_LATEST_URL = 'https://api.github.com/repos/SkullNeel-Repo/SkullNeels-PC-Suite/releases/latest';
const ALLOWED_RELEASE_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com'
]);

const REQUEST_TIMEOUT_MS = 20000;
const DOWNLOAD_TIMEOUT_MS = 30000;
const DOWNLOAD_INACTIVITY_TIMEOUT_MS = DOWNLOAD_TIMEOUT_MS;
const RETRY_BACKOFF_MS = 500;
const METADATA_CACHE_TTL_MS = 10 * 60 * 1000;
const WEEKLY_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REDIRECTS = 8;
const SETUP_ASSET_REGEX = /^.*Setup.*x64.*\.exe$/i;
const SHA256SUMS_NAME_REGEX = /^SHA256SUMS\.txt$/i;
const UNSTABLE_TAG_REGEX = /(?:^|[-_.])(alpha|beta|rc\d*|preview|canary|nightly|dev|insiders|ptb|pre)(?:$|[.\-_0-9])/i;

const PKG_JSON_PATH = path.join(__dirname, '..', '..', 'package.json');
const CHANGELOG_JSON_PATH = path.join(__dirname, '..', '..', 'CHANGELOG.json');

let updaterState = {
  checking: false,
  downloading: false,
  downloadProgress: null,
  availableUpdate: null,
  downloadedFilePath: '',
  verifiedSha256: '',
  verifiedVersion: '',
  lastCheckedAt: '',
  error: ''
};

function getCurrentAppVersion(pkgPath = PKG_JSON_PATH) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) {
      return normalizeVersionString(pkg.version) || pkg.version.trim();
    }
  } catch {}
  return '1.2.0';
}

function parseSemver(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().replace(/^v/i, '');
  const match = trimmed.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const preRaw = match[4] ? match[4].split('.').filter(Boolean) : [];
  return {
    major,
    minor,
    patch,
    prerelease: preRaw,
    isPrerelease: preRaw.length > 0,
    canonical: `${major}.${minor}.${patch}${preRaw.length ? `-${preRaw.join('.')}` : ''}`
  };
}

function normalizeVersionString(input) {
  const parsed = parseSemver(String(input || ''));
  return parsed ? parsed.canonical : '';
}

function compareSemver(a, b) {
  const pa = parseSemver(String(a || ''));
  const pb = parseSemver(String(b || ''));
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Release > prerelease
  if (!pa.isPrerelease && !pb.isPrerelease) return 0;
  if (!pa.isPrerelease && pb.isPrerelease) return 1;
  if (pa.isPrerelease && !pb.isPrerelease) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    const numA = /^\d+$/.test(idA) ? Number(idA) : null;
    const numB = /^\d+$/.test(idB) ? Number(idB) : null;
    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA > numB ? 1 : -1;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (idA !== idB) {
      return idA > idB ? 1 : -1;
    }
  }
  return 0;
}

function isAllowedReleaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || isPrivateOrRestrictedHost(host)) return false;
    return ALLOWED_RELEASE_HOSTS.has(host);
  } catch {
    return false;
  }
}

function parseSha256Sums(sumsText, expectedFilename) {
  const map = {};
  if (typeof sumsText === 'string' && sumsText.trim()) {
    for (const rawLine of sumsText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      // Strict standard format: 64-char hex digest followed by whitespace and optional '*' + filename
      const match = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+?)$/);
      if (!match) continue;
      const digest = match[1].toLowerCase();
      const rawName = match[2].trim();
      const baseName = path.posix.basename(rawName.replace(/\\/g, '/').replace(/^\.\//, ''));
      if (baseName) {
        map[baseName] = digest;
      }
    }
  }

  if (expectedFilename !== undefined) {
    const target = path.posix.basename(String(expectedFilename || '').replace(/\\/g, '/').trim());
    if (!target) return null;
    if (map[target]) return map[target];
    const lowerTarget = target.toLowerCase();
    for (const [k, v] of Object.entries(map)) {
      if (k.toLowerCase() === lowerTarget) return v;
    }
    return null;
  }
  return map;
}

function cleanBulletText(line) {
  return String(line || '')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+\(#\d+\)\s*$/g, '')
    .trim();
}

function extractCompareUrl(line) {
  const match = String(line || '').match(/^\s*(?:\*\*)?Full Changelog(?:\*\*)?\s*:\s*(https:\/\/[^\s)>\]]+)/i);
  if (!match) return '';
  const candidate = match[1].trim();
  return isAllowedReleaseUrl(candidate) ? candidate : '';
}

function isBareCompareLine(line) {
  return /^\s*(?:[-*•]\s*)?(?:\*\*)?Full Changelog(?:\*\*)?\s*:\s*https?:\/\/\S+\s*$/i.test(String(line || ''));
}

function parseReleaseNotes(markdownBody) {
  const changes = [];
  const fixes = [];
  const notes = [];
  let compareUrl = '';
  const raw = String(markdownBody || '').trim();
  if (!raw) {
    return { changes, fixes, notes, compareUrl };
  }

  let section = 'notes';
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const foundCompare = extractCompareUrl(line);
    if (foundCompare) {
      if (!compareUrl) compareUrl = foundCompare;
      continue;
    }
    if (isBareCompareLine(line)) {
      continue;
    }

    if (/^#{1,6}\s+/.test(line)) {
      const heading = line.replace(/^#{1,6}\s+/, '').toLowerCase();
      if (/(fix|bug|patch|hotfix|security|issue|resolved)/i.test(heading)) {
        section = 'fixes';
      } else if (/(change|feature|what's new|whats new|added|enhancement|update|highlight)/i.test(heading)) {
        section = 'changes';
      } else {
        section = 'notes';
      }
      continue;
    }

    if (/^(?:[-*•]|\d+[.)])\s+/.test(line)) {
      const cleaned = cleanBulletText(line);
      if (!cleaned || isBareCompareLine(cleaned)) continue;
      if (section === 'fixes' || /^(?:fix|fixed|bugfix|patch)\s*[:\-]/i.test(cleaned)) {
        fixes.push(cleaned);
      } else if (section === 'changes' || /^(?:feat|feature|add|added|update|updated|improve|improved)\s*[:\-]/i.test(cleaned)) {
        changes.push(cleaned);
      } else {
        notes.push(cleaned);
      }
    }
  }

  if (changes.length === 0 && fixes.length === 0 && notes.length === 0) {
    for (const para of raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      if (isBareCompareLine(para) || /^#{1,6}\s+/.test(para)) continue;
      const cleaned = cleanBulletText(para);
      if (cleaned) notes.push(cleaned);
    }
  }

  return { changes, fixes, notes, compareUrl };
}

function performAllowlistedHttpsRequest(initialUrl, options = {}) {
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : REQUEST_TIMEOUT_MS;
  const maxRedirects = Number(options.maxRedirects) > 0 ? Number(options.maxRedirects) : MAX_REDIRECTS;
  const requestImpl = typeof options.requestImpl === 'function' ? options.requestImpl : https.request;
  const headers = {
    'User-Agent': `SkullNeels-PC-Suite/${getCurrentAppVersion()} (Windows NT 10.0; Win64; x64)`,
    ...(options.headers || {})
  };

  return new Promise((resolve, reject) => {
    let activeReq = null;
    let activeTimer = null;
    let settled = false;

    const clearTimer = () => {
      if (activeTimer) {
        clearTimeout(activeTimer);
        activeTimer = null;
      }
    };

    const fail = (err) => {
      clearTimer();
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err)));
    };
    const succeed = (val) => {
      clearTimer();
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const visit = (currentUrl, hopsLeft) => {
      if (settled) return;
      if (!isAllowedReleaseUrl(currentUrl)) {
        return fail(new Error(`Blocked non-allowlisted release URL: ${currentUrl}`));
      }
      clearTimer();
      const parsed = new URL(currentUrl);
      const reqOptions = {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers,
        timeout: timeoutMs
      };
      if (options.family === 4 || options.family === 6) {
        reqOptions.family = options.family;
      }
      const req = requestImpl(
        reqOptions,
        (res) => {
          const resetTimer = () => {
            clearTimer();
            if (settled) return;
            activeTimer = setTimeout(() => {
              try { req.destroy(new Error(`Release request timed out after ${Math.round(timeoutMs / 1000)}s.`)); } catch {}
              fail(new Error(`Release request timed out after ${Math.round(timeoutMs / 1000)}s.`));
            }, timeoutMs);
          };
          resetTimer();
          const status = Number(res.statusCode) || 0;
          if ([301, 302, 303, 307, 308].includes(status) && res.headers?.location) {
            res.resume();
            if (hopsLeft <= 0) {
              return fail(new Error('Too many HTTP redirects while fetching release asset.'));
            }
            let nextUrl;
            try {
              nextUrl = new URL(res.headers.location, currentUrl).toString();
            } catch {
              return fail(new Error('Invalid redirect location header.'));
            }
            if (!isAllowedReleaseUrl(nextUrl)) {
              return fail(new Error(`Redirect blocked outside HTTPS release allowlist: ${nextUrl}`));
            }
            return visit(nextUrl, hopsLeft - 1);
          }

          if (status < 200 || status >= 300) {
            let errBody = '';
            res.setEncoding('utf8');
            res.on('data', chunk => {
              resetTimer();
              if (errBody.length < 1024) errBody += chunk;
            });
            res.on('end', () => {
              const err = new Error(`GitHub release request failed with HTTP ${status}${errBody ? `: ${errBody.slice(0, 180)}` : ''}`);
              err.statusCode = status;
              fail(err);
            });
            res.on('error', fail);
            return;
          }

          if (typeof options.onResponseStream === 'function') {
            res.on('data', (chunk) => {
              if (chunk && chunk.length > 0) resetTimer();
            });
            Promise.resolve(options.onResponseStream(res, currentUrl))
              .then(succeed)
              .catch(fail);
            return;
          }

          const chunks = [];
          let totalBytes = 0;
          const maxBytes = Number(options.maxResponseBytes) > 0 ? Number(options.maxResponseBytes) : 2 * 1024 * 1024;
          res.on('data', (chunk) => {
            resetTimer();
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += buf.length;
            if (totalBytes > maxBytes) {
              req.destroy(new Error('Release metadata response exceeded safety size limit.'));
              return;
            }
            chunks.push(buf);
          });
          res.on('end', () => {
            succeed({
              statusCode: status,
              headers: res.headers || {},
              finalUrl: currentUrl,
              body: Buffer.concat(chunks).toString('utf8')
            });
          });
          res.on('error', fail);
        }
      );

      activeReq = req;
      activeTimer = setTimeout(() => {
        try { req.destroy(new Error(`Release request timed out after ${Math.round(timeoutMs / 1000)}s.`)); } catch {}
        fail(new Error(`Release request timed out after ${Math.round(timeoutMs / 1000)}s.`));
      }, timeoutMs);

      req.on('timeout', () => {
        req.destroy(new Error(`Release request timed out after ${Math.round(timeoutMs / 1000)}s.`));
        fail(new Error(`Release request timed out after ${Math.round(timeoutMs / 1000)}s.`));
      });
      req.on('error', fail);
      req.end();
    };

    visit(initialUrl, maxRedirects);

    if (options.signal && typeof options.signal.addEventListener === 'function') {
      options.signal.addEventListener('abort', () => {
        try { activeReq?.destroy(new Error('Aborted')); } catch {}
        fail(new Error('Request aborted.'));
      }, { once: true });
    }
  });
}

function isTransientNetworkError(err) {
  if (!err) return false;
  if (Number(err.statusCode) >= 400) return false;
  const code = String(err.code || '').toUpperCase();
  if (['ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'ESOCKETTIMEDOUT'].includes(code)) {
    return true;
  }
  const msg = String(err.message || '');
  if (/aborted|allowlist|blocked|exceeded safety size/i.test(msg)) return false;
  return /timed out|ETIMEDOUT|ECONNRESET|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|socket hang up/i.test(msg);
}

async function performAllowlistedHttpsRequestWithRetry(initialUrl, options = {}) {
  const maxRetries = Number.isInteger(options.retries) && options.retries >= 0 ? options.retries : 1;
  const retryDelayMs = Number(options.retryDelayMs) >= 0 ? Number(options.retryDelayMs) : RETRY_BACKOFF_MS;

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const attemptOpts = attempt === 0
        ? options
        : { ...options, family: options.retryFamily || 4 };
      return await performAllowlistedHttpsRequest(initialUrl, attemptOpts);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxRetries || options.signal?.aborted || !isTransientNetworkError(err)) {
        throw err;
      }
      if (typeof options.onBeforeRetry === 'function') {
        try { options.onBeforeRetry(attempt + 1, err); } catch {}
      }
      if (retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }
  throw lastErr;
}

function selectReleaseAssets(assets) {
  const list = Array.isArray(assets) ? assets : [];
  let installerAsset = null;
  let sumsAsset = null;

  for (const a of list) {
    if (!a || typeof a !== 'object') continue;
    const name = String(a.name || '').trim();
    const url = String(a.browser_download_url || a.url || '').trim();
    if (!name || !url) continue;

    if (!installerAsset && SETUP_ASSET_REGEX.test(name)) {
      installerAsset = {
        name: path.posix.basename(name.replace(/\\/g, '/')),
        url,
        size: Number(a.size) || 0,
        contentType: String(a.content_type || '')
      };
    } else if (!sumsAsset && SHA256SUMS_NAME_REGEX.test(name)) {
      sumsAsset = {
        name: 'SHA256SUMS.txt',
        url,
        size: Number(a.size) || 0
      };
    }
  }
  return { installerAsset, sumsAsset };
}

function validateStableReleasePayload(releaseData, currentVersion) {
  if (!releaseData || typeof releaseData !== 'object' || Array.isArray(releaseData)) {
    return { valid: false, reason: 'invalid_payload', error: 'Invalid GitHub release payload.' };
  }
  if (releaseData.draft === true || releaseData.prerelease === true) {
    return {
      valid: false,
      reason: 'rejected_unstable',
      error: 'Draft and pre-release builds are strictly excluded (stable-only policy).'
    };
  }

  const tagName = String(releaseData.tag_name || '').trim();
  const parsed = parseSemver(tagName);
  if (!parsed || parsed.isPrerelease || UNSTABLE_TAG_REGEX.test(tagName) || UNSTABLE_TAG_REGEX.test(String(releaseData.name || ''))) {
    return {
      valid: false,
      reason: 'rejected_unstable',
      error: `Release "${tagName || releaseData.name || 'unknown'}" is not a valid stable release tag.`
    };
  }

  const latestVersion = parsed.canonical;
  const isNewer = compareSemver(latestVersion, currentVersion) > 0;
  const { installerAsset, sumsAsset } = selectReleaseAssets(releaseData.assets);
  const parsedNotes = parseReleaseNotes(releaseData.body || '');

  const htmlUrl = typeof releaseData.html_url === 'string' && isAllowedReleaseUrl(releaseData.html_url)
    ? releaseData.html_url
    : `https://github.com/SkullNeel-Repo/SkullNeels-PC-Suite/releases/tag/${encodeURIComponent(tagName)}`;

  return {
    valid: true,
    isNewer,
    release: {
      version: latestVersion,
      tagName,
      name: String(releaseData.name || `v${latestVersion}`).trim(),
      htmlUrl,
      publishedAt: String(releaseData.published_at || ''),
      body: String(releaseData.body || ''),
      parsedNotes,
      installerAsset: installerAsset && isAllowedReleaseUrl(installerAsset.url) ? installerAsset : null,
      sumsAsset: sumsAsset && isAllowedReleaseUrl(sumsAsset.url) ? sumsAsset : null,
      draft: false,
      prerelease: false
    }
  };
}

/**
 * Queries GitHub releases/latest (20s timeout + 1 IPv4 fallback retry), strictly rejecting draft & prerelease builds.
 */
async function checkForStableUpdate(options = {}) {
  const currentVersion = options.currentVersion || getCurrentAppVersion();
  const endpointUrl = options.releaseUrl || RELEASES_LATEST_URL;
  const checkedAt = new Date().toISOString();

  if (!isAllowedReleaseUrl(endpointUrl)) {
    return {
      success: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: currentVersion,
      checkedAt,
      error: 'Release check URL rejected by HTTPS host allowlist.'
    };
  }

  updaterState.checking = true;
  updaterState.error = '';
  try {
    const res = await performAllowlistedHttpsRequestWithRetry(endpointUrl, {
      timeoutMs: options.timeoutMs || REQUEST_TIMEOUT_MS,
      retries: options.retries,
      retryDelayMs: options.retryDelayMs,
      requestImpl: options.requestImpl,
      headers: {
        Accept: 'application/vnd.github+json'
      }
    });

    const parsedJson = JSON.parse(res.body);
    const checked = validateStableReleasePayload(parsedJson, currentVersion);
    updaterState.lastCheckedAt = checkedAt;

    if (!checked.valid) {
      updaterState.availableUpdate = null;
      return {
        success: true,
        updateAvailable: false,
        currentVersion,
        latestVersion: currentVersion,
        reason: checked.reason,
        checkedAt,
        error: checked.error
      };
    }

    const release = checked.release;
    const updateAvailable = checked.isNewer;
    updaterState.availableUpdate = updateAvailable ? release : null;
    updaterState.error = '';

    return {
      success: true,
      updateAvailable,
      currentVersion,
      latestVersion: release.version,
      release,
      checkedAt,
      reason: updateAvailable ? 'update_available' : 'up_to_date'
    };
  } catch (err) {
    updaterState.lastCheckedAt = checkedAt;
    if (err && err.statusCode === 404) {
      updaterState.availableUpdate = null;
      updaterState.error = '';
      return {
        success: true,
        updateAvailable: false,
        currentVersion,
        latestVersion: currentVersion,
        reason: 'no_releases',
        checkedAt
      };
    }
    const msg = err?.message || 'Unable to check for updates.';
    updaterState.error = msg;
    return {
      success: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: currentVersion,
      checkedAt,
      error: msg
    };
  } finally {
    updaterState.checking = false;
  }
}

function safeUnlinkIfExists(targetPath) {
  if (!targetPath) return false;
  try {
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
      return true;
    }
  } catch {}
  return false;
}

function verifyFileSha256TimingSafe(filePath, expectedSha256Hex) {
  if (typeof expectedSha256Hex !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedSha256Hex.trim())) {
    return { valid: false, actualHex: '', expectedHex: '' };
  }
  const normalizedExpected = expectedSha256Hex.trim().toLowerCase();
  if (!filePath || !fs.existsSync(filePath)) {
    return { valid: false, actualHex: '', expectedHex: normalizedExpected };
  }
  const stat = fs.lstatSync(filePath);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    return { valid: false, actualHex: '', expectedHex: normalizedExpected };
  }

  const actualBuf = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest();
  const expectedBuf = Buffer.from(normalizedExpected, 'hex');
  const valid = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
  return {
    valid,
    actualHex: actualBuf.toString('hex'),
    expectedHex: normalizedExpected
  };
}

function getUpdatesStagingDir(userDataPath) {
  const dir = path.join(appPaths.getCanonicalUserDataDir(userDataPath), 'updates');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Cleans up old installer .exe / .part files in <canonicalUserData>/updates/
 * ONLY on the next successful app launch after the installed version has increased.
 */
function cleanupStaleUpdateInstallers({
  userDataPath,
  currentVersion = getCurrentAppVersion(),
  lastSeenAppVersion = ''
} = {}) {
  const prevVer = normalizeVersionString(lastSeenAppVersion);
  const curVer = normalizeVersionString(currentVersion);
  if (!prevVer || !curVer || compareSemver(curVer, prevVer) <= 0) {
    return { cleaned: false, removed: [] };
  }

  const updatesDir = path.join(appPaths.getCanonicalUserDataDir(userDataPath), 'updates');
  if (!fs.existsSync(updatesDir)) {
    return { cleaned: false, removed: [] };
  }

  const removed = [];
  try {
    const entries = fs.readdirSync(updatesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry || !entry.isFile()) continue;
      if (!/\.(exe|part)$/i.test(entry.name)) continue;
      const fullPath = path.join(updatesDir, entry.name);
      try {
        const st = fs.lstatSync(fullPath);
        if (st.isSymbolicLink() || !st.isFile()) continue;
        fs.unlinkSync(fullPath);
        removed.push(fullPath);
      } catch {}
    }
  } catch {}

  return { cleaned: removed.length > 0, removed };
}

/**
 * Downloads a stable setup .exe over allowlisted HTTPS, fetches SHA256SUMS.txt,
 * verifies exact 64-char SHA-256 using crypto.timingSafeEqual, and immediately deletes
 * the downloaded file on missing checksums or mismatch.
 */
async function downloadAndVerifyUpdate(options = {}) {
  const release = options.release || updaterState.availableUpdate;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

  if (!release || release.draft === true || release.prerelease === true) {
    return { success: false, error: 'No verified stable release selected for download.' };
  }
  if (!release.installerAsset || !SETUP_ASSET_REGEX.test(release.installerAsset.name || '')) {
    return { success: false, error: 'Release is missing a valid *Setup*x64*.exe installer asset.' };
  }
  if (!release.sumsAsset || !release.sumsAsset.url) {
    return { success: false, error: 'Release is missing SHA256SUMS.txt; unverified downloads are blocked.' };
  }
  if (!isAllowedReleaseUrl(release.installerAsset.url) || !isAllowedReleaseUrl(release.sumsAsset.url)) {
    return { success: false, error: 'Release asset URL rejected by HTTPS host allowlist.' };
  }

  const fileName = path.basename(String(release.installerAsset.name));
  if (!SETUP_ASSET_REGEX.test(fileName) || fileName.includes('..')) {
    return { success: false, error: 'Invalid installer asset filename.' };
  }

  const destDir = options.destDir ? path.resolve(options.destDir) : getUpdatesStagingDir(options.userDataPath);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  const finalPath = path.join(destDir, fileName);
  const partPath = `${finalPath}.part`;

  safeUnlinkIfExists(partPath);

  updaterState.downloading = true;
  updaterState.error = '';
  updaterState.downloadedFilePath = '';
  updaterState.verifiedSha256 = '';
  updaterState.verifiedVersion = '';

  const emitProgress = (payload) => {
    updaterState.downloadProgress = payload;
    try { onProgress(payload); } catch {}
  };

  try {
    emitProgress({ phase: 'fetching_sums', percent: 0, receivedBytes: 0, totalBytes: release.installerAsset.size || 0, fileName });

    // 1. Fetch & parse SHA256SUMS.txt (20s timeout + 1 IPv4 fallback retry)
    const sumsRes = await performAllowlistedHttpsRequestWithRetry(release.sumsAsset.url, {
      timeoutMs: options.timeoutMs || REQUEST_TIMEOUT_MS,
      retries: options.retries,
      retryDelayMs: options.retryDelayMs,
      requestImpl: options.requestImpl
    });
    const expectedSha256 = parseSha256Sums(sumsRes.body, fileName);
    if (!expectedSha256 || !/^[0-9a-f]{64}$/.test(expectedSha256)) {
      safeUnlinkIfExists(partPath);
      safeUnlinkIfExists(finalPath);
      const errMsg = `SHA256SUMS.txt did not contain a valid 64-char SHA-256 digest for ${fileName}.`;
      updaterState.error = errMsg;
      emitProgress({ phase: 'error', percent: 0, error: errMsg, fileName });
      return { success: false, deleted: true, error: errMsg };
    }

    // 2. Stream installer .exe over allowlisted HTTPS with 30s data-inactivity timeout (never total-request timeout)
    emitProgress({ phase: 'downloading', percent: 0, receivedBytes: 0, totalBytes: release.installerAsset.size || 0, fileName });

    await performAllowlistedHttpsRequestWithRetry(release.installerAsset.url, {
      timeoutMs: options.downloadTimeoutMs || DOWNLOAD_INACTIVITY_TIMEOUT_MS,
      retries: options.retries,
      retryDelayMs: options.retryDelayMs,
      onBeforeRetry: () => safeUnlinkIfExists(partPath),
      requestImpl: options.requestImpl,
      onResponseStream: (res) => new Promise((resolve, reject) => {
        const headerTotal = Number(res.headers?.['content-length']) || Number(release.installerAsset.size) || 0;
        let receivedBytes = 0;
        let lastEmitAt = 0;
        const ws = fs.createWriteStream(partPath, { flags: 'w', mode: 0o600 });

        const cleanupAndReject = (err) => {
          try { ws.destroy(); } catch {}
          safeUnlinkIfExists(partPath);
          reject(err);
        };

        res.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          receivedBytes += buf.length;
          if (!ws.write(buf)) {
            res.pause();
            ws.once('drain', () => res.resume());
          }
          const now = Date.now();
          if (now - lastEmitAt >= 100 || (headerTotal > 0 && receivedBytes >= headerTotal)) {
            lastEmitAt = now;
            const percent = headerTotal > 0 ? Math.min(99, Math.round((receivedBytes / headerTotal) * 100)) : 0;
            emitProgress({ phase: 'downloading', percent, receivedBytes, totalBytes: headerTotal, fileName });
          }
        });

        res.on('end', () => {
          ws.end(() => resolve({ receivedBytes, totalBytes: headerTotal }));
        });
        res.on('error', cleanupAndReject);
        ws.on('error', cleanupAndReject);
      })
    });

    // 3. Verify SHA-256 via crypto.timingSafeEqual
    emitProgress({ phase: 'verifying', percent: 99, fileName });
    const verifyRes = verifyFileSha256TimingSafe(partPath, expectedSha256);
    if (!verifyRes.valid) {
      // Mandatory immediate deletion on tamper or corruption
      safeUnlinkIfExists(partPath);
      safeUnlinkIfExists(finalPath);
      const errMsg = `SHA-256 verification failed for ${fileName}. Expected ${expectedSha256}, got ${verifyRes.actualHex || 'unreadable'}. Downloaded file was deleted immediately.`;
      updaterState.error = errMsg;
      emitProgress({ phase: 'tampered', percent: 0, error: errMsg, fileName });
      return {
        success: false,
        tampered: true,
        deleted: true,
        expectedSha256,
        actualSha256: verifyRes.actualHex,
        error: errMsg
      };
    }

    safeUnlinkIfExists(finalPath);
    fs.renameSync(partPath, finalPath);

    updaterState.downloadedFilePath = finalPath;
    updaterState.verifiedSha256 = expectedSha256;
    updaterState.verifiedVersion = release.version;
    updaterState.error = '';
    emitProgress({
      phase: 'verified',
      percent: 100,
      fileName,
      filePath: finalPath,
      sha256: expectedSha256
    });

    return {
      success: true,
      filePath: finalPath,
      fileName,
      sha256: expectedSha256,
      version: release.version
    };
  } catch (err) {
    safeUnlinkIfExists(partPath);
    const msg = err?.message || 'Update download failed.';
    updaterState.error = msg;
    emitProgress({ phase: 'error', percent: 0, error: msg, fileName });
    return {
      success: false,
      deleted: true,
      error: msg
    };
  } finally {
    updaterState.downloading = false;
  }
}

function buildDecoupledLaunchCommand(verifiedPath, pid = process.pid, options = {}) {
  const escapedPath = String(verifiedPath || '').replace(/'/g, "''");
  const numericPid = Number(pid);
  const safePid = Number.isInteger(numericPid) && numericPid > 0 ? numericPid : process.pid;
  const rawRelaunch = typeof options.relaunchExePath === 'string' && options.relaunchExePath.trim()
    ? options.relaunchExePath.trim()
    : '';
  const isRealSuiteExe = rawRelaunch && !/[\\/]electron\.exe$/i.test(rawRelaunch);
  const escapedRelaunch = isRealSuiteExe ? rawRelaunch.replace(/'/g, "''") : '';

  const candidateExprs = [
    ...(escapedRelaunch ? [`'${escapedRelaunch}'`] : []),
    '(Join-Path $env:ProgramFiles "SkullNeel\'s PC Suite\\SkullNeel\'s PC Suite.exe")',
    '(Join-Path $env:ProgramFiles "skullneels-pc-suite\\SkullNeel\'s PC Suite.exe")',
    '(Join-Path $env:LOCALAPPDATA "Programs\\SkullNeel\'s PC Suite\\SkullNeel\'s PC Suite.exe")',
    '(Join-Path $env:LOCALAPPDATA "Programs\\skullneels-pc-suite\\SkullNeel\'s PC Suite.exe")'
  ];

  const psScript = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `Wait-Process -Id ${safePid} -Timeout 12 -ErrorAction SilentlyContinue`,
    'Start-Sleep -Milliseconds 600',
    `$p = Start-Process -FilePath '${escapedPath}' -ArgumentList '/S' -Verb RunAs -PassThru -Wait`,
    'if ($p -and $p.ExitCode -eq 0) {',
    `  $exe = @(${candidateExprs.join(', ')}) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1`,
    "  if ($exe) { Start-Process -FilePath $exe -ArgumentList '--show-window', '--post-update' -WindowStyle Normal }",
    '}'
  ].join('; ');
  const encodedCommand = Buffer.from(psScript, 'utf16le').toString('base64');
  const winDir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
  const fullPsPath = path.join(winDir, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const psExecutable = fs.existsSync(fullPsPath) ? fullPsPath : 'powershell.exe';
  const fullCmdPath = path.join(winDir, 'System32', 'cmd.exe');
  const cmdExecutable = fs.existsSync(fullCmdPath) ? fullCmdPath : 'cmd.exe';
  const quotedPs = /\s/.test(psExecutable) ? `"${psExecutable}"` : psExecutable;
  const cmdLine = `${quotedPs} -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${encodedCommand}`;

  return {
    executable: cmdExecutable,
    args: ['/d', '/s', '/c', cmdLine],
    spawnOptions: {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    },
    psScript,
    encodedCommand
  };
}

/**
 * Launches ONLY an installer file verified in this session whose on-disk SHA-256
 * still passes crypto.timingSafeEqual immediately before launch.
 * Uses a detached PowerShell Wait-Process + Start-Process handoff (no .ps1 file on disk)
 * so Electron's exit never terminates the NSIS installer.
 */
async function launchVerifiedInstaller(filePath, options = {}) {
  const target = typeof filePath === 'string' && filePath.trim() ? path.resolve(filePath.trim()) : '';
  const expectedPath = options.expectedPath ? path.resolve(options.expectedPath) : updaterState.downloadedFilePath;
  const expectedSha256 = options.expectedSha256 || updaterState.verifiedSha256;

  if (!target || !expectedPath || target.toLowerCase() !== expectedPath.toLowerCase()) {
    return { success: false, error: 'Refused: installer path does not match the verified session download.' };
  }
  if (!SETUP_ASSET_REGEX.test(path.basename(target))) {
    return { success: false, error: 'Refused: invalid installer filename.' };
  }
  if (!expectedSha256 || !/^[0-9a-f]{64}$/.test(expectedSha256)) {
    return { success: false, error: 'Refused: missing verified 64-char SHA-256 digest.' };
  }
  if (!fs.existsSync(target)) {
    updaterState.downloadedFilePath = '';
    updaterState.verifiedSha256 = '';
    return { success: false, error: 'Refused: verified installer file does not exist on disk.' };
  }

  const verifyRes = verifyFileSha256TimingSafe(target, expectedSha256);
  if (!verifyRes.valid) {
    safeUnlinkIfExists(target);
    updaterState.downloadedFilePath = '';
    updaterState.verifiedSha256 = '';
    return {
      success: false,
      tampered: true,
      deleted: true,
      error: 'Refused: installer failed pre-launch SHA-256 verification and was deleted.'
    };
  }

  if (typeof options.openInstallerFn === 'function') {
    const launchRes = await options.openInstallerFn(target);
    if (launchRes && launchRes.success === false) {
      updaterState.error = launchRes.error || 'Failed to launch installer.';
      return { success: false, error: updaterState.error };
    }
    updaterState.error = '';
    return { success: true, launching: true, launched: true, filePath: target, sha256: expectedSha256 };
  }

  const spawnFn = typeof options.spawnFn === 'function' ? options.spawnFn : spawn;
  const cmd = buildDecoupledLaunchCommand(target, options.pid || process.pid, {
    relaunchExePath: options.relaunchExePath
  });

  return await new Promise((resolve) => {
    let settled = false;
    let child = null;
    let settleTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      resolve(result);
    };

    try {
      child = spawnFn(cmd.executable, cmd.args, cmd.spawnOptions);
    } catch (err) {
      const msg = `Failed to launch installer handoff: ${err?.message || String(err)}`;
      updaterState.error = msg;
      return finish({ success: false, error: msg });
    }

    if (!child || !(Number(child.pid) > 0)) {
      const msg = 'Failed to launch installer handoff: detached launcher did not start.';
      updaterState.error = msg;
      return finish({ success: false, error: msg });
    }

    const cleanupListeners = () => {
      if (typeof child?.removeListener === 'function') {
        child.removeListener('error', onError);
        child.removeListener('exit', onEarlyExit);
      }
    };

    const onError = (err) => {
      cleanupListeners();
      const msg = `Failed to launch installer handoff: ${err?.message || String(err)}`;
      updaterState.error = msg;
      finish({ success: false, error: msg });
    };

    const onEarlyExit = (code, signal) => {
      cleanupListeners();
      const detail = signal ? `signal ${signal}` : `code ${code ?? 'unknown'}`;
      const msg = `Installer handoff exited prematurely (${detail}).`;
      updaterState.error = msg;
      finish({ success: false, error: msg });
    };

    if (typeof child.once === 'function') {
      child.once('error', onError);
      child.once('exit', onEarlyExit);
    }

    // Keep settleTimer ref'd until settled so Node's event loop does not exit
    // prematurely when launchVerifiedInstaller is awaited without other handles.
    // Wait >=600ms so ~200ms PowerShell startup failures are caught before app.exit(0).
    settleTimer = setTimeout(() => {
      cleanupListeners();
      try { child.unref?.(); } catch {}
      updaterState.error = '';
      finish({
        success: true,
        launching: true,
        launched: true,
        filePath: target,
        sha256: expectedSha256,
        pid: child.pid
      });
    }, 600);
  });
}

function isCachedReleaseFresh(options = {}) {
  const cached = updaterState.availableUpdate;
  if (!cached || cached.draft === true || cached.prerelease === true || !cached.version) {
    return false;
  }
  const currentVersion = options.currentVersion || getCurrentAppVersion();
  if (compareSemver(cached.version, currentVersion) <= 0) {
    return false;
  }
  const checkedAtMs = Date.parse(updaterState.lastCheckedAt || '');
  if (!Number.isFinite(checkedAtMs)) {
    return false;
  }
  const maxAgeMs = Number(options.maxCacheAgeMs) > 0 ? Number(options.maxCacheAgeMs) : METADATA_CACHE_TTL_MS;
  const nowMs = Number.isFinite(options.nowMs) ? Number(options.nowMs) : Date.now();
  return (nowMs - checkedAtMs) >= 0 && (nowMs - checkedAtMs) <= maxAgeMs;
}

/**
 * 1-Click Automated Pipeline:
 * 1. Reuses fresh cached Stable GitHub release metadata (within 10 minutes) or queries releases/latest
 * 2. Downloads *Setup*x64*.exe into <canonicalUserData>/updates/ with progress (30s data-inactivity timeout)
 * 3. Fetches SHA256SUMS.txt and verifies 64-char SHA-256 via timingSafeEqual
 * 4. Launches detached silent (/S) elevated installer + windowed relaunch (--show-window --post-update)
 */
async function performOneClickUpdate(options = {}) {
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const currentVersion = options.currentVersion || getCurrentAppVersion();

  let targetRelease = null;
  if (!options.forceRefresh && !options.releaseUrl && isCachedReleaseFresh({ ...options, currentVersion })) {
    targetRelease = updaterState.availableUpdate;
    updaterState.error = '';
  } else {
    try { onProgress({ phase: 'checking', percent: 0 }); } catch {}
    const checkRes = await checkForStableUpdate({
      currentVersion,
      releaseUrl: options.releaseUrl,
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      retryDelayMs: options.retryDelayMs,
      requestImpl: options.requestImpl
    });

    if (!checkRes || !checkRes.success) {
      return {
        success: false,
        error: checkRes?.error || 'Failed to verify latest stable release metadata.'
      };
    }
    if (!checkRes.updateAvailable || !checkRes.release) {
      return {
        success: false,
        updateAvailable: false,
        currentVersion: checkRes.currentVersion,
        latestVersion: checkRes.latestVersion,
        error: 'No newer stable release is currently available.'
      };
    }
    targetRelease = checkRes.release;
  }

  const dlRes = await downloadAndVerifyUpdate({
    release: targetRelease,
    userDataPath: options.userDataPath,
    destDir: options.destDir,
    timeoutMs: options.timeoutMs,
    downloadTimeoutMs: options.downloadTimeoutMs,
    retries: options.retries,
    retryDelayMs: options.retryDelayMs,
    requestImpl: options.requestImpl,
    onProgress
  });

  if (!dlRes || !dlRes.success) {
    return dlRes || { success: false, error: 'Update download or SHA-256 verification failed.' };
  }

  try {
    onProgress({
      phase: 'installing',
      percent: 100,
      fileName: dlRes.fileName,
      filePath: dlRes.filePath,
      sha256: dlRes.sha256
    });
  } catch {}

  const launchRes = await launchVerifiedInstaller(dlRes.filePath, {
    expectedPath: dlRes.filePath,
    expectedSha256: dlRes.sha256,
    pid: options.pid || process.pid,
    relaunchExePath: options.relaunchExePath,
    spawnFn: options.spawnFn,
    openInstallerFn: options.openInstallerFn
  });

  if (!launchRes || !launchRes.success) {
    return {
      success: false,
      filePath: dlRes.filePath,
      sha256: dlRes.sha256,
      version: targetRelease.version,
      error: launchRes?.error || 'Failed to launch verified silent installer.'
    };
  }

  return {
    ...launchRes,
    version: targetRelease.version,
    fileName: dlRes.fileName
  };
}

/**
 * Dual-notification & fullscreen-game quiet guard coordinator.
 * Ensures at most ONE desktop notification per version, deferred while d3dFullscreen === true.
 */
function createUpdateNotifier({ getSettings, saveSettings, getHardwareLatest, notifyUser } = {}) {
  let pendingRelease = null;

  const tryNotifyNow = (release) => {
    if (!release || !release.version) {
      return { notified: false, deferred: false, reason: 'missing_release' };
    }
    const settings = typeof getSettings === 'function' ? (getSettings() || {}) : {};
    if (settings.lastNotifiedVersion === release.version) {
      if (pendingRelease?.version === release.version) pendingRelease = null;
      return { notified: false, deferred: false, deduplicated: true, reason: 'already_notified' };
    }

    const hw = typeof getHardwareLatest === 'function' ? (getHardwareLatest() || {}) : {};
    if (hw.d3dFullscreen === true) {
      pendingRelease = release;
      return { notified: false, deferred: true, reason: 'd3d_fullscreen' };
    }

    const title = `SkullNeel's PC Suite v${release.version} Available`;
    const body = `Stable release v${release.version} is ready. Open the suite to review changes & fixes and verify the installer.`;
    if (typeof notifyUser === 'function') {
      notifyUser(title, body);
    }
    if (typeof saveSettings === 'function') {
      saveSettings({ lastNotifiedVersion: release.version });
    }
    pendingRelease = null;
    return { notified: true, deferred: false, version: release.version };
  };

  const handleHardwareTelemetry = (hwSample) => {
    if (!pendingRelease) {
      return { notified: false, deferred: false, reason: 'none_pending' };
    }
    if (hwSample && hwSample.d3dFullscreen === false) {
      return tryNotifyNow(pendingRelease);
    }
    return { notified: false, deferred: true, reason: 'still_fullscreen' };
  };

  return {
    notifyIfEligible: tryNotifyNow,
    handleHardwareTelemetry,
    getPendingRelease: () => pendingRelease,
    clearPending: () => { pendingRelease = null; }
  };
}

function readBundledChangelog(changelogPath = CHANGELOG_JSON_PATH) {
  try {
    if (!fs.existsSync(changelogPath)) return { schemaVersion: 1, releases: [] };
    const parsed = JSON.parse(fs.readFileSync(changelogPath, 'utf8'));
    if (parsed && Array.isArray(parsed.releases)) {
      return parsed;
    }
  } catch {}
  return { schemaVersion: 1, releases: [] };
}

/**
 * Compares installed package.json version against lastSeenAppVersion from tray_settings.json
 * and extracts the offline CHANGELOG.json diff for the post-update in-app card.
 */
function getPostUpdateChangelog({
  currentVersion = getCurrentAppVersion(),
  lastSeenAppVersion = '',
  settingsExisted = false,
  changelogData = null,
  forcePostUpdate = false
} = {}) {
  const curVer = normalizeVersionString(currentVersion) || String(currentVersion || '1.2.0');
  const prevVer = normalizeVersionString(lastSeenAppVersion);
  const changelog = changelogData || readBundledChangelog();
  const allReleases = Array.isArray(changelog?.releases) ? changelog.releases : [];

  let matchedReleases = [];
  let shouldShow = false;

  if (prevVer) {
    if (compareSemver(curVer, prevVer) > 0) {
      matchedReleases = allReleases
        .filter((r) => {
          const v = normalizeVersionString(r?.version);
          return v && compareSemver(v, prevVer) > 0 && compareSemver(v, curVer) <= 0;
        })
        .sort((a, b) => compareSemver(b.version, a.version));
      shouldShow = true;
    }
  } else if (settingsExisted || forcePostUpdate) {
    // Existing pre-Stage-8 installation upgraded without lastSeenAppVersion yet, or explicit --post-update launch
    const curEntry = allReleases.find(r => normalizeVersionString(r?.version) === curVer);
    if (curEntry) matchedReleases = [curEntry];
    shouldShow = true;
  }

  if (shouldShow && matchedReleases.length === 0) {
    const curEntry = allReleases.find(r => normalizeVersionString(r?.version) === curVer);
    if (curEntry) {
      matchedReleases = [curEntry];
    } else {
      matchedReleases = [{
        version: curVer,
        date: '',
        title: `SkullNeel's PC Suite v${curVer}`,
        changes: [`Updated SkullNeel's PC Suite to v${curVer}.`],
        fixes: []
      }];
    }
  }

  const changes = [];
  const fixes = [];
  for (const rel of matchedReleases) {
    if (Array.isArray(rel.changes)) changes.push(...rel.changes.filter(Boolean));
    if (Array.isArray(rel.fixes)) fixes.push(...rel.fixes.filter(Boolean));
  }

  return {
    shouldShow,
    currentVersion: curVer,
    previousVersion: prevVer || null,
    releases: matchedReleases,
    changes,
    fixes
  };
}

function shouldRunWeeklyCheck(settings = {}, nowMs = Date.now()) {
  if (settings.autoCheckUpdatesWeekly === false) return false;
  if (!settings.lastUpdateCheckAt) return true;
  const parsed = Date.parse(settings.lastUpdateCheckAt);
  if (!Number.isFinite(parsed)) return true;
  return (nowMs - parsed) >= WEEKLY_CHECK_INTERVAL_MS;
}

function getUpdaterState() {
  return {
    ...updaterState,
    currentVersion: getCurrentAppVersion()
  };
}

function resetUpdaterStateForTests() {
  updaterState = {
    checking: false,
    downloading: false,
    downloadProgress: null,
    availableUpdate: null,
    downloadedFilePath: '',
    verifiedSha256: '',
    verifiedVersion: '',
    lastCheckedAt: '',
    error: ''
  };
}

module.exports = {
  RELEASES_LATEST_URL,
  ALLOWED_RELEASE_HOSTS,
  REQUEST_TIMEOUT_MS,
  DOWNLOAD_TIMEOUT_MS,
  DOWNLOAD_INACTIVITY_TIMEOUT_MS,
  RETRY_BACKOFF_MS,
  METADATA_CACHE_TTL_MS,
  WEEKLY_CHECK_INTERVAL_MS,
  SETUP_ASSET_REGEX,
  getCurrentAppVersion,
  parseSemver,
  normalizeVersionString,
  compareSemver,
  isAllowedReleaseUrl,
  isTransientNetworkError,
  isCachedReleaseFresh,
  performAllowlistedHttpsRequestWithRetry,
  parseSha256Sums,
  parseReleaseNotes,
  selectReleaseAssets,
  validateStableReleasePayload,
  checkForStableUpdate,
  verifyFileSha256TimingSafe,
  getUpdatesStagingDir,
  cleanupStaleUpdateInstallers,
  buildDecoupledLaunchCommand,
  downloadAndVerifyUpdate,
  launchVerifiedInstaller,
  performOneClickUpdate,
  createUpdateNotifier,
  readBundledChangelog,
  getPostUpdateChangelog,
  shouldRunWeeklyCheck,
  getUpdaterState,
  resetUpdaterStateForTests
};
