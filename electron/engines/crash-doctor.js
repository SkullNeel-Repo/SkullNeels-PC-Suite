const fs = require('fs');
const path = require('path');
const { runPowerShell, createTtlCache, safeStr } = require('./system-info');
const { parseLastJsonPayload } = require('./engine-utils');

const crashCache = createTtlCache(30000);

/**
 * Plain-English Windows BugCheck / GPU TDR Stop-Code Dictionary.
 */
const STOP_CODE_DICTIONARY = {
  '0X0000000A': {
    name: 'IRQL_NOT_LESS_OR_EQUAL',
    severity: 'high',
    likelyCause: 'Unstable RAM overclock/XMP, faulty kernel-mode driver, or corrupted system file.',
    remediation: 'Test RAM stability (Windows Memory Diagnostic), update chipset/network drivers, and run SFC /scannow.'
  },
  '0X0000001A': {
    name: 'MEMORY_MANAGEMENT',
    severity: 'high',
    likelyCause: 'Defective RAM module, unstable EXPO/XMP timings, or failing SSD pagefile.',
    remediation: 'Reset RAM to JEDEC/default speed temporarily to isolate stability, then check SMART health on your OS drive.'
  },
  '0X0000003B': {
    name: 'SYSTEM_SERVICE_EXCEPTION',
    severity: 'medium',
    likelyCause: 'Graphics driver crash, overlay hook conflict, or corrupt system DLL.',
    remediation: 'Clean-install the latest WHQL GPU driver and disable conflicting third-party overlays.'
  },
  '0X00000050': {
    name: 'PAGE_FAULT_IN_NONPAGED_AREA',
    severity: 'high',
    likelyCause: 'RAM instability, disk bad sectors, or outdated storage/anti-cheat driver.',
    remediation: 'Verify NVMe/SSD health, run chkdsk on next reboot, and update motherboard storage drivers.'
  },
  '0X0000007E': {
    name: 'SYSTEM_THREAD_EXCEPTION_NOT_HANDLED',
    severity: 'medium',
    likelyCause: 'Incompatible hardware driver or BIOS/UEFI firmware bug.',
    remediation: 'Update GPU, audio, and chipset drivers; verify motherboard BIOS is up to date.'
  },
  '0X0000009F': {
    name: 'DRIVER_POWER_STATE_FAILURE',
    severity: 'medium',
    likelyCause: 'A device driver failed to transition cleanly during Sleep/Wake or Fast Startup.',
    remediation: 'Update Wi-Fi, USB, and chipset drivers; consider disabling Windows Fast Startup if crashes happen on wake.'
  },
  '0X00000116': {
    name: 'VIDEO_TDR_FAILURE',
    severity: 'high',
    likelyCause: 'GPU stopped responding and Windows display driver reset (TDR) timed out.',
    remediation: 'Remove GPU overclock/undervolt, check GPU temperatures and PCIe power cables, and clean-reinstall GPU drivers.'
  },
  '0X00000117': {
    name: 'VIDEO_TDR_TIMEOUT_DETECTED',
    severity: 'medium',
    likelyCause: 'GPU driver froze briefly and was recovered by Windows (LiveKernelEvent 117/141).',
    remediation: 'Update graphics driver, reduce aggressive GPU undervolt/OC, and check PSU 12V rail stability.'
  },
  '0X00000141': {
    name: 'VIDEO_ENGINE_TIMEOUT_DETECTED',
    severity: 'medium',
    likelyCause: 'Hardware graphics engine hung during 3D rendering or video decode (LiveKernelEvent 141).',
    remediation: 'Clean-install GPU driver, disable browser hardware acceleration if triggered on video playback, and monitor GPU hotspots.'
  },
  '0X00000119': {
    name: 'VIDEO_SCHEDULER_INTERNAL_ERROR',
    severity: 'high',
    likelyCause: 'Corrupted GPU driver stack or unstable VRAM clock.',
    remediation: 'Perform a clean GPU driver install and restore stock VRAM frequencies.'
  },
  '0X00000124': {
    name: 'WHEA_UNCORRECTABLE_ERROR',
    severity: 'critical',
    likelyCause: 'Fatal hardware error (CPU voltage/Curve Optimizer undervolt too low, overheating, or PCIe/NVMe hardware fault).',
    remediation: 'Reset CPU undervolt/PBO/overclock to stock defaults, check CPU temperatures, and update motherboard BIOS.'
  },
  '0X00000133': {
    name: 'DPC_WATCHDOG_VIOLATION',
    severity: 'high',
    likelyCause: 'Outdated NVMe SSD firmware, Wi-Fi/Bluetooth driver stall, or GPU driver deadlock.',
    remediation: 'Update SSD firmware via vendor utility and refresh NIC/Wi-Fi/GPU drivers.'
  },
  '0X00000139': {
    name: 'KERNEL_SECURITY_CHECK_FAILURE',
    severity: 'high',
    likelyCause: 'Corrupted kernel data structure, outdated anti-cheat/driver, or unstable RAM.',
    remediation: 'Update all games/anti-cheats, run SFC + DISM health repair, and check RAM stability.'
  },
  '0X000000EF': {
    name: 'CRITICAL_PROCESS_DIED',
    severity: 'critical',
    likelyCause: 'Core Windows system process crashed due to OS corruption or disconnecting OS NVMe drive.',
    remediation: 'Check OS SSD SMART health & seating, then run DISM /RestoreHealth and SFC /scannow.'
  }
};

