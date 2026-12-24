const { runPowerShell, createTtlCache, safeStr } = require('./system-info');
const { parseLastJsonPayload, suiteLogger } = require('./engine-utils');

const advisorCache = createTtlCache(10 * 60 * 1000); // 10 min cache

/**
 * Classifies a driver's age in days into a plain-English status tier.
 */
function classifyDriverAge(ageDays, deviceClass = '') {
  if (!Number.isFinite(ageDays) || ageDays < 0) {
    return { status: 'Unknown', severity: 'neutral', advice: 'Driver date unavailable' };
  }
  const cls = String(deviceClass || '').toUpperCase();
  const isGpu = cls === 'DISPLAY';
  const warnDays = isGpu ? 180 : 365;
  const agingDays = isGpu ? 365 : 730;

  if (ageDays >= agingDays) {
    return {
      status: 'Aging Driver',
      severity: 'warn',
      advice: isGpu
        ? 'GPU driver is over 1 year old — check official vendor release notes for game/security fixes.'
        : 'Driver is over 2 years old — check OEM support if experiencing hardware glitches.'
    };
  }
  if (ageDays >= warnDays) {
    return {
      status: 'Consider Updating',
      severity: 'info',
      advice: isGpu
        ? 'GPU driver is over 6 months old.'
        : 'Driver is over 1 year old.'
    };
  }
  return {
    status: 'Up to Date',
    severity: 'good',
    advice: 'Recent signed driver release.'
  };
}

/**
 * Parses raw WMI/CIM driver + hotfix + pending update payload into a normalized advisor report.
 */
function buildUpdateAdvisorReport(rawPayload, nowMs = Date.now()) {
  const payload = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
  const rawDrivers = Array.isArray(payload.drivers) ? payload.drivers : (payload.drivers ? [payload.drivers] : []);
  const rawPending = Array.isArray(payload.pendingUpdates) ? payload.pendingUpdates : (payload.pendingUpdates ? [payload.pendingUpdates] : []);

  const drivers = rawDrivers
    .filter(d => d && typeof d === 'object' && (d.DeviceName || d.FriendlyName))
    .map((d) => {
      const dateStr = safeStr(d.DriverDateIso || d.DriverDate, '');
      const parsedMs = dateStr ? Date.parse(dateStr) : NaN;
      const ageDays = Number.isFinite(parsedMs) ? Math.max(0, Math.floor((nowMs - parsedMs) / 86_400_000)) : null;
      const cls = safeStr(d.DeviceClass, 'System');
      const verdict = classifyDriverAge(ageDays !== null ? ageDays : -1, cls);
      return {
        deviceName: safeStr(d.DeviceName || d.FriendlyName, 'Device'),
        deviceClass: cls,
        provider: safeStr(d.DriverProviderName || d.Manufacturer, 'Microsoft / OEM'),
        version: safeStr(d.DriverVersion, 'Unknown'),
        driverDate: Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString().slice(0, 10) : 'Unknown',
        ageDays,
        ageMonths: ageDays !== null ? Math.round((ageDays / 30.4375) * 10) / 10 : null,
        status: verdict.status,
        severity: verdict.severity,
        advice: verdict.advice
      };
    })
    .sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1));

  const lastHotfixDateRaw = safeStr(payload.lastHotfixDate, '');
  const hotfixMs = lastHotfixDateRaw ? Date.parse(lastHotfixDateRaw) : NaN;
  const hotfixAgeDays = Number.isFinite(hotfixMs) ? Math.max(0, Math.floor((nowMs - hotfixMs) / 86_400_000)) : null;

  const pendingUpdates = rawPending
    .filter(u => u && typeof u === 'object' && u.Title)
    .map(u => ({
      title: safeStr(u.Title, 'Windows Update'),
      isSecurity: Boolean(u.IsSecurity),
      kb: safeStr(u.KB, ''),
      sizeMB: Number(u.MaxDownloadSizeMB) || 0
    }));

  const agingDriversCount = drivers.filter(d => d.severity === 'warn').length;
  const considerDriversCount = drivers.filter(d => d.severity === 'info').length;
  const upToDateDriversCount = drivers.filter(d => d.severity === 'good').length;
  const securityPendingCount = pendingUpdates.filter(u => u.isSecurity).length;

  let overallStatus = 'Up to Date';
  if (securityPendingCount > 0 || (hotfixAgeDays !== null && hotfixAgeDays > 60)) {
    overallStatus = 'Security Updates Recommended';
  } else if (agingDriversCount > 0 || pendingUpdates.length > 0) {
    overallStatus = 'Updates Available';
  }

  return {
    supported: true,
    overallStatus,
    lastHotfixId: safeStr(payload.lastHotfixId, 'Unknown'),
    lastHotfixDate: Number.isFinite(hotfixMs) ? new Date(hotfixMs).toISOString().slice(0, 10) : 'Unknown',
    hotfixAgeDays,
    pendingUpdatesCount: pendingUpdates.length,
    securityPendingCount,
    pendingUpdates: pendingUpdates.slice(0, 15),
    driversCount: drivers.length,
    upToDateDriversCount,
    agingDriversCount,
    considerDriversCount,
    drivers: drivers.slice(0, 20),
    inspectedAt: new Date(nowMs).toISOString()
  };
}

