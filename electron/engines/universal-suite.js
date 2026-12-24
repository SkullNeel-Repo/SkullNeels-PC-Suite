const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const dns = require('dns').promises;
const { execFile } = require('child_process');
const { promisify } = require('util');
const { Worker } = require('worker_threads');
const { getCanonicalUserDataDir } = require('./app-paths');
const { resolveSystemBinary } = require('./engine-utils');
const anticheatGuard = require('./anticheat-guard');

const execFileAsync = promisify(execFile);

const POWER_GUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// Common IEEE OUI prefixes for offline zero-API LAN vendor identification
const OUI_VENDOR_MAP = {
  '00:1A:11': 'Google',
  '3C:5A:B4': 'Google',
  'F4:F5:D8': 'Google Nest',
  '28:CF:E9': 'Apple',
  'A4:83:E7': 'Apple',
  'AC:BC:32': 'Apple',
  'DC:A9:04': 'Apple',
  'F0:18:98': 'Apple',
  '00:1B:63': 'Apple',
  'B8:27:EB': 'Raspberry Pi',
  'DC:A6:32': 'Raspberry Pi',
  'E4:5F:01': 'Raspberry Pi',
  '00:15:5D': 'Microsoft Hyper-V',
  '28:18:78': 'Microsoft / Xbox',
  '7C:ED:8D': 'Microsoft / Xbox',
  '98:5F:D3': 'Microsoft Surface',
  '00:0C:29': 'VMware',
  '00:50:56': 'VMware',
  '00:1C:42': 'Parallels',
  '08:00:27': 'VirtualBox',
  '18:C0:4D': 'Gigabyte',
  'B4:2E:99': 'Gigabyte',
  '04:D4:C4': 'ASUS',
  '10:7B:44': 'ASUS',
  '2C:FD:A1': 'ASUS',
  'AC:9E:17': 'ASUS Router',
  'D8:50:E6': 'ASUS',
  '00:1E:8C': 'ASUS',
  '30:9C:23': 'MSI',
  'D8:CB:8A': 'MSI',
  '44:8A:5B': 'MSI',
  '00:D8:61': 'MSI',
  '70:85:C2': 'ASRock',
  'A8:A1:59': 'ASRock',
  '00:1B:21': 'Intel',
  '3C:97:0E': 'Intel / Lenovo',
  '8C:8D:28': 'Intel Wireless',
  'A4:4C:C8': 'Dell',
  'F8:BC:12': 'Dell',
  '00:14:22': 'Dell',
  '3C:D9:2B': 'HP',
  '94:57:A5': 'HP',
  '00:1E:68': 'Realtek',
  '52:54:00': 'QEMU / KVM',
  '00:E0:4C': 'Realtek',
  '1C:1B:0D': 'Gigabyte / Realtek',
  'C0:25:E9': 'TP-Link',
  '50:C7:BF': 'TP-Link',
  '98:DA:C4': 'TP-Link',
  'EC:08:6B': 'TP-Link',
  'A0:63:91': 'Netgear',
  '20:E5:2A': 'Netgear',
  'C4:04:15': 'Netgear',
  '74:83:C2': 'Ubiquiti',
  'FC:EC:DA': 'Ubiquiti',
  '80:2A:A8': 'Ubiquiti',
  '24:5A:4C': 'Ubiquiti',
  '00:17:88': 'Philips Hue',
  '44:65:0D': 'Amazon',
  '68:54:FD': 'Amazon Echo',
  'F0:27:2D': 'Amazon',
  '00:16:6C': 'Samsung',
  '38:01:95': 'Samsung',
  '8C:F5:A3': 'Samsung',
  'CC:07:AB': 'Samsung',
  '00:1F:E2': 'LG Electronics',
  'A8:23:FE': 'LG Smart TV',
  '00:04:1F': 'Sony PlayStation',
  '70:9E:29': 'Sony PlayStation',
  'F8:46:1C': 'Sony PlayStation',
  '98:B6:E9': 'Nintendo',
  '00:17:AB': 'Nintendo',
  '64:CC:2E': 'Xiaomi',
  '78:11:DC': 'Xiaomi'
};

function normalizeMac(mac) {
  const clean = String(mac || '').trim().toUpperCase().replace(/-/g, ':');
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(clean)) return '';
  return clean;
}

function lookupMacVendor(mac) {
  const norm = normalizeMac(mac);
  if (!norm) return 'Unknown Vendor';
  const prefix = norm.slice(0, 8);
  if (OUI_VENDOR_MAP[prefix]) return OUI_VENDOR_MAP[prefix];
  const firstOctet = parseInt(norm.slice(0, 2), 16);
  // Locally administered bit (bit 1 of first octet) -> randomized mobile/privacy MAC
  if (Number.isFinite(firstOctet) && (firstOctet & 0x02) !== 0) {
    return 'Randomized / Private MAC (Phone or Tablet)';
  }
  return 'Generic Network Device';
}

function classifyLanDevice({ ip, vendor, hostname, isGateway, isLocalHost }) {
  if (isGateway) return 'Router / Gateway';
  if (isLocalHost) return 'This PC';
  const joined = `${vendor} ${hostname}`.toLowerCase();
  if (/router|ubiquiti|tp-link|netgear|asus router|gateway/.test(joined)) return 'Router / AP';
  if (/playstation|xbox|nintendo/.test(joined)) return 'Game Console';
  if (/apple|samsung|xiaomi|private mac|phone|pixel|iphone|ipad|android/.test(joined)) return 'Phone / Mobile';
  if (/tv|hue|echo|nest|amazon|lg smart|chromecast|roku/.test(joined)) return 'Smart TV / IoT';
  if (/intel|realtek|dell|hp|lenovo|msi|gigabyte|asrock|asus|microsoft|desktop|laptop/.test(joined)) return 'PC / Workstation';
  return 'Network Device';
}

