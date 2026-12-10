const os = require('os');
const { runPowerShell, safeStr } = require('./system-info');

const DEFAULT_RIG_CACHE_TTL_MS = 10 * 60 * 1000;

const LAPTOP_CHASSIS_TYPES = new Set([8, 9, 10, 11, 14, 30, 31, 32]);
const DESKTOP_CHASSIS_TYPES = new Set([3, 4, 5, 6, 7, 13, 15, 16, 17, 23, 24, 34, 35]);

const SMBIOS_MEMORY_TYPES = {
  20: 'DDR',
  21: 'DDR2',
  22: 'DDR2 FB-DIMM',
  24: 'DDR3',
  26: 'DDR4',
  27: 'LPDDR',
  28: 'LPDDR2',
  29: 'LPDDR3',
  30: 'LPDDR4',
  34: 'DDR5',
  35: 'LPDDR5'
};

const BUS_TYPE_NAMES = {
  0: 'Unknown',
  1: 'SCSI',
  2: 'ATAPI',
  3: 'ATA',
  4: 'IEEE 1394',
  5: 'SSA',
  6: 'Fibre Channel',
  7: 'USB',
  8: 'RAID',
  9: 'iSCSI',
  10: 'SAS',
  11: 'SATA',
  12: 'SD',
  13: 'MMC',
  14: 'Virtual',
  15: 'File Backed Virtual',
  16: 'Storage Spaces',
  17: 'NVMe',
  18: 'Microsoft Reserved'
};

const MEDIA_TYPE_NAMES = {
  0: 'Unspecified',
  3: 'HDD',
  4: 'SSD',
  5: 'SCM'
};

let cachedProfile = null;
let cachedAt = 0;
let inflightPromise = null;

function toArray(val) {
  if (val === null || val === undefined) return [];
  return Array.isArray(val) ? val : [val];
}

function normalizeArchitecture(rawArch, addressWidth) {
  if (typeof rawArch === 'string') {
    const s = rawArch.trim().toLowerCase();
    if (s === 'x64' || s === 'amd64' || s === 'x86_64') return 'x64';
    if (s === 'arm64' || s === 'aarch64') return 'arm64';
    if (s === 'x86' || s === 'ia32' || s === 'i386') return 'x86';
  }
  const code = Number(rawArch);
  if (code === 12) return 'arm64';
  if (code === 9) return 'x64';
  if (code === 0) return 'x86';
  if (Number(addressWidth) === 64) return 'x64';
  if (Number(addressWidth) === 32) return 'x86';
  if (process.arch === 'arm64') return 'arm64';
  if (process.arch === 'ia32') return 'x86';
  return 'x64';
}

function normalizeVendorName(rawManufacturer) {
  const m = safeStr(rawManufacturer, '').trim();
  if (!m) return 'Unknown';
  /** @type {Array<[RegExp, string]>} */
  const rules = [
    [/asus|asustek/i, 'ASUS'],
    [/micro-star|\bmsi\b/i, 'MSI'],
    [/gigabyte/i, 'Gigabyte'],
    [/asrock/i, 'ASRock'],
    [/\bdell\b/i, 'Dell'],
    [/\bhp\b|hewlett[- ]packard/i, 'HP'],
    [/lenovo/i, 'Lenovo'],
    [/\bacer\b/i, 'Acer'],
    [/intel/i, 'Intel'],
    [/\bamd\b/i, 'AMD'],
    [/nvidia/i, 'NVIDIA'],
    [/evga/i, 'EVGA'],
    [/biostar/i, 'BIOSTAR'],
    [/nzxt/i, 'NZXT'],
    [/razer/i, 'Razer'],
    [/alienware/i, 'Alienware'],
    [/samsung/i, 'Samsung'],
    [/framework/i, 'Framework'],
    [/microsoft/i, 'Microsoft']
  ];
  for (const [re, label] of rules) {
    if (re.test(m)) return label;
  }
  return m;
}

