const { execFile } = require('child_process');
const { resolveSystemBinary, suiteLogger } = require('./engine-utils');
const { createTtlCache } = require('./system-info');

const powerCache = createTtlCache(60_000);

function runPowerCfg(args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const bin = resolveSystemBinary('powercfg.exe');
    execFile(bin, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: stdout ? String(stdout) : '',
        stderr: stderr ? String(stderr) : ''
      });
    });
  });
}

/**
 * Parses `powercfg /lastwake` stdout into structured wake source data.
 */
function parseLastWakeOutput(text) {
  const raw = String(text || '');
  const countMatch = raw.match(/Wake History Count\s*-\s*(\d+)/i);
  const count = countMatch ? Number(countMatch[1]) : 0;
  const typeMatch = raw.match(/Type:\s*([^\r\n]+)/i);
  const descMatch = raw.match(/Friendly Name:\s*([^\r\n]+)/i) || raw.match(/Description:\s*([^\r\n]+)/i);
  const ownerMatch = raw.match(/Owner:\s*([^\r\n]+)/i);
  const instanceMatch = raw.match(/Instance Path:\s*([^\r\n]+)/i);

  const friendlyName = (descMatch?.[1] || ownerMatch?.[1] || '').trim();
  const wakeType = (typeMatch?.[1] || '').trim();

  return {
    historyCount: count,
    type: wakeType || (count === 0 ? 'None Recorded' : 'System Event'),
    source: friendlyName || (count === 0 ? 'No recent sleep wake event recorded' : 'Hardware / ACPI Wake'),
    instancePath: (instanceMatch?.[1] || '').trim()
  };
}

/**
 * Parses `powercfg /waketimers` stdout into structured timer rows.
 */
function parseWakeTimersOutput(text) {
  const raw = String(text || '');
  if (!raw.trim() || /no active wake timers/i.test(raw)) {
    return [];
  }
  const timers = [];
  const blocks = raw.split(/(?=Timer set by\s)/i);
  for (const block of blocks) {
    const m = block.match(/Timer set by\s+\[([^\]]+)\]\s+([^\r\n]+?)\s+expires at\s+([^\r\n]+?)\./i);
    if (m) {
      const reasonMatch = block.match(/Reason:\s*([^\r\n]+)/i);
      timers.push({
        kind: m[1].trim(),
        owner: m[2].trim(),
        expiresAt: m[3].trim(),
        reason: reasonMatch ? reasonMatch[1].trim() : ''
      });
    }
  }
  return timers;
}

/**
 * Parses `powercfg /requests` stdout to identify processes/drivers preventing sleep.
 */
function parsePowerRequestsOutput(text) {
  const raw = String(text || '');
  const categories = ['DISPLAY', 'SYSTEM', 'AWAYMODE', 'EXECUTION', 'PERFBOOST', 'ACTIVELOCKSCREEN'];
  const requests = [];
  let currentCat = '';

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const catHit = categories.find(c => line.toUpperCase() === `${c}:`);
    if (catHit) {
      currentCat = catHit;
      continue;
    }
    if (!currentCat || /^None\.?$/i.test(line)) continue;

    if (/^\[(PROCESS|DRIVER|SERVICE|LEGACY)\]/i.test(line)) {
      const m = line.match(/^\[([^\]]+)\]\s*(.+)$/);
      requests.push({
        category: currentCat,
        kind: m ? m[1].trim() : 'ITEM',
        source: m ? m[2].trim() : line,
        reason: ''
      });
    } else if (requests.length > 0 && requests[requests.length - 1].category === currentCat && !requests[requests.length - 1].reason) {
      requests[requests.length - 1].reason = line;
    }
  }
  return requests;
}

/**
 * Parses `powercfg /a` stdout to classify available sleep states (Modern Standby S0 vs S3).
 */
function parseSleepStatesOutput(text) {
  const raw = String(text || '');
  const lines = raw.split(/\r?\n/);
  const available = [];
  const unavailable = [];
  let section = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/following sleep states are available/i.test(line)) {
      section = 'available';
      continue;
    }
    if (/following sleep states are not available/i.test(line)) {
      section = 'unavailable';
      continue;
    }
    if (section === 'available' && !line.endsWith(':')) {
      available.push(line);
    } else if (section === 'unavailable' && /^(Standby|Hibernate|Hybrid|Fast)/i.test(line)) {
      unavailable.push(line);
    }
  }

  const modernStandbyS0 = available.some(s => /S0 Low Power Idle/i.test(s));
  const classicSleepS3 = available.some(s => /\(S3\)/i.test(s));
  const hibernateSupported = available.some(s => /Hibernate/i.test(s));

  return {
    available,
    unavailable,
    modernStandbyS0,
    classicSleepS3,
    hibernateSupported,
    sleepModeSummary: modernStandbyS0
      ? 'Modern Standby (S0 Low Power Idle)'
      : classicSleepS3
        ? 'Classic ACPI Sleep (S3)'
        : available[0] || 'Unknown'
  };
}

