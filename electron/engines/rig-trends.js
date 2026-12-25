const path = require('path');
const { getCanonicalUserDataDir } = require('./app-paths');
const { writeJsonAtomicSync, readJsonResilientSync } = require('./engine-utils');

const TRENDS_FILENAME = 'rig_trends.json';
const SECTION_LIMITS = {
  smart: 90,
  battery: 90,
  benchmarks: 60,
  networkScorecards: 60,
  startupTimeline: 120
};

function getTrendsPath(userDataPath) {
  const dir = (typeof userDataPath === 'string' && userDataPath.trim())
    ? path.resolve(userDataPath.trim())
    : getCanonicalUserDataDir();
  return path.join(dir, TRENDS_FILENAME);
}

function emptyTrends() {
  return {
    version: 1,
    updatedAt: null,
    smart: [],
    battery: [],
    benchmarks: [],
    networkScorecards: [],
    startupTimeline: []
  };
}

function loadTrendsRaw(userDataPath) {
  const raw = readJsonResilientSync(getTrendsPath(userDataPath), null);
  if (!raw || typeof raw !== 'object') return emptyTrends();
  return {
    version: 1,
    updatedAt: raw.updatedAt || null,
    smart: Array.isArray(raw.smart) ? raw.smart : [],
    battery: Array.isArray(raw.battery) ? raw.battery : [],
    benchmarks: Array.isArray(raw.benchmarks) ? raw.benchmarks : [],
    networkScorecards: Array.isArray(raw.networkScorecards) ? raw.networkScorecards : [],
    startupTimeline: Array.isArray(raw.startupTimeline) ? raw.startupTimeline : []
  };
}

function saveTrendsRaw(data, userDataPath) {
  const now = new Date().toISOString();
  const payload = {
    version: 1,
    updatedAt: now,
    smart: (Array.isArray(data.smart) ? data.smart : []).slice(0, SECTION_LIMITS.smart),
    battery: (Array.isArray(data.battery) ? data.battery : []).slice(0, SECTION_LIMITS.battery),
    benchmarks: (Array.isArray(data.benchmarks) ? data.benchmarks : []).slice(0, SECTION_LIMITS.benchmarks),
    networkScorecards: (Array.isArray(data.networkScorecards) ? data.networkScorecards : []).slice(0, SECTION_LIMITS.networkScorecards),
    startupTimeline: (Array.isArray(data.startupTimeline) ? data.startupTimeline : []).slice(0, SECTION_LIMITS.startupTimeline)
  };
  writeJsonAtomicSync(getTrendsPath(userDataPath), payload);
  return payload;
}

function toFiniteOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toNonNegativeOrNull(val) {
  const n = toFiniteOrNull(val);
  return n !== null && n >= 0 ? n : null;
}

function computeDeltaWarnings(current, previous) {
  const warnings = [];
  if (!current || !previous) return warnings;

  if (current.mediaErrors !== null && previous.mediaErrors !== null && current.mediaErrors > previous.mediaErrors) {
    warnings.push(`Media errors increased by ${current.mediaErrors - previous.mediaErrors} since previous check.`);
  }
  if (current.wearPercent !== null && previous.wearPercent !== null && (current.wearPercent - previous.wearPercent) >= 5) {
    warnings.push(`SSD wear rose by ${(current.wearPercent - previous.wearPercent).toFixed(1)}% since previous snapshot.`);
  }
  if (current.peakTempC !== null && current.peakTempC >= 70) {
    warnings.push(`High drive temperature recorded (${current.peakTempC}°C).`);
  }
  return warnings;
}

function shouldSkipDuplicate(previous, entry, fields, dedupeWindowMs) {
  if (!previous || !(dedupeWindowMs > 0)) return false;
  const prevMs = Date.parse(previous.ts || '');
  const curMs = Date.parse(entry.ts || '');
  if (!Number.isFinite(prevMs) || !Number.isFinite(curMs)) return false;
  if (curMs - prevMs >= dedupeWindowMs || curMs < prevMs) return false;
  return fields.every((k) => previous[k] === entry[k]);
}

