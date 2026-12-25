const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { performance } = require('perf_hooks');
const { safeStr, isPrivateOrRestrictedHost } = require('./system-info');
const appPaths = require('./app-paths');

let activeRunState = null;

const CLOUDFLARE_PROVIDER = {
  id: 'cloudflare',
  providerId: 'cloudflare',
  name: 'Cloudflare Anycast Edge',
  host: 'speed.cloudflare.com',
  metaUrl: 'https://speed.cloudflare.com/meta',
  pingUrl: 'https://speed.cloudflare.com/__down?bytes=0',
  downloadUrl: 'https://speed.cloudflare.com/__down?bytes=25000000',
  uploadUrl: 'https://speed.cloudflare.com/__up',
  headers: {
    Origin: 'https://speed.cloudflare.com',
    Referer: 'https://speed.cloudflare.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  }
};

const LIBRESPEED_FALLBACK_POOL = [
  {
    id: 'ls-fra-clouvider',
    providerId: 'librespeed',
    name: 'LibreSpeed — Frankfurt, DE (Clouvider)',
    city: 'Frankfurt',
    country: 'DE',
    host: 'fra.speedtest.clouvider.net',
    baseUrl: 'https://fra.speedtest.clouvider.net/backend',
    pingUrl: 'https://fra.speedtest.clouvider.net/backend/empty.php',
    downloadUrl: 'https://fra.speedtest.clouvider.net/backend/garbage.php?ckSize=25',
    uploadUrl: 'https://fra.speedtest.clouvider.net/backend/empty.php',
    getIpUrl: 'https://fra.speedtest.clouvider.net/backend/getIP.php'
  },
  {
    id: 'ls-lon-clouvider',
    providerId: 'librespeed',
    name: 'LibreSpeed — London, UK (Clouvider)',
    city: 'London',
    country: 'UK',
    host: 'lon.speedtest.clouvider.net',
    baseUrl: 'https://lon.speedtest.clouvider.net/backend',
    pingUrl: 'https://lon.speedtest.clouvider.net/backend/empty.php',
    downloadUrl: 'https://lon.speedtest.clouvider.net/backend/garbage.php?ckSize=25',
    uploadUrl: 'https://lon.speedtest.clouvider.net/backend/empty.php',
    getIpUrl: 'https://lon.speedtest.clouvider.net/backend/getIP.php'
  },
  {
    id: 'ls-ams-clouvider',
    providerId: 'librespeed',
    name: 'LibreSpeed — Amsterdam, NL (Clouvider)',
    city: 'Amsterdam',
    country: 'NL',
    host: 'ams.speedtest.clouvider.net',
    baseUrl: 'https://ams.speedtest.clouvider.net/backend',
    pingUrl: 'https://ams.speedtest.clouvider.net/backend/empty.php',
    downloadUrl: 'https://ams.speedtest.clouvider.net/backend/garbage.php?ckSize=25',
    uploadUrl: 'https://ams.speedtest.clouvider.net/backend/empty.php',
    getIpUrl: 'https://ams.speedtest.clouvider.net/backend/getIP.php'
  },
  {
    id: 'ls-nyc-clouvider',
    providerId: 'librespeed',
    name: 'LibreSpeed — New York, US (Clouvider)',
    city: 'New York',
    country: 'US',
    host: 'nyc.speedtest.clouvider.net',
    baseUrl: 'https://nyc.speedtest.clouvider.net/backend',
    pingUrl: 'https://nyc.speedtest.clouvider.net/backend/empty.php',
    downloadUrl: 'https://nyc.speedtest.clouvider.net/backend/garbage.php?ckSize=25',
    uploadUrl: 'https://nyc.speedtest.clouvider.net/backend/empty.php',
    getIpUrl: 'https://nyc.speedtest.clouvider.net/backend/getIP.php'
  },
  {
    id: 'ls-la-clouvider',
    providerId: 'librespeed',
    name: 'LibreSpeed — Los Angeles, US (Clouvider)',
    city: 'Los Angeles',
    country: 'US',
    host: 'la.speedtest.clouvider.net',
    baseUrl: 'https://la.speedtest.clouvider.net/backend',
    pingUrl: 'https://la.speedtest.clouvider.net/backend/empty.php',
    downloadUrl: 'https://la.speedtest.clouvider.net/backend/garbage.php?ckSize=25',
    uploadUrl: 'https://la.speedtest.clouvider.net/backend/empty.php',
    getIpUrl: 'https://la.speedtest.clouvider.net/backend/getIP.php'
  },
  {
    id: 'ls-tok-a573',
    providerId: 'librespeed',
    name: 'LibreSpeed — Tokyo, JP (A573)',
    city: 'Tokyo',
    country: 'JP',
    host: 'librespeed.a573.net',
    baseUrl: 'https://librespeed.a573.net',
    pingUrl: 'https://librespeed.a573.net/backend/empty.php',
    downloadUrl: 'https://librespeed.a573.net/backend/garbage.php?ckSize=25',
    uploadUrl: 'https://librespeed.a573.net/backend/empty.php',
    getIpUrl: 'https://librespeed.a573.net/backend/getIP.php'
  }
];

const { readPackageVersionSafe, writeJsonAtomicSync, readJsonResilientSync } = require('./engine-utils');
const DEFAULT_HEADERS = {
  'User-Agent': `SkullNeelsPCSuite/${readPackageVersionSafe()} (Windows NT 10.0; Win64; x64)`,
  'Cache-Control': 'no-store'
};

function getSpeedtestProviders() {
  return {
    primary: {
      id: CLOUDFLARE_PROVIDER.id,
      name: CLOUDFLARE_PROVIDER.name,
      host: CLOUDFLARE_PROVIDER.host
    },
    librespeedPool: LIBRESPEED_FALLBACK_POOL.map(ep => ({
      id: ep.id,
      providerId: ep.providerId,
      name: ep.name,
      city: ep.city,
      country: ep.country,
      host: ep.host
    }))
  };
}

function validateCustomSpeedtestEndpoint(rawUrl, options = {}) {
  const { allowLocalLan = false, allowTestHttp = false } = options;
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Custom endpoint URL is empty.' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL syntax. Example: https://speed.example.com' };
  }
  const allowedProtocols = allowTestHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return { valid: false, error: 'Custom speedtest endpoint must use HTTPS (https://).' };
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return { valid: false, error: 'Invalid endpoint host or embedded credentials are not allowed.' };
  }
  if (isPrivateOrRestrictedHost(parsed.hostname, { allowLocalLan })) {
    return {
      valid: false,
      error: allowLocalLan
        ? 'Restricted or link-local endpoint host is not allowed.'
        : 'Private, loopback, and link-local hosts are blocked unless Local LAN opt-in is enabled.'
    };
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const normalizedUrl = `${parsed.origin}${cleanPath}`;
  return {
    valid: true,
    normalizedUrl,
    origin: parsed.origin,
    host: parsed.hostname
  };
}