function normalizeStopCode(rawCode) {
  const str = String(rawCode || '').trim();
  const hexMatch = str.match(/0x([0-9a-fA-F]{1,8})/);
  if (hexMatch) {
    return `0X${hexMatch[1].toUpperCase().padStart(8, '0')}`;
  }
  const bareHex = str.match(/^([0-9a-fA-F]{2,8})$/);
  if (bareHex) {
    return `0X${bareHex[1].toUpperCase().padStart(8, '0')}`;
  }
  return '';
}

/**
 * Decodes a Windows BugCheck / LiveKernelEvent stop code into plain-English cause & remediation.
 */
function decodeStopCode(rawCode, fallbackMessage = '') {
  const norm = normalizeStopCode(rawCode) || normalizeStopCode(fallbackMessage);
  if (norm && STOP_CODE_DICTIONARY[norm]) {
    return {
      code: norm.replace('0X', '0x'),
      ...STOP_CODE_DICTIONARY[norm]
    };
  }
  if (/kernel-power|unexpectedly|event 41/i.test(fallbackMessage)) {
    return {
      code: 'Event 41',
      name: 'KERNEL_POWER_UNEXPECTED_REBOOT',
      severity: 'high',
      likelyCause: 'System lost power abruptly, hard-reset, PSU transient trip, or silent thermal shutdown.',
      remediation: 'Inspect PSU cables, UPS/wall power, CPU/GPU peak temperatures, and disable automatic reboot on BSOD to capture stop codes.'
    };
  }
  return {
    code: norm ? norm.replace('0X', '0x') : 'UNKNOWN',
    name: 'SYSTEM_CRASH_EVENT',
    severity: 'medium',
    likelyCause: 'Unexpected Windows or application fault logged in Event Viewer.',
    remediation: 'Review the faulting module name, update related drivers, and run SFC /scannow.'
  };
}

/**
 * Lists Windows Minidump (*.dmp) files safely (read-only metadata only).
 */
function listMinidumpFiles(minidumpDir) {
  const targetDir = minidumpDir || path.join(process.env.WINDIR || 'C:\\Windows', 'Minidump');
  const dumps = [];
  try {
    if (!fs.existsSync(targetDir)) return dumps;
    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.dmp')) continue;
      const full = path.join(targetDir, ent.name);
      try {
        const st = fs.statSync(full);
        dumps.push({
          name: ent.name,
          path: full,
          sizeBytes: st.size,
          sizeKB: Math.max(1, Math.round(st.size / 1024)),
          createdAt: st.mtime ? st.mtime.toISOString() : ''
        });
      } catch {}
    }
  } catch {}
  return dumps.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 20);
}

/**
 * Analyzes recent BSODs, unexpected power loss (Event 41), GPU TDRs (117/141),
 * and frequent app crashes (Event 1000) via 100% user-mode Event Viewer queries.
 */
