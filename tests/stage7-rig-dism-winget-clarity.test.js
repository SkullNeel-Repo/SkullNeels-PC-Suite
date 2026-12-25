const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const rigProfile = require(path.join(ROOT, 'electron', 'engines', 'rig-profile.js'));
const safetyMetadata = require(path.join(ROOT, 'electron', 'engines', 'safety-metadata.js'));
const cleaner = require(path.join(ROOT, 'electron', 'engines', 'cleaner.js'));
const optimizer = require(path.join(ROOT, 'electron', 'engines', 'optimizer.js'));
const wingetUpdater = require(path.join(ROOT, 'electron', 'engines', 'winget-updater.js'));
const ipcValidator = require(path.join(ROOT, 'electron', 'ipc-validator.js'));

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function assertNoCoolerOrFanFields(value, pathTrace = 'rigProfile') {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoCoolerOrFanFields(item, `${pathTrace}[${idx}]`));
    return;
  }
  for (const key of Object.keys(value)) {
    assert.equal(
      /(?:cooler|fan|fanrpm|\brpm\b)/i.test(key),
      false,
      `Forbidden fabricated hardware field "${key}" found at ${pathTrace}.${key}`
    );
    assertNoCoolerOrFanFields(value[key], `${pathTrace}.${key}`);
  }
}

test('rig-profile.js parses desktop/laptop/ARM64 WMI/CIM snapshots, enforces zero cooler/fan fabrication, and session-caches cleanly', async () => {
  rigProfile.clearRigProfileCache();

  // 1. Rich Desktop rig with dual GPU (Intel iGPU + NVIDIA dGPU) + Microsoft Basic Display, NVMe + SSD + HDD (numeric CIM codes)
  const desktopSnapshot = {
    cpu: [{ Name: 'Intel(R) Core(TM) i7-14700K', NumberOfCores: 20, NumberOfLogicalProcessors: 28, Architecture: 9, AddressWidth: 64 }],
    ram: [
      { Capacity: 16 * 1024 ** 3, ConfiguredClockSpeed: 6000, SMBIOSMemoryType: 34 },
      { Capacity: 16 * 1024 ** 3, ConfiguredClockSpeed: 6000, SMBIOSMemoryType: 34 }
    ],
    gpus: [
      { Name: 'NVIDIA GeForce RTX 4080 SUPER', AdapterCompatibility: 'NVIDIA', AdapterRAM: 4293918720, DriverVersion: '32.0.15.6636', PNPDeviceID: 'PCI\\VEN_10DE&DEV_2702' },
      { Name: 'Intel(R) UHD Graphics 770', AdapterCompatibility: 'Intel Corporation', AdapterRAM: 1073741824, DriverVersion: '31.0.101.5522', PNPDeviceID: 'PCI\\VEN_8086&DEV_A780' },
      { Name: 'Microsoft Remote Display Adapter', AdapterCompatibility: 'Microsoft', AdapterRAM: 0, DriverVersion: '10.0.26100.1', PNPDeviceID: 'ROOT\\RDP' }
    ],
    storage: [
      { FriendlyName: 'Samsung SSD 990 PRO 2TB', MediaType: 4, BusType: 17, Size: 2000398934016 },
      { FriendlyName: 'Crucial MX500', MediaType: 'SSD', BusType: 'SATA', Size: 1000204886016 },
      { FriendlyName: 'Seagate BarraCuda 4TB', MediaType: 3, BusType: 11, Size: 4000787030016, SpindleSpeed: 5400 }
    ],
    enclosure: [{ ChassisTypes: [3] }],
    battery: [],
    motherboard: { Manufacturer: 'ASUSTeK COMPUTER INC.', Product: 'ROG STRIX Z790-E GAMING WIFI' },
    bios: { Manufacturer: 'American Megatrends Inc.', SMBIOSBIOSVersion: '2503', ReleaseDate: '20250115000000.000000+000' }
  };

  const desktop = rigProfile.parseRigProfileData(desktopSnapshot);
  assert.equal(desktop.cpu.name, 'Intel(R) Core(TM) i7-14700K');
  assert.equal(desktop.cpu.cores, 20);
  assert.equal(desktop.cpu.logicalProcessors, 28);
  assert.equal(desktop.cpu.architecture, 'x64');

  assert.equal(desktop.ram.totalGB, 32);
  assert.equal(desktop.ram.speedMHz, 6000);
  assert.equal(desktop.ram.memoryType, 'DDR5');
  assert.equal(desktop.ram.moduleCount, 2);

  assert.equal(desktop.gpus.length, 3);
  assert.equal(desktop.gpus[0].vendor, 'NVIDIA');
  assert.equal(desktop.gpus[0].isDiscrete, true);
  assert.equal(desktop.gpus[0].isIntegrated, false);
  assert.equal(desktop.gpus[1].vendor, 'Intel');
  assert.equal(desktop.gpus[1].isIntegrated, true);
  assert.equal(desktop.gpus[1].isDiscrete, false);
  assert.equal(desktop.gpus[2].vendor, 'Microsoft');
  assert.equal(desktop.hasDiscreteGpu, true);
  assert.equal(desktop.hasIntegratedGpu, true);
  assert.deepEqual(desktop.gpuVendors, ['NVIDIA', 'Intel']);

  assert.equal(desktop.storage[0].mediaType, 'NVMe');
  assert.equal(desktop.storage[0].busType, 'NVMe');
  assert.equal(desktop.storage[0].isSsd, true);
  assert.equal(desktop.storage[1].mediaType, 'SSD');
  assert.equal(desktop.storage[2].mediaType, 'HDD');
  assert.equal(desktop.storage[2].isHdd, true);
  assert.equal(desktop.hasNvme, true);
  assert.equal(desktop.hasSsd, true);
  assert.equal(desktop.hasHdd, true);

  assert.equal(desktop.chassis.isLaptop, false);
  assert.equal(desktop.chassis.formFactor, 'Desktop');
  assert.equal(desktop.power.hasBattery, false);
  assert.equal(desktop.power.onBattery, false);
  assert.equal(desktop.motherboard.vendor, 'ASUS');
  assert.equal(desktop.motherboard.product, 'ROG STRIX Z790-E GAMING WIFI');
  assert.equal(desktop.bios.version, '2503');
  assert.equal(desktop.bios.releaseDate, '2025-01-15');
  assertNoCoolerOrFanFields(desktop, 'desktop');

  // 2. Laptop + ARM64 + AMD GPU + discharging battery
  const laptopSnapshot = {
    cpu: [{ Name: 'Snapdragon X Elite', NumberOfCores: 12, NumberOfLogicalProcessors: 12, Architecture: 12 }],
    ram: [{ Capacity: 16 * 1024 ** 3, ConfiguredClockSpeed: 8448, SMBIOSMemoryType: 35 }],
    gpus: [{ Name: 'AMD Radeon RX 7700S', AdapterCompatibility: 'Advanced Micro Devices, Inc.', PNPDeviceID: 'PCI\\VEN_1002' }],
    storage: [{ FriendlyName: 'Micron 2400 NVMe', MediaType: 4, BusType: 17, Size: 512 * 1024 ** 3 }],
    enclosure: [{ ChassisTypes: [10] }],
    battery: [{ Name: 'Primary Battery', BatteryStatus: 1, EstimatedChargeRemaining: 64 }],
    motherboard: { Manufacturer: 'LENOVO', Product: '21N5' },
    bios: { Manufacturer: 'LENOVO', Version: 'N4CET21W', ReleaseDate: '/Date(1735689600000)/' }
  };

  const laptop = rigProfile.parseRigProfileData(laptopSnapshot);
  assert.equal(laptop.cpu.architecture, 'arm64');
  assert.equal(laptop.ram.memoryType, 'LPDDR5');
  assert.equal(laptop.gpus[0].vendor, 'AMD');
  assert.equal(laptop.gpus[0].isDiscrete, true);
  assert.equal(laptop.chassis.isLaptop, true);
  assert.equal(laptop.chassis.formFactor, 'Laptop');
  assert.equal(laptop.power.hasBattery, true);
  assert.equal(laptop.power.onBattery, true);
  assert.equal(laptop.power.estimatedChargeRemaining, 64);
  assert.equal(laptop.motherboard.vendor, 'Lenovo');
  assert.equal(laptop.bios.releaseDate, '2025-01-01');
  assertNoCoolerOrFanFields(laptop, 'laptop');

  // Empty parse also never fabricates cooler/fan
  const emptyParsed = rigProfile.parseRigProfileData({});
  assertNoCoolerOrFanFields(emptyParsed, 'emptyParsed');

  // 3. Session cache + forceRefresh + clearRigProfileCache + fallback zero fabrication
  let psCallCount = 0;
  const mockPs = async () => {
    psCallCount += 1;
    return { code: 0, stdout: JSON.stringify(desktopSnapshot), stderr: '' };
  };

  const first = await rigProfile.getRigProfile({ runPowerShellFn: mockPs });
  const second = await rigProfile.getRigProfile({ runPowerShellFn: mockPs });
  assert.equal(psCallCount, 1, 'Session cache must reuse profile without re-running PowerShell');
  assert.equal(first.cpu.name, second.cpu.name);

  await rigProfile.getRigProfile({ runPowerShellFn: mockPs, forceRefresh: true });
  assert.equal(psCallCount, 2, 'forceRefresh: true must bypass session cache');

  rigProfile.clearRigProfileCache();
  await rigProfile.getRigProfile({ runPowerShellFn: mockPs });
  assert.equal(psCallCount, 3, 'clearRigProfileCache() must invalidate cache');

  // Degraded fallback when PowerShell fails
  rigProfile.clearRigProfileCache();
  const fallback = await rigProfile.getRigProfile({
    runPowerShellFn: async () => { throw new Error('WMI unavailable'); }
  });
  assert.equal(fallback.degraded, true);
  assertNoCoolerOrFanFields(fallback, 'fallback');
  rigProfile.clearRigProfileCache();
});

