const { runPowerShell, createTtlCache, safeStr, escapePsSingle } = require('./system-info');
const { parseLastJsonPayload, resolveSystemBinary } = require('./engine-utils');
const anticheatGuard = require('./anticheat-guard');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const installedAppsCache = createTtlCache(45000);

// Active uninstaller process handle so the UI can force-advance or inspect status
let activeUninstallSkip = null;
let activeUninstallToken = 0;

// Common generic tokens/publishers that must NEVER trigger fuzzy folder or registry deletion on their own
const GENERIC_TOKENS = new Set([
  'microsoft', 'windows', 'google', 'apple', 'adobe', 'intel', 'amd', 'nvidia',
  'oracle', 'mozilla', 'valve', 'steam', 'epic', 'electronic', 'arts', 'ubisoft',
  'corsair', 'logitech', 'razer', 'asus', 'msi', 'gigabyte', 'dell', 'hp', 'lenovo',
  'realtek', 'qualcomm', 'broadcom', 'python', 'node', 'nodejs', 'java', 'runtime',
  'redistributable', 'framework', 'driver', 'drivers', 'updater', 'update', 'installer',
  'setup', 'client', 'server', 'service', 'services', 'helper', 'launcher', 'viewer',
  'player', 'editor', 'studio', 'suite', 'tools', 'utility', 'utilities', 'software',
  'program', 'programs', 'application', 'applications', 'system', 'common', 'shared',
  'desktop', 'online', 'edition', 'version', 'x64', 'x86', '64bit', '32bit', 'bit',
  'win32', 'win64', 'inc', 'llc', 'ltd', 'corp', 'corporation', 'gmbh', 'technologies',
  'technology', 'labs', 'group', 'international', 'digital', 'media', 'pro', 'plus',
  'home', 'free', 'lite', 'standard', 'enterprise', 'community', 'preview', 'beta',
  'app', 'apps', 'pc', 'data', 'cache', 'temp', 'files', 'core', 'sdk', 'api'
]);

const PROTECTED_DIR_SUFFIXES = [
  '',
  '\\windows',
  '\\program files',
  '\\program files (x86)',
  '\\program files\\common files',
  '\\program files (x86)\\common files',
  '\\programdata',
  '\\programdata\\microsoft',
  '\\users',
  '\\users\\public',
  '\\$recycle.bin',
  '\\system volume information'
];

function expandWindowsEnvVars(input) {
  if (!input || typeof input !== 'string') return '';
  return input.replace(/%([^%]+)%/g, (full, varName) => {
    const upper = varName.toUpperCase();
    for (const [k, v] of Object.entries(process.env)) {
      if (k.toUpperCase() === upper && v) return v;
    }
    return full;
  });
}

function normalizePathSafe(p) {
  if (!p || typeof p !== 'string') return '';
  try {
    return path.resolve(expandWindowsEnvVars(p).replace(/^"+|"+$/g, '').trim());
  } catch {
    return '';
  }
}

function getProtectedDirectories() {
  const userProfile = (process.env.USERPROFILE || '').toLowerCase();
  const appData = (process.env.APPDATA || '').toLowerCase();
  const localAppData = (process.env.LOCALAPPDATA || '').toLowerCase();
  const tempDir = (process.env.TEMP || os.tmpdir() || '').toLowerCase();
  const programFiles = (process.env.ProgramFiles || 'C:\\Program Files').toLowerCase();
  const programFilesX86 = (process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)').toLowerCase();
  const programData = (process.env.ProgramData || 'C:\\ProgramData').toLowerCase();
  const sysRoot = (process.env.SystemRoot || 'C:\\Windows').toLowerCase();

  const sysDrive = (process.env.SystemDrive || sysRoot.slice(0, 2) || 'C:').toLowerCase();
  const usersDir = userProfile ? path.dirname(userProfile) : `${sysDrive}\\users`;

  return new Set([
    sysRoot,
    programFiles,
    programFilesX86,
    path.join(programFiles, 'common files'),
    path.join(programFilesX86, 'common files'),
    programData,
    path.join(programData, 'microsoft'),
    userProfile,
    path.join(userProfile, 'desktop'),
    path.join(userProfile, 'documents'),
    path.join(userProfile, 'downloads'),
    path.join(userProfile, 'pictures'),
    path.join(userProfile, 'videos'),
    path.join(userProfile, 'music'),
    path.join(userProfile, 'appdata'),
    appData,
    path.join(appData, 'microsoft'),
    localAppData,
    path.join(localAppData, 'programs'),
    path.join(localAppData, 'microsoft'),
    path.join(localAppData, 'temp'),
    tempDir,
    `${sysDrive}\\`,
    usersDir,
    path.join(usersDir, 'public')
  ].filter(Boolean));
}

function isProtectedPath(candidatePath) {
  const normalized = normalizePathSafe(candidatePath).toLowerCase().replace(/\\+$/, '');
  if (!normalized || normalized.length <= 3) return true;
  if (/^[a-z]:$/.test(normalized)) return true;

  const protectedSet = getProtectedDirectories();
  if (protectedSet.has(normalized)) return true;

  const sysRoot = (process.env.SystemRoot || 'C:\\Windows').toLowerCase();
  if (normalized === sysRoot || (normalized.startsWith(sysRoot + '\\') && !normalized.startsWith(path.join(sysRoot, 'prefetch')))) {
    return true;
  }

  for (const suffix of PROTECTED_DIR_SUFFIXES) {
    if (suffix && normalized.endsWith(suffix) && normalized.split('\\').length <= 4) {
      return true;
    }
  }

  // Also refuse deleting anything ending directly with a generic publisher folder name (e.g. AppData\Roaming\Microsoft)
  const baseName = path.basename(normalized).toLowerCase();
  const parentName = path.basename(path.dirname(normalized)).toLowerCase();
  if (['roaming', 'local', 'programdata', 'program files', 'program files (x86)', 'programs', 'software'].includes(parentName)) {
    if (GENERIC_TOKENS.has(baseName)) return true;
  }

  if (anticheatGuard.isProtectedPath(normalized)) return true;

  return false;
}

function isProtectedRegistryPath(regPath) {
  if (!regPath || typeof regPath !== 'string') return true;
  if (anticheatGuard.isProtectedRegistryPath(regPath)) return true;
  const norm = regPath
    .replace(/^HKEY_LOCAL_MACHINE/i, 'HKLM:')
    .replace(/^HKEY_CURRENT_USER/i, 'HKCU:')
    .replace(/^HKEY_CLASSES_ROOT/i, 'HKCR:')
    .replace(/^HKLM\\/, 'HKLM:\\')
    .replace(/^HKCU\\/, 'HKCU:\\')
    .replace(/^HKCR\\/, 'HKCR:\\')
    .replace(/\\+$/, '')
    .toLowerCase();

  const criticalRoots = [
    'hklm:', 'hkcu:', 'hkcr:',
    'hklm:\\software', 'hkcu:\\software',
    'hklm:\\software\\microsoft', 'hkcu:\\software\\microsoft',
    'hklm:\\software\\microsoft\\windows', 'hkcu:\\software\\microsoft\\windows',
    'hklm:\\software\\microsoft\\windows\\currentversion',
    'hkcu:\\software\\microsoft\\windows\\currentversion',
    'hklm:\\software\\microsoft\\windows\\currentversion\\uninstall',
    'hkcu:\\software\\microsoft\\windows\\currentversion\\uninstall',
    'hklm:\\software\\wow6432node',
    'hklm:\\software\\wow6432node\\microsoft',
    'hklm:\\software\\wow6432node\\microsoft\\windows\\currentversion\\uninstall',
    'hklm:\\software\\microsoft\\windows\\currentversion\\run',
    'hkcu:\\software\\microsoft\\windows\\currentversion\\run',
    'hklm:\\software\\classes', 'hkcu:\\software\\classes',
    'hklm:\\system', 'hklm:\\system\\currentcontrolset',
    'hklm:\\system\\currentcontrolset\\services'
  ];

  if (criticalRoots.includes(norm)) return true;
  if (norm.split('\\').length < 3) return true;
  if (norm.startsWith('hklm:\\software\\microsoft\\windows\\') && !norm.includes('\\uninstall\\') && !norm.includes('\\app paths\\') && !norm.includes('\\run')) {
    return true;
  }
  return false;
}

function toPowerShellRegistryPath(displayOrPsPath) {
  if (!displayOrPsPath) return '';
  return displayOrPsPath
    .replace(/^Microsoft\.PowerShell\.Core\\Registry::/i, '')
    .replace(/^HKEY_LOCAL_MACHINE\\/i, 'HKLM:\\')
    .replace(/^HKEY_CURRENT_USER\\/i, 'HKCU:\\')
    .replace(/^HKEY_CLASSES_ROOT\\/i, 'HKCR:\\')
    .replace(/^HKLM\\/i, 'HKLM:\\')
    .replace(/^HKCU\\/i, 'HKCU:\\')
    .replace(/^HKCR\\/i, 'HKCR:\\');
}

function toDisplayRegistryPath(psPath) {
  if (!psPath) return '';
  return psPath
    .replace(/^Microsoft\.PowerShell\.Core\\Registry::/i, '')
    .replace(/^HKLM:\\/i, 'HKEY_LOCAL_MACHINE\\')
    .replace(/^HKCU:\\/i, 'HKEY_CURRENT_USER\\')
    .replace(/^HKCR:\\/i, 'HKEY_CLASSES_ROOT\\');
}

/**
 * Normalizes an app name by stripping version numbers, bitness tags, and noise for safe matching.
 */
