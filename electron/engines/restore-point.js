const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { runPowerShell, createTtlCache, safeStr, escapePsSingle } = require('./system-info');
const { writeJsonAtomicSync, readJsonResilientSync, parseLastJsonPayload, resolveSystemBinary } = require('./engine-utils');
const appPaths = require('./app-paths');

const restorePointsCache = createTtlCache(20000);
const checkpointWriteLocks = new Map();

const RESTORE_TYPE_MAP = {
  0: 'APPLICATION_INSTALL',
  1: 'APPLICATION_UNINSTALL',
  10: 'DEVICE_DRIVER_INSTALL',
  12: 'MODIFY_SETTINGS',
  13: 'CANCELLED_OPERATION',
  16: 'CHECKPOINT'
};

function getHistoryFilePath(userDataPath) {
  return appPaths.getCanonicalFilePath('action_checkpoints.json', userDataPath);
}

/**
 * Loads history of actions and whether checkpoints were created.
 */
function getActionHistory(userDataPath) {
  try {
    const file = getHistoryFilePath(userDataPath);
    const data = readJsonResilientSync(file, []);
    if (Array.isArray(data)) return data.filter(e => e && typeof e === 'object');
  } catch (e) {
    console.error('Error loading action history:', e);
  }
  return [];
}

function withCheckpointWriteLock(filePath, fn) {
  const key = path.resolve(filePath).toLowerCase();
  const prev = checkpointWriteLocks.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => fn());
  const tail = next.then(
    () => { if (checkpointWriteLocks.get(key) === tail) checkpointWriteLocks.delete(key); },
    () => { if (checkpointWriteLocks.get(key) === tail) checkpointWriteLocks.delete(key); }
  );
  checkpointWriteLocks.set(key, tail);
  return next;
}

/**
 * Appends an action log entry with checkpoint metadata using serialized atomic JSON persistence.
 */
