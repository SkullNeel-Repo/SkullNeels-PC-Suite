const { execFile } = require('child_process');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { runPowerShell, createTtlCache, checkIsAdmin, safeStr, safeStrArray, escapePsSingle, isValidHostOrIp, classifyIpScope } = require('./system-info');
const { resolveSystemBinary, parseLastJsonPayload } = require('./engine-utils');
const {
  isProtectedProcessName,
  isProtectedPath,
  PS_PROTECTED_PROCESS_PATTERN,
  PS_PROTECTED_PATH_PATTERN
} = require('./anticheat-guard');

// In-memory LRU cache of Authenticode signature & SHA-256 metadata keyed by lowercase path|size|mtimeMs
const MAX_FILE_TRUST_CACHE = 512;
const fileTrustCache = new Map();
const bgTrustQueued = new Set();

function getFileTrustCacheKey(filePath, sizeOverride, mtimeMsOverride) {
  const pKey = normalizePathKey(filePath);
  if (!pKey) return '';
  if (typeof sizeOverride === 'number' && Number.isFinite(sizeOverride) && typeof mtimeMsOverride === 'number' && Number.isFinite(mtimeMsOverride)) {
    return `${pKey}|${sizeOverride}|${Math.floor(mtimeMsOverride)}`;
  }
  try {
    const st = fs.statSync(filePath);
    if (st && st.isFile()) {
      return `${pKey}|${st.size}|${Math.floor(st.mtimeMs)}`;
    }
  } catch {}
  return pKey;
}

function getFileTrustCache(key) {
  if (!key || !fileTrustCache.has(key)) return undefined;
  const val = fileTrustCache.get(key);
  fileTrustCache.delete(key);
  fileTrustCache.set(key, val);
  return val;
}

function setFileTrustCache(key, value) {
  if (!key) return;
  if (fileTrustCache.has(key)) fileTrustCache.delete(key);
  fileTrustCache.set(key, value);
  while (fileTrustCache.size > MAX_FILE_TRUST_CACHE) {
    const oldestKey = fileTrustCache.keys().next().value;
    fileTrustCache.delete(oldestKey);
  }
}
const policyMemoryCache = new Map();
const adaptersCache = createTtlCache(15000);
const publicIpCache = createTtlCache(60000);
const rawSocketsEstCache = createTtlCache(2500);
const rawSocketsAllCache = createTtlCache(2500);

function invalidateAdaptersCache() {
  adaptersCache.invalidate();
  publicIpCache.invalidate();
}

function invalidateSocketsCache() {
  rawSocketsEstCache.invalidate();
  rawSocketsAllCache.invalidate();
}

function resolvePolicyFilePath(userDataPath) {
  const baseDir = userDataPath || path.join(process.env.LOCALAPPDATA || process.env.APPDATA || os.tmpdir(), 'PCCleanerSuite');
  try {
    if (!fs.existsSync(baseDir)) fs.mkdirSync(baseDir, { recursive: true });
  } catch {}
  return path.join(baseDir, 'network_security_policy.json');
}

function loadNetworkPolicy(userDataPath) {
  const file = resolvePolicyFilePath(userDataPath);
  if (policyMemoryCache.has(file)) {
    const cached = policyMemoryCache.get(file);
    return {
      blocked: [...cached.blocked],
      trustedFalsePositives: [...cached.trustedFalsePositives]
    };
  }
  let loaded = { blocked: [], trustedFalsePositives: [] };
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      loaded = {
        blocked: Array.isArray(parsed?.blocked) ? parsed.blocked.filter(b => b && typeof b === 'object') : [],
        trustedFalsePositives: Array.isArray(parsed?.trustedFalsePositives) ? parsed.trustedFalsePositives.filter(t => t && typeof t === 'object') : []
      };
    }
  } catch {}
  policyMemoryCache.set(file, loaded);
  return {
    blocked: [...loaded.blocked],
    trustedFalsePositives: [...loaded.trustedFalsePositives]
  };
}

