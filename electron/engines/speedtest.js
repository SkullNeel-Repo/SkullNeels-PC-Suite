const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { performance } = require('perf_hooks');
const { safeStr } = require('./system-info');

let activeRunState = null;

function resolveHistoryPath(userDataPath) {
  const dir = userDataPath || path.join(process.env.LOCALAPPDATA || process.env.APPDATA || os.tmpdir(), 'PCCleanerSuite');
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch {}
  return path.join(dir, 'speedtest_history.json');
}

function getSpeedtestHistory(userDataPath) {
  try {
    const file = resolveHistoryPath(userDataPath);
    if (fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(data) ? data.filter(x => x && typeof x === 'object') : [];
    }
  } catch {}
  return [];
}

function saveSpeedtestHistoryEntry(entry, userDataPath) {
  if (!entry || typeof entry !== 'object') return getSpeedtestHistory(userDataPath);
  try {
    const list = getSpeedtestHistory(userDataPath);
    const next = [entry, ...list].slice(0, 25);
    fs.writeFileSync(resolveHistoryPath(userDataPath), JSON.stringify(next, null, 2), 'utf8');
    return next;
  } catch {
    return [];
  }
}

function clearSpeedtestHistory(userDataPath) {
  try {
    fs.writeFileSync(resolveHistoryPath(userDataPath), '[]', 'utf8');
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

const CF_HEADERS = {
  Origin: 'https://speed.cloudflare.com',
  Referer: 'https://speed.cloudflare.com/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
};

function fetchJson(url, agent, timeoutMs = 6000, extraOpts = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      agent,
      timeout: timeoutMs,
      ...extraOpts,
      headers: {
        ...CF_HEADERS,
        Accept: 'application/json'
      }
    }, (res) => {
      let body = '';
      res.on('data', c => { body += c; });
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          return reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { statusCode: res.statusCode, headers: res.headers }));
        }
        try {
          resolve({ json: JSON.parse(body), headers: res.headers });
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('Request timed out')); });
    req.on('error', reject);
  });
}

function singlePingSample(agent, timeoutMs = 4000, extraOpts = {}) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const req = https.get('https://speed.cloudflare.com/__down?bytes=0', {
      agent,
      timeout: timeoutMs,
      ...extraOpts,
      headers: {
        ...CF_HEADERS,
        'Cache-Control': 'no-store'
      }
    }, (res) => {
      res.resume();
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          return reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { statusCode: res.statusCode, headers: res.headers }));
        }
        resolve({ rttMs: Math.max(0.5, performance.now() - t0), headers: res.headers });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => { req.destroy(new Error('Ping timeout')); });
    req.on('error', reject);
  });
}

function abortSpeedtest() {
  if (!activeRunState) return { aborted: false };
  activeRunState.aborted = true;
  for (const r of activeRunState.activeReqs) {
    try { r.destroy(); } catch {}
  }
  try { activeRunState.agent.destroy(); } catch {}
  return { aborted: true };
}

/**
 * Executes a full Ookla-methodology multi-stream Speedtest:
 * 1. Server & ISP discovery via Cloudflare Edge /meta
 * 2. Warm keep-alive idle ping + jitter probes
 * 3. Parallel multi-stream Download throughput + loaded latency
 * 4. Parallel multi-stream server-confirmed Upload throughput + loaded latency
 */
