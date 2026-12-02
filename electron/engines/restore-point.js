const fs = require('fs');
const path = require('path');
const { runPowerShell, createTtlCache, safeStr, escapePsSingle } = require('./system-info');

const restorePointsCache = createTtlCache(20000);

const RESTORE_TYPE_MAP = {
  0: 'APPLICATION_INSTALL',
  1: 'APPLICATION_UNINSTALL',
  10: 'DEVICE_DRIVER_INSTALL',
  12: 'MODIFY_SETTINGS',
  13: 'CANCELLED_OPERATION',
  16: 'CHECKPOINT'
};

function getHistoryFilePath(userDataPath) {
  const dir = userDataPath || path.join(process.env.APPDATA || process.env.USERPROFILE, '.pccleaner');
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  }
  return path.join(dir, 'action_checkpoints.json');
}

/**
 * Loads history of actions and whether checkpoints were created.
 */
function getActionHistory(userDataPath) {
  try {
    const file = getHistoryFilePath(userDataPath);
    if (fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data)) return data.filter(e => e && typeof e === 'object');
    }
  } catch (e) {
    console.error('Error loading action history:', e);
  }
  return [];
}

/**
 * Appends an action log entry with checkpoint metadata.
 */
function recordActionCheckpoint(entry, userDataPath) {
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
    const file = getHistoryFilePath(userDataPath);
    fs.writeFileSync(file, JSON.stringify(trimmed, null, 2), 'utf8');
    return { success: true, entry: newEntry };
  } catch (e) {
    return { success: false, error: e.message };
  }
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
      const data = JSON.parse(res.stdout);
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
 * Creates a System Restore Point.
 */
async function createRestorePoint(description = 'PC Cleaner Suite Checkpoint') {
  const safeDesc = (description || 'PC Cleaner Suite Checkpoint').replace(/[\r\n"'\`\\$]/g, ' ').trim() || 'PC Cleaner Suite Checkpoint';
  const psDesc = escapePsSingle(safeDesc);
  const script = `
    $ErrorActionPreference = 'Stop'
    $srPath = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SystemRestore"
    $hadFreq = $false
    $prevFreq = $null
    try {
      try {
        Enable-ComputerRestore -Drive ($env:SystemDrive + "\\") -ErrorAction SilentlyContinue
      } catch {}

      try {
        $prop = Get-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -ErrorAction SilentlyContinue
        if ($null -ne $prop -and $null -ne $prop.SystemRestorePointCreationFrequency) {
          $hadFreq = $true
          $prevFreq = [int]$prop.SystemRestorePointCreationFrequency
        }
        Set-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
      } catch {}

      Checkpoint-Computer -Description '${psDesc}' -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop
      "SUCCESS"
    } catch {
      Write-Error $_.Exception.Message
    } finally {
      try {
        if ($hadFreq) {
          Set-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -Value $prevFreq -Type DWord -Force -ErrorAction SilentlyContinue
        } else {
          Remove-ItemProperty -LiteralPath $srPath -Name "SystemRestorePointCreationFrequency" -ErrorAction SilentlyContinue
        }
      } catch {}
    }
  `;

  const res = await runPowerShell(script);
  const success = res.stdout.includes('SUCCESS');
  if (success) restorePointsCache.invalidate();
  return {
    success,
    description: safeDesc,
    error: success ? null : (res.stderr || 'Failed to create restore point. Administrator privileges required.')
  };
}

/**
 * Opens Windows native System Restore GUI wizard (rstrui.exe).
 */
async function openSystemRestoreWizard() {
  try {
    await runPowerShell('Start-Process "rstrui.exe" -ErrorAction SilentlyContinue');
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

module.exports = {
  getRestorePoints,
  createRestorePoint,
  openSystemRestoreWizard,
  getActionHistory,
  recordActionCheckpoint
};