function saveNetworkPolicy(policy, userDataPath) {
  const file = resolvePolicyFilePath(userDataPath);
  const safePolicy = {
    blocked: Array.isArray(policy?.blocked) ? policy.blocked : [],
    trustedFalsePositives: Array.isArray(policy?.trustedFalsePositives) ? policy.trustedFalsePositives : []
  };
  policyMemoryCache.set(file, safePolicy);
  invalidateSocketsCache();
  try {
    fs.writeFileSync(file, JSON.stringify(safePolicy, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function hasBlockedRules(userDataPath) {
  const policy = loadNetworkPolicy(userDataPath);
  return Array.isArray(policy.blocked) && policy.blocked.length > 0;
}

function normalizeProcKey(name) {
  return safeStr(name, '').trim().toLowerCase().replace(/\.exe$/i, '');
}

function normalizePathKey(p) {
  const raw = safeStr(p, '').trim().replace(/^"+|"+$/g, '');
  if (!raw) return '';
  const normalized = (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith('\\\\') || raw.includes('\\'))
    ? path.win32.normalize(raw.replace(/\//g, '\\'))
    : path.posix.normalize(raw);
  return normalized.replace(/[\\/]+$/, '').toLowerCase();
}

function isPrivateOrLoopbackIp(ip) {
  const s = safeStr(ip, '').trim().toLowerCase();
  if (!s || s === '0.0.0.0' || s === '::' || s === '*') return true;
  const scope = classifyIpScope(s);
  if (!scope.isValid) return false;
  return !scope.isPublic;
}

const WIN_ROOT_LOWER = (process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows').toLowerCase().replace(/\\+$/, '');
const PROG_DATA_LOWER = (process.env.ProgramData || 'C:\\ProgramData').toLowerCase().replace(/\\+$/, '');
const PROG_FILES_LOWER = (process.env.ProgramFiles || 'C:\\Program Files').toLowerCase().replace(/\\+$/, '');
const PROG_FILES_X86_LOWER = (process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)').toLowerCase().replace(/\\+$/, '');

function isWindowsCoreDirectory(procPath) {
  const p = normalizePathKey(procPath);
  if (!p) return false;
  return (
    p.startsWith(`${WIN_ROOT_LOWER}\\system32\\`) ||
    p.startsWith(`${WIN_ROOT_LOWER}\\syswow64\\`) ||
    p.startsWith(`${WIN_ROOT_LOWER}\\winsxs\\`) ||
    p === `${WIN_ROOT_LOWER}\\explorer.exe` ||
    p.startsWith(`${PROG_DATA_LOWER}\\microsoft\\windows defender\\`) ||
    p.startsWith(`${PROG_FILES_LOWER}\\windows defender\\`)
  );
}

const MASQUERADE_CORE_NAMES = new Set([
  'svchost', 'lsass', 'lsaiso', 'csrss', 'services', 'wininit', 'smss',
  'winlogon', 'explorer', 'dwm', 'taskhostw', 'conhost', 'msmpeng',
  'nissrv', 'spoolsv', 'rundll32', 'regsvr32'
]);

const MANDATORY_PROCESSES = new Set([
  'system', 'idle', 'registry', 'memory compression', 'ntoskrnl',
  'svchost', 'lsass', 'lsaiso', 'csrss', 'services', 'wininit', 'smss',
  'winlogon', 'dwm', 'explorer', 'taskhostw', 'sihost', 'ctfmon',
  'fontdrvhost', 'runtimebroker', 'dashost', 'wmiprvse', 'alg', 'wlanext',
  'audiodg', 'msmpeng', 'nissrv', 'securityhealthservice',
  'securityhealthsystray', 'smartscreen', 'electron', "skullneel's pc suite",
  'skullneels pc suite'
]);

function isAntiCheatProtected(procKey, pathKey, signerStatus = '') {
  if (signerStatus === 'HashMismatch' || signerStatus === 'NotTrusted') return false;
  const cleanName = normalizeProcKey(procKey);
  const cleanPath = normalizePathKey(pathKey);
  if (!cleanName && !cleanPath) return false;
  if (cleanPath && isProtectedPath(cleanPath)) return true;
  if (cleanName && isProtectedProcessName(cleanName)) {
    const isUntrustedStaging = Boolean(cleanPath) && /\\(temp|users\\public|\$recycle\.bin|downloads)\\|\\appdata\\local\\temp\\/.test(cleanPath);
    if (!isUntrustedStaging || !signerStatus || signerStatus === 'Valid' || signerStatus === 'WindowsCore') {
      return true;
    }
  }
  return false;
}

const NEEDED_PROCESSES = new Set([
  'chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc', 'waterfox',
  'code', 'cursor', 'antigravity', 'language_server', 'devenv', 'idea64', 'pycharm64',
  'node', 'python', 'python3', 'git', 'ssh', 'wt', 'windowsterminal', 'docker',
  'com.docker.backend', 'wsl', 'wslservice', 'vmmem', 'vmmemwsl',
  'steam', 'steamwebhelper', 'epicgameslauncher', 'riotclientservices', 'riotclientux',
  'leagueclient', 'valorant', 'battle.net', 'eadesktop', 'upc', 'gog', 'galaxyclient',
  'discord', 'slack', 'teams', 'ms-teams', 'zoom', 'whatsapp', 'telegram',
  'spotify', 'vlc', 'obs64', 'nvdisplay.container', 'rtkauduservice64', 'amdrsserv',
  'vgc', 'vgtray', 'faceit', 'faceitclient', 'faceitservice', 'easyanticheat',
  'easyanticheat_eos', 'beservice', 'cs2', 'valorant-win64-shipping', 'r5apex',
  'overwolf', 'rtss', 'rtsshooksloader64', 'msiafterburner',
  'lghub', 'startmenuexperiencehost', 'searchhost', 'searchindexer',
  'applicationframehost', 'shellexperiencehost', 'onedrive', 'spoolsv', 'taskmgr',
  'officeclicktorun'
]);

const USELESS_PROCESSES = new Set([
  'diagtrack', 'compattelrunner', 'devicecensus', 'waasmedicagent', 'usoclient',
  'musnotification', 'musnotifyicon', 'gamebar', 'gamebarpresencewriter',
  'gamebarftserver', 'phoneexperiencehost',
  'yourphone', 'widgets', 'widgetservice', 'cortana', 'feedbackhub', 'pilothub',
  'bingwallpaper', 'wermgr', 'werfault', 'mapsbroker', 'wmiapsrv', 'hxtsr',
  'googleupdate', 'googlecrashhandler', 'googlecrashhandler64', 'microsoftedgeupdate',
  'nvtelemetrycontainer', 'nvbackend', 'adobeupdateservice', 'adobegcclient',
  'agmservice', 'agsservice', 'acrotray', 'jusched', 'onedrivestandaloneupdater',
  'dropboxupdate', 'braveupdate', 'operaautoupdate', 'ccleaner', 'ccleaner64'
]);

const USELESS_REGEX = /^(google|edge|microsoftedge|adobe|dropbox|opera|brave|nv|asus|armoury|razer).*?(update|updater|telemetry|crashhandler|gcclient)$|(telemetry|crashhandler|feedbackhub)/i;
const KNOWN_MALWARE_NAME_REGEX = /^(xmrig|minerd|cpuminer|cgminer|bfgminer|phoenixminer|nanominer|nbminer|lolminer|gminer|njrat|darkcomet|asyncrat|remcos|quasar|cobaltstrike)/i;
const HIGH_RISK_PORTS = new Set([4444, 5555, 1337, 31337, 6666, 6667, 6697, 9001, 9050, 3333, 14444, 45560]);

function extractSignerCN(subject) {
  const s = safeStr(subject, '');
  if (!s) return '';
  const m = s.match(/CN="([^"]+)"|CN=([^,]+)/i);
  return m ? (m[1] || m[2] || '').trim() : s;
}

/**
 * Classifies a socket process into:
 * - mandatory ("MANDATORILY REQUIRED")
 * - needed ("NEEDED")
 * - useless ("USELESS")
 * - malicious ("HARMFUL / SUSPICIOUS" or "BLOCKED / PREVENTED")
 */
function classifySocketProcess(conn, policy = { blocked: [], trustedFalsePositives: [] }, trustInfo = {}) {
  if (!conn || typeof conn !== 'object') conn = {};
  if (!policy || typeof policy !== 'object') policy = { blocked: [], trustedFalsePositives: [] };
  if (!trustInfo || typeof trustInfo !== 'object') trustInfo = {};
  const pid = Number(conn.pid ?? conn.PID ?? conn.OwningProcess) || 0;
  const processName = safeStr(conn.processName ?? conn.ProcessName, pid <= 4 ? 'System' : 'Unknown');
  const procKey = normalizeProcKey(processName);
  const processPath = safeStr(conn.processPath ?? conn.ProcessPath, '');
  const pathKey = normalizePathKey(processPath);
  const commandLine = safeStr(conn.commandLine ?? conn.CommandLine ?? trustInfo.commandLine, '');
  const company = safeStr(conn.company ?? conn.Company ?? trustInfo.company, '');
  const description = safeStr(conn.description ?? conn.Description ?? trustInfo.description, '');
  const sha256 = safeStr(conn.sha256 ?? trustInfo.sha256, '').toLowerCase();
  const isWinCore = isWindowsCoreDirectory(processPath);
  const signerStatus = safeStr(trustInfo.sigStatus ?? conn.signerStatus, isWinCore ? 'WindowsCore' : 'Unknown');
  const signerName = safeStr(extractSignerCN(trustInfo.signerSubject) || company || conn.signerName, '');
  const remoteAddress = safeStr(conn.remoteAddress ?? conn.RemoteAddress, '');
  const remotePort = Number(conn.remotePort ?? conn.RemotePort) || 0;
  const state = safeStr(conn.state ?? conn.State, 'Unknown');
  const isLoopback = Boolean(conn.isLoopback ?? conn.IsLoopback) || isPrivateOrLoopbackIp(remoteAddress);

  const blockedList = Array.isArray(policy?.blocked) ? policy.blocked.filter(b => b && typeof b === 'object') : [];
  const trustedList = Array.isArray(policy?.trustedFalsePositives) ? policy.trustedFalsePositives.filter(t => t && typeof t === 'object') : [];

  const matchedBlocked = blockedList.find(b =>
    (b.processPath && pathKey && normalizePathKey(b.processPath) === pathKey) ||
    (typeof b.sha256 === 'string' && b.sha256 && sha256 && b.sha256.toLowerCase() === sha256) ||
    (!pathKey && b.processName && normalizeProcKey(b.processName) === procKey)
  );

  const matchedTrustedFp = trustedList.find(t =>
    (typeof t.sha256 === 'string' && t.sha256 && sha256 && t.sha256.toLowerCase() === sha256) ||
    (t.processPath && pathKey && normalizePathKey(t.processPath) === pathKey) ||
    (!pathKey && t.processName && normalizeProcKey(t.processName) === procKey)
  );

  const isAntiCheat = isAntiCheatProtected(procKey, pathKey, signerStatus);
  const isCoreProtected = pid <= 4 || isAntiCheat || (MANDATORY_PROCESSES.has(procKey) && (!pathKey || isWinCore || procKey === 'electron' || procKey.includes('skullneel')));

  if (matchedBlocked) {
    return {
      riskCategory: 'malicious',
      classificationLabel: 'BLOCKED / HARMFUL',
      classificationReason: matchedBlocked.reason || 'Quarantined & blocked by SkullNeel Prevention Policy.',
      recommendedAction: 'RE-ENABLE IF FALSE POSITIVE',
      threatScore: 100,
      threatReasons: [matchedBlocked.reason || 'Listed on active Quarantine Blocklist.'],
      isBlocked: true,
      blockId: matchedBlocked.id,
      isFalsePositiveTrusted: false,
      isCoreProtected: false,
      signerStatus,
      signerName,
      company,
      description,
      sha256,
      allowTerminate: pid > 4,
      allowBlock: false
    };
  }

  // Threat heuristics
  const threatReasons = [];
  let threatScore = 0;

  if (MASQUERADE_CORE_NAMES.has(procKey) && pathKey && !pathKey.startsWith(`${WIN_ROOT_LOWER}\\`) && !pathKey.startsWith(`${PROG_FILES_LOWER}\\windows defender\\`) && !pathKey.startsWith(`${PROG_DATA_LOWER}\\microsoft\\windows defender\\`)) {
    threatScore += 95;
    threatReasons.push(`System binary name "${processName}" running outside Windows OS directory (${processPath}) — classic process masquerading.`);
  }

  if (signerStatus === 'HashMismatch' || signerStatus === 'NotTrusted') {
    threatScore += 85;
    threatReasons.push(`Digital Authenticode signature failed verification (${signerStatus}).`);
  }

  if (KNOWN_MALWARE_NAME_REGEX.test(procKey)) {
    threatScore += 95;
    threatReasons.push('Executable name matches known crypto-miner or remote-access trojan (RAT) pattern.');
  }

  const isStagingTemp = /\\(temp|users\\public|\$recycle\.bin)\\|\\appdata\\local\\temp\\/.test(pathKey);
  const isDownloads = /\\downloads\\/.test(pathKey);
  if (isStagingTemp && signerStatus !== 'Valid' && signerStatus !== 'WindowsCore') {
    threatScore += 75;
    threatReasons.push('Unsigned executable operating from a temporary/public staging folder.');
  } else if (isDownloads && signerStatus !== 'Valid' && !isLoopback) {
    threatScore += 60;
    threatReasons.push('Unsigned binary executed directly from Downloads with an external network socket.');
  }

  if (remotePort > 0 && HIGH_RISK_PORTS.has(remotePort) && !isLoopback && state.toLowerCase() !== 'listen') {
    threatScore += 65;
    threatReasons.push(`Outbound connection to high-risk port ${remotePort} (often used by C2 backdoors, Tor, IRC botnets, or Stratum miners).`);
  }

  if (
    commandLine &&
    /(-enc\s|-encodedcommand\s|downloadstring\(|downloadfile\(|frombase64string|invoke-expression|\biex\b|mshta\s+https?:|certutil.*-urlcache)/i.test(commandLine)
  ) {
    threatScore += 80;
    threatReasons.push('Obfuscated or remote payload download command-line flags detected.');
  }

  if (threatScore >= 55 && !matchedTrustedFp) {
    return {
      riskCategory: 'malicious',
      classificationLabel: 'HARMFUL / SUSPICIOUS',
      classificationReason: threatReasons.join(' • '),
      recommendedAction: 'TERMINATE & BLOCK',
      threatScore: Math.min(100, threatScore),
      threatReasons,
      isBlocked: false,
      blockId: '',
      isFalsePositiveTrusted: false,
      isCoreProtected: false,
      signerStatus,
      signerName,
      company,
      description,
      sha256,
      allowTerminate: pid > 4,
      allowBlock: pid > 4
    };
  }

  if (matchedTrustedFp) {
    return {
      riskCategory: 'needed',
      classificationLabel: 'NEEDED',
      classificationReason: `Marked safe by user (False Positive override${threatReasons.length ? `; bypassed: ${threatReasons[0]}` : ''}).`,
      recommendedAction: 'KEEP RUNNING',
      threatScore: 0,
      threatReasons: [],
      isBlocked: false,
      blockId: '',
      isFalsePositiveTrusted: true,
      trustedFpId: matchedTrustedFp.id,
      isCoreProtected: false,
      signerStatus,
      signerName,
      company,
      description,
      sha256,
      allowTerminate: pid > 4,
      allowBlock: pid > 4
    };
  }

  if (isCoreProtected) {
    return {
      riskCategory: 'mandatory',
      classificationLabel: 'MANDATORILY REQUIRED',
      classificationReason: isAntiCheat
        ? `Protected competitive anti-cheat component (${description || processName}) — shielded from termination or blocking to prevent game disconnects or tamper flags.`
        : (pid <= 4
          ? 'Windows Kernel / Core System socket (PID <= 4) — required for OS networking and stability.'
          : `Core Windows system, network, or security service (${description || processName}). Terminating may drop connectivity or destabilize Windows.`),
      recommendedAction: 'DO NOT TERMINATE',
      threatScore: 0,
      threatReasons: [],
      isBlocked: false,
      blockId: '',
      isFalsePositiveTrusted: false,
      isCoreProtected: true,
      signerStatus,
      signerName: signerName || 'Microsoft Windows',
      company: company || 'Microsoft Corporation',
      description,
      sha256,
      allowTerminate: false,
      allowBlock: false
    };
  }

  if (USELESS_PROCESSES.has(procKey) || USELESS_REGEX.test(procKey)) {
    return {
      riskCategory: 'useless',
      classificationLabel: 'USELESS',
      classificationReason: `Non-essential background telemetry, updater, crash reporter, or Windows bloatware (${description || processName}).`,
      recommendedAction: 'SAFE TO TERMINATE',
      threatScore: 0,
      threatReasons: [],
      isBlocked: false,
      blockId: '',
      isFalsePositiveTrusted: false,
      isCoreProtected: false,
      signerStatus,
      signerName,
      company,
      description,
      sha256,
      allowTerminate: pid > 4,
      allowBlock: pid > 4
    };
  }

  const isTrustedInstallDir =
    pathKey.startsWith(`${PROG_FILES_LOWER}\\`) ||
    pathKey.startsWith(`${PROG_FILES_X86_LOWER}\\`) ||
    pathKey.startsWith(`${WIN_ROOT_LOWER}\\systemapps\\`) ||
    pathKey.startsWith(`${WIN_ROOT_LOWER}\\immersivecontrolpanel\\`) ||
    /\\appdata\\local\\programs\\/.test(pathKey);

  if (NEEDED_PROCESSES.has(procKey) || signerStatus === 'Valid' || isTrustedInstallDir || Boolean(company) || !pathKey) {
    const note = !pathKey
      ? 'Protected background/service process (relaunch as Admin to inspect disk path & publisher).'
      : `${description || processName}${signerName ? ` — Signed/Verified (${signerName})` : ' — Installed application'}.`;
    return {
      riskCategory: 'needed',
      classificationLabel: 'NEEDED',
      classificationReason: note,
      recommendedAction: 'KEEP RUNNING',
      threatScore: 0,
      threatReasons: [],
      isBlocked: false,
      blockId: '',
      isFalsePositiveTrusted: false,
      isCoreProtected: false,
      signerStatus,
      signerName,
      company,
      description,
      sha256,
      allowTerminate: pid > 4,
      allowBlock: pid > 4
    };
  }

  if (String(state).toLowerCase() === 'closewait') {
    return {
      riskCategory: 'useless',
      classificationLabel: 'USELESS',
      classificationReason: 'Orphaned CLOSE_WAIT socket held open by unverified background helper.',
      recommendedAction: 'SAFE TO TERMINATE',
      threatScore: 15,
      threatReasons: [],
      isBlocked: false,
      blockId: '',
      isFalsePositiveTrusted: false,
      isCoreProtected: false,
      signerStatus,
      signerName,
      company,
      description,
      sha256,
      allowTerminate: pid > 4,
      allowBlock: pid > 4
    };
  }

  if (/\\appdata\\/.test(pathKey) && signerStatus !== 'Valid') {
    return {
      riskCategory: 'useless',
      classificationLabel: 'USELESS',
      classificationReason: `Unverified unsigned AppData background helper (${processName}) without publisher metadata.`,
      recommendedAction: 'SAFE TO TERMINATE',
      threatScore: 20,
      threatReasons: [],
      isBlocked: false,
      blockId: '',
      isFalsePositiveTrusted: false,
      isCoreProtected: false,
      signerStatus,
      signerName,
      company,
      description,
      sha256,
      allowTerminate: pid > 4,
      allowBlock: pid > 4
    };
  }

  return {
    riskCategory: 'needed',
    classificationLabel: 'NEEDED',
    classificationReason: `User software (${description || processName}) — keep running if actively in use, or terminate if unwanted.`,
    recommendedAction: 'KEEP RUNNING',
    threatScore: 0,
    threatReasons: [],
    isBlocked: false,
    blockId: '',
    isFalsePositiveTrusted: false,
    isCoreProtected: false,
    signerStatus,
    signerName,
    company,
    description,
    sha256,
    allowTerminate: pid > 4,
    allowBlock: pid > 4
  };
}

function isTrustedInstallDir(procPath) {
  const pathKey = normalizePathKey(procPath);
  if (!pathKey) return false;
  return (
    pathKey.startsWith(`${PROG_FILES_LOWER}\\`) ||
    pathKey.startsWith(`${PROG_FILES_X86_LOWER}\\`) ||
    pathKey.startsWith(`${WIN_ROOT_LOWER}\\systemapps\\`) ||
    pathKey.startsWith(`${WIN_ROOT_LOWER}\\immersivecontrolpanel\\`) ||
    /\\appdata\\local\\programs\\/.test(pathKey)
  );
}

async function runTrustInspectBatch(paths) {
  if (!Array.isArray(paths) || paths.length === 0) return;
  const escapedList = paths.map(p => `'${escapePsSingle(p)}'`).join(', ');
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $paths = @(${escapedList})
    $epoch = [datetime]'1970-01-01T00:00:00Z'
    $out = @()
    foreach ($p in $paths) {
      if (Test-Path -LiteralPath $p) {
        $sig = Get-AuthenticodeSignature -LiteralPath $p
        $fi = Get-Item -LiteralPath $p
        $len = if ($fi) { [int64]$fi.Length } else { 0 }
        $mtimeMs = if ($fi) { [int64][Math]::Floor(($fi.LastWriteTimeUtc - $epoch).TotalMilliseconds) } else { 0 }
        $hash = if ($len -gt 0 -and $len -le 8388608) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash } else { "" }
        $vi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($p)
        $out += [PSCustomObject]@{
          Path = $p
          Size = $len
          MtimeMs = $mtimeMs
          SigStatus = "$($sig.Status)"
          SignerSubject = if ($sig.SignerCertificate) { "$($sig.SignerCertificate.Subject)" } else { "" }
          Hash = "$hash"
          Company = "$($vi.CompanyName)"
          Description = "$($vi.FileDescription)"
        }
      }
    }
    $out | ConvertTo-Json -Compress -Depth 2
  `;

  const res = await runPowerShell(script, { timeoutMs: 8000 });
  if (!res.stdout) return;
  try {
    const raw = parseLastJsonPayload(res.stdout, null);
    if (!raw) return;
    const list = Array.isArray(raw) ? raw : [raw];
    for (const item of list) {
      const itemPath = safeStr(item?.Path, '');
      const cacheKey = getFileTrustCacheKey(itemPath, Number(item?.Size), Number(item?.MtimeMs));
      if (!cacheKey) continue;
      setFileTrustCache(cacheKey, {
        sigStatus: safeStr(item.SigStatus, 'Unknown'),
        signerSubject: safeStr(item.SignerSubject, ''),
        sha256: safeStr(item.Hash, '').toLowerCase(),
        company: safeStr(item.Company, ''),
        description: safeStr(item.Description, '')
      });
    }
  } catch {}
}

/**
 * Inspects Authenticode signature + SHA-256 hash once per unique non-System32 executable path (keyed by path|size|mtimeMs) and caches results.
 * Untrusted/AppData/Temp binaries are checked synchronously; standard Program Files installs populate in background.
 */
async function inspectUncachedPaths(paths) {
  const uniquePaths = Array.from(new Set(
    (paths || [])
      .map(p => safeStr(p, '').trim())
      .filter(p => p && !isWindowsCoreDirectory(p) && !getFileTrustCache(getFileTrustCacheKey(p)))
  )).slice(0, 25);

  if (uniquePaths.length === 0) return;

  const untrustedPaths = uniquePaths.filter(p => !isTrustedInstallDir(p));
  const trustedPaths = uniquePaths.filter(p => {
    if (!isTrustedInstallDir(p)) return false;
    const key = getFileTrustCacheKey(p);
    return key && !bgTrustQueued.has(key);
  });

  if (trustedPaths.length > 0) {
    const toQueue = trustedPaths.slice(0, 16);
    const queuedKeys = toQueue.map(p => getFileTrustCacheKey(p)).filter(Boolean);
    for (const key of queuedKeys) bgTrustQueued.add(key);
    setTimeout(() => {
      runTrustInspectBatch(toQueue)
        .catch(() => {})
        .finally(() => {
          for (const key of queuedKeys) bgTrustQueued.delete(key);
        });
    }, 50).unref?.();
  }

  if (untrustedPaths.length > 0) {
    await runTrustInspectBatch(untrustedPaths);
  }
}

/**
 * Runs a System32 network binary directly via execFile (zero cmd.exe shell invocation).
 */
function runSystemCommand(binary, args = [], timeoutMs = 20000) {
  const displayCommand = [binary, ...args].join(' ');
  const resolvedBin = resolveSystemBinary(binary);
  return new Promise((resolve) => {
    execFile(resolvedBin, args, { maxBuffer: 10 * 1024 * 1024, windowsHide: true, timeout: timeoutMs }, (err, stdout, stderr) => {
      resolve({
        command: displayCommand,
        stdout: stdout ? stdout.trim() : '',
        stderr: stderr ? stderr.trim() : '',
        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        success: !err || err.code === 0
      });
    });
  });
}

/**
 * 1. Flush DNS Resolver Cache
 * Purges outdated or corrupt DNS lookup records.
 */
async function flushDnsCache() {
  const res = await runSystemCommand('ipconfig.exe', ['/flushdns']);
  return {
    ...res,
    title: 'Flush DNS Resolver Cache',
    details: 'Successfully cleared DNS Resolver Cache.'
  };
}

/**
 * 2. Release & Renew IP Address
 * Releases current DHCP lease and negotiates fresh IP from the router.
 */
async function releaseAndRenewIp() {
  const rel = await runSystemCommand('ipconfig.exe', ['/release']);
  const ren = await runSystemCommand('ipconfig.exe', ['/renew']);
  invalidateAdaptersCache();
  const success = rel.success && ren.success;
  return {
    command: 'ipconfig /release && ipconfig /renew',
    stdout: [rel.stdout, ren.stdout].filter(Boolean).join('\n'),
    stderr: [rel.stderr, ren.stderr].filter(Boolean).join('\n'),
    code: success ? 0 : (ren.code || rel.code || 1),
    success,
    title: 'Release & Renew IP Address',
    details: success ? 'IP address released and renewed from DHCP router.' : 'Failed or needs Administrator rights.'
  };
}

/**
 * 3. Reset Winsock Catalog
 * Restores Windows network socket API to clean defaults.
 */
async function resetWinsock() {
  const res = await runSystemCommand('netsh.exe', ['winsock', 'reset']);
  return {
    ...res,
    title: 'Reset Winsock Catalog',
    details: res.success ? 'Winsock catalog reset successfully. A restart is recommended.' : 'Requires Administrator privileges.'
  };
}

/**
 * 4. Reset TCP/IP Protocol Stack
 * Re-writes core TCP/IP stack registry keys to resolve Internet failure.
 */
async function resetTcpIp() {
  const res = await runSystemCommand('netsh.exe', ['int', 'ip', 'reset']);
  return {
    ...res,
    title: 'Reset TCP/IP Protocol Stack',
    details: res.success ? 'TCP/IP stack reset successfully. A system reboot may be required.' : 'Requires Administrator privileges.'
  };
}

/**
 * 5. Clear ARP Address Cache
 * Purges local ARP gateway table to eliminate subnet routing conflicts.
 */
async function clearArpCache() {
  const res1 = await runSystemCommand('netsh.exe', ['interface', 'ip', 'delete', 'arpcache']);
  const res2 = await runSystemCommand('arp.exe', ['-d', '*']);
  const combinedOut = [res1.stdout, res2.stdout].filter(Boolean).join('\n');
  const combinedErr = [res1.stderr, res2.stderr].filter(Boolean).join('\n');
  return {
    command: 'netsh interface ip delete arpcache',
    stdout: combinedOut || 'ARP cache cleared.',
    stderr: combinedErr,
    code: res1.code,
    success: res1.success || res2.success,
    title: 'Clear ARP Address Cache',
    details: 'ARP address cache table flushed.'
  };
}

/**
 * Additional Network Troubleshooter: Reset Windows Firewall Rules
 */
async function resetFirewall() {
  const res = await runSystemCommand('netsh.exe', ['advfirewall', 'reset']);
  return {
    ...res,
    title: 'Reset Windows Firewall',
    details: res.success ? 'Windows Firewall restored to default rules.' : 'Requires Administrator privileges.'
  };
}

/**
 * Additional Network Troubleshooter: Restart specific network adapter
 */
async function restartAdapter(adapterName) {
  if (!adapterName || typeof adapterName !== 'string') {
    return { success: false, code: 1, title: 'Restart Adapter', details: 'No adapter specified.', stderr: 'Invalid adapter name.' };
  }
  const safeAdapter = escapePsSingle(adapterName);
  const cmd = `Restart-NetAdapter -Name '${safeAdapter}' -Confirm:$false`;
  const res = await runPowerShell(cmd);
  invalidateAdaptersCache();
  return {
    command: `Restart-NetAdapter -Name "${adapterName}"`,
    stdout: res.stdout,
    stderr: res.stderr,
    code: res.code,
    success: res.code === 0,
    title: `Restart Adapter: ${adapterName}`,
    details: res.code === 0 ? `Adapter "${adapterName}" restarted.` : 'Requires Administrator privileges.'
  };
}

function toArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  return [val];
}

/**
 * Fetches all network adapters using fast .NET NetworkInterface (~30ms) with Get-NetAdapter fallback,
 * returning detailed IP, Gateway, DNS (IPv4 & IPv6 separated), and connection status.
 */
async function getNetworkAdapters() {
  return await adaptersCache.getOrLoad(async () => {
    const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $results = @()
    $netOk = $false
    try {
      $nis = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object {
        $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback' -and $_.NetworkInterfaceType -ne 'Tunnel'
      }
      foreach ($a in $nis) {
        $ipProps = $a.GetIPProperties()
        $idx = 0
        try { $idx = $ipProps.GetIPv4Properties().Index } catch {
          try { $idx = $ipProps.GetIPv6Properties().Index } catch {}
        }
        $macBytes = $a.GetPhysicalAddress().GetAddressBytes()
        $mac = if ($macBytes -and $macBytes.Length -gt 0) { ($macBytes | ForEach-Object { $_.ToString('X2') }) -join '-' } else { '' }
        $sp = [double]$a.Speed
        $linkStr = if ($sp -ge 1000000000) { "$([math]::Round($sp / 1000000000, 1)) Gbps" } elseif ($sp -gt 0) { "$([math]::Round($sp / 1000000, 0)) Mbps" } else { '' }

        $ipv4 = @($ipProps.UnicastAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | ForEach-Object { $_.Address.IPAddressToString })
        $ipv6 = @($ipProps.UnicastAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetworkV6' -and -not $_.Address.IsIPv6LinkLocal } | ForEach-Object { $_.Address.IPAddressToString })
        $gateways = @($ipProps.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | ForEach-Object { $_.Address.IPAddressToString })
        $dnsIPv4 = @($ipProps.DnsAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | ForEach-Object { $_.IPAddressToString } | Select-Object -Unique)
        $dnsIPv6 = @($ipProps.DnsAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetworkV6' } | ForEach-Object { $_.IPAddressToString } | Select-Object -Unique)
        $dnsServers = @($dnsIPv4 + $dnsIPv6 | Select-Object -Unique)

        $results += [PSCustomObject]@{
          Name = $a.Name
          InterfaceDescription = $a.Description
          Status = 'Up'
          MacAddress = $mac
          LinkSpeed = $linkStr
          InterfaceIndex = $idx
          IPv4 = $ipv4
          IPv6 = $ipv6
          DefaultGateway = $gateways
          DnsServers = $dnsServers
          DnsIPv4 = $dnsIPv4
          DnsIPv6 = $dnsIPv6
        }
      }
      $netOk = $true
    } catch { $netOk = $false }

    if (-not $netOk) {
      $adapters = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' }
      foreach ($a in $adapters) {
        $ipConfig = Get-NetIPConfiguration -InterfaceIndex $a.InterfaceIndex -ErrorAction SilentlyContinue
        $dns = Get-DnsClientServerAddress -InterfaceIndex $a.InterfaceIndex -ErrorAction SilentlyContinue
        $ipv4 = if ($ipConfig.IPv4Address) { $ipConfig.IPv4Address.IPAddress } else { @() }
        $ipv6 = if ($ipConfig.IPv6Address) { $ipConfig.IPv6Address.IPAddress } else { @() }
        $gateways = if ($ipConfig.IPv4DefaultGateway) { @($ipConfig.IPv4DefaultGateway.NextHop) } else { @() }
        $dnsIPv4 = @()
        $dnsIPv6 = @()
        $dnsServers = @()
        if ($dns) {
          foreach ($d in $dns) {
            if ($d.AddressFamily -eq 2 -and $d.ServerAddresses) { $dnsIPv4 += $d.ServerAddresses; $dnsServers += $d.ServerAddresses }
            if ($d.AddressFamily -eq 23 -and $d.ServerAddresses) { $dnsIPv6 += $d.ServerAddresses; $dnsServers += $d.ServerAddresses }
          }
        }
        $results += [PSCustomObject]@{
          Name = $a.Name
          InterfaceDescription = $a.InterfaceDescription
          Status = $a.Status
          MacAddress = $a.MacAddress
          LinkSpeed = $a.LinkSpeed
          InterfaceIndex = $a.InterfaceIndex
          IPv4 = $ipv4
          IPv6 = $ipv6
          DefaultGateway = $gateways
          DnsServers = ($dnsServers | Select-Object -Unique)
          DnsIPv4 = ($dnsIPv4 | Select-Object -Unique)
          DnsIPv6 = ($dnsIPv6 | Select-Object -Unique)
        }
      }
    }

    $results | ConvertTo-Json -Compress -Depth 4
  `;

    const res = await runPowerShell(script);
    if (!res.stdout) return [];
    try {
      const rawData = JSON.parse(res.stdout);
      if (!rawData) return [];
      const list = (Array.isArray(rawData) ? rawData : [rawData]).filter(item => item && typeof item === 'object');
      return list.map(item => ({
        Name: safeStr(item.Name),
        InterfaceDescription: safeStr(item.InterfaceDescription, 'Network Adapter'),
        Status: safeStr(item.Status, 'Up'),
        MacAddress: safeStr(item.MacAddress),
        LinkSpeed: safeStr(item.LinkSpeed),
        InterfaceIndex: Number(item.InterfaceIndex) || 0,
        IPv4: safeStrArray(item.IPv4),
        IPv6: safeStrArray(item.IPv6),
        DefaultGateway: safeStrArray(item.DefaultGateway),
        DnsServers: safeStrArray(item.DnsServers),
        DnsIPv4: safeStrArray(item.DnsIPv4),
        DnsIPv6: safeStrArray(item.DnsIPv6)
      }));
    } catch (e) {
      return [];
    }
  });
}

function fetchPublicIpDirect() {
  const MAX_IP_RESPONSE_BYTES = 16 * 1024;
  return new Promise((resolve) => {
    let settled = false;
    const done = (payload) => {
      if (!settled) {
        settled = true;
        resolve(payload);
      }
    };
    const req = https.get('https://api.ipify.org?format=json', { timeout: 2000 }, (res) => {
      const sc = res.statusCode || 0;
      if (sc < 200 || sc >= 300) {
        res.resume();
        return done({ ip: 'Unavailable', status: 'error' });
      }
      let data = '';
      let bytes = 0;
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > MAX_IP_RESPONSE_BYTES) {
          req.destroy();
          return done({ ip: 'Unavailable', status: 'error' });
        }
        data += chunk;
      });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          done({ ip: safeStr(json?.ip, 'Unavailable'), status: 'success' });
        } catch {
          done({ ip: 'Unavailable', status: 'error' });
        }
      });
      res.on('error', () => done({ ip: 'Offline / Unreachable', status: 'error' }));
    });
    req.setTimeout?.(2000, () => {
      req.destroy();
      done({ ip: 'Offline / Unreachable', status: 'error' });
    });
    req.on('timeout', () => {
      req.destroy();
      done({ ip: 'Offline / Unreachable', status: 'error' });
    });
    req.on('error', () => {
      done({ ip: 'Offline / Unreachable', status: 'error' });
    });
  });
}