test('cleaner.js parses English/localized/malformed DISM /AnalyzeComponentStore outputs without counting Shared or Explorer sizes', async () => {
  // 1. Windows 10/11 output with Cleanup Recommended : Yes
  const dismYes = `
Deployment Image Servicing and Management tool
Version: 10.0.26100.1

Image Version: 10.0.26100.2894

[==========================100.0%==========================]

Component Store (WinSxS) information:

Windows Explorer Reported Size of Component Store : 12.40 GB

Actual Size of Component Store : 8.15 GB

    Shared with Windows : 6.10 GB
    Backups and Disabled Features : 1.50 GB
    Cache and Temporary Data : 550.00 MB

Date of Last Cleanup : 2026-11-15

Number of Reclaimable Packages : 4
Component Store Cleanup Recommended : Yes

The operation completed successfully.
`;
  const parsedYes = cleaner.parseDismAnalyzeOutput(dismYes);
  assert.equal(parsedYes.cleanupRecommended, true);
  assert.equal(parsedYes.lastCleanupDate, '2026-11-15');
  assert.equal(parsedYes.reclaimablePackages, 4);
  assert.ok(parsedYes.explorerReportedBytes > parsedYes.actualBytes);
  assert.ok(parsedYes.sharedWithWindowsBytes > 0);

  const expectedYesBytes = parsedYes.backupsAndDisabledFeaturesBytes + parsedYes.cacheAndTempDataBytes;
  assert.equal(parsedYes.estimatedReclaimableBytes, expectedYesBytes);
  assert.notEqual(parsedYes.estimatedReclaimableBytes, parsedYes.explorerReportedBytes);
  assert.notEqual(parsedYes.estimatedReclaimableBytes, parsedYes.actualBytes);
  assert.ok(parsedYes.estimatedReclaimableBytes < parsedYes.sharedWithWindowsBytes);

  // 2. Cleanup Recommended : No
  const dismNo = `
Component Store (WinSxS) information:
Windows Explorer Reported Size of Component Store : 9.80 GB
Actual Size of Component Store : 6.20 GB
    Shared with Windows : 6.00 GB
    Backups and Disabled Features : 200.00 MB
    Cache and Temporary Data : 0 Bytes
Date of Last Cleanup : None
Number of Reclaimable Packages : 0
Component Store Cleanup Recommended : No
`;
  const parsedNo = cleaner.parseDismAnalyzeOutput(dismNo);
  assert.equal(parsedNo.cleanupRecommended, false);
  assert.equal(parsedNo.lastCleanupDate, null);
  assert.equal(parsedNo.reclaimablePackages, 0);
  assert.equal(parsedNo.estimatedReclaimableBytes, parsedNo.backupsAndDisabledFeaturesBytes + parsedNo.cacheAndTempDataBytes);

  // 3. Localized German/French style labels & comma numbers
  const dismLocalized = `
Informationen zum Komponentenspeicher (WinSxS):
Von Windows-Explorer gemeldete Größe des Komponentenspeichers : 14,50 GB
Tatsächliche Größe des Komponentenspeichers : 9,25 Go
    Mit Windows geteilt : 7,00 GB
    Sicherungen und deaktivierte Features : 1,75 GB
    Cache und temporäre Daten : 512,00 MB
Datum der letzten Bereinigung : 2026-10-01
Anzahl der wiederherstellbaren Pakete : 2
Bereinigung des Komponentenspeichers empfohlen : Ja
`;
  const parsedLoc = cleaner.parseDismAnalyzeOutput(dismLocalized);
  assert.equal(parsedLoc.cleanupRecommended, true);
  assert.equal(parsedLoc.reclaimablePackages, 2);
  assert.equal(parsedLoc.lastCleanupDate, '2026-10-01');
  assert.equal(parsedLoc.estimatedReclaimableBytes, parsedLoc.backupsAndDisabledFeaturesBytes + parsedLoc.cacheAndTempDataBytes);

  // 4. Malformed / empty input fallback
  for (const bad of ['', null, undefined, 'Random non-DISM error output without colons']) {
    const fallback = cleaner.parseDismAnalyzeOutput(bad);
    assert.equal(fallback.estimatedReclaimableBytes, 0);
    assert.equal(fallback.reclaimablePackages, 0);
    assert.equal(fallback.cleanupRecommended, null);
  }

  // 5. analyzeDismComponentStore + analyzeTarget integration
  const nonAdminDism = await cleaner.analyzeDismComponentStore({ isAdmin: false });
  assert.equal(nonAdminDism.success, false);
  assert.equal(nonAdminDism.requiresAdmin, true);

  let capturedDismArgs = null;
  const adminDism = await cleaner.analyzeDismComponentStore({
    isAdmin: true,
    execFileFn: (_file, args, _opts, cb) => {
      capturedDismArgs = args;
      cb(null, dismYes, '');
    }
  });
  assert.equal(adminDism.success, true);
  assert.deepEqual(capturedDismArgs, ['/online', '/Cleanup-Image', '/AnalyzeComponentStore']);
  assert.equal(adminDism.estimatedReclaimableBytes, parsedYes.estimatedReclaimableBytes);

  const dismTarget = cleaner.getSystemTargets().find(t => t.id === 'dism_cleanup');
  const targetScan = await cleaner.analyzeTarget(dismTarget, {
    isAdmin: true,
    execFileFn: (_file, _args, _opts, cb) => cb(null, dismYes, '')
  });
  assert.equal(targetScan.size, parsedYes.estimatedReclaimableBytes);
  assert.equal(targetScan.count, 4);
  assert.equal(targetScan.dismBreakdown.cleanupRecommended, true);
});