function recordSmartSnapshot(snapshot, userDataPath, options = {}) {
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, error: 'Invalid SMART snapshot.' };
  }
  const driveId = String(snapshot.driveId || snapshot.model || 'drive-0').trim().slice(0, 120);
  const store = loadTrendsRaw(userDataPath);
  const previous = store.smart.find((entry) => entry.driveId === driveId) || null;

  const entry = {
    ts: snapshot.ts ? String(snapshot.ts) : new Date().toISOString(),
    driveId,
    model: String(snapshot.model || driveId).trim().slice(0, 120),
    wearPercent: toNonNegativeOrNull(snapshot.wearPercent),
    tbwWrittenGB: toNonNegativeOrNull(snapshot.tbwWrittenGB),
    powerOnHours: toNonNegativeOrNull(snapshot.powerOnHours),
    mediaErrors: toNonNegativeOrNull(snapshot.mediaErrors),
    peakTempC: toFiniteOrNull(snapshot.peakTempC),
    healthStatus: String(snapshot.healthStatus || 'Unknown').slice(0, 40)
  };
  entry.deltaWarnings = computeDeltaWarnings(entry, previous);

  const dedupeWindowMs = Number(options?.dedupeWindowMs) || 0;
  if (
    dedupeWindowMs > 0
    && entry.deltaWarnings.length === 0
    && shouldSkipDuplicate(previous, entry, ['wearPercent', 'mediaErrors', 'healthStatus', 'tbwWrittenGB'], dedupeWindowMs)
  ) {
    return { ok: true, skipped: true, entry: previous, count: store.smart.length };
  }

  store.smart.unshift(entry);
  const saved = saveTrendsRaw(store, userDataPath);
  return { ok: true, entry, count: saved.smart.length };
}

/**
 * Pure parser for `powercfg /batteryreport` HTML snippet extracting sleep-drain
 * clues when present; returns honest nulls if not exposed.
 */
function parseBatterySleepDrainFromReport(htmlText = '') {
  const raw = String(htmlText || '');
  if (!raw) return { sleepDrainPctPerHr: null, sleepDrainWatts: null };

  const pctMatch = raw.match(/Connected\s+standby[\s\S]{0,240}?(\d+(?:\.\d+)?)\s*%\s*\/\s*h/i)
    || raw.match(/Modern\s+Standby[\s\S]{0,240}?(\d+(?:\.\d+)?)\s*%\s*\/\s*h/i);
  const wattMatch = raw.match(/(?:drain|discharge)[\s\S]{0,120}?(\d+(?:\.\d+)?)\s*mW/i);

  return {
    sleepDrainPctPerHr: pctMatch ? Number(pctMatch[1]) : null,
    sleepDrainWatts: wattMatch ? Math.round((Number(wattMatch[1]) / 1000) * 100) / 100 : null
  };
}

function recordBatteryTrend(sample, userDataPath, options = {}) {
  if (!sample || typeof sample !== 'object') {
    return { ok: false, error: 'Invalid battery trend sample.' };
  }
  const store = loadTrendsRaw(userDataPath);
  const previous = store.battery[0] || null;
  const parsedSleep = sample.batteryReportHtml
    ? parseBatterySleepDrainFromReport(sample.batteryReportHtml)
    : { sleepDrainPctPerHr: null, sleepDrainWatts: null };

  const entry = {
    ts: sample.ts ? String(sample.ts) : new Date().toISOString(),
    wearPercent: toNonNegativeOrNull(sample.wearPercent),
    healthPercent: toNonNegativeOrNull(sample.healthPercent),
    chargePercent: toNonNegativeOrNull(sample.chargePercent),
    cycleCount: toNonNegativeOrNull(sample.cycleCount),
    onAcPower: typeof sample.onAcPower === 'boolean' ? sample.onAcPower : null,
    sleepDrainPctPerHr: toFiniteOrNull(sample.sleepDrainPctPerHr ?? parsedSleep.sleepDrainPctPerHr),
    sleepDrainWatts: toFiniteOrNull(sample.sleepDrainWatts ?? parsedSleep.sleepDrainWatts)
  };

  const dedupeWindowMs = Number(options?.dedupeWindowMs) || 0;
  if (
    dedupeWindowMs > 0
    && shouldSkipDuplicate(previous, entry, ['wearPercent', 'healthPercent', 'cycleCount', 'sleepDrainPctPerHr'], dedupeWindowMs)
  ) {
    return { ok: true, skipped: true, entry: previous, count: store.battery.length };
  }

  store.battery.unshift(entry);
  const saved = saveTrendsRaw(store, userDataPath);
  return { ok: true, entry, count: saved.battery.length };
}

function pctDelta(cur, prev) {
  const c = toFiniteOrNull(cur);
  const p = toFiniteOrNull(prev);
  if (c === null || p === null || p <= 0) return null;
  return Math.round(((c - p) / p) * 1000) / 10;
}