/**
 * Fetches the user's Public IP securely with 60s caching on success and fast 2s timeout.
 */
async function getPublicIp() {
  const result = await publicIpCache.getOrLoad(fetchPublicIpDirect);
  if (result && result.status !== 'success') {
    setTimeout(() => publicIpCache.invalidate(), 5000).unref?.();
  }
  return result;
}

/**
 * Locale-independent parser for ping.exe stdout across English, German, French, Spanish,
 * Japanese, Chinese, Russian, Portuguese, and other Windows display languages.
 * Extracts per-reply RTT tokens (`<1ms`, `=14ms`, `=14 ms`, `=14мс`) and percentage loss `(X% ...)`.
 */
function parsePingOutputLocaleAgnostic(output, expectedCount = 4) {
  const text = String(output || '');
  const lines = text.split(/\r?\n/);
  const rtts = [];

  for (const line of lines) {
    // Reply lines across all Windows locales include TTL=<n> (or ttl=<n>) and a time token ending in ms / мс
    if (!/\bttl\s*=\s*\d+/i.test(line)) continue;
    const ltMatch = line.match(/[=<]\s*<\s*1\s*(?:ms|мс)(?=\s|$|[,;.)])/i) || line.match(/<\s*1\s*(?:ms|мс)(?=\s|$|[,;.)])/i);
    if (ltMatch) {
      rtts.push(1);
      continue;
    }
    const rttMatch = line.match(/[=:]\s*(\d+(?:[.,]\d+)?)\s*(?:ms|мс)(?=\s|$|[,;.)])/i);
    if (rttMatch) {
      const val = Math.round(parseFloat(rttMatch[1].replace(',', '.')));
      if (Number.isFinite(val) && val >= 0) rtts.push(val);
    }
  }

  // Fallback: summary line with 3 consecutive numeric `ms` values (Min, Max, Avg in any language)
  let minLatency = rtts.length > 0 ? Math.min(...rtts) : null;
  let maxLatency = rtts.length > 0 ? Math.max(...rtts) : null;
  let avgLatency = rtts.length > 0 ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null;

  if (avgLatency === null) {
    const msNums = Array.from(text.matchAll(/(\d+)\s*(?:ms|мс)(?=\s|$|[,;.)])/gi)).map(m => parseInt(m[1], 10));
    if (msNums.length >= 3) {
      const lastThree = msNums.slice(-3);
      minLatency = lastThree[0];
      maxLatency = lastThree[1];
      avgLatency = lastThree[2];
    }
  }

  // Packet loss percentage: `(0% ...)` appears in parentheses on every Windows locale
  const parenPct = text.match(/\((\d{1,3})\s*%/);
  let packetLoss;
  if (parenPct) {
    packetLoss = Math.max(0, Math.min(100, parseInt(parenPct[1], 10)));
  } else if (rtts.length > 0 && expectedCount > 0) {
    packetLoss = Math.max(0, Math.min(100, Math.round(((expectedCount - Math.min(expectedCount, rtts.length)) / expectedCount) * 100)));
  } else {
    packetLoss = avgLatency !== null ? 0 : 100;
  }

  return {
    rtts,
    packetLoss,
    minLatency,
    maxLatency,
    avgLatency
  };
}