/**
 * 100% Read-Only Windows Update & Key Hardware Driver Age Advisor.
 * Never installs, modifies, or weakens Windows Update policies.
 */
async function getUpdateAndDriverAdvisor(options = {}) {
  const forceRefresh = Boolean(options.forceRefresh);
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;

  const loader = async () => {
    if (process.platform !== 'win32' && typeof options.runPowerShellFn !== 'function') {
      return {
        supported: false,
        overallStatus: 'Unavailable',
        lastHotfixId: 'N/A',
        lastHotfixDate: 'N/A',
        hotfixAgeDays: null,
        pendingUpdatesCount: 0,
        securityPendingCount: 0,
        pendingUpdates: [],
        driversCount: 0,
        agingDriversCount: 0,
        considerDriversCount: 0,
        drivers: [],
        inspectedAt: new Date().toISOString()
      };
    }

    const script = `
      $ErrorActionPreference = 'SilentlyContinue'
      $drivers = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object {
        $_.DeviceClass -in @('DISPLAY', 'NET', 'MEDIA', 'SCSIADAPTER', 'SYSTEM') -and
        $_.DeviceName -and $_.DriverDate -and
        $_.DeviceName -notmatch 'WAN Miniport|Kernel Debug|Composite Bus|Microsoft Basic|Root Enumerator|Direct Access'
      } | Sort-Object DriverDate -Ascending | Select-Object -First 24 | ForEach-Object {
        $iso = ''
        try { $iso = ([DateTime]$_.DriverDate).ToString('yyyy-MM-dd') } catch {}
        [PSCustomObject]@{
          DeviceName = $_.DeviceName
          DeviceClass = $_.DeviceClass
          DriverProviderName = $_.DriverProviderName
          DriverVersion = $_.DriverVersion
          DriverDateIso = $iso
        }
      })

      $lastHf = Get-HotFix | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 1
      $hfId = if ($lastHf) { [string]$lastHf.HotFixID } else { '' }
      $hfDate = if ($lastHf -and $lastHf.InstalledOn) { ([DateTime]$lastHf.InstalledOn).ToString('yyyy-MM-dd') } else { '' }

      $pending = @()
      try {
        $session = New-Object -ComObject Microsoft.Update.Session
        $searcher = $session.CreateUpdateSearcher()
        $searcher.Online = $false
        $res = $searcher.Search("IsInstalled=0 and IsHidden=0")
        foreach ($u in $res.Updates) {
          $isSec = $false
          foreach ($cat in $u.Categories) {
            if ($cat.Name -match 'Security|Critical') { $isSec = $true }
          }
          $kb = if ($u.KBArticleIDs.Count -gt 0) { "KB" + $u.KBArticleIDs.Item(0) } else { "" }
          $pending += [PSCustomObject]@{
            Title = $u.Title
            IsSecurity = $isSec
            KB = $kb
            MaxDownloadSizeMB = [Math]::Round($u.MaxDownloadSize / 1MB, 1)
          }
        }
      } catch {}

      [PSCustomObject]@{
        drivers = $drivers
        lastHotfixId = $hfId
        lastHotfixDate = $hfDate
        pendingUpdates = $pending
      } | ConvertTo-Json -Compress -Depth 4
    `;

    const res = await runPs(script);
    const queryFailed = !res || (res.code != null && res.code !== 0) || Boolean(res.error);
    const parsed = res && res.stdout ? parseLastJsonPayload(res.stdout, null) : null;
    if (queryFailed || !parsed || typeof parsed !== 'object') {
      suiteLogger.warn('update-advisor', 'Driver/Update audit failed or returned empty payload.');
      return {
        supported: true,
        overallStatus: 'Unknown',
        error: 'Unable to query Windows driver and update status.',
        lastHotfixId: 'Unknown',
        lastHotfixDate: 'Unknown',
        hotfixAgeDays: null,
        pendingUpdatesCount: 0,
        securityPendingCount: 0,
        pendingUpdates: [],
        driversCount: 0,
        upToDateDriversCount: 0,
        agingDriversCount: 0,
        considerDriversCount: 0,
        drivers: [],
        inspectedAt: new Date().toISOString()
      };
    }
    const report = buildUpdateAdvisorReport(parsed);
    suiteLogger.info('update-advisor', `Driver/Update audit complete: ${report.overallStatus} (${report.driversCount} drivers, ${report.pendingUpdatesCount} pending).`);
    return report;
  };

  if (typeof options.runPowerShellFn === 'function') {
    return await loader();
  }
  if (forceRefresh) advisorCache.invalidate();
  return await advisorCache.getOrLoad(loader);
}

module.exports = {
  classifyDriverAge,
  buildUpdateAdvisorReport,
  getUpdateAndDriverAdvisor
};