/**
 * Runs 100% user-mode Windows powercfg diagnostics to identify wake culprits, active sleep blockers,
 * and Modern Standby vs S3 power drain risks.
 */
async function inspectPowerAndWake(options = {}) {
  const forceRefresh = Boolean(options.forceRefresh);
  const runCfg = typeof options.runPowerCfgFn === 'function' ? options.runPowerCfgFn : runPowerCfg;

  const loader = async () => {
    if (process.platform !== 'win32' && typeof options.runPowerCfgFn !== 'function') {
      return {
        supported: false,
        lastWake: { historyCount: 0, type: 'Unsupported OS', source: 'Windows powercfg required', instancePath: '' },
        wakeTimers: [],
        activeRequests: [],
        sleepStates: {
          available: [],
          unavailable: [],
          modernStandbyS0: false,
          classicSleepS3: false,
          hibernateSupported: false,
          sleepModeSummary: 'Unavailable'
        },
        drainRiskLevel: 'Low',
        advisories: ['Power & wake diagnostics are available on Windows systems.'],
        inspectedAt: new Date().toISOString()
      };
    }

    const [lastWakeRes, timersRes, reqRes, statesRes] = await Promise.all([
      runCfg(['/lastwake']),
      runCfg(['/waketimers']),
      runCfg(['/requests']),
      runCfg(['/a'])
    ]);

    const queryErrors = [];
    if (!lastWakeRes || lastWakeRes.ok === false) queryErrors.push('lastwake');
    if (!timersRes || timersRes.ok === false) queryErrors.push('waketimers');
    if (!reqRes || reqRes.ok === false) queryErrors.push('requests');
    if (!statesRes || statesRes.ok === false) queryErrors.push('sleep_states');

    const lastWake = parseLastWakeOutput(lastWakeRes?.stdout || '');
    const wakeTimers = parseWakeTimersOutput(timersRes?.stdout || '');
    const activeRequests = parsePowerRequestsOutput(reqRes?.stdout || '');
    const sleepStates = parseSleepStatesOutput(statesRes?.stdout || '');

    const advisories = [];
    if (queryErrors.length > 0) {
      advisories.push(`Unable to query powercfg (${queryErrors.join(', ')}) — administrator rights or platform support may be required.`);
    }
    if (activeRequests.length > 0) {
      advisories.push(`${activeRequests.length} active power request(s) are currently blocking display or system sleep.`);
    }
    if (wakeTimers.length > 0) {
      advisories.push(`${wakeTimers.length} scheduled wake timer(s) can wake this PC automatically.`);
    }
    if (sleepStates.modernStandbyS0) {
      advisories.push('Modern Standby (S0) is active. Unplugging before sleep or disabling network-connected standby can reduce laptop bag drain.');
    }
    if (advisories.length === 0) {
      advisories.push('No active sleep blockers or pending wake timers detected.');
    }

    const drainRiskLevel = queryErrors.length === 4
      ? 'Unknown'
      : activeRequests.length >= 2 || (sleepStates.modernStandbyS0 && wakeTimers.length >= 2)
        ? 'High'
        : (activeRequests.length > 0 || wakeTimers.length > 0)
          ? 'Moderate'
          : (queryErrors.includes('requests') || queryErrors.includes('waketimers'))
            ? 'Unknown'
            : 'Low';

    suiteLogger.info('power-inspector', `Inspected power state: ${sleepStates.sleepModeSummary}, ${activeRequests.length} blocker(s), ${wakeTimers.length} wake timer(s), ${queryErrors.length} error(s).`);

    return {
      supported: true,
      partialData: queryErrors.length > 0 && queryErrors.length < 4,
      ...(queryErrors.length > 0 ? { queryErrors } : {}),
      lastWake,
      wakeTimers,
      activeRequests,
      sleepStates,
      drainRiskLevel,
      advisories,
      inspectedAt: new Date().toISOString()
    };
  };

  if (typeof options.runPowerCfgFn === 'function') {
    return await loader();
  }
  if (forceRefresh) powerCache.invalidate();
  return await powerCache.getOrLoad(loader);
}

module.exports = {
  parseLastWakeOutput,
  parseWakeTimersOutput,
  parsePowerRequestsOutput,
  parseSleepStatesOutput,
  inspectPowerAndWake
};