/**
 * Runs a locale-independent ping test against a host or gateway to measure latency and packet loss.
 * Uses .NET System.Net.NetworkInformation.Ping first (100% OS-language independent) with
 * locale-agnostic ping.exe fallback.
 */
async function runPing(targetHost = '1.1.1.1', count = 4) {
  const cleanHost = String(targetHost ?? '').trim();
  const safeCount = Math.max(1, Math.min(10, parseInt(String(count), 10) || 4));
  if (!isValidHostOrIp(cleanHost)) {
    return {
      targetHost: cleanHost,
      packetLoss: 100,
      avgLatency: null,
      minLatency: null,
      maxLatency: null,
      rawOutput: 'Invalid hostname or IP address.',
      success: false
    };
  }

  if (process.platform === 'win32') {
    try {
      const safeHostPs = escapePsSingle(cleanHost);
      const psScript = `
        $p = New-Object System.Net.NetworkInformation.Ping
        $rtts = @()
        $lines = @()
        $sent = ${safeCount}
        for ($i = 0; $i -lt $sent; $i++) {
          try {
            $reply = $p.Send('${safeHostPs}', 1800)
            if ($reply -and $reply.Status -eq [System.Net.NetworkInformation.IPStatus]::Success) {
              $ms = [int]$reply.RoundtripTime
              $rtts += $ms
              $lines += "Reply from $($reply.Address): time=$($ms)ms TTL=$(if ($reply.Options) { $reply.Options.Ttl } else { 64 })"
            } else {
              $lines += "Request timed out ($(if ($reply) { $reply.Status } else { 'Error' }))"
            }
          } catch {
            $lines += "Ping error: $($_.Exception.Message)"
          }
          if ($i -lt ($sent - 1)) { Start-Sleep -Milliseconds 120 }
        }
        $p.Dispose()
        $recv = $rtts.Count
        $loss = [int][Math]::Round((($sent - $recv) / [double]$sent) * 100)
        $min = if ($recv -gt 0) { ($rtts | Measure-Object -Minimum).Minimum } else { $null }
        $max = if ($recv -gt 0) { ($rtts | Measure-Object -Maximum).Maximum } else { $null }
        $avg = if ($recv -gt 0) { [int][Math]::Round(($rtts | Measure-Object -Average).Average) } else { $null }
        [PSCustomObject]@{
          sent = $sent
          received = $recv
          packetLoss = $loss
          minLatency = $min
          maxLatency = $max
          avgLatency = $avg
          rtts = $rtts
          rawOutput = ($lines -join "\`n")
        } | ConvertTo-Json -Compress
      `;
      const psRes = await runPowerShell(psScript, { timeoutMs: Math.max(8000, safeCount * 2200) });
      const parsed = parseLastJsonPayload(psRes.stdout, null);
      if (parsed && typeof parsed === 'object' && typeof parsed.packetLoss === 'number') {
        return {
          targetHost: cleanHost,
          packetLoss: parsed.packetLoss,
          avgLatency: typeof parsed.avgLatency === 'number' ? parsed.avgLatency : null,
          minLatency: typeof parsed.minLatency === 'number' ? parsed.minLatency : null,
          maxLatency: typeof parsed.maxLatency === 'number' ? parsed.maxLatency : null,
          rtts: Array.isArray(parsed.rtts) ? parsed.rtts : [],
          rawOutput: safeStr(parsed.rawOutput, '').trim(),
          success: parsed.packetLoss < 100
        };
      }
    } catch {}
  }

  return await new Promise((resolve) => {
    const pingBin = resolveSystemBinary('ping.exe');
    execFile(pingBin, ['-n', String(safeCount), cleanHost], { windowsHide: true, timeout: 8000 }, (err, stdout, stderr) => {
      const output = stdout || stderr || '';
      const parsed = parsePingOutputLocaleAgnostic(output, safeCount);
      const packetLoss = err && parsed.avgLatency === null ? 100 : parsed.packetLoss;
      resolve({
        targetHost: cleanHost,
        packetLoss,
        avgLatency: parsed.avgLatency,
        minLatency: parsed.minLatency,
        maxLatency: parsed.maxLatency,
        rtts: parsed.rtts,
        rawOutput: output.trim(),
        success: packetLoss < 100
      });
    });
  });
}