async function runSpeedtest(userDataPath, onProgress = () => {}) {
  if (activeRunState && !activeRunState.finished) {
    return { success: false, error: 'A speedtest is already in progress.' };
  }

  const agent = new https.Agent({ keepAlive: true, maxSockets: 10 });
  const runState = {
    aborted: false,
    finished: false,
    agent,
    activeReqs: new Set()
  };
  activeRunState = runState;

  const emitProgress = (payload) => {
    if (runState.aborted) return;
    try { onProgress(payload); } catch {}
  };

  let dlTicker = null;
  let dlPingTimer = null;
  let dlHardStop = null;
  let ulTicker = null;
  let ulPingTimer = null;
  let ulStopTimer = null;

  try {
    // STAGE 1: Metadata & Nearest Server Discovery
    emitProgress({
      stage: 'connecting',
      progressPct: 3,
      message: 'Discovering nearest edge server & ISP routing...'
    });

    let meta = {};
    let metaHeaders = {};
    let metaErr = null;
    let preferIpv4 = false;
    try {
      const mRes = await fetchJson('https://speed.cloudflare.com/meta', agent, 6000);
      meta = mRes.json || {};
      metaHeaders = mRes.headers || {};
    } catch (firstErr) {
      metaErr = firstErr;
      try {
        const mRes4 = await fetchJson('https://speed.cloudflare.com/meta', undefined, 5000, { family: 4 });
        meta = mRes4.json || {};
        metaHeaders = mRes4.headers || {};
        metaErr = null;
        preferIpv4 = true;
      } catch (retryErr) {
        metaErr = retryErr || firstErr;
      }
    }

    // If /meta failed/403'd transiently, probe __down endpoint directly before giving up
    if (metaErr) {
      try {
        const probe = await singlePingSample(agent, 5000);
        metaHeaders = probe.headers || metaHeaders;
      } catch {
        try {
          const probe4 = await singlePingSample(undefined, 5000, { family: 4 });
          metaHeaders = probe4.headers || metaHeaders;
          preferIpv4 = true;
        } catch (finalErr) {
          const reason = finalErr?.code || finalErr?.message || metaErr?.code || metaErr?.message || 'Network unreachable';
          return {
            success: false,
            error: `Unable to reach speedtest edge network (${reason}). Verify internet connectivity and DNS resolution.`
          };
        }
      }
    }
    const netOpts = preferIpv4 ? { family: 4 } : {};

    if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

    const coloCity = safeStr(meta?.colo?.city, 'Edge Node');
    const coloIata = safeStr(meta?.colo?.iata, safeStr(metaHeaders['cf-ray'], '').split('-').pop() || '');
    const clientLocation = [safeStr(meta?.city), safeStr(meta?.region), safeStr(meta?.country)].filter(Boolean).join(', ');
    const metaInfo = {
      clientIp: safeStr(meta?.clientIp, 'Unknown'),
      isp: safeStr(meta?.asOrganization, 'Unknown ISP'),
      asn: meta?.asn ? `AS${meta.asn}` : '',
      clientLocation: clientLocation || 'Detected Local Route',
      serverName: coloIata ? `Cloudflare Edge — ${coloCity} (${coloIata})` : `Cloudflare Edge — ${coloCity}`,
      serverCity: coloCity,
      serverCode: coloIata
    };

    // STAGE 2: Idle Ping & Jitter
    emitProgress({
      stage: 'ping',
      progressPct: 8,
      meta: metaInfo,
      message: `Measuring idle latency & jitter to ${metaInfo.serverName}...`
    });

    // Warm up TLS/TCP keep-alive connection first
    await singlePingSample(agent, 4000, netOpts).catch(() => {});

    const pingSamples = [];
    for (let i = 0; i < 10; i++) {
      if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };
      try {
        const sample = await singlePingSample(agent, 4000, netOpts);
        const rtt = sample.rttMs;
        pingSamples.push(rtt);
        emitProgress({
          stage: 'ping',
          progressPct: 8 + Math.round(((i + 1) / 10) * 10),
          meta: metaInfo,
          pingMs: Number(median(pingSamples).toFixed(1)),
          jitterMs: Number(calculateJitter(pingSamples).toFixed(1)),
          livePingSample: Number(rtt.toFixed(1)),
          message: `Ping probe ${i + 1}/10: ${rtt.toFixed(1)} ms`
        });
      } catch {}
    }

    const pingMs = Number(median(pingSamples).toFixed(1));
    const jitterMs = Number(calculateJitter(pingSamples).toFixed(1));
    const minPingMs = pingSamples.length ? Number(Math.min(...pingSamples).toFixed(1)) : pingMs;
    const maxPingMs = pingSamples.length ? Number(Math.max(...pingSamples).toFixed(1)) : pingMs;

    // STAGE 3: Multi-Stream Sustained Download
    const dlStart = performance.now();
    const dlDurationMs = 8000;
    const dlWarmupMs = 1600;
    let dlStop = false;
    let dlSteadyStart = null;
    let dlSteadyBytes = 0;
    let dlTotalBytes = 0;
    const dlEvents = []; // { t, bytes } for sliding 850ms window live needle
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
      message: 'Running 6-stream parallel download throughput test...'
    });

    dlTicker = setInterval(() => {
      if (runState.aborted || dlStop) return;
      const now = performance.now();
      const elapsed = now - dlStart;
      const cutoff = now - 850;
      while (dlEvents.length && dlEvents[0].t < cutoff) dlEvents.shift();
      const winBytes = dlEvents.reduce((s, e) => s + e.bytes, 0);
      const winSpan = Math.max(0.25, (Math.min(now - dlStart, 850)) / 1000);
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
    }, 180);

    // Measure loaded latency under download saturation
    dlPingTimer = setInterval(async () => {
      if (runState.aborted || dlStop) return;
      try {
        const r = await singlePingSample(agent, 2500, netOpts);
        if (!dlStop && Number.isFinite(r?.rttMs)) dlLoadedPings.push(r.rttMs);
      } catch {}
    }, 1800);

    dlHardStop = setTimeout(() => {
      dlStop = true;
      for (const r of runState.activeReqs) {
        try { r.destroy(); } catch {}
      }
    }, dlDurationMs);

    const dlWorkerCount = 6;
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
          reqRef = https.get('https://speed.cloudflare.com/__down?bytes=25000000', {
            agent,
            ...netOpts,
            headers: {
              ...CF_HEADERS,
              'Cache-Control': 'no-store'
            }
          }, (res) => {
            if (res.statusCode && res.statusCode >= 400) {
              res.resume();
              finish();
              return;
            }
            res.on('data', (chunk) => {
              const now = performance.now();
              dlTotalBytes += chunk.length;
              dlEvents.push({ t: now, bytes: chunk.length });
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
          reqRef.on('close', finish);
          reqRef.on('error', finish);
        });
      }
    };

    await Promise.all(Array.from({ length: dlWorkerCount }, dlWorker));
    clearInterval(dlTicker);
    clearInterval(dlPingTimer);
    clearTimeout(dlHardStop);

    if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

    const dlEnd = performance.now();
    const dlSteadySec = dlSteadyStart && dlEnd > dlSteadyStart ? (dlEnd - dlSteadyStart) / 1000 : (dlEnd - dlStart) / 1000;
    const downloadBps = dlSteadyBytes > 0 ? (dlSteadyBytes / dlSteadySec) : (dlTotalBytes / Math.max(0.1, (dlEnd - dlStart) / 1000));
    const downloadUnits = convertBpsUnits(downloadBps);
    const downloadStats = computeStreamStats(dlSamplesBps, downloadBps);
    const downloadPingMs = dlLoadedPings.length ? Number(median(dlLoadedPings).toFixed(1)) : pingMs;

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

    // Brief 350ms socket settle pause between DL and UL
    await new Promise(r => setTimeout(r, 350));
    if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

    // STAGE 4: Adaptive Multi-Stream Server-Confirmed Upload
    // Start with small chunks and scale dynamically by live chunk duration so even asymmetric links stay inside the 1.4s live meter window
    let ulWorkerCount = 4;
    let initialChunkSize = 512 * 1024;
    if (downloadUnits.mbps < 5) {
      ulWorkerCount = 2;
      initialChunkSize = 128 * 1024;
    } else if (downloadUnits.mbps < 25) {
      ulWorkerCount = 3;
      initialChunkSize = 256 * 1024;
    }
    const maxUlChunkSize = 1536 * 1024;
    let activeChunkSize = initialChunkSize;
    const uploadMasterBuffer = Buffer.alloc(maxUlChunkSize, 0x6b);

    const ulDurationMs = 8000;
    const ulWarmupMs = 1400;
    const ulStart = performance.now();
    const ulSteadyWindowStart = ulStart + ulWarmupMs;
    let ulSpawnStop = false;
    let ulTotalAckBytes = 0;
    const completedUploadSlices = []; // { start, end, bytes }
    const liveUlEvents = []; // { t, bytes }
    const ulSamplesBps = [];
    const ulWaveform = [];
    const ulLoadedPings = [];

    ulTicker = setInterval(() => {
      if (runState.aborted) return;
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
    }, 180);

    ulPingTimer = setInterval(async () => {
      if (runState.aborted || ulSpawnStop) return;
      try {
        const r = await singlePingSample(agent, 2500, netOpts);
        if (!ulSpawnStop && Number.isFinite(r?.rttMs)) ulLoadedPings.push(r.rttMs);
      } catch {}
    }, 1800);

    ulStopTimer = setTimeout(() => {
      ulSpawnStop = true;
    }, ulDurationMs);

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
          reqRef = https.request('https://speed.cloudflare.com/__up', {
            method: 'POST',
            agent,
            ...netOpts,
            timeout: 12000,
            headers: {
              ...CF_HEADERS,
              'Content-Length': payload.length,
              'Content-Type': 'application/octet-stream'
            }
          }, (res) => {
            res.resume();
            res.on('end', () => finish(res.statusCode >= 200 && res.statusCode < 300));
            res.on('close', () => finish(false));
            res.on('error', () => finish(false));
          });
          runState.activeReqs.add(reqRef);
          reqRef.on('timeout', () => {
            reqRef.destroy();
            finish(false);
          });
          reqRef.on('close', () => finish(false));
          reqRef.on('error', () => finish(false));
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

    if (runState.aborted) return { success: false, aborted: true, error: 'Speedtest aborted by user.' };

    const ulEnd = performance.now();
    // Clip server-confirmed chunks accurately to [ulSteadyWindowStart, maxEnd] so zero send-buffer bloat or boundary distortion exists
    let ulSteadyBytes = 0;
    const ulMaxEnd = completedUploadSlices.reduce((m, s) => Math.max(m, s.end), ulEnd);
    const effSteadyStart = ulMaxEnd > ulSteadyWindowStart + 500 ? ulSteadyWindowStart : ulStart;

    for (const s of completedUploadSlices) {
      const span = Math.max(1, s.end - s.start);
      const overlap = Math.max(0, Math.min(s.end, ulMaxEnd) - Math.max(s.start, effSteadyStart));
      if (overlap > 0) {
        ulSteadyBytes += s.bytes * (overlap / span);
      }
    }

    const ulSteadySec = Math.max(0.5, (ulMaxEnd - effSteadyStart) / 1000);
    const uploadBps = ulSteadyBytes > 0 ? (ulSteadyBytes / ulSteadySec) : (ulTotalAckBytes / Math.max(0.5, (ulMaxEnd - ulStart) / 1000));
    const uploadUnits = convertBpsUnits(uploadBps);
    const uploadStats = computeStreamStats(ulSamplesBps, uploadBps);
    const uploadPingMs = ulLoadedPings.length ? Number(median(ulLoadedPings).toFixed(1)) : pingMs;

    const totalDurationSec = Number(((performance.now() - dlStart) / 1000).toFixed(1));
    const totalDataMB = Number(((dlTotalBytes + ulTotalAckBytes) / 1e6).toFixed(1));

    const result = {
      success: true,
      id: `spd_${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      meta: metaInfo,
      pingMs,
      jitterMs,
      minPingMs,
      maxPingMs,
      downloadPingMs,
      uploadPingMs,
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
      serverName: metaInfo.serverName,
      isp: metaInfo.isp,
      pingMs,
      jitterMs,
      downloadPingMs,
      uploadPingMs,
      downloadBps: downloadUnits.bps,
      uploadBps: uploadUnits.bps,
      downloadStats,
      uploadStats,
      totalDataMB
    }, userDataPath);

    runState.finished = true;
    agent.destroy();

    emitProgress({
      stage: 'complete',
      progressPct: 100,
      result,
      message: `Complete — Down ${downloadUnits.mbps} Mbps • Up ${uploadUnits.mbps} Mbps • Ping ${pingMs} ms`
    });

    return result;
  } catch (err) {
    return { success: false, error: err?.message || 'Speedtest failed.' };
  } finally {
    if (dlTicker) clearInterval(dlTicker);
    if (dlPingTimer) clearInterval(dlPingTimer);
    if (dlHardStop) clearTimeout(dlHardStop);
    if (ulTicker) clearInterval(ulTicker);
    if (ulPingTimer) clearInterval(ulPingTimer);
    if (ulStopTimer) clearTimeout(ulStopTimer);
    runState.finished = true;
    try { agent.destroy(); } catch {}
  }
}

module.exports = {
  runSpeedtest,
  abortSpeedtest,
  getSpeedtestHistory,
  saveSpeedtestHistoryEntry,
  clearSpeedtestHistory,
  convertBpsUnits
};