function detectGpuVendor(gpu) {
  const name = safeStr(gpu?.Name ?? gpu?.name, '');
  const compat = safeStr(gpu?.AdapterCompatibility ?? gpu?.adapterCompatibility ?? gpu?.vendor, '');
  const pnp = safeStr(gpu?.PNPDeviceID ?? gpu?.pnpDeviceId, '');
  const combined = `${name} ${compat} ${pnp}`;

  if (/microsoft|basic\s*display|hyper-v|remote\s*display|VEN_1414/i.test(combined)) {
    return 'Microsoft';
  }
  if (/VEN_10DE|nvidia|geforce|\brtx\b|\bgtx\b|quadro|tesla|titan/i.test(combined)) {
    return 'NVIDIA';
  }
  if (/VEN_1002|\bamd\b|radeon|\bati\b/i.test(combined)) {
    return 'AMD';
  }
  if (/VEN_8086|intel|uhd\s*graphics|iris|arc\s*graphics|hd\s*graphics/i.test(combined)) {
    return 'Intel';
  }
  return 'Other';
}

function classifyGpuForm(name, vendor) {
  const n = safeStr(name, '');
  if (vendor === 'Microsoft') {
    return { isIntegrated: false, isDiscrete: false };
  }
  if (vendor === 'NVIDIA') {
    if (/virtual|grid/i.test(n) && !/geforce|rtx|gtx|quadro/i.test(n)) {
      return { isIntegrated: false, isDiscrete: false };
    }
    return { isIntegrated: false, isDiscrete: true };
  }
  if (vendor === 'AMD') {
    if (/\b(rx\s*\d|r[579]\s*\d|vega\s*(56|64|frontier|vii)|radeon\s*pro|firepro|instinct|radeon\s+hd\s+\d{4}|\bxt\b|\bxtx\b)/i.test(n)) {
      return { isIntegrated: false, isDiscrete: true };
    }
    if (/radeon(\(tm\))?\s*graphics|vega\s*\d+\s*graphics|\b(680m|740m|760m|780m|860m|880m|890m)\b/i.test(n)) {
      return { isIntegrated: true, isDiscrete: false };
    }
    return { isIntegrated: false, isDiscrete: true };
  }
  if (vendor === 'Intel') {
    if (/\barc\s+(a\d{3}|b\d{3}|pro)\b/i.test(n)) {
      return { isIntegrated: false, isDiscrete: true };
    }
    return { isIntegrated: true, isDiscrete: false };
  }
  return { isIntegrated: false, isDiscrete: false };
}