/**
 * MTR-lite multi-hop route & packet-loss diagnostic using 100% user-mode .NET Ping incremental TTL probes.
 * Identifies exact hop where latency spikes or packet loss begins (router vs ISP vs backbone).
 */
async function runRouteDiagnostics(targetHost = '1.1.1.1', maxHops = 12, options = {}) {
  const cleanHost = String(targetHost || '').trim();
  if (!/^[a-zA-Z0-9.:_-]{1,253}$/.test(cleanHost) || cleanHost.startsWith('-')) {
    return { success: false, error: 'Invalid host format for route diagnostic.', hops: [] };
  }
  const safeMaxHops = Math.max(3, Math.min(20, Math.round(Number(maxHops) || 12)));
  const probesPerHop = Math.max(1, Math.min(4, Math.round(Number(options.probesPerHop) || 2)));
  const runPs = typeof options.runPowerShellFn === 'function' ? options.runPowerShellFn : runPowerShell;
  const safeHostPs = escapePsSingle(cleanHost);

  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $target = '${safeHostPs}'
    $maxHops = ${safeMaxHops}
    $probes = ${probesPerHop}
    $payload = New-Object byte[] 32
    $pinger = New-Object System.Net.NetworkInformation.Ping
    $hops = @()
    $reached = $false

    for ($ttl = 1; $ttl -le $maxHops; $ttl++) {
      $opts = New-Object System.Net.NetworkInformation.PingOptions($ttl, $true)
      $rtts = @()
      $hopIp = "*"
      $hopStatus = "TimedOut"
      for ($i = 0; $i -lt $probes; $i++) {
        try {
          $reply = $pinger.Send($target, 1200, $payload, $opts)
          if ($reply) {
            if ($reply.Address) { $hopIp = $reply.Address.ToString() }
            if ($reply.Status -eq [System.Net.NetworkInformation.IPStatus]::Success -or $reply.Status -eq [System.Net.NetworkInformation.IPStatus]::TtlExpired) {
              $rtts += [int]$reply.RoundtripTime
              $hopStatus = $reply.Status.ToString()
              if ($reply.Status -eq [System.Net.NetworkInformation.IPStatus]::Success) { $reached = $true }
            }
          }
        } catch {}
      }
      $recv = $rtts.Count
      $loss = [int][Math]::Round((($probes - $recv) / [double]$probes) * 100)
      $avg = if ($recv -gt 0) { [int][Math]::Round(($rtts | Measure-Object -Average).Average) } else { $null }
      $max = if ($recv -gt 0) { [int]($rtts | Measure-Object -Maximum).Maximum } else { $null }
      $hops += [PSCustomObject]@{
        hop = $ttl
        ip = $hopIp
        avgMs = $avg
        maxMs = $max
        packetLoss = $loss
        status = $hopStatus
      }
      if ($reached) { break }
    }
    $pinger.Dispose()
    [PSCustomObject]@{
      targetHost = $target
      reachedTarget = $reached
      hops = $hops
    } | ConvertTo-Json -Compress -Depth 4
  `;

  try {
    const res = await runPs(script, { timeoutMs: Math.max(15000, safeMaxHops * probesPerHop * 1400) });
    const parsed = parseLastJsonPayload(res?.stdout || '', null);
    if (!parsed || typeof parsed !== 'object') {
      return { success: false, targetHost: cleanHost, reachedTarget: false, hops: [], error: 'Route diagnostic returned no data.' };
    }
    const hops = (Array.isArray(parsed.hops) ? parsed.hops : []).map((h, i) => ({
      hop: Number(h.hop) || (i + 1),
      ip: safeStr(h.ip, '*'),
      avgMs: typeof h.avgMs === 'number' ? h.avgMs : null,
      maxMs: typeof h.maxMs === 'number' ? h.maxMs : null,
      packetLoss: Number.isFinite(Number(h.packetLoss)) ? Number(h.packetLoss) : 100,
      status: safeStr(h.status, 'TimedOut')
    }));
    return {
      success: true,
      targetHost: cleanHost,
      reachedTarget: Boolean(parsed.reachedTarget),
      hops,
      capturedAt: new Date().toISOString()
    };
  } catch (err) {
    return { success: false, targetHost: cleanHost, reachedTarget: false, hops: [], error: err?.message || 'Route trace failed.' };
  }
}

function execIcacls(args) {
  return new Promise((resolve) => {
    execFile(resolveSystemBinary('icacls.exe'), args, { windowsHide: true, timeout: 15000 }, (err, stdout, stderr) => {
      resolve({
        success: !err || err.code === 0,
        code: err ? (err.code || 1) : 0,
        stdout: (stdout || '').trim(),
        stderr: (stderr || '').trim()
      });
    });
  });
}

function computeFileSha256(filePath) {
  return new Promise((resolve) => {
    try {
      if (!filePath || !fs.existsSync(filePath)) return resolve('');
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size > 120 * 1024 * 1024) return resolve('');
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
      stream.on('error', () => resolve(''));
    } catch {
      resolve('');
    }
  });
}

/**
 * 10. Live Network Connections Inspector
 * Queries TCP connections first (~90ms), inspects process metadata strictly for socket-owning PIDs,
 * and synchronously audits only untrusted/AppData paths while caching raw results for 2.5s.
 */
async function getActiveConnections(options = {}) {
  const includeListening = Boolean(options.includeListening);
  const rawCache = includeListening ? rawSocketsAllCache : rawSocketsEstCache;
  if (options.forceRefresh) rawCache.invalidate();

  const list = await rawCache.getOrLoad(async () => {
    const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $includeListen = ${includeListening ? '$true' : '$false'}

    # 1. Enumerate active TCP sockets FIRST
    $rawConns = @()
    $conns = Get-NetTCPConnection -ErrorAction SilentlyContinue
    if ($conns) {
      if (-not $includeListen) {
        $conns = $conns | Where-Object { "$($_.State)" -eq 'Established' }
      } else {
        $conns = $conns | Where-Object { "$($_.State)" -in @('Established', 'Listen', 'CloseWait') }
      }
      $conns = $conns | Select-Object -First 150
      foreach ($c in $conns) {
        $rawConns += [PSCustomObject]@{
          PID = [int]$c.OwningProcess
          LocalAddress = "$($c.LocalAddress)"
          LocalPort = [int]$c.LocalPort
          RemoteAddress = "$($c.RemoteAddress)"
          RemotePort = [int]$c.RemotePort
          State = "$($c.State)"
          IsLoopback = ($c.RemoteAddress -eq '127.0.0.1' -or $c.RemoteAddress -eq '::1' -or $c.RemoteAddress -eq '0.0.0.0' -or $c.RemoteAddress -eq '::')
        }
      }
    } else {
      $rawLines = netstat -ano -p tcp 2>$null | Select-String "TCP"
      foreach ($line in $rawLines) {
        $parts = -split ($line.Line -replace '^\\s+', '')
        if ($parts.Count -ge 5) {
          $localParts = $parts[1] -split ':(?!.*:)'
          $remoteParts = $parts[2] -split ':(?!.*:)'
          $stateStr = $parts[3]
          $pidVal = [int]$parts[4]
          if (-not $includeListen -and $stateStr -ne 'ESTABLISHED') { continue }
          $rawConns += [PSCustomObject]@{
            PID = $pidVal
            LocalAddress = "$($localParts[0])"
            LocalPort = if ($localParts.Count -gt 1) { [int]$localParts[1] } else { 0 }
            RemoteAddress = "$($remoteParts[0])"
            RemotePort = if ($remoteParts.Count -gt 1) { [int]$remoteParts[1] } else { 0 }
            State = "$stateStr"
            IsLoopback = ($remoteParts[0] -eq '127.0.0.1' -or $remoteParts[0] -eq '::1' -or $remoteParts[0] -eq '0.0.0.0' -or $remoteParts[0] -eq '*')
          }
          if ($rawConns.Count -ge 150) { break }
        }
      }
    }

    # 2. Gather process details STRICTLY for socket-owning PIDs (instead of scanning all 250+ processes)
    $pids = @($rawConns | ForEach-Object { [int]$_.PID } | Where-Object { $_ -gt 0 } | Select-Object -Unique)
    $procMap = @{}
    $cimMap = @{}
    $verMap = @{}

    $nonKernelPids = @($pids | Where-Object { $_ -gt 4 })
    if ($nonKernelPids.Count -gt 0) {
      $pidFilter = ($nonKernelPids | ForEach-Object { "ProcessId=$_" }) -join ' OR '
      if ($pidFilter) {
        Get-CimInstance Win32_Process -Filter $pidFilter -ErrorAction SilentlyContinue | ForEach-Object {
          $cimMap[[int]$_.ProcessId] = $_
        }
      }
      Get-Process -Id $nonKernelPids -ErrorAction SilentlyContinue | ForEach-Object {
        $procMap[[int]$_.Id] = $_
      }
    }

    $results = foreach ($rc in $rawConns) {
      $pNum = [int]$rc.PID
      $pObj = if ($procMap.ContainsKey($pNum)) { $procMap[$pNum] } else { $null }
      $cObj = if ($cimMap.ContainsKey($pNum)) { $cimMap[$pNum] } else { $null }

      $pName = if ($pNum -le 4) { "System" } elseif ($pObj) { $pObj.ProcessName } elseif ($cObj -and $cObj.Name) { ($cObj.Name -replace '\\.exe$', '') } else { "PID $pNum" }
      $pPath = ""
      if ($pObj) { try { $pPath = "$($pObj.Path)" } catch {} }
      if (-not $pPath -and $cObj -and $cObj.ExecutablePath) { $pPath = "$($cObj.ExecutablePath)" }

      $ws = 0
      if ($pObj) { try { $ws = [math]::Round($pObj.WorkingSet64 / 1MB, 1) } catch {} }
      elseif ($cObj -and $cObj.WorkingSetSize) { $ws = [math]::Round([double]$cObj.WorkingSetSize / 1MB, 1) }

      $co = ""
      $desc = ""
      if ($pPath) {
        if (-not $verMap.ContainsKey($pPath)) {
          try {
            $vi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($pPath)
            $verMap[$pPath] = @{ co = "$($vi.CompanyName)"; desc = "$($vi.FileDescription)" }
          } catch {
            $verMap[$pPath] = @{ co = ""; desc = "" }
          }
        }
        $co = $verMap[$pPath].co
        $desc = $verMap[$pPath].desc
      }

      [PSCustomObject]@{
        PID = $pNum
        ProcessName = $pName
        ProcessPath = $pPath
        Company = $co
        Description = $desc
        CommandLine = if ($cObj -and $cObj.CommandLine) { "$($cObj.CommandLine)" } else { "" }
        MemoryMB = $ws
        LocalAddress = $rc.LocalAddress
        LocalPort = $rc.LocalPort
        RemoteAddress = $rc.RemoteAddress
        RemotePort = $rc.RemotePort
        State = $rc.State
        IsLoopback = $rc.IsLoopback
      }
    }

    $results | ConvertTo-Json -Compress -Depth 2
  `;

    const res = await runPowerShell(script);
    if (!res.stdout) return [];
    try {
      const data = JSON.parse(res.stdout);
      if (!data) return [];
      return (Array.isArray(data) ? data : [data]).filter(Boolean);
    } catch {
      return [];
    }
  });

  if (!Array.isArray(list) || list.length === 0) {
    rawCache.invalidate();
    return [];
  }

  try {
    const uniquePaths = list.map(c => safeStr(c.ProcessPath, '')).filter(Boolean);
    await inspectUncachedPaths(uniquePaths);
    const policy = loadNetworkPolicy(options.userDataPath);

    return list.map(c => {
      const pidVal = Number(c.PID) || 0;
      const lPort = Number(c.LocalPort) || 0;
      const rPort = Number(c.RemotePort) || 0;
      const memVal = Number(c.MemoryMB) || 0;
      const procName = safeStr(c.ProcessName, 'System');
      const procPath = safeStr(c.ProcessPath, '');
      const company = safeStr(c.Company, '');
      const description = safeStr(c.Description, '');
      const commandLine = safeStr(c.CommandLine, '');
      const lAddr = safeStr(c.LocalAddress, '');
      const rAddr = safeStr(c.RemoteAddress, '');
      const stateStr = safeStr(c.State, 'Unknown');
      const isLoop = Boolean(c.IsLoopback);

      const trustInfo = (procPath && getFileTrustCache(getFileTrustCacheKey(procPath))) || {};
      const cls = classifySocketProcess(
        {
          pid: pidVal,
          processName: procName,
          processPath: procPath,
          company,
          description,
          commandLine,
          remoteAddress: rAddr,
          remotePort: rPort,
          state: stateStr,
          isLoopback: isLoop
        },
        policy,
        trustInfo
      );

      return {
        pid: pidVal,
        PID: pidVal,
        owningProcess: pidVal,
        OwningProcess: pidVal,
        processName: procName,
        ProcessName: procName,
        processPath: procPath,
        ProcessPath: procPath,
        company: safeStr(cls.company, company),
        description: safeStr(cls.description, description),
        signerStatus: safeStr(cls.signerStatus, 'Unknown'),
        signerName: safeStr(cls.signerName, ''),
        sha256: safeStr(cls.sha256, ''),
        memoryMB: memVal,
        MemoryMB: memVal,
        localAddress: lAddr,
        LocalAddress: lAddr,
        localPort: lPort,
        LocalPort: lPort,
        remoteAddress: rAddr,
        RemoteAddress: rAddr,
        remotePort: rPort,
        RemotePort: rPort,
        state: stateStr,
        State: stateStr,
        isLoopback: isLoop,
        IsLoopback: isLoop,
        riskCategory: cls.riskCategory,
        classificationLabel: cls.classificationLabel,
        classificationReason: cls.classificationReason,
        recommendedAction: cls.recommendedAction,
        threatScore: cls.threatScore,
        threatReasons: cls.threatReasons,
        isBlocked: cls.isBlocked,
        blockId: cls.blockId || '',
        isFalsePositiveTrusted: cls.isFalsePositiveTrusted,
        trustedFpId: cls.trustedFpId || '',
        isCoreProtected: cls.isCoreProtected,
        allowTerminate: cls.allowTerminate,
        allowBlock: cls.allowBlock
      };
    });
  } catch {
    return [];
  }
}