async function analyzeSystemCrashes(options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const lookbackDays = Math.max(1, Math.min(90, Number(options.lookbackDays) || 30));

  const loader = async () => {
    const script = `
      $ErrorActionPreference = 'SilentlyContinue'
      $since = (Get-Date).AddDays(-${lookbackDays})
      $events = @()

      $sysEvents = Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = @(41, 1001, 6008); StartTime = $since } -MaxEvents 25 -ErrorAction SilentlyContinue
      foreach ($ev in $sysEvents) {
        $events += [PSCustomObject]@{
          Log = 'System'
          Id = [int]$ev.Id
          Provider = [string]$ev.ProviderName
          TimeCreated = $ev.TimeCreated.ToString('o')
          Message = ([string]$ev.Message).Substring(0, [Math]::Min(420, ([string]$ev.Message).Length))
        }
      }

      $appEvents = Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = @(1000, 1001); StartTime = $since } -MaxEvents 20 -ErrorAction SilentlyContinue
      foreach ($ev in $appEvents) {
        $msg = [string]$ev.Message
        if ($ev.Id -eq 1000 -or $msg -match '\\bLiveKernelEvent\\b|\\bBlueScreen\\b|\\b(?:LiveKernelEvent|BugCheck|Stop\\s*Code)\\s*[:=]?\\s*(?:0x0*)?(?:141|117)\\b') {
          $events += [PSCustomObject]@{
            Log = 'Application'
            Id = [int]$ev.Id
            Provider = [string]$ev.ProviderName
            TimeCreated = $ev.TimeCreated.ToString('o')
            Message = $msg.Substring(0, [Math]::Min(420, $msg.Length))
          }
        }
      }

      $events | Sort-Object TimeCreated -Descending | Select-Object -First 30 | ConvertTo-Json -Compress -Depth 3
    `;

    const res = await runPs(script);
    const queryFailed = !res || (res.code != null && res.code !== 0) || Boolean(res.error);
    const rawEvents = res && res.stdout ? parseLastJsonPayload(res.stdout, []) : [];
    const list = (Array.isArray(rawEvents) ? rawEvents : (rawEvents ? [rawEvents] : [])).filter(Boolean);

    const parsedEvents = list.map((ev, idx) => {
      const msg = safeStr(ev.Message, '');
      const id = Number(ev.Id) || 0;
      const codeMatch = msg.match(/\b0x[0-9a-fA-F]{2,8}\b/) || msg.match(/\bLiveKernelEvent\b[\s:=]+(?:0x)?([0-9a-fA-F]{2,4})\b/i);
      const decoded = decodeStopCode(codeMatch ? codeMatch[1] || codeMatch[0] : (id === 41 ? 'Event 41' : ''), msg);
      const appMatch = msg.match(/Faulting application name:\s*([^,\r\n]+)/i);
      const modMatch = msg.match(/Faulting module name:\s*([^,\r\n]+)/i);

      return {
        uid: `${id}-${idx}-${safeStr(ev.TimeCreated)}`,
        log: safeStr(ev.Log, 'System'),
        eventId: id,
        provider: safeStr(ev.Provider, 'Windows'),
        timestamp: safeStr(ev.TimeCreated, ''),
        stopCode: decoded.code,
        stopName: decoded.name,
        severity: decoded.severity,
        faultingApp: appMatch ? appMatch[1].trim() : null,
        faultingModule: modMatch ? modMatch[1].trim() : null,
        likelyCause: decoded.likelyCause,
        remediation: decoded.remediation,
        summary: msg.replace(/\s+/g, ' ').trim().slice(0, 220)
      };
    });

    const minidumps = listMinidumpFiles(options.minidumpDir);
    const event1001Count = parsedEvents.filter(e => e.eventId === 1001 && e.log === 'System').length;
    // Avoid double-counting BSODs that generate both a System Event 1001 and a Minidump file
    const bsodCount = Math.max(event1001Count, minidumps.length);
    const kernelPowerCount = parsedEvents.filter(e => e.eventId === 41).length;
    const gpuTdrCount = parsedEvents.filter(e => /0x00000141|0x00000117|0x00000116/i.test(e.stopCode)).length;
    const appCrashCount = parsedEvents.filter(e => e.eventId === 1000).length;

    const stabilityGrade = queryFailed && parsedEvents.length === 0 && minidumps.length === 0
      ? 'Unknown'
      : (bsodCount === 0 && kernelPowerCount === 0 && gpuTdrCount === 0)
        ? 'Rock Solid'
        : (bsodCount + kernelPowerCount >= 3 ? 'Needs Attention' : 'Minor Events');

    return {
      lookbackDays,
      stabilityGrade,
      ...(queryFailed ? { error: 'Event Viewer query failed or was denied access.' } : {}),
      counts: {
        bsodCount,
        event1001Count,
        kernelPowerCount,
        gpuTdrCount,
        appCrashCount,
        minidumpCount: minidumps.length
      },
      events: parsedEvents,
      minidumps,
      capturedAt: new Date().toISOString()
    };
  };

  if (typeof options.runPowerShellFn === 'function' || options.forceRefresh) {
    if (options.forceRefresh) crashCache.invalidate();
    return await loader();
  }
  return await crashCache.getOrLoad(loader);
}

module.exports = {
  STOP_CODE_DICTIONARY,
  decodeStopCode,
  listMinidumpFiles,
  analyzeSystemCrashes
};