function parseArpOutput(rawText, { localIps = [], gatewayIp = '' } = {}) {
  const lines = String(rawText || '').split(/\r?\n/);
  const seen = new Map();
  const localSet = new Set(localIps);

  for (const line of lines) {
    const match = line.match(/^\s*(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})\s+(\S+)/);
    if (!match) continue;
    const ip = match[1];
    const mac = normalizeMac(match[2]);
    const entryType = match[3].toLowerCase();

    // Filter out multicast / broadcast / link-local noise
    if (!mac || mac === 'FF:FF:FF:FF:FF:FF' || mac.startsWith('01:00:5E') || mac.startsWith('33:33:')) continue;
    const firstOctet = Number(ip.split('.')[0]);
    if (firstOctet >= 224 || ip.endsWith('.255') || ip.startsWith('169.254.')) continue;

    if (!seen.has(ip)) {
      const vendor = lookupMacVendor(mac);
      const isGateway = Boolean(gatewayIp && ip === gatewayIp);
      const isLocalHost = localSet.has(ip);
      seen.set(ip, {
        ip,
        mac,
        vendor,
        hostname: isLocalHost ? os.hostname() : '',
        type: entryType,
        isGateway,
        isLocalHost,
        deviceClass: classifyLanDevice({ ip, vendor, hostname: isLocalHost ? os.hostname() : '', isGateway, isLocalHost }),
        latencyMs: isLocalHost ? 0 : null
      });
    }
  }

  return Array.from(seen.values()).sort((a, b) => {
    if (a.isGateway !== b.isGateway) return a.isGateway ? -1 : 1;
    if (a.isLocalHost !== b.isLocalHost) return a.isLocalHost ? -1 : 1;
    const aParts = a.ip.split('.').map(Number);
    const bParts = b.ip.split('.').map(Number);
    for (let i = 0; i < 4; i++) {
      if (aParts[i] !== bParts[i]) return aParts[i] - bParts[i];
    }
    return 0;
  });
}

function ipv4ToInt(ip) {
  const parts = String(ip || '').trim().split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

function intToIpv4(num) {
  const n = num >>> 0;
  return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
}

function netmaskToPrefix(netmask) {
  const maskInt = ipv4ToInt(netmask);
  if (maskInt === null) return 24;
  let bits = 0;
  for (let i = 31; i >= 0; i--) {
    if ((maskInt & (1 << i)) !== 0) bits++;
    else break;
  }
  return bits;
}

function isIpInSubnet(ip, networkAddr, netmask) {
  const ipInt = ipv4ToInt(ip);
  const netInt = ipv4ToInt(networkAddr);
  const maskInt = ipv4ToInt(netmask);
  if (ipInt === null || netInt === null || maskInt === null) return false;
  return ((ipInt & maskInt) >>> 0) === ((netInt & maskInt) >>> 0);
}

async function runBoundedConcurrency(items, limit, fn) {
  if (!Array.isArray(items) || items.length === 0) return;
  let idx = 0;
  const count = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: count }, async () => {
    while (idx < items.length) {
      const item = items[idx++];
      try { await fn(item); } catch {}
    }
  }));
}