/**
 * 11. Terminates an active connection process by PID.
 */
async function killProcess(pid) {
  const num = Number(pid);
  const numericPid = Number.isInteger(num) && Number.isFinite(num) ? num : 0;
  if (!numericPid || numericPid <= 4 || numericPid === process.pid) {
    return { success: false, error: 'Cannot terminate core Windows system PID (<= 4) or current app process.' };
  }
  const script = `
    $p = Get-Process -Id ${numericPid} -ErrorAction SilentlyContinue
    if (-not $p) { "NOTFOUND"; exit 0 }
    $pName = [string]$p.ProcessName
    $pNameClean = $pName -replace '\\.exe$',''
    $pPath = ""
    try { $pPath = [string]$p.Path } catch {}
    $acProtectedNames = '${PS_PROTECTED_PROCESS_PATTERN}'
    $acProtectedPaths = '${PS_PROTECTED_PATH_PATTERN}'
    if ($pNameClean -match $acProtectedNames -or ($pPath -and $pPath -match $acProtectedPaths)) {
      "PROTECTED"; exit 0
    }
    Stop-Process -Id ${numericPid} -Force -ErrorAction Stop
    "SUCCESS"
  `;
  const res = await runPowerShell(script);
  if (res.stdout.includes('PROTECTED')) {
    return { success: false, error: 'Refused: Protected Windows core or anti-cheat process cannot be terminated.' };
  }
  if (res.stdout.includes('SUCCESS')) invalidateSocketsCache();
  return {
    success: res.stdout.includes('SUCCESS'),
    pid: numericPid,
    error: res.stdout.includes('SUCCESS') ? null : (res.stderr || 'Failed to terminate process.')
  };
}

/**
 * 12. Terminates and permanently prevents a malicious / harmful / unwanted executable from running
 *     via per-path NTFS Execute-Deny ACL + Windows Defender Firewall block + Active Process Guard.
 */