test('cleaner.js separates /StartComponentCleanup vs advanced /ResetBase, enforces caution defaults, detects WU locks, and skips junctions/locked files', async () => {
  // 1. Verify DISM targets and runtime arguments
  const systemTargets = cleaner.getSystemTargets();
  const generalTargets = cleaner.getGeneralTargets();

  const dismCleanup = systemTargets.find(t => t.id === 'dism_cleanup');
  const dismResetBase = systemTargets.find(t => t.id === 'dism_reset_base');
  assert.ok(dismCleanup && dismResetBase);
  assert.equal(dismCleanup.type, 'special_dism');
  assert.notEqual(dismCleanup.tier, 'advanced');
  assert.equal(dismCleanup.defaultSelected, false);
  assert.equal(dismResetBase.type, 'special_dism_reset_base');
  assert.equal(dismResetBase.tier, 'advanced');
  assert.equal(dismResetBase.defaultSelected, false);
  assert.equal(dismResetBase.enabledDefault, false);
  assert.equal(dismResetBase.requiresAdmin, true);

  const dismInvocations = [];
  const fakeNonExistentWinsxsTemp = path.join(os.tmpdir(), `sn-no-winsxs-temp-${Date.now()}`);
  const cleanupRes = await cleaner.cleanTarget(dismCleanup, {
    isAdmin: true,
    winsxsTempPath: fakeNonExistentWinsxsTemp,
    runPowerShellFn: async () => ({ stdout: '{"locked":false,"activeServices":[],"activeProcesses":[],"rebootPending":false}' }),
    runDismFn: async (args) => {
      dismInvocations.push(args);
      return { timedOut: false, aborted: false, code: 0 };
    }
  });
  assert.equal(cleanupRes.status, 'success');
  assert.ok(dismInvocations[0].includes('/StartComponentCleanup'));
  assert.equal(dismInvocations[0].includes('/ResetBase'), false, 'Default dism_cleanup must NEVER pass /ResetBase');

  const resetRes = await cleaner.cleanTarget(dismResetBase, {
    isAdmin: true,
    winsxsTempPath: fakeNonExistentWinsxsTemp,
    runPowerShellFn: async () => ({ stdout: '{"locked":false,"activeServices":[],"activeProcesses":[],"rebootPending":false}' }),
    runDismFn: async (args) => {
      dismInvocations.push(args);
      return { timedOut: false, aborted: false, code: 0 };
    }
  });
  assert.equal(resetRes.status, 'success');
  assert.ok(dismInvocations[1].includes('/StartComponentCleanup'));
  assert.ok(dismInvocations[1].includes('/ResetBase'), 'dism_reset_base must pass /ResetBase');

  // 2. Caution & defaultSelected=false / enabledDefault=false checks
  for (const id of ['recycle_bin', 'crash_dumps']) {
    const t = generalTargets.find(x => x.id === id);
    assert.ok(t, `Missing general target ${id}`);
    assert.equal(t.tier, 'caution');
    assert.equal(t.defaultSelected, false);
    assert.equal(t.enabledDefault, false);
  }
  for (const id of ['prefetch', 'event_logs']) {
    const t = systemTargets.find(x => x.id === id);
    assert.ok(t, `Missing system target ${id}`);
    assert.equal(t.tier, 'caution');
    assert.equal(t.defaultSelected, false);
    assert.equal(t.enabledDefault, false);
  }

  // Deterministic browser target check via fake Chrome profile
  const fakeLocalAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage7-browser-'));
  const prevLocalAppData = process.env.LOCALAPPDATA;
  try {
    fs.mkdirSync(path.join(fakeLocalAppData, 'Google', 'Chrome', 'User Data', 'Default'), { recursive: true });
    process.env.LOCALAPPDATA = fakeLocalAppData;
    const browserTargets = cleaner.getBrowserTargets();
    assert.ok(browserTargets.length >= 3, 'Must detect fake Chrome profile for browser target checks');

    const historyTargets = browserTargets.filter(t => t.itemType === 'history');
    const cookieTargets = browserTargets.filter(t => t.itemType === 'cookies');
    const cacheTargets = browserTargets.filter(t => t.itemType === 'cache');
    assert.ok(historyTargets.length >= 1 && cookieTargets.length >= 1 && cacheTargets.length >= 1);

    for (const ht of [...historyTargets, ...cookieTargets]) {
      assert.equal(ht.tier, 'caution');
      assert.equal(ht.defaultSelected, false);
      assert.equal(ht.enabledDefault, false);
    }
    for (const ct of cacheTargets) {
      assert.equal(ct.tier, 'safe_recommended');
      assert.equal(ct.defaultSelected, true);
    }
  } finally {
    process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(fakeLocalAppData, { recursive: true, force: true });
  }

  // 3. Windows Update lock detection & SoftwareDistribution skip
  const wuTarget = systemTargets.find(t => t.id === 'software_distribution');
  const lockCheck = await cleaner.checkWindowsUpdateLock({
    runPowerShellFn: async () => ({
      code: 0,
      stdout: JSON.stringify({ ActiveServices: ['wuauserv', 'TrustedInstaller'], RebootPending: true }),
      stderr: ''
    })
  });
  assert.equal(lockCheck.locked, true);
  assert.deepEqual(lockCheck.activeServices, ['wuauserv', 'TrustedInstaller']);
  assert.equal(lockCheck.rebootPending, true);

  let wuCleanPsCalled = false;
  const skippedWu = await cleaner.cleanTarget(wuTarget, {
    isAdmin: true,
    runPowerShellFn: async (script) => {
      if (script.includes('ActiveServices')) {
        return { code: 0, stdout: JSON.stringify({ ActiveServices: ['UsoSvc'], RebootPending: false }), stderr: '' };
      }
      wuCleanPsCalled = true;
      return { code: 0, stdout: '{}', stderr: '' };
    }
  });
  assert.equal(skippedWu.updateLocked, true);
  assert.equal(skippedWu.status, 'locked');
  assert.equal(skippedWu.freedSize, 0);
  assert.equal(skippedWu.freedBytes, 0);
  assert.equal(wuCleanPsCalled, false, 'Locked SoftwareDistribution must skip cleanup script');

  // 4. Junction/symlink + locked file exclusion in cleanDirectoryContentsAsync / cleanTarget
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage7-cleanlock-'));
  const workDir = path.join(tmpDir, 'target');
  const extDir = path.join(tmpDir, 'external');
  let locker = null;
  try {
    fs.mkdirSync(workDir);
    fs.mkdirSync(extDir);
    fs.writeFileSync(path.join(workDir, 'safe.tmp'), '1234567'); // 7 bytes
    fs.writeFileSync(path.join(extDir, 'outside.txt'), 'DO_NOT_DELETE_OR_COUNT_ME_999999');

    try {
      fs.symlinkSync(extDir, path.join(workDir, 'junction_dir'), 'junction');
    } catch {
      // Fallback if environment disallows junctions
    }

    const lockedFile = path.join(workDir, 'active.lock');
    fs.writeFileSync(lockedFile, 'LOCKED_PAYLOAD_123456'); // 21 bytes

    if (process.platform === 'win32') {
      const psCmd = `$fs = [System.IO.File]::Open('${lockedFile.replace(/'/g, "''")}', 'Open', 'ReadWrite', 'None'); Write-Output 'READY'; [Console]::In.ReadLine() | Out-Null; $fs.Close()`;
      locker = spawn('powershell.exe', ['-NoProfile', '-Command', psCmd], { windowsHide: true });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Locker timeout')), 8000);
        locker.stdout.on('data', (d) => {
          if (d.toString().includes('READY')) {
            clearTimeout(timer);
            resolve();
          }
        });
      });
    }

    const cleanRes = await cleaner.cleanTarget({
      id: 'custom_temp_test',
      name: 'Custom Temp Test',
      path: workDir,
      type: 'directory'
    });
    const expectedFreed = process.platform === 'win32' ? 7 : 28;
    const expectedCount = process.platform === 'win32' ? 1 : 2;
    assert.equal(cleanRes.freedSize, expectedFreed, `Must count ONLY deleted regular file bytes (${expectedFreed} B)`);
    assert.equal(cleanRes.freedBytes, expectedFreed);
    assert.equal(cleanRes.deletedCount, expectedCount);
    assert.equal(fs.existsSync(path.join(extDir, 'outside.txt')), true, 'Symlink/junction target must never be deleted');
    if (process.platform === 'win32') {
      assert.ok(cleanRes.lockedCount >= 1);
      assert.equal(cleanRes.lockedSize, 21);
      assert.equal(fs.existsSync(lockedFile), true);
    }
  } finally {
    if (locker) {
      try { locker.stdin.end('\n'); } catch {}
      await new Promise(r => locker.once('exit', r));
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('optimizer.js measures real hiberfil.sys size, adapts SysMain for HDD, warns laptops/battery, and tailors RAM trim guidance', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sn-stage7-opt-'));
  try {
    // 1. Real hiberfil.sys measurement + missing file 0 B
    const hiberPath = path.join(tmpDir, 'hiberfil.sys');
    const exactBytes = 12 * 1024 * 1024 + 3456;
    fs.writeFileSync(hiberPath, Buffer.alloc(exactBytes, 0x41));
    assert.equal(await optimizer.measureHiberfilSize(hiberPath), exactBytes);

    const missingHiber = path.join(tmpDir, 'missing_hiberfil.sys');
    assert.equal(await optimizer.measureHiberfilSize(missingHiber), 0);

    const laptopRig = {
      ram: { totalGB: 16 },
      hasHdd: true,
      hasSsd: true,
      hasNvme: true,
      chassis: { isLaptop: true, formFactor: 'Laptop' },
      power: { hasBattery: true, onBattery: true }
    };
    const desktopSsdRig = {
      ram: { totalGB: 32 },
      hasHdd: false,
      hasSsd: true,
      hasNvme: true,
      chassis: { isLaptop: false, formFactor: 'Desktop' },
      power: { hasBattery: false, onBattery: false }
    };

    const tweaksWithHiber = await optimizer.getDebloaterTweaks({
      hiberfilPath: hiberPath,
      rigProfile: laptopRig,
      runPowerShellFn: async () => ({ code: 0, stdout: '{}', stderr: '' })
    });
    const hibTweak = tweaksWithHiber.find(t => t.id === 'hibernation');
    assert.equal(hibTweak.hiberfilBytes, exactBytes);
    assert.doesNotMatch(hibTweak.reclaimImpact, /16\s*[-–]\s*64\s*GB/i);
    assert.match(hibTweak.reclaimImpact, /12 MB/i);
    assert.ok(hibTweak.chips.includes('Laptop / Battery Impact'));
    assert.ok(hibTweak.rigWarning);

    const ultPower = tweaksWithHiber.find(t => t.id === 'ultimate_power');
    assert.ok(ultPower.chips.includes('Laptop / Battery Impact'));
    assert.ok(ultPower.rigWarning);

    const tweaksMissingHiber = await optimizer.getDebloaterTweaks({
      hiberfilPath: missingHiber,
      rigProfile: desktopSsdRig,
      runPowerShellFn: async () => ({ code: 0, stdout: '{}', stderr: '' })
    });
    const hibZero = tweaksMissingHiber.find(t => t.id === 'hibernation');
    assert.equal(hibZero.hiberfilBytes, 0);
    assert.match(hibZero.reclaimImpact, /0 B/);
    assert.equal(hibZero.chips.includes('Laptop / Battery Impact'), false);

    // 2. Services: SysMain adapts to HDD vs SSD/NVMe
    const hddServices = await optimizer.getServicesStatus({
      rigProfile: laptopRig,
      runPowerShellFn: async () => ({ code: 0, stdout: '[]', stderr: '' })
    });
    const hddSysMain = hddServices.find(s => s.name === 'SysMain');
    assert.equal(hddSysMain.recommendation, 'HDD Detected — Keep Enabled');
    assert.equal(hddSysMain.tier, 'caution');
    assert.equal(hddSysMain.defaultSelected, false);
    assert.ok(hddSysMain.chips.includes('HDD Detected — Keep Enabled'));

    const ssdServices = await optimizer.getServicesStatus({
      rigProfile: desktopSsdRig,
      runPowerShellFn: async () => ({ code: 0, stdout: '[]', stderr: '' })
    });
    const ssdSysMain = ssdServices.find(s => s.name === 'SysMain');
    assert.equal(ssdSysMain.tier, 'optional');
    assert.equal(ssdSysMain.chips.includes('HDD Detected — Keep Enabled'), false);

    // 3. Gaming Ultra laptop/battery status
    const gamingStatus = await optimizer.getGamingUltraModeStatus({
      rigProfile: laptopRig,
      runPowerShellFn: async () => ({ code: 0, stdout: JSON.stringify({ Active: false, PowerScheme: 'Balanced' }), stderr: '' })
    });
    assert.equal(gamingStatus.isLaptop, true);
    assert.equal(gamingStatus.onBattery, true);
    assert.ok(gamingStatus.chips.includes('Laptop / Battery Impact'));
    assert.match(gamingStatus.rigAdvisory, /battery/i);

    // 4. RAM Trim guidance tailored by installed RAM
    const g8 = optimizer.getRamTrimGuidance({ ram: { totalGB: 8 } });
    const g16 = optimizer.getRamTrimGuidance({ ram: { totalGB: 16 } });
    const g32 = optimizer.getRamTrimGuidance({ ram: { totalGB: 32 } });
    assert.equal(g8.level, 'helpful_when_busy');
    assert.match(g8.headline, /8 GB/);
    assert.equal(g16.level, 'optional');
    assert.equal(g32.level, 'rarely_needed');
    assert.match(g32.headline, /32 GB/);
    assert.match(g32.gamingNote, /never run ram trimming while gaming/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('winget-updater.js enforces stable-only exclusion, 4-category classification, anti-cheat & pin/running/disk guards, advisories, and release notes', async () => {
  wingetUpdater.clearAdvisoryCache();

  // 1. Unstable builds permanently excluded across id, name, version, and available
  const unstableTokens = ['alpha', 'beta', 'rc', 'rc1', 'preview', 'canary', 'nightly', 'dev', 'insiders', 'ptb', 'pre'];
  for (const tok of unstableTokens) {
    assert.equal(wingetUpdater.isUnstableRelease({ id: `Vendor.App.${tok}`, name: 'App', version: '1.0', available: '2.0' }), true);
    assert.equal(wingetUpdater.isUnstableRelease({ id: 'Vendor.App', name: `App ${tok}`, version: '1.0', available: '2.0' }), true);
    assert.equal(wingetUpdater.isUnstableRelease({ id: 'Vendor.App', name: 'App', version: `1.0-${tok}.1`, available: '2.0' }), true);
    assert.equal(wingetUpdater.isUnstableRelease({ id: 'Vendor.App', name: 'App', version: '1.0', available: `2.0-${tok}` }), true);

    let spawned = 0;
    const blocked = await wingetUpdater.updateWingetPackage(`Vendor.App.${tok}`, {
      execFileFn: () => { spawned++; }
    });
    assert.equal(blocked.success, false);
    assert.equal(blocked.unstableBlocked, true);
    assert.equal(blocked.refused, true);
    assert.equal(spawned, 0);
  }

  const mixedStdout = [
    'Name                             ID                               Version     Available     Source',
    '--------------------------------------------------------------------------------------------------',
    '7-Zip 24.08                      7zip.7zip                        24.06       24.08         winget',
    'Microsoft Visual C++ 2015-2022   Microsoft.VCRedist.2015+.x64     14.38.0     14.40.0       winget',
    'NVIDIA GeForce Experience        Nvidia.GeForceExperience         3.27.0      572.16        winget',
    'Logitech G HUB                   Logitech.GHUB                    2024.4.0    2024.7.0      winget',
    'Steam                            Valve.Steam                      2.10.0      2.11.0        winget',
    'Playnite                         Playnite.Playnite                10.30       10.35         winget',
    'Riot Vanguard                    RiotGames.Vanguard               1.14.0      1.15.0        winget',
    'Git                              Git.Git                          2.45.0      2.47.0        winget',
    'Discord PTB                      Discord.Discord.PTB              1.0.1       1.0.2         winget',
    'Firefox Nightly                  Mozilla.Firefox.Nightly          134.0       135.0         winget',
    'Google Chrome Canary             Google.Chrome.Canary             130.0       131.0         winget',
    'PowerShell Preview               Microsoft.PowerShell.Preview     7.5.0-rc1   7.5.0-rc2     winget',
    'VS Code Insiders                 Microsoft.VisualStudioCode.Insiders 1.95     1.96-dev      winget',
    'Test Alpha App                   Acme.AlphaTool                   1.0.0-alpha 1.0.0-beta    winget',
    'Test Pre App                     Acme.Tool                        1.0.0       1.1.0-pre     winget'
  ].join('\r\n');

  const parsed = wingetUpdater.parseWingetUpgradeOutput(mixedStdout);
  assert.equal(parsed.length, 8, 'All 7 unstable entries must be excluded by parseWingetUpgradeOutput');
  assert.deepEqual(Object.keys(parsed[0]), ['name', 'id', 'version', 'available', 'source', 'protected']);

  // 2. Bundled advisories schema & HTTPS offline/timeout fallback
  const bundled = wingetUpdater.loadBundledAdvisories();
  assert.equal(bundled.schemaVersion, 1);
  assert.ok(bundled.advisories.some(a => a.packageId === 'Nvidia.GeForceExperience' && a.severity === 'hold_off'));

  const timeoutFallback = await wingetUpdater.loadAdvisories({
    advisoryUrl: 'https://example.com/advisories.json',
    advisoryTimeoutMs: 120,
    httpsGetFn: () => new Promise(() => {}) // never settles -> hits timeout
  });
  assert.equal(timeoutFallback.source, 'bundled');
  assert.ok(timeoutFallback.advisories.length >= 1);

  const errorFallback = await wingetUpdater.loadAdvisories({
    advisoryUrl: 'https://example.com/advisories.json',
    httpsGetFn: async () => { throw new Error('Offline'); }
  });
  assert.equal(errorFallback.source, 'bundled');

  const remoteOk = await wingetUpdater.loadAdvisories({
    advisoryUrl: 'https://example.com/advisories.json',
    httpsGetFn: async () => ({
      schemaVersion: 1,
      updatedAt: '2026-12-03T00:00:00Z',
      advisories: [{ packageId: 'Acme.BadPkg', affectedVersionPattern: '^2\\.', severity: 'hold_off', issueType: 'app_crash', summary: 'Crash', recommendation: 'Hold' }]
    })
  });
  assert.equal(remoteOk.source, 'remote');
  assert.equal(remoteOk.advisories[0].packageId, 'Acme.BadPkg');

  // 3. scanOutdatedApps classification + pins + running + vendorMatch + holdOff + lowDiskSpace
  const mockRig = {
    gpuVendors: ['NVIDIA'],
    gpus: [{ vendor: 'NVIDIA' }],
    motherboard: { vendor: 'ASUS' },
    cpu: { name: 'AMD Ryzen 7 7800X3D' }
  };

  const pinStdout = [
    'Name   Id        Version Source Pin type',
    '-----------------------------------------',
    'Git    Git.Git   2.45.0  winget Blocking'
  ].join('\r\n');

  const mockExec = (_file, args, _opts, cb) => {
    if (args[0] === 'upgrade') return cb(null, mixedStdout, '');
    if (args[0] === 'pin') return cb(null, pinStdout, '');
    if (args[0] === 'show') {
      return cb(null, [
        'Found 7-Zip [7zip.7zip]',
        'Publisher Url: https://www.7-zip.org/',
        'Package Url: https://www.7-zip.org/download.html',
        'Release Notes Url: https://www.7-zip.org/history.txt'
      ].join('\r\n'), '');
    }
    cb(null, '', '');
  };

  const scan = await wingetUpdater.scanOutdatedApps({
    execFileFn: mockExec,
    rigProfile: mockRig,
    runningProcesses: ['7zFM'],
    freeDiskBytes: 50 * 1024 ** 3,
    skipNetwork: true
  });
  assert.equal(scan.success, true);
  assert.equal(scan.lowDiskSpace, false);

  const byId = Object.fromEntries(scan.apps.map(a => [a.id, a]));
  assert.equal(byId['7zip.7zip'].category, 'third_party');
  assert.equal(byId['7zip.7zip'].tier, 'safe_recommended');
  assert.equal(byId['7zip.7zip'].isRunning, true);
  assert.ok(byId['7zip.7zip'].chips.includes('Close App First'));
  assert.equal(byId['7zip.7zip'].defaultSelected, false, 'Running app must be unchecked by default');

  assert.equal(byId['Microsoft.VCRedist.2015+.x64'].category, 'system_runtime');
  assert.equal(byId['Microsoft.VCRedist.2015+.x64'].tier, 'safe_recommended');
  assert.equal(byId['Microsoft.VCRedist.2015+.x64'].defaultSelected, true);
  assert.ok(byId['Microsoft.VCRedist.2015+.x64'].chips.includes('Reboot May Be Required'));

  assert.equal(byId['Nvidia.GeForceExperience'].category, 'drivers_hardware');
  assert.equal(byId['Nvidia.GeForceExperience'].tier, 'caution');
  assert.equal(byId['Nvidia.GeForceExperience'].vendorMatch, true);
  assert.equal(byId['Nvidia.GeForceExperience'].driverVendor, 'NVIDIA');
  assert.equal(byId['Nvidia.GeForceExperience'].interactiveRecommended, true);
  assert.equal(byId['Nvidia.GeForceExperience'].holdOff, true);
  assert.equal(byId['Nvidia.GeForceExperience'].defaultSelected, false);

  assert.equal(byId['Logitech.GHUB'].category, 'drivers_hardware');
  assert.equal(byId['Logitech.GHUB'].vendorMatch, false);
  assert.equal(byId['Logitech.GHUB'].holdOff, false);
  assert.equal(byId['Logitech.GHUB'].defaultSelected, false);

  assert.equal(byId['Playnite.Playnite'].category, 'games_launchers');
  assert.equal(byId['Playnite.Playnite'].tier, 'caution');
  assert.equal(byId['Playnite.Playnite'].defaultSelected, false);

  assert.equal(byId['RiotGames.Vanguard'].protected, true);
  assert.equal(byId['RiotGames.Vanguard'].defaultSelected, false);
  assert.equal(byId['Valve.Steam'].protected, true);
  assert.equal(byId['Valve.Steam'].defaultSelected, false);

  assert.equal(byId['Git.Git'].pinned, true);
  assert.equal(byId['Git.Git'].defaultSelected, false, 'Pinned package must not be defaultSelected');

  // Low disk space (< 2 GB) forces all defaultSelected = false
  const lowDiskScan = await wingetUpdater.scanOutdatedApps({
    execFileFn: mockExec,
    rigProfile: mockRig,
    runningProcesses: [],
    freeDiskBytes: 1.5 * 1024 ** 3,
    skipNetwork: true
  });
  assert.equal(lowDiskScan.lowDiskSpace, true);
  assert.equal(lowDiskScan.freeDiskGB, 1.5);
  assert.ok(lowDiskScan.apps.every(a => a.defaultSelected === false));

  // 4. updateWingetPackage guards: low disk, holdOff batch/silent block, driver --interactive default
  const blockedLowDisk = await wingetUpdater.updateWingetPackage('7zip.7zip', {
    freeDiskBytes: 1.2 * 1024 ** 3,
    execFileFn: () => { throw new Error('Should not run on < 2 GB free'); }
  });
  assert.equal(blockedLowDisk.success, false);
  assert.equal(blockedLowDisk.lowDiskSpace, true);
  assert.equal(blockedLowDisk.refused, true);

  const blockedBatchHoldOff = await wingetUpdater.updateWingetPackage('Nvidia.GeForceExperience', {
    available: '572.16',
    isBatch: true,
    freeDiskBytes: 20 * 1024 ** 3,
    execFileFn: () => { throw new Error('Should not run hold_off in batch'); }
  });
  assert.equal(blockedBatchHoldOff.success, false);
  assert.equal(blockedBatchHoldOff.holdOff, true);
  assert.equal(blockedBatchHoldOff.refused, true);

  const blockedSilentHoldOff = await wingetUpdater.updateWingetPackage('Nvidia.GeForceExperience', {
    available: '572.16',
    freeDiskBytes: 20 * 1024 ** 3,
    execFileFn: () => { throw new Error('Should not run unconfirmed silent hold_off'); }
  });
  assert.equal(blockedSilentHoldOff.success, false);
  assert.equal(blockedSilentHoldOff.requiresConfirmation, true);

  let driverArgs = null;
  const driverUpdateOk = await wingetUpdater.updateWingetPackage('Logitech.GHUB', {
    available: '2024.7.0',
    freeDiskBytes: 20 * 1024 ** 3,
    execFileFn: (_f, args, _o, cb) => {
      driverArgs = args;
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => {};
      setImmediate(() => cb(null, 'Successfully installed', ''));
      return child;
    }
  });
  assert.equal(driverUpdateOk.success, true);
  assert.equal(driverUpdateOk.interactive, true);
  assert.ok(driverArgs.includes('--interactive'), 'drivers_hardware must default to --interactive');
  assert.equal(driverArgs.includes('--silent'), false);

  // 5. getPackageReleaseNotesUrl
  const notesRes = await wingetUpdater.getPackageReleaseNotesUrl('7zip.7zip', { execFileFn: mockExec });
  assert.equal(notesRes.success, true);
  assert.equal(notesRes.releaseNotesUrl, 'https://www.7-zip.org/history.txt');
  assert.equal(notesRes.packageUrl, 'https://www.7-zip.org/download.html');
  assert.equal(notesRes.url, 'https://www.7-zip.org/history.txt');

  const badNotes = await wingetUpdater.getPackageReleaseNotesUrl('bad id;whoami', { execFileFn: mockExec });
  assert.equal(badNotes.success, false);
});

test('safety-metadata.js covers every suite category/subcategory and enforces strict defaultSelected invariant across all engines & UI fallbacks', async () => {
  const all = safetyMetadata.getAllSafetyMetadata();
  const entries = Object.values(all.entries);
  const validTiers = new Set(['safe_recommended', 'optional', 'caution', 'advanced']);
  const validChips = new Set(Object.values(safetyMetadata.ADVISORY_CHIPS));

  // 1. Strict invariant + required plain-English fields across all metadata entries
  for (const e of entries) {
    assert.ok(validTiers.has(e.tier), `Invalid tier on ${e.id}: ${e.tier}`);
    assert.ok(typeof e.plainSummary === 'string' && e.plainSummary.trim().length > 10, `Missing plainSummary on ${e.id}`);
    assert.ok(typeof e.expectedImpact === 'string' && e.expectedImpact.trim().length > 5, `Missing expectedImpact on ${e.id}`);
    assert.ok(typeof e.sideEffects === 'string' && e.sideEffects.trim().length > 5, `Missing sideEffects on ${e.id}`);
    assert.ok(typeof e.nativeMethod === 'string' && e.nativeMethod.trim().length > 5, `Missing nativeMethod on ${e.id}`);
    assert.ok(Array.isArray(e.chips));
    for (const c of e.chips) {
      assert.ok(validChips.has(c), `Invalid chip "${c}" on ${e.id}`);
    }
    if (e.tier !== 'safe_recommended') {
      assert.equal(e.defaultSelected, false, `Invariant violated: ${e.id} (${e.tier}) cannot have defaultSelected === true`);
    }
  }

  // 2. Every required category & subcategory exists
  const requiredByCategory = {
    general: ['user_temp', 'windows_temp', 'recycle_bin', 'thumbnails', 'recent_items', 'crash_dumps', 'windows_logs', 'error_reporting', 'clipboard'],
    system: ['software_distribution', 'delivery_optimization', 'prefetch', 'defender_scans', 'event_logs', 'dism_cleanup', 'dism_reset_base'],
    browser: ['browser_cache', 'browser_history', 'browser_cookies'],
    storage: ['large_files', 'duplicate_hunter', 'orphan_shortcuts'],
    optimizer: ['ram_trim', 'drive_space', 'startup_apps', 'services_panel', 'DiagTrack', 'dmwappushservice', 'RetailDemo', 'Fax', 'XblAuthManager', 'XboxGipSvc', 'SysMain'],
    debloater: ['telemetry', 'bing_search', 'game_dvr', 'debloat_delivery_optimization', 'consumer_features', 'hibernation', 'ultimate_power', 'visual_fx', 'ntfs_speed', 'network_throttling', 'gaming_ultra'],
    apps: ['app_uninstaller', 'winget_updates', 'winget_third_party', 'winget_system_runtime', 'winget_drivers_hardware', 'winget_games_launchers', 'maintenance_scheduler'],
    network: ['network_sockets', 'network_kill', 'network_block', 'network_repair_flushdns', 'network_repair_renewip', 'network_repair_winsock', 'network_repair_tcpip', 'network_repair_arp', 'network_repair_firewall', 'network_wifi_keys', 'network_app_bandwidth'],
    security: ['dns_doh', 'dns_leak_audit', 'dns_custom_profiles', 'checkpoints_restore_point', 'checkpoints_config_ledger', 'checkpoints_revert_all']
  };

  for (const [cat, ids] of Object.entries(requiredByCategory)) {
    const overview = safetyMetadata.getCategorySafetyOverview(cat);
    assert.ok(overview.title && overview.summary, `Missing category overview for ${cat}`);
    for (const id of ids) {
      const meta = safetyMetadata.getSafetyMetadata(id, cat);
      assert.ok(meta, `Missing safety metadata for ${cat}/${id}`);
      assert.equal(meta.category, cat);
    }
  }

  // 3. Cross-engine invariant check on cleaner targets, optimizer services/tweaks, winget classifications, and UI fallback entries
  for (const t of [...cleaner.getGeneralTargets(), ...cleaner.getSystemTargets()]) {
    if (t.tier !== 'safe_recommended') {
      assert.equal(t.defaultSelected, false, `Cleaner target ${t.id} (${t.tier}) must have defaultSelected: false`);
      assert.equal(t.enabledDefault, false, `Cleaner target ${t.id} (${t.tier}) must have enabledDefault: false`);
    }
  }

  const svcs = await optimizer.getServicesStatus({
    rigProfile: { hasHdd: true },
    runPowerShellFn: async () => ({ code: 0, stdout: '[]', stderr: '' })
  });
  const tweaks = await optimizer.getDebloaterTweaks({
    rigProfile: { chassis: { isLaptop: true }, power: { hasBattery: true, onBattery: true } },
    hiberfilPath: path.join(os.tmpdir(), 'nonexistent_hiber.sys'),
    runPowerShellFn: async () => ({ code: 0, stdout: '{}', stderr: '' })
  });
  for (const item of [...svcs, ...tweaks]) {
    if (item.tier !== 'safe_recommended') {
      assert.equal(item.defaultSelected, false, `Optimizer item ${item.id || item.name} (${item.tier}) violated invariant`);
    }
  }

  const useSafetySrc = readText('src/hooks/useSafetyAndRig.js');
  const uiFallbacks = [...useSafetySrc.matchAll(/tier:\s*'([^']+)'[\s\S]{0,120}?defaultSelected:\s*(true|false)/g)];
  assert.ok(uiFallbacks.length >= 60, 'Expected full client-side fallback metadata entries in useSafetyAndRig.js');
  for (const m of uiFallbacks) {
    if (m[1] !== 'safe_recommended') {
      assert.equal(m[2], 'false', `Frontend fallback tier "${m[1]}" must never have defaultSelected: true`);
    }
  }
});

test('Stage 7 IPC validator, main/preload bridges, package.json, and UI clarity wiring are complete', async () => {
  // 1. IPC validator runtime guard checks for Stage 7 additions
  const cleanResetValid = ipcValidator.validateChannelArgs('cleaner:cleanTarget', [{ id: 'dism_reset_base', name: 'DISM ResetBase', type: 'special_dism_reset_base' }]);
  assert.equal(cleanResetValid.valid, true);

  const wingetValid = ipcValidator.validateChannelArgs('tools:updateWingetPackage', [
    'Nvidia.GeForceExperience',
    { interactive: true, name: 'NVIDIA GeForce Experience', version: '3.27', available: '572.16', isBatch: false, confirmHoldOff: true }
  ]);
  assert.equal(wingetValid.valid, true);

  const notesValid = ipcValidator.validateChannelArgs('tools:getPackageReleaseNotesUrl', ['7zip.7zip']);
  assert.equal(notesValid.valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tools:getPackageReleaseNotesUrl', ['7zip;whoami']).valid, false);

  assert.equal(ipcValidator.validateChannelArgs('tools:openExternalUrl', ['https://www.7-zip.org/history.txt']).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tools:openExternalUrl', ['http://example.com/notes']).valid, true);
  assert.equal(ipcValidator.validateChannelArgs('tools:openExternalUrl', ['javascript:alert(1)']).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('tools:openExternalUrl', ['file:///C:/Windows/System32/calc.exe']).valid, false);
  assert.equal(ipcValidator.validateChannelArgs('tools:openExternalUrl', ['ftp://example.com/file']).valid, false);

  // 2. main.js, preload.js, package.json wiring
  const mainJs = readText('electron/main.js');
  const preloadJs = readText('electron/preload.js');
  const pkgJson = JSON.parse(readText('package.json'));

  assert.ok(pkgJson.build.files.includes('advisories/**/*'), 'package.json build.files must bundle advisories/**/*');
  for (const ch of [
    'system:getRigProfile',
    'safety:getAllMetadata',
    'cleaner:analyzeDismStore',
    'optimizer:getRamTrimGuidance',
    'tools:getPackageReleaseNotesUrl',
    'tools:openExternalUrl'
  ]) {
    assert.ok(mainJs.includes(ch), `electron/main.js missing IPC handler ${ch}`);
    assert.ok(preloadJs.includes(ch), `electron/preload.js missing IPC invoke ${ch}`);
  }

  // 3. Frontend Stage 7 components & tabs wiring
  const badgeSrc = readText('src/components/SafetyTierBadge.jsx');
  assert.match(badgeSrc, /What does this do\?/);
  assert.match(badgeSrc, /Create Restore Point/);
  assert.match(badgeSrc, /createRestorePoint/);
  assert.match(badgeSrc, /e\.stopPropagation\(\)/);

  const sysCleanSrc = readText('src/tabs/SystemCleanTab.jsx');
  assert.match(sysCleanSrc, /WinSxS Component Store Breakdown/);
  assert.match(sysCleanSrc, /Explorer Reported Size/);
  assert.match(sysCleanSrc, /Actual Size/);
  assert.match(sysCleanSrc, /Shared with Windows \[Not Reclaimable\]/);
  assert.match(sysCleanSrc, /Backups &amp; Disabled Features/);
  assert.match(sysCleanSrc, /Cache &amp; Temp/);
  assert.match(sysCleanSrc, /Last Cleanup Date/);
  assert.match(sysCleanSrc, /Reclaimable Packages/);
  assert.match(sysCleanSrc, /Recommended: Yes/);
  assert.match(sysCleanSrc, /analyzeDismStore/);
  assert.match(sysCleanSrc, /dismBreakdown/);
  assert.match(sysCleanSrc, /Select Safe &amp; Recommended Only/);

  const wingetPanelSrc = readText('src/components/tools/WingetUpdatesPanel.jsx');
  for (const requiredText of [
    'App Updates (Winget)',
    '3rd-Party Apps',
    'System & Runtimes',
    'Drivers & Hardware',
    'Games & Launchers',
    'Select Safe &amp; Stable Only',
    'HOLD OFF — KNOWN ISSUES REPORTED',
    'Vendor Changelog',
    'Close App First',
    'PINNED',
    'MATCHES YOUR',
    'Less than 2 GB Free'
  ]) {
    assert.ok(wingetPanelSrc.includes(requiredText), `WingetUpdatesPanel.jsx missing "${requiredText}"`);
  }

  const appStoreSrc = readText('src/tabs/AppStoreTab.jsx');
  assert.match(appStoreSrc, /getPackageReleaseNotesUrl/);
  assert.match(appStoreSrc, /openExternalUrl/);
  assert.match(appStoreSrc, /available:\s*pkg\.available/);

  const stage7UiFiles = [
    'src/tabs/GeneralCleanTab.jsx',
    'src/tabs/SystemCleanTab.jsx',
    'src/tabs/BrowserCleanTab.jsx',
    'src/tabs/OptimisationTab.jsx',
    'src/components/CircularRamInstrument.jsx',
    'src/tabs/WindowsDebloaterTab.jsx',
    'src/tabs/CheckpointsTab.jsx',
    'src/components/tools/AppUninstallerPanel.jsx',
    'src/components/tools/LargeFilesPanel.jsx',
    'src/components/tools/DuplicateHunterPanel.jsx',
    'src/components/tools/OrphanShortcutsPanel.jsx',
    'src/components/tools/MaintenanceSchedulerPanel.jsx',
    'src/components/tools/WifiKeysPanel.jsx',
    'src/components/tools/WingetUpdatesPanel.jsx',
    'src/components/uninstaller/RevoPrepareStage.jsx',
    'src/components/network/SocketGuardPanel.jsx',
    'src/components/network/NetworkRepairPanel.jsx',
    'src/components/network/AppBandwidthTable.jsx',
    'src/components/dns/DnsStatusBanner.jsx',
    'src/components/dns/DnsLeakAuditPanel.jsx',
    'src/components/dns/DnsProfilesSection.jsx',
    'src/components/dns/DnsPresetsAndBenchmark.jsx'
  ];
  for (const rel of stage7UiFiles) {
    const content = readText(rel);
    assert.match(content, /SafetyTierBadge/, `Expected SafetyTierBadge in ${rel}`);
  }
});