function isFailoverEligible(errOrStatus) {
  if (typeof errOrStatus === 'number') {
    return errOrStatus === 403 || errOrStatus === 429 || (errOrStatus >= 500 && errOrStatus <= 599);
  }
  if (!errOrStatus) return false;
  const sc = Number(errOrStatus.statusCode);
  if (sc === 403 || sc === 429 || (sc >= 500 && sc <= 599)) return true;
  const code = String(errOrStatus.code || '').toUpperCase();
  if (['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE'].includes(code)) {
    return true;
  }
  return /timed?\s*out|abort|network|socket/i.test(String(errOrStatus.message || ''));
}

function resolveHistoryPath(userDataPath) {
  return appPaths.getCanonicalFilePath('speedtest_history.json', userDataPath);
}

function getSpeedtestHistory(userDataPath) {
  try {
    const file = resolveHistoryPath(userDataPath);
    const data = readJsonResilientSync(file, []);
    return Array.isArray(data) ? data.filter(x => x && typeof x === 'object') : [];
  } catch {}
  return [];
}

function saveSpeedtestHistoryEntry(entry, userDataPath) {
  if (!entry || typeof entry !== 'object') return getSpeedtestHistory(userDataPath);
  try {
    const list = getSpeedtestHistory(userDataPath);
    const next = [entry, ...list].slice(0, 25);
    writeJsonAtomicSync(resolveHistoryPath(userDataPath), next);
    return next;
  } catch {
    return [];
  }
}

function clearSpeedtestHistory(userDataPath) {
  try {
    writeJsonAtomicSync(resolveHistoryPath(userDataPath), []);
    return true;
  } catch {
    return false;
  }
}

function quantizeBytesPerSec(bytesPerSec) {
  const n = Number(bytesPerSec);
  const bps = Number.isFinite(n) && n > 0 ? n : 0;
  // Snap rates >= 0.4 Mbps to exact 0.01 MBps (10,000 B/s) steps so Mbps, MBps, and GBps always match mathematically
  return bps >= 50000 ? Math.round(bps / 10000) * 10000 : Math.round(bps);
}

function convertBpsUnits(bytesPerSec) {
  const canonical = quantizeBytesPerSec(bytesPerSec);
  const mbps = (canonical * 8) / 1e6;
  const MBps = canonical / 1e6;
  const GBps = canonical / 1e9;
  return {
    bps: canonical,
    mbps: Number(mbps.toFixed(2)),
    MBps: Number(MBps.toFixed(2)),
    GBps: Number(GBps.toFixed(5))
  };
}

function computeStreamStats(samplesBps, steadyAvgBps) {
  const valid = (samplesBps || []).filter(v => Number.isFinite(v) && v > 0);
  const steadySlice = valid.length >= 6 ? valid.slice(Math.floor(valid.length * 0.2)) : valid;
  const rawPeak = valid.length ? Math.max(...valid) : steadyAvgBps;
  const rawMin = steadySlice.length ? Math.min(...steadySlice) : steadyAvgBps;
  return {
    avgBps: quantizeBytesPerSec(steadyAvgBps),
    peakBps: quantizeBytesPerSec(Math.max(rawPeak, steadyAvgBps || 0)),
    minBps: quantizeBytesPerSec(rawMin)
  };
}

function median(values) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function calculateJitter(values) {
  if (!values || values.length < 2) return 0;
  let diffs = 0;
  for (let i = 1; i < values.length; i++) {
    diffs += Math.abs(values[i] - values[i - 1]);
  }
  return diffs / (values.length - 1);
}

function fetchJson(url, headers = DEFAULT_HEADERS, agent, timeoutMs = 5000, extraOpts = {}, transport = https, runState = null) {
  const MAX_JSON_BYTES = 256 * 1024;
  return new Promise((resolve, reject) => {
    let settled = false;
    const req = transport.get(url, {
      agent,
      timeout: timeoutMs,
      ...extraOpts,
      headers: {
        ...headers,
        Accept: 'application/json'
      }
    }, (res) => {
      const sc = res.statusCode || 0;
      if (sc < 200 || sc >= 300) {
        res.resume();
        if (!settled) {
          settled = true;
          if (runState) runState.activeReqs.delete(req);
          reject(Object.assign(new Error(`HTTP ${sc}`), { statusCode: sc, headers: res.headers }));
        }
        return;
      }
      let body = '';
      let bytes = 0;
      res.on('data', c => {
        bytes += c.length;
        if (bytes > MAX_JSON_BYTES) {
          req.destroy(new Error('JSON response exceeded safety cap'));
          return;
        }
        body += c;
      });
      res.on('end', () => {
        if (settled) return;
        settled = true;
        if (runState) runState.activeReqs.delete(req);
        try {
          resolve({ json: JSON.parse(body), headers: res.headers });
        } catch (err) {
          reject(err);
        }
      });
      res.on('error', (err) => {
        if (!settled) {
          settled = true;
          if (runState) runState.activeReqs.delete(req);
          reject(err);
        }
      });
    });
    if (runState) runState.activeReqs.add(req);
    req.setTimeout?.(timeoutMs, () => {
      if (!settled) {
        req.destroy(Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' }));
      }
    });
    req.on('timeout', () => {
      if (!settled) {
        req.destroy(Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' }));
      }
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        if (runState) runState.activeReqs.delete(req);
        reject(err);
      }
    });
  });
}

function singlePingSample(pingUrl, headers = DEFAULT_HEADERS, agent, timeoutMs = 3000, extraOpts = {}, transport = https, runState = null) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const t0 = performance.now();
    const req = transport.get(pingUrl, {
      agent,
      timeout: timeoutMs,
      ...extraOpts,
      headers: {
        ...headers,
        'Cache-Control': 'no-store'
      }
    }, (res) => {
      res.resume();
      res.on('end', () => {
        if (settled) return;
        settled = true;
        if (runState) runState.activeReqs.delete(req);
        const sc = res.statusCode || 0;
        if (sc < 200 || sc >= 300) {
          return reject(Object.assign(new Error(`HTTP ${sc}`), { statusCode: sc, headers: res.headers }));
        }
        resolve({ rttMs: Math.max(0.5, performance.now() - t0), headers: res.headers });
      });
      res.on('error', (err) => {
        if (!settled) {
          settled = true;
          if (runState) runState.activeReqs.delete(req);
          reject(err);
        }
      });
    });
    if (runState) runState.activeReqs.add(req);
    const onTimeout = () => {
      if (!settled) {
        req.destroy(Object.assign(new Error('Ping timeout'), { code: 'ETIMEDOUT' }));
      }
    };
    req.setTimeout?.(timeoutMs, onTimeout);
    req.on('timeout', onTimeout);
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        if (runState) runState.activeReqs.delete(req);
        reject(err);
      }
    });
  });
}