async function blockProcess(target, userDataPath) {
  const safeTarget = (target && typeof target === 'object') ? target : {};
  const rawPid = Number(safeTarget.pid ?? safeTarget.PID);
  const pid = Number.isInteger(rawPid) && Number.isFinite(rawPid) ? rawPid : 0;
  const processName = safeStr(safeTarget.processName ?? safeTarget.ProcessName, '').trim();
  const processPath = safeStr(safeTarget.processPath ?? safeTarget.ProcessPath, '').trim();
  const reason = safeStr(safeTarget.reason ?? safeTarget.classificationReason, 'Quarantined by user from Network Lab Socket Inspector.');
  const procKey = normalizeProcKey(processName);
  const pathKey = normalizePathKey(processPath);

  if ((pid > 0 && pid <= 4) || pid === process.pid) {
    return { success: false, error: 'Refused: Cannot block Windows kernel PID <= 4 or current app process.' };
  }
  if (
    isProtectedProcessName(procKey) ||
    isProtectedPath(pathKey) ||
    (MANDATORY_PROCESSES.has(procKey) && (!processPath || isWindowsCoreDirectory(processPath))) ||
    isWindowsCoreDirectory(processPath) ||
    isAntiCheatProtected(procKey, pathKey)
  ) {
    return {
      success: false,
      isCoreProtected: true,
      error: `Refused: "${processName || processPath}" is a Protected Windows system, anti-cheat, or game launcher binary and cannot be blocked.`
    };
  }
  if (!processPath && !procKey) {
    return { success: false, error: 'Missing process path and process name.' };
  }

  const isAdmin = await checkIsAdmin();
  const sha256 = await computeFileSha256(processPath);
  const blockId = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const fileName = processPath ? path.basename(processPath) : `${processName}.exe`;
  const fwOutName = `SkullNeel Block Out [${blockId}] (${fileName})`;
  const fwInName = `SkullNeel Block In [${blockId}] (${fileName})`;

  // Step 1: Terminate all matching running processes
  let terminateStep = { success: false, killedCount: 0, message: '' };
  if (processPath) {
    const escapedPath = escapePsSingle(processPath);
    const killScript = `
      $ErrorActionPreference = 'SilentlyContinue'
      $acProtectedNames = '${PS_PROTECTED_PROCESS_PATTERN}'
      $acProtectedPaths = '${PS_PROTECTED_PATH_PATTERN}'
      $targets = Get-Process | Where-Object { $_.Path -and ($_.Path.ToLower() -eq '${escapedPath.toLowerCase()}') }
      $killed = 0
      foreach ($p in $targets) {
        $pNameClean = ([string]$p.ProcessName) -replace '\\.exe$',''
        $pTargetPath = [string]$p.Path
        if ($pNameClean -match $acProtectedNames -or ($pTargetPath -and $pTargetPath -match $acProtectedPaths)) { continue }
        if ([int]$p.Id -gt 4) {
          Stop-Process -Id $p.Id -Force -ErrorAction Stop
          $killed++
        }
      }
      if ($killed -eq 0 -and ${pid} -gt 4) {
        $pSingle = Get-Process -Id ${pid} -ErrorAction SilentlyContinue
        if ($pSingle) {
          $sNameClean = ([string]$pSingle.ProcessName) -replace '\\.exe$',''
          $sPath = ""; try { $sPath = [string]$pSingle.Path } catch {}
          if (-not ($sNameClean -match $acProtectedNames -or ($sPath -and $sPath -match $acProtectedPaths))) {
            Stop-Process -Id ${pid} -Force -ErrorAction Stop
            $killed++
          }
        }
      }
      "KILLED:$killed"
    `;
    const kRes = await runPowerShell(killScript);
    const m = kRes.stdout.match(/KILLED:(\d+)/);
    const killedCount = m ? parseInt(m[1], 10) : 0;
    terminateStep = {
      success: killedCount > 0 || kRes.code === 0,
      killedCount,
      message: killedCount > 0
        ? `Terminated ${killedCount} active instance(s) of ${fileName}.`
        : `No active PID required termination (already exited or handled).`
    };
  } else if (pid > 4) {
    const kRes = await killProcess(pid);
    terminateStep = {
      success: kRes.success,
      killedCount: kRes.success ? 1 : 0,
      message: kRes.success ? `Terminated PID ${pid} (${processName}).` : (kRes.error || 'Could not terminate active process.')
    };
  }

  // Step 2: Apply exact-path NTFS Execute-Deny (*S-1-1-0:(X))
  let aclStep = { success: false, skipped: false, requiresAdmin: false, message: '' };
  if (processPath && fs.existsSync(processPath)) {
    let isSafeRegularFile = false;
    try {
      const lstat = fs.lstatSync(processPath);
      isSafeRegularFile = !lstat.isSymbolicLink() && lstat.isFile();
    } catch {
      isSafeRegularFile = false;
    }
    if (!isSafeRegularFile) {
      aclStep = {
        success: false,
        skipped: true,
        requiresAdmin: false,
        message: 'Refused NTFS execute lock: target is a symbolic link/reparse point or not a regular file.'
      };
    } else {
      const icRes = await execIcacls([processPath, '/deny', '*S-1-1-0:(X)']);
      if (icRes.success) {
        aclStep = {
          success: true,
          skipped: false,
          requiresAdmin: false,
          message: `Applied NTFS Execute-Deny (*S-1-1-0:(X)) lock on "${processPath}". Windows will block relaunch with Access Denied.`
        };
      } else {
        const needsElev = /access is denied/i.test(icRes.stderr || icRes.stdout);
        aclStep = {
          success: false,
          skipped: false,
          requiresAdmin: !isAdmin && needsElev,
          message: icRes.stderr || icRes.stdout || 'Failed to apply NTFS execute lock (system/TrustedInstaller ownership).'
        };
      }
    }
  } else {
    aclStep = {
      success: false,
      skipped: true,
      requiresAdmin: false,
      message: 'Skipped disk ACL lock (executable path unavailable); protected via Active Process Guard.'
    };
  }

  // Step 3: Create Windows Defender Firewall Inbound & Outbound block rules
  let fwStep = { success: false, skipped: false, requiresAdmin: false, message: '' };
  if (processPath && fs.existsSync(processPath)) {
    if (!isAdmin) {
      fwStep = {
        success: false,
        skipped: false,
        requiresAdmin: true,
        message: 'Windows Defender Firewall block rules require Administrator elevation (NTFS launch lock and Active Guard remain active).'
      };
    } else {
      const escapedProg = escapePsSingle(processPath);
      const escapedOut = escapePsSingle(fwOutName);
      const escapedIn = escapePsSingle(fwInName);
      const fwScript = `
        $ErrorActionPreference = 'Stop'
        New-NetFirewallRule -DisplayName '${escapedOut}' -Direction Outbound -Program '${escapedProg}' -Action Block -Profile Any -Enabled True | Out-Null
        New-NetFirewallRule -DisplayName '${escapedIn}' -Direction Inbound -Program '${escapedProg}' -Action Block -Profile Any -Enabled True | Out-Null
        "FW_OK"
      `;
      const fRes = await runPowerShell(fwScript);
      const ok = fRes.stdout.includes('FW_OK');
      fwStep = {
        success: ok,
        skipped: false,
        requiresAdmin: false,
        message: ok
          ? `Created Inbound & Outbound Windows Defender Firewall block rules for "${fileName}".`
          : (fRes.stderr || 'Failed to create Windows Defender Firewall block rule.')
      };
    }
  } else {
    fwStep = {
      success: false,
      skipped: true,
      requiresAdmin: false,
      message: 'Skipped Firewall rule creation (full executable path unavailable).'
    };
  }

  // Step 4: Persist policy entry and clear any prior trusted override
  const policy = loadNetworkPolicy(userDataPath);
  policy.blocked = policy.blocked.filter(b =>
    !((pathKey && normalizePathKey(b.processPath) === pathKey) || (!pathKey && b.processName && normalizeProcKey(b.processName) === procKey))
  );
  policy.trustedFalsePositives = policy.trustedFalsePositives.filter(t =>
    !((sha256 && t.sha256 === sha256) || (pathKey && normalizePathKey(t.processPath) === pathKey) || (!pathKey && t.processName && normalizeProcKey(t.processName) === procKey))
  );

  const entry = {
    id: blockId,
    processName: processName || path.basename(processPath, '.exe'),
    fileName,
    processPath,
    sha256,
    reason,
    blockedAt: new Date().toISOString(),
    aclApplied: Boolean(aclStep.success),
    firewallApplied: Boolean(fwStep.success),
    fwRuleOut: fwStep.success ? fwOutName : '',
    fwRuleIn: fwStep.success ? fwInName : '',
    killedCount: terminateStep.killedCount
  };
  policy.blocked.unshift(entry);
  saveNetworkPolicy(policy, userDataPath);

  return {
    success: true,
    entry,
    steps: {
      terminate: terminateStep,
      acl: aclStep,
      firewall: fwStep,
      policy: {
        success: true,
        message: `Saved quarantine policy & armed Active Prevention Guard for "${fileName}". If proved False Positive, click RE-ENABLE anytime.`
      }
    }
  };
}

/**
 * 13. Re-enables a blocked/prevented executable (False Positive recovery),
 *     removing NTFS Execute-Deny ACL, Firewall block rules, and whitelisting it as trusted.
 */
