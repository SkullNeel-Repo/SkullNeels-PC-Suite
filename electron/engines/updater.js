const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const appPaths = require('./app-paths');
const { suiteLogger } = require('./engine-utils');
const { escapePsSingle } = require('./system-info');
const {
  REPO_SLUG,
  ALLOWED_RELEASE_HOSTS,
  parseSemver,
  normalizeVersionString,
  compareSemver,
  isAllowedReleaseUrl,
  parseSha256Sums,
  cleanBulletText,
  extractCompareUrl,
  isBareCompareLine,
  parseReleaseNotes
} = require('./updater-utils');

const RELEASES_LATEST_URL = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;
const RELEASES_WEB_LATEST_URL = `https://github.com/${REPO_SLUG}/releases/latest`;

const REQUEST_TIMEOUT_MS = 20000;
const DOWNLOAD_TIMEOUT_MS = 30000;
const DOWNLOAD_INACTIVITY_TIMEOUT_MS = DOWNLOAD_TIMEOUT_MS;
const MAX_INSTALLER_BYTES = 512 * 1024 * 1024;
const RETRY_BACKOFF_MS = 500;
const METADATA_CACHE_TTL_MS = 10 * 60 * 1000;
const WEEKLY_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REDIRECTS = 8;
const SETUP_ASSET_REGEX = /^.*Setup.*x64.*\.exe$/i;
const SETUP_ASSET_ARM64_REGEX = /^.*Setup.*arm64.*\.exe$/i;
const ANY_SETUP_ASSET_REGEX = /^.*Setup.*(?:x64|arm64).*\.exe$/i;
const SHA256SUMS_NAME_REGEX = /^SHA256SUMS\.txt$/i;
const UNSTABLE_TAG_REGEX = /(?:^|[-_.])(alpha|beta|rc\d*|preview|canary|nightly|dev|insiders|ptb|pre)(?:$|[.\-_0-9])/i;
const UNSTABLE_TITLE_REGEX = /(?:^|[\s\-_.])(alpha|beta|rc\d*|preview|canary|nightly|dev|insiders|ptb|pre)(?:$|[\s.\-_0-9])/i;
const LEGACY_COMPATIBLE_VERSIONS = Object.freeze([
  '1.2.0',
  '1.3.0',
  '1.4.0',
  '1.4.1',
  '1.4.2',
  '1.4.3',
  '1.4.4'
]);
const COMPATIBLE_UPGRADE_BASELINES = Object.freeze([
  ...LEGACY_COMPATIBLE_VERSIONS,
  '2.0.0'
]);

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
  lastSuccessCheckedAt: '',
  lastEtag: '',
  lastRawPayload: null,
  error: '',
  errorCategory: '',
  errorHint: '',
  offlineFallback: false
};

function getCurrentAppVersion(pkgPath = PKG_JSON_PATH) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) {
      return normalizeVersionString(pkg.version) || pkg.version.trim();
    }
  } catch {}
  return '0.0.0';
}

function tryGetElectronNet() {
  try {
    const electronMod = require('electron');
    if (electronMod && typeof electronMod === 'object' && electronMod.net && typeof electronMod.net.request === 'function') {
      if (electronMod.app && typeof electronMod.app.isReady === 'function' && !electronMod.app.isReady()) {
        return null;
      }
      return electronMod.net;
    }
  } catch {}
  return null;
}

function normalizeResponseHeaders(rawHeaders) {
  const out = {};
  if (!rawHeaders || typeof rawHeaders !== 'object') return out;
  for (const [k, v] of Object.entries(rawHeaders)) {
    const lower = String(k || '').toLowerCase();
    if (!lower) continue;
    out[lower] = Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
  }
  return out;
}