async function probeEndpointReachability(endpoint, agent, timeoutMs = 3000, transport = https, runState = null) {
  const bounded = Math.min(3000, Math.max(300, Number(timeoutMs) || 3000));
  const res = await singlePingSample(endpoint.pingUrl, endpoint.headers || DEFAULT_HEADERS, agent, bounded, {}, transport, runState);
  return { endpoint, rttMs: res.rttMs, headers: res.headers };
}

async function selectBestLibreSpeedEndpoint(pool, agent, timeoutMs = 3000, transport = https, runState = null, preferredId = '') {
  const list = Array.isArray(pool) && pool.length > 0 ? pool : LIBRESPEED_FALLBACK_POOL;
  if (preferredId) {
    const chosen = list.find(e => e.id === preferredId);
    if (chosen) {
      try {
        return await probeEndpointReachability(chosen, agent, timeoutMs, transport, runState);
      } catch {}
    }
  }

  const probes = await Promise.allSettled(
    list.map(ep => probeEndpointReachability(ep, agent, timeoutMs, transport, runState))
  );
  const reachable = probes
    .filter(p => p.status === 'fulfilled' && p.value)
    .map(p => p.value)
    .sort((a, b) => a.rttMs - b.rttMs);

  if (reachable.length === 0) {
    const firstErr = probes.find(p => p.status === 'rejected')?.reason;
    throw firstErr || Object.assign(new Error('All LibreSpeed fallback endpoints timed out or are unreachable'), { code: 'ETIMEDOUT' });
  }
  return reachable[0];
}