function normalizeBiosDate(rawDate) {
  const s = safeStr(rawDate, '').trim();
  if (!s) return null;
  const msDate = s.match(/\/Date\((\d+)(?:[+-]\d+)?\)\//);
  if (msDate) {
    const d = new Date(Number(msDate[1]));
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const wmiMatch = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (wmiMatch) {
    return `${wmiMatch[1]}-${wmiMatch[2]}-${wmiMatch[3]}`;
  }
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  return s;
}

function normalizeMemoryType(rawSmbios, rawLegacy) {
  if (typeof rawSmbios === 'string' && /^LP?DDR\d?/i.test(rawSmbios.trim())) {
    return rawSmbios.trim().toUpperCase();
  }
  const sm = Number(rawSmbios);
  if (SMBIOS_MEMORY_TYPES[sm]) return SMBIOS_MEMORY_TYPES[sm];
  const leg = Number(rawLegacy);
  if (SMBIOS_MEMORY_TYPES[leg]) return SMBIOS_MEMORY_TYPES[leg];
  return 'Unknown';
}

function normalizeBusType(rawBus) {
  if (typeof rawBus === 'string' && rawBus.trim() && !/^\d+$/.test(rawBus.trim())) {
    return rawBus.trim();
  }
  const code = Number(rawBus);
  if (Number.isInteger(code) && BUS_TYPE_NAMES[code]) {
    return BUS_TYPE_NAMES[code];
  }
  return 'Unknown';
}

function normalizeDiskMedia(disk) {
  const friendlyName = safeStr(disk?.FriendlyName ?? disk?.friendlyName ?? disk?.Model, 'Physical Drive').trim() || 'Physical Drive';
  const busType = normalizeBusType(disk?.BusType ?? disk?.busType ?? disk?.InterfaceType);
  const rawMedia = disk?.MediaType ?? disk?.mediaType;
  const spindle = Number(disk?.SpindleSpeed ?? disk?.spindleSpeed);

  let mediaStr = '';
  if (typeof rawMedia === 'string' && rawMedia.trim() && !/^\d+$/.test(rawMedia.trim())) {
    mediaStr = rawMedia.trim().toUpperCase();
  } else if (Number.isInteger(Number(rawMedia)) && MEDIA_TYPE_NAMES[Number(rawMedia)]) {
    mediaStr = MEDIA_TYPE_NAMES[Number(rawMedia)].toUpperCase();
  }

  let mediaType = 'Unspecified';
  if (/^NVME$/i.test(busType) || (/nvme/i.test(friendlyName) && !/^USB$/i.test(busType))) {
    mediaType = 'NVMe';
  } else if (mediaStr === 'NVME') {
    mediaType = 'NVMe';
  } else if (mediaStr === 'SSD' || mediaStr === 'SCM') {
    mediaType = 'SSD';
  } else if (mediaStr === 'HDD' || (Number.isFinite(spindle) && spindle > 0 && spindle < 100000)) {
    mediaType = 'HDD';
  } else if (/ssd|solid state/i.test(friendlyName)) {
    mediaType = 'SSD';
  }

  const sizeBytesRaw = Number(disk?.Size ?? disk?.sizeBytes ?? disk?.size);
  const sizeBytes = Number.isFinite(sizeBytesRaw) && sizeBytesRaw > 0 ? Math.round(sizeBytesRaw) : 0;
  const sizeGB = sizeBytes > 0 ? Number((sizeBytes / (1024 ** 3)).toFixed(1)) : 0;

  return {
    friendlyName,
    mediaType,
    busType,
    sizeGB,
    sizeBytes,
    isSsd: mediaType === 'SSD' || mediaType === 'NVMe',
    isHdd: mediaType === 'HDD'
  };
}

/**
 * Pure parser normalizing raw WMI/CIM JSON snapshots into the structured rig profile contract.
 * Intentionally excludes any CPU cooler or fan RPM detection/fields.
 * @param {Record<string, any>} [raw]
 * @param {{ fetchedAt?: string }} [options]
 */
function parseRigProfileData(raw = {}, options = {}) {
  /** @type {Record<string, any>} */
  const src = raw && typeof raw === 'object' ? raw : {};

  // 1. CPU
  const cpus = toArray(src.cpu ?? src.cpus ?? src.processors).filter(Boolean);
  const primaryCpu = cpus[0] || {};
  const totalCores = cpus.reduce((acc, c) => acc + (Number(c.NumberOfCores ?? c.cores) || 0), 0);
  const totalLogical = cpus.reduce((acc, c) => acc + (Number(c.NumberOfLogicalProcessors ?? c.logicalProcessors) || 0), 0);
  const cpu = {
    name: safeStr(primaryCpu.Name ?? primaryCpu.name, 'Unknown CPU').replace(/\s+/g, ' ').trim() || 'Unknown CPU',
    cores: totalCores || Number(primaryCpu.NumberOfCores ?? primaryCpu.cores) || 0,
    logicalProcessors: totalLogical || Number(primaryCpu.NumberOfLogicalProcessors ?? primaryCpu.logicalProcessors) || 0,
    architecture: normalizeArchitecture(primaryCpu.Architecture ?? primaryCpu.architecture, primaryCpu.AddressWidth)
  };

  // 2. RAM
  const dimms = toArray(src.ram ?? src.memory ?? src.physicalMemory).filter(Boolean);
  let totalBytes = dimms.reduce((acc, m) => acc + (Number(m.Capacity ?? m.capacity ?? m.bytes) || 0), 0);
  if (totalBytes <= 0 && Number(src.fallbackTotalBytes) > 0) {
    totalBytes = Number(src.fallbackTotalBytes);
  }
  const totalGB = totalBytes > 0 ? Number((totalBytes / (1024 ** 3)).toFixed(1)) : 0;
  const speedCandidate = dimms.map(m => Number(m.ConfiguredClockSpeed ?? m.Speed ?? m.speedMHz) || 0).find(v => v > 0) || null;
  const typeDimm = dimms.find(m => (m.SMBIOSMemoryType || m.MemoryType || m.memoryType)) || {};
  const ram = {
    totalGB,
    totalBytes,
    speedMHz: speedCandidate,
    memoryType: normalizeMemoryType(typeDimm.SMBIOSMemoryType ?? typeDimm.memoryType, typeDimm.MemoryType),
    moduleCount: dimms.length
  };

  // 3. GPUs
  const rawGpus = toArray(src.gpus ?? src.gpu ?? src.videoControllers).filter(Boolean);
  const gpus = rawGpus.map((g) => {
    const name = safeStr(g.Name ?? g.name, 'Unknown Display Adapter').trim() || 'Unknown Display Adapter';
    const vendor = detectGpuVendor(g);
    const form = classifyGpuForm(name, vendor);
    const vramRaw = Number(g.AdapterRAM ?? g.adapterRamBytes ?? g.adapterRAM);
    return {
      name,
      vendor,
      adapterRamBytes: Number.isFinite(vramRaw) && vramRaw > 0 ? Math.round(vramRaw) : 0,
      driverVersion: safeStr(g.DriverVersion ?? g.driverVersion, '').trim() || null,
      isIntegrated: typeof g.isIntegrated === 'boolean' ? g.isIntegrated : form.isIntegrated,
      isDiscrete: typeof g.isDiscrete === 'boolean' ? g.isDiscrete : form.isDiscrete
    };
  });
  const hasIntegratedGpu = gpus.some(g => g.isIntegrated);
  const hasDiscreteGpu = gpus.some(g => g.isDiscrete);
  const gpuVendors = [...new Set(gpus.map(g => g.vendor).filter(v => v && v !== 'Microsoft'))];

  // 4. Storage
  const rawDisks = toArray(src.storage ?? src.disks ?? src.physicalDisks).filter(Boolean);
  const storage = rawDisks.map(normalizeDiskMedia);
  const hasHdd = storage.some(d => d.isHdd);
  const hasSsd = storage.some(d => d.isSsd);
  const hasNvme = storage.some(d => d.mediaType === 'NVMe');

  // 5. Chassis & Power
  const enclosures = toArray(src.enclosure ?? src.enclosures ?? src.systemEnclosure ?? src.chassis).filter(Boolean);
  const chassisTypesSet = new Set();
  for (const enc of enclosures) {
    for (const ct of toArray(enc.ChassisTypes ?? enc.chassisTypes)) {
      const code = Number(ct);
      if (Number.isInteger(code) && code > 0) chassisTypesSet.add(code);
    }
  }
  const chassisTypes = [...chassisTypesSet];

  const batteries = toArray(src.battery ?? src.batteries ?? src.power).filter((b) => {
    if (!b || typeof b !== 'object') return false;
    if (Object.prototype.hasOwnProperty.call(b, 'hasBattery')) return Boolean(b.hasBattery);
    return b.BatteryStatus !== undefined || b.EstimatedChargeRemaining !== undefined || b.Name !== undefined || b.DeviceID !== undefined;
  });

  const hasBattery = batteries.length > 0;
  const primaryBat = batteries[0] || null;
  const batteryStatus = primaryBat && Number.isFinite(Number(primaryBat.BatteryStatus ?? primaryBat.batteryStatus))
    ? Number(primaryBat.BatteryStatus ?? primaryBat.batteryStatus)
    : null;
  const onBattery = Boolean(
    primaryBat && (
      typeof primaryBat.onBattery === 'boolean'
        ? primaryBat.onBattery
        : (batteryStatus === 1 || batteryStatus === 4 || batteryStatus === 5)
    )
  );
  const chargeRaw = primaryBat ? Number(primaryBat.EstimatedChargeRemaining ?? primaryBat.estimatedChargeRemaining) : NaN;
  const estimatedChargeRemaining = Number.isFinite(chargeRaw) ? Math.min(100, Math.max(0, Math.round(chargeRaw))) : null;

  const explicitLaptop = typeof src.chassis?.isLaptop === 'boolean' ? src.chassis.isLaptop : null;
  const isLaptop = explicitLaptop !== null
    ? explicitLaptop
    : (hasBattery || chassisTypes.some(t => LAPTOP_CHASSIS_TYPES.has(t)));
  const formFactor = isLaptop
    ? 'Laptop'
    : (chassisTypes.some(t => DESKTOP_CHASSIS_TYPES.has(t)) ? 'Desktop' : 'Unknown');

  const chassis = {
    isLaptop,
    chassisTypes,
    formFactor
  };
  const power = {
    hasBattery,
    onBattery,
    batteryStatus,
    estimatedChargeRemaining
  };

  // 6. Motherboard & BIOS
  const rawBoard = toArray(src.motherboard ?? src.baseBoard)[0] || {};
  const mbManufacturer = safeStr(rawBoard.Manufacturer ?? rawBoard.manufacturer, '').trim();
  const motherboard = {
    manufacturer: mbManufacturer || 'Unknown',
    product: safeStr(rawBoard.Product ?? rawBoard.product, '').trim() || 'Unknown',
    vendor: normalizeVendorName(rawBoard.vendor ?? mbManufacturer)
  };

  const rawBios = toArray(src.bios)[0] || {};
  const bios = {
    manufacturer: safeStr(rawBios.Manufacturer ?? rawBios.manufacturer, '').trim() || 'Unknown',
    version: safeStr(rawBios.SMBIOSBIOSVersion ?? rawBios.Version ?? rawBios.version, '').trim() || 'Unknown',
    releaseDate: normalizeBiosDate(rawBios.ReleaseDate ?? rawBios.releaseDate)
  };

  return {
    cpu,
    ram,
    gpus,
    hasIntegratedGpu,
    hasDiscreteGpu,
    gpuVendors,
    storage,
    hasHdd,
    hasSsd,
    hasNvme,
    chassis,
    power,
    motherboard,
    bios,
    fetchedAt: options.fetchedAt || new Date().toISOString()
  };
}

function buildRigProfilePsScript() {
  return `
$ErrorActionPreference = 'SilentlyContinue'
$cpu = @(Get-CimInstance -ClassName Win32_Processor | Select-Object Name, NumberOfCores, NumberOfLogicalProcessors, Architecture, AddressWidth)
$ram = @(Get-CimInstance -ClassName Win32_PhysicalMemory | Select-Object Capacity, ConfiguredClockSpeed, Speed, SMBIOSMemoryType, MemoryType)
$gpus = @(Get-CimInstance -ClassName Win32_VideoController | Select-Object Name, AdapterCompatibility, AdapterRAM, DriverVersion, PNPDeviceID)
$storage = @(Get-PhysicalDisk | ForEach-Object {
  [PSCustomObject]@{
    FriendlyName = $_.FriendlyName
    MediaType = if ($_.MediaType) { $_.MediaType.ToString() } else { 'Unspecified' }
    BusType = if ($_.BusType) { $_.BusType.ToString() } else { 'Unknown' }
    Size = $_.Size
    SpindleSpeed = $_.SpindleSpeed
  }
})
if (-not $storage -or $storage.Count -eq 0) {
  $storage = @(Get-CimInstance -ClassName Win32_DiskDrive | ForEach-Object {
    [PSCustomObject]@{
      FriendlyName = $_.Model
      MediaType = if ($_.Model -match 'NVMe|SSD') { 'SSD' } else { 'Unspecified' }
      BusType = $_.InterfaceType
      Size = $_.Size
      SpindleSpeed = $null
    }
  })
}
$battery = @(Get-CimInstance -ClassName Win32_Battery | Select-Object Name, DeviceID, BatteryStatus, EstimatedChargeRemaining)
$enclosure = @(Get-CimInstance -ClassName Win32_SystemEnclosure | Select-Object ChassisTypes)
$motherboard = Get-CimInstance -ClassName Win32_BaseBoard | Select-Object -First 1 Manufacturer, Product
$bios = Get-CimInstance -ClassName Win32_BIOS | Select-Object -First 1 Manufacturer, SMBIOSBIOSVersion, Version, @{
  Name = 'ReleaseDate'
  Expression = {
    if ($_.ReleaseDate -is [datetime]) { $_.ReleaseDate.ToString('yyyy-MM-dd') } else { "$($_.ReleaseDate)" }
  }
}
[PSCustomObject]@{
  cpu = $cpu
  ram = $ram
  gpus = $gpus
  storage = $storage
  battery = $battery
  enclosure = $enclosure
  motherboard = $motherboard
  bios = $bios
} | ConvertTo-Json -Compress -Depth 4
`.trim();
}

function clearRigProfileCache() {
  cachedProfile = null;
  cachedAt = 0;
  inflightPromise = null;
}

/**
 * Fetches the 100% user-mode WMI/CIM hardware & rig profile in a single batched PowerShell query,
 * cached in session memory for near-instant repeat reads (~80ms cold).
 */
async function getRigProfile(options = {}) {
  const ttlMs = typeof options.ttlMs === 'number' && options.ttlMs >= 0 ? options.ttlMs : DEFAULT_RIG_CACHE_TTL_MS;
  const forceRefresh = Boolean(options.forceRefresh);
  const now = Date.now();

  if (!forceRefresh && cachedProfile && (now - cachedAt) < ttlMs) {
    return cachedProfile;
  }
  if (!forceRefresh && inflightPromise) {
    return await inflightPromise;
  }

  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;

  const loader = (async () => {
    try {
      const res = await runPs(buildRigProfilePsScript(), { timeoutMs: options.timeoutMs || 15000 });
      if (res && res.stdout) {
        const jsonMatch = res.stdout.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const profile = parseRigProfileData({
            ...parsed,
            fallbackTotalBytes: os.totalmem()
          });
          cachedProfile = profile;
          cachedAt = Date.now();
          return profile;
        }
      }
    } catch {}

    const cpus = os.cpus() || [];
    /** @type {Record<string, any>} */
    const fallback = parseRigProfileData({
      cpu: [{
        Name: cpus[0]?.model || 'Unknown CPU',
        NumberOfCores: cpus.length,
        NumberOfLogicalProcessors: cpus.length,
        Architecture: process.arch
      }],
      fallbackTotalBytes: os.totalmem()
    });
    fallback.degraded = true;
    return fallback;
  })();

  inflightPromise = loader;
  try {
    return await loader;
  } finally {
    if (inflightPromise === loader) {
      inflightPromise = null;
    }
  }
}

module.exports = {
  DEFAULT_RIG_CACHE_TTL_MS,
  getRigProfile,
  clearRigProfileCache,
  parseRigProfileData
};