function recordBenchmarkTrend(run, userDataPath) {
  if (!run || typeof run !== 'object') {
    return { ok: false, error: 'Invalid benchmark trend payload.' };
  }
  const store = loadTrendsRaw(userDataPath);
  const previous = store.benchmarks[0] || null;
  const cpuScore = toFiniteOrNull(run.cpuScore ?? run.cpu?.score);
  const ramBandwidthMBs = toFiniteOrNull(run.ramBandwidthMBs ?? run.ram?.bandwidthMBs);
  const seqReadMBs = toFiniteOrNull(run.seqReadMBs ?? run.ssd?.seqReadMBs);
  const seqWriteMBs = toFiniteOrNull(run.seqWriteMBs ?? run.ssd?.seqWriteMBs);
  const random4kIops = toFiniteOrNull(run.random4kIops ?? run.ssd?.random4kIops);
  const overallScore = toFiniteOrNull(run.overallScore);

  const entry = {
    ts: run.timestamp ? String(run.timestamp) : new Date().toISOString(),
    overallScore,
    cpuScore,
    ramBandwidthMBs,
    seqReadMBs,
    seqWriteMBs,
    random4kIops,
    ioMode: String(run.ioMode || run.ssd?.ioMode || 'buffered_os_cache'),
    deltas: previous ? {
      overallPct: pctDelta(overallScore, previous.overallScore),
      cpuPct: pctDelta(cpuScore, previous.cpuScore),
      ramPct: pctDelta(ramBandwidthMBs, previous.ramBandwidthMBs),
      seqReadPct: pctDelta(seqReadMBs, previous.seqReadMBs),
      seqWritePct: pctDelta(seqWriteMBs, previous.seqWriteMBs)
    } : null
  };

  store.benchmarks.unshift(entry);
  const saved = saveTrendsRaw(store, userDataPath);
  return { ok: true, entry, count: saved.benchmarks.length };
}

function recordNetworkScorecardTrend(scorecard, userDataPath) {
  if (!scorecard || typeof scorecard !== 'object') {
    return { ok: false, error: 'Invalid network scorecard payload.' };
  }
  const store = loadTrendsRaw(userDataPath);
  const entry = {
    ts: scorecard.ts ? String(scorecard.ts) : new Date().toISOString(),
    adapterName: String(scorecard.adapterName || 'Default Adapter').slice(0, 100),
    dnsPreset: String(scorecard.dnsPreset || 'System Default').slice(0, 60),
    dnsLatencyMs: toFiniteOrNull(scorecard.dnsLatencyMs),
    routeHopAvgMs: toFiniteOrNull(scorecard.routeHopAvgMs),
    bufferbloatGrade: scorecard.bufferbloatGrade ? String(scorecard.bufferbloatGrade).slice(0, 12) : null,
    loadedLatencyMs: toFiniteOrNull(scorecard.loadedLatencyMs)
  };
  store.networkScorecards.unshift(entry);
  const saved = saveTrendsRaw(store, userDataPath);
  return { ok: true, entry, count: saved.networkScorecards.length };
}

function recordStartupTimelineEvent(event, userDataPath) {
  if (!event || typeof event !== 'object') {
    return { ok: false, error: 'Invalid startup timeline event.' };
  }
  const allowedTypes = new Set(['added', 'removed', 'command_changed', 'enabled_changed', 'command_and_state']);
  const rawType = String(event.eventType || event.changeType || 'added').toLowerCase();
  const eventType = allowedTypes.has(rawType) ? rawType : (rawType === 'command' ? 'command_changed' : (rawType === 'enabled' ? 'enabled_changed' : 'added'));

  const store = loadTrendsRaw(userDataPath);
  const entry = {
    id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: event.ts ? String(event.ts) : new Date().toISOString(),
    eventType,
    name: String(event.name || 'Startup Entry').slice(0, 120),
    location: String(event.location || '').slice(0, 160),
    command: String(event.command || '').slice(0, 260),
    previousCommand: event.previousCommand ? String(event.previousCommand).slice(0, 260) : null,
    enabled: typeof event.enabled === 'boolean' ? event.enabled : null,
    previousEnabled: typeof event.previousEnabled === 'boolean' ? event.previousEnabled : null
  };
  store.startupTimeline.unshift(entry);
  const saved = saveTrendsRaw(store, userDataPath);
  return { ok: true, entry, count: saved.startupTimeline.length };
}

function getRigTrends(userDataPath) {
  const store = loadTrendsRaw(userDataPath);
  return {
    ok: true,
    ...store,
    limits: { ...SECTION_LIMITS }
  };
}

function clearRigTrends(section = 'all', userDataPath) {
  const store = loadTrendsRaw(userDataPath);
  const key = String(section || 'all').trim();
  if (key === 'all') {
    const saved = saveTrendsRaw(emptyTrends(), userDataPath);
    return { ok: true, cleared: 'all', ...saved };
  }
  if (!Object.prototype.hasOwnProperty.call(SECTION_LIMITS, key)) {
    return { ok: false, error: `Unknown trends section: ${key}` };
  }
  store[key] = [];
  const saved = saveTrendsRaw(store, userDataPath);
  return { ok: true, cleared: key, ...saved };
}

module.exports = {
  TRENDS_FILENAME,
  SECTION_LIMITS,
  getTrendsPath,
  parseBatterySleepDrainFromReport,
  recordSmartSnapshot,
  recordBatteryTrend,
  recordBenchmarkTrend,
  recordNetworkScorecardTrend,
  recordStartupTimelineEvent,
  getRigTrends,
  clearRigTrends
};