async function resolveCustomEndpointConfig(customUrl, options = {}, agent, transport = https, runState = null) {
  const validation = validateCustomSpeedtestEndpoint(customUrl, options);
  if (!validation.valid) {
    throw Object.assign(new Error(validation.error), { isValidationError: true });
  }
  const base = validation.normalizedUrl;
  const endsWithBackend = /\/backend$/i.test(base);
  const candidates = endsWithBackend
    ? [
        {
          id: 'custom',
          providerId: 'custom',
          name: `Custom Endpoint — ${validation.host}`,
          host: validation.host,
          pingUrl: `${base}/empty.php`,
          downloadUrl: `${base}/garbage.php?ckSize=25`,
          uploadUrl: `${base}/empty.php`,
          getIpUrl: `${base}/getIP.php`,
          headers: DEFAULT_HEADERS
        }
      ]
    : [
        {
          id: 'custom',
          providerId: 'custom',
          name: `Custom Endpoint — ${validation.host}`,
          host: validation.host,
          pingUrl: `${base}/backend/empty.php`,
          downloadUrl: `${base}/backend/garbage.php?ckSize=25`,
          uploadUrl: `${base}/backend/empty.php`,
          getIpUrl: `${base}/backend/getIP.php`,
          headers: DEFAULT_HEADERS
        },
        {
          id: 'custom',
          providerId: 'custom',
          name: `Custom Endpoint — ${validation.host}`,
          host: validation.host,
          pingUrl: `${base}/empty.php`,
          downloadUrl: `${base}/garbage.php?ckSize=25`,
          uploadUrl: `${base}/empty.php`,
          getIpUrl: `${base}/getIP.php`,
          headers: DEFAULT_HEADERS
        }
      ];

  let lastErr = null;
  for (const cand of candidates) {
    try {
      await probeEndpointReachability(cand, agent, 3000, transport, runState);
      return cand;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error(`Custom speedtest endpoint (${validation.host}) is unreachable.`);
}

function abortSpeedtest() {
  if (!activeRunState) return { aborted: false };
  activeRunState.aborted = true;
  if (Array.isArray(activeRunState.timers)) {
    for (const t of activeRunState.timers) {
      try { clearTimeout(t); clearInterval(t); } catch {}
    }
  }
  for (const r of activeRunState.activeReqs) {
    try { r.destroy(); } catch {}
  }
  try { activeRunState.agent.destroy(); } catch {}
  return { aborted: true };
}

/**
 * Executes a full multi-stream Speedtest with ordered provider failover and bounded upload hard-stop.
 */
async function runSpeedtest(userDataPath, onProgress = () => {}, options = {}) {
  if (activeRunState && !activeRunState.finished) {
    return { success: false, error: 'A speedtest is already in progress.' };
  }

  const transport = options._testHttpModule || https;
  const isHttpsTransport = transport === https;
  const agent = isHttpsTransport ? new https.Agent({ keepAlive: true, maxSockets: 10 }) : undefined;
  const runState = {
    aborted: false,
    finished: false,
    agent,
    activeReqs: new Set(),
    timers: []
  };
  activeRunState = runState;

  const trackTimer = (id) => {
    runState.timers.push(id);
    return id;
  };
  const clearAllTimers = () => {
    for (const t of runState.timers) {
      try { clearTimeout(t); clearInterval(t); } catch {}
    }
    runState.timers.length = 0;
  };

  const emitProgress = (payload) => {
    if (runState.aborted) return;
    try { onProgress(payload); } catch {}
  };

  const clamp = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  const providerPref = String(options.providerId || options.providerPreference || 'auto').toLowerCase();
  const customEndpointUrl = String(options.customEndpoint || '').trim();
  const allowLocalLan = Boolean(options.allowLocalLan);
  const probeTimeoutMs = clamp(options.probeTimeoutMs, 300, 3000, 3000);
  const dlDurationMs = clamp(options.dlDurationMs, 200, 30000, 8000);
  const ulDurationMs = clamp(options.ulDurationMs, 200, 30000, 8000);
  const ulHardStopGraceMs = options.ulHardStopGraceMs !== undefined ? clamp(options.ulHardStopGraceMs, 0, 10000, 2500) : 2500;
  const pingCount = Math.round(clamp(options.pingCount, 1, 30, 10));

  // Validate custom endpoint early if explicitly selected
  if (providerPref === 'custom') {
    const check = validateCustomSpeedtestEndpoint(customEndpointUrl, {
      allowLocalLan,
      allowTestHttp: Boolean(options._testHttpModule)
    });
    if (!check.valid) {
      runState.finished = true;
      try { agent?.destroy(); } catch {}
      return { success: false, error: check.error };
    }
  }

  // Build ordered provider execution queue
  const queue = [];
  if (Array.isArray(options._testProviders) && options._testProviders.length > 0) {
    queue.push(...options._testProviders);
  } else if (providerPref === 'cloudflare') {
    queue.push({ kind: 'endpoint', endpoint: CLOUDFLARE_PROVIDER });
  } else if (providerPref === 'librespeed') {
    queue.push({ kind: 'librespeed_pool', pool: LIBRESPEED_FALLBACK_POOL, preferredId: options.endpointId || '' });
  } else if (providerPref === 'custom') {
    queue.push({ kind: 'custom', customEndpoint: customEndpointUrl, allowLocalLan });
  } else {
    // 'auto' ordered fallback: Primary Cloudflare -> LibreSpeed Pool -> optional valid custom endpoint
    queue.push({ kind: 'endpoint', endpoint: CLOUDFLARE_PROVIDER });
    queue.push({ kind: 'librespeed_pool', pool: LIBRESPEED_FALLBACK_POOL, preferredId: options.endpointId || '' });
    if (customEndpointUrl) {
      const check = validateCustomSpeedtestEndpoint(customEndpointUrl, {
        allowLocalLan,
        allowTestHttp: Boolean(options._testHttpModule)
      });
      if (check.valid) {
        queue.push({ kind: 'custom', customEndpoint: customEndpointUrl, allowLocalLan });
      }
    }
  }

  try {
    let failoverFrom = null;
    let failoverReason = null;
    let lastError = null;

    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };
      const slot = queue[qIdx];
      const hasFallback = qIdx < queue.length - 1;
      let endpoint = null;
      let meta = {};
      let metaHeaders = {};
      let preferIpv4 = false;

      emitProgress({
        stage: 'connecting',
        progressPct: 3,
        message: failoverFrom
          ? `Failing over from ${failoverFrom} (${failoverReason}) — probing ${slot.kind === 'librespeed_pool' ? 'LibreSpeed fallback pool' : (slot.endpoint?.name || 'next endpoint')}...`
          : 'Discovering nearest edge server & ISP routing...'
      });

      try {
        if (slot.kind === 'librespeed_pool') {
          const picked = await selectBestLibreSpeedEndpoint(slot.pool, agent, probeTimeoutMs, transport, runState, slot.preferredId);
          endpoint = picked.endpoint;
          metaHeaders = picked.headers || {};
        } else if (slot.kind === 'custom') {
          endpoint = await resolveCustomEndpointConfig(
            slot.customEndpoint,
            { allowLocalLan: slot.allowLocalLan, allowTestHttp: Boolean(options._testHttpModule) },
            agent,
            transport,
            runState
          );
        } else {
          endpoint = slot.endpoint || slot;
        }
      } catch (resolveErr) {
        lastError = resolveErr;
        if (hasFallback && isFailoverEligible(resolveErr)) {
          failoverFrom = slot.endpoint?.host || slot.kind;
          failoverReason = resolveErr.statusCode ? `HTTP ${resolveErr.statusCode}` : (resolveErr.code || resolveErr.message);
          continue;
        }
        return {
          success: false,
          error: resolveErr.message || 'Speedtest endpoint unreachable.'
        };
      }

      if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

      const epHeaders = endpoint.headers || DEFAULT_HEADERS;

      // Discover ISP / Server metadata
      let metaErr = null;
      if (endpoint.metaUrl) {
        try {
          const mRes = await fetchJson(endpoint.metaUrl, epHeaders, agent, 5000, {}, transport, runState);
          meta = mRes.json || {};
          metaHeaders = mRes.headers || {};
        } catch (firstErr) {
          metaErr = firstErr;
          if (isHttpsTransport) {
            try {
              const mRes4 = await fetchJson(endpoint.metaUrl, epHeaders, undefined, 4000, { family: 4 }, transport, runState);
              meta = mRes4.json || {};
              metaHeaders = mRes4.headers || {};
              metaErr = null;
              preferIpv4 = true;
            } catch (retryErr) {
              metaErr = retryErr || firstErr;
            }
          }
        }
      } else if (endpoint.getIpUrl) {
        try {
          const ipRes = await fetchJson(endpoint.getIpUrl, epHeaders, agent, 3500, {}, transport, runState);
          const d = ipRes.json || {};
          const rawIsp = d.rawIspInfo && typeof d.rawIspInfo === 'object' ? d.rawIspInfo : {};
          meta = {
            clientIp: safeStr(rawIsp.ip || String(d.processedString || '').split(/\s+/)[0], 'Unknown'),
            asOrganization: safeStr(rawIsp.org || rawIsp.isp, endpoint.providerId === 'librespeed' ? 'Detected Route (LibreSpeed)' : 'Custom Route'),
            city: safeStr(rawIsp.city || endpoint.city),
            region: safeStr(rawIsp.region),
            country: safeStr(rawIsp.country || endpoint.country)
          };
        } catch {}
      }

      // Probe ping endpoint if /meta failed (or always validate reachability)
      if (metaErr || !endpoint.metaUrl) {
        try {
          const probe = await singlePingSample(endpoint.pingUrl, epHeaders, agent, probeTimeoutMs, {}, transport, runState);
          metaHeaders = probe.headers || metaHeaders;
        } catch (pingProbeErr) {
          let recovered = false;
          if (isHttpsTransport && !preferIpv4) {
            try {
              const probe4 = await singlePingSample(endpoint.pingUrl, epHeaders, undefined, probeTimeoutMs, { family: 4 }, transport, runState);
              metaHeaders = probe4.headers || metaHeaders;
              preferIpv4 = true;
              recovered = true;
            } catch {}
          }
          if (!recovered) {
            lastError = pingProbeErr || metaErr;
            if (hasFallback && isFailoverEligible(lastError)) {
              failoverFrom = endpoint.host;
              failoverReason = lastError.statusCode ? `HTTP ${lastError.statusCode}` : (lastError.code || lastError.message);
              continue;
            }
            const reason = lastError?.code || lastError?.message || 'Network unreachable';
            return {
              success: false,
              error: `Unable to reach speedtest endpoint ${endpoint.host} (${reason}). Verify internet connectivity and DNS resolution.`
            };
          }
        }
      }

      const netOpts = (isHttpsTransport && preferIpv4) ? { family: 4 } : {};
      if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

      const endpointHost = endpoint.host || (() => {
        try { return new URL(endpoint.downloadUrl).hostname; } catch { return 'unknown'; }
      })();
      const providerId = endpoint.providerId || 'cloudflare';
      const coloCity = safeStr(meta?.colo?.city || endpoint.city, 'Edge Node');
      const coloIata = safeStr(meta?.colo?.iata, safeStr(metaHeaders['cf-ray'], '').split('-').pop() || '');
      const clientLocation = [safeStr(meta?.city), safeStr(meta?.region), safeStr(meta?.country)].filter(Boolean).join(', ');
      const serverName = providerId === 'cloudflare'
        ? (coloIata ? `Cloudflare Edge — ${coloCity} (${coloIata})` : `Cloudflare Edge — ${coloCity}`)
        : endpoint.name;

      const metaInfo = {
        clientIp: safeStr(meta?.clientIp, 'Unknown'),
        isp: safeStr(meta?.asOrganization, 'Detected ISP Route'),
        asn: meta?.asn ? `AS${meta.asn}` : '',
        clientLocation: clientLocation || 'Detected Local Route',
        serverName,
        serverCity: coloCity,
        serverCode: coloIata,
        providerId,
        endpointHost,
        failoverFrom,
        failoverReason
      };

      // STAGE 2: Idle Ping & Jitter
      emitProgress({
        stage: 'ping',
        progressPct: 8,
        meta: metaInfo,
        message: `Measuring idle latency & jitter to ${metaInfo.serverName}...`
      });

      await singlePingSample(endpoint.pingUrl, epHeaders, agent, 3500, netOpts, transport, runState).catch(() => {});

      const pingSamples = [];
      let pingFailoverErr = null;
      for (let i = 0; i < pingCount; i++) {
        if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };
        try {
          const sample = await singlePingSample(endpoint.pingUrl, epHeaders, agent, 3500, netOpts, transport, runState);
          const rtt = sample.rttMs;
          pingSamples.push(rtt);
          emitProgress({
            stage: 'ping',
            progressPct: 8 + Math.round(((i + 1) / pingCount) * 10),
            meta: metaInfo,
            pingMs: Number(median(pingSamples).toFixed(1)),
            jitterMs: Number(calculateJitter(pingSamples).toFixed(1)),
            livePingSample: Number(rtt.toFixed(1)),
            message: `Ping probe ${i + 1}/${pingCount}: ${rtt.toFixed(1)} ms`
          });
        } catch (err) {
          if (isFailoverEligible(err)) pingFailoverErr = err;
        }
      }

      if (pingSamples.length === 0 && hasFallback && pingFailoverErr) {
        failoverFrom = endpointHost;
        failoverReason = pingFailoverErr.statusCode ? `HTTP ${pingFailoverErr.statusCode}` : (pingFailoverErr.code || pingFailoverErr.message);
        continue;
      }

      const pingMs = Number(median(pingSamples).toFixed(1));
      const jitterMs = Number(calculateJitter(pingSamples).toFixed(1));
      const minPingMs = pingSamples.length ? Number(Math.min(...pingSamples).toFixed(1)) : pingMs;
      const maxPingMs = pingSamples.length ? Number(Math.max(...pingSamples).toFixed(1)) : pingMs;

      // STAGE 3: Multi-Stream Sustained Download
      const dlStart = performance.now();
      const dlWarmupMs = Math.min(1600, Math.round(dlDurationMs * 0.2));
      let dlStop = false;
      let dlSteadyStart = null;
      let dlSteadyBytes = 0;
      let dlTotalBytes = 0;
      let dlFailoverErr = null;
      const dlSnapshots = [{ t: dlStart, bytes: 0 }];
      const dlSamplesBps = [];
      const dlWaveform = [];
      const dlLoadedPings = [];

      emitProgress({
        stage: 'download',
        progressPct: 20,
        meta: metaInfo,
        pingMs,
        jitterMs,
        minPingMs,
        maxPingMs,
        currentBps: 0,
        waveformPoint: 0,
        message: `Running 6-stream parallel download on ${endpointHost}...`
      });

      const dlTicker = trackTimer(setInterval(() => {
        if (runState.aborted || dlStop) return;
        const now = performance.now();
        const elapsed = now - dlStart;
        const cutoff = now - 850;
        dlSnapshots.push({ t: now, bytes: dlTotalBytes });
        while (dlSnapshots.length > 2 && dlSnapshots[1].t <= cutoff) dlSnapshots.shift();
        const ref = dlSnapshots[0];
        const winBytes = Math.max(0, dlTotalBytes - ref.bytes);
        const winSpan = Math.max(0.25, (now - ref.t) / 1000);
        const liveBps = winBytes / winSpan;
        if (liveBps > 0) dlSamplesBps.push(liveBps);
        dlWaveform.push({ t: Math.round(elapsed), mbps: Number(((liveBps * 8) / 1e6).toFixed(2)) });

        const pct = Math.min(58, 20 + Math.round((elapsed / dlDurationMs) * 38));
        emitProgress({
          stage: 'download',
          progressPct: pct,
          meta: metaInfo,
          pingMs,
          jitterMs,
          currentBps: liveBps,
          downloadPingMs: dlLoadedPings.length ? Number(median(dlLoadedPings).toFixed(1)) : null,
          waveformPoint: convertBpsUnits(liveBps),
          message: `Downloading (${(elapsed / 1000).toFixed(1)}s / ${(dlDurationMs / 1000).toFixed(0)}s)...`
        });
      }, 180));

      const dlPingTimer = trackTimer(setInterval(async () => {
        if (runState.aborted || dlStop) return;
        try {
          const r = await singlePingSample(endpoint.pingUrl, epHeaders, agent, 2500, netOpts, transport, runState);
          if (!dlStop && Number.isFinite(r?.rttMs)) dlLoadedPings.push(r.rttMs);
        } catch {}
      }, 1800));

      const dlHardStop = trackTimer(setTimeout(() => {
        dlStop = true;
        for (const r of runState.activeReqs) {
          try { r.destroy(); } catch {}
        }
      }, dlDurationMs));

      const dlWorkerCount = Math.round(clamp(options.dlWorkerCount, 1, 12, 6));
      const dlWorker = async () => {
        while (!dlStop && !runState.aborted) {
          await new Promise((resolve) => {
            let settled = false;
            let reqRef = null;
            const finish = () => {
              if (!settled) {
                settled = true;
                if (reqRef) runState.activeReqs.delete(reqRef);
                resolve();
              }
            };
            reqRef = transport.get(endpoint.downloadUrl, {
              agent,
              timeout: 6000,
              ...netOpts,
              headers: {
                ...epHeaders,
                'Cache-Control': 'no-store'
              }
            }, (res) => {
              const sc = res.statusCode || 0;
              if (sc < 200 || sc >= 300) {
                if (isFailoverEligible(sc)) {
                  dlFailoverErr = Object.assign(new Error(`HTTP ${sc}`), { statusCode: sc });
                  dlStop = true;
                }
                res.resume();
                finish();
                return;
              }
              res.on('data', (chunk) => {
                const now = performance.now();
                dlTotalBytes += chunk.length;
                if (now - dlStart >= dlWarmupMs) {
                  if (!dlSteadyStart) dlSteadyStart = now;
                  dlSteadyBytes += chunk.length;
                }
                if (dlStop || runState.aborted) {
                  res.destroy();
                  finish();
                }
              });
              res.on('end', finish);
              res.on('close', finish);
              res.on('error', finish);
            });
            runState.activeReqs.add(reqRef);
            reqRef.on('timeout', () => {
              dlFailoverErr = Object.assign(new Error('Download timed out'), { code: 'ETIMEDOUT' });
              reqRef.destroy();
              finish();
            });
            reqRef.on('close', finish);
            reqRef.on('error', (err) => {
              if (isFailoverEligible(err)) dlFailoverErr = err;
              finish();
            });
          });
        }
      };

      await Promise.all(Array.from({ length: dlWorkerCount }, dlWorker));
      clearInterval(dlTicker);
      clearInterval(dlPingTimer);
      clearTimeout(dlHardStop);

      if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

      if (dlTotalBytes === 0 && dlFailoverErr && hasFallback) {
        failoverFrom = endpointHost;
        failoverReason = dlFailoverErr.statusCode ? `HTTP ${dlFailoverErr.statusCode}` : (dlFailoverErr.code || dlFailoverErr.message);
        continue;
      }

      const dlEnd = performance.now();
      const dlSteadySec = dlSteadyStart && dlEnd > dlSteadyStart ? (dlEnd - dlSteadyStart) / 1000 : (dlEnd - dlStart) / 1000;
      const downloadBps = dlSteadyBytes > 0 ? (dlSteadyBytes / dlSteadySec) : (dlTotalBytes / Math.max(0.1, (dlEnd - dlStart) / 1000));
      const downloadUnits = convertBpsUnits(downloadBps);
      const downloadStats = computeStreamStats(dlSamplesBps, downloadBps);
      const downloadPingMs = dlLoadedPings.length ? Number(median(dlLoadedPings).toFixed(1)) : null;

      emitProgress({
        stage: 'download',
        progressPct: 60,
        meta: metaInfo,
        pingMs,
        jitterMs,
        downloadPingMs,
        download: downloadUnits,
        downloadStats,
        currentBps: 0,
        message: `Download complete (${downloadUnits.mbps} Mbps). Starting upload saturation test...`
      });

      const settlePauseMs = options.settlePauseMs !== undefined ? clamp(options.settlePauseMs, 0, 5000, 350) : 350;
      if (settlePauseMs > 0) {
        await new Promise(r => trackTimer(setTimeout(r, settlePauseMs)));
      }
      if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

      // STAGE 4: Adaptive Multi-Stream Server-Confirmed Upload with Bounded Hard-Stop
      let ulWorkerCount = options.ulWorkerCount !== undefined ? Math.round(clamp(options.ulWorkerCount, 1, 8, 4)) : 4;
      let initialChunkSize = options.ulInitialChunkBytes !== undefined ? Math.round(clamp(options.ulInitialChunkBytes, 16384, 4194304, 512 * 1024)) : (512 * 1024);
      if (!options.ulWorkerCount && !options.ulInitialChunkBytes) {
        if (downloadUnits.mbps < 5) {
          ulWorkerCount = 2;
          initialChunkSize = 128 * 1024;
        } else if (downloadUnits.mbps < 25) {
          ulWorkerCount = 3;
          initialChunkSize = 256 * 1024;
        }
      }
      const maxUlChunkSize = options.ulMaxChunkBytes !== undefined ? Math.round(clamp(options.ulMaxChunkBytes, 16384, 4194304, 1536 * 1024)) : (1536 * 1024);
      let activeChunkSize = Math.min(maxUlChunkSize, initialChunkSize);
      const uploadMasterBuffer = Buffer.alloc(maxUlChunkSize, 0x6b);

      const ulWarmupMs = Math.min(1400, Math.round(ulDurationMs * 0.175));
      const ulStart = performance.now();
      const ulSteadyWindowStart = ulStart + ulWarmupMs;
      let ulSpawnStop = false;
      let ulHardStopped = false;
      let ulTotalAckBytes = 0;
      let ulFailoverErr = null;
      const completedUploadSlices = [];
      const liveUlEvents = [];
      const ulSamplesBps = [];
      const ulWaveform = [];
      const ulLoadedPings = [];

      const ulTicker = trackTimer(setInterval(() => {
        if (runState.aborted || ulHardStopped) return;
        const now = performance.now();
        const elapsed = now - ulStart;
        const cutoff = now - 1400;
        while (liveUlEvents.length && liveUlEvents[0].t < cutoff) liveUlEvents.shift();
        const winBytes = liveUlEvents.reduce((s, e) => s + e.bytes, 0);
        const span = Math.max(0.4, Math.min(elapsed / 1000, 1.4));
        const liveBps = winBytes / span;
        if (liveBps > 0) ulSamplesBps.push(liveBps);
        ulWaveform.push({ t: Math.round(elapsed), mbps: Number(((liveBps * 8) / 1e6).toFixed(2)) });
        if (ulWaveform.length > 120) ulWaveform.shift();

        const pct = Math.min(98, 60 + Math.round((elapsed / ulDurationMs) * 38));
        emitProgress({
          stage: 'upload',
          progressPct: pct,
          meta: metaInfo,
          pingMs,
          jitterMs,
          downloadPingMs,
          download: downloadUnits,
          uploadPingMs: ulLoadedPings.length ? Number(median(ulLoadedPings).toFixed(1)) : null,
          currentBps: liveBps,
          waveformPoint: convertBpsUnits(liveBps),
          message: `Uploading (${(elapsed / 1000).toFixed(1)}s / ${(ulDurationMs / 1000).toFixed(0)}s)...`
        });
      }, 180));

      const ulPingTimer = trackTimer(setInterval(async () => {
        if (runState.aborted || ulSpawnStop) return;
        try {
          const r = await singlePingSample(endpoint.pingUrl, epHeaders, agent, 2500, netOpts, transport, runState);
          if (!ulSpawnStop && Number.isFinite(r?.rttMs)) ulLoadedPings.push(r.rttMs);
        } catch {}
      }, 1800));

      const ulStopTimer = trackTimer(setTimeout(() => {
        ulSpawnStop = true;
      }, ulDurationMs));

      // Bounded upload hard-stop timer: destroys lingering un-ACKed sockets while preserving ACKed slices
      const ulHardStop = trackTimer(setTimeout(() => {
        ulSpawnStop = true;
        ulHardStopped = true;
        for (const r of runState.activeReqs) {
          try { r.destroy(); } catch {}
        }
      }, ulDurationMs + ulHardStopGraceMs));

      const ulWorker = async () => {
        while (!ulSpawnStop && !runState.aborted) {
          const chunkBytes = activeChunkSize;
          const payload = uploadMasterBuffer.subarray(0, chunkBytes);
          const cStart = performance.now();
          const ok = await new Promise((resolve) => {
            let settled = false;
            let reqRef = null;
            const finish = (success) => {
              if (!settled) {
                settled = true;
                if (reqRef) runState.activeReqs.delete(reqRef);
                resolve(success);
              }
            };
            reqRef = transport.request(endpoint.uploadUrl, {
              method: 'POST',
              agent,
              ...netOpts,
              timeout: 12000,
              headers: {
                ...epHeaders,
                'Content-Length': payload.length,
                'Content-Type': 'application/octet-stream'
              }
            }, (res) => {
              res.resume();
              res.on('end', () => {
                if (res.statusCode && isFailoverEligible(res.statusCode)) {
                  ulFailoverErr = Object.assign(new Error(`HTTP ${res.statusCode}`), { statusCode: res.statusCode });
                  ulSpawnStop = true;
                }
                finish(res.statusCode >= 200 && res.statusCode < 300);
              });
              res.on('close', () => finish(false));
              res.on('error', () => finish(false));
            });
            runState.activeReqs.add(reqRef);
            reqRef.on('timeout', () => {
              ulFailoverErr = Object.assign(new Error('Upload timed out'), { code: 'ETIMEDOUT' });
              reqRef.destroy();
              finish(false);
            });
            reqRef.on('close', () => finish(false));
            reqRef.on('error', (err) => {
              if (isFailoverEligible(err)) ulFailoverErr = err;
              finish(false);
            });
            reqRef.write(payload);
            reqRef.end();
          });
          const cEnd = performance.now();
          if (ok && !runState.aborted) {
            ulTotalAckBytes += chunkBytes;
            completedUploadSlices.push({ start: cStart, end: cEnd, bytes: chunkBytes });
            liveUlEvents.push({ t: cEnd, bytes: chunkBytes });

            const chunkMs = cEnd - cStart;
            if (chunkMs < 350 && activeChunkSize < maxUlChunkSize) {
              activeChunkSize = Math.min(maxUlChunkSize, activeChunkSize * 2);
            } else if (chunkMs > 1100 && activeChunkSize > 128 * 1024) {
              activeChunkSize = Math.max(128 * 1024, Math.floor(activeChunkSize / 2));
            }
          }
        }
      };

      await Promise.all(Array.from({ length: ulWorkerCount }, ulWorker));
      clearInterval(ulTicker);
      clearInterval(ulPingTimer);
      clearTimeout(ulStopTimer);
      clearTimeout(ulHardStop);

      if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

      if (ulTotalAckBytes === 0 && ulFailoverErr && hasFallback) {
        failoverFrom = endpointHost;
        failoverReason = ulFailoverErr.statusCode ? `HTTP ${ulFailoverErr.statusCode}` : (ulFailoverErr.code || ulFailoverErr.message);
        continue;
      }

      const ulEnd = performance.now();
      // Compute steady-state upload strictly over ACKed slices so hard-stopped lingering sockets never skew duration
      let ulSteadyBytes = 0;
      const ulMaxEnd = completedUploadSlices.length > 0
        ? completedUploadSlices.reduce((m, s) => Math.max(m, s.end), 0)
        : ulEnd;
      const effSteadyStart = ulMaxEnd > ulSteadyWindowStart + 500 ? ulSteadyWindowStart : ulStart;

      for (const s of completedUploadSlices) {
        const span = Math.max(1, s.end - s.start);
        const overlap = Math.max(0, Math.min(s.end, ulMaxEnd) - Math.max(s.start, effSteadyStart));
        if (overlap > 0) {
          ulSteadyBytes += s.bytes * (overlap / span);
        }
      }

      const ulSteadySec = Math.max(0.25, (ulMaxEnd - effSteadyStart) / 1000);
      const uploadBps = ulSteadyBytes > 0
        ? (ulSteadyBytes / ulSteadySec)
        : (ulTotalAckBytes / Math.max(0.25, (ulMaxEnd - ulStart) / 1000));
      const uploadUnits = convertBpsUnits(uploadBps);
      const uploadStats = computeStreamStats(ulSamplesBps, uploadBps);
      const uploadPingMs = ulLoadedPings.length ? Number(median(ulLoadedPings).toFixed(1)) : null;

      const totalDurationSec = Number(((performance.now() - dlStart) / 1000).toFixed(1));
      const totalDataMB = Number(((dlTotalBytes + ulTotalAckBytes) / 1e6).toFixed(1));

      const bufferbloat = computeBufferbloatGrade(pingMs, downloadPingMs, uploadPingMs);

      const result = {
        success: true,
        id: `spd_${Date.now().toString(36)}`,
        timestamp: new Date().toISOString(),
        providerId,
        endpointHost,
        failoverFrom,
        failoverReason,
        ulHardStopped,
        meta: metaInfo,
        pingMs,
        jitterMs,
        minPingMs,
        maxPingMs,
        downloadPingMs,
        uploadPingMs,
        bufferbloat,
        download: downloadUnits,
        upload: uploadUnits,
        downloadStats,
        uploadStats,
        totalDataMB,
        durationSec: totalDurationSec,
        downloadWaveform: dlWaveform.slice(-60),
        uploadWaveform: ulWaveform.slice(-60)
      };

      saveSpeedtestHistoryEntry({
        id: result.id,
        timestamp: result.timestamp,
        providerId,
        endpointHost,
        failoverFrom,
        serverName: metaInfo.serverName,
        isp: metaInfo.isp,
        pingMs,
        jitterMs,
        downloadPingMs,
        uploadPingMs,
        bufferbloatGrade: bufferbloat.grade,
        downloadBps: downloadUnits.bps,
        uploadBps: uploadUnits.bps,
        downloadStats,
        uploadStats,
        totalDataMB
      }, userDataPath);

      if (options.recordScorecard !== false && userDataPath) {
        try {
          const dnsVerifier = require('./dns-verifier');
          const lastLeak = dnsVerifier.getLastDnsLeakAudit(userDataPath);
          dnsVerifier.recordNetworkScorecardEntry({
            timestamp: result.timestamp,
            adapter: options.adapterName || lastLeak?.adapterName || 'Default Adapter',
            dnsPreset: options.dnsPreset || lastLeak?.expectedProviderLabel || lastLeak?.expectedProvider || 'Unknown',
            latencyMs: pingMs,
            jitterMs,
            bufferbloatGrade: bufferbloat.grade,
            bufferbloatMs: bufferbloat.worstDeltaMs,
            downloadMbps: downloadUnits.mbps,
            uploadMbps: uploadUnits.mbps,
            leakVerdict: lastLeak?.leakVerdict || null
          }, userDataPath);
        } catch {}
      }

      runState.finished = true;
      try { agent?.destroy(); } catch {}

      emitProgress({
        stage: 'complete',
        progressPct: 100,
        result,
        message: `Complete — Down ${downloadUnits.mbps} Mbps • Up ${uploadUnits.mbps} Mbps • Ping ${pingMs} ms (${endpointHost})`
      });

      return result;
    }

    return {
      success: false,
      error: lastError?.message || 'All configured speedtest providers failed or timed out.'
    };
  } catch (err) {
    return { success: false, error: err?.message || 'Speedtest failed.' };
  } finally {
    clearAllTimers();
    runState.finished = true;
    if (activeRunState === runState) activeRunState = null;
    try { agent?.destroy(); } catch {}
  }
}