async function unblockProcess(target = {}, userDataPath) {
  const id = safeStr(target.id ?? target.blockId, '');
  const processPath = safeStr(target.processPath ?? target.ProcessPath, '').trim();
  const processName = safeStr(target.processName ?? target.ProcessName, '').trim();
  const markTrusted = target.markTrusted !== false;
  const procKey = normalizeProcKey(processName);
  const pathKey = normalizePathKey(processPath);

  const policy = loadNetworkPolicy(userDataPath);
  const entry = policy.blocked.find(b =>
    (id && b.id === id) ||
    (pathKey && normalizePathKey(b.processPath) === pathKey) ||
    (procKey && normalizeProcKey(b.processName) === procKey)
  ) || {
    id,
    processName,
    fileName: processPath ? path.basename(processPath) : processName,
    processPath,
    sha256: processPath ? (await computeFileSha256(processPath)) : '',
    aclApplied: Boolean(processPath),
    firewallApplied: false,
    fwRuleOut: '',
    fwRuleIn: ''
  };

  const targetPath = safeStr(entry.processPath, processPath);
  const isAdmin = await checkIsAdmin();

  // Step 1: Remove NTFS Execute-Deny lock
  let aclStep = { success: true, skipped: false, requiresAdmin: false, message: '' };
  if (targetPath && fs.existsSync(targetPath)) {
    const icRes = await execIcacls([targetPath, '/remove:d', '*S-1-1-0']);
    if (icRes.success) {
      aclStep = {
        success: true,
        skipped: false,
        requiresAdmin: false,
        message: `Removed NTFS Execute-Deny permission on "${targetPath}". Binary can now execute normally.`
      };
    } else {
      const needsElev = /access is denied/i.test(icRes.stderr || icRes.stdout);
      aclStep = {
        success: false,
        skipped: false,
        requiresAdmin: !isAdmin && needsElev,
        message: icRes.stderr || icRes.stdout || 'Failed to restore NTFS execute permissions.'
      };
    }
  } else {
    aclStep = {
      success: true,
      skipped: true,
      requiresAdmin: false,
      message: 'No on-disk NTFS Execute-Deny lock to remove (or executable was already removed).'
    };
  }

  // Step 2: Remove Windows Defender Firewall rules if any were created
  let fwStep = { success: true, skipped: false, requiresAdmin: false, message: '' };
  if (entry.firewallApplied || entry.fwRuleOut || entry.fwRuleIn) {
    if (!isAdmin) {
      fwStep = {
        success: false,
        skipped: false,
        requiresAdmin: true,
        message: 'Removing Windows Defender Firewall block rules requires Administrator elevation.'
      };
    } else {
      const rOut = escapePsSingle(safeStr(entry.fwRuleOut, ''));
      const rIn = escapePsSingle(safeStr(entry.fwRuleIn, ''));
      const fwScript = `
        $ErrorActionPreference = 'Stop'
        try {
          ${rOut ? `Remove-NetFirewallRule -DisplayName '${rOut}' -ErrorAction SilentlyContinue` : ''}
          ${rIn ? `Remove-NetFirewallRule -DisplayName '${rIn}' -ErrorAction SilentlyContinue` : ''}
          "FW_REMOVED"
        } catch {
          Write-Error $_.Exception.Message
        }
      `;
      const fwRes = await runPowerShell(fwScript);
      const fwOk = Boolean(fwRes && fwRes.code === 0 && typeof fwRes.stdout === 'string' && fwRes.stdout.includes('FW_REMOVED'));
      fwStep = {
        success: fwOk,
        skipped: false,
        requiresAdmin: false,
        message: fwOk
          ? `Removed Windows Defender Firewall Inbound/Outbound block rules for "${entry.fileName || entry.processName}".`
          : (fwRes?.stderr || 'Failed to remove Windows Defender Firewall block rules.')
      };
    }
  } else {
    fwStep = {
      success: true,
      skipped: true,
      requiresAdmin: false,
      message: 'No SkullNeel Windows Firewall block rules existed for this binary.'
    };
  }

  // Only drop from blocked list once ACL / Firewall cleanup succeeded (or wasn't blocked by missing elevation)
  const canClearPolicy = !aclStep.requiresAdmin && !fwStep.requiresAdmin && aclStep.success && fwStep.success;
  let trustedEntry = null;
  if (canClearPolicy) {
    const targetPathKey = normalizePathKey(targetPath);
    policy.blocked = policy.blocked.filter(b => b.id !== entry.id && (!targetPathKey || normalizePathKey(b.processPath) !== targetPathKey));
    if (markTrusted) {
      trustedEntry = {
        id: `fp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        processName: entry.processName,
        fileName: entry.fileName || entry.processName,
        processPath: targetPath,
        sha256: entry.sha256 || (await computeFileSha256(targetPath)),
        note: 'Verified safe & re-enabled by user (False Positive Override)',
        trustedAt: new Date().toISOString()
      };
      const tPathKey = normalizePathKey(targetPath);
      const tProcKey = normalizeProcKey(entry.processName);
      policy.trustedFalsePositives = policy.trustedFalsePositives.filter(t =>
        !((tPathKey && normalizePathKey(t.processPath) === tPathKey) || (!tPathKey && normalizeProcKey(t.processName) === tProcKey))
      );
      policy.trustedFalsePositives.unshift(trustedEntry);
    }
    saveNetworkPolicy(policy, userDataPath);
  }

  return {
    success: canClearPolicy,
    requiresAdmin: Boolean(aclStep.requiresAdmin || fwStep.requiresAdmin),
    entry,
    trustedEntry,
    steps: {
      acl: aclStep,
      firewall: fwStep,
      policy: {
        success: canClearPolicy,
        requiresAdmin: Boolean(aclStep.requiresAdmin || fwStep.requiresAdmin),
        message: canClearPolicy
          ? `Removed quarantine block${markTrusted ? ' and marked executable trusted (False Positive)' : ''}.`
          : 'Waiting for elevated permission to finish clearing OS execute/firewall blocks before removing quarantine record.'
      }
    }
  };
}

/**
 * Marks a running flagged process as Trusted (False Positive) without having blocked it yet.
 */
async function markFalsePositive(target = {}, userDataPath) {
  const processName = safeStr(target.processName ?? target.ProcessName, '').trim();
  const processPath = safeStr(target.processPath ?? target.ProcessPath, '').trim();
  if (!processName && !processPath) {
    return { success: false, error: 'Missing process metadata.' };
  }

  const policy = loadNetworkPolicy(userDataPath);
  const pathKey = normalizePathKey(processPath);
  const procKey = normalizeProcKey(processName);
  const sha256 = safeStr(target.sha256, '') || (await computeFileSha256(processPath));

  policy.trustedFalsePositives = policy.trustedFalsePositives.filter(t =>
    !((sha256 && t.sha256 === sha256) || (pathKey && normalizePathKey(t.processPath) === pathKey) || (!pathKey && normalizeProcKey(t.processName) === procKey))
  );

  const entry = {
    id: `fp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    processName: processName || path.basename(processPath, '.exe'),
    fileName: processPath ? path.basename(processPath) : `${processName}.exe`,
    processPath,
    sha256,
    note: safeStr(target.note, 'Verified safe by user (False Positive Override)'),
    trustedAt: new Date().toISOString()
  };

  policy.trustedFalsePositives.unshift(entry);
  saveNetworkPolicy(policy, userDataPath);
  return { success: true, entry };
}

/**
 * Revokes a False Positive trusted override so heuristic inspection applies again.
 */
function revokeTrustedFalsePositive(idOrTarget, userDataPath) {
  const targetId = typeof idOrTarget === 'string' ? idOrTarget : safeStr(idOrTarget?.id, '');
  const policy = loadNetworkPolicy(userDataPath);
  const before = policy.trustedFalsePositives.length;
  policy.trustedFalsePositives = policy.trustedFalsePositives.filter(t => t.id !== targetId);
  saveNetworkPolicy(policy, userDataPath);
  return { success: policy.trustedFalsePositives.length < before };
}

function getSecurityPolicy(userDataPath) {
  return loadNetworkPolicy(userDataPath);
}

/**
 * Active background Prevention Guard: auto-terminates any running instance matching a blocked entry.
 * Uses lightweight native tasklist.exe first so PowerShell is NEVER spawned unless a blocked image name is running.
 */
async function enforceBlockedProcessGuard(userDataPath) {
  const policy = loadNetworkPolicy(userDataPath);
  if (!policy.blocked || policy.blocked.length === 0) return [];

  const safeBlocked = policy.blocked.filter(b => b && !isProtectedProcessName(b.processName) && !isProtectedPath(b.processPath));
  const pathRules = safeBlocked.filter(b => b.processPath).map(b => normalizePathKey(b.processPath));
  const nameRules = safeBlocked.filter(b => !b.processPath && b.processName).map(b => normalizeProcKey(b.processName));
  const targetExeNames = new Set([
    ...safeBlocked.filter(b => b.processPath).map(b => path.basename(b.processPath).toLowerCase()),
    ...nameRules.map(n => `${n}.exe`)
  ]);

  if (pathRules.length === 0 && nameRules.length === 0) return [];

  // Fast pre-check via native tasklist.exe (skips PowerShell completely if no blocked executable name is active)
  const matchingActive = await new Promise((resolve) => {
    execFile(resolveSystemBinary('tasklist.exe'), ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      if (err || !stdout) return resolve(false);
      const lines = stdout.split(/\r?\n/);
      for (const line of lines) {
        if (!line.startsWith('"')) continue;
        const endQuote = line.indexOf('"', 1);
        if (endQuote <= 1) continue;
        const exe = line.slice(1, endQuote).toLowerCase();
        if (targetExeNames.has(exe)) return resolve(true);
      }
      resolve(false);
    });
  });

  if (!matchingActive) return [];

  const pathArrPs = pathRules.map(p => `'${escapePsSingle(p)}'`).join(', ');
  const nameArrPs = nameRules.map(n => `'${escapePsSingle(n)}'`).join(', ');

  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $blockedPaths = @(${pathArrPs})
    $blockedNames = @(${nameArrPs})
    $acProtectedNames = '${PS_PROTECTED_PROCESS_PATTERN}'
    $acProtectedPaths = '${PS_PROTECTED_PATH_PATTERN}'
    $caught = @()
    Get-Process | ForEach-Object {
      $targetPid = [int]$_.Id
      if ($targetPid -le 4 -or $targetPid -eq $PID) { return }
      $pPath = ""
      try { $pPath = "$($_.Path)".ToLower() } catch {}
      $pName = "$($_.ProcessName)".ToLower() -replace '\\.exe$',''
      if ($pName -match $acProtectedNames -or ($pPath -and $pPath -match $acProtectedPaths)) { return }

      $hit = ($pPath -and ($blockedPaths -contains $pPath)) -or (-not $pPath -and ($blockedNames -contains $pName))
      if ($hit) {
        $winLower = "$($env:SystemRoot)".ToLower()
        if ($pPath -and ($pPath.StartsWith("$winLower\\system32\\") -or $pPath.StartsWith("$winLower\\syswow64\\"))) { return }
        try {
          Stop-Process -Id $targetPid -Force -ErrorAction Stop
          $caught += [PSCustomObject]@{ PID = $targetPid; ProcessName = $_.ProcessName; ProcessPath = $_.Path }
        } catch {}
      }
    }
    $caught | ConvertTo-Json -Depth 2
  `;

  const res = await runPowerShell(script, { timeoutMs: 8000 });
  if (!res.stdout) return [];
  try {
    const raw = JSON.parse(res.stdout);
    const list = Array.isArray(raw) ? raw : [raw];
    return list.map(item => ({
      pid: Number(item.PID) || 0,
      processName: safeStr(item.ProcessName, ''),
      processPath: safeStr(item.ProcessPath, '')
    })).filter(x => x.pid > 4);
  } catch {
    return [];
  }
}

module.exports = {
  flushDnsCache,
  releaseAndRenewIp,
  resetWinsock,
  resetTcpIp,
  clearArpCache,
  resetFirewall,
  restartAdapter,
  getNetworkAdapters,
  invalidateAdaptersCache,
  getPublicIp,
  runPing,
  runRouteDiagnostics,
  parsePingOutputLocaleAgnostic,
  getActiveConnections,
  killProcess,
  classifySocketProcess,
  getSecurityPolicy,
  hasBlockedRules,
  blockProcess,
  unblockProcess,
  markFalsePositive,
  revokeTrustedFalsePositive,
  enforceBlockedProcessGuard
};
