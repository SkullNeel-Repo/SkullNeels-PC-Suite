const { runPowerShell, createTtlCache, safeStr } = require('./system-info');
const { parseLastJsonPayload } = require('./engine-utils');

const batteryCache = createTtlCache(60000);

const BATTERY_STATUS_MAP = {
  1: 'Discharging',
  2: 'AC Power / Plugged In',
  3: 'Fully Charged',
  4: 'Low Battery',
  5: 'Critical Battery',
  6: 'Charging',
  7: 'Charging (High)',
  8: 'Charging (Low)',
  9: 'Charging (Critical)',
  10: 'Unknown',
  11: 'Partially Charged'
};

/**
 * Pure parser for WMI battery capacity, cycle count, and wear classification.
 */
function parseBatteryReportData(raw) {
  if (!raw || !raw.HasBattery) {
    return {
      hasBattery: false,
      name: 'No Internal Battery Detected',
      manufacturer: '',
      chemistry: '',
      designCapacityMwh: null,
      fullChargeCapacityMwh: null,
      healthPercent: null,
      wearPercent: null,
      cycleCount: null,
      chargePercent: null,
      statusLabel: 'Desktop / AC Power',
      estimatedRuntimeMinutes: null,
      wearGrade: 'N/A',
      advisory: 'Desktop or AC-only system detected — no internal laptop battery present.'
    };
  }

  const design = Number(raw.DesignCapacityMwh) > 0 ? Math.round(Number(raw.DesignCapacityMwh)) : null;
  const full = Number(raw.FullChargeCapacityMwh) > 0 ? Math.round(Number(raw.FullChargeCapacityMwh)) : null;
  const healthPercent = (design && full)
    ? Math.min(100, Math.max(1, Math.round((full / design) * 100)))
    : null;
  const wearPercent = healthPercent !== null ? Math.max(0, 100 - healthPercent) : null;
  const cycleCount = raw.CycleCount != null && Number(raw.CycleCount) >= 0 ? Math.round(Number(raw.CycleCount)) : null;
  const chargePercent = raw.ChargePercent != null && Number.isFinite(Number(raw.ChargePercent))
    ? Math.min(100, Math.max(0, Math.round(Number(raw.ChargePercent))))
    : null;
  const statusCode = Number(raw.BatteryStatus) || 0;
  const statusLabel = BATTERY_STATUS_MAP[statusCode] || safeStr(raw.StatusLabel, 'Active');
  const runtimeRaw = Number(raw.EstimatedRunTime);
  const estimatedRuntimeMinutes = (Number.isFinite(runtimeRaw) && runtimeRaw > 0 && runtimeRaw < 100000)
    ? Math.round(runtimeRaw)
    : null;

  let wearGrade = 'Good';
  let advisory = 'Battery capacity is healthy for normal unplugged operation.';
  if (healthPercent !== null) {
    if (healthPercent >= 88) {
      wearGrade = 'Excellent';
      advisory = `Battery retains ${healthPercent}% of factory design capacity (${full.toLocaleString()} / ${design.toLocaleString()} mWh).`;
    } else if (healthPercent >= 75) {
      wearGrade = 'Good';
      advisory = `Normal aging: ${healthPercent}% of factory capacity remaining. Consider enabling 80% charge-limit in OEM BIOS/utility when mostly plugged in.`;
    } else if (healthPercent >= 55) {
      wearGrade = 'Fair';
      advisory = `Moderate battery degradation (${wearPercent}% wear). Runtime on battery is noticeably reduced.`;
    } else {
      wearGrade = 'Replace Soon';
      advisory = `Severe battery wear (${healthPercent}% of original capacity remaining). Consider scheduling a battery replacement.`;
    }
  }

  return {
    hasBattery: true,
    name: safeStr(raw.Name, 'Internal Laptop Battery'),
    manufacturer: safeStr(raw.Manufacturer, ''),
    chemistry: safeStr(raw.Chemistry, 'Li-Ion'),
    designCapacityMwh: design,
    fullChargeCapacityMwh: full,
    healthPercent,
    wearPercent,
    cycleCount,
    chargePercent,
    statusLabel,
    estimatedRuntimeMinutes,
    wearGrade,
    advisory
  };
}