/**
 * Computes Waveform-standard Bufferbloat Grade (A+ through F) from unloaded vs loaded latency deltas.
 */
function computeBufferbloatGrade(unloadedMs, dlLoadedMs, ulLoadedMs) {
  const base = Math.max(0, Number(unloadedMs) || 0);
  const dlMissing = dlLoadedMs === null || dlLoadedMs === undefined || !Number.isFinite(Number(dlLoadedMs));
  const ulMissing = ulLoadedMs === null || ulLoadedMs === undefined || !Number.isFinite(Number(ulLoadedMs));
  if (dlMissing && ulMissing) {
    return {
      grade: 'F',
      inconclusive: true,
      unloadedMs: Number(base.toFixed(1)),
      downloadDeltaMs: null,
      uploadDeltaMs: null,
      worstDeltaMs: null,
      summary: 'Inconclusive — all loaded latency probes timed out under saturation (possible severe bufferbloat or packet drop).'
    };
  }
  const dlDelta = dlMissing ? 0 : Math.max(0, Number(dlLoadedMs) - base);
  const ulDelta = ulMissing ? 0 : Math.max(0, Number(ulLoadedMs) - base);
  const worstDelta = Number(Math.max(dlDelta, ulDelta).toFixed(1));

  let grade = 'A+';
  let summary = 'Zero measurable bufferbloat — ideal for competitive gaming and real-time voice.';
  if (worstDelta >= 400) {
    grade = 'F';
    summary = 'Severe bufferbloat under load. Enable SQM / CAKE / QoS on your router to eliminate lag spikes.';
  } else if (worstDelta >= 200) {
    grade = 'D';
    summary = 'Heavy latency bloat under saturation. Gaming or voice calls will stutter during downloads/uploads.';
  } else if (worstDelta >= 60) {
    grade = 'C';
    summary = 'Moderate bufferbloat detected. Enabling router Smart Queue Management (SQM) is recommended.';
  } else if (worstDelta >= 30) {
    grade = 'B';
    summary = 'Slight latency increase under full saturation — acceptable for most workloads.';
  } else if (worstDelta >= 5) {
    grade = 'A';
    summary = 'Low latency increase under load — strong real-time responsiveness.';
  }

  return {
    grade,
    unloadedMs: Number(base.toFixed(1)),
    downloadDeltaMs: Number(dlDelta.toFixed(1)),
    uploadDeltaMs: Number(ulDelta.toFixed(1)),
    worstDeltaMs: worstDelta,
    summary
  };
}

module.exports = {
  CLOUDFLARE_PROVIDER,
  LIBRESPEED_FALLBACK_POOL,
  getSpeedtestProviders,
  validateCustomSpeedtestEndpoint,
  isFailoverEligible,
  selectBestLibreSpeedEndpoint,
  computeBufferbloatGrade,
  runSpeedtest,
  abortSpeedtest,
  getSpeedtestHistory,
  saveSpeedtestHistoryEntry,
  clearSpeedtestHistory,
  convertBpsUnits
};