function normalizeAppNameForMatch(appName) {
  if (!appName) return '';
  return appName
    .replace(/\((64-bit|32-bit|x64|x86|amd64|en-us|enu|user|system)[^)]*\)/gi, '')
    .replace(/\b(v?\d+(\.\d+){1,4})\b/gi, '')
    .replace(/\b(20\d{2})\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds strict non-generic candidate folder/key names for leftover matching.
 */
function getSafeMatchNames(app) {
  const rawName = (app?.name || '').trim();
  const cleanName = normalizeAppNameForMatch(rawName);
  const publisher = (app?.publisher || '').trim();

  const candidates = new Set();
  const addIfSafe = (val) => {
    const v = (val || '').trim();
    if (v.length >= 4 && !GENERIC_TOKENS.has(v.toLowerCase())) {
      candidates.add(v);
    }
  };

  addIfSafe(rawName);
  addIfSafe(cleanName);

  // If app name starts with Publisher name cleanly stripped (e.g. "Publisher AppName"), don't match publisher alone,
  // wait: also add compact no-space variant if >= 5 chars (e.g. "BraveBrowser")
  const compact = cleanName.replace(/[^a-zA-Z0-9._-]/g, '');
  addIfSafe(compact);

  // Add Publisher\AppName combinations when publisher is valid and not "Unknown"
  const safePub = (publisher && publisher !== 'Unknown') ? publisher : '';

  return {
    exactNames: Array.from(candidates),
    cleanName: cleanName || rawName,
    publisher: safePub
  };
}

/**
 * Extracts quoted arguments string into an array suitable for child_process.spawn.
 */
function splitWindowsArgs(argString) {
  if (!argString || !argString.trim()) return [];
  const args = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < argString.length; i++) {
    const ch = argString[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (/\s/.test(ch) && !inQuotes) {
      if (current.length > 0) {
        args.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) args.push(current);
  return args;
}

/**
 * Parses a Windows UninstallString / QuietUninstallString cleanly into executable + args.
 */
function parseCommandString(rawCmd) {
  if (!rawCmd || typeof rawCmd !== 'string') return null;
  const expanded = expandWindowsEnvVars(rawCmd).trim();
  if (!expanded) return null;

  if (expanded.startsWith('APPX:')) {
    return {
      kind: 'appx',
      packageFullName: expanded.slice(5).trim(),
      filePath: 'powershell.exe',
      argsRaw: '',
      args: []
    };
  }

  // Case 1: MSIEXEC command
  const msiMatch = expanded.match(/^(?:"?[^"]*"?\s*)?msiexec(?:\.exe)?\s+(.*)$/i) ||
    (/(?:^|\\)msiexec(?:\.exe)?/i.test(expanded) ? expanded.match(/msiexec(?:\.exe)?\s+(.*)$/i) : null);
  const guidMatch = expanded.match(/\{[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}\}/);
  if (msiMatch || /msiexec/i.test(expanded)) {
    const guid = guidMatch ? guidMatch[0] : '';
    let argsRaw = msiMatch ? msiMatch[1].trim() : '';
    // Fix classic Windows Installer quirk where UninstallString uses /I instead of /X
    if (guid && /\/i\s*\{/i.test(argsRaw) && !/\/x\s*\{/i.test(argsRaw)) {
      argsRaw = argsRaw.replace(/\/i(\s*\{)/i, '/X$1');
    } else if (guid && !/\/x/i.test(argsRaw)) {
      argsRaw = `/X${guid} ${argsRaw}`.trim();
    }
    return {
      kind: 'msi',
      guid,
      filePath: 'msiexec.exe',
      argsRaw,
      args: splitWindowsArgs(argsRaw)
    };
  }

  // Case 2: Quoted executable path: "C:\Path With Spaces\unins000.exe" /SILENT
  const quotedMatch = expanded.match(/^"([^"]+)"\s*(.*)$/);
  if (quotedMatch) {
    return {
      kind: 'exe',
      filePath: quotedMatch[1].trim(),
      argsRaw: (quotedMatch[2] || '').trim(),
      args: splitWindowsArgs(quotedMatch[2] || '')
    };
  }

  // Case 3: Unquoted path containing spaces ending in .exe/.msi/.bat/.cmd
  const extMatches = [...expanded.matchAll(/\.(exe|msi|bat|cmd)(?=\s|$)/gi)];
  for (const m of extMatches) {
    const endIdx = m.index + m[0].length;
    const candidateExe = expanded.slice(0, endIdx).trim();
    const rest = expanded.slice(endIdx).trim();
    if (fs.existsSync(candidateExe) || extMatches.length === 1) {
      return {
        kind: m[1].toLowerCase() === 'msi' ? 'msi-file' : 'exe',
        filePath: candidateExe,
        argsRaw: rest,
        args: splitWindowsArgs(rest)
      };
    }
  }

  // Case 4: Fallback first whitespace split (e.g. rundll32.exe ...)
  const parts = splitWindowsArgs(expanded);
  if (parts.length > 0) {
    return {
      kind: 'exe',
      filePath: parts[0],
      argsRaw: parts.slice(1).join(' '),
      args: parts.slice(1)
    };
  }

  return null;
}

/**
 * Infers the most accurate application installation directory without pointing at system directories.
 */
function inferInstallDirectory(app) {
  const candidates = [];

  if (app?.installLocation) {
    candidates.push(normalizePathSafe(app.installLocation));
  }

  if (app?.displayIcon) {
    const iconClean = normalizePathSafe(app.displayIcon.replace(/,-?\d+\s*$/, ''));
    if (iconClean && /\.(exe|ico|dll)$/i.test(iconClean)) {
      candidates.push(path.dirname(iconClean));
    }
  }

  for (const cmdStr of [app?.uninstallString, app?.quietUninstallString]) {
    const parsed = parseCommandString(cmdStr);
    if (parsed && parsed.kind === 'exe' && parsed.filePath && !/^(msiexec|rundll32|cmd|powershell)/i.test(path.basename(parsed.filePath))) {
      const exeDir = normalizePathSafe(path.dirname(parsed.filePath));
      if (exeDir) {
        // Common sub-pattern: ...\AppName\uninstaller\uninstall.exe -> check parent if leaf is "uninstall"
        const leaf = path.basename(exeDir).toLowerCase();
        if (['uninstall', 'uninstaller', 'installer', 'setup'].includes(leaf)) {
          candidates.push(path.dirname(exeDir));
        } else {
          candidates.push(exeDir);
        }
      }
    }
  }

  for (const dir of candidates) {
    if (dir && !isProtectedPath(dir)) {
      return dir;
    }
  }
  return '';
}

/**
 * Enumerates installed Win32 registry programs AND user Microsoft Store (Appx) apps.
 */
async function getInstalledApplications(forceRefresh = false) {
  if (forceRefresh) installedAppsCache.invalidate();
  return await installedAppsCache.getOrLoad(async () => {
    const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $apps = @()

    $hives = @(
      @{ Path = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*"; Scope = "HKLM-64" },
      @{ Path = "HKLM:\\Software\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*"; Scope = "HKLM-32" },
      @{ Path = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*"; Scope = "HKCU" }
    )

    foreach ($h in $hives) {
      Get-ItemProperty $h.Path -ErrorAction SilentlyContinue | Where-Object {
        $_.DisplayName -and
        $_.SystemComponent -ne 1 -and
        (-not $_.ParentKeyName) -and
        ($_.ReleaseType -notin @('Security Update', 'Update Rollup', 'Hotfix'))
      } | ForEach-Object {
        $sizeMB = if ($_.EstimatedSize) { [math]::Round($_.EstimatedSize / 1024, 1) } else { 0 }
        $regPath = ($_.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', '')
        $apps += [PSCustomObject]@{
          Name = $_.DisplayName.Trim()
          Version = if ($_.DisplayVersion) { $_.DisplayVersion.ToString().Trim() } else { "Unknown" }
          Publisher = if ($_.Publisher) { $_.Publisher.ToString().Trim() } else { "Unknown" }
          InstallDate = if ($_.InstallDate) { $_.InstallDate.ToString().Trim() } else { "Unknown" }
          InstallLocation = if ($_.InstallLocation) { $_.InstallLocation.ToString().Trim() } else { "" }
          DisplayIcon = if ($_.DisplayIcon) { $_.DisplayIcon.ToString().Trim() } else { "" }
          UninstallString = if ($_.UninstallString) { $_.UninstallString.ToString().Trim() } else { "" }
          QuietUninstallString = if ($_.QuietUninstallString) { $_.QuietUninstallString.ToString().Trim() } else { "" }
          ModifyPath = if ($_.ModifyPath) { $_.ModifyPath.ToString().Trim() } else { "" }
          WindowsInstaller = ($_.WindowsInstaller -eq 1)
          PSChildName = $_.PSChildName
          RegistryPath = $regPath
          Scope = $h.Scope
          SizeMB = $sizeMB
          SourceType = "win32"
          PackageFullName = ""
        }
      }
    }

    # Also include removable Store / MSIX packages not already mirrored under Win32
    $win32Names = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($a in $apps) { [void]$win32Names.Add($a.Name) }

    Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object {
      -not $_.IsFramework -and
      -not $_.IsResourcePackage -and
      -not $_.NonRemovable -and
      $_.SignatureKind -ne 'System'
    } | ForEach-Object {
      $pkgName = $_.Name
      $friendly = ($pkgName -replace '^[0-9A-Za-z_-]+\\.', '' -replace '\\.', ' ' -creplace '([a-z0-9])([A-Z])', '$1 $2' -creplace '([A-Z]+)([A-Z][a-z])', '$1 $2' -replace '\\s+', ' ').Trim()
      if (-not $friendly) { $friendly = $pkgName }
      if (-not $win32Names.Contains($friendly)) {
        $pubDisplay = if ($_.PublisherDisplayName) { $_.PublisherDisplayName } else { ($_.Publisher -replace '^CN=([^,]+).*', '$1') }
        $apps += [PSCustomObject]@{
          Name = $friendly
          Version = if ($_.Version) { $_.Version.ToString() } else { "Unknown" }
          Publisher = if ($pubDisplay) { $pubDisplay.Trim() } else { "Microsoft Store" }
          InstallDate = "Unknown"
          InstallLocation = if ($_.InstallLocation) { $_.InstallLocation.ToString() } else { "" }
          DisplayIcon = ""
          UninstallString = "APPX:" + $_.PackageFullName
          QuietUninstallString = "APPX:" + $_.PackageFullName
          ModifyPath = ""
          WindowsInstaller = $false
          PSChildName = $_.PackageFullName
          RegistryPath = ""
          Scope = "APPX"
          SizeMB = 0
          SourceType = "appx"
          PackageFullName = $_.PackageFullName
        }
      }
    }

    $apps | Sort-Object -Property Name, RegistryPath | ConvertTo-Json -Compress -Depth 3
  `;

    const res = await runPowerShell(script);
    if (!res.stdout) return [];
    try {
      const raw = JSON.parse(res.stdout);
      if (!raw) return [];
      const list = (Array.isArray(raw) ? raw : [raw]).filter(a => a && typeof a === 'object');
      const seen = new Set();
      const mapped = [];

      for (const a of list) {
        if (!a.Name || a.Name.length <= 1) continue;
        const dedupeKey = a.RegistryPath || a.PackageFullName || `${a.Name}|${a.Version}|${a.Scope}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const item = {
          name: safeStr(a.Name),
          version: safeStr(a.Version, 'Unknown'),
          publisher: safeStr(a.Publisher, 'Unknown'),
          installDate: safeStr(a.InstallDate, 'Unknown'),
          installLocation: safeStr(a.InstallLocation),
          displayIcon: safeStr(a.DisplayIcon),
          uninstallString: safeStr(a.UninstallString),
          quietUninstallString: safeStr(a.QuietUninstallString),
          modifyPath: safeStr(a.ModifyPath),
          windowsInstaller: Boolean(a.WindowsInstaller),
          psChildName: safeStr(a.PSChildName),
          registryPath: safeStr(a.RegistryPath),
          scope: safeStr(a.Scope, 'HKLM'),
          sizeMB: Number(a.SizeMB) || 0,
          sourceType: safeStr(a.SourceType, 'win32'),
          packageFullName: safeStr(a.PackageFullName)
        };
        item.inferredInstallDir = inferInstallDirectory(item);
        mapped.push(item);
      }
      return mapped;
    } catch {
      return [];
    }
  });
}

/**
 * Checks verification state of an application (registry key + install directory + locking processes).
 */
async function verifyApplicationRemoved(app) {
  const inferredDir = inferInstallDirectory(app);
  const psRegPath = toPowerShellRegistryPath(app?.registryPath || '');
  const pkgFullName = app?.packageFullName || '';
  const safeNames = getSafeMatchNames(app);

  const payloadB64 = Buffer.from(JSON.stringify({
    regPath: psRegPath,
    installDir: inferredDir,
    pkgName: pkgFullName,
    cleanName: safeNames.cleanName || ''
  }), 'utf8').toString('base64');

  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $cfg = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String("${payloadB64}")) | ConvertFrom-Json
    $regPath = $cfg.regPath
    $installDir = $cfg.installDir
    $pkgName = $cfg.pkgName
    $cleanName = $cfg.cleanName

    $regExists = if ($regPath) { Test-Path -LiteralPath $regPath } else { $false }
    $appxExists = if ($pkgName) { [bool](Get-AppxPackage | Where-Object { $_.PackageFullName -eq $pkgName }) } else { $false }
    $dirExists = if ($installDir) { Test-Path -LiteralPath $installDir } else { $false }

    $procs = @()
    Get-Process | ForEach-Object {
      try {
        $pPath = $_.Path
        $pName = $_.ProcessName
        $matched = $false
        if ($installDir -and $pPath -and $pPath.StartsWith($installDir, [StringComparison]::OrdinalIgnoreCase)) {
          $matched = $true
        } elseif ($cleanName -and $cleanName.Length -ge 4 -and $pName -eq ($cleanName -replace '\\s+', '')) {
          $matched = $true
        }
        if ($matched -and $_.Id -ne $PID) {
          $procs += [PSCustomObject]@{
            Pid = $_.Id
            Name = $pName
            Path = if ($pPath) { $pPath } else { "" }
            Title = if ($_.MainWindowTitle) { $_.MainWindowTitle } else { "" }
          }
        }
      } catch {}
    }

    [PSCustomObject]@{
      RegistryExists = ($regExists -or $appxExists)
      InstallDirExists = $dirExists
      RunningProcesses = $procs
    } | ConvertTo-Json -Depth 3
  `;

  const res = await runPowerShell(script);
  let parsed = { RegistryExists: false, InstallDirExists: false, RunningProcesses: [] };
  try {
    if (res.stdout) {
      const parsedRaw = JSON.parse(res.stdout);
      if (parsedRaw && typeof parsedRaw === 'object' && !Array.isArray(parsedRaw)) {
        parsed = parsedRaw;
      }
    }
  } catch {}

  const rawProcs = (Array.isArray(parsed.RunningProcesses)
    ? parsed.RunningProcesses
    : (parsed.RunningProcesses ? [parsed.RunningProcesses] : [])).filter(p => p && typeof p === 'object');

  return {
    registryExists: Boolean(parsed.RegistryExists),
    installDirExists: Boolean(parsed.InstallDirExists),
    inferredInstallDir: inferredDir,
    runningProcesses: rawProcs.map(p => ({
      pid: p.Pid,
      name: p.Name,
      path: p.Path,
      title: p.Title
    }))
  };
}

/**
 * Stage 1: Inspects application details, binary existence, strategy, and active locking processes.
 */
async function inspectApplicationPreUninstall(app) {
  const verify = await verifyApplicationRemoved(app);
  const rawPrimary = app?.uninstallString || '';
  const rawQuiet = app?.quietUninstallString || '';
  const parsedPrimary = parseCommandString(rawPrimary);
  const parsedQuiet = parseCommandString(rawQuiet);

  let binaryExists = false;
  let strategy = 'missing';
  let displayCommand = rawPrimary || rawQuiet || '(No native uninstaller command registered)';

  if (app?.sourceType === 'appx' || rawPrimary.startsWith('APPX:')) {
    strategy = 'appx';
    binaryExists = true;
    displayCommand = `Remove-AppxPackage "${app.packageFullName || rawPrimary.slice(5)}"`;
  } else if (parsedPrimary) {
    if (parsedPrimary.kind === 'msi') {
      strategy = 'msi';
      binaryExists = Boolean(parsedPrimary.guid);
      displayCommand = `msiexec.exe ${parsedPrimary.argsRaw}`;
    } else {
      strategy = 'exe';
      const exeName = path.basename(parsedPrimary.filePath || '').toLowerCase();
      binaryExists = fs.existsSync(parsedPrimary.filePath) ||
        ['msiexec.exe', 'rundll32.exe', 'cmd.exe', 'powershell.exe'].includes(exeName);
      displayCommand = `"${parsedPrimary.filePath}" ${parsedPrimary.argsRaw}`.trim();
    }
  }

  return {
    ...verify,
    strategy,
    binaryExists,
    hasQuietOption: Boolean(parsedQuiet || parsedPrimary?.kind === 'msi'),
    displayCommand,
    quietDisplayCommand: parsedQuiet ? `"${parsedQuiet.filePath}" ${parsedQuiet.argsRaw}`.trim() : '',
    registryPath: toDisplayRegistryPath(app?.registryPath || '')
  };
}

/**
 * Safely closes running processes locking an application prior to uninstallation/cleanup.
 */
async function closeApplicationProcesses(pids = []) {
  const cleanPids = Array.isArray(pids)
    ? pids.map(Number).filter(pid => Number.isInteger(pid) && pid > 4 && pid !== process.pid)
    : [];
  if (cleanPids.length === 0) {
    return { success: true, closedCount: 0 };
  }

  const script = `
    $closed = 0
    $acProtectedNames = '${anticheatGuard.PS_PROTECTED_PROCESS_PATTERN}'
    $acProtectedPaths = '${anticheatGuard.PS_PROTECTED_PATH_PATTERN}'
    foreach ($p in @(${cleanPids.join(',')})) {
      try {
        $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
        if (-not $proc) { continue }
        $pNameClean = ([string]$proc.ProcessName) -replace '\\.exe$',''
        $pPath = ""; try { $pPath = [string]$proc.Path } catch {}
        if ($pNameClean -match $acProtectedNames -or ($pPath -and $pPath -match $acProtectedPaths)) { continue }
        Stop-Process -Id $p -Force -ErrorAction Stop
        $closed++
      } catch {}
    }
    [PSCustomObject]@{ Closed = $closed } | ConvertTo-Json
  `;

  const res = await runPowerShell(script);
  let closedCount = 0;
  try {
    if (res.stdout) {
      const parsed = JSON.parse(res.stdout);
      closedCount = (parsed && typeof parsed === 'object' && Number(parsed.Closed)) || 0;
    }
  } catch {}
  return { success: true, closedCount };
}

/**
 * Allows the UI to force-advance out of waiting for an uninstaller child process.
 */
function skipWaitingNativeUninstaller() {
  if (activeUninstallSkip && typeof activeUninstallSkip.fn === 'function') {
    activeUninstallSkip.fn();
    return { success: true };
  }
  return { success: false };
}

/**
 * Stage 2: Runs the application's native uninstaller cleanly without cmd quoting corruption,
 * falls back to RunAs if UAC elevation is required, monitors child uninstaller workers (NSIS/Inno),
 * and verifies whether Windows actually removed the registry entry & folder.
 */
async function runNativeUninstaller(app, options = {}, onProgress) {
  const emit = (phase, level, message, extra = {}) => {
    onProgress?.({ phase, level, message, timestamp: new Date().toISOString(), ...extra });
  };

  const silentMode = Boolean(options.silentMode);
  const inferredDir = inferInstallDirectory(app);

  // Enforce centralized anti-cheat, game launcher & OS core protection before any uninstall action
  if (
    (app?.name && anticheatGuard.isProtectedProcessName(app.name)) ||
    (app?.installLocation && anticheatGuard.isProtectedPath(app.installLocation)) ||
    (inferredDir && anticheatGuard.isProtectedPath(inferredDir))
  ) {
    return {
      success: false,
      blocked: true,
      exitCode: 1,
      skippedNative: true,
      error: `Refused: "${app?.name || inferredDir}" is protected by the anti-cheat / OS core safety policy.`
    };
  }

  // 1. Handle Microsoft Store / MSIX packages
  if (app?.sourceType === 'appx' || (app?.uninstallString || '').startsWith('APPX:')) {
    const pkg = app.packageFullName || (app.uninstallString || '').slice(5).trim();
    if (!/^[A-Za-z0-9._~+-]{3,256}$/.test(pkg)) {
      return {
        success: false,
        exitCode: 1,
        skippedNative: false,
        error: 'Invalid Microsoft Store package identifier.'
      };
    }
    emit('native', 'info', `Executing Remove-AppxPackage for Microsoft Store package: ${pkg}`);
    const script = `
      $ErrorActionPreference = 'Stop'
      try {
        Remove-AppxPackage -Package '${escapePsSingle(pkg)}' -ErrorAction Stop
        "REMOVED_OK"
      } catch {
        Write-Error $_.Exception.Message
      }
    `;
    const res = await runPowerShell(script);
    const ok = res.stdout.includes('REMOVED_OK');
    const postVerify = await verifyApplicationRemoved(app);
    emit('native', ok ? 'success' : 'error', ok
      ? 'Microsoft Store package removed cleanly.'
      : `Remove-AppxPackage failed: ${res.stderr || 'Unknown error'}`);

    return {
      success: ok,
      exitCode: ok ? 0 : (res.code || 1),
      skippedNative: false,
      verification: postVerify,
      error: ok ? null : (res.stderr || 'Store app removal failed.')
    };
  }

  // 2. Choose primary vs quiet command
  let rawCmd = (silentMode && app?.quietUninstallString) ? app.quietUninstallString : (app?.uninstallString || '');
  let parsed = parseCommandString(rawCmd);

  if (!parsed && app?.quietUninstallString) {
    rawCmd = app.quietUninstallString;
    parsed = parseCommandString(rawCmd);
  }

  if (!parsed) {
    emit('native', 'warn', 'No valid uninstall command found in registry. Transitioning to Revo Leftover Scanner.');
    const postVerify = await verifyApplicationRemoved(app);
    return {
      success: false,
      skippedNative: true,
      missingBinary: true,
      exitCode: null,
      verification: postVerify,
      error: 'No uninstall string registered.'
    };
  }

  // Handle MSI with silent toggle
  let filePath = parsed.filePath;
  let args = [...parsed.args];

  if (parsed.kind === 'msi') {
    filePath = 'msiexec.exe';
    if (parsed.guid) {
      args = ['/X', parsed.guid];
      if (silentMode) args.push('/qn', '/norestart');
    }
  } else if (parsed.kind === 'msi-file') {
    filePath = 'msiexec.exe';
    args = ['/X', parsed.filePath, ...(silentMode ? ['/qn', '/norestart'] : [])];
  } else {
    const exeBase = path.basename(filePath || '').toLowerCase();
    const isSystemLauncher = ['msiexec.exe', 'rundll32.exe', 'cmd.exe', 'powershell.exe'].includes(exeBase);
    if (!isSystemLauncher && (anticheatGuard.isProtectedPath(filePath) || anticheatGuard.isProtectedProcessName(exeBase))) {
      return {
        success: false,
        blocked: true,
        exitCode: 1,
        skippedNative: true,
        error: `Refused: "${filePath}" is protected by the anti-cheat / OS core safety policy.`
      };
    }
    if (!isSystemLauncher && !fs.existsSync(filePath)) {
      emit('native', 'warn', `Uninstaller binary missing on disk: "${filePath}". Switching to Forced Revo Cleanup Mode.`);
      const postVerify = await verifyApplicationRemoved(app);
      return {
        success: false,
        skippedNative: true,
        missingBinary: true,
        exitCode: null,
        verification: postVerify,
        error: `Uninstaller executable missing: ${filePath}`
      };
    }
  }

  emit('native', 'info', `Launching built-in uninstaller: "${filePath}" ${args.join(' ')}`);

  // Spawn directly without shell/cmd quoting corruption
  let execResult = await new Promise((resolve) => {
    let settled = false;
    let spawnedPid = null;
    let forceAdvanceTimer = null;

    const myToken = ++activeUninstallToken;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      if (activeUninstallSkip && activeUninstallSkip.token === myToken) {
        activeUninstallSkip = null;
      }
      if (forceAdvanceTimer) clearTimeout(forceAdvanceTimer);
      resolve(payload);
    };

    activeUninstallSkip = {
      token: myToken,
      fn: () => {
        emit('native', 'warn', 'User manually advanced past waiting for background uninstaller worker.');
        finish({ exitCode: 0, forcedSkip: true, pid: spawnedPid });
      }
    };

    try {
      const child = spawn(filePath, args, {
        windowsHide: false,
        detached: false,
        stdio: 'ignore'
      });

      spawnedPid = child.pid;
      emit('native', 'info', `Native uninstaller process active (PID: ${spawnedPid}). Follow on-screen prompts if shown...`, { pid: spawnedPid });

      child.on('error', (err) => {
        finish({ spawnError: err, exitCode: 1, pid: spawnedPid });
      });

      child.on('exit', async (code) => {
        emit('native', 'info', `Primary uninstaller PID ${spawnedPid} exited (code: ${code ?? 'null'}). Checking for spawned NSIS/Inno worker processes...`);

        // Wait briefly & check if NSIS/Inno copied an uninstaller worker (Au_.exe, Un_A.exe, _iu*.tmp) or exe in InstallDir
        let waitedChecks = 0;
        const pollWorkers = async () => {
          if (settled) return;
          waitedChecks++;
          const workerPayloadB64 = Buffer.from(JSON.stringify({ dir: inferredDir || '' }), 'utf8').toString('base64');
          const workerRes = await runPowerShell(`
            $ErrorActionPreference = 'SilentlyContinue'
            $payload = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${workerPayloadB64}')) | ConvertFrom-Json
            $dir = [string]$payload.dir
            $active = @()
            Get-Process | ForEach-Object {
              try {
                $n = $_.ProcessName
                $p = $_.Path
                if (
                  $n -match '^(Au_|Un_A|_iu|unins|uninstall)' -or
                  ($dir -and $p -and $p.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase))
                ) {
                  if ($_.Id -ne $PID) {
                    $active += "$n (PID $($_.Id))"
                  }
                }
              } catch {}
            }
            $active -join ", "
          `);

          if (workerRes.stdout && waitedChecks < 120) {
            if (waitedChecks === 1) {
              emit('native', 'info', `Monitoring child uninstaller worker: ${workerRes.stdout}`);
            }
            forceAdvanceTimer = setTimeout(pollWorkers, 1500);
          } else {
            finish({ exitCode: code ?? 0, pid: spawnedPid });
          }
        };

        forceAdvanceTimer = setTimeout(pollWorkers, 900);
      });
    } catch (e) {
      finish({ spawnError: e, exitCode: 1, pid: spawnedPid });
    }
  });

  // Fallback to ShellExecute / RunAs elevation if Node spawn hit EACCES (manifest requires admin)
  if (execResult.spawnError && (execResult.spawnError.code === 'EACCES' || execResult.spawnError.code === 'UNKNOWN')) {
    emit('native', 'warn', 'Installer requires UAC elevation (ERROR_ELEVATION_REQUIRED). Launching elevated via Windows RunAs...');
    const elevPayloadB64 = Buffer.from(JSON.stringify({ filePath: String(filePath || ''), args: args.map(String) }), 'utf8').toString('base64');
    const elevatedScript = `
      $ErrorActionPreference = 'Stop'
      try {
        $payload = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${elevPayloadB64}')) | ConvertFrom-Json
        $fp = [string]$payload.filePath
        $argList = @($payload.args | ForEach-Object { [string]$_ })
        if ($argList.Count -gt 0) {
          $p = Start-Process -FilePath $fp -ArgumentList $argList -Verb RunAs -PassThru -Wait
        } else {
          $p = Start-Process -FilePath $fp -Verb RunAs -PassThru -Wait
        }
        [PSCustomObject]@{ Success = $true; ExitCode = $p.ExitCode } | ConvertTo-Json
      } catch {
        [PSCustomObject]@{ Success = $false; Error = $_.Exception.Message; ExitCode = 1 } | ConvertTo-Json
      }
    `;
    const elevRes = await runPowerShell(elevatedScript);
    try {
      const parsedElev = parseLastJsonPayload(elevRes.stdout || '', null);
      const safeElev = parsedElev && typeof parsedElev === 'object' ? parsedElev : {};
      execResult = {
        exitCode: safeElev.ExitCode ?? (safeElev.Success ? 0 : 1),
        spawnError: safeElev.Success ? null : new Error(safeElev.Error || 'UAC prompt declined or failed')
      };
    } catch {
      execResult = { exitCode: 1, spawnError: new Error('Failed to elevate uninstaller.') };
    }
  }

  if (execResult.spawnError) {
    emit('native', 'error', `Failed to run native uninstaller: ${execResult.spawnError.message}`);
  } else if (execResult.exitCode === 1602) {
    emit('native', 'warn', 'Windows Installer reported cancellation (Exit Code 1602). Running verification check...');
  } else {
    emit('native', 'success', `Native uninstaller sequence finished (Exit Code: ${execResult.exitCode}). Verifying removal...`);
  }

  const postVerify = await verifyApplicationRemoved(app);
  emit(
    'verify',
    (!postVerify.registryExists && !postVerify.installDirExists) ? 'success' : 'warn',
    `Post-uninstall verification: Registry entry ${postVerify.registryExists ? 'STILL PRESENT' : 'REMOVED'} • Install dir ${postVerify.installDirExists ? 'STILL PRESENT' : 'REMOVED'}`
  );

  return {
    success: !execResult.spawnError && (execResult.exitCode === 0 || execResult.exitCode === 3010 || !postVerify.registryExists),
    exitCode: execResult.exitCode,
    rebootRequired: execResult.exitCode === 3010,
    forcedSkip: Boolean(execResult.forcedSkip),
    skippedNative: false,
    verification: postVerify,
    error: execResult.spawnError ? execResult.spawnError.message : null
  };
}

/**
 * Stage 3: Deep Revo-style scanner for Registry & Filesystem leftovers after native uninstall.
 */
async function scanApplicationLeftovers(app, scanMode = 'moderate', onProgress) {
  const mode = ['safe', 'moderate', 'advanced'].includes(scanMode) ? scanMode : 'moderate';
  if (!app || typeof app !== 'object') {
    return {
      verification: { registryExists: false, installDirExists: false, installDir: null, runningProcesses: [], cleanlyRemoved: true },
      registryItems: [],
      fileItems: [],
      scanMode: mode,
      totalLeftoverMB: 0
    };
  }
  const emit = (phase, level, message) => {
    onProgress?.({ phase, level, message, timestamp: new Date().toISOString() });
  };

  const inferredDir = inferInstallDirectory(app);
  const psRegPath = toPowerShellRegistryPath(app?.registryPath || '');
  const rawAppName = String(app?.name || '').trim();
  const rawInstallLoc = normalizePathSafe(app?.installLocation || '');

  if (
    anticheatGuard.isProtectedProcessName(rawAppName) ||
    anticheatGuard.isProtectedPath(rawAppName) ||
    (rawInstallLoc && anticheatGuard.isProtectedPath(rawInstallLoc)) ||
    (psRegPath && anticheatGuard.isProtectedRegistryPath(psRegPath))
  ) {
    emit('scan', 'warn', `Refused leftover scan for protected anti-cheat, game launcher, or OS core entry: "${rawAppName || rawInstallLoc}".`);
    return {
      verification: { registryExists: true, installDirExists: Boolean(rawInstallLoc), installDir: rawInstallLoc || null, runningProcesses: [], cleanlyRemoved: false },
      registryItems: [],
      fileItems: [],
      scanMode: mode,
      totalLeftoverMB: 0,
      protectedRefused: true
    };
  }

  const { exactNames, cleanName, publisher } = getSafeMatchNames(app);
  const exeHint = (() => {
    const iconExe = app?.displayIcon ? path.basename(normalizePathSafe(app.displayIcon.replace(/,-?\d+\s*$/, ''))) : '';
    return iconExe && iconExe.toLowerCase().endsWith('.exe') ? iconExe.replace(/\.exe$/i, '') : '';
  })();

  emit('scan', 'info', `Starting Revo Leftover Scan [${mode.toUpperCase()} MODE] for "${app?.name}"...`);

  const scanCfgB64 = Buffer.from(JSON.stringify({
    mode,
    regUninstallPath: psRegPath,
    installDir: inferredDir,
    cleanName: cleanName || '',
    rawName: app?.name || '',
    publisher: publisher || '',
    exeHint: exeHint || '',
    matchNames: exactNames
  }), 'utf8').toString('base64');

  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $scanCfg = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String("${scanCfgB64}")) | ConvertFrom-Json
    $mode = $scanCfg.mode
    $regUninstallPath = $scanCfg.regUninstallPath
    $installDir = $scanCfg.installDir
    $cleanName = $scanCfg.cleanName
    $rawName = $scanCfg.rawName
    $publisher = $scanCfg.publisher
    $exeHint = $scanCfg.exeHint
    $matchNames = @($scanCfg.matchNames)
    $installDirNorm = if ($installDir) { $installDir.TrimEnd('\\', '/') } else { '' }
    $installDirRegex = if ($installDirNorm -and $installDirNorm.Length -ge 12) { '(?i)(?:^|["\\s=;,])' + [regex]::Escape($installDirNorm) + '(?:[\\\\/"]|$|\\s)' } else { '' }

    $regItems = New-Object 'System.Collections.Generic.List[object]'
    $regSeen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $acProtectedRegPattern = '${anticheatGuard.PS_PROTECTED_REGISTRY_PATTERN}'
    $acProtectedSvcPattern = '${anticheatGuard.PS_PROTECTED_SERVICE_PATTERN}'

    function Add-RegItem($psPath, $valueName, $kind, $reason, $preview) {
      if (-not $psPath) { return }
      $psPath = ($psPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', '' -replace '^HKEY_LOCAL_MACHINE\\\\', 'HKLM:\\' -replace '^HKEY_CURRENT_USER\\\\', 'HKCU:\\' -replace '^HKEY_CLASSES_ROOT\\\\', 'HKCR:\\')
      if ($psPath -match $acProtectedRegPattern) { return }
      if ($psPath -match '\\\\CurrentControlSet\\\\Services\\\\([^\\\\]+)$' -and ($Matches[1] -match $acProtectedSvcPattern)) { return }
      $id = "$kind|$psPath|$valueName"
      if ($regSeen.Contains($id)) { return }
      [void]$regSeen.Add($id)
      $disp = ($psPath -replace '^HKLM:\\\\', 'HKEY_LOCAL_MACHINE\\' -replace '^HKCU:\\\\', 'HKEY_CURRENT_USER\\' -replace '^HKCR:\\\\', 'HKEY_CLASSES_ROOT\\')
      $hive = if ($psPath -match '^HKCU:') { 'HKCU' } elseif ($psPath -match '^HKCR:') { 'HKCR' } else { 'HKLM' }
      [void]$regItems.Add([PSCustomObject]@{
        Id = $id
        Hive = $hive
        PSPath = $psPath
        DisplayPath = $disp
        ValueName = $valueName
        Kind = $kind
        Reason = $reason
        Preview = $preview
      })
    }

    # 1. Residual Uninstall Registry Key itself
    if ($regUninstallPath -and (Test-Path -LiteralPath $regUninstallPath)) {
      Add-RegItem $regUninstallPath "" "KEY" "Residual Uninstall Registry Key" $rawName
    }

    # 2. Exact HKCU / HKLM Software & Wow6432Node subkeys matching app names
    $softRoots = @(
      "HKCU:\\Software",
      "HKLM:\\SOFTWARE",
      "HKLM:\\SOFTWARE\\Wow6432Node"
    )
    foreach ($root in $softRoots) {
      foreach ($mName in $matchNames) {
        $candidate = Join-Path $root $mName
        if (Test-Path -LiteralPath $candidate) {
          Add-RegItem $candidate "" "KEY" "Software Configuration Key" $mName
        }
        if ($publisher -and $publisher -ne $mName) {
          $pubSub = Join-Path (Join-Path $root $publisher) $mName
          if (Test-Path -LiteralPath $pubSub) {
            Add-RegItem $pubSub "" "KEY" "Publisher App Subkey ($publisher)" "$publisher\\$mName"
          }
        }
      }
    }

    # 3. Startup Run / RunOnce values referencing installDir or app name
    $runKeys = @(
      "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
      "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce",
      "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
      "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\RunOnce",
      "HKLM:\\SOFTWARE\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Run"
    )
    foreach ($rk in $runKeys) {
      if (Test-Path -LiteralPath $rk) {
        $props = Get-ItemProperty -LiteralPath $rk
        $props.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' } | ForEach-Object {
          $vName = $_.Name
          $vVal = [string]$_.Value
          $hit = $false
          if ($installDirRegex -and $vVal -match $installDirRegex) { $hit = $true }
          elseif ($matchNames | Where-Object {
            if (-not $_) { return $false }
            if ($vName -ieq $_) { return $true }
            if ($_.Length -ge 4) {
              $tokRe = '(?i)(?:^|[\\\\/"''\\s_-])' + [regex]::Escape($_) + '(?:[\\\\/"''\\s._-]|$)'
              if ($vVal -match $tokRe) { return $true }
            }
            return $false
          }) { $hit = $true }
          if ($hit) {
            Add-RegItem $rk $vName "VALUE" "Orphan Startup Entry" $vVal
          }
        }
      }
    }

    # 4. Moderate + Advanced: App Paths, MuiCache, Compatibility Assistant, Services, Firewall
    if ($mode -in @('moderate', 'advanced')) {
      $appPathRoots = @(
        "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths",
        "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths"
      )
      foreach ($apr in $appPathRoots) {
        if (Test-Path -LiteralPath $apr) {
          Get-ChildItem -LiteralPath $apr | ForEach-Object {
            $pItem = Get-ItemProperty -LiteralPath $_.PSPath
            $defVal = [string]$pItem.'(default)'
            $pathVal = [string]$pItem.Path
            if (($installDirRegex -and ($defVal -match $installDirRegex -or $pathVal -match $installDirRegex)) -or ($exeHint -and $_.PSChildName -ieq "$exeHint.exe")) {
              $cleanSub = ($_.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', '')
              Add-RegItem $cleanSub "" "KEY" "Registered App Path" $defVal
            }
          }
        }
      }

      if ($installDirRegex) {
        $muiKey = "HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache"
        if (Test-Path -LiteralPath $muiKey) {
          $muiProps = Get-ItemProperty -LiteralPath $muiKey
          $muiProps.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' -and $_.Name -match $installDirRegex } | ForEach-Object {
            Add-RegItem $muiKey $_.Name "VALUE" "Shell MuiCache Trace" ([string]$_.Value)
          }
        }

        $compatKey = "HKCU:\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Compatibility Assistant\\Store"
        if (Test-Path -LiteralPath $compatKey) {
          $cProps = Get-ItemProperty -LiteralPath $compatKey
          $cProps.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' -and $_.Name -match $installDirRegex } | ForEach-Object {
            Add-RegItem $compatKey $_.Name "VALUE" "Program Compatibility Trace" $_.Name
          }
        }

        # Services pointing inside InstallDir
        Get-ChildItem "HKLM:\\SYSTEM\\CurrentControlSet\\Services" | ForEach-Object {
          if ($_.PSChildName -match $acProtectedSvcPattern) { return }
          $img = [string](Get-ItemProperty -LiteralPath $_.PSPath).ImagePath
          if ($img -and $img -match $installDirRegex) {
            $svcPath = ($_.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', '')
            Add-RegItem $svcPath "" "KEY" "Residual Windows Service ($($_.PSChildName))" $img
          }
        }
      }
    }

    # 5. Advanced: Classes protocol handlers & Firewall Rules referencing installDir
    if ($mode -eq 'advanced' -and $installDirRegex) {
      $fwKey = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules"
      if (Test-Path -LiteralPath $fwKey) {
        $fwProps = Get-ItemProperty -LiteralPath $fwKey
        $fwProps.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' -and ([string]$_.Value) -match $installDirRegex } | Select-Object -First 40 | ForEach-Object {
          Add-RegItem $fwKey $_.Name "VALUE" "Orphan Firewall Rule" ([string]$_.Value)
        }
      }

      Get-ChildItem "HKCU:\\Software\\Classes" | Select-Object -First 300 | ForEach-Object {
        $cmdKey = Join-Path $_.PSPath "shell\\open\\command"
        if (Test-Path -LiteralPath $cmdKey) {
          $cmdVal = [string](Get-ItemProperty -LiteralPath $cmdKey).'(default)'
          if ($cmdVal -and $cmdVal -match $installDirRegex) {
            $clsPath = ($_.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', '')
            Add-RegItem $clsPath "" "KEY" "File/Protocol Class Handler ($($_.PSChildName))" $cmdVal
          }
        }
      }

      # Explorer right-click Context-Menu shell handlers referencing InstallDir
      $shellMenuRoots = @(
        "HKCU:\\Software\\Classes\\*\\shell",
        "HKCU:\\Software\\Classes\\Directory\\shell",
        "HKCU:\\Software\\Classes\\Directory\\Background\\shell",
        "HKCU:\\Software\\Classes\\Folder\\shell"
      )
      foreach ($smRoot in $shellMenuRoots) {
        if (Test-Path -LiteralPath $smRoot) {
          Get-ChildItem -LiteralPath $smRoot | Select-Object -First 120 | ForEach-Object {
            $smCmd = Join-Path $_.PSPath "command"
            if (Test-Path -LiteralPath $smCmd) {
              $smVal = [string](Get-ItemProperty -LiteralPath $smCmd).'(default)'
              if ($smVal -and $smVal -match $installDirRegex) {
                $smPath = ($_.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', '')
                Add-RegItem $smPath "" "KEY" "Explorer Context-Menu Handler ($($_.PSChildName))" $smVal
              }
            }
          }
        }
      }

      # Orphan Scheduled Tasks pointing inside InstallDir (never touch Microsoft\\Windows\\* or anti-cheat)
      if (Get-Command Get-ScheduledTask -ErrorAction SilentlyContinue) {
        $acTaskPathPattern = '${anticheatGuard.PS_PROTECTED_PATH_PATTERN}'
        Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object {
          $_.TaskPath -and $_.TaskPath -notlike '\\Microsoft\\Windows\\*' -and $_.TaskName -notmatch $acProtectedSvcPattern
        } | ForEach-Object {
          $taskObj = $_
          $execs = @($taskObj.Actions | ForEach-Object { [string]$_.Execute + ' ' + [string]$_.Arguments }) -join ' '
          if ($execs -and $execs -match $installDirRegex -and $execs -notmatch $acTaskPathPattern) {
            $tid = "TASK|$($taskObj.TaskPath)|$($taskObj.TaskName)"
            if (-not $regSeen.Contains($tid)) {
              [void]$regSeen.Add($tid)
              [void]$regItems.Add([PSCustomObject]@{
                Id = $tid
                Hive = 'TASK'
                PSPath = $taskObj.TaskPath
                DisplayPath = "Task Scheduler -> $($taskObj.TaskPath)$($taskObj.TaskName)"
                ValueName = $taskObj.TaskName
                Kind = 'TASK'
                Reason = 'Orphan Scheduled Task'
                Preview = $execs.Trim()
              })
            }
          }
        }
      }
    }

    [PSCustomObject]@{
      RegistryItems = $regItems.ToArray()
    } | ConvertTo-Json -Depth 4
  `;

  emit('scan', 'info', 'Scanning Windows Registry hives (Uninstall, Software, Run, App Paths, Services)...');
  const regRes = await runPowerShell(script);
  let registryItems = [];
  try {
    if (regRes.stdout) {
      const parsed = parseLastJsonPayload(regRes.stdout, null);
      const rawItems = parsed && typeof parsed === 'object' ? parsed.RegistryItems : null;
      const raw = Array.isArray(rawItems) ? rawItems : (rawItems ? [rawItems] : []);
      registryItems = raw
        .filter(item => item && typeof item.PSPath === 'string' && !isProtectedRegistryPath(item.PSPath))
        .map(item => ({
          id: safeStr(item.Id),
          hive: safeStr(item.Hive, 'HKLM'),
          psPath: safeStr(item.PSPath),
          displayPath: safeStr(item.DisplayPath),
          valueName: safeStr(item.ValueName),
          kind: safeStr(item.Kind, 'KEY'),
          reason: safeStr(item.Reason),
          preview: safeStr(item.Preview),
          checked: true
        }));
    }
  } catch {}

  emit('scan', 'info', `Registry audit finished (${registryItems.length} leftover keys/values found). Scanning file system & shortcuts...`);

  // File & Shortcut Scanner in Node + PowerShell for shortcuts & safe size counting
  const fileItems = [];
  const fileSeen = new Set();

  const addFileItem = async (candidatePath, kind, reason, defaultChecked = true) => {
    const resolved = normalizePathSafe(candidatePath);
    if (!resolved || fileSeen.has(resolved.toLowerCase())) return;
    if (isProtectedPath(resolved)) return;
    let stat = null;
    try {
      stat = await fs.promises.lstat(resolved);
    } catch {
      return;
    }
    fileSeen.add(resolved.toLowerCase());

    let sizeBytes = 0;
    let itemCount = 0;
    try {
      if (stat.isSymbolicLink()) {
        itemCount = 1;
      } else if (stat.isFile()) {
        sizeBytes = stat.size;
        itemCount = 1;
      } else if (stat.isDirectory()) {
        // Bounded async recursive measurement (up to 4000 items so UI/main thread stay responsive)
        const measure = async (dir, depth = 0) => {
          if (depth > 8 || itemCount > 4000) return;
          const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
          for (const ent of entries) {
            if (itemCount > 4000) break;
            if (ent.isSymbolicLink()) continue;
            const full = path.join(dir, ent.name);
            try {
              if (ent.isDirectory()) {
                itemCount++;
                await measure(full, depth + 1);
              } else {
                const st = await fs.promises.lstat(full);
                if (!st.isSymbolicLink()) {
                  sizeBytes += st.size;
                  itemCount++;
                }
              }
            } catch {}
          }
        };
        await measure(resolved, 0);
      }
    } catch {}

    fileItems.push({
      id: `file|${resolved}`,
      path: resolved,
      kind,
      reason,
      sizeBytes,
      sizeMB: Number((sizeBytes / (1024 * 1024)).toFixed(2)),
      itemCount,
      checked: Boolean(defaultChecked)
    });
  };

  // A. Install directory
  if (inferredDir) {
    await addFileItem(inferredDir, 'INSTALL_DIR', 'Residual Program Installation Directory', true);
  }

  // B. AppData (Roaming, Local, LocalLow), Programs, ProgramData, Documents, Dotfiles, Temp
  const localLowDir = process.env.LOCALAPPDATA
    ? path.join(path.dirname(process.env.LOCALAPPDATA), 'LocalLow')
    : '';
  const appDataRoots = [
    { dir: process.env.APPDATA, kind: 'APPDATA', label: 'AppData Roaming Data' },
    { dir: process.env.LOCALAPPDATA, kind: 'LOCALAPPDATA', label: 'Local AppData Cache' },
    { dir: localLowDir, kind: 'LOCALLOW', label: 'AppData LocalLow Data' },
    { dir: process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs') : '', kind: 'INSTALL_DIR', label: 'Per-User Programs Directory' },
    { dir: process.env.ProgramData, kind: 'PROGRAMDATA', label: 'ProgramData Shared Config' }
  ];

  const isSafeLeafName = (seg) =>
    typeof seg === 'string' && seg.trim().length > 0 && seg !== '.' && seg !== '..' && !/[\\/:*?"<>|]/.test(seg);

  for (const root of appDataRoots) {
    if (!root.dir) continue;
    for (const mName of exactNames) {
      if (!isSafeLeafName(mName)) continue;
      await addFileItem(path.join(root.dir, mName), root.kind, root.label, true);
      if (isSafeLeafName(publisher) && publisher !== 'Unknown' && publisher !== mName) {
        await addFileItem(path.join(root.dir, publisher, mName), root.kind, `${publisher} ${root.label}`, true);
      }
    }
  }

  // Moderate + Advanced: User Documents app config folders & user dotfiles (unchecked by default for safety) + Temp folders
  if (mode === 'moderate' || mode === 'advanced') {
    const userProfileDir = process.env.USERPROFILE || os.homedir();
    const documentsDir = userProfileDir ? path.join(userProfileDir, 'Documents') : '';
    if (documentsDir) {
      for (const mName of exactNames) {
        if (!isSafeLeafName(mName) || mName.length < 4) continue;
        await addFileItem(path.join(documentsDir, mName), 'DOCUMENTS', 'Documents App Data Folder (review before deleting)', false);
      }
    }
    if (userProfileDir && cleanName && cleanName.length >= 4 && !/[\s\\/:*?"<>|]/.test(cleanName)) {
      await addFileItem(path.join(userProfileDir, `.${cleanName}`), 'USER_DOTDIR', 'User Profile Config Folder (review before deleting)', false);
      await addFileItem(path.join(userProfileDir, `.${cleanName.toLowerCase()}`), 'USER_DOTDIR', 'User Profile Config Folder (review before deleting)', false);
    }

    const tempDir = process.env.TEMP || os.tmpdir();
    if (tempDir) {
      for (const mName of exactNames) {
        if (!isSafeLeafName(mName)) continue;
        await addFileItem(path.join(tempDir, mName), 'TEMP', 'Residual Installer Temp Folder', true);
      }
    }
  }

  // C. Shortcuts (.lnk) on Desktop & Start Menu pointing to InstallDir or matching AppName
  const scCfgB64 = Buffer.from(JSON.stringify({
    installDir: inferredDir,
    matchNames: exactNames
  }), 'utf8').toString('base64');

  const shortcutScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    $scCfg = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String("${scCfgB64}")) | ConvertFrom-Json
    $installDir = $scCfg.installDir
    $installDirNorm = if ($installDir) { $installDir.TrimEnd('\\', '/') } else { '' }
    $installDirRegex = if ($installDirNorm -and $installDirNorm.Length -ge 12) { '(?i)(?:^|["\\s=;,])' + [regex]::Escape($installDirNorm) + '(?:[\\\\/"]|$|\\s)' } else { '' }
    $matchNames = @($scCfg.matchNames)
    $wsh = New-Object -ComObject WScript.Shell
    $roots = @(
      [Environment]::GetFolderPath('Desktop'),
      [Environment]::GetFolderPath('CommonDesktopDirectory'),
      [Environment]::GetFolderPath('StartMenu'),
      [Environment]::GetFolderPath('CommonStartMenu')
    )
    $hits = @()
    foreach ($r in $roots) {
      if ($r -and (Test-Path $r)) {
        Get-ChildItem -Path $r -Filter *.lnk -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
          try {
            $sc = $wsh.CreateShortcut($_.FullName)
            $t = [string]$sc.TargetPath
            $base = $_.BaseName
            if (
              ($installDirRegex -and $t -match $installDirRegex) -or
              ($matchNames | Where-Object { $base -ieq $_ })
            ) {
              $hits += $_.FullName
            }
          } catch {}
        }
      }
    }
    $hits | ConvertTo-Json
  `;
  const scRes = await runPowerShell(shortcutScript);
  try {
    if (scRes.stdout) {
      const scList = parseLastJsonPayload(scRes.stdout, []);
      const arr = scList ? (Array.isArray(scList) ? scList : [scList]).filter(p => typeof p === 'string' && p.trim()) : [];
      for (const lnkPath of arr) {
        await addFileItem(lnkPath, 'SHORTCUT', 'Orphan Start Menu / Desktop Shortcut', true);
      }
    }
  } catch {}

  // D. Advanced: Prefetch files
  if (mode === 'advanced' && exeHint && exeHint.length >= 4) {
    const prefetchDir = path.join(process.env.SystemRoot || 'C:\\Windows', 'Prefetch');
    try {
      const pfFiles = await fs.promises.readdir(prefetchDir);
      const prefixUpper = exeHint.toUpperCase() + '-';
      for (const pf of pfFiles) {
        if (pf.toUpperCase().startsWith(prefixUpper) && pf.toLowerCase().endsWith('.pf')) {
          await addFileItem(path.join(prefetchDir, pf), 'PREFETCH', 'Windows Prefetch Trace File', true);
        }
      }
    } catch {}
  }

  const verification = await verifyApplicationRemoved(app);
  const totalBytes = fileItems.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);

  emit('scan', 'success', `Leftover scan complete: ${registryItems.length} registry items, ${fileItems.length} files/folders (${(totalBytes / (1024 * 1024)).toFixed(2)} MB).`);

  return {
    verification,
    registryItems,
    fileItems,
    scanMode: mode,
    totalLeftoverMB: Number((totalBytes / (1024 * 1024)).toFixed(2))
  };
}

/**
 * Stage 4 & 5: Purges checked registry entries and leftover files/folders with per-item verification.
 */
async function deleteApplicationLeftovers({ app, registryItems = [], fileItems = [] }, onProgress) {
  const emit = (phase, level, message) => {
    onProgress?.({ phase, level, message, timestamp: new Date().toISOString() });
  };

  let deletedRegistryCount = 0;
  const failedRegistry = [];
  let deletedFileCount = 0;
  let freedBytes = 0;
  const failedFiles = [];

  // 1. Delete selected registry keys/values via PowerShell
  const safeRegTargets = (registryItems || []).filter(item => item && item.psPath && !isProtectedRegistryPath(item.psPath));
  if (safeRegTargets.length > 0) {
    emit('purge', 'info', `Purging ${safeRegTargets.length} selected Windows Registry leftovers...`);
    const regJson = JSON.stringify(safeRegTargets.map(r => ({
      PSPath: r.psPath,
      ValueName: r.valueName || '',
      Kind: r.kind,
      DisplayPath: r.displayPath || r.psPath
    })));
    const regBase64 = Buffer.from(regJson, 'utf8').toString('base64');

    const regScript = `
      $ErrorActionPreference = 'Stop'
      $acProtectedRegPattern = '${anticheatGuard.PS_PROTECTED_REGISTRY_PATTERN}'
      $acProtectedSvcPattern = '${anticheatGuard.PS_PROTECTED_SERVICE_PATTERN}'
      $targets = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String("${regBase64}")) | ConvertFrom-Json
      $results = @()
      foreach ($t in $targets) {
        $ok = $false
        $errMsg = ""
        try {
          if ($t.PSPath -match $acProtectedRegPattern) {
            throw "Refused: protected registry path cannot be deleted."
          }
          if ($t.PSPath -match '\\\\CurrentControlSet\\\\Services\\\\([^\\\\]+)$') {
            $svcName = $Matches[1]
            if ($svcName -match $acProtectedSvcPattern) {
              throw "Refused: protected Windows or anti-cheat service '$svcName' cannot be deleted."
            }
            Stop-Service -Name $svcName -Force -ErrorAction SilentlyContinue
            & '${escapePsSingle(resolveSystemBinary('sc.exe'))}' delete $svcName | Out-Null
          }
          if ($t.Kind -eq 'TASK' -and $t.ValueName) {
            if ($t.PSPath -like '\\Microsoft\\Windows\\*' -or $t.ValueName -match $acProtectedSvcPattern) {
              throw "Refused: protected Windows or security scheduled task cannot be removed."
            }
            if (Get-Command Unregister-ScheduledTask -ErrorAction SilentlyContinue) {
              Unregister-ScheduledTask -TaskName $t.ValueName -TaskPath $(if ($t.PSPath) { $t.PSPath } else { '\\' }) -Confirm:$false -ErrorAction Stop
              $ok = $true
            }
          } elseif ($t.Kind -eq 'VALUE' -and $t.ValueName) {
            if (Test-Path -LiteralPath $t.PSPath) {
              Remove-ItemProperty -LiteralPath $t.PSPath -Name $t.ValueName -Force -ErrorAction Stop
              $ok = $true
            } else {
              $ok = $true
            }
          } elseif ($t.Kind -eq 'KEY') {
            if (Test-Path -LiteralPath $t.PSPath) {
              Remove-Item -LiteralPath $t.PSPath -Recurse -Force -ErrorAction Stop
            }
            $ok = -not (Test-Path -LiteralPath $t.PSPath)
          }
        } catch {
          $errMsg = $_.Exception.Message
        }
        $results += [PSCustomObject]@{
          DisplayPath = $t.DisplayPath
          ValueName = $t.ValueName
          Success = $ok
          Error = $errMsg
        }
      }
      $results | ConvertTo-Json -Depth 3
    `;

    const res = await runPowerShell(regScript);
    try {
      const parsed = parseLastJsonPayload(res.stdout || '[]', []);
      const list = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
      for (const r of list) {
        const label = r.ValueName ? `${r.DisplayPath} -> ${r.ValueName}` : r.DisplayPath;
        if (r.Success) {
          deletedRegistryCount++;
          emit('purge', 'success', `[REGISTRY REMOVED] ${label}`);
        } else {
          failedRegistry.push({ path: label, error: r.Error || 'Access denied (requires Administrator rights).' });
          emit('purge', 'error', `[REGISTRY FAILED] ${label}: ${r.Error || 'Access denied'}`);
        }
      }
    } catch {
      emit('purge', 'error', 'Failed to parse registry cleanup results.');
    }
  }

  // 2. Delete selected files/folders/shortcuts
  const safeFileTargets = (fileItems || []).filter(item => item && item.path && !isProtectedPath(item.path));
  if (safeFileTargets.length > 0) {
    emit('purge', 'info', `Removing ${safeFileTargets.length} selected leftover files, folders, and shortcuts...`);
  }

  for (const item of safeFileTargets) {
    const resolved = normalizePathSafe(item.path);
    if (!resolved || isProtectedPath(resolved)) continue;

    try {
      let st = null;
      try {
        st = await fs.promises.lstat(resolved);
      } catch {
        deletedFileCount++;
        emit('purge', 'success', `[ALREADY GONE] ${resolved}`);
        continue;
      }

      if (st.isSymbolicLink()) {
        // Remove the symlink/junction itself without traversing into its target
        try {
          await fs.promises.unlink(resolved);
        } catch {
          await fs.promises.rmdir(resolved);
        }
      } else if (st.isDirectory()) {
        await fs.promises.rm(resolved, { recursive: true, force: true });
      } else {
        await fs.promises.unlink(resolved);
      }

      const stillExists = await fs.promises.lstat(resolved).then(() => true, () => false);
      if (!stillExists) {
        deletedFileCount++;
        freedBytes += item.sizeBytes || st.size || 0;
        emit('purge', 'success', `[DELETED] ${resolved} (${item.sizeMB || 0} MB)`);
      } else {
        failedFiles.push({ path: resolved, error: 'Directory partially locked or requires elevation.' });
        emit('purge', 'warn', `[PARTIAL] Locked items remain inside: ${resolved}`);
      }
    } catch (e) {
      failedFiles.push({ path: resolved, error: e.message });
      emit('purge', 'error', `[LOCKED / DENIED] ${resolved}: ${e.message}`);
    }
  }

  // 3. Final post-purge verification check
  installedAppsCache.invalidate();
  const verification = await verifyApplicationRemoved(app);
  emit(
    'verify',
    (!verification.registryExists && !verification.installDirExists && failedFiles.length === 0) ? 'success' : 'warn',
    `Final Verification: Registry key ${verification.registryExists ? 'STILL EXISTS' : 'VERIFIED GONE'} | Install folder ${verification.installDirExists ? 'STILL EXISTS' : 'VERIFIED GONE'}`
  );

  return {
    success: failedFiles.length === 0 && failedRegistry.length === 0,
    deletedRegistryCount,
    failedRegistry,
    deletedFileCount,
    freedMB: Number((freedBytes / (1024 * 1024)).toFixed(2)),
    failedFiles,
    verification
  };
}

// Bounded in-memory icon cache keyed by registryPath || packageFullName || name
const MAX_APP_ICON_CACHE = 256;
const appIconCache = new Map();

function setAppIconCache(key, val) {
  if (appIconCache.has(key)) appIconCache.delete(key);
  appIconCache.set(key, val);
  while (appIconCache.size > MAX_APP_ICON_CACHE) {
    const oldestKey = appIconCache.keys().next().value;
    if (oldestKey === undefined) break;
    appIconCache.delete(oldestKey);
  }
}

function getAppCacheKey(app) {
  return app?.registryPath || app?.packageFullName || `${app?.name || ''}|${app?.version || ''}|${app?.scope || ''}`;
}

function isContainedInsideDir(candidatePath, baseDir) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedCand = path.resolve(candidatePath);
  const rel = path.relative(resolvedBase, resolvedCand);
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Resolves a Store (Appx) PNG logo from AppxManifest.xml without spawning PowerShell.
 */
function resolveAppxLogoPath(installLocation) {
  if (!installLocation || !fs.existsSync(installLocation)) return '';
  try {
    const manifestPath = path.join(installLocation, 'AppxManifest.xml');
    if (!fs.existsSync(manifestPath)) return '';
    const xml = fs.readFileSync(manifestPath, 'utf8');

    // Prefer Square44x44Logo (crisp square app list icon) then StoreLogo / Logo
    const candidates = [];
    const sq44Match = xml.match(/Square44x44Logo\s*=\s*"([^"]+)"/i);
    const sq150Match = xml.match(/Square150x150Logo\s*=\s*"([^"]+)"/i);
    const logoMatch = xml.match(/<Logo>\s*([^<]+?)\s*<\/Logo>/i);
    if (sq44Match) candidates.push(sq44Match[1]);
    if (logoMatch) candidates.push(logoMatch[1]);
    if (sq150Match) candidates.push(sq150Match[1]);

    for (const rel of candidates) {
      const cleanRel = rel.replace(/\\/g, path.sep).replace(/\//g, path.sep).trim();
      const absBase = path.resolve(installLocation, cleanRel);
      if (!isContainedInsideDir(absBase, installLocation)) continue;
      if (fs.existsSync(absBase)) return absBase;

      const dir = path.dirname(absBase);
      if (!isContainedInsideDir(dir, installLocation) && path.resolve(dir) !== path.resolve(installLocation)) continue;
      const ext = path.extname(absBase) || '.png';
      const stem = path.basename(absBase, ext).toLowerCase();
      if (!fs.existsSync(dir)) continue;

      const files = fs.readdirSync(dir);
      // Prefer targetsize-48 / targetsize-32 / scale-200 / scale-150 / scale-100 variants (avoid unplated contrast-black if possible)
      const matching = files.filter(f => {
        const low = f.toLowerCase();
        return low.endsWith('.png') && (low.startsWith(stem + '.') || low === stem + '.png');
      });
      if (matching.length > 0) {
        const preferred =
          matching.find(f => /targetsize-(48|40|32)(?!_altform-unplated)|scale-(200|150|125)(?!.*contrast)/i.test(f) && !/contrast-black/i.test(f)) ||
          matching.find(f => !/contrast-black|lightunplated/i.test(f)) ||
          matching[0];
        const finalPath = path.resolve(dir, preferred);
        if (isContainedInsideDir(finalPath, installLocation)) return finalPath;
      }
    }
  } catch {}
  return '';
}

/**
 * Resolves the best Win32 icon source (.ico, .png, or app .exe) for an installed app.
 */
function resolveWin32IconSource(app) {
  const candidates = [];

  if (app?.displayIcon) {
    const cleaned = normalizePathSafe(app.displayIcon.replace(/,-?\d+\s*$/, ''));
    if (cleaned) candidates.push(cleaned);
  }

  // Fallback: look inside inferredInstallDir for a primary .exe or .ico
  const dir = app?.inferredInstallDir || inferInstallDirectory(app);
  if (dir && fs.existsSync(dir)) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const icoFile = entries.find(e => e.isFile() && /\.ico$/i.test(e.name));
      if (icoFile) candidates.push(path.join(dir, icoFile.name));

      const appNameLow = normalizeAppNameForMatch(app?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const exeFiles = entries
        .filter(e => e.isFile() && /\.exe$/i.test(e.name) && !/^(unins\d*|uninstall|uninst|setup|updater|crashpad|elevate)\.exe$/i.test(e.name))
        .map(e => e.name);

      // Prefer exe whose name closely matches app name
      exeFiles.sort((a, b) => {
        const aScore = appNameLow && a.toLowerCase().replace(/[^a-z0-9]/g, '').includes(appNameLow.slice(0, 5)) ? 0 : 1;
        const bScore = appNameLow && b.toLowerCase().replace(/[^a-z0-9]/g, '').includes(appNameLow.slice(0, 5)) ? 0 : 1;
        return aScore - bScore;
      });
      if (exeFiles[0]) candidates.push(path.join(dir, exeFiles[0]));
    } catch {}
  }

  // Last resort: uninstallString exe if not generic Windows msiexec/rundll32
  const parsedCmd = parseCommandString(app?.uninstallString || '');
  if (parsedCmd?.filePath) {
    const base = path.basename(parsedCmd.filePath).toLowerCase();
    if (!['msiexec.exe', 'rundll32.exe', 'cmd.exe', 'powershell.exe'].includes(base)) {
      candidates.push(parsedCmd.filePath);
    }
  }

  for (const c of candidates) {
    const p = normalizePathSafe(c);
    if (!p) continue;
    const base = path.basename(p).toLowerCase();
    if (['msiexec.exe', 'rundll32.exe', 'cmd.exe', 'powershell.exe'].includes(base)) continue;
    if (fs.existsSync(p)) return p;
  }
  return '';
}

/**
 * Extracts crisp base64 data URL icons for a list of installed apps using Electron native shell icon / Store manifests.
 */
async function getApplicationIcons(apps = []) {
  if (!Array.isArray(apps) || apps.length === 0) return {};
  let electronApp = null;
  let electronNativeImage = null;
  try {
    const electronMod = require('electron');
    electronApp = electronMod?.app || null;
    electronNativeImage = electronMod?.nativeImage || null;
  } catch {}

  const result = {};

  for (const appObj of apps) {
    if (!appObj || typeof appObj !== 'object') continue;
    const key = getAppCacheKey(appObj);
    if (!key || key === '||') continue;

    if (appIconCache.has(key)) {
      const cached = appIconCache.get(key);
      if (cached) result[key] = cached;
      continue;
    }

    let dataUrl = '';
    try {
      if (appObj?.sourceType === 'appx') {
        const logoPath = resolveAppxLogoPath(appObj.installLocation);
        if (logoPath && fs.existsSync(logoPath)) {
          if (electronNativeImage) {
            const img = electronNativeImage.createFromPath(logoPath);
            if (!img.isEmpty()) {
              dataUrl = img.resize({ width: 48, height: 48 }).toDataURL();
            }
          }
          if (!dataUrl && /\.png$/i.test(logoPath)) {
            const buf = fs.readFileSync(logoPath);
            dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
          }
        }
      } else {
        const srcPath = resolveWin32IconSource(appObj);
        if (srcPath) {
          if (/\.png$/i.test(srcPath)) {
            const buf = fs.readFileSync(srcPath);
            dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
          } else if (/\.ico$/i.test(srcPath) && electronNativeImage) {
            const img = electronNativeImage.createFromPath(srcPath);
            if (!img.isEmpty()) {
              dataUrl = img.toDataURL();
            }
          }
          if (!dataUrl && electronApp?.getFileIcon) {
            const nativeIcon = await electronApp.getFileIcon(srcPath, { size: 'normal' });
            if (nativeIcon && !nativeIcon.isEmpty()) {
              dataUrl = nativeIcon.toDataURL();
            }
          }
        }
      }
    } catch {}

    setAppIconCache(key, dataUrl || null);
    if (dataUrl) result[key] = dataUrl;
  }

  return result;
}

/**
 * Backward-compatible direct wrapper if called programmatically.
 */
async function uninstallApplication(appName, uninstallString) {
  if (
    (appName && anticheatGuard.isProtectedProcessName(appName)) ||
    (uninstallString && anticheatGuard.isProtectedPath(uninstallString) && !/msiexec\.exe/i.test(String(uninstallString)))
  ) {
    return {
      success: false,
      blocked: true,
      appName,
      exitCode: 1,
      error: `Refused: "${appName || uninstallString}" is protected by the anti-cheat / OS core safety policy.`
    };
  }
  installedAppsCache.invalidate();
  const res = await runNativeUninstaller({ name: appName, uninstallString }, {});
  installedAppsCache.invalidate();
  return {
    success: res.success,
    blocked: Boolean(res.blocked),
    appName,
    exitCode: res.exitCode,
    verification: res.verification,
    ...(res.error ? { error: res.error } : {})
  };
}

module.exports = {
  getInstalledApplications,
  getApplicationIcons,
  inspectApplicationPreUninstall,
  closeApplicationProcesses,
  runNativeUninstaller,
  skipWaitingNativeUninstaller,
  scanApplicationLeftovers,
  deleteApplicationLeftovers,
  verifyApplicationRemoved,
  uninstallApplication,
  isProtectedPath,
  isProtectedRegistryPath
};