function recordActionCheckpoint(entry, userDataPath) {
  const file = getHistoryFilePath(userDataPath);
  return withCheckpointWriteLock(file, () => {
    try {
      const safeEntry = (entry && typeof entry === 'object') ? entry : {};
      const history = getActionHistory(userDataPath);
      const newEntry = {
        id: `act_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        timestamp: new Date().toISOString(),
        actionName: safeEntry.actionName || 'System Modification',
        actionCategory: safeEntry.actionCategory || 'Kernel Engine',
        actionDescription: safeEntry.actionDescription || '',
        checkpointCreated: Boolean(safeEntry.checkpointCreated),
        checkpointDescription: safeEntry.checkpointDescription || null,
        status: safeEntry.status || 'Completed'
      };
      history.unshift(newEntry);
      const trimmed = history.slice(0, 100);
      writeJsonAtomicSync(file, trimmed, { backup: true });
      return { success: true, entry: newEntry };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });
}

/**
 * Checks System Restore status and lists existing restore points.
 */
async function getRestorePoints(options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const loader = async () => {
    const script = `
    $ErrorActionPreference = 'Stop'
    try {
      $points = Get-ComputerRestorePoint -ErrorAction Stop | Select-Object SequenceNumber, Description, CreationTime, RestorePointType
      $status = Get-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SystemRestore" -ErrorAction SilentlyContinue
      
      $list = @()
      if ($points) {
        foreach ($p in $points) {
          $list += [PSCustomObject]@{
            SequenceNumber = $p.SequenceNumber
            Description = $p.Description
            CreationTime = $p.CreationTime
            RestorePointType = $p.RestorePointType
          }
        }
      }

      [PSCustomObject]@{
        Enabled = if ($status -and $status.DisableSR -eq 1) { $false } else { $true }
        Points = $list
        Error = $null
      } | ConvertTo-Json -Compress -Depth 3
    } catch {
      [PSCustomObject]@{
        Enabled = $null
        Points = @()
        Error = $_.Exception.Message
      } | ConvertTo-Json -Compress
    }
  `;

    let res;
    try {
      res = await runPs(script);
    } catch (err) {
      return { enabled: null, points: [], error: err?.message || 'Failed to execute System Restore query.' };
    }

    if (!res || !res.stdout) {
      return {
        enabled: null,
        points: [],
        error: (res && res.stderr) ? String(res.stderr).trim() : 'Empty response while querying Windows System Restore.'
      };
    }

    try {
      const data = parseLastJsonPayload(res.stdout, null);
      if (!data || typeof data !== 'object') {
        return { enabled: null, points: [], error: 'Malformed System Restore response payload.' };
      }
      if (data.Error) {
        return { enabled: null, points: [], error: String(data.Error) };
      }
      const points = Array.isArray(data.Points) ? data.Points : (data.Points ? [data.Points] : []);
      return {
        enabled: (data.Enabled === null || data.Enabled === undefined) ? null : Boolean(data.Enabled),
        points: points.map(p => {
          const rawType = p.RestorePointType;
          const typeStr = typeof rawType === 'number'
            ? (RESTORE_TYPE_MAP[rawType] || `TYPE_${rawType}`)
            : safeStr(rawType, 'MODIFY_SETTINGS');
          return {
            sequenceNumber: Number(p.SequenceNumber) || 0,
            description: safeStr(p.Description, 'System Restore Snapshot'),
            creationTime: safeStr(p.CreationTime, ''),
            restorePointType: typeStr
          };
        }),
        error: null
      };
    } catch (e) {
      return { enabled: null, points: [], error: e?.message || 'Failed to parse System Restore output.' };
    }
  };

  if (options.bypassCache || typeof options.runPowerShellFn === 'function') {
    return await loader();
  }
  const result = await restorePointsCache.getOrLoad(loader);
  if (result && (result.error || result.enabled === null)) {
    restorePointsCache.invalidate();
  }
  return result;
}

/**
 * Creates a System Restore Point and verifies post-creation sequence number so Windows'
 * 24-hour frequency cap throttling is reported clearly instead of silently appearing successful.
 */
async function createRestorePoint(description = 'PC Cleaner Suite Checkpoint', options = {}) {
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const rawDesc = typeof description === 'string' ? description : 'PC Cleaner Suite Checkpoint';
  const safeDesc = rawDesc.replace(/[\r\n"'\`\\$]/g, ' ').trim().slice(0, 128) || 'PC Cleaner Suite Checkpoint';
  const psDesc = escapePsSingle(safeDesc);
  const script = `
    $ErrorActionPreference = 'Stop'
    $srPath = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SystemRestore"
    $hadFreq = $false
    $prevFreq = $null
    $freqChanged = $false
    $beforeSeq = 0
    $afterSeq = 0
    try {
      try {
        $existing = Get-ComputerRestorePoint -ErrorAction SilentlyContinue | Sort-Object SequenceNumber -Descending | Select-Object -First 1
        if ($existing -and $existing.SequenceNumber) { $beforeSeq = [int]$existing.SequenceNumber }
      } catch {}

      try {
        Enable-ComputerRestore -Drive ($env:SystemDrive + "\\") -ErrorAction SilentlyContinue
      } catch {}

      try {
        $prop = Get-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -ErrorAction SilentlyContinue
        if ($null -ne $prop -and $null -ne $prop.SystemRestorePointCreationFrequency) {
          $hadFreq = $true
          $prevFreq = [int]$prop.SystemRestorePointCreationFrequency
        }
        Set-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -Value 0 -Type DWord -Force -ErrorAction Stop
        $freqChanged = $true
      } catch {}

      Checkpoint-Computer -Description '${psDesc}' -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop
      try {
        $latest = Get-ComputerRestorePoint -ErrorAction SilentlyContinue | Sort-Object SequenceNumber -Descending | Select-Object -First 1
        if ($latest -and $latest.SequenceNumber) { $afterSeq = [int]$latest.SequenceNumber }
      } catch {}
      [PSCustomObject]@{
        Status = "SUCCESS"
        BeforeSeq = $beforeSeq
        AfterSeq = $afterSeq
        CreatedNew = ($afterSeq -gt $beforeSeq)
      } | ConvertTo-Json -Compress
    } catch {
      [PSCustomObject]@{
        Status = "ERROR"
        BeforeSeq = $beforeSeq
        AfterSeq = $afterSeq
        CreatedNew = $false
        Error = $_.Exception.Message
      } | ConvertTo-Json -Compress
    } finally {
      if ($freqChanged) {
        try {
          if ($hadFreq) {
            Set-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -Value $prevFreq -Type DWord -Force -ErrorAction Stop
          } else {
            Remove-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -ErrorAction Stop
          }
        } catch {
          try {
            if ($hadFreq) {
              Set-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -Value $prevFreq -Type DWord -Force -ErrorAction SilentlyContinue
            } else {
              Remove-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -ErrorAction SilentlyContinue
            }
          } catch {}
        }
      }
    }
  `;

  const res = await runPs(script);
  const parsed = parseLastJsonPayload(res?.stdout || '', null);
  const commandSucceeded = Boolean(parsed && typeof parsed === 'object' && parsed.Status === 'SUCCESS');
  const beforeSeq = parsed ? (Number(parsed.BeforeSeq) || 0) : 0;
  const afterSeq = parsed ? (Number(parsed.AfterSeq) || 0) : 0;
  const explicitlyNotCreated = parsed && parsed.CreatedNew === false;
  const zeroToZero = commandSucceeded && beforeSeq === 0 && afterSeq === 0;
  const throttledByFrequencyCap = Boolean(
    commandSucceeded && parsed && (
      (beforeSeq > 0 && afterSeq <= beforeSeq) ||
      (zeroToZero && explicitlyNotCreated)
    )
  );
  const verificationFailed = Boolean(zeroToZero && !throttledByFrequencyCap);

  if (commandSucceeded && !throttledByFrequencyCap && !verificationFailed) restorePointsCache.invalidate();
  return {
    success: commandSucceeded && !throttledByFrequencyCap && !verificationFailed,
    throttledByFrequencyCap,
    verificationFailed,
    sequenceNumber: afterSeq > 0 ? afterSeq : null,
    description: safeDesc,
    warning: throttledByFrequencyCap
      ? 'Windows System Restore skipped creating a new checkpoint because a restore point was already created within the last 24 hours (Windows frequency cap).'
      : (verificationFailed ? 'System Restore command completed but no checkpoint sequence number was observed.' : null),
    error: throttledByFrequencyCap
      ? 'Windows 24-hour System Restore frequency cap prevented a duplicate checkpoint. Your existing recent restore point remains intact.'
      : (verificationFailed
        ? 'Could not verify a new System Restore point was created (beforeSeq=0, afterSeq=0). Confirm System Protection is enabled.'
        : (commandSucceeded ? null : (parsed?.Error || res?.stderr || 'Failed to create restore point. Administrator privileges required.')))
  };
}

/**
 * Opens Windows native System Restore GUI wizard (rstrui.exe).
 */
async function openSystemRestoreWizard(options = {}) {
  const execFileFn = typeof options.execFileFn === 'function' ? options.execFileFn : execFile;
  return await new Promise((resolve) => {
    try {
      execFileFn(resolveSystemBinary('rstrui.exe'), [], { windowsHide: false, timeout: 10000 }, (err) => {
        if (err && err.code && err.code !== 'ETIMEDOUT') {
          resolve({ success: false, error: err.message });
        } else {
          resolve({ success: true });
        }
      });
    } catch (e) {
      resolve({ success: false, error: e.message });
    }
  });
}

module.exports = {
  getRestorePoints,
  createRestorePoint,
  openSystemRestoreWizard,
  getActionHistory,
  recordActionCheckpoint
};