/**
 * Queries 100% user-mode WMI battery telemetry (Win32_Battery + root\WMI BatteryStaticData / BatteryFullChargedCapacity / BatteryCycleCount).
 */
async function getBatteryHealthReport(options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const loader = async () => {
    const script = `
      $ErrorActionPreference = 'SilentlyContinue'
      $bat = Get-CimInstance -ClassName Win32_Battery | Select-Object -First 1
      if (-not $bat) {
        [PSCustomObject]@{ HasBattery = $false } | ConvertTo-Json -Compress
        return
      }
      $staticData = Get-CimInstance -Namespace root\\WMI -ClassName BatteryStaticData | Select-Object -First 1
      $fullData = Get-CimInstance -Namespace root\\WMI -ClassName BatteryFullChargedCapacity | Select-Object -First 1
      $cycleData = Get-CimInstance -Namespace root\\WMI -ClassName BatteryCycleCount | Select-Object -First 1

      $designCap = if ($staticData -and $staticData.DesignedCapacity) { [double]$staticData.DesignedCapacity } elseif ($bat.DesignCapacity) { [double]$bat.DesignCapacity } else { 0 }
      $fullCap = if ($fullData -and $fullData.FullChargedCapacity) { [double]$fullData.FullChargedCapacity } elseif ($bat.FullChargeCapacity) { [double]$bat.FullChargeCapacity } else { 0 }
      $cycles = if ($cycleData -and $null -ne $cycleData.CycleCount) { [int]$cycleData.CycleCount } else { $null }

      [PSCustomObject]@{
        HasBattery = $true
        Name = [string]$bat.Name
        Manufacturer = if ($staticData -and $staticData.ManufactureName) { [string]$staticData.ManufactureName } else { "" }
        Chemistry = "Li-Ion"
        DesignCapacityMwh = $designCap
        FullChargeCapacityMwh = $fullCap
        CycleCount = $cycles
        ChargePercent = if ($null -ne $bat.EstimatedChargeRemaining) { [int]$bat.EstimatedChargeRemaining } else { $null }
        BatteryStatus = if ($null -ne $bat.BatteryStatus) { [int]$bat.BatteryStatus } else { 0 }
        EstimatedRunTime = if ($null -ne $bat.EstimatedRunTime) { [int]$bat.EstimatedRunTime } else { $null }
      } | ConvertTo-Json -Compress
    `;
    const res = await runPs(script);
    const queryFailed = !res || (res.code != null && res.code !== 0) || Boolean(res.error);
    const parsed = res && res.stdout ? parseLastJsonPayload(res.stdout, null) : null;
    if (queryFailed || !parsed || typeof parsed !== 'object' || typeof parsed.HasBattery !== 'boolean') {
      return {
        hasBattery: null,
        name: 'Battery Status Unavailable',
        manufacturer: '',
        chemistry: '',
        designCapacityMwh: null,
        fullChargeCapacityMwh: null,
        healthPercent: null,
        wearPercent: null,
        cycleCount: null,
        chargePercent: null,
        statusLabel: 'Unknown',
        estimatedRuntimeMinutes: null,
        wearGrade: 'Unknown',
        error: 'Unable to query battery telemetry.',
        advisory: 'Battery telemetry could not be read on this system.',
        capturedAt: new Date().toISOString()
      };
    }
    return {
      ...parseBatteryReportData(parsed),
      capturedAt: new Date().toISOString()
    };
  };

  if (typeof options.runPowerShellFn === 'function' || options.forceRefresh) {
    if (options.forceRefresh) batteryCache.invalidate();
    return await loader();
  }
  return await batteryCache.getOrLoad(loader);
}

module.exports = {
  parseBatteryReportData,
  getBatteryHealthReport
};