function performElectronNetRequest(initialUrl, options = {}) {
  const netMod = options.electronNetImpl || tryGetElectronNet();
  if (!netMod || typeof netMod.request !== 'function') {
    return Promise.reject(new Error('Electron net transport is unavailable.'));
  }

  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : REQUEST_TIMEOUT_MS;
  const maxRedirects = Number(options.maxRedirects) > 0 ? Number(options.maxRedirects) : MAX_REDIRECTS;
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

      let req;
      try {
        req = netMod.request({
          method: 'GET',
          url: currentUrl,
          redirect: 'manual',
          useSessionCookies: false
        });
      } catch (err) {
        return fail(err);
      }

      for (const [k, v] of Object.entries(headers)) {
        if (v !== undefined && v !== null) {
          try { req.setHeader(k, String(v)); } catch {}
        }
      }

      const abortReq = () => {
        try { req.abort?.(); } catch {}
      };

      const resetTimer = () => {
        clearTimer();
        if (settled) return;
        activeTimer = setTimeout(() => {
          abortReq();
          fail(new Error(`Release request timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }, timeoutMs);
      };

      activeReq = req;
      resetTimer();

      let redirectedManually = false;
      const handleManualRedirect = (statusCode, rawLocation, rawHeaders) => {
        if (redirectedManually || settled) return;
        redirectedManually = true;
        let nextUrl;
        try {
          nextUrl = new URL(String(rawLocation || ''), currentUrl).toString();
        } catch {
          abortReq();
          return fail(new Error('Invalid redirect location header.'));
        }
        if (!isAllowedReleaseUrl(nextUrl)) {
          abortReq();
          return fail(new Error(`Redirect blocked outside HTTPS release allowlist: ${nextUrl}`));
        }
        if (options.stopOnRedirect === true) {
          abortReq();
          return succeed({
            statusCode: Number(statusCode) || 302,
            headers: normalizeResponseHeaders(rawHeaders),
            finalUrl: currentUrl,
            redirectLocation: nextUrl,
            body: ''
          });
        }
        if (hopsLeft <= 0) {
          abortReq();
          return fail(new Error('Too many HTTP redirects while fetching release asset.'));
        }
        abortReq();
        visit(nextUrl, hopsLeft - 1);
      };

      req.on('redirect', (statusCode, _method, redirectUrl, responseHeaders) => {
        handleManualRedirect(statusCode, redirectUrl, responseHeaders);
      });

      req.on('response', (res) => {
        if (redirectedManually || settled) return;
        resetTimer();
        const status = Number(res.statusCode) || 0;
        const normHeaders = normalizeResponseHeaders(res.headers);
        if ([301, 302, 303, 307, 308].includes(status) && normHeaders.location) {
          try { res.resume?.(); } catch {}
          handleManualRedirect(status, normHeaders.location, normHeaders);
          return;
        }

        if (status === 304 && options.allowNotModified === true) {
          try { res.resume?.(); } catch {}
          return succeed({
            statusCode: 304,
            headers: normHeaders,
            finalUrl: currentUrl,
            body: '',
            notModified: true
          });
        }

        if (status < 200 || status >= 300) {
          let errBody = '';
          res.on('data', (chunk) => {
            resetTimer();
            const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
            if (errBody.length < 1024) errBody += text;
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
          // Ensure headers are normalized on the response facade and pause/resume exist
          res.headers = normHeaders;
          if (typeof res.pause !== 'function') res.pause = () => {};
          if (typeof res.resume !== 'function') res.resume = () => {};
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
            abortReq();
            fail(new Error('Release metadata response exceeded safety size limit.'));
            return;
          }
          chunks.push(buf);
        });
        res.on('end', () => {
          succeed({
            statusCode: status,
            headers: normHeaders,
            finalUrl: currentUrl,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
        res.on('error', fail);
      });

      req.on('error', (err) => {
        if (redirectedManually) return;
        fail(err);
      });
      req.end();
    };

    visit(initialUrl, maxRedirects);

    if (options.signal && typeof options.signal.addEventListener === 'function') {
      options.signal.addEventListener('abort', () => {
        try { activeReq?.abort?.(); } catch {}
        fail(new Error('Request aborted.'));
      }, { once: true });
    }
  });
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
            let nextUrl;
            try {
              nextUrl = new URL(res.headers.location, currentUrl).toString();
            } catch {
              return fail(new Error('Invalid redirect location header.'));
            }
            if (!isAllowedReleaseUrl(nextUrl)) {
              return fail(new Error(`Redirect blocked outside HTTPS release allowlist: ${nextUrl}`));
            }
            if (options.stopOnRedirect === true) {
              return succeed({
                statusCode: status,
                headers: res.headers || {},
                finalUrl: currentUrl,
                redirectLocation: nextUrl,
                body: ''
              });
            }
            if (hopsLeft <= 0) {
              return fail(new Error('Too many HTTP redirects while fetching release asset.'));
            }
            return visit(nextUrl, hopsLeft - 1);
          }

          if (status === 304 && options.allowNotModified === true) {
            res.resume();
            return succeed({
              statusCode: 304,
              headers: res.headers || {},
              finalUrl: currentUrl,
              body: '',
              notModified: true
            });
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

function isTlsCertError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  if ([
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'CERT_UNTRUSTED',
    'CERT_HAS_EXPIRED',
    'CERT_NOT_YET_VALID',
    'CERT_REVOKED',
    'ERR_TLS_CERT_ALTNAME_INVALID'
  ].includes(code)) {
    return true;
  }
  const msg = String(err.message || '');
  return /ERR_CERT_|unable to verify.*certificate|self[- ]signed certificate|certificate.*(?:expired|revoked|untrusted|invalid)/i.test(msg);
}

function isTransientNetworkError(err) {
  if (!err) return false;
  if (isTlsCertError(err)) return false;
  const statusCode = Number(err.statusCode);
  if (statusCode >= 500 && statusCode < 600) return true;
  if (statusCode >= 400) return false;
  const code = String(err.code || '').toUpperCase();
  if ([
    'ETIMEDOUT',
    'ECONNRESET',
    'ECONNABORTED',
    'ENOTFOUND',
    'ECONNREFUSED',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EAI_AGAIN',
    'ESOCKETTIMEDOUT',
    'EPIPE',
    'ERR_SSL_WRONG_VERSION_NUMBER'
  ].includes(code)) {
    return true;
  }
  const msg = String(err.message || '');
  if (/aborted|allowlist|blocked|exceeded safety size/i.test(msg)) return false;
  return /timed out|ETIMEDOUT|ECONNRESET|ECONNABORTED|ENOTFOUND|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN|socket hang up|net::ERR_/i.test(msg);
}

function classifyUpdaterError(err, phase = 'check') {
  const raw = String(err?.message || err || '').trim();
  const code = String(err?.code || '').toUpperCase();
  const statusCode = Number(err?.statusCode) || 0;

  if (!raw) {
    return {
      category: 'unknown',
      title: phase === 'download' ? 'Update Download Failed' : 'Update Check Failed',
      message: phase === 'download'
        ? 'Update download failed. Please retry or download directly from GitHub Releases.'
        : 'Unable to check for updates. Please check your internet connection and retry.',
      hint: 'Click Retry, or open GitHub Releases in your browser to download the signed installer.',
      retryable: true
    };
  }

  if (/allowlist|blocked/i.test(raw)) {
    return {
      category: 'allowlist',
      title: 'Blocked Untrusted Update URL',
      message: raw,
      hint: 'SkullNeel\'s PC Suite only permits official GitHub HTTPS release hosts.',
      retryable: false
    };
  }

  if (/SHA-256|SHA256SUMS|tamper/i.test(raw)) {
    return {
      category: 'tampered',
      title: 'Installer Integrity Check Failed',
      message: raw,
      hint: 'Any corrupted or mismatched file is deleted automatically. Retry the download or verify on GitHub Releases.',
      retryable: true
    };
  }

  if (/exited prematurely|does not match|does not exist|ENOENT/i.test(raw)) {
    return {
      category: 'handoff',
      title: 'Installer Handoff Notice',
      message: raw,
      hint: 'Use Reveal in Explorer to run the verified installer directly, or retry downloading.',
      retryable: true
    };
  }

  if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' || /EBUSY|EPERM|EACCES/i.test(raw)) {
    return {
      category: 'disk_lock',
      title: 'Temporary Antivirus / File Lock',
      message: `Windows or antivirus temporarily locked the update file (${raw}). Wait a moment and click Retry, or download from GitHub Releases.`,
      hint: 'Windows Defender or another scanner may still be inspecting the downloaded file. Waiting 5 seconds and clicking Retry usually resolves this.',
      retryable: true
    };
  }

  if (statusCode === 407 || /ERR_PROXY|ERR_TUNNEL_CONNECTION_FAILED|proxy/i.test(raw)) {
    return {
      category: 'proxy',
      title: 'Network Proxy Blocked Connection',
      message: `Your system proxy or firewall blocked the connection to GitHub (${raw}).`,
      hint: 'Verify Windows Proxy settings or open GitHub Releases directly in your browser.',
      retryable: true
    };
  }

  if (/certificate|UNABLE_TO_VERIFY|SELF_SIGNED|ERR_CERT|SSL|TLS/i.test(raw)) {
    return {
      category: 'tls',
      title: 'HTTPS Certificate Inspection Interruption',
      message: `Secure HTTPS connection to GitHub was interrupted by network proxy or antivirus HTTPS scanning (${raw}). Retry or use GitHub Releases in your browser.`,
      hint: 'A corporate proxy or antivirus HTTPS scanner intercepted TLS. Retry or download from GitHub Releases in your browser.',
      retryable: true
    };
  }

  if (
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN' ||
    code === 'ENETUNREACH' ||
    code === 'EHOSTUNREACH' ||
    /ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/i.test(raw)
  ) {
    return {
      category: 'offline',
      title: 'Offline or DNS Unreachable',
      message: `Could not resolve GitHub (DNS or offline network: ${raw}). Check your internet/DNS settings and retry.`,
      hint: 'Check that this PC is online and GitHub is reachable, then click Retry.',
      retryable: true
    };
  }

  if (statusCode === 403 || statusCode === 429 || /rate[\s-]*limit|HTTP\s*(?:403|429)/i.test(raw)) {
    return {
      category: 'rate_limit',
      title: 'GitHub API Rate Limit Reached',
      message: `GitHub temporarily rate-limited update checks (${raw}). Retry shortly or open GitHub Releases.`,
      hint: 'Shared networks can hit GitHub\'s hourly API limit. Wait a few minutes and click Retry, or download from GitHub Releases.',
      retryable: true
    };
  }

  if ((statusCode >= 500 && statusCode < 600) || /HTTP\s*5\d\d|Service Unavailable|Bad Gateway|Gateway Timeout/i.test(raw)) {
    return {
      category: 'server',
      title: 'GitHub Temporarily Unavailable',
      message: `GitHub returned a temporary server error (${raw}). Please retry in a moment.`,
      hint: 'GitHub servers returned a 5xx response. Click Retry shortly.',
      retryable: true
    };
  }

  if (/timed out|ETIMEDOUT|ESOCKETTIMEDOUT|ERR_TIMED_OUT|ERR_CONNECTION_RESET|ECONNRESET|ECONNABORTED|EPIPE|socket hang up/i.test(raw)) {
    return {
      category: 'timeout',
      title: 'Connection Timed Out or Interrupted',
      message: `Connection to GitHub timed out or reset (${raw}). Click Retry or download directly from GitHub Releases.`,
      hint: 'Your connection dropped mid-transfer. Click Retry (resumes cleanly with IPv4 fallback) or download from GitHub Releases.',
      retryable: true
    };
  }

  return {
    category: 'unknown',
    title: phase === 'download' ? 'Update Download Notice' : 'Update Check Notice',
    message: raw,
    hint: 'Click Retry, or open GitHub Releases in your browser.',
    retryable: true
  };
}

function formatUserFriendlyUpdaterError(err, phase = 'check') {
  return classifyUpdaterError(err, phase).message;
}

async function performAllowlistedHttpsRequestWithRetry(initialUrl, options = {}) {
  const maxRetries = Number.isInteger(options.retries) && options.retries >= 0 ? options.retries : 2;
  const retryDelayMs = Number(options.retryDelayMs) >= 0 ? Number(options.retryDelayMs) : RETRY_BACKOFF_MS;
  const maxRetryDelayMs = Number(options.maxRetryDelayMs) > 0 ? Number(options.maxRetryDelayMs) : 8000;
  const hasCustomHttpsImpl = typeof options.requestImpl === 'function';
  const electronNetMod = options.useElectronNet === false
    ? null
    : (options.electronNetImpl || (!hasCustomHttpsImpl ? tryGetElectronNet() : null));

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      // On real Electron runtimes (without mocked https requestImpl), attempt 0 uses Chromium's
      // native Windows network stack (system proxy/PAC, Windows Root CA store, Happy Eyeballs),
      // while retries fall back cleanly to Node https with IPv4 (family: 4) and exponential backoff.
      if (attempt === 0 && electronNetMod) {
        return await performElectronNetRequest(initialUrl, { ...options, electronNetImpl: electronNetMod });
      }
      const attemptOpts = (attempt === 0 && !electronNetMod)
        ? options
        : { ...options, family: options.retryFamily || 4 };
      return await performAllowlistedHttpsRequest(initialUrl, attemptOpts);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxRetries || options.signal?.aborted || !isTransientNetworkError(err)) {
        throw err;
      }
      const nextDelayMs = retryDelayMs > 0
        ? Math.min(maxRetryDelayMs, Math.round(retryDelayMs * Math.pow(2, attempt)))
        : 0;
      const classified = classifyUpdaterError(err, options.phase || 'check');
      if (typeof options.onRetry === 'function') {
        try {
          options.onRetry({
            attempt: attempt + 1,
            maxAttempts: maxRetries + 1,
            retryInMs: nextDelayMs,
            reason: classified.message,
            category: classified.category
          });
        } catch {}
      }
      if (typeof options.onBeforeRetry === 'function') {
        try { options.onBeforeRetry(attempt + 1, err, nextDelayMs); } catch {}
      }
      if (nextDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, nextDelayMs));
      }
    }
  }
  throw lastErr;
}

function selectReleaseAssets(assets, options = {}) {
  const list = Array.isArray(assets) ? assets : [];
  const targetArch = String(options.arch || process.arch || 'x64').toLowerCase();
  let x64InstallerAsset = null;
  let arm64InstallerAsset = null;
  let sumsAsset = null;

  for (const a of list) {
    if (!a || typeof a !== 'object') continue;
    const name = String(a.name || '').trim();
    const url = String(a.browser_download_url || a.url || '').trim();
    if (!name || !url) continue;

    if (!x64InstallerAsset && SETUP_ASSET_REGEX.test(name)) {
      x64InstallerAsset = {
        name: path.posix.basename(name.replace(/\\/g, '/')),
        url,
        size: Number(a.size) || 0,
        contentType: String(a.content_type || ''),
        arch: 'x64'
      };
    } else if (!arm64InstallerAsset && SETUP_ASSET_ARM64_REGEX.test(name)) {
      arm64InstallerAsset = {
        name: path.posix.basename(name.replace(/\\/g, '/')),
        url,
        size: Number(a.size) || 0,
        contentType: String(a.content_type || ''),
        arch: 'arm64'
      };
    } else if (!sumsAsset && SHA256SUMS_NAME_REGEX.test(name)) {
      sumsAsset = {
        name: 'SHA256SUMS.txt',
        url,
        size: Number(a.size) || 0
      };
    }
  }

  // On Windows ARM64, prefer native arm64 setup if present, otherwise fall back cleanly to x64 (emulated)
  const installerAsset = targetArch === 'arm64'
    ? (arm64InstallerAsset || x64InstallerAsset)
    : x64InstallerAsset;

  return { installerAsset, sumsAsset, x64InstallerAsset, arm64InstallerAsset };
}

function validateStableReleasePayload(releaseData, currentVersion, options = {}) {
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
  const releaseTitle = String(releaseData.name || '').trim();
  const parsed = parseSemver(tagName);
  if (!parsed || parsed.isPrerelease || UNSTABLE_TAG_REGEX.test(tagName) || (releaseTitle && (UNSTABLE_TAG_REGEX.test(releaseTitle) || UNSTABLE_TITLE_REGEX.test(releaseTitle)))) {
    return {
      valid: false,
      reason: 'rejected_unstable',
      error: `Release "${tagName || releaseTitle || 'unknown'}" is not a valid stable release tag.`
    };
  }

  const latestVersion = parsed.canonical;
  const isNewer = compareSemver(latestVersion, currentVersion) > 0;
  const parsedCurrent = parseSemver(String(currentVersion || ''));
  const isMajorUpgrade = Boolean(isNewer && parsedCurrent && parsed.major > parsedCurrent.major);
  const { installerAsset, sumsAsset } = selectReleaseAssets(releaseData.assets, { arch: options.arch });
  const parsedNotes = parseReleaseNotes(releaseData.body || '');

  const htmlUrl = typeof releaseData.html_url === 'string' && isAllowedReleaseUrl(releaseData.html_url)
    ? releaseData.html_url
    : `https://github.com/${REPO_SLUG}/releases/tag/${encodeURIComponent(tagName)}`;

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
      isMajorUpgrade,
      installerAsset: installerAsset && isAllowedReleaseUrl(installerAsset.url) ? installerAsset : null,
      sumsAsset: sumsAsset && isAllowedReleaseUrl(sumsAsset.url) ? sumsAsset : null,
      draft: false,
      prerelease: false
    }
  };
}

/**
 * Validates that a GitHub Release payload (such as v2.0.0+) is 100% compatible with
 * every frozen installed self-updater from v1.2.0 through v1.4.4 as well as v2.0.0+.
 */
function validateReleaseBackwardCompatibility(releaseData, options = {}) {
  const errors = [];

  if (!releaseData || typeof releaseData !== 'object' || Array.isArray(releaseData)) {
    return { compatible: false, errors: ['Release payload must be a plain object.'], version: '' };
  }

  if (releaseData.draft === true) {
    errors.push('Release must not be a draft (draft === true is rejected by v1.2.0–v1.4.4).');
  }
  if (releaseData.prerelease === true) {
    errors.push('Release must not be a prerelease (prerelease === true is rejected by v1.2.0–v1.4.4).');
  }

  const tagName = String(releaseData.tag_name || '').trim();
  const title = String(releaseData.name || '').trim();
  const parsed = parseSemver(tagName);
  if (!/^v\d+\.\d+\.\d+$/.test(tagName) || !parsed || parsed.isPrerelease) {
    errors.push(`Release tag "${tagName}" must be strict stable format vX.Y.Z.`);
  }
  if (UNSTABLE_TAG_REGEX.test(tagName)) {
    errors.push(`Release tag "${tagName}" matches UNSTABLE_TAG_REGEX and would be rejected by v1.2.0–v1.4.4 updaters.`);
  }
  if (title && (UNSTABLE_TAG_REGEX.test(title) || UNSTABLE_TITLE_REGEX.test(title))) {
    errors.push(`Release title "${title}" contains an unstable keyword matched by UNSTABLE_TAG_REGEX and would be rejected by v1.2.0–v1.4.4 updaters.`);
  }

  const version = parsed ? parsed.canonical : '';
  if (options.expectedVersion) {
    const expectedNorm = normalizeVersionString(options.expectedVersion);
    if (!expectedNorm || (version && version !== expectedNorm)) {
      errors.push(`Release tag "${tagName}" (version "${version || 'invalid'}") does not match expected target version "${expectedNorm || options.expectedVersion}".`);
    }
  }

  const rawAssets = Array.isArray(releaseData.assets) ? releaseData.assets : [];
  const expectedSetupName = version ? `SkullNeels-PC-Suite-Setup-${version}-x64.exe` : '';
  const expectedArm64SetupName = version ? `SkullNeels-PC-Suite-Setup-${version}-arm64.exe` : '';

  // Detect duplicate or stale *Setup*.exe / SHA256SUMS.txt assets that would confuse frozen v1.2.0–v1.4.4 pickers
  const matchedX64Setups = [];
  const matchedArm64Setups = [];
  const unexpectedSetups = [];
  const matchedSums = [];

  for (const asset of rawAssets) {
    if (!asset || typeof asset !== 'object') continue;
    const name = path.posix.basename(String(asset.name || '').replace(/\\/g, '/').trim());
    if (!name) continue;
    if (SHA256SUMS_NAME_REGEX.test(name)) {
      matchedSums.push(name);
    } else if (/Setup.*\.exe$/i.test(name)) {
      if (SETUP_ASSET_REGEX.test(name)) {
        matchedX64Setups.push(name);
        if (expectedSetupName && name !== expectedSetupName) {
          unexpectedSetups.push(name);
        }
      } else if (SETUP_ASSET_ARM64_REGEX.test(name)) {
        matchedArm64Setups.push(name);
        if (expectedArm64SetupName && name !== expectedArm64SetupName) {
          unexpectedSetups.push(name);
        }
      } else {
        unexpectedSetups.push(name);
      }
    }
  }

  if (matchedX64Setups.length > 1) {
    errors.push(`Release contains multiple *Setup*x64*.exe assets (${matchedX64Setups.join(', ')}); frozen v1.2.0–v1.4.4 updaters pick the first match and may install the wrong version.`);
  }
  if (matchedArm64Setups.length > 1) {
    errors.push(`Release contains multiple *Setup*arm64*.exe assets (${matchedArm64Setups.join(', ')}).`);
  }
  if (unexpectedSetups.length > 0) {
    errors.push(`Release contains unexpected or stale Setup installer asset(s): ${unexpectedSetups.join(', ')}.`);
  }
  if (matchedSums.length > 1) {
    errors.push(`Release contains duplicate SHA256SUMS.txt assets (${matchedSums.length}).`);
  }

  const { x64InstallerAsset, arm64InstallerAsset, sumsAsset } = selectReleaseAssets(rawAssets, { arch: 'x64' });

  if (!x64InstallerAsset) {
    errors.push('Release is missing a *Setup*x64*.exe installer asset required by v1.2.0–v1.4.4 updaters.');
  } else {
    if (!isAllowedReleaseUrl(x64InstallerAsset.url)) {
      errors.push(`x64 installer URL "${x64InstallerAsset.url}" is not on the HTTPS allowlist.`);
    }
    if (expectedSetupName && x64InstallerAsset.name !== expectedSetupName) {
      errors.push(`x64 installer asset name "${x64InstallerAsset.name}" does not match expected "${expectedSetupName}".`);
    }
    if (options.requireNonZeroSize === true && !(Number(x64InstallerAsset.size) > 0)) {
      errors.push(`x64 installer asset "${x64InstallerAsset.name}" must have non-zero file size.`);
    }
  }

  if (arm64InstallerAsset) {
    if (!isAllowedReleaseUrl(arm64InstallerAsset.url)) {
      errors.push(`arm64 installer URL "${arm64InstallerAsset.url}" is not on the HTTPS allowlist.`);
    }
    if (expectedArm64SetupName && arm64InstallerAsset.name !== expectedArm64SetupName) {
      errors.push(`arm64 installer asset name "${arm64InstallerAsset.name}" does not match expected "${expectedArm64SetupName}".`);
    }
    if (options.requireNonZeroSize === true && !(Number(arm64InstallerAsset.size) > 0)) {
      errors.push(`arm64 installer asset "${arm64InstallerAsset.name}" must have non-zero file size.`);
    }
  }

  if (!sumsAsset) {
    errors.push('Release is missing SHA256SUMS.txt required by v1.2.0–v1.4.4 updaters.');
  } else if (!isAllowedReleaseUrl(sumsAsset.url)) {
    errors.push(`SHA256SUMS.txt URL "${sumsAsset.url}" is not on the HTTPS allowlist.`);
  }

  if (typeof options.sumsText === 'string' && x64InstallerAsset) {
    if (options.sumsText.charCodeAt(0) === 0xFEFF) {
      errors.push('SHA256SUMS.txt must be UTF-8 without BOM.');
    }
    const seenSumFiles = new Set();
    const sumLines = options.sumsText.split(/\r?\n/);
    for (let i = 0; i < sumLines.length; i++) {
      const rawLine = sumLines[i];
      if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
      // Canonical format: 64-char lowercase hex + two spaces + bare filename (no '*', no path prefixes)
      const strictMatch = rawLine.match(/^([0-9a-f]{64}) {2}([^\\/\r\n*]+)$/);
      if (!strictMatch) {
        errors.push(`SHA256SUMS.txt line ${i + 1} is malformed (expected "<64-char-lowercase-hex>  <filename>"): "${rawLine.slice(0, 96)}"`);
        continue;
      }
      const key = strictMatch[2].toLowerCase();
      if (seenSumFiles.has(key)) {
        errors.push(`SHA256SUMS.txt contains duplicate entry for "${strictMatch[2]}".`);
      }
      seenSumFiles.add(key);
    }

    const digest = parseSha256Sums(options.sumsText, x64InstallerAsset.name);
    if (!digest || !/^[0-9a-f]{64}$/.test(digest)) {
      errors.push(`SHA256SUMS.txt does not contain a valid 64-char lowercase SHA-256 digest for ${x64InstallerAsset.name}.`);
    } else if (options.actualFileSha256 && digest !== String(options.actualFileSha256).trim().toLowerCase()) {
      errors.push(`SHA256SUMS.txt digest (${digest}) does not match built installer SHA-256 (${options.actualFileSha256}).`);
    }

    if (arm64InstallerAsset) {
      const armDigest = parseSha256Sums(options.sumsText, arm64InstallerAsset.name);
      if (!armDigest || !/^[0-9a-f]{64}$/.test(armDigest)) {
        errors.push(`SHA256SUMS.txt does not contain a valid 64-char lowercase SHA-256 digest for ${arm64InstallerAsset.name}.`);
      } else if (options.actualArm64Sha256 && armDigest !== String(options.actualArm64Sha256).trim().toLowerCase()) {
        errors.push(`SHA256SUMS.txt arm64 digest (${armDigest}) does not match built arm64 installer SHA-256 (${options.actualArm64Sha256}).`);
      }
    }
  }

  const parsedNotes = parseReleaseNotes(releaseData.body || '');
  if (parsedNotes.changes.length === 0 && parsedNotes.fixes.length === 0 && parsedNotes.notes.length === 0) {
    errors.push('Release body must include structured changes or fixes (not empty or bare Full Changelog URL).');
  }

  const defaultBaselines = version
    ? COMPATIBLE_UPGRADE_BASELINES.filter(v => compareSemver(version, v) > 0)
    : LEGACY_COMPATIBLE_VERSIONS;
  const legacyVersions = Array.isArray(options.legacyVersions) && options.legacyVersions.length > 0
    ? options.legacyVersions
    : defaultBaselines;

  const upgradeMatrix = [];
  if (version) {
    for (const legacyVer of legacyVersions) {
      const checkX64 = validateStableReleasePayload(releaseData, legacyVer, { arch: 'x64' });
      const checkArm64 = validateStableReleasePayload(releaseData, legacyVer, { arch: 'arm64' });
      const x64Accepted = Boolean(
        checkX64.valid &&
        checkX64.isNewer &&
        checkX64.release?.installerAsset &&
        checkX64.release.installerAsset.name === expectedSetupName &&
        checkX64.release?.sumsAsset
      );
      const expectedArmSelection = arm64InstallerAsset ? expectedArm64SetupName : expectedSetupName;
      const arm64Accepted = Boolean(
        checkArm64.valid &&
        checkArm64.isNewer &&
        checkArm64.release?.installerAsset &&
        checkArm64.release.installerAsset.name === expectedArmSelection &&
        checkArm64.release?.sumsAsset
      );
      const upgradesCleanly = x64Accepted && arm64Accepted;
      upgradeMatrix.push({ from: legacyVer, to: version, accepted: upgradesCleanly, x64Accepted, arm64Accepted });
      if (!upgradesCleanly) {
        errors.push(`Client v${legacyVer} would NOT cleanly detect/accept release v${version} (x64=${x64Accepted}, arm64=${arm64Accepted}).`);
      }
    }
  }

  return {
    compatible: errors.length === 0,
    version,
    tagName,
    expectedSetupName,
    expectedArm64SetupName: arm64InstallerAsset ? expectedArm64SetupName : '',
    upgradeMatrix,
    errors
  };
}

/**
 * Fallback resolver when api.github.com returns HTTP 403/429 (unauthenticated 60 req/hr IP limit).
 * Follows only the allowlisted github.com/releases/latest 302 redirect to /releases/tag/vX.Y.Z
 * and constructs deterministic allowlisted download URLs (still verified via SHA256SUMS.txt).
 */
async function resolveLatestReleaseViaWebRedirect(options = {}) {
  const webUrl = options.webLatestUrl || RELEASES_WEB_LATEST_URL;
  if (!isAllowedReleaseUrl(webUrl)) {
    throw new Error('Web fallback URL rejected by HTTPS host allowlist.');
  }
  const redirectRes = await performAllowlistedHttpsRequestWithRetry(webUrl, {
    timeoutMs: options.timeoutMs || REQUEST_TIMEOUT_MS,
    retries: options.retries,
    retryDelayMs: options.retryDelayMs,
    requestImpl: options.requestImpl,
    electronNetImpl: options.electronNetImpl,
    useElectronNet: options.useElectronNet,
    stopOnRedirect: true,
    headers: {
      Accept: 'text/html'
    }
  });

  const targetUrl = redirectRes.redirectLocation || redirectRes.finalUrl || '';
  if (!isAllowedReleaseUrl(targetUrl)) {
    throw new Error('Web fallback redirect URL rejected by HTTPS host allowlist.');
  }
  const tagMatch = targetUrl.match(/\/releases\/tag\/(v\d+\.\d+\.\d+)(?:[/?#]|$)/i);
  if (!tagMatch) {
    throw new Error(`Unable to determine stable release tag from GitHub redirect (${targetUrl || 'empty'}).`);
  }
  const tagName = tagMatch[1];
  const parsed = parseSemver(tagName);
  if (!parsed || parsed.isPrerelease || UNSTABLE_TAG_REGEX.test(tagName)) {
    throw new Error(`Redirected tag "${tagName}" is not a valid stable release.`);
  }
  const version = parsed.canonical;
  const setupName = `SkullNeels-PC-Suite-Setup-${version}-x64.exe`;
  const downloadBase = `https://github.com/${REPO_SLUG}/releases/download/${encodeURIComponent(tagName)}`;

  return {
    tag_name: tagName,
    name: `SkullNeel's PC Suite ${tagName}`,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/${REPO_SLUG}/releases/tag/${encodeURIComponent(tagName)}`,
    published_at: '',
    body: `### What's New\n- Stable release ${tagName} resolved via GitHub fallback (API rate limit active). Full release notes are available on GitHub.\n`,
    assets: [
      {
        name: setupName,
        browser_download_url: `${downloadBase}/${setupName}`,
        size: 0
      },
      {
        name: 'SHA256SUMS.txt',
        browser_download_url: `${downloadBase}/SHA256SUMS.txt`,
        size: 0
      }
    ],
    _resolvedViaWebFallback: true
  };
}

function getReleaseCachePath(userDataPath) {
  return path.join(getUpdatesStagingDir(userDataPath), 'release_cache.json');
}

function readCachedReleaseMetadata(userDataPath) {
  try {
    const cachePath = path.join(appPaths.getCanonicalUserDataDir(userDataPath), 'updates', 'release_cache.json');
    if (!fs.existsSync(cachePath)) return null;
    const raw = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (!raw || typeof raw !== 'object' || !raw.payload || typeof raw.payload !== 'object') {
      return null;
    }
    return {
      savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '',
      etag: typeof raw.etag === 'string' ? raw.etag : '',
      payload: raw.payload
    };
  } catch {
    return null;
  }
}

function writeCachedReleaseMetadata(payload, etag = '', userDataPath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  try {
    const cachePath = getReleaseCachePath(userDataPath);
    const tmpPath = `${cachePath}.tmp`;
    const record = {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      etag: typeof etag === 'string' ? etag : '',
      payload
    };
    fs.writeFileSync(tmpPath, JSON.stringify(record, null, 2), 'utf8');
    try {
      fs.renameSync(tmpPath, cachePath);
    } catch {
      fs.writeFileSync(cachePath, JSON.stringify(record, null, 2), 'utf8');
      safeUnlinkIfExists(tmpPath);
    }
    return true;
  } catch {
    return false;
  }
}

async function tryResolveOfflineFallback({
  currentVersion,
  userDataPath,
  arch,
  changelogData,
  err,
  checkedAt
} = {}) {
  const classified = classifyUpdaterError(err, 'check');
  const cachedRecord = userDataPath ? readCachedReleaseMetadata(userDataPath) : null;
  const candidateRaw = cachedRecord?.payload || updaterState.lastRawPayload || null;

  let cachedRelease = null;
  let cachedIsNewer = false;
  if (candidateRaw) {
    const validated = validateStableReleasePayload(candidateRaw, currentVersion, { arch });
    if (validated.valid && validated.release) {
      cachedRelease = validated.release;
      cachedIsNewer = validated.isNewer;
    }
  } else if (updaterState.availableUpdate && compareSemver(updaterState.availableUpdate.version, currentVersion) > 0) {
    cachedRelease = updaterState.availableUpdate;
    cachedIsNewer = true;
  }

  let hasVerifiedLocalInstaller = false;
  if (cachedRelease && cachedIsNewer && updaterState.downloadedFilePath && updaterState.verifiedSha256 && updaterState.verifiedVersion === cachedRelease.version) {
    if (fs.existsSync(updaterState.downloadedFilePath)) {
      hasVerifiedLocalInstaller = true;
    }
  }

  const changelog = changelogData || readBundledChangelog();
  const latestLocalEntry = Array.isArray(changelog?.releases) && changelog.releases.length > 0
    ? changelog.releases[0]
    : null;

  if (cachedRelease && cachedIsNewer) {
    updaterState.availableUpdate = cachedRelease;
  }
  updaterState.offlineFallback = true;
  updaterState.error = classified.message;
  updaterState.errorCategory = classified.category;
  updaterState.errorHint = hasVerifiedLocalInstaller
    ? `Offline fallback active: v${cachedRelease.version} was already downloaded and SHA-256 verified on this PC — you can launch the installer right now even offline.`
    : (cachedRelease && cachedIsNewer
      ? `Offline fallback active: showing last cached v${cachedRelease.version} release details from ${cachedRecord?.savedAt ? new Date(cachedRecord.savedAt).toLocaleString() : 'earlier check'}. Reconnect and click Retry to download.`
      : classified.hint);

  return {
    success: false,
    offlineFallback: true,
    cachedReleaseUsed: Boolean(cachedRelease && cachedIsNewer),
    hasVerifiedLocalInstaller,
    updateAvailable: Boolean(cachedRelease && cachedIsNewer),
    currentVersion,
    latestVersion: (cachedRelease && cachedIsNewer) ? cachedRelease.version : currentVersion,
    release: (cachedRelease && cachedIsNewer) ? cachedRelease : null,
    offlineChangelog: latestLocalEntry,
    checkedAt,
    error: classified.message,
    errorCategory: classified.category,
    errorHint: updaterState.errorHint,
    retryable: classified.retryable
  };
}

/**
 * Queries GitHub releases/latest (20s timeout + exponential-backoff IPv4 retries + ETag 304
 * + 403/429/5xx/network web redirect fallback + disk-persisted offline fallback),
 * strictly rejecting draft & prerelease builds.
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
      error: 'Release check URL rejected by HTTPS host allowlist.',
      errorCategory: 'allowlist',
      errorHint: 'Only official GitHub HTTPS release hosts are permitted.',
      retryable: false
    };
  }

  updaterState.checking = true;
  updaterState.error = '';
  updaterState.errorCategory = '';
  updaterState.errorHint = '';
  updaterState.offlineFallback = false;

  // Hydrate ETag/cache from disk on cold start when userDataPath is available
  if (!options.bypassEtag && endpointUrl === RELEASES_LATEST_URL && !updaterState.lastRawPayload && options.userDataPath) {
    const diskCache = readCachedReleaseMetadata(options.userDataPath);
    if (diskCache?.payload) {
      updaterState.lastRawPayload = diskCache.payload;
      if (diskCache.etag) updaterState.lastEtag = diskCache.etag;
    }
  }

  try {
    const reqHeaders = {
      Accept: 'application/vnd.github+json'
    };
    const canUseEtag = !options.bypassEtag && endpointUrl === RELEASES_LATEST_URL && updaterState.lastEtag && updaterState.lastRawPayload;
    if (canUseEtag) {
      reqHeaders['If-None-Match'] = updaterState.lastEtag;
    }

    let parsedJson = null;
    let resolvedViaWebFallback = false;

    try {
      const res = await performAllowlistedHttpsRequestWithRetry(endpointUrl, {
        phase: 'check',
        timeoutMs: options.timeoutMs || REQUEST_TIMEOUT_MS,
        retries: Number.isInteger(options.retries) ? options.retries : 2,
        retryDelayMs: options.retryDelayMs,
        requestImpl: options.requestImpl,
        electronNetImpl: options.electronNetImpl,
        useElectronNet: options.useElectronNet,
        onRetry: options.onRetry,
        allowNotModified: Boolean(canUseEtag),
        headers: reqHeaders
      });

      if (res.notModified && updaterState.lastRawPayload) {
        parsedJson = updaterState.lastRawPayload;
      } else {
        parsedJson = JSON.parse(res.body);
        const respEtag = res.headers?.etag || res.headers?.ETag || '';
        if (endpointUrl === RELEASES_LATEST_URL) {
          updaterState.lastRawPayload = parsedJson;
          updaterState.lastEtag = (typeof respEtag === 'string' && respEtag.trim()) ? respEtag.trim() : '';
          if (options.userDataPath) {
            writeCachedReleaseMetadata(parsedJson, updaterState.lastEtag, options.userDataPath);
          }
        }
      }
    } catch (apiErr) {
      const statusCode = Number(apiErr?.statusCode) || 0;
      const isAllowlistOrAbort = /allowlist|blocked|aborted/i.test(String(apiErr?.message || ''));
      const canFallbackToWeb = Boolean(
        endpointUrl === RELEASES_LATEST_URL &&
        !options.disableWebFallback &&
        !isAllowlistOrAbort &&
        (
          statusCode === 403 ||
          statusCode === 429 ||
          statusCode >= 500 ||
          isTransientNetworkError(apiErr) ||
          isTlsCertError(apiErr)
        )
      );
      if (canFallbackToWeb) {
        suiteLogger.warn('updater', `GitHub API check failed (${statusCode ? `HTTP ${statusCode}` : (apiErr?.message || 'network error')}); falling back to allowlisted github.com/releases/latest redirect.`);
        try {
          parsedJson = await resolveLatestReleaseViaWebRedirect({
            timeoutMs: options.timeoutMs,
            retries: Number.isInteger(options.retries) ? options.retries : 1,
            retryDelayMs: options.retryDelayMs,
            requestImpl: options.requestImpl,
            electronNetImpl: options.electronNetImpl,
            useElectronNet: options.useElectronNet,
            webLatestUrl: options.webLatestUrl
          });
          resolvedViaWebFallback = true;
          if (options.userDataPath && parsedJson) {
            writeCachedReleaseMetadata(parsedJson, '', options.userDataPath);
          }
        } catch (fallbackErr) {
          suiteLogger.warn('updater', `GitHub web redirect fallback also failed: ${fallbackErr?.message || String(fallbackErr)}`);
          throw apiErr;
        }
      } else {
        throw apiErr;
      }
    }

    const checked = validateStableReleasePayload(parsedJson, currentVersion, { arch: options.arch });
    updaterState.lastCheckedAt = checkedAt;
    updaterState.lastSuccessCheckedAt = checkedAt;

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
    if (updaterState.verifiedVersion && updaterState.verifiedVersion !== release.version) {
      updaterState.downloadedFilePath = '';
      updaterState.verifiedSha256 = '';
      updaterState.verifiedVersion = '';
    }
    updaterState.availableUpdate = updateAvailable ? release : null;
    updaterState.error = '';
    updaterState.errorCategory = '';
    updaterState.errorHint = '';
    updaterState.offlineFallback = false;

    return {
      success: true,
      updateAvailable,
      currentVersion,
      latestVersion: release.version,
      release,
      checkedAt,
      resolvedViaWebFallback,
      offlineFallback: false,
      reason: updateAvailable ? 'update_available' : 'up_to_date'
    };
  } catch (err) {
    updaterState.lastCheckedAt = checkedAt;
    if (err && err.statusCode === 404) {
      updaterState.availableUpdate = null;
      updaterState.error = '';
      updaterState.errorCategory = '';
      updaterState.errorHint = '';
      updaterState.offlineFallback = false;
      return {
        success: true,
        updateAvailable: false,
        currentVersion,
        latestVersion: currentVersion,
        reason: 'no_releases',
        checkedAt
      };
    }

    const isAllowlistOrAbort = /allowlist|blocked|aborted/i.test(String(err?.message || ''));
    if (!options.disableOfflineFallback && !isAllowlistOrAbort) {
      const fallbackResult = await tryResolveOfflineFallback({
        currentVersion,
        userDataPath: options.userDataPath,
        arch: options.arch,
        changelogData: options.changelogData,
        err,
        checkedAt
      });
      suiteLogger.warn('updater', `Update check failed (offline fallback engaged): ${fallbackResult.error}`);
      return fallbackResult;
    }

    const classified = classifyUpdaterError(err, 'check');
    updaterState.error = classified.message;
    updaterState.errorCategory = classified.category;
    updaterState.errorHint = classified.hint;
    updaterState.offlineFallback = false;
    suiteLogger.warn('updater', `Update check failed: ${classified.message}`);
    return {
      success: false,
      updateAvailable: false,
      currentVersion,
      latestVersion: currentVersion,
      checkedAt,
      error: classified.message,
      errorCategory: classified.category,
      errorHint: classified.hint,
      retryable: classified.retryable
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

function isRetryableFsLockError(err) {
  const code = String(err?.code || '').toUpperCase();
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' || code === 'EMFILE';
}

async function retryFsOperation(fn, options = {}) {
  const maxAttempts = Number.isInteger(options.maxAttempts) && options.maxAttempts > 0 ? options.maxAttempts : 6;
  const baseDelayMs = Number(options.baseDelayMs) >= 0 ? Number(options.baseDelayMs) : 150;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts - 1 || !isRetryableFsLockError(err)) {
        throw err;
      }
      const waitMs = Math.min(1000, baseDelayMs * (attempt + 1));
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }
  throw lastErr;
}

async function verifyFileSha256StreamTimingSafe(filePath, expectedSha256Hex, options = {}) {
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

  const actualBuf = await retryFsOperation(() => new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const rs = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('end', () => resolve(hash.digest()));
    rs.on('error', reject);
  }), options);

  const expectedBuf = Buffer.from(normalizedExpected, 'hex');
  const valid = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
  return {
    valid,
    actualHex: actualBuf.toString('hex'),
    expectedHex: normalizedExpected
  };
}

async function safeMoveFileWithRetry(srcPath, destPath, options = {}) {
  const renameFn = typeof options.renameFn === 'function' ? options.renameFn : fs.renameSync;
  const copyFn = typeof options.copyFn === 'function' ? options.copyFn : fs.copyFileSync;
  const backupPath = `${destPath}.bak`;

  const renamePreservingExisting = () => {
    try {
      renameFn(srcPath, destPath);
      safeUnlinkIfExists(backupPath);
      return;
    } catch (directErr) {
      if (!fs.existsSync(destPath)) throw directErr;
      safeUnlinkIfExists(backupPath);
      try {
        renameFn(destPath, backupPath);
      } catch {
        throw directErr;
      }
      try {
        renameFn(srcPath, destPath);
        safeUnlinkIfExists(backupPath);
      } catch (swapErr) {
        try { renameFn(backupPath, destPath); } catch {}
        throw swapErr;
      }
    }
  };

  try {
    await retryFsOperation(renamePreservingExisting, options);
    return { moved: true, method: 'rename' };
  } catch (renameErr) {
    if (!isRetryableFsLockError(renameErr) && renameErr?.code !== 'EXDEV') {
      throw renameErr;
    }
    const tmpCopyPath = `${destPath}.copytmp`;
    await retryFsOperation(() => {
      safeUnlinkIfExists(tmpCopyPath);
      copyFn(srcPath, tmpCopyPath);
    }, options);
    try {
      await retryFsOperation(() => {
        try {
          renameFn(tmpCopyPath, destPath);
          safeUnlinkIfExists(backupPath);
        } catch (directErr) {
          if (!fs.existsSync(destPath)) throw directErr;
          safeUnlinkIfExists(backupPath);
          try {
            renameFn(destPath, backupPath);
          } catch {
            throw directErr;
          }
          try {
            renameFn(tmpCopyPath, destPath);
            safeUnlinkIfExists(backupPath);
          } catch (swapErr) {
            try { renameFn(backupPath, destPath); } catch {}
            throw swapErr;
          }
        }
      }, options);
    } catch (swapRenameErr) {
      if (!isRetryableFsLockError(swapRenameErr) && swapRenameErr?.code !== 'EXDEV') {
        safeUnlinkIfExists(tmpCopyPath);
        throw swapRenameErr;
      }
      await retryFsOperation(() => {
        copyFn(tmpCopyPath, destPath);
      }, options);
    } finally {
      safeUnlinkIfExists(tmpCopyPath);
    }
    safeUnlinkIfExists(srcPath);
    return { moved: true, method: 'copy' };
  }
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
 * verifies exact 64-char SHA-256 using crypto.timingSafeEqual (streaming + AV-lock retry),
 * and immediately deletes the downloaded file on missing checksums or mismatch.
 */
async function downloadAndVerifyUpdate(options = {}) {
  if (updaterState.downloading) {
    return { success: false, busy: true, error: 'An update download is already in progress.' };
  }
  const release = options.release || updaterState.availableUpdate;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const currentVersion = options.currentVersion || getCurrentAppVersion();

  if (!release || release.draft === true || release.prerelease === true) {
    return { success: false, error: 'No verified stable release selected for download.' };
  }
  const parsedVer = parseSemver(String(release.version || ''));
  if (!parsedVer || parsedVer.isPrerelease) {
    return { success: false, error: 'Release version is not a valid stable semver.' };
  }
  if (compareSemver(parsedVer.canonical, currentVersion) <= 0) {
    return { success: false, error: `Refused: release v${parsedVer.canonical} is not newer than installed v${currentVersion}.` };
  }
  if (!release.installerAsset || !ANY_SETUP_ASSET_REGEX.test(release.installerAsset.name || '')) {
    return { success: false, error: 'Release is missing a valid *Setup*x64*.exe installer asset.' };
  }
  if (!release.sumsAsset || !release.sumsAsset.url) {
    return { success: false, error: 'Release is missing SHA256SUMS.txt; unverified downloads are blocked.' };
  }
  if (!isAllowedReleaseUrl(release.installerAsset.url) || !isAllowedReleaseUrl(release.sumsAsset.url)) {
    return { success: false, error: 'Release asset URL rejected by HTTPS host allowlist.' };
  }

  const fileName = path.basename(String(release.installerAsset.name));
  const expectedX64Name = `SkullNeels-PC-Suite-Setup-${parsedVer.canonical}-x64.exe`;
  const expectedArm64Name = `SkullNeels-PC-Suite-Setup-${parsedVer.canonical}-arm64.exe`;
  if (!ANY_SETUP_ASSET_REGEX.test(fileName) || fileName.includes('..') || (fileName !== expectedX64Name && fileName !== expectedArm64Name)) {
    return { success: false, error: `Invalid installer asset filename "${fileName}" for release v${parsedVer.canonical}.` };
  }

  const canonicalStagingDir = getUpdatesStagingDir(options.userDataPath);
  let destDir = canonicalStagingDir;
  if (options.destDir) {
    const requested = path.resolve(options.destDir);
    const rel = path.relative(canonicalStagingDir, requested);
    if (rel && (rel.startsWith('..') || path.isAbsolute(rel))) {
      return { success: false, error: 'Refused: download destination must be inside the canonical updates staging directory.' };
    }
    destDir = requested;
  }
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  const maxDownloadBytes = Number(options.maxDownloadBytes) > 0 ? Number(options.maxDownloadBytes) : MAX_INSTALLER_BYTES;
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

    // 1. Fetch & parse SHA256SUMS.txt (Electron net proxy/cert-aware + exponential-backoff IPv4 retry)
    const sumsRes = await performAllowlistedHttpsRequestWithRetry(release.sumsAsset.url, {
      phase: 'download',
      timeoutMs: options.timeoutMs || REQUEST_TIMEOUT_MS,
      retries: Number.isInteger(options.retries) ? options.retries : 2,
      retryDelayMs: options.retryDelayMs,
      requestImpl: options.requestImpl,
      electronNetImpl: options.electronNetImpl,
      useElectronNet: options.useElectronNet,
      onRetry: (info) => {
        emitProgress({
          phase: 'retrying',
          percent: 0,
          fileName,
          attempt: info.attempt,
          maxAttempts: info.maxAttempts,
          retryInMs: info.retryInMs,
          message: `Retrying SHA256SUMS.txt check (attempt ${info.attempt + 1} of ${info.maxAttempts})...`
        });
      }
    });
    const expectedSha256 = parseSha256Sums(sumsRes.body, fileName);
    if (!expectedSha256 || !/^[0-9a-f]{64}$/.test(expectedSha256)) {
      safeUnlinkIfExists(partPath);
      safeUnlinkIfExists(finalPath);
      const errMsg = `SHA256SUMS.txt did not contain a valid 64-char SHA-256 digest for ${fileName}.`;
      updaterState.error = errMsg;
      updaterState.errorCategory = 'tampered';
      updaterState.errorHint = 'Release checksum file was missing an entry for this installer. Download directly from GitHub Releases.';
      emitProgress({ phase: 'error', percent: 0, error: errMsg, fileName });
      return { success: false, deleted: true, error: errMsg, errorCategory: 'tampered', errorHint: updaterState.errorHint };
    }

    // 1b. Reuse already-staged installer if on-disk SHA-256 already matches fresh SHA256SUMS.txt
    if (!options.forceRedownload && fs.existsSync(finalPath)) {
      let existingCheck = { valid: false };
      try {
        existingCheck = await verifyFileSha256StreamTimingSafe(finalPath, expectedSha256, {
          baseDelayMs: options.fsRetryDelayMs
        });
      } catch {
        existingCheck = { valid: false };
      }
      if (existingCheck.valid) {
        updaterState.downloadedFilePath = finalPath;
        updaterState.verifiedSha256 = expectedSha256;
        updaterState.verifiedVersion = release.version;
        updaterState.error = '';
        updaterState.errorCategory = '';
        updaterState.errorHint = '';
        updaterState.offlineFallback = false;
        emitProgress({
          phase: 'verified',
          percent: 100,
          fileName,
          filePath: finalPath,
          sha256: expectedSha256,
          cached: true
        });
        return {
          success: true,
          cached: true,
          filePath: finalPath,
          fileName,
          sha256: expectedSha256,
          version: release.version
        };
      }
      // Stale or corrupted cached installer on disk -> purge immediately before downloading
      safeUnlinkIfExists(finalPath);
    }

    // 2. Stream installer .exe over allowlisted HTTPS with 30s data-inactivity timeout + exponential backoff retries
    emitProgress({ phase: 'downloading', percent: 0, receivedBytes: 0, totalBytes: release.installerAsset.size || 0, fileName });

    await performAllowlistedHttpsRequestWithRetry(release.installerAsset.url, {
      phase: 'download',
      timeoutMs: options.downloadTimeoutMs || DOWNLOAD_INACTIVITY_TIMEOUT_MS,
      retries: Number.isInteger(options.retries) ? options.retries : 3,
      retryDelayMs: options.retryDelayMs,
      onRetry: (info) => {
        emitProgress({
          phase: 'retrying',
          percent: 0,
          fileName,
          attempt: info.attempt,
          maxAttempts: info.maxAttempts,
          retryInMs: info.retryInMs,
          message: `Connection interrupted — retrying download (attempt ${info.attempt + 1} of ${info.maxAttempts}) via IPv4 fallback...`
        });
      },
      onBeforeRetry: () => safeUnlinkIfExists(partPath),
      requestImpl: options.requestImpl,
      electronNetImpl: options.electronNetImpl,
      useElectronNet: options.useElectronNet,
      onResponseStream: (res) => new Promise((resolve, reject) => {
        const headerTotal = Number(res.headers?.['content-length']) || Number(release.installerAsset.size) || 0;
        if (headerTotal > maxDownloadBytes) {
          return reject(new Error(`Installer exceeded safety size limit (${Math.round(maxDownloadBytes / (1024 * 1024))} MB).`));
        }
        let receivedBytes = 0;
        let lastEmitAt = 0;
        safeUnlinkIfExists(partPath);
        const ws = fs.createWriteStream(partPath, { flags: 'wx', mode: 0o600 });

        const cleanupAndReject = (err) => {
          try { ws.destroy(); } catch {}
          safeUnlinkIfExists(partPath);
          reject(err);
        };

        res.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          receivedBytes += buf.length;
          if (receivedBytes > maxDownloadBytes) {
            try { res.destroy?.(); } catch {}
            cleanupAndReject(new Error(`Installer exceeded safety size limit (${Math.round(maxDownloadBytes / (1024 * 1024))} MB).`));
            return;
          }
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

    // 3. Verify SHA-256 via streaming crypto.timingSafeEqual (tolerates transient Windows Defender scan locks)
    emitProgress({ phase: 'verifying', percent: 99, fileName });
    const verifyRes = await verifyFileSha256StreamTimingSafe(partPath, expectedSha256, {
      baseDelayMs: options.fsRetryDelayMs
    });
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

    // 4. Atomically finalize .part -> .exe with AV-lock retry + copy fallback
    await safeMoveFileWithRetry(partPath, finalPath, {
      baseDelayMs: options.fsRetryDelayMs
    });

    updaterState.downloadedFilePath = finalPath;
    updaterState.verifiedSha256 = expectedSha256;
    updaterState.verifiedVersion = release.version;
    updaterState.error = '';
    updaterState.errorCategory = '';
    updaterState.errorHint = '';
    updaterState.offlineFallback = false;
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
    const classified = classifyUpdaterError(err, 'download');
    updaterState.error = classified.message;
    updaterState.errorCategory = classified.category;
    updaterState.errorHint = classified.hint;
    updaterState.offlineFallback = classified.category === 'offline';
    emitProgress({ phase: 'error', percent: 0, error: classified.message, errorCategory: classified.category, errorHint: classified.hint, fileName });
    return {
      success: false,
      deleted: true,
      error: classified.message,
      errorCategory: classified.category,
      errorHint: classified.hint,
      offlineFallback: classified.category === 'offline',
      retryable: classified.retryable
    };
  } finally {
    updaterState.downloading = false;
  }
}

function getHandoffLogPath(userDataPath) {
  return path.join(getUpdatesStagingDir(userDataPath), 'last_install_handoff.json');
}

function readLastInstallHandoff(userDataPath) {
  try {
    const logPath = path.join(appPaths.getCanonicalUserDataDir(userDataPath), 'updates', 'last_install_handoff.json');
    if (!fs.existsSync(logPath)) return null;
    const raw = JSON.parse(fs.readFileSync(logPath, 'utf8'));
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : null;
  } catch {
    return null;
  }
}

function clearLastInstallHandoff(userDataPath) {
  try {
    const logPath = path.join(appPaths.getCanonicalUserDataDir(userDataPath), 'updates', 'last_install_handoff.json');
    return safeUnlinkIfExists(logPath);
  } catch {
    return false;
  }
}

function buildDecoupledLaunchCommand(verifiedPath, pid = process.pid, options = {}) {
  const escapedPath = escapePsSingle(verifiedPath || '');
  const numericPid = Number(pid);
  const safePid = Number.isInteger(numericPid) && numericPid > 0 ? numericPid : process.pid;
  const mode = options.mode === 'interactive' ? 'interactive' : 'silent';
  const rawRelaunch = typeof options.relaunchExePath === 'string' && options.relaunchExePath.trim()
    ? options.relaunchExePath.trim()
    : '';
  const isRealSuiteExe = rawRelaunch && !/[\\/]electron\.exe$/i.test(rawRelaunch);
  const escapedRelaunch = isRealSuiteExe ? escapePsSingle(rawRelaunch) : '';
  const defaultLogPath = verifiedPath ? path.join(path.dirname(String(verifiedPath)), 'last_install_handoff.json') : '';
  const handoffLogPath = typeof options.handoffLogPath === 'string' && options.handoffLogPath.trim()
    ? options.handoffLogPath.trim()
    : defaultLogPath;
  const escapedLogPath = escapePsSingle(handoffLogPath || '');
  const rawExpectedSha = typeof options.expectedSha256 === 'string' ? options.expectedSha256.trim().toLowerCase() : '';
  const safeExpectedSha = /^[0-9a-f]{64}$/.test(rawExpectedSha) ? rawExpectedSha : '';

  const candidateExprs = [
    ...(escapedRelaunch ? [`'${escapedRelaunch}'`] : []),
    '(Join-Path $env:ProgramFiles "SkullNeel\'s PC Suite\\SkullNeel\'s PC Suite.exe")',
    '(Join-Path $env:ProgramFiles "skullneels-pc-suite\\SkullNeel\'s PC Suite.exe")',
    '(Join-Path $env:LOCALAPPDATA "Programs\\SkullNeel\'s PC Suite\\SkullNeel\'s PC Suite.exe")',
    '(Join-Path $env:LOCALAPPDATA "Programs\\skullneels-pc-suite\\SkullNeel\'s PC Suite.exe")',
    '$regExe'
  ];

  // Wait for primary PID AND all lingering Electron child/helper processes so NSIS never hits a file lock,
  // re-verify ReparsePoint absence and full 64-char SHA-256 immediately before Start-Process (TOCTOU fix),
  // avoid redundant -Verb RunAs when already Administrator (prevents hidden-session ShellExecute failures),
  // automatically fall back to visible interactive NSIS if silent /S fails (unless user cancelled UAC),
  // write diagnostic JSON to updates/last_install_handoff.json, and always relaunch visibly with --show-window.
  const toctouCheckSnippet = safeExpectedSha
    ? [
        "$toctouOk = $false; $errMsg = ''; $errHResult = 0; $errNative = 0",
        `try { $it = Get-Item -LiteralPath '${escapedPath}' -Force -ErrorAction Stop; if ($it.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { $errMsg = 'Refused: installer is a reparse point.'; } else { $h = (Get-FileHash -LiteralPath '${escapedPath}' -Algorithm SHA256 -ErrorAction Stop).Hash.ToLowerInvariant(); if ($h -ne '${safeExpectedSha}') { $errMsg = 'Refused: installer SHA-256 mismatch before launch.'; try { Remove-Item -LiteralPath '${escapedPath}' -Force -ErrorAction SilentlyContinue } catch {} } else { $toctouOk = $true } } } catch { $errMsg = $_.Exception.Message }`
      ]
    : [
        "$toctouOk = $true; $errMsg = ''; $errHResult = 0; $errNative = 0",
        `try { $it = Get-Item -LiteralPath '${escapedPath}' -Force -ErrorAction Stop; if ($it.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { $errMsg = 'Refused: installer is a reparse point.'; $toctouOk = $false } } catch { $errMsg = $_.Exception.Message; $toctouOk = $false }`
      ];

  const launchSnippet = mode === 'interactive'
    ? [
        "$p = $null; $fallbackUsed = $false",
        ...toctouCheckSnippet,
        "if ($toctouOk) {",
        `  if ($isAdmin) { try { $p = Start-Process -FilePath '${escapedPath}' -WindowStyle Normal -PassThru -Wait } catch { $errMsg = $_.Exception.Message; $errHResult = $_.Exception.HResult; $errNative = try { [int]$_.Exception.NativeErrorCode } catch { 0 }; $p = $null } } else { try { $p = Start-Process -FilePath '${escapedPath}' -Verb RunAs -WindowStyle Normal -PassThru -Wait } catch { $errMsg = $_.Exception.Message; $errHResult = $_.Exception.HResult; $errNative = try { [int]$_.Exception.NativeErrorCode } catch { 0 }; $p = $null } }`,
        "}"
      ]
    : [
        "$p = $null; $fallbackUsed = $false",
        ...toctouCheckSnippet,
        "if ($toctouOk) {",
        `  if ($isAdmin) { try { $p = Start-Process -FilePath '${escapedPath}' -ArgumentList '/S' -PassThru -Wait } catch { $errMsg = $_.Exception.Message; $errHResult = $_.Exception.HResult; $errNative = try { [int]$_.Exception.NativeErrorCode } catch { 0 }; $p = $null } } else { try { $p = Start-Process -FilePath '${escapedPath}' -ArgumentList '/S' -Verb RunAs -PassThru -Wait } catch { $errMsg = $_.Exception.Message; $errHResult = $_.Exception.HResult; $errNative = try { [int]$_.Exception.NativeErrorCode } catch { 0 }; $p = $null } }`,
        "  $uacCancelled = ($errNative -eq 1223 -or $errHResult -eq -2147023673 -or $errMsg -match 'canceled by the user|cancelled by the user|\\b1223\\b|0x800704C7')",
        "  if ((-not $p -or $p.ExitCode -ne 0) -and -not $uacCancelled) {",
        "    $fallbackUsed = $true",
        `    if ($isAdmin) { try { $p = Start-Process -FilePath '${escapedPath}' -WindowStyle Normal -PassThru -Wait } catch { $errMsg = $_.Exception.Message; $errHResult = $_.Exception.HResult; $errNative = try { [int]$_.Exception.NativeErrorCode } catch { 0 }; $p = $null } } else { try { $p = Start-Process -FilePath '${escapedPath}' -Verb RunAs -WindowStyle Normal -PassThru -Wait } catch { $errMsg = $_.Exception.Message; $errHResult = $_.Exception.HResult; $errNative = try { [int]$_.Exception.NativeErrorCode } catch { 0 }; $p = $null } }`,
        "  }",
        "}"
      ];

  const logWriteSnippet = escapedLogPath
    ? `$rec = @{ startedAt = $startedAt; finishedAt = (Get-Date).ToString('o'); mode = '${mode}'; isAdmin = $isAdmin; exitCode = $exitCode; fallbackUsed = $fallbackUsed; error = $errMsg; relaunchedExe = [string]$exe } | ConvertTo-Json -Compress; try { [System.IO.File]::WriteAllText('${escapedLogPath}', $rec) } catch {}`
    : '';

  const psScript = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$startedAt = (Get-Date).ToString('o')",
    `Wait-Process -Id ${safePid} -Timeout 12 -ErrorAction SilentlyContinue`,
    'Start-Sleep -Milliseconds 600',
    "$waitEnd = (Get-Date).AddSeconds(12); while ((Get-Date) -lt $waitEnd) { $rem = @(Get-Process -Name \"SkullNeel's PC Suite\", 'sn_telemetry' -ErrorAction SilentlyContinue); if ($rem.Count -eq 0) { break }; Start-Sleep -Milliseconds 250 }",
    'Start-Sleep -Milliseconds 600',
    '$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
    ...launchSnippet,
    '$exitCode = if ($p) { [int]$p.ExitCode } else { -1 }',
    "$regExe = $null; foreach ($rk in @('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')) { $loc = (Get-ItemProperty $rk -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '*SkullNeel*' -and $_.InstallLocation } | Select-Object -First 1 -ExpandProperty InstallLocation); if ($loc) { $cand = Join-Path $loc \"SkullNeel's PC Suite.exe\"; if (Test-Path $cand) { $regExe = $cand; break } } }",
    `$exe = @(${candidateExprs.join(', ')}) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1`,
    ...(logWriteSnippet ? [logWriteSnippet] : []),
    'if ($p -and $p.ExitCode -eq 0) {',
    "  if ($exe) { Start-Process -FilePath $exe -ArgumentList '--show-window', '--post-update' -WindowStyle Normal }",
    '} elseif ($exe) {',
    "  Start-Process -FilePath $exe -ArgumentList '--show-window' -WindowStyle Normal",
    '}'
  ].join('; ');
  const encodedCommand = Buffer.from(psScript, 'utf16le').toString('base64');
  const winDir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
  const fullPsPath = path.join(winDir, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const psExecutable = fs.existsSync(fullPsPath) ? fullPsPath : 'powershell.exe';
  // NOTE: On Windows, spawning powershell.exe directly with detached:true sets DETACHED_PROCESS,
  // which causes Windows PowerShell 5.1 -EncodedCommand to exit 0 immediately without executing.
  // Wrap via cmd.exe /d /s /c with strictly base64 [A-Za-z0-9+/=] payload so the hidden handoff survives parent exit.
  const psCmdLine = `${psExecutable} -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${encodedCommand}`;

  return {
    executable: 'cmd.exe',
    args: ['/d', '/s', '/c', psCmdLine],
    spawnOptions: {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    },
    mode,
    handoffLogPath,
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
  const targetBaseName = path.basename(target);
  if (!ANY_SETUP_ASSET_REGEX.test(targetBaseName)) {
    return { success: false, error: 'Refused: invalid installer filename.' };
  }
  const verifiedVersion = options.expectedVersion || updaterState.verifiedVersion || '';
  if (verifiedVersion) {
    const parsedVer = parseSemver(String(verifiedVersion));
    const currentVersion = options.currentVersion || getCurrentAppVersion();
    if (!parsedVer || parsedVer.isPrerelease || compareSemver(parsedVer.canonical, currentVersion) <= 0) {
      return { success: false, error: `Refused: installer version v${verifiedVersion} is not newer than installed v${currentVersion}.` };
    }
    const expectedX64Name = `SkullNeels-PC-Suite-Setup-${parsedVer.canonical}-x64.exe`;
    const expectedArm64Name = `SkullNeels-PC-Suite-Setup-${parsedVer.canonical}-arm64.exe`;
    if (targetBaseName !== expectedX64Name && targetBaseName !== expectedArm64Name) {
      return { success: false, error: `Refused: installer filename "${targetBaseName}" does not match expected release v${parsedVer.canonical}.` };
    }
  }
  if (!expectedSha256 || !/^[0-9a-f]{64}$/.test(expectedSha256)) {
    return { success: false, error: 'Refused: missing verified 64-char SHA-256 digest.' };
  }
  if (!fs.existsSync(target)) {
    updaterState.downloadedFilePath = '';
    updaterState.verifiedSha256 = '';
    return { success: false, error: 'Refused: verified installer file does not exist on disk.' };
  }

  let verifyRes;
  try {
    verifyRes = await verifyFileSha256StreamTimingSafe(target, expectedSha256, {
      baseDelayMs: options.fsRetryDelayMs
    });
  } catch (err) {
    return {
      success: false,
      error: formatUserFriendlyUpdaterError(err, 'download')
    };
  }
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
    relaunchExePath: options.relaunchExePath,
    mode: options.mode === 'interactive' ? 'interactive' : 'silent',
    handoffLogPath: options.handoffLogPath,
    expectedSha256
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
        mode: cmd.mode,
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
      userDataPath: options.userDataPath,
      releaseUrl: options.releaseUrl,
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      retryDelayMs: options.retryDelayMs,
      requestImpl: options.requestImpl,
      electronNetImpl: options.electronNetImpl,
      useElectronNet: options.useElectronNet
    });

    if (!checkRes || !checkRes.success) {
      return {
        success: false,
        offlineFallback: Boolean(checkRes?.offlineFallback),
        errorCategory: checkRes?.errorCategory || '',
        errorHint: checkRes?.errorHint || '',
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
    currentVersion,
    userDataPath: options.userDataPath,
    destDir: options.destDir,
    timeoutMs: options.timeoutMs,
    downloadTimeoutMs: options.downloadTimeoutMs,
    retries: options.retries,
    retryDelayMs: options.retryDelayMs,
    fsRetryDelayMs: options.fsRetryDelayMs,
    requestImpl: options.requestImpl,
    electronNetImpl: options.electronNetImpl,
    useElectronNet: options.useElectronNet,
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
      sha256: dlRes.sha256,
      message: 'Keeping Suite visible while opening the verified Setup wizard. The Suite will automatically reopen with release changelogs once installation completes.'
    });
  } catch {}

  // Default to visible interactive Setup wizard so the installer is never hidden silently
  const resolvedMode = options.mode === 'silent' ? 'silent' : 'interactive';
  const launchRes = await launchVerifiedInstaller(dlRes.filePath, {
    expectedPath: dlRes.filePath,
    expectedSha256: dlRes.sha256,
    expectedVersion: targetRelease.version,
    currentVersion,
    pid: options.pid || process.pid,
    relaunchExePath: options.relaunchExePath,
    mode: resolvedMode,
    handoffLogPath: options.handoffLogPath,
    fsRetryDelayMs: options.fsRetryDelayMs,
    spawnFn: options.spawnFn,
    openInstallerFn: options.openInstallerFn
  });

  if (!launchRes || !launchRes.success) {
    return {
      success: false,
      filePath: dlRes.filePath,
      sha256: dlRes.sha256,
      version: targetRelease.version,
      error: launchRes?.error || 'Failed to launch verified installer.'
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
    } else if (forcePostUpdate) {
      // Explicit --post-update relaunch or pendingPostUpdateVersion match always displays current changelog
      const curEntry = allReleases.find(r => normalizeVersionString(r?.version) === curVer);
      if (curEntry) matchedReleases = [curEntry];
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
  const seenChanges = new Set();
  const seenFixes = new Set();
  for (const rel of matchedReleases) {
    if (Array.isArray(rel.changes)) {
      for (const item of rel.changes) {
        const clean = String(item || '').trim();
        if (clean && !seenChanges.has(clean)) {
          seenChanges.add(clean);
          changes.push(clean);
        }
      }
    }
    if (Array.isArray(rel.fixes)) {
      for (const item of rel.fixes) {
        const clean = String(item || '').trim();
        if (clean && !seenFixes.has(clean)) {
          seenFixes.add(clean);
          fixes.push(clean);
        }
      }
    }
  }

  const parsedCur = parseSemver(curVer);
  const parsedPrev = prevVer ? parseSemver(prevVer) : null;
  const isMajorUpgrade = Boolean(parsedCur && parsedPrev && parsedCur.major > parsedPrev.major);

  return {
    shouldShow,
    currentVersion: curVer,
    previousVersion: prevVer || null,
    isMajorUpgrade,
    upgradedReleaseCount: matchedReleases.length,
    releases: matchedReleases,
    changes,
    fixes
  };
}

/**
 * Pure decision helper: determines whether the main cockpit window MUST open
 * visibly and stay open on startup (overriding startMinimized and --tray)
 * whenever the app was just updated or has an undismissed post-update changelog.
 */
function shouldForceShowMainWindowOnLaunch({
  forceShow = false,
  argv = [],
  traySettings = {},
  currentVersion = getCurrentAppVersion(),
  settingsExisted = false,
  isSmokeTest = false,
  changelogData = null
} = {}) {
  const args = Array.isArray(argv) ? argv : [];
  const hasShowWindowArg = args.includes('--show-window') || args.includes('--post-update');
  const pendingVer = normalizeVersionString(traySettings?.pendingPostUpdateVersion || '');
  const curVer = normalizeVersionString(currentVersion);
  const hasPendingTargetMatch = Boolean(pendingVer && curVer && compareSemver(curVer, pendingVer) >= 0);

  const postUpdate = getPostUpdateChangelog({
    currentVersion,
    lastSeenAppVersion: traySettings?.lastSeenAppVersion || '',
    settingsExisted,
    changelogData,
    forcePostUpdate: args.includes('--post-update') || hasPendingTargetMatch
  });

  const shouldForceVisible = Boolean(
    forceShow ||
    isSmokeTest ||
    hasShowWindowArg ||
    postUpdate.shouldShow
  );

  const openedAsTray = !shouldForceVisible && (
    args.includes('--tray') ||
    (Boolean(traySettings?.startMinimized) && !args.includes('--as-admin'))
  );

  return {
    shouldShow: shouldForceVisible || !openedAsTray,
    shouldFocus: Boolean(hasShowWindowArg || postUpdate.shouldShow),
    openedAsTray,
    hasPendingPostUpdate: Boolean(postUpdate.shouldShow),
    postUpdate
  };
}

/**
 * System tray visibility safeguard:
 * Prevents the app from hiding to the system tray or hibernating while an update
 * download, verification, or installer handoff is active (or while a post-update
 * release changelog launch is pending).
 */
function evaluateTrayVisibilitySafeguard({
  state = updaterState,
  installingHandoff = false,
  postUpdatePending = false,
  action = 'hide'
} = {}) {
  const isDownloading = Boolean(state?.downloading);
  const isInstalling = Boolean(installingHandoff || state?.downloadProgress?.phase === 'installing');

  if (isInstalling) {
    return {
      allowHideToTray: false,
      allowHibernate: false,
      forceShowWindow: true,
      reason: 'update_install_in_progress',
      userMessage: 'Update installation is starting — keeping SkullNeel\'s PC Suite visible on screen until Setup launches.'
    };
  }

  if (isDownloading) {
    return {
      allowHideToTray: false,
      allowHibernate: false,
      forceShowWindow: true,
      reason: 'update_download_in_progress',
      userMessage: 'Update download and SHA-256 verification are in progress — keeping the Suite visible on screen.'
    };
  }

  if (postUpdatePending && (action === 'startup' || action === 'hibernate')) {
    return {
      allowHideToTray: false,
      allowHibernate: false,
      forceShowWindow: true,
      reason: 'post_update_changelog_pending',
      userMessage: 'New version installed — keeping SkullNeel\'s PC Suite visible with the release changelog.'
    };
  }

  return {
    allowHideToTray: true,
    allowHibernate: true,
    forceShowWindow: false,
    reason: 'allowed',
    userMessage: ''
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
  const { lastRawPayload: _omitPayload, ...publicState } = updaterState;
  return {
    ...publicState,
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
    lastSuccessCheckedAt: '',
    lastEtag: '',
    lastRawPayload: null,
    error: '',
    errorCategory: '',
    errorHint: '',
    offlineFallback: false
  };
}

module.exports = {
  REPO_SLUG,
  RELEASES_LATEST_URL,
  RELEASES_WEB_LATEST_URL,
  ALLOWED_RELEASE_HOSTS,
  REQUEST_TIMEOUT_MS,
  DOWNLOAD_TIMEOUT_MS,
  DOWNLOAD_INACTIVITY_TIMEOUT_MS,
  MAX_INSTALLER_BYTES,
  RETRY_BACKOFF_MS,
  METADATA_CACHE_TTL_MS,
  WEEKLY_CHECK_INTERVAL_MS,
  SETUP_ASSET_REGEX,
  SETUP_ASSET_ARM64_REGEX,
  ANY_SETUP_ASSET_REGEX,
  UNSTABLE_TAG_REGEX,
  UNSTABLE_TITLE_REGEX,
  LEGACY_COMPATIBLE_VERSIONS,
  COMPATIBLE_UPGRADE_BASELINES,
  getCurrentAppVersion,
  parseSemver,
  normalizeVersionString,
  compareSemver,
  isAllowedReleaseUrl,
  isTlsCertError,
  isTransientNetworkError,
  classifyUpdaterError,
  formatUserFriendlyUpdaterError,
  isRetryableFsLockError,
  retryFsOperation,
  isCachedReleaseFresh,
  performElectronNetRequest,
  performAllowlistedHttpsRequestWithRetry,
  parseSha256Sums,
  parseReleaseNotes,
  selectReleaseAssets,
  validateStableReleasePayload,
  validateReleaseBackwardCompatibility,
  resolveLatestReleaseViaWebRedirect,
  getReleaseCachePath,
  readCachedReleaseMetadata,
  writeCachedReleaseMetadata,
  tryResolveOfflineFallback,
  checkForStableUpdate,
  verifyFileSha256StreamTimingSafe,
  safeMoveFileWithRetry,
  getUpdatesStagingDir,
  getHandoffLogPath,
  readLastInstallHandoff,
  clearLastInstallHandoff,
  cleanupStaleUpdateInstallers,
  buildDecoupledLaunchCommand,
  downloadAndVerifyUpdate,
  launchVerifiedInstaller,
  performOneClickUpdate,
  createUpdateNotifier,
  readBundledChangelog,
  getPostUpdateChangelog,
  shouldForceShowMainWindowOnLaunch,
  evaluateTrayVisibilitySafeguard,
  shouldRunWeeklyCheck,
  getUpdaterState,
  resetUpdaterStateForTests
};
