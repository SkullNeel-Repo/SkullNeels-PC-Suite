const { execFile } = require('child_process');
const { promisify } = require('util');
const os = require('os');
const { resolveSystemBinary, parseLastJsonPayload } = require('./engine-utils');

const execFileAsync = promisify(execFile);

/**
 * Pure, deterministic user-mode rig bottleneck analyzer.
 * Never fabricates unavailable hardware telemetry: reports `null` / "Unavailable"
 * whenever Windows does not cleanly expose a metric in user mode (e.g. PCIe link width/gen
 * on locked controllers, vendor-specific throttle bits, or max monitor Hz on generic drivers).
 */
function analyzeRigBottlenecks(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const findings = [];
  const unavailableMetrics = [];

  // 1. Display refresh rate, HDR & DPI scaling
  const displays = Array.isArray(input.displays) ? input.displays : [];
  const displaySummary = displays.map((d) => {
    const currentHz = Number.isFinite(Number(d?.currentHz)) && Number(d.currentHz) > 0 ? Number(d.currentHz) : null;
    const maxHz = Number.isFinite(Number(d?.maxHz)) && Number(d.maxHz) > 0 ? Number(d.maxHz) : null;
    const dpiScalePct = Number.isFinite(Number(d?.dpiScalePct)) && Number(d.dpiScalePct) > 0 ? Number(d.dpiScalePct) : null;
    const hdrEnabled = typeof d?.hdrEnabled === 'boolean' ? d.hdrEnabled : null;
    const name = String(d?.name || 'Display').trim() || 'Display';

    if (currentHz !== null && maxHz !== null && maxHz > currentHz + 5 && currentHz <= 65 && maxHz >= 100) {
      findings.push({
        id: `display-hz-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        category: 'Display',
        severity: 'warning',
        title: `${name} is running at ${currentHz} Hz (supports up to ${maxHz} Hz)`,
        impact: 'Lower refresh rate increases visible motion blur and display latency in games and desktop scrolling.',
        recommendation: `Switch Windows Display settings to ${maxHz} Hz.`,
        fixLabel: 'Open Display Settings',
        fixTarget: { tab: 'gaming', subTab: 'latency', msSettingsUri: 'ms-settings:display-advanced' },
        metric: { currentHz, maxHz }
      });
    } else if (maxHz === null) {
      unavailableMetrics.push({ metric: `displayMaxHz:${name}`, value: null, label: 'Unavailable' });
    }

    return {
      name,
      currentHz,
      maxHz,
      dpiScalePct,
      hdrEnabled,
      hdrLabel: hdrEnabled === null ? 'Unavailable' : (hdrEnabled ? 'On' : 'Off')
    };
  });

  if (displays.length === 0) {
    unavailableMetrics.push({ metric: 'displays', value: null, label: 'Unavailable' });
  }

  // 2. RAM configuration (channel count + XMP/EXPO-off hint)
  const ramModules = Array.isArray(input.ramModules) ? input.ramModules.filter(Boolean) : [];
  const totalSlots = Number.isInteger(Number(input.ramTotalSlots)) && Number(input.ramTotalSlots) > 0
    ? Number(input.ramTotalSlots)
    : null;
  let ramSummary = {
    moduleCount: ramModules.length,
    totalSlots,
    channelHint: 'Unavailable',
    speedMHz: null,
    configuredClockMHz: null,
    totalGB: null,
    xmpLikelyOff: null
  };

  if (ramModules.length > 0) {
    const speeds = ramModules.map((m) => Number(m?.speedMHz)).filter((n) => Number.isFinite(n) && n > 0);
    const configured = ramModules.map((m) => Number(m?.configuredClockMHz)).filter((n) => Number.isFinite(n) && n > 0);
    const totalBytes = ramModules.reduce((acc, m) => acc + (Number(m?.capacityBytes) || 0), 0);
    const speedMHz = speeds.length > 0 ? Math.max(...speeds) : null;
    const configuredClockMHz = configured.length > 0 ? Math.min(...configured) : null;
    const slotsUsed = ramModules.length;
    const channelHint = slotsUsed === 1 ? 'Single-Channel' : (slotsUsed >= 2 ? 'Dual/Multi-Channel' : 'Unavailable');
    const xmpLikelyOff = (speedMHz !== null && configuredClockMHz !== null)
      ? (speedMHz - configuredClockMHz >= 200)
      : null;

    ramSummary = {
      moduleCount: slotsUsed,
      totalSlots,
      channelHint,
      speedMHz,
      configuredClockMHz,
      totalGB: totalBytes > 0 ? Math.round((totalBytes / (1024 ** 3)) * 10) / 10 : null,
      xmpLikelyOff
    };

    if (slotsUsed === 1 && (totalSlots === null || totalSlots >= 2)) {
      findings.push({
        id: 'ram-single-channel',
        category: 'Memory',
        severity: 'warning',
        title: 'Memory is running in single-channel configuration (1 DIMM detected)',
        impact: 'Single-channel RAM cuts peak memory bandwidth roughly in half, which can reduce 1% low FPS and integrated GPU speed.',
        recommendation: 'If your motherboard has an open DIMM slot, installing a matching second stick unlocks dual-channel bandwidth.',
        fixLabel: 'Review Hardware Details',
        fixTarget: { tab: 'overview', subTab: 'hardware' },
        metric: { slotsUsed, totalSlots }
      });
    }

    if (xmpLikelyOff === true) {
      findings.push({
        id: 'ram-xmp-hint',
        category: 'Memory',
        severity: 'info',
        title: `RAM running below rated speed (${configuredClockMHz} MT/s vs ${speedMHz} MT/s)`,
        impact: 'Your memory modules may be operating at default JEDEC speed instead of their rated XMP/EXPO profile.',
        recommendation: 'Check BIOS/UEFI memory settings manually if your board supports XMP or EXPO. This suite never modifies BIOS or overclock settings.',
        fixLabel: 'Learn More',
        fixTarget: { tab: 'overview', subTab: 'hardware' },
        metric: { configuredClockMHz, speedMHz }
      });
    } else if (speedMHz === null || configuredClockMHz === null) {
      unavailableMetrics.push({ metric: 'ramClockProfile', value: null, label: 'Unavailable' });
    }
  } else {
    unavailableMetrics.push({ metric: 'ramModules', value: null, label: 'Unavailable' });
  }

  // 3. PCIe link width / generation (best-effort user-mode PnP properties; honest null if unavailable)
  const pcieDevices = Array.isArray(input.pcieDevices) ? input.pcieDevices : [];
  let pcieSummary = {
    available: false,
    label: 'Unavailable',
    devices: []
  };

  if (pcieDevices.length > 0) {
    const normalized = pcieDevices.map((dev) => {
      const curGen = Number.isFinite(Number(dev?.currentLinkSpeed)) && Number(dev.currentLinkSpeed) > 0 ? Number(dev.currentLinkSpeed) : null;
      const maxGen = Number.isFinite(Number(dev?.maxLinkSpeed)) && Number(dev.maxLinkSpeed) > 0 ? Number(dev.maxLinkSpeed) : null;
      const curWidth = Number.isFinite(Number(dev?.currentLinkWidth)) && Number(dev.currentLinkWidth) > 0 ? Number(dev.currentLinkWidth) : null;
      const maxWidth = Number.isFinite(Number(dev?.maxLinkWidth)) && Number(dev.maxLinkWidth) > 0 ? Number(dev.maxLinkWidth) : null;
      const name = String(dev?.name || 'PCIe GPU/Device').trim();

      if (curWidth !== null && maxWidth !== null && curWidth < maxWidth) {
        findings.push({
          id: `pcie-width-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          category: 'PCIe',
          severity: 'warning',
          title: `${name} link width is x${curWidth} (max x${maxWidth})`,
          impact: 'Running below maximum PCIe lanes can constrain asset streaming bandwidth in modern games (note: some devices idle at lower link speed).',
          recommendation: 'Confirm the card is seated in the primary top PCIe slot and re-check under light GPU load.',
          fixLabel: 'Review Hardware',
          fixTarget: { tab: 'overview', subTab: 'hardware' },
          metric: { curWidth, maxWidth, curGen, maxGen }
        });
      }

      return {
        name,
        currentLinkGen: curGen,
        maxLinkGen: maxGen,
        currentLinkWidth: curWidth,
        maxLinkWidth: maxWidth,
        status: (curWidth !== null || curGen !== null) ? 'available' : 'Unavailable'
      };
    });
    const hasAny = normalized.some((d) => d.status === 'available');
    pcieSummary = {
      available: hasAny,
      label: hasAny ? 'Reported by Windows PnP' : 'Unavailable',
      devices: normalized
    };
    if (!hasAny) {
      unavailableMetrics.push({ metric: 'pcieLinkWidthGen', value: null, label: 'Unavailable' });
    }
  } else {
    unavailableMetrics.push({ metric: 'pcieLinkWidthGen', value: null, label: 'Unavailable' });
  }

  // 4. Storage headroom (SSD / NVMe < 15% free)
  const drives = Array.isArray(input.drives) ? input.drives.filter(Boolean) : [];
  const storageSummary = drives.map((d) => {
    const totalGB = Number.isFinite(Number(d?.totalGB)) && Number(d.totalGB) > 0 ? Number(d.totalGB) : null;
    const freeGB = Number.isFinite(Number(d?.freeGB)) && Number(d.freeGB) >= 0 ? Number(d.freeGB) : null;
    const freePct = (totalGB !== null && freeGB !== null && totalGB > 0)
      ? Math.round((freeGB / totalGB) * 1000) / 10
      : null;
    const driveLetter = String(d?.letter || d?.name || 'Drive').trim();
    const isSsd = Boolean(d?.isSsd !== false && !/hdd|rotational/i.test(String(d?.mediaType || '')));

    if (freePct !== null && freePct < 15) {
      findings.push({
        id: `storage-low-${driveLetter.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
        category: 'Storage',
        severity: freePct < 8 ? 'critical' : 'warning',
        title: `${driveLetter} has only ${freePct}% free space (${freeGB !== null ? `${freeGB} GB` : 'low'} remaining)`,
        impact: isSsd
          ? 'SSDs slow down noticeably and wear faster when kept above 85% full.'
          : 'Low disk space blocks Windows Updates, game patches, and swap expansion.',
        recommendation: 'Review temporary files, old installers, or large game captures to reclaim space.',
        fixLabel: 'Open Cleaner',
        fixTarget: { tab: 'cleaner', subTab: 'quick' },
        metric: { driveLetter, freePct, freeGB, totalGB }
      });
    }

    return { letter: driveLetter, freePct, freeGB, totalGB, mediaType: d?.mediaType || (isSsd ? 'SSD' : 'HDD') };
  });

  // 5. Pagefile / virtual memory health
  let pagefileSummary = {
    configuredMB: null,
    peakUsedMB: null,
    automaticManaged: null,
    label: 'Unavailable'
  };
  if (input.pagefile && typeof input.pagefile === 'object') {
    const allocatedMB = Number.isFinite(Number(input.pagefile.allocatedMB)) && Number(input.pagefile.allocatedMB) >= 0
      ? Number(input.pagefile.allocatedMB)
      : null;
    const peakUsedMB = Number.isFinite(Number(input.pagefile.peakUsedMB)) && Number(input.pagefile.peakUsedMB) >= 0
      ? Number(input.pagefile.peakUsedMB)
      : null;
    const automaticManaged = typeof input.pagefile.automaticManaged === 'boolean' ? input.pagefile.automaticManaged : null;
    pagefileSummary = {
      configuredMB: allocatedMB,
      peakUsedMB,
      automaticManaged,
      label: allocatedMB === null ? 'Unavailable' : (allocatedMB === 0 ? 'Disabled' : `${allocatedMB} MB`)
    };

    if (allocatedMB === 0 && automaticManaged !== true) {
      findings.push({
        id: 'pagefile-disabled',
        category: 'Memory',
        severity: 'warning',
        title: 'Windows pagefile (virtual memory) appears disabled',
        impact: 'Games and browsers can crash unexpectedly with out-of-memory errors even when physical RAM looks available.',
        recommendation: 'Set virtual memory to "Automatically manage paging file size for all drives" in System Properties.',
        fixLabel: 'Open System About',
        fixTarget: { tab: 'overview', subTab: 'hardware', msSettingsUri: 'ms-settings:about' },
        metric: { allocatedMB }
      });
    } else if (allocatedMB !== null && allocatedMB > 0 && allocatedMB < 1024 && automaticManaged !== true) {
      findings.push({
        id: 'pagefile-small',
        category: 'Memory',
        severity: 'info',
        title: `Manual pagefile is small (${allocatedMB} MB)`,
        impact: 'Modern games and heavy browser sessions may hit virtual memory limits if the pagefile is capped below 1 GB.',
        recommendation: 'Allow Windows to automatically manage the pagefile size.',
        fixLabel: 'Open System About',
        fixTarget: { tab: 'overview', subTab: 'hardware', msSettingsUri: 'ms-settings:about' },
        metric: { allocatedMB }
      });
    }
  } else {
    unavailableMetrics.push({ metric: 'pagefile', value: null, label: 'Unavailable' });
  }

  // 6. Thermal / power-limit throttle clues (honest null when Windows hides bits in user mode)
  let thermalThrottleSummary = {
    available: false,
    cpuThrottling: null,
    gpuThrottling: null,
    powerLimitReason: null,
    label: 'Unavailable'
  };
  if (input.thermal && typeof input.thermal === 'object') {
    const cpuThrottling = typeof input.thermal.cpuThrottling === 'boolean' ? input.thermal.cpuThrottling : null;
    const gpuThrottling = typeof input.thermal.gpuThrottling === 'boolean' ? input.thermal.gpuThrottling : null;
    const powerLimitReason = input.thermal.powerLimitReason ? String(input.thermal.powerLimitReason) : null;
    const hasAny = cpuThrottling !== null || gpuThrottling !== null || powerLimitReason !== null;
    thermalThrottleSummary = {
      available: hasAny,
      cpuThrottling,
      gpuThrottling,
      powerLimitReason,
      label: hasAny ? (cpuThrottling || gpuThrottling ? 'Throttle detected' : 'Normal') : 'Unavailable'
    };
    if (cpuThrottling === true || gpuThrottling === true) {
      findings.push({
        id: 'thermal-throttle-active',
        category: 'Thermals',
        severity: 'warning',
        title: `${cpuThrottling && gpuThrottling ? 'CPU and GPU' : (cpuThrottling ? 'CPU' : 'GPU')} thermal or power throttling clue detected`,
        impact: 'Sustained throttling drops clock speeds, lowering frame rates and responsiveness under load.',
        recommendation: 'Check dust filters, fan curves, laptop vents, and ambient room temperature.',
        fixLabel: 'Check Health Status',
        fixTarget: { tab: 'overview', subTab: 'cockpit' },
        metric: { cpuThrottling, gpuThrottling, powerLimitReason }
      });
    }
    if (!hasAny) {
      unavailableMetrics.push({ metric: 'thermalThrottleBits', value: null, label: 'Unavailable' });
    }
  } else {
    unavailableMetrics.push({ metric: 'thermalThrottleBits', value: null, label: 'Unavailable' });
  }

  const severityOrder = { critical: 0, warning: 1, info: 2 };
  findings.sort((a, b) => (severityOrder[a.severity] ?? 3) - (severityOrder[b.severity] ?? 3));

  const criticalCount = findings.filter((f) => f.severity === 'critical').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const infoCount = findings.filter((f) => f.severity === 'info').length;

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    sourceMode: 'user-mode-read-only',
    summary: {
      totalFindings: findings.length,
      criticalCount,
      warningCount,
      infoCount,
      healthLabel: criticalCount > 0 ? 'Attention Needed' : (warningCount > 0 ? 'Improvements Available' : 'Well Balanced')
    },
    displays: displaySummary,
    ram: ramSummary,
    pcie: pcieSummary,
    storage: storageSummary,
    pagefile: pagefileSummary,
    thermal: thermalThrottleSummary,
    unavailableMetrics,
    findings
  };
}

/**
 * Demand-gated Windows read-only WMI/CIM collector for the Bottleneck Audit.
 * Zero idle background polling; returns honest Unavailable fields on non-Windows hosts.
 */
async function runBottleneckAudit(options = {}) {
  if (options.rawSnapshot && typeof options.rawSnapshot === 'object') {
    return analyzeRigBottlenecks(options.rawSnapshot);
  }

  if (process.platform !== 'win32') {
    return analyzeRigBottlenecks({
      displays: [],
      ramModules: [],
      ramTotalSlots: null,
      pcieDevices: [],
      drives: [],
      pagefile: null,
      thermal: null
    });
  }

  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$out = [ordered]@{
  displays = @()
  ramModules = @()
  ramTotalSlots = $null
  pcieDevices = @()
  drives = @()
  pagefile = $null
  thermal = $null
}

# 1. Displays (video controller refresh rate + best-effort PnP max Hz)
$vcs = @(Get-CimInstance Win32_VideoController)
foreach ($vc in $vcs) {
  if (-not $vc.Name -or $vc.Name -match 'Microsoft Basic') { continue }
  $cur = if ($vc.CurrentRefreshRate -gt 0) { [int]$vc.CurrentRefreshRate } else { $null }
  $max = if ($vc.MaxRefreshRate -gt 0) { [int]$vc.MaxRefreshRate } else { $null }
  $out.displays += [PSCustomObject]@{
    name = [string]$vc.Name
    currentHz = $cur
    maxHz = $max
    dpiScalePct = $null
    hdrEnabled = $null
  }
}

# 2. RAM Modules & Slot Count
$memArr = @(Get-CimInstance Win32_PhysicalMemory)
foreach ($m in $memArr) {
  $out.ramModules += [PSCustomObject]@{
    speedMHz = if ($m.Speed) { [int]$m.Speed } else { $null }
    configuredClockMHz = if ($m.ConfiguredClockSpeed) { [int]$m.ConfiguredClockSpeed } else { $null }
    capacityBytes = if ($m.Capacity) { [int64]$m.Capacity } else { 0 }
  }
}
$arrList = @(Get-CimInstance Win32_PhysicalMemoryArray)
$slotSum = 0
foreach ($a in $arrList) {
  if ($a.MemoryDevices -gt 0) { $slotSum += [int]$a.MemoryDevices }
}
if ($slotSum -gt 0) { $out.ramTotalSlots = $slotSum }

# 3. Best-effort PCIe link properties (honestly $null when driver/Windows hides DEVPKEY)
$gpuPnp = @(Get-PnpDevice -Class Display -Status OK)
foreach ($dev in $gpuPnp) {
  $curSpd = (Get-PnpDeviceProperty -InstanceId $dev.InstanceId -KeyName 'DEVPKEY_PciDevice_CurrentLinkSpeed').Data
  $maxSpd = (Get-PnpDeviceProperty -InstanceId $dev.InstanceId -KeyName 'DEVPKEY_PciDevice_MaxLinkSpeed').Data
  $curWid = (Get-PnpDeviceProperty -InstanceId $dev.InstanceId -KeyName 'DEVPKEY_PciDevice_CurrentLinkWidth').Data
  $maxWid = (Get-PnpDeviceProperty -InstanceId $dev.InstanceId -KeyName 'DEVPKEY_PciDevice_MaxLinkWidth').Data
  $out.pcieDevices += [PSCustomObject]@{
    name = [string]$dev.FriendlyName
    currentLinkSpeed = if ($curSpd) { [int]$curSpd } else { $null }
    maxLinkSpeed = if ($maxSpd) { [int]$maxSpd } else { $null }
    currentLinkWidth = if ($curWid) { [int]$curWid } else { $null }
    maxLinkWidth = if ($maxWid) { [int]$maxWid } else { $null }
  }
}

# 4. Fixed Drive Headroom
$disks = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3')
foreach ($d in $disks) {
  if ($d.Size -gt 0) {
    $out.drives += [PSCustomObject]@{
      letter = [string]$d.DeviceID
      totalGB = [math]::Round($d.Size / 1GB, 1)
      freeGB = [math]::Round($d.FreeSpace / 1GB, 1)
      mediaType = 'SSD/Fixed'
      isSsd = $true
    }
  }
}

# 5. Pagefile status (sum across all active pagefiles on all drives)
$cs = Get-CimInstance Win32_ComputerSystem | Select-Object -First 1
$pfs = @(Get-CimInstance Win32_PageFileUsage)
$pfAllocSum = 0
$pfPeakSum = 0
foreach ($pf in $pfs) {
  if ($pf.AllocatedBaseSize -ge 0) { $pfAllocSum += [int]$pf.AllocatedBaseSize }
  if ($pf.PeakUsage -ge 0) { $pfPeakSum += [int]$pf.PeakUsage }
}
$out.pagefile = [PSCustomObject]@{
  automaticManaged = if ($cs) { [bool]$cs.AutomaticManagedPagefile } else { $null }
  allocatedMB = if ($pfs.Count -gt 0) { $pfAllocSum } elseif ($cs -and -not $cs.AutomaticManagedPagefile) { 0 } else { $null }
  peakUsedMB = if ($pfs.Count -gt 0) { $pfPeakSum } else { $null }
}

$out | ConvertTo-Json -Depth 5 -Compress
`;

  try {
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 12000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }
    );
    const parsed = parseLastJsonPayload(String(stdout || ''), {});
    return {
      ...analyzeRigBottlenecks(parsed || {}),
      hostTotalRamGB: Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10
    };
  } catch (err) {
    return {
      ...analyzeRigBottlenecks({}),
      collectorWarning: err?.message || 'Unable to query Windows hardware bottleneck data.'
    };
  }
}

module.exports = {
  analyzeRigBottlenecks,
  runBottleneckAudit
};