async function detectDefaultGatewayWindows() {
  if (process.platform !== 'win32') return '';
  try {
    const { stdout } = await execFileAsync(resolveSystemBinary('route.exe'), ['print', '0.0.0.0'], {
      timeout: 3500,
      windowsHide: true
    });
    const m = String(stdout || '').match(/0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

async function probePingOnce(ip) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
  const args = process.platform === 'win32'
    ? ['-n', '1', '-w', '350', ip]
    : ['-c', '1', '-W', '1', ip];
  const bin = process.platform === 'win32' ? resolveSystemBinary('ping.exe') : 'ping';
  const t0 = Date.now();
  try {
    const { stdout } = await execFileAsync(bin, args, { timeout: 900, windowsHide: true });
    const m = String(stdout || '').match(/time[=<]\s*([\d.]+)\s*ms/i);
    if (m) return Math.max(1, Math.round(Number(m[1])));
    return Math.max(1, Date.now() - t0);
  } catch {
    return null;
  }
}

async function scanLanDevices() {
  const startedAt = Date.now();
  const ifaces = os.networkInterfaces();
  const candidates = [];
  const localIps = [];

  for (const [, entries] of Object.entries(ifaces)) {
    for (const info of entries || []) {
      if (info && info.family === 'IPv4' && !info.internal) {
        localIps.push(info.address);
        candidates.push({
          address: info.address,
          netmask: info.netmask || '255.255.255.0',
          mac: normalizeMac(info.mac || '')
        });
      }
    }
  }

  const gatewayIp = await detectDefaultGatewayWindows();

  // Prefer the interface whose real subnet contains the default gateway
  let primaryIface = gatewayIp
    ? candidates.find((c) => isIpInSubnet(gatewayIp, c.address, c.netmask))
    : null;
  if (!primaryIface && candidates.length > 0) primaryIface = candidates[0];

  const primaryLocalIp = primaryIface?.address || localIps[0] || '';
  const primaryNetmask = primaryIface?.netmask || '255.255.255.0';
  const primaryPrefix = netmaskToPrefix(primaryNetmask);
  const localMac = primaryIface?.mac || '';
  let subnetDisplay = 'Local LAN';

  if (primaryIface) {
    const ipInt = ipv4ToInt(primaryIface.address);
    const maskInt = ipv4ToInt(primaryNetmask);
    if (ipInt !== null && maskInt !== null) {
      const netInt = (ipInt & maskInt) >>> 0;
      const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
      subnetDisplay = `${intToIpv4(netInt)}/${primaryPrefix}`;

      // Bounded gentle quick sweep of up to 24 host addresses + gateway to refresh ARP cache
      const quickTargets = new Set();
      if (gatewayIp && isIpInSubnet(gatewayIp, primaryIface.address, primaryNetmask)) {
        quickTargets.add(gatewayIp);
      }
      const firstHost = netInt + 1;
      const lastHost = Math.min(bcastInt - 1, firstHost + 23);
      for (let h = firstHost; h <= lastHost; h++) {
        const candidateIp = intToIpv4(h);
        if (candidateIp !== primaryLocalIp) quickTargets.add(candidateIp);
      }
      await runBoundedConcurrency(Array.from(quickTargets), 6, (ip) => probePingOnce(ip));
    }
  }

  let arpRaw = '';
  try {
    const bin = process.platform === 'win32' ? resolveSystemBinary('arp.exe') : 'arp';
    const { stdout } = await execFileAsync(bin, ['-a'], { timeout: 5000, windowsHide: true });
    arpRaw = String(stdout || '');
  } catch {
    arpRaw = '';
  }

  const devices = parseArpOutput(arpRaw, { localIps, gatewayIp });

  // Ensure this PC is always represented in the list
  if (primaryLocalIp && !devices.some((d) => d.isLocalHost)) {
    const vendor = lookupMacVendor(localMac);
    devices.unshift({
      ip: primaryLocalIp,
      mac: localMac || 'LOCAL-ADAPTER',
      vendor,
      hostname: os.hostname(),
      type: 'local',
      isGateway: false,
      isLocalHost: true,
      deviceClass: 'This PC',
      latencyMs: 0
    });
  }

  // Enrich up to 24 discovered devices with bounded concurrency for reverse DNS + latency
  await runBoundedConcurrency(devices.slice(0, 24), 6, async (dev) => {
    if (!dev.isLocalHost) {
      const [ms, hosts] = await Promise.all([
        probePingOnce(dev.ip),
        dns.reverse(dev.ip).catch(() => [])
      ]);
      if (ms !== null) dev.latencyMs = ms;
      if (Array.isArray(hosts) && hosts[0]) {
        dev.hostname = String(hosts[0]).replace(/\.local\.?$/i, '');
        dev.deviceClass = classifyLanDevice(dev);
      }
    }
  });

  return {
    ok: true,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    subnet: subnetDisplay,
    gatewayIp: gatewayIp || null,
    localIp: primaryLocalIp || null,
    devices
  };
}

// ---------------------------------------------------------------------------
// #8b Startup Watchdog (Baseline Snapshot + New Persistence Diff)
// ---------------------------------------------------------------------------
function getWatchdogPath() {
  const dir = getCanonicalUserDataDir();
  return path.join(dir, 'startup_watchdog_baseline.json');
}

function startupEntryKey(item) {
  const name = String(item?.name || '').trim().toLowerCase();
  const loc = String(item?.location || '').trim().toLowerCase();
  return `${name}::${loc}`;
}

function diffStartupSnapshot(currentItems = [], baselineItems = []) {
  const curList = Array.isArray(currentItems) ? currentItems.filter(Boolean) : [];
  const baseList = Array.isArray(baselineItems) ? baselineItems.filter(Boolean) : [];
  const baseByKey = new Map(baseList.map((item) => [startupEntryKey(item), item]));
  const curByKey = new Map(curList.map((item) => [startupEntryKey(item), item]));

  const newEntries = [];
  const changedEntries = [];
  for (const item of curList) {
    const key = startupEntryKey(item);
    const prev = baseByKey.get(key);
    if (!prev) {
      newEntries.push(item);
    } else {
      const prevCmd = String(prev.command || '').trim();
      const curCmd = String(item.command || '').trim();
      const prevEnabled = prev.enabled !== false;
      const curEnabled = item.enabled !== false;
      if (prevCmd !== curCmd || prevEnabled !== curEnabled) {
        changedEntries.push({
          ...item,
          previousCommand: prevCmd,
          previousEnabled: prevEnabled,
          changeType: prevCmd !== curCmd && prevEnabled !== curEnabled
            ? 'command_and_state'
            : (prevCmd !== curCmd ? 'command' : 'enabled')
        });
      }
    }
  }
  const removedEntries = baseList.filter((item) => !curByKey.has(startupEntryKey(item)));
  return { newEntries, removedEntries, changedEntries };
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function getStartupWatchdogStatus(currentItems = []) {
  const filePath = getWatchdogPath();
  const saved = readJsonSafe(filePath);
  const curList = Array.isArray(currentItems) ? currentItems.filter(Boolean) : [];

  if (!saved || !Array.isArray(saved.entries)) {
    const initial = {
      version: 1,
      updatedAt: new Date().toISOString(),
      entries: curList.map((i) => ({
        name: String(i.name || ''),
        location: String(i.location || ''),
        command: String(i.command || ''),
        enabled: i.enabled !== false
      }))
    };
    try { writeJsonAtomic(filePath, initial); } catch {}
    return {
      ok: true,
      hasBaseline: true,
      baselineInitializedNow: true,
      baselineUpdatedAt: initial.updatedAt,
      totalTracked: curList.length,
      newEntries: [],
      removedEntries: [],
      changedEntries: []
    };
  }

  const { newEntries, removedEntries, changedEntries } = diffStartupSnapshot(curList, saved.entries);
  return {
    ok: true,
    hasBaseline: true,
    baselineInitializedNow: false,
    baselineUpdatedAt: saved.updatedAt || null,
    totalTracked: saved.entries.length,
    newEntries,
    removedEntries,
    changedEntries
  };
}

function recordStartupWatchdogTimeline(diffResult, userDataPath) {
  if (!diffResult || typeof diffResult !== 'object') return 0;
  const rigTrends = require('./rig-trends');
  let recorded = 0;
  for (const item of (Array.isArray(diffResult.newEntries) ? diffResult.newEntries : [])) {
    rigTrends.recordStartupTimelineEvent({
      eventType: 'added',
      name: item?.name,
      location: item?.location,
      command: item?.command,
      enabled: item?.enabled !== false
    }, userDataPath);
    recorded++;
  }
  for (const item of (Array.isArray(diffResult.removedEntries) ? diffResult.removedEntries : [])) {
    rigTrends.recordStartupTimelineEvent({
      eventType: 'removed',
      name: item?.name,
      location: item?.location,
      command: item?.command,
      enabled: item?.enabled !== false
    }, userDataPath);
    recorded++;
  }
  for (const item of (Array.isArray(diffResult.changedEntries) ? diffResult.changedEntries : [])) {
    rigTrends.recordStartupTimelineEvent({
      eventType: item?.changeType || 'command_changed',
      name: item?.name,
      location: item?.location,
      command: item?.command,
      previousCommand: item?.previousCommand,
      enabled: item?.enabled !== false,
      previousEnabled: item?.previousEnabled
    }, userDataPath);
    recorded++;
  }
  return recorded;
}

function saveStartupWatchdogBaseline(currentItems = []) {
  const curList = Array.isArray(currentItems) ? currentItems.filter(Boolean) : [];
  const snapshot = {
    version: 1,
    updatedAt: new Date().toISOString(),
    entries: curList.map((i) => ({
      name: String(i.name || ''),
      location: String(i.location || ''),
      command: String(i.command || ''),
      enabled: i.enabled !== false
    }))
  };
  writeJsonAtomic(getWatchdogPath(), snapshot);
  return {
    ok: true,
    baselineUpdatedAt: snapshot.updatedAt,
    totalTracked: snapshot.entries.length,
    newEntries: [],
    removedEntries: []
  };
}

// ---------------------------------------------------------------------------
// #9 Windows Power Plan Intelligence & 1-Click Switcher
// ---------------------------------------------------------------------------
function parsePowerPlans(rawOutput) {
  const lines = String(rawOutput || '').split(/\r?\n/);
  const plans = [];
  for (const line of lines) {
    const m = line.match(/Power Scheme GUID:\s*([0-9a-fA-F-]{36})\s*\(([^)]+)\)\s*(\*)?/i);
    if (!m) continue;
    const guid = m[1].toLowerCase();
    const name = m[2].trim();
    const active = Boolean(m[3]);
    let profileType = 'custom';
    if (/ultimate/i.test(name)) profileType = 'ultimate';
    else if (/high performance/i.test(name)) profileType = 'performance';
    else if (/power saver|eco/i.test(name)) profileType = 'saver';
    else if (/balanced/i.test(name)) profileType = 'balanced';
    plans.push({ guid, name, active, profileType });
  }
  return plans;
}

async function listPowerPlans() {
  if (process.platform !== 'win32') {
    return {
      ok: true,
      supported: false,
      plans: [
        { guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Balanced', active: true, profileType: 'balanced' },
        { guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', name: 'High performance', active: false, profileType: 'performance' },
        { guid: 'a1841308-3541-4fab-bc81-f71556f20b4a', name: 'Power saver', active: false, profileType: 'saver' }
      ]
    };
  }
  try {
    const { stdout } = await execFileAsync(resolveSystemBinary('powercfg.exe'), ['/list'], { timeout: 5000, windowsHide: true });
    const plans = parsePowerPlans(stdout);
    return { ok: true, supported: true, plans };
  } catch (err) {
    return { ok: false, supported: true, plans: [], error: err?.message || 'Unable to query Windows power plans.' };
  }
}

async function setActivePowerPlan(guid) {
  const cleanGuid = String(guid || '').trim().toLowerCase();
  if (!POWER_GUID_REGEX.test(cleanGuid)) {
    return { ok: false, error: 'Invalid Windows power plan GUID.' };
  }
  if (process.platform !== 'win32') {
    return { ok: true, activeGuid: cleanGuid, simulated: true };
  }
  try {
    await execFileAsync(resolveSystemBinary('powercfg.exe'), ['/setactive', cleanGuid], { timeout: 5000, windowsHide: true });
    const updated = await listPowerPlans();
    return { ok: true, activeGuid: cleanGuid, plans: updated.plans || [] };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to activate selected power plan.' };
  }
}

// ---------------------------------------------------------------------------
// #6 SMART Early Failure Warning Enrichment
// ---------------------------------------------------------------------------
function evaluateSmartWarnings(drive) {
  const warnings = [];
  if (!drive || typeof drive !== 'object') return warnings;
  const wear = typeof drive.wearPercent === 'number' ? drive.wearPercent : (typeof drive.remainingLifePercent === 'number' ? 100 - drive.remainingLifePercent : null);
  const temp = typeof drive.temperatureC === 'number' ? drive.temperatureC : null;
  const mediaErrors = (Number(drive.readErrorsTotal) || 0) + (Number(drive.writeErrorsTotal) || 0);

  if (mediaErrors > 0) {
    warnings.push({ severity: 'critical', message: `${mediaErrors} storage media error(s) logged — back up critical files immediately.` });
  }
  if (wear !== null && wear >= 80) {
    warnings.push({ severity: 'critical', message: `Flash wear at ${wear}% — drive approaching rated TBW endurance limit.` });
  } else if (wear !== null && wear >= 60) {
    warnings.push({ severity: 'warning', message: `Moderate flash wear (${wear}%) — schedule regular backups.` });
  }
  if (temp !== null && temp >= 70) {
    warnings.push({ severity: 'critical', message: `Drive temperature high (${temp}°C) — check NVMe heatsink and case airflow.` });
  } else if (temp !== null && temp >= 60) {
    warnings.push({ severity: 'warning', message: `Drive running warm (${temp}°C) under load.` });
  }
  if (drive.grade === 'Critical' || String(drive.healthStatus || '').toLowerCase() === 'unhealthy') {
    warnings.push({ severity: 'critical', message: 'Windows Storage Reliability reported degraded/unhealthy disk state.' });
  }
  return warnings;
}

// ---------------------------------------------------------------------------
// #10 Quick Rig Benchmark (CPU + RAM Bandwidth + SSD Sequential/Random I/O)
// ---------------------------------------------------------------------------
function getBenchmarkHistoryPath() {
  return path.join(getCanonicalUserDataDir(), 'rig_benchmarks.json');
}

function computeBenchmarkDelta(current, baseline) {
  if (!current || !baseline) return null;
  const pct = (curVal, baseVal) => {
    const c = Number(curVal) || 0;
    const b = Number(baseVal) || 0;
    if (b <= 0) return 0;
    return Number((((c - b) / b) * 100).toFixed(1));
  };
  return {
    overallPct: pct(current.overallScore, baseline.overallScore),
    cpuPct: pct(current.cpu?.score, baseline.cpu?.score),
    ramPct: pct(current.ram?.bandwidthMBs, baseline.ram?.bandwidthMBs),
    ssdSeqPct: pct(current.ssd?.seqReadMBs, baseline.ssd?.seqReadMBs),
    ssdWritePct: pct(current.ssd?.seqWriteMBs, baseline.ssd?.seqWriteMBs)
  };
}

function getRigBenchmarkState() {
  const saved = readJsonSafe(getBenchmarkHistoryPath());
  const baseline = saved?.baseline || null;
  const history = Array.isArray(saved?.history) ? saved.history.slice(0, 20) : [];
  const latest = history[0] || null;
  return {
    ok: true,
    baseline,
    history,
    latest,
    delta: computeBenchmarkDelta(latest, baseline)
  };
}

function saveRigBenchmarkBaseline(run) {
  if (!run || typeof run !== 'object' || !run.overallScore) {
    return { ok: false, error: 'Valid benchmark run required to set baseline.' };
  }
  const filePath = getBenchmarkHistoryPath();
  const saved = readJsonSafe(filePath) || { baseline: null, history: [] };
  saved.baseline = { ...run, savedAsBaselineAt: new Date().toISOString() };
  writeJsonAtomic(filePath, saved);
  return {
    ok: true,
    baseline: saved.baseline,
    history: saved.history || [],
    delta: computeBenchmarkDelta(saved.history?.[0] || run, saved.baseline)
  };
}

function clearRigBenchmarkHistory() {
  const filePath = getBenchmarkHistoryPath();
  const saved = readJsonSafe(filePath) || { baseline: null, history: [] };
  saved.history = [];
  writeJsonAtomic(filePath, saved);
  return { ok: true, baseline: saved.baseline || null, history: [], delta: null };
}

const BENCHMARK_WORKER_SOURCE = `
const { parentPort, workerData } = require('worker_threads');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

(function run() {
  const cpuStart = process.hrtime.bigint();
  let hashIterations = 0;
  let digestBuf = Buffer.from('skullneel-pc-suite-rig-benchmark-seed-v2');
  const cpuDeadline = Date.now() + 650;
  while (Date.now() < cpuDeadline) {
    for (let i = 0; i < 600; i++) {
      digestBuf = crypto.createHash('sha256').update(digestBuf).digest();
    }
    hashIterations += 600;
  }
  const cpuSec = Math.max(0.05, Number(process.hrtime.bigint() - cpuStart) / 1e9);
  const cpuOpsPerSec = Math.round(hashIterations / cpuSec);
  const cpuScore = Math.max(100, Math.round((cpuOpsPerSec / 180) * Math.max(1, Math.min(32, os.cpus()?.length || 4)) * 0.25));

  const chunkBytes = 16 * 1024 * 1024;
  const srcBuf = Buffer.allocUnsafe(chunkBytes);
  const dstBuf = Buffer.allocUnsafe(chunkBytes);
  srcBuf.fill(0x5a);
  const ramStart = process.hrtime.bigint();
  let ramPasses = 0;
  const ramDeadline = Date.now() + 550;
  while (Date.now() < ramDeadline) {
    srcBuf.copy(dstBuf, 0, 0, chunkBytes);
    ramPasses += 1;
  }
  const ramSec = Math.max(0.02, Number(process.hrtime.bigint() - ramStart) / 1e9);
  const ramBandwidthMBs = Math.round((ramPasses * (chunkBytes * 2)) / (1024 * 1024) / ramSec);
  const ramScore = Math.max(100, Math.round(ramBandwidthMBs / 8));

  const benchFile = path.join(workerData.tmpDir || os.tmpdir(), 'sn_rig_bench_' + workerData.nonce + '.tmp');
  const ioBlock = Buffer.alloc(4 * 1024 * 1024, 0x3c);
  const totalBlocks = 16;
  let seqWriteMBs = 0;
  let seqReadMBs = 0;
  let random4kIops = 0;

  try {
    const wStart = process.hrtime.bigint();
    const wFd = fs.openSync(benchFile, 'wx', 0o600);
    try {
      for (let i = 0; i < totalBlocks; i++) {
        fs.writeSync(wFd, ioBlock, 0, ioBlock.length, i * ioBlock.length);
      }
      fs.fsyncSync(wFd);
    } finally {
      fs.closeSync(wFd);
    }
    const wSec = Math.max(0.01, Number(process.hrtime.bigint() - wStart) / 1e9);
    seqWriteMBs = Math.round(((totalBlocks * ioBlock.length) / (1024 * 1024)) / wSec);

    const readBuf = Buffer.allocUnsafe(ioBlock.length);
    const rStart = process.hrtime.bigint();
    const rFd = fs.openSync(benchFile, 'r');
    try {
      for (let i = 0; i < totalBlocks; i++) {
        fs.readSync(rFd, readBuf, 0, readBuf.length, i * readBuf.length);
      }
      const smallBuf = Buffer.allocUnsafe(4096);
      const maxOffset = (totalBlocks * ioBlock.length) - 4096;
      const randStart = process.hrtime.bigint();
      const randOps = 512;
      for (let i = 0; i < randOps; i++) {
        const pos = ((i * 7919 * 4096) % maxOffset);
        fs.readSync(rFd, smallBuf, 0, 4096, pos);
      }
      const randSec = Math.max(0.002, Number(process.hrtime.bigint() - randStart) / 1e9);
      random4kIops = Math.round(randOps / randSec);
    } finally {
      fs.closeSync(rFd);
    }
    const rSec = Math.max(0.01, Number(process.hrtime.bigint() - rStart) / 1e9);
    seqReadMBs = Math.round(((totalBlocks * ioBlock.length) / (1024 * 1024)) / rSec);
  } finally {
    try { if (fs.existsSync(benchFile)) fs.unlinkSync(benchFile); } catch {}
  }

  parentPort.postMessage({ cpuScore, cpuOpsPerSec, ramScore, ramBandwidthMBs, seqWriteMBs, seqReadMBs, random4kIops });
})();
`;

function runBenchmarkInWorker() {
  return new Promise((resolve, reject) => {
    const nonce = crypto.randomBytes(8).toString('hex');
    const worker = new Worker(BENCHMARK_WORKER_SOURCE, {
      eval: true,
      workerData: { tmpDir: os.tmpdir(), nonce }
    });
    let settled = false;
    worker.once('message', (msg) => {
      settled = true;
      resolve(msg);
    });
    worker.once('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    worker.once('exit', (code) => {
      if (!settled && code !== 0) {
        settled = true;
        reject(new Error(`Benchmark worker exited with code ${code}`));
      }
    });
  });
}

async function runQuickRigBenchmark(options = {}) {
  const startedAt = Date.now();
  let metrics;
  try {
    metrics = await runBenchmarkInWorker();
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Quick rig benchmark worker failed.'
    };
  }

  let ioMode = 'buffered_os_cache';
  let pageCacheNote = 'Cached OS read timing may reflect RAM page cache on a 64 MB sample.';
  if (typeof options.unbufferedBenchFn === 'function') {
    try {
      const directRes = await options.unbufferedBenchFn();
      if (directRes && Number.isFinite(Number(directRes.seqReadMBs)) && Number(directRes.seqReadMBs) > 0) {
        metrics.seqReadMBs = Math.round(Number(directRes.seqReadMBs));
        if (Number.isFinite(Number(directRes.seqWriteMBs)) && Number(directRes.seqWriteMBs) > 0) {
          metrics.seqWriteMBs = Math.round(Number(directRes.seqWriteMBs));
        }
        if (Number.isFinite(Number(directRes.random4kIops)) && Number(directRes.random4kIops) > 0) {
          metrics.random4kIops = Math.round(Number(directRes.random4kIops));
        }
        ioMode = 'unbuffered_direct';
        pageCacheNote = 'Measured with unbuffered direct I/O bypassing OS page cache.';
      }
    } catch {}
  }

  const { cpuScore, cpuOpsPerSec, ramScore, ramBandwidthMBs, seqWriteMBs, seqReadMBs, random4kIops } = metrics;
  const ssdScore = Math.max(100, Math.round((seqReadMBs * 0.45 + seqWriteMBs * 0.45 + Math.min(random4kIops, 120000) * 0.01)));
  const overallScore = Math.round(cpuScore * 0.4 + ramScore * 0.3 + ssdScore * 0.3);

  const run = {
    id: `bench-${Date.now()}`,
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    overallScore,
    executionMode: 'worker_thread',
    cpu: {
      score: cpuScore,
      opsPerSec: cpuOpsPerSec,
      cores: os.cpus()?.length || 1,
      model: os.cpus()?.[0]?.model || 'System CPU'
    },
    ram: {
      score: ramScore,
      bandwidthMBs: ramBandwidthMBs,
      totalGB: Math.round(os.totalmem() / (1024 ** 3))
    },
    ssd: {
      score: ssdScore,
      seqReadMBs,
      seqWriteMBs,
      random4kIops,
      ioMode,
      pageCacheNote
    }
  };

  const filePath = getBenchmarkHistoryPath();
  const saved = readJsonSafe(filePath) || { baseline: null, history: [] };
  saved.history = [run, ...(Array.isArray(saved.history) ? saved.history : [])].slice(0, 20);
  if (!saved.baseline) {
    saved.baseline = { ...run, savedAsBaselineAt: run.timestamp };
  }
  try { writeJsonAtomic(filePath, saved); } catch {}
  try {
    require('./rig-trends').recordBenchmarkTrend(run, options.userDataPath);
  } catch {}

  return {
    ok: true,
    run,
    baseline: saved.baseline,
    history: saved.history,
    delta: computeBenchmarkDelta(run, saved.baseline)
  };
}

// ---------------------------------------------------------------------------
// #11 Game Clips & Captures Manager (Xbox / ShadowPlay / OBS / Steam / AMD)
// ---------------------------------------------------------------------------
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.avi', '.mov', '.webm', '.flv', '.ts']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function classifyCaptureSource(filePath) {
  const lower = String(filePath || '').toLowerCase();
  if (lower.includes('\\captures\\') || lower.includes('/captures/')) return 'Xbox Game Bar';
  if (lower.includes('nvidia') || lower.includes('shadowplay') || lower.includes('geforce') || /dvr\s*\d/i.test(lower)) return 'NVIDIA ShadowPlay';
  if (lower.includes('obs') || /^\d{4}-\d{2}-\d{2}\s\d{2}-\d{2}-\d{2}/.test(path.basename(lower))) return 'OBS Studio';
  if (lower.includes('steam') || lower.includes('\\760\\') || lower.includes('gamerecordings')) return 'Steam Captures';
  if (lower.includes('medal')) return 'Medal.tv';
  if (lower.includes('radeon') || lower.includes('relive')) return 'AMD ReLive';
  return 'Game Capture';
}

function getAllowedCaptureRoots() {
  const home = os.homedir();
  const roots = [
    path.join(home, 'Videos', 'Captures'),
    path.join(home, 'Videos'),
    path.join(home, 'Pictures', 'Screenshots'),
    'C:\\Program Files (x86)\\Steam\\userdata',
    'C:\\Program Files\\Steam\\userdata'
  ];
  const valid = [];
  for (const r of roots) {
    try {
      const lst = fs.lstatSync(r);
      if (lst.isSymbolicLink() || !lst.isDirectory()) continue;
      valid.push(fs.realpathSync(r));
    } catch {}
  }
  return valid;
}

function isSteamUserdataPath(targetPath) {
  const norm = String(targetPath || '').replace(/\//g, '\\').toLowerCase();
  return norm.includes('\\steam\\userdata\\') || norm.endsWith('\\steam\\userdata');
}

function isAllowedSteamCaptureSubpath(targetPath) {
  const norm = String(targetPath || '').replace(/\//g, '\\').toLowerCase();
  const idx = norm.indexOf('\\steam\\userdata\\');
  if (idx === -1) return true;
  const rel = norm.slice(idx + '\\steam\\userdata\\'.length);
  return /^\d+\\(?:760\\remote\\(?:\d+\\)?screenshots|gamerecordings)(?:\\|$)/.test(rel);
}

function isPathInsideAllowedCaptureRoots(targetPath, allowedRoots) {
  const resolved = path.resolve(String(targetPath || ''));
  return allowedRoots.some((root) => {
    const r = path.resolve(root);
    return resolved.toLowerCase().startsWith((r + path.sep).toLowerCase());
  });
}

async function scanGameCaptures({ maxFiles = 250, maxEntries = 20000, maxDepth = 4, timeoutMs = 8000 } = {}) {
  const startedAt = Date.now();
  const roots = getAllowedCaptureRoots();
  const clips = [];
  const seen = new Set();
  let scannedEntries = 0;
  let truncated = false;

  const isTimedOut = () => (Date.now() - startedAt) >= timeoutMs;

  const walk = async (dir, depth) => {
    if (depth > maxDepth || clips.length >= maxFiles * 2 || scannedEntries >= maxEntries || isTimedOut()) {
      if (scannedEntries >= maxEntries || isTimedOut()) truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (scannedEntries >= maxEntries || isTimedOut() || clips.length >= maxFiles * 2) {
        if (scannedEntries >= maxEntries || isTimedOut()) truncated = true;
        return;
      }
      scannedEntries++;
      const fullPath = path.join(dir, ent.name);
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        // Keep Steam scan strictly focused on screenshots/recordings folders
        if (isSteamUserdataPath(dir)) {
          const ln = ent.name.toLowerCase();
          if (depth >= 1 && !['760', 'remote', 'screenshots', 'gamerecordings'].includes(ln) && !/^\d+$/.test(ln)) continue;
        }
        await walk(fullPath, depth + 1);
      } else if (ent.isFile()) {
        if (isSteamUserdataPath(fullPath) && !isAllowedSteamCaptureSubpath(fullPath)) continue;
        const ext = path.extname(ent.name).toLowerCase();
        const isVideo = VIDEO_EXTS.has(ext);
        const isImage = IMAGE_EXTS.has(ext);
        if (!isVideo && !isImage) continue;
        const normKey = fullPath.toLowerCase();
        if (seen.has(normKey)) continue;
        try {
          const st = await fs.promises.lstat(fullPath);
          if (st.isSymbolicLink() || !st.isFile()) continue;
          // Skip tiny thumbnails; keep real clips (>= 1 MB) or high-res screenshots (>= 256 KB)
          if (isVideo && st.size < 1024 * 1024) continue;
          if (isImage && st.size < 256 * 1024) continue;
          seen.add(normKey);
          clips.push({
            id: crypto.createHash('sha1').update(normKey).digest('hex').slice(0, 12),
            name: ent.name,
            path: fullPath,
            folder: path.dirname(fullPath),
            sizeBytes: st.size,
            modifiedAt: st.mtime.toISOString(),
            mediaType: isVideo ? 'video' : 'screenshot',
            ext: ext.replace('.', '').toUpperCase(),
            source: classifyCaptureSource(fullPath)
          });
        } catch {}
      }
    }
  };

  for (const root of roots) {
    if (scannedEntries >= maxEntries || isTimedOut()) {
      truncated = true;
      break;
    }
    await walk(root, 0);
  }

  clips.sort((a, b) => b.sizeBytes - a.sizeBytes);
  const trimmed = clips.slice(0, maxFiles);
  const totalBytes = trimmed.reduce((acc, c) => acc + c.sizeBytes, 0);
  const bySource = {};
  for (const c of trimmed) {
    bySource[c.source] = (bySource[c.source] || 0) + 1;
  }

  return {
    ok: true,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    scannedRoots: roots,
    scannedEntries,
    truncated,
    totalCount: trimmed.length,
    totalBytes,
    bySource,
    clips: trimmed
  };
}

async function deleteGameCaptures(filePaths = [], { permanent = false } = {}) {
  const list = Array.isArray(filePaths) ? filePaths.filter((p) => typeof p === 'string' && p.trim()) : [];
  const roots = getAllowedCaptureRoots();
  let shell = null;
  try { shell = require('electron').shell; } catch {}

  const deleted = [];
  const failed = [];
  let reclaimedBytes = 0;

  for (const fp of list) {
    if (!isPathInsideAllowedCaptureRoots(fp, roots)) {
      failed.push({ path: fp, error: 'Refused: file is outside user capture directories.' });
      continue;
    }
    if (!isAllowedSteamCaptureSubpath(fp)) {
      failed.push({ path: fp, error: 'Refused: Steam path is outside screenshots or recordings.' });
      continue;
    }
    if (!isSteamUserdataPath(fp) && anticheatGuard.isProtectedPath(fp)) {
      failed.push({ path: fp, error: 'Refused: path is protected by anti-cheat/game safety guard.' });
      continue;
    }
    try {
      const lst = fs.lstatSync(fp);
      if (lst.isSymbolicLink() || !lst.isFile()) {
        failed.push({ path: fp, error: 'Refused: target is a symlink or non-file.' });
        continue;
      }
      const realFp = fs.realpathSync(fp);
      if (!isPathInsideAllowedCaptureRoots(realFp, roots)) {
        failed.push({ path: fp, error: 'Refused: resolved target is outside user capture directories.' });
        continue;
      }
      if (!isAllowedSteamCaptureSubpath(realFp) || (!isSteamUserdataPath(realFp) && anticheatGuard.isProtectedPath(realFp))) {
        failed.push({ path: fp, error: 'Refused: resolved target is protected.' });
        continue;
      }
      if (!permanent && shell && typeof shell.trashItem === 'function') {
        await shell.trashItem(realFp);
      } else {
        fs.unlinkSync(realFp);
      }
      deleted.push(fp);
      reclaimedBytes += lst.size;
    } catch (err) {
      failed.push({ path: fp, error: err?.message || 'Unable to delete file.' });
    }
  }

  return {
    ok: failed.length === 0 || deleted.length > 0,
    deletedCount: deleted.length,
    reclaimedBytes,
    deleted,
    failed
  };
}

module.exports = {
  lookupMacVendor,
  parseArpOutput,
  scanLanDevices,
  diffStartupSnapshot,
  getStartupWatchdogStatus,
  saveStartupWatchdogBaseline,
  recordStartupWatchdogTimeline,
  parsePowerPlans,
  listPowerPlans,
  setActivePowerPlan,
  evaluateSmartWarnings,
  computeBenchmarkDelta,
  getRigBenchmarkState,
  saveRigBenchmarkBaseline,
  clearRigBenchmarkHistory,
  runQuickRigBenchmark,
  classifyCaptureSource,
  scanGameCaptures,
  deleteGameCaptures
};
