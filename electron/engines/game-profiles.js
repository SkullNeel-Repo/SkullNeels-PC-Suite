const fs = require('fs');
const path = require('path');
const { execFile, execFileSync } = require('child_process');
const appPaths = require('./app-paths');
const { writeJsonAtomicSync, readJsonResilientSync, resolveSystemBinary, suiteLogger } = require('./engine-utils');
const sessionHistory = require('./session-history');

function isManifestPathInsideRoot(candidatePath, rootDir) {
  if (!candidatePath || !rootDir) return false;
  const isWin = /^[a-zA-Z]:[\\/]/.test(String(rootDir)) || String(rootDir).includes('\\');
  const p = isWin ? path.win32 : path;
  const normRoot = p.resolve(String(rootDir)).replace(/[\\/]+$/, '').toLowerCase();
  const normChild = p.resolve(String(candidatePath)).replace(/[\\/]+$/, '').toLowerCase();
  return normChild.startsWith(normRoot + p.sep);
}

const PROFILE_FILE_NAME = 'game_profiles.json';
const DIGEST_FILE_NAME = 'game_session_digests.json';
const WATCHER_SETTINGS_FILE_NAME = 'game_watcher_settings.json';
const ACTIVE_BASELINE_FILE_NAME = 'active_game_baseline.json';
const VALID_POWER_PLANS = new Set(['unchanged', 'balanced', 'high_performance', 'ultimate_performance']);
const VALID_PRIORITY_MODES = new Set(['unchanged', 'high_foreground']);
const VALID_HUD_MODES = new Set(['default', 'compact', 'important', 'detailed', 'off']);
const VALID_HUD_CORNERS = new Set([
  'unchanged',
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
  'hidden'
]);
const PROCESS_NAME_RE = /^[a-zA-Z0-9._\- ]{2,96}$/;
const MAX_DIGESTS = 20;
const EXIT_DEBOUNCE_TICKS = 2;
const BACKGROUND_POLL_INTERVAL_MS = 5000;
const ACTIVE_POLL_INTERVAL_MS = 2000;
const MIN_GAME_EXE_BYTES = 200 * 1024; // 200 KB minimum unless explicitly listed in a launcher manifest

// Known non-game Steam AppIDs (redistributables, runtimes, Proton, VR runtime, wallpapers, utilities, benchmarks)
const SKIP_STEAM_APP_IDS = new Set([
  '228980',  // Steamworks Common Redistributables
  '250820',  // SteamVR
  '431960',  // Wallpaper Engine
  '993090',  // Lossless Scaling
  '1070560', // Steam Linux Runtime - Soldier
  '1391110', // Steam Linux Runtime - Sniper
  '1628350', // Steam Linux Runtime 3.0
  '1493710', // Proton Experimental
  '1887720', // Proton 7.0
  '2180100', // Proton Hotfix
  '2348590', // Proton 8.0
  '2805730', // Proton 9.0
  '223850',  // 3DMark
  '365670',  // Blender
  '431730',  // Aseprite
  '1905180', // OBS Studio
  '1325860', // VTube Studio
  '388080',  // Borderless Gaming
  '367670',  // Controller Companion
  '243750',  // Source SDK Base 2013
  '243730'   // Source SDK Base 2013 Singleplayer
]);

const KNOWN_GAME_TITLES = {
  'valorant-win64-shipping': 'Valorant',
  'cs2': 'Counter-Strike 2',
  'r5apex': 'Apex Legends',
  'r5apex_dx12': 'Apex Legends',
  'fortniteclient-win64-shipping': 'Fortnite',
  'cyberpunk2077': 'Cyberpunk 2077',
  'eldenring': 'Elden Ring',
  'gta5': 'Grand Theft Auto V',
  'gta5_enhanced': 'Grand Theft Auto V Enhanced',
  'overwatch': 'Overwatch 2',
  'league of legends': 'League of Legends',
  'dota2': 'Dota 2',
  'tslgame': 'PUBG: Battlegrounds',
  'escapefromtarkov': 'Escape from Tarkov',
  'helldivers2': 'Helldivers 2',
  'marvel-win64-shipping': 'Marvel Rivals',
  'cod': 'Call of Duty',
  'bg3': "Baldur's Gate 3",
  'bg3_dx11': "Baldur's Gate 3",
  'rdr2': 'Red Dead Redemption 2',
  'witcher3': 'The Witcher 3',
  'rocketleague': 'Rocket League',
  'destiny2': 'Destiny 2',
  'rainbowsix': 'Rainbow Six Siege',
  'rainbowsix_vulkan': 'Rainbow Six Siege',
  'forzahorizon5': 'Forza Horizon 5',
  'blackmythwukong-win64-shipping': 'Black Myth: Wukong',
  'b1-win64-shipping': 'Black Myth: Wukong',
  'starfield': 'Starfield',
  'palworld-win64-shipping': 'Palworld',
  'minecraft.windows': 'Minecraft',
  'javaw': 'Minecraft (Java)',
  'warframe.x64': 'Warframe',
  'poe2': 'Path of Exile 2',
  'pathofexilesteam': 'Path of Exile',
  'deadlock': 'Deadlock',
  'sekiro': 'Sekiro: Shadows Die Twice',
  'armoredcore6': 'Armored Core VI',
  'monsterhunterwilds': 'Monster Hunter Wilds',
  'hades2': 'Hades II',
  'fc25': 'EA Sports FC 25',
  'fc24': 'EA Sports FC 24',
  'diablo iv': 'Diablo IV',
  'wow': 'World of Warcraft',
  'wowclassic': 'World of Warcraft Classic',
  'hearthstone': 'Hearthstone',
  'genshinimpact': 'Genshin Impact',
  'starrail': 'Honkai: Star Rail',
  'zenlesszonezero': 'Zenless Zone Zero',
  'wuthering waves': 'Wuthering Waves'
};

const IGNORED_SYSTEM_PROCESSES = new Set([
  'idle', 'system', 'registry', 'smss', 'csrss', 'wininit', 'services', 'lsass', 'svchost',
  'fontdrvhost', 'dwm', 'conhost', 'sihost', 'taskhostw', 'explorer', 'ctfmon', 'runtimebroker',
  'searchhost', 'searchindexer', 'startmenuexperiencehost', 'shellexperiencehost',
  'textinputhost', 'applicationframehost', 'systemsettings', 'securityhealthsystray',
  'securityhealthservice', 'msmpeng', 'nissrv', 'spoolsv', 'audiodg', 'dllhost', 'wmiprvse',
  'dashost', 'unsecapp', 'backgroundtaskhost', 'widgetservice', 'widgets', 'msedgewebview2',
  'powershell', 'pwsh', 'cmd', 'tasklist', 'sn_telemetry', 'electron', 'skullneels-pc-suite'
]);

// Strict non-game executable denylist — blocks crash handlers, launchers, redists, web helpers,
// mod tools, dedicated servers, editors, benchmarks, SDK utilities, and anti-cheat agents.
const SKIP_EXE_RE = /(unins|setup|install|redist|vcredist|dxsetup|crash|crashpad|unitycrashhandler|reporter|bugreport|senddmp|updater|patcher|launcher|bootstrap|anticheat|easyanticheat|eac_|battleye|beclient|beservice|vgc|vgtray|punkbuster|pbsvc|helper|overlay|cefsubprocess|qtwebengine|webhelper|webview|browser|ueprereq|prereq|dotnet|python|node\.exe|java\.exe|ffmpeg|ffprobe|7z|7za|winrar|curl|wget|git\.exe|perl|ruby|modmanager|modloader|editor|sdk|dedicated[-_]?server|(?:^|[._-])server(?:$|[._-])|benchmark|configtool|settings|setupwizard|tool|daemon|service|(?:^|[._-])agent(?:$|[._-]|svc|service|helper)|diag|telemetry|uploader|downloader|repair|verify|cleanup|activation|drm|steamerrorreporter|epicwebhelper|riotclient|uplay|ubisoftconnect|eaapp|eadesktop|(?:^|[._-])origin(?:$|[._-]|web|client|crash|helper|installer)|battle\.net|gogalaxy|galaxyclient|xboxapp|gamingservices|nvidia|geforce|amd|radeon|icue|razer|logitech|lghub|logioptions|logi_|discord|obs64|obs32|blizzarderror|blizzardbrowser|systemsurvey|eac_launcher|start_protected_game)/i;

// Non-game Steam app manifests (runtimes, soundtracks, tools, wallpaper utilities, dedicated servers)
const SKIP_STEAM_APP_RE = /(Steamworks Common Redistributables|Proton |Steam Linux Runtime|SteamVR|Soundtrack|Original Score|Artbook|Dedicated Server|SDK|Authoring Tools|Modding Tools|Wallpaper Engine|Lossless Scaling|3DMark|PCMark|Blender|Aseprite|OBS Studio|VTube Studio|Borderless Gaming|Controller Companion|CrossOver)/i;

const SKIP_DIR_RE = /^(_commonredist|redist|directx|dotnet|vcredist|easyanticheat|battleye|logs|crash|crashpad|saved|__pycache__|support|installers|prerequisites|sdk|tools|editor|modtools|soundtrack|artbook|bonus|dlc_extras|cef|chromium|webview|locales|node_modules|directxredist|installer)$/i;

function getProfilesPath(userDataPath) {
  return appPaths.getCanonicalFilePath(PROFILE_FILE_NAME, userDataPath);
}

function getDigestsPath(userDataPath) {
  return appPaths.getCanonicalFilePath(DIGEST_FILE_NAME, userDataPath);
}

function getWatcherSettingsPath(userDataPath) {
  return appPaths.getCanonicalFilePath(WATCHER_SETTINGS_FILE_NAME, userDataPath);
}

// Read-only watcher blocklist: blocks OS core, anti-cheat agents/drivers, and launcher shells
// WITHOUT falsely blocking real game client executables (e.g., VALORANT-Win64-Shipping.exe, RobloxPlayerBeta.exe).
// Remember: per-game profiles NEVER open handles, kill, trim, or modify game processes.
const DISALLOWED_PROFILE_PROCESS_RE = new RegExp(
  '^(?:' +
  'system|idle|registry|memory compression|ntoskrnl|smss|csrss|wininit|services|lsass|lsaiso|dwm|audiodg|svchost|winlogon|fontdrvhost|sihost|msmpeng|nissrv|securityhealth.*|smartscreen|skullneel.*|sn_telemetry.*|' +
  'vgc|vgk|vgtray|vanguard.*|faceit(?:client|service|ac).*|easyanticheat.*|eac(?:_.*|launcher.*)?|beservice.*|bedaisy.*|beclient.*|battleye.*|ricochet.*|randgrid.*|pnkbstr.*|punkbuster.*|nprotect.*|gameguard.*|npgg.*|gamemon.*|xhunter.*|wellbia.*|xigncode.*|hoyokprotect.*|mhyprot.*|sguard.*|tenprotect.*|ace-guard.*|anti-cheat-expert.*|equ8.*|neac.*|akros.*|esportal.*|challengermode.*|fairfight.*|eaanticheat.*|javelin.*|blackcipher.*|nexonguard.*|denuvo.*|esea.*|eseadriver.*|hyperion.*|byfron.*|.*anti[-_]?cheat.*|' +
  'steam|steamservice|steamwebhelper|steamerrorreporter|riotclient.*|epicgameslauncher|epicwebhelper|battle\\.net|battlenet|eadesktop|eabackgroundservice|ealauncher|origin|ubisoftconnect|upc|uplay|galaxyclient|galaxycommunication|gamingservices.*|xboxapp|xboxpcapp' +
  ')$',
  'i'
);

function isDisallowedGameProfileProcess(name) {
  const token = path.basename(String(name || '').trim()).replace(/\.exe$/i, '').trim().toLowerCase();
  if (!token) return true;
  if (IGNORED_SYSTEM_PROCESSES.has(token)) return true;
  return DISALLOWED_PROFILE_PROCESS_RE.test(token);
}

/**
 * Sanitizes and normalizes a per-game profile entry.
 * Strictly read-only foreground watcher rules — never modifies game processes or anti-cheat services.
 */
function normalizeGameProfile(raw, idx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const rawProc = String(raw.processName || '').trim();
  if (!rawProc || !PROCESS_NAME_RE.test(rawProc)) return null;
  const baseProc = path.basename(rawProc).replace(/\.exe$/i, '').trim();
  if (!baseProc || isDisallowedGameProfileProcess(baseProc)) return null;

  const powerPlan = VALID_POWER_PLANS.has(raw.powerPlan) ? raw.powerPlan : 'unchanged';
  const hudCorner = VALID_HUD_CORNERS.has(raw.hudCorner) ? raw.hudCorner : 'unchanged';
  const priorityMode = VALID_PRIORITY_MODES.has(raw.priorityMode)
    ? raw.priorityMode
    : (powerPlan !== 'unchanged' ? 'high_foreground' : 'unchanged');
  const gamingUltraMode = raw.gamingUltraMode !== undefined
    ? Boolean(raw.gamingUltraMode)
    : powerPlan === 'ultimate_performance';

  const hudMode = VALID_HUD_MODES.has(raw.hudMode) ? raw.hudMode : 'default';
  const hudExplicitlyHidden = hudCorner === 'hidden' || hudMode === 'off';
  const autoShowHud = hudExplicitlyHidden
    ? false
    : (raw.autoShowHud !== undefined ? Boolean(raw.autoShowHud) : true);

  return {
    id: String(raw.id || `gp-${baseProc.toLowerCase()}-${idx}`).slice(0, 64),
    name: String(raw.name || baseProc).trim().slice(0, 80),
    processName: `${baseProc}.exe`,
    enabled: raw.enabled !== false,
    powerPlan,
    priorityMode,
    gamingUltraMode,
    hudCorner,
    hudMode,
    dnsPresetId: String(raw.dnsPresetId || 'unchanged').trim().slice(0, 64),
    autoShowHud,
    notes: String(raw.notes || '').trim().slice(0, 180)
  };
}

const profilesMemoryCache = new Map();

function loadGameProfiles(userDataPath) {
  const file = getProfilesPath(userDataPath);
  try {
    const stat = fs.statSync(file);
    const hit = profilesMemoryCache.get(file);
    if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) {
      return hit.profiles.map((p) => ({ ...p }));
    }
    const raw = readJsonResilientSync(file, []);
    const parsed = Array.isArray(raw)
      ? raw.map((item, idx) => normalizeGameProfile(item, idx)).filter(Boolean)
      : [];
    profilesMemoryCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, profiles: parsed });
    return parsed.map((p) => ({ ...p }));
  } catch {
    profilesMemoryCache.delete(file);
    const raw = readJsonResilientSync(file, []);
    if (!Array.isArray(raw)) return [];
    return raw.map((item, idx) => normalizeGameProfile(item, idx)).filter(Boolean);
  }
}

function saveGameProfiles(profiles, userDataPath) {
  const file = getProfilesPath(userDataPath);
  const clean = (Array.isArray(profiles) ? profiles : [])
    .slice(0, 64)
    .map((item, idx) => normalizeGameProfile(item, idx))
    .filter(Boolean);
  writeJsonAtomicSync(file, clean);
  profilesMemoryCache.delete(file);
  suiteLogger.info('game-profiles', `Saved ${clean.length} per-game profile(s).`);
  return { success: true, profiles: clean };
}

function loadWatcherSettings(userDataPath) {
  const raw = readJsonResilientSync(getWatcherSettingsPath(userDataPath), null);
  return {
    watcherEnabled: raw && typeof raw.watcherEnabled === 'boolean' ? raw.watcherEnabled : true,
    postGameDigestEnabled: raw && typeof raw.postGameDigestEnabled === 'boolean' ? raw.postGameDigestEnabled : true
  };
}

function saveWatcherSettings(patch, userDataPath) {
  const current = loadWatcherSettings(userDataPath);
  const next = {
    watcherEnabled: typeof patch?.watcherEnabled === 'boolean' ? patch.watcherEnabled : current.watcherEnabled,
    postGameDigestEnabled: typeof patch?.postGameDigestEnabled === 'boolean' ? patch.postGameDigestEnabled : current.postGameDigestEnabled
  };
  writeJsonAtomicSync(getWatcherSettingsPath(userDataPath), next);
  return next;
}

function loadSessionDigests(userDataPath) {
  const raw = readJsonResilientSync(getDigestsPath(userDataPath), []);
  return Array.isArray(raw) ? raw.slice(0, MAX_DIGESTS) : [];
}

function appendSessionDigest(digest, userDataPath) {
  if (!digest || typeof digest !== 'object') return [];
  const existing = loadSessionDigests(userDataPath);
  const next = [digest, ...existing].slice(0, MAX_DIGESTS);
  writeJsonAtomicSync(getDigestsPath(userDataPath), next);
  return next;
}

function clearSessionDigests(userDataPath) {
  writeJsonAtomicSync(getDigestsPath(userDataPath), []);
  return { success: true, cleared: true };
}

/**
 * Pure read-only foreground watcher matcher.
 * Given the currently active foreground process name (from user-mode GetForegroundWindow/telemetry),
 * returns the matched enabled game profile or null.
 */
function evaluateActiveGameProfile(foregroundProcessName, profiles = []) {
  const proc = String(foregroundProcessName || '').trim().toLowerCase().replace(/\.exe$/i, '');
  if (!proc || !Array.isArray(profiles) || profiles.length === 0) {
    return { matched: false, profile: null };
  }
  if (isDisallowedGameProfileProcess(proc)) {
    return { matched: false, profile: null };
  }
  for (const p of profiles) {
    if (!p || p.enabled === false) continue;
    const target = String(p.processName || '').trim().toLowerCase().replace(/\.exe$/i, '');
    if (target && target === proc) {
      return { matched: true, profile: p };
    }
  }
  return { matched: false, profile: null };
}

/**
 * Computes a comprehensive post-game session digest from collected telemetry ticks.
 */
function buildSessionDigest(session) {
  const samples = Array.isArray(session?.samples) ? session.samples : [];
  const validFts = samples
    .map(s => Number(s.frameTimeMs))
    .filter(v => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);

  const count = validFts.length;
  const avgFt = count > 0 ? validFts.reduce((a, b) => a + b, 0) / count : 0;
  const medianFt = count > 0 ? validFts[Math.floor(count / 2)] : 0;
  const p99Ft = count > 0 ? validFts[Math.min(count - 1, Math.floor(count * 0.99))] : 0;
  const p999Ft = count > 0 ? validFts[Math.min(count - 1, Math.floor(count * 0.999))] : 0;
  const stutterThreshold = Math.max(medianFt * 2.0, medianFt + 12);
  const stutterCount = count > 0 ? samples.filter(s => Number(s.frameTimeMs) >= stutterThreshold).length : 0;
  const stutterRatePct = count > 0 ? Number(((stutterCount / count) * 100).toFixed(1)) : 0;

  const cpuTemps = samples.map(s => Number(s.cpuTemp)).filter(v => Number.isFinite(v) && v > 0);
  const gpuTemps = samples.map(s => Number(s.gpuTemp)).filter(v => Number.isFinite(v) && v > 0);
  const cpuLoads = samples.map(s => Number(s.cpuUsage)).filter(v => Number.isFinite(v) && v >= 0);
  const gpuLoads = samples.map(s => Number(s.gpuUsage)).filter(v => Number.isFinite(v) && v >= 0);
  const peakCpuTemp = cpuTemps.length > 0 ? Math.round(Math.max(...cpuTemps)) : null;
  const peakGpuTemp = gpuTemps.length > 0 ? Math.round(Math.max(...gpuTemps)) : null;
  const avgCpuUsage = cpuLoads.length > 0 ? Math.round(cpuLoads.reduce((a, b) => a + b, 0) / cpuLoads.length) : null;
  const avgGpuUsage = gpuLoads.length > 0 ? Math.round(gpuLoads.reduce((a, b) => a + b, 0) / gpuLoads.length) : null;
  const vramMbs = samples.map(s => Number(s.vramUsedMB)).filter(v => Number.isFinite(v) && v > 0);
  const vramPcts = samples.map(s => Number(s.vramPercent)).filter(v => Number.isFinite(v) && v >= 0);
  const peakVramMB = vramMbs.length > 0 ? Math.round(Math.max(...vramMbs)) : null;
  const peakVramPercent = vramPcts.length > 0 ? Math.round(Math.max(...vramPcts)) : null;
  const throttleEvents = samples.filter(s => Boolean(s.throttled) || Number(s.cpuTemp) >= 92 || Number(s.gpuTemp) >= 85).length;

  const endedAt = Date.now();
  const startedAt = Number(session?.startedAt) || endedAt;
  const durationSec = Math.max(1, Math.round((endedAt - startedAt) / 1000));
  const appliedActions = Array.isArray(session?.appliedActions) ? session.appliedActions : [];
  const detectionSource = String(session?.detectionSource || 'etw-fps');
  const revertedCleanly = typeof session?.revertedCleanly === 'boolean' ? session.revertedCleanly : true;
  const revertError = session?.revertError ? String(session.revertError).slice(0, 240) : '';

  const smoothnessGrade = count === 0
    ? (samples.length > 0 ? 'Thermal & Load Logged' : 'Session Verified')
    : stutterRatePct <= 0.5 ? 'Silky Smooth'
    : stutterRatePct <= 2.5 ? 'Good Pacing'
    : stutterRatePct <= 6.0 ? 'Occasional Stutters'
    : 'Heavy Hitching';

  return {
    id: `digest-${endedAt}-${Math.random().toString(36).slice(2, 6)}`,
    gameName: String(session?.gameName || session?.processName || 'Game Session'),
    processName: String(session?.processName || ''),
    profileId: session?.profileId || null,
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    durationSec,
    sampleCount: count,
    telemetrySampleCount: samples.length,
    avgFps: avgFt > 0 ? Math.round(1000 / avgFt) : 0,
    fps1Low: p99Ft > 0 ? Math.round(1000 / p99Ft) : 0,
    fps01Low: p999Ft > 0 ? Math.round(1000 / p999Ft) : 0,
    avgFrameTimeMs: count > 0 ? Number(avgFt.toFixed(2)) : 0,
    stutterCount,
    stutterRatePct,
    peakCpuTemp,
    peakGpuTemp,
    peakVramMB,
    peakVramPercent,
    avgCpuUsage,
    avgGpuUsage,
    throttleEvents,
    smoothnessGrade,
    appliedActions,
    detectionSource,
    revertedCleanly,
    revertError
  };
}

/**
 * Pure CSV parser for native Windows `tasklist.exe /FO CSV /NH` output.
 * Extracts normalized lowercase process names (without `.exe`) in O(n) with zero PowerShell overhead.
 */
function parseTasklistCsvNames(csvOutput = '') {
  const names = new Set();
  const lines = String(csvOutput || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line[0] !== '"') continue;
    const endQuote = line.indexOf('"', 1);
    if (endQuote <= 1) continue;
    const imageName = line.slice(1, endQuote).trim();
    if (!imageName) continue;
    const base = imageName.replace(/\.exe$/i, '').trim().toLowerCase();
    if (base) names.add(base);
  }
  return names;
}

/**
 * 100% user-mode, zero-CPU-spike targeted process probe.
 * Uses native Windows `tasklist.exe /FO CSV /NH` (~0.1% CPU, zero PowerShell/C# JIT spikes)
 * filtered strictly to the user's configured game profile executables.
 * Zero hooks, zero memory reads, zero kernel drivers.
 */
function pollForegroundAndConfiguredGames(profileProcessNames = []) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({ foregroundProcess: '', runningMatched: [] });
      return;
    }
    const cleanTargets = [...new Set(
      (Array.isArray(profileProcessNames) ? profileProcessNames : [])
        .map((n) => path.basename(String(n || '').trim()).replace(/\.exe$/i, ''))
        .filter((n) => n && /^[a-zA-Z0-9._\- ]{2,96}$/.test(n) && !isDisallowedGameProfileProcess(n))
    )].slice(0, 64);

    if (cleanTargets.length === 0) {
      resolve({ foregroundProcess: '', runningMatched: [] });
      return;
    }

    const targetMap = new Map(cleanTargets.map((n) => [n.toLowerCase(), n]));
    // Targeted kernel-side IMAGENAME filter when watching a single active game minimizes CPU/IPC overhead.
    const args = cleanTargets.length === 1
      ? ['/FI', `IMAGENAME eq ${cleanTargets[0]}.exe`, '/FO', 'CSV', '/NH']
      : ['/FO', 'CSV', '/NH'];

    execFile(
      resolveSystemBinary('tasklist.exe'),
      args,
      { timeout: 2500, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          resolve({ foregroundProcess: '', runningMatched: [] });
          return;
        }
        try {
          const runningSet = parseTasklistCsvNames(stdout);
          const matched = [];
          for (const [lower, original] of targetMap.entries()) {
            if (runningSet.has(lower)) matched.push(original);
          }
          resolve({ foregroundProcess: '', runningMatched: matched });
        } catch {
          resolve({ foregroundProcess: '', runningMatched: [] });
        }
      }
    );
  });
}

/**
 * Stateful, 100% user-mode foreground & running-process game profile watcher.
 * Driven by BOTH ETW telemetry ticks AND lightweight user-mode foreground/process polling
 * so games are detected even when ETW FPS is inactive or the main app window is minimized.
 */
function createGameProfileWatcher(options = {}) {
  const userDataPath = options.userDataPath;
  const onApplyProfile = typeof options.onApplyProfile === 'function' ? options.onApplyProfile : async () => ({ applied: [] });
  const onRevertProfile = typeof options.onRevertProfile === 'function' ? options.onRevertProfile : async () => ({ reverted: true });
  const capturePreApplyBaseline = typeof options.capturePreApplyBaseline === 'function' ? options.capturePreApplyBaseline : null;
  const onDetectOrphanedOsState = typeof options.onDetectOrphanedOsState === 'function' ? options.onDetectOrphanedOsState : null;
  const transitionTimeoutMs = Number(options.transitionTimeoutMs) > 0 ? Number(options.transitionTimeoutMs) : 25000;
  const runWithTimeout = (promise, label) => {
    let timer = null;
    const timeout = new Promise((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(transitionTimeoutMs / 1000)}s`)), transitionTimeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
    });
    return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  };
  const onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : () => {};
  const onSessionDigest = typeof options.onSessionDigest === 'function' ? options.onSessionDigest : () => {};
  const getLatestTelemetry = typeof options.getLatestTelemetry === 'function' ? options.getLatestTelemetry : () => null;
  const pollProcessFn = typeof options.pollProcessFn === 'function' ? options.pollProcessFn : pollForegroundAndConfiguredGames;
  const enableBackgroundPolling = options.enableBackgroundPolling !== undefined
    ? Boolean(options.enableBackgroundPolling)
    : process.platform === 'win32';
  const checkRunningOnRecover = options.checkRunningOnRecover !== undefined
    ? Boolean(options.checkRunningOnRecover)
    : enableBackgroundPolling;
  const pollIntervalMs = Number.isInteger(options.pollIntervalMs) && options.pollIntervalMs >= 500
    ? options.pollIntervalMs
    : BACKGROUND_POLL_INTERVAL_MS;
  const activePollIntervalMs = Number.isInteger(options.activePollIntervalMs) && options.activePollIntervalMs >= 500
    ? options.activePollIntervalMs
    : Math.min(pollIntervalMs, ACTIVE_POLL_INTERVAL_MS);
  const exitDebounceTicks = Number.isInteger(options.exitDebounceTicks) && options.exitDebounceTicks >= 1
    ? options.exitDebounceTicks
    : EXIT_DEBOUNCE_TICKS;
  const minDigestSamples = Number.isInteger(options.minDigestSamples) && options.minDigestSamples >= 1
    ? options.minDigestSamples
    : 1;

  let settings = loadWatcherSettings(userDataPath);
  /** @type {{ profile: any, startedAt: number, baseline: any, samples: any[], missCount: number, appliedActions: string[], detectionSource: string, manual: boolean, failedDigestLogged?: boolean } | null} */
  let activeSession = null;
  let lastTransitionAt = '';
  let lastError = '';
  let transitionInFlight = false;
  let transitionState = 'idle'; // 'idle' | 'engaging' | 'reverting'
  let pendingRevert = null; // { reason: string } | null
  let pendingEngage = null; // { profile: any, detectionSource: string, manual: boolean } | null
  let pollInFlight = false;
  let backgroundActive = true;
  let pollTimer = null;
  let currentPollIntervalMs = 0;

  let lastRevertFailed = false;
  let applyAttemptSeq = 0;

  const getBaselinePath = () => {
    const dir = userDataPath || appPaths.getCanonicalUserDataDir();
    return path.join(dir, ACTIVE_BASELINE_FILE_NAME);
  };
  const persistActiveBaseline = (profile, baseline, status = 'active') => {
    if (!userDataPath || !baseline || typeof baseline !== 'object') return;
    try {
      writeJsonAtomicSync(getBaselinePath(), {
        status,
        profile: { id: profile?.id || '', name: profile?.name || 'Game', processName: profile?.processName || '' },
        baseline,
        savedAt: new Date().toISOString()
      });
    } catch (err) {
      suiteLogger.warn('game-watcher', `Could not persist active baseline: ${err?.message || err}`);
    }
  };
  const clearActiveBaseline = () => {
    if (!userDataPath) return;
    try {
      const p = getBaselinePath();
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {}
  };
  const drainPendingTransitions = () => {
    if (transitionInFlight) return;
    if (pendingRevert && activeSession) {
      const rev = pendingRevert;
      pendingRevert = null;
      void revertActiveSession(rev.reason);
      return;
    }
    pendingRevert = null;
    if (pendingEngage) {
      const next = pendingEngage;
      pendingEngage = null;
      void engageProfile(next.profile, next.detectionSource, { manual: next.manual });
    }
  };

  function recordTelemetrySample(stats) {
    if (!activeSession || !stats || typeof stats !== 'object') return;
    const fps = Number(stats.fps);
    const ft = Number(stats.avgFrameTimeMs) || (fps > 0 ? Number((1000 / fps).toFixed(2)) : 0);
    const cpuTemp = Number.isFinite(Number(stats.cpuTemp)) && Number(stats.cpuTemp) > 0 ? Number(stats.cpuTemp) : null;
    const gpuTemp = Number.isFinite(Number(stats.gpuTemp)) && Number(stats.gpuTemp) > 0 ? Number(stats.gpuTemp) : null;
    const cpuUsage = Number.isFinite(Number(stats.cpuUsage)) ? Number(stats.cpuUsage) : null;
    const gpuUsage = Number.isFinite(Number(stats.gpuUsage)) ? Number(stats.gpuUsage) : null;
    const vramUsedMB = Number.isFinite(Number(stats.vramUsedMB)) && Number(stats.vramUsedMB) > 0
      ? Number(stats.vramUsedMB)
      : (Number.isFinite(Number(stats.gpuVramUsedMB)) && Number(stats.gpuVramUsedMB) > 0 ? Number(stats.gpuVramUsedMB) : null);
    const vramPercent = Number.isFinite(Number(stats.vramPercent)) && Number(stats.vramPercent) >= 0
      ? Number(stats.vramPercent)
      : (Number.isFinite(Number(stats.gpuVramPercent)) && Number(stats.gpuVramPercent) >= 0 ? Number(stats.gpuVramPercent) : null);
    if (ft > 0 || cpuTemp !== null || gpuTemp !== null || cpuUsage !== null || gpuUsage !== null || vramUsedMB !== null || vramPercent !== null) {
      activeSession.samples.push({
        ts: Date.now(),
        fps: fps > 0 ? fps : 0,
        frameTimeMs: ft,
        cpuTemp,
        gpuTemp,
        cpuUsage,
        gpuUsage,
        vramUsedMB,
        vramPercent,
        throttled: (cpuTemp !== null && cpuTemp >= 92) || (gpuTemp !== null && gpuTemp >= 85)
      });
      if (activeSession.samples.length > 600) {
        activeSession.samples.splice(0, activeSession.samples.length - 600);
      }
    }
  }

  function getStatus(preloadedProfiles) {
    const profiles = Array.isArray(preloadedProfiles) ? preloadedProfiles : loadGameProfiles(userDataPath);
    const enabledProfilesCount = profiles.filter((p) => p && p.enabled !== false).length;
    return {
      watcherEnabled: settings.watcherEnabled,
      postGameDigestEnabled: settings.postGameDigestEnabled,
      enabledProfilesCount,
      pollingActive: Boolean(pollTimer),
      transitionState,
      activeProfile: activeSession ? {
        id: activeSession.profile.id,
        name: activeSession.profile.name,
        processName: activeSession.profile.processName,
        powerPlan: activeSession.profile.powerPlan,
        priorityMode: activeSession.profile.priorityMode || 'unchanged',
        gamingUltraMode: Boolean(activeSession.profile.gamingUltraMode),
        hudCorner: activeSession.profile.hudCorner,
        hudMode: activeSession.profile.hudMode || 'default',
        dnsPresetId: activeSession.profile.dnsPresetId || 'unchanged',
        startedAt: new Date(activeSession.startedAt).toISOString(),
        sampleCount: activeSession.samples.length,
        appliedActions: activeSession.appliedActions,
        detectionSource: activeSession.detectionSource,
        manual: Boolean(activeSession.manual)
      } : null,
      lastTransitionAt,
      lastError,
      recentDigestsCount: loadSessionDigests(userDataPath).length
    };
  }

  function syncPollingTimer(preloadedProfiles) {
    const profiles = Array.isArray(preloadedProfiles) ? preloadedProfiles : loadGameProfiles(userDataPath);
    const hasEnabled = profiles.some((p) => p && p.enabled !== false);
    const shouldPoll = enableBackgroundPolling && backgroundActive && settings.watcherEnabled && (hasEnabled || Boolean(activeSession && !activeSession.manual));
    const desiredInterval = (activeSession && !activeSession.manual) ? activePollIntervalMs : pollIntervalMs;
    if (shouldPoll && (!pollTimer || currentPollIntervalMs !== desiredInterval)) {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      currentPollIntervalMs = desiredInterval;
      pollTimer = setInterval(() => {
        void runBackgroundPollOnce();
      }, desiredInterval);
      if (typeof pollTimer.unref === 'function') pollTimer.unref();
    } else if (!shouldPoll && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
      currentPollIntervalMs = 0;
    }
  }

  async function engageProfile(profile, detectionSource = 'etw-fps', { manual = false } = {}) {
    if (!profile) return { success: false, error: 'Missing profile.' };
    if (transitionInFlight) {
      // Queue instead of dropping rapid game launches or switches while a previous revert/apply settles.
      pendingRevert = null;
      pendingEngage = { profile, detectionSource, manual: Boolean(manual) };
      return { success: true, queued: true, status: getStatus() };
    }
    if (activeSession && activeSession.profile.id === profile.id) {
      activeSession.missCount = 0;
      return { success: true, status: getStatus() };
    }
    if (activeSession) {
      // Revert previous session baseline first; abort switching if revert fails so baselines never leak
      await revertActiveSession('switched-game');
      if (lastRevertFailed) {
        return {
          success: false,
          error: lastError || 'Failed to revert previous game profile.',
          status: getStatus()
        };
      }
    }
    transitionInFlight = true;
    transitionState = 'engaging';
    pendingRevert = null;
    lastError = '';
    const attemptToken = ++applyAttemptSeq;
    let attemptTimedOut = false;
    try { onStateChange(getStatus()); } catch {}
    // Write a crash-proof pre-apply intent marker BEFORE mutating Windows settings so a crash or
    // power loss mid-apply is still detected and cleanly reconciled on the next launch.
    let preBaseline = {};
    if (capturePreApplyBaseline) {
      try {
        const snap = capturePreApplyBaseline(profile);
        if (snap && typeof snap === 'object') preBaseline = snap;
      } catch {}
    }
    persistActiveBaseline(profile, preBaseline, 'applying');
    try {
      const guardedApply = Promise.resolve(onApplyProfile(profile)).then((res) => {
        if (attemptTimedOut || attemptToken !== applyAttemptSeq) {
          // Late apply finished after timeout/cancellation: ignore and attempt clean rollback if baseline returned
          suiteLogger.warn('game-watcher', `Ignoring late apply completion for "${profile.name}".`);
          if (res && res.baseline) {
            try { Promise.resolve(onRevertProfile(profile, res.baseline, 'late-apply-rollback')).catch(() => {}); } catch {}
          }
          return null;
        }
        return res;
      });
      const applyRes = await runWithTimeout(guardedApply, 'Profile apply').catch((err) => {
        attemptTimedOut = true;
        throw err;
      });
      if (!applyRes && attemptTimedOut) {
        throw new Error('Profile apply timed out');
      }
      const appliedActions = Array.isArray(applyRes?.applied)
        ? applyRes.applied
        : (Array.isArray(applyRes?.appliedActions) ? applyRes.appliedActions : []);
      if (applyRes?.error) {
        lastError = String(applyRes.error);
      }
      const baseline = applyRes?.baseline || null;
      activeSession = {
        profile,
        startedAt: Date.now(),
        baseline,
        appliedActions,
        detectionSource,
        manual: Boolean(manual),
        samples: [],
        missCount: 0,
        failedDigestLogged: false
      };
      if (baseline) {
        persistActiveBaseline(profile, baseline, 'active');
      } else {
        clearActiveBaseline();
      }
      const latestHw = getLatestTelemetry();
      if (latestHw) recordTelemetrySample(latestHw);
      lastTransitionAt = new Date().toISOString();
      suiteLogger.info('game-watcher', `Engaged profile "${profile.name}" (${detectionSource}) for ${profile.processName}.`, {
        powerPlan: profile.powerPlan,
        gamingUltraMode: Boolean(profile.gamingUltraMode),
        hudCorner: profile.hudCorner,
        hudMode: profile.hudMode || 'default',
        appliedActions
      });
      transitionState = 'idle';
      syncPollingTimer();
      return { success: true, appliedActions, status: getStatus() };
    } catch (err) {
      attemptTimedOut = true;
      lastError = err?.message || String(err);
      suiteLogger.warn('game-watcher', `Failed to apply profile "${profile.name}": ${lastError}`);
      transitionState = 'idle';
      return { success: false, error: lastError, status: getStatus() };
    } finally {
      transitionInFlight = false;
      transitionState = 'idle';
      try { onStateChange(getStatus()); } catch {}
      drainPendingTransitions();
    }
  }

  async function revertActiveSession(reason = 'game-exited') {
    if (transitionInFlight) {
      // Never drop a game-exit revert triggered while PowerShell apply is still completing.
      if (transitionState === 'engaging' || activeSession) {
        pendingEngage = null;
        pendingRevert = { reason };
      }
      return null;
    }
    if (!activeSession) return null;
    transitionInFlight = true;
    transitionState = 'reverting';
    lastRevertFailed = false;
    const ended = activeSession;
    activeSession = null;
    let digest = null;
    try { onStateChange(getStatus()); } catch {}
    try {
      const revertRes = await runWithTimeout(onRevertProfile(ended.profile, ended.baseline, reason), 'Profile revert');
      if (revertRes && revertRes.error) {
        lastRevertFailed = true;
        lastError = String(revertRes.error);
        // Keep activeSession & baseline intact so recovery or retry can restore the user's baseline
        activeSession = ended;
        suiteLogger.warn('game-watcher', `Revert returned error for "${ended.profile.name}": ${lastError}`);
        if (settings.postGameDigestEnabled && !ended.failedDigestLogged) {
          ended.failedDigestLogged = true;
          const failDigest = buildSessionDigest({
            gameName: ended.profile.name,
            processName: ended.profile.processName,
            profileId: ended.profile.id,
            startedAt: ended.startedAt,
            samples: ended.samples,
            appliedActions: ended.appliedActions,
            detectionSource: ended.detectionSource,
            revertedCleanly: false,
            revertError: lastError
          });
          appendSessionDigest(failDigest, userDataPath);
          try { onSessionDigest(failDigest); } catch {}
        }
        return null;
      }
      clearActiveBaseline();
      lastTransitionAt = new Date().toISOString();
      suiteLogger.info('game-watcher', `Reverted profile "${ended.profile.name}" (${reason}).`);

      const durationSec = Math.max(1, Math.round((Date.now() - ended.startedAt) / 1000));
      const enoughData = ended.samples.length >= minDigestSamples || durationSec >= 3 || ended.manual;
      if (settings.postGameDigestEnabled && enoughData) {
        digest = buildSessionDigest({
          gameName: ended.profile.name,
          processName: ended.profile.processName,
          profileId: ended.profile.id,
          startedAt: ended.startedAt,
          samples: ended.samples,
          appliedActions: ended.appliedActions,
          detectionSource: ended.detectionSource,
          revertedCleanly: true,
          revertError: ''
        });
        appendSessionDigest(digest, userDataPath);
        try { onSessionDigest(digest); } catch {}
      }
      // Opt-in Gaming Session History (zero writes/overhead when disabled)
      try {
        if (sessionHistory.isGamingSessionHistoryEnabled({ userDataPath })) {
          const histSource = digest || buildSessionDigest({
            gameName: ended.profile.name,
            processName: ended.profile.processName,
            profileId: ended.profile.id,
            startedAt: ended.startedAt,
            samples: ended.samples,
            appliedActions: ended.appliedActions,
            detectionSource: ended.detectionSource,
            revertedCleanly: true,
            revertError: ''
          });
          sessionHistory.recordGamingSession({
            gameName: histSource.gameName,
            profileId: histSource.profileId,
            timestamp: histSource.endedAt,
            durationSec: histSource.durationSec,
            avgFps: histSource.avgFps || null,
            fps1Low: histSource.fps1Low || null,
            fps01Low: histSource.fps01Low || null,
            peakCpuTempC: histSource.peakCpuTemp,
            peakGpuTempC: histSource.peakGpuTemp,
            activeProfile: ended.profile.name || ended.profile.id || null,
            ultraEnabled: Boolean(ended.profile.gamingUltra || ended.appliedActions?.includes?.('gaming_ultra'))
          }, { userDataPath });
        }
      } catch {}
    } catch (err) {
      lastRevertFailed = true;
      lastError = err?.message || String(err);
      activeSession = ended;
      suiteLogger.warn('game-watcher', `Failed to revert profile "${ended.profile.name}": ${lastError}`);
      if (settings.postGameDigestEnabled && !ended.failedDigestLogged) {
        ended.failedDigestLogged = true;
        const failDigest = buildSessionDigest({
          gameName: ended.profile.name,
          processName: ended.profile.processName,
          profileId: ended.profile.id,
          startedAt: ended.startedAt,
          samples: ended.samples,
          appliedActions: ended.appliedActions,
          detectionSource: ended.detectionSource,
          revertedCleanly: false,
          revertError: lastError
        });
        appendSessionDigest(failDigest, userDataPath);
        try { onSessionDigest(failDigest); } catch {}
      }
    } finally {
      transitionInFlight = false;
      transitionState = 'idle';
      syncPollingTimer();
      try { onStateChange(getStatus()); } catch {}
      drainPendingTransitions();
    }
    return digest;
  }

  async function recoverOrphanedSession() {
    if (!userDataPath || activeSession || transitionInFlight) return { recovered: false };
    const p = getBaselinePath();
    const hasFile = fs.existsSync(p);
    if (!hasFile) {
      if (!onDetectOrphanedOsState) return { recovered: false };
      try {
        const orphan = await runWithTimeout(onDetectOrphanedOsState(), 'Orphaned OS state check');
        if (!orphan || !orphan.orphaned) return { recovered: false };
        // If a configured game is currently running, avoid ripping the active tuning out from under it.
        if (checkRunningOnRecover) {
          const profiles = loadGameProfiles(userDataPath).filter((pr) => pr && pr.enabled !== false);
          if (profiles.length > 0) {
            const probe = await pollProcessFn(profiles.map((pr) => pr.processName));
            const running = Array.isArray(probe?.runningMatched) ? probe.runningMatched : [];
            if (running.length > 0 || probe?.foregroundProcess) {
              suiteLogger.info('game-watcher', 'Detected active OS session marker while a configured game is running; skipping orphan revert.');
              return { recovered: false, skippedActiveGame: true };
            }
          }
        }
        const res = await runWithTimeout(
          onRevertProfile(orphan.profile || { name: 'Previous Game' }, orphan.baseline || {}, 'crash-recovery-os-marker'),
          'Orphaned OS state recovery'
        );
        if (res && res.error) {
          lastError = String(res.error);
          return { recovered: false, error: lastError };
        }
        suiteLogger.info('game-watcher', 'Recovered and reverted orphaned OS tuning marker after missing baseline file.');
        return { recovered: true, reattached: false, fromOsMarker: true, error: '' };
      } catch (err) {
        lastError = err?.message || String(err);
        return { recovered: false, error: lastError };
      }
    }

    try {
      const saved = readJsonResilientSync(p, null);
      if (!saved || typeof saved !== 'object' || ((!saved.baseline || typeof saved.baseline !== 'object') && saved.status !== 'applying')) {
        clearActiveBaseline();
        return { recovered: false };
      }

      // If the profiled game is still running (e.g. PC Suite crashed mid-game and relaunched),
      // re-attach in-memory so we DO NOT rip tuning out from under an active game.
      const savedProc = String(saved.profile?.processName || '').trim();
      if (checkRunningOnRecover && savedProc) {
        try {
          const probe = await pollProcessFn([savedProc]);
          const fgMatch = probe?.foregroundProcess
            ? evaluateActiveGameProfile(probe.foregroundProcess, [saved.profile])
            : { matched: false };
          const runningList = Array.isArray(probe?.runningMatched) ? probe.runningMatched : [];
          const runMatch = runningList.some((proc) => evaluateActiveGameProfile(proc, [saved.profile]).matched);
          if (fgMatch.matched || runMatch) {
            const fullProfiles = loadGameProfiles(userDataPath);
            const fullProfile = fullProfiles.find((fp) => fp.id === saved.profile?.id)
              || normalizeGameProfile(saved.profile)
              || saved.profile;
            activeSession = {
              profile: fullProfile,
              startedAt: Date.parse(saved.savedAt) || Date.now(),
              baseline: saved.baseline || {},
              appliedActions: ['Re-attached after restart'],
              detectionSource: 'crash-reattach',
              manual: false,
              samples: [],
              missCount: 0,
              failedDigestLogged: false
            };
            persistActiveBaseline(fullProfile, activeSession.baseline, 'active');
            syncPollingTimer(fullProfiles);
            try { onStateChange(getStatus(fullProfiles)); } catch {}
            suiteLogger.info('game-watcher', `Re-attached to still-running game "${fullProfile.name}" after restart.`);
            return { recovered: true, reattached: true, error: '' };
          }
        } catch {}
      }

      // If the app crashed mid-apply (before baseline was enriched with OS restore fields),
      // check the lightweight OS marker to recover any partial mutation.
      let revertBaseline = saved.baseline || {};
      const hasSystemBaseline = Boolean(
        typeof revertBaseline.gamingUltraActive === 'boolean'
        || revertBaseline.previousSchemeGuid
        || revertBaseline.priorityBaseline
      );
      if (saved.status === 'applying' && !hasSystemBaseline && onDetectOrphanedOsState) {
        try {
          const orphan = await runWithTimeout(onDetectOrphanedOsState(), 'Mid-apply orphan check');
          if (orphan && orphan.orphaned && orphan.baseline) {
            revertBaseline = { ...revertBaseline, ...orphan.baseline };
          }
        } catch {}
      }

      const res = await runWithTimeout(onRevertProfile(saved.profile || { name: 'Previous Game' }, revertBaseline, 'crash-recovery'), 'Orphaned profile recovery');
      if (res && res.error) {
        lastError = String(res.error);
        suiteLogger.warn('game-watcher', `Orphaned profile recovery returned error; keeping baseline file: ${lastError}`);
        return { recovered: false, error: lastError };
      }
      clearActiveBaseline();
      suiteLogger.info('game-watcher', `Recovered and reverted orphaned profile "${saved.profile?.name || 'Previous Game'}" after unexpected exit.`);
      return { recovered: true, reattached: false, error: '' };
    } catch (err) {
      lastError = err?.message || String(err);
      suiteLogger.warn('game-watcher', `Orphaned profile recovery failed; keeping baseline file: ${lastError}`);
      return { recovered: false, error: lastError };
    }
  }

  let lastEtwMatchAt = 0;

  async function runBackgroundPollOnce() {
    if (pollInFlight || transitionInFlight || !settings.watcherEnabled) return getStatus();
    // Zero-spike optimization: if ETW FPS stream matched the active game within the last 4.5s, skip process poll
    if (activeSession && activeSession.detectionSource === 'etw-fps' && (Date.now() - lastEtwMatchAt) < 4500) {
      return getStatus();
    }
    const profiles = loadGameProfiles(userDataPath).filter((p) => p && p.enabled !== false);
    if (profiles.length === 0 && !activeSession) {
      syncPollingTimer(profiles);
      return getStatus(profiles);
    }
    pollInFlight = true;
    try {
      // When a non-manual session is active, target ONLY that game process for minimal overhead & fast exit detection.
      const probeTargets = (activeSession && !activeSession.manual && activeSession.profile?.processName)
        ? [activeSession.profile.processName]
        : profiles.map((p) => p.processName);
      const probe = await pollProcessFn(probeTargets);
      const matchCandidates = (activeSession && !activeSession.manual)
        ? [activeSession.profile, ...profiles.filter((p) => p.id !== activeSession.profile.id)]
        : profiles;
      const fgMatch = probe?.foregroundProcess ? evaluateActiveGameProfile(probe.foregroundProcess, matchCandidates) : { matched: false, profile: null };
      let matchedProfile = fgMatch.matched ? fgMatch.profile : null;
      let source = 'foreground-window';

      if (!matchedProfile && Array.isArray(probe?.runningMatched) && probe.runningMatched.length > 0) {
        // Keep activeSession sticky while its process is still running among multiple matched games
        if (activeSession) {
          for (const proc of probe.runningMatched) {
            const hit = evaluateActiveGameProfile(proc, [activeSession.profile]);
            if (hit.matched && hit.profile) {
              matchedProfile = activeSession.profile;
              source = activeSession.detectionSource || 'running-process';
              break;
            }
          }
        }
        if (!matchedProfile) {
          for (const proc of probe.runningMatched) {
            const hit = evaluateActiveGameProfile(proc, profiles);
            if (hit.matched && hit.profile) {
              matchedProfile = hit.profile;
              source = 'running-process';
              break;
            }
          }
        }
      }

      if (matchedProfile) {
        if (activeSession && activeSession.profile.id === matchedProfile.id) {
          activeSession.missCount = 0;
          const latestHw = getLatestTelemetry();
          if (latestHw) recordTelemetrySample(latestHw);
        } else if (!activeSession || !activeSession.manual) {
          await engageProfile(matchedProfile, source, { manual: false });
        }
      } else if (activeSession && !activeSession.manual) {
        activeSession.missCount += 1;
        if (activeSession.missCount >= exitDebounceTicks) {
          await revertActiveSession('game-exited');
        }
      }
    } catch (err) {
      suiteLogger.warn('game-watcher', `Background process poll error: ${err?.message || err}`);
    } finally {
      pollInFlight = false;
    }
    return getStatus();
  }

  function configure(patch = {}) {
    settings = saveWatcherSettings(patch, userDataPath);
    if (!settings.watcherEnabled && activeSession && !activeSession.manual) {
      void revertActiveSession('watcher-disabled');
    }
    syncPollingTimer();
    const status = getStatus();
    try { onStateChange(status); } catch {}
    return status;
  }

  function setBackgroundActive(active) {
    backgroundActive = Boolean(active);
    syncPollingTimer();
  }

  function notifyProfilesChanged(preloadedProfiles) {
    const profiles = Array.isArray(preloadedProfiles) ? preloadedProfiles : loadGameProfiles(userDataPath);
    syncPollingTimer(profiles);
    const status = getStatus(profiles);
    try { onStateChange(status); } catch {}
    return status;
  }

  async function engageProfileManually(profileId) {
    const profiles = loadGameProfiles(userDataPath);
    const target = profiles.find((p) => p.id === profileId);
    if (!target) {
      return { success: false, error: 'Game profile not found.' };
    }
    return await engageProfile(target, 'manual', { manual: true });
  }

  async function disengageActiveProfile(reason = 'manual-end') {
    if (!activeSession) {
      return { success: true, reverted: false, digest: null, status: getStatus() };
    }
    const digest = await revertActiveSession(reason);
    return { success: true, reverted: true, digest, status: getStatus() };
  }

  async function handleStatsTick(stats) {
    if (transitionInFlight) return getStatus();

    // If a manual session is active, always capture telemetry samples into it
    if (activeSession && activeSession.manual) {
      recordTelemetrySample(stats);
      return getStatus();
    }

    if (!settings.watcherEnabled) return getStatus();
    const fgApp = String(stats?.fpsApp || '').trim();
    const profiles = loadGameProfiles(userDataPath);
    const evalRes = evaluateActiveGameProfile(fgApp, profiles);

    if (evalRes.matched && evalRes.profile) {
      lastEtwMatchAt = Date.now();
      if (activeSession && activeSession.profile.id === evalRes.profile.id) {
        activeSession.missCount = 0;
        recordTelemetrySample(stats);
        return getStatus();
      }
      await engageProfile(evalRes.profile, 'etw-fps', { manual: false });
      recordTelemetrySample(stats);
      return getStatus();
    }

    // If background polling is running, let pollTimer confirm the process actually exited
    // (prevents false reverts during Alt-Tab/loading screens when ETW fpsApp goes blank).
    if (activeSession) {
      if (enableBackgroundPolling && pollTimer) {
        recordTelemetrySample(stats);
        return getStatus();
      }
      activeSession.missCount += 1;
      if (activeSession.missCount >= exitDebounceTicks) {
        await revertActiveSession('game-exited');
      }
    }
    return getStatus();
  }

  function destroy() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  syncPollingTimer();

  return {
    getStatus,
    configure,
    handleStatsTick,
    runBackgroundPollOnce,
    engageProfileManually,
    disengageActiveProfile,
    revertActiveSession,
    recoverOrphanedSession,
    setBackgroundActive,
    notifyProfilesChanged,
    destroy,
    getSessionDigests: () => loadSessionDigests(userDataPath),
    clearSessionDigests: () => clearSessionDigests(userDataPath)
  };
}

/**
 * Turns an executable name or full path (e.g., VALORANT-Win64-Shipping.exe)
 * into a clean human-readable game title.
 */
function suggestGameNameFromExe(exeNameOrPath) {
  const base = path.basename(String(exeNameOrPath || '').trim()).replace(/\.exe$/i, '').trim();
  if (!base) return '';
  const exact = KNOWN_GAME_TITLES[base.toLowerCase()];
  if (exact) return exact;

  const cleaned = base
    .replace(/[-_. ]?(win64|win32|wingdk|shipping|retail|dx11|dx12|vulkan|x64|x86|client|game)+$/gi, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned) return base;
  return cleaned
    .split(' ')
    .map((word) => (word.length <= 2 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(' ');
}

function parseSteamLibraryFolders(vdfText = '') {
  const dirs = [];
  const re = /"path"\s+"([^"]+)"/gi;
  let m;
  while ((m = re.exec(String(vdfText))) !== null) {
    const normalized = m[1].replace(/\\\\/g, '\\').trim();
    if (normalized) dirs.push(normalized);
  }
  return [...new Set(dirs)];
}

function parseSteamAppManifest(acfText = '') {
  const str = String(acfText || '');
  const appIdMatch = /"appid"\s+"(\d+)"/i.exec(str);
  const nameMatch = /"name"\s+"([^"]+)"/i.exec(str);
  const dirMatch = /"installdir"\s+"([^"]+)"/i.exec(str);
  const stateMatch = /"StateFlags"\s+"(\d+)"/i.exec(str);
  if (!nameMatch || !dirMatch) return null;
  const stateFlags = stateMatch ? Number(stateMatch[1]) : null;
  return {
    appId: appIdMatch ? appIdMatch[1].trim() : '',
    name: nameMatch[1].trim(),
    installDir: dirMatch[1].trim(),
    stateFlags: Number.isFinite(stateFlags) ? stateFlags : null
  };
}

function tokenizeName(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['the', 'of', 'and', 'edition', 'game', 'win64', 'shipping'].includes(t));
}

/**
 * 100% read-only Windows PE (Portable Executable) header inspector.
 * Reads up to 4 KB to parse DOS MZ -> e_lfanew -> PE\0\0 -> COFF Machine & OptionalHeader Subsystem.
 * Distinguishes real Windows GUI game binaries (Subsystem=2) from Console/CLI tools (Subsystem=3)
 * without executing or injecting into any binary.
 */
function inspectPeBinary(filePath) {
  const result = {
    validPe: false,
    isGui: false,
    isConsole: false,
    is64Bit: false,
    subsystem: 'UNKNOWN',
    machine: 0,
    sizeBytes: 0
  };
  if (!filePath) return result;
  let fd = null;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return result;
    result.sizeBytes = stat.size;
    if (stat.size < 64) return result;

    const readLen = Math.min(stat.size, 4096);
    const buf = Buffer.alloc(readLen);
    fd = fs.openSync(filePath, 'r');
    const bytesRead = fs.readSync(fd, buf, 0, readLen, 0);
    if (bytesRead < 64) return result;

    // DOS signature 'MZ'
    if (buf[0] !== 0x4D || buf[1] !== 0x5A) return result;
    const peOffset = buf.readUInt32LE(0x3C);
    if (peOffset < 64 || peOffset + 96 > bytesRead) return result;

    // PE signature 'PE\0\0'
    if (buf[peOffset] !== 0x50 || buf[peOffset + 1] !== 0x45 || buf[peOffset + 2] !== 0x00 || buf[peOffset + 3] !== 0x00) {
      return result;
    }

    const machine = buf.readUInt16LE(peOffset + 4);
    const optHeaderSize = buf.readUInt16LE(peOffset + 20);
    const optOffset = peOffset + 24;
    if (optHeaderSize < 70 || optOffset + 70 > bytesRead) return result;

    const magic = buf.readUInt16LE(optOffset);
    // 0x10B = PE32 (32-bit), 0x20B = PE32+ (64-bit)
    if (magic !== 0x10B && magic !== 0x20B) return result;

    const subsystemCode = buf.readUInt16LE(optOffset + 68);
    result.validPe = true;
    result.machine = machine;
    result.is64Bit = magic === 0x20B || machine === 0x8664 || machine === 0xAA64;
    if (subsystemCode === 2) {
      result.subsystem = 'GUI';
      result.isGui = true;
    } else if (subsystemCode === 3) {
      result.subsystem = 'CUI';
      result.isConsole = true;
    } else {
      result.subsystem = `SUBSYS_${subsystemCode}`;
    }
    return result;
  } catch {
    return result;
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

/**
 * Scans a game installation directory (bounded breadth/depth) for authentic game-engine
 * and graphics/audio runtime markers (Unreal, Unity, Source 2, DirectX/Vulkan, DLSS/FSR, Steam/EOS SDK).
 */
function detectGameDirectorySignals(dirPath, maxDepth = 3) {
  const signals = new Set();
  let engineHint = '';
  let scannedEntries = 0;
  const MAX_ENTRIES = 650;

  if (!dirPath || !fs.existsSync(dirPath)) {
    return { hasGameEngine: false, engineHint: '', signals: [] };
  }

  function walk(cur, depth) {
    if (depth > maxDepth || scannedEntries >= MAX_ENTRIES) return;
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (scannedEntries >= MAX_ENTRIES) return;
      scannedEntries += 1;
      const lower = ent.name.toLowerCase();
      if (ent.isDirectory()) {
        if (SKIP_DIR_RE.test(ent.name)) continue;
        if (/_data$/i.test(ent.name)) {
          signals.add('unity-data');
          if (!engineHint) engineHint = 'Unity';
        }
        if (lower === 'paks' || lower === 'engine') {
          signals.add('unreal-layout');
        }
        walk(path.join(cur, ent.name), depth + 1);
      } else if (ent.isFile()) {
        if (lower === 'unityplayer.dll' || lower === 'gameassembly.dll') {
          signals.add(lower);
          engineHint = 'Unity';
        } else if (/-win64-shipping\.exe$/i.test(lower) || /^ue[45]-.*\.dll$/i.test(lower) || /\.pak$/i.test(lower)) {
          signals.add('unreal-shipping');
          engineHint = 'Unreal Engine';
        } else if (lower === 'engine2.dll' || lower === 'tier0.dll' || lower === 'rendersystemdx11.dll' || lower === 'rendersystemvulkan.dll') {
          signals.add(lower);
          engineHint = 'Source 2';
        } else if (
          lower === 'steam_api64.dll' || lower === 'steam_api.dll' ||
          lower === 'eossdk-win64-shipping.dll' || lower === 'galaxy64.dll' ||
          lower === 'uplay_r1_loader64.dll' || lower === 'uplay_r2_loader64.dll'
        ) {
          signals.add(lower);
          if (!engineHint) engineHint = 'Native Game SDK';
        } else if (
          lower === 'nvngx_dlss.dll' || lower === 'sl.interposer.dll' || lower === 'xess.dll' ||
          /^amd_fidelityfx.*\.dll$/i.test(lower) || lower === 'd3d12core.dll' || lower === 'd3d11.dll' ||
          lower === 'vulkan-1.dll' || lower === 'dxgi.dll' || lower === 'bink2w64.dll' ||
          /^oo2core_.*\.dll$/i.test(lower) || /^physx.*\.dll$/i.test(lower) ||
          lower === 'fmod.dll' || lower === 'fmodstudio.dll' || /^wwise.*\.dll$/i.test(lower)
        ) {
          signals.add(lower);
          if (!engineHint) engineHint = 'DirectX / Vulkan';
        }
      }
    }
  }

  walk(dirPath, 0);
  return {
    hasGameEngine: signals.size > 0,
    engineHint: engineHint || (signals.size > 0 ? 'Native Engine' : ''),
    signals: [...signals].slice(0, 8)
  };
}

/**
 * Accurately locates the primary game executable inside a game's installation directory.
 * Rejects Console/CUI PE binaries, crash handlers, redists, web helpers, tools, and tiny stub
 * executables; scores candidates using PE GUI subsystem verification, game-engine folder markers,
 * game-name token overlap, Unreal *-Win64-Shipping convention, binary path depth, and size.
 */
function findPrimaryGameExe(dirPath, maxDepthOrGameName = 4, gameNameArg = '', optionsArg = {}) {
  let maxDepth = 4;
  let gameName = '';
  let options = optionsArg || {};
  if (typeof maxDepthOrGameName === 'string') {
    gameName = maxDepthOrGameName;
    if (gameNameArg && typeof gameNameArg === 'object') {
      options = gameNameArg;
    }
  } else {
    maxDepth = Number.isInteger(maxDepthOrGameName) ? maxDepthOrGameName : 4;
    gameName = String(gameNameArg || '');
  }

  if (!dirPath || !fs.existsSync(dirPath)) return null;
  const minBytes = Number.isFinite(options.minBytes) ? options.minBytes : MIN_GAME_EXE_BYTES;
  const requireValidPe = options.requireValidPe !== undefined
    ? Boolean(options.requireValidPe)
    : (process.platform === 'win32' && !options.allowSyntheticNonPe);
  const requireStrongEvidence = options.requireStrongEvidence !== false;
  const manifestVerified = Boolean(options.manifestVerified);

  const dirSignals = detectGameDirectorySignals(dirPath, Math.min(maxDepth, 3));
  const gameTokens = tokenizeName(gameName);
  const compactGame = gameTokens.join('');
  let best = null;

  function walk(cur, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIR_RE.test(ent.name)) continue;
        walk(full, depth + 1);
      } else if (ent.isFile() && /\.exe$/i.test(ent.name)) {
        const baseNoExt = ent.name.replace(/\.exe$/i, '');
        if (SKIP_EXE_RE.test(ent.name) || isDisallowedGameProfileProcess(baseNoExt)) continue;

        const rel = path.relative(dirPath, full).toLowerCase();
        if (/(^|[\\/])(tools|sdk|crash|crashpad|redist|installer|cef|browser|node_modules|prerequisites)[\\/]/i.test(rel)) {
          continue;
        }

        const pe = inspectPeBinary(full);
        const size = pe.sizeBytes || (() => {
          try { return fs.statSync(full).size; } catch { return 0; }
        })();

        // Hard reject confirmed Windows Console (CUI) binaries (CLI tools, patchers, uploaders, dedicated servers)
        if (pe.validPe && pe.isConsole) continue;
        // On real Windows (or when explicitly required), reject non-PE / corrupt / non-GUI executables
        if (requireValidPe && (!pe.validPe || !pe.isGui)) continue;

        const knownMatch = Boolean(KNOWN_GAME_TITLES[baseNoExt.toLowerCase()]);
        const isShipping = /-win64-shipping\.exe$/i.test(ent.name);
        if (!knownMatch && !isShipping && size < minBytes) continue;

        let score = size;
        if (pe.validPe && pe.isGui) score += 180_000_000;
        if (pe.is64Bit) score += 25_000_000;
        if (knownMatch) score += 800_000_000;
        if (isShipping) score += 260_000_000;
        if (dirSignals.hasGameEngine) score += 90_000_000;

        // Match game title tokens against exe filename
        let titleMatched = false;
        const exeClean = baseNoExt.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (compactGame && exeClean) {
          if (exeClean === compactGame || exeClean.startsWith(compactGame) || compactGame.startsWith(exeClean)) {
            score += 450_000_000;
            titleMatched = true;
          } else {
            let tokenHits = 0;
            for (const tok of gameTokens) {
              if (exeClean.includes(tok)) tokenHits += 1;
            }
            if (tokenHits > 0) {
              score += tokenHits * 120_000_000;
              titleMatched = true;
            }
          }
        }

        const inStandardGameBin = /(binaries[\\/]win64|bin[\\/]x64|game[\\/]bin[\\/]win64)/i.test(rel);
        if (depth === 0) score += 35_000_000;
        if (inStandardGameBin) score += 45_000_000;
        score -= depth * 8_000_000;

        // Rigorous evidence gate: reject stray utility .exe files that lack known title,
        // shipping convention, engine markers, title overlap, or launcher manifest verification.
        const hasStrongEvidence = knownMatch || isShipping || dirSignals.hasGameEngine || titleMatched || manifestVerified;
        if (requireStrongEvidence && !hasStrongEvidence) continue;

        const confidence = manifestVerified
          ? 'manifest-verified'
          : knownMatch
            ? 'known-title'
            : dirSignals.hasGameEngine
              ? 'engine-verified'
              : 'heuristic-verified';

        const engineHint = isShipping
          ? 'Unreal Engine'
          : (dirSignals.engineHint || (knownMatch ? 'Verified Title' : 'Win64 GUI'));

        if (!best || score > best.score) {
          best = {
            processName: ent.name,
            fullPath: full,
            engineHint,
            confidence,
            subsystem: pe.validPe ? pe.subsystem : 'GUI',
            is64Bit: pe.validPe ? pe.is64Bit : true,
            signals: dirSignals.signals,
            score
          };
        }
      }
    }
  }

  walk(dirPath, 0);
  if (!best) return null;
  return {
    processName: best.processName,
    fullPath: best.fullPath,
    engineHint: best.engineHint,
    confidence: best.confidence,
    subsystem: best.subsystem,
    is64Bit: best.is64Bit,
    signals: best.signals
  };
}

/**
 * Non-blocking async version of detectGameDirectorySignals using fs.promises.
 */
async function detectGameDirectorySignalsAsync(dirPath, maxDepth = 3) {
  const signals = new Set();
  let engineHint = '';
  let scannedEntries = 0;
  const MAX_ENTRIES = 650;
  if (!dirPath) return { hasGameEngine: false, engineHint: '', signals: [] };

  async function walk(cur, depth) {
    if (depth > maxDepth || scannedEntries >= MAX_ENTRIES) return;
    let entries;
    try {
      entries = await fs.promises.readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (scannedEntries >= MAX_ENTRIES) return;
      scannedEntries += 1;
      const lower = ent.name.toLowerCase();
      if (ent.isDirectory()) {
        if (SKIP_DIR_RE.test(ent.name)) continue;
        if (/_data$/i.test(ent.name)) {
          signals.add('unity-data');
          if (!engineHint) engineHint = 'Unity';
        }
        if (lower === 'paks' || lower === 'engine') {
          signals.add('unreal-layout');
        }
        await walk(path.join(cur, ent.name), depth + 1);
      } else if (ent.isFile()) {
        if (lower === 'unityplayer.dll' || lower === 'gameassembly.dll') {
          signals.add(lower);
          engineHint = 'Unity';
        } else if (/-win64-shipping\.exe$/i.test(lower) || /^ue[45]-.*\.dll$/i.test(lower) || /\.pak$/i.test(lower)) {
          signals.add('unreal-shipping');
          engineHint = 'Unreal Engine';
        } else if (lower === 'engine2.dll' || lower === 'tier0.dll' || lower === 'rendersystemdx11.dll' || lower === 'rendersystemvulkan.dll') {
          signals.add(lower);
          engineHint = 'Source 2';
        } else if (
          lower === 'steam_api64.dll' || lower === 'steam_api.dll' ||
          lower === 'eossdk-win64-shipping.dll' || lower === 'galaxy64.dll' ||
          lower === 'uplay_r1_loader64.dll' || lower === 'uplay_r2_loader64.dll'
        ) {
          signals.add(lower);
          if (!engineHint) engineHint = 'Native Game SDK';
        } else if (
          lower === 'nvngx_dlss.dll' || lower === 'sl.interposer.dll' || lower === 'xess.dll' ||
          /^amd_fidelityfx.*\.dll$/i.test(lower) || lower === 'd3d12core.dll' || lower === 'd3d11.dll' ||
          lower === 'vulkan-1.dll' || lower === 'dxgi.dll' || lower === 'bink2w64.dll' ||
          /^oo2core_.*\.dll$/i.test(lower) || /^physx.*\.dll$/i.test(lower) ||
          lower === 'fmod.dll' || lower === 'fmodstudio.dll' || /^wwise.*\.dll$/i.test(lower)
        ) {
          signals.add(lower);
          if (!engineHint) engineHint = 'DirectX / Vulkan';
        }
      }
    }
  }

  await walk(dirPath, 0);
  return {
    hasGameEngine: signals.size > 0,
    engineHint: engineHint || (signals.size > 0 ? 'Native Engine' : ''),
    signals: [...signals].slice(0, 8)
  };
}

/**
 * Non-blocking async version of findPrimaryGameExe using fs.promises.
 */
async function findPrimaryGameExeAsync(dirPath, maxDepthOrGameName = 4, gameNameArg = '', optionsArg = {}) {
  let maxDepth = 4;
  let gameName = '';
  let options = optionsArg || {};
  if (typeof maxDepthOrGameName === 'string') {
    gameName = maxDepthOrGameName;
    if (gameNameArg && typeof gameNameArg === 'object') {
      options = gameNameArg;
    }
  } else {
    maxDepth = Number.isInteger(maxDepthOrGameName) ? maxDepthOrGameName : 4;
    gameName = String(gameNameArg || '');
  }
  if (!dirPath) return null;
  try {
    await fs.promises.access(dirPath);
  } catch {
    return null;
  }
  const minBytes = Number.isFinite(options.minBytes) ? options.minBytes : MIN_GAME_EXE_BYTES;
  const requireValidPe = options.requireValidPe !== undefined
    ? Boolean(options.requireValidPe)
    : (process.platform === 'win32' && !options.allowSyntheticNonPe);
  const requireStrongEvidence = options.requireStrongEvidence !== false;
  const manifestVerified = Boolean(options.manifestVerified);

  const dirSignals = await detectGameDirectorySignalsAsync(dirPath, Math.min(maxDepth, 3));
  const gameTokens = tokenizeName(gameName);
  const compactGame = gameTokens.join('');
  let best = null;

  async function walk(cur, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.promises.readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIR_RE.test(ent.name)) continue;
        await walk(full, depth + 1);
      } else if (ent.isFile() && /\.exe$/i.test(ent.name)) {
        const baseNoExt = ent.name.replace(/\.exe$/i, '');
        if (SKIP_EXE_RE.test(ent.name) || isDisallowedGameProfileProcess(baseNoExt)) continue;

        const rel = path.relative(dirPath, full).toLowerCase();
        if (/(^|[\\/])(tools|sdk|crash|crashpad|redist|installer|cef|browser|node_modules|prerequisites)[\\/]/i.test(rel)) {
          continue;
        }

        const pe = inspectPeBinary(full);
        let size = pe.sizeBytes || 0;
        if (!size) {
          try { size = (await fs.promises.stat(full)).size; } catch { size = 0; }
        }
        if (pe.validPe && pe.isConsole) continue;
        if (requireValidPe && (!pe.validPe || !pe.isGui)) continue;

        const knownMatch = Boolean(KNOWN_GAME_TITLES[baseNoExt.toLowerCase()]);
        const isShipping = /-win64-shipping\.exe$/i.test(ent.name);
        if (!knownMatch && !isShipping && size < minBytes) continue;

        let score = size;
        if (pe.validPe && pe.isGui) score += 180_000_000;
        if (pe.is64Bit) score += 25_000_000;
        if (knownMatch) score += 800_000_000;
        if (isShipping) score += 260_000_000;
        if (dirSignals.hasGameEngine) score += 90_000_000;

        let titleMatched = false;
        const exeClean = baseNoExt.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (compactGame && exeClean) {
          if (exeClean === compactGame || exeClean.startsWith(compactGame) || compactGame.startsWith(exeClean)) {
            score += 450_000_000;
            titleMatched = true;
          } else {
            let tokenHits = 0;
            for (const tok of gameTokens) {
              if (exeClean.includes(tok)) tokenHits += 1;
            }
            if (tokenHits > 0) {
              score += tokenHits * 120_000_000;
              titleMatched = true;
            }
          }
        }
        const inStandardGameBin = /(binaries[\\/]win64|bin[\\/]x64|game[\\/]bin[\\/]win64)/i.test(rel);
        if (depth === 0) score += 35_000_000;
        if (inStandardGameBin) score += 45_000_000;
        score -= depth * 8_000_000;

        const hasStrongEvidence = knownMatch || isShipping || dirSignals.hasGameEngine || titleMatched || manifestVerified;
        if (requireStrongEvidence && !hasStrongEvidence) continue;

        const confidence = manifestVerified
          ? 'manifest-verified'
          : knownMatch
            ? 'known-title'
            : dirSignals.hasGameEngine
              ? 'engine-verified'
              : 'heuristic-verified';
        const engineHint = isShipping
          ? 'Unreal Engine'
          : (dirSignals.engineHint || (knownMatch ? 'Verified Title' : 'Win64 GUI'));

        if (!best || score > best.score) {
          best = {
            processName: ent.name,
            fullPath: full,
            engineHint,
            confidence,
            subsystem: pe.validPe ? pe.subsystem : 'GUI',
            is64Bit: pe.validPe ? pe.is64Bit : true,
            signals: dirSignals.signals,
            score
          };
        }
      }
    }
  }

  await walk(dirPath, 0);
  if (!best) return null;
  return {
    processName: best.processName,
    fullPath: best.fullPath,
    engineHint: best.engineHint,
    confidence: best.confidence,
    subsystem: best.subsystem,
    is64Bit: best.is64Bit,
    signals: best.signals
  };
}

function readSteamPathFromRegistry() {
  if (process.platform !== 'win32') return '';
  const queries = [
    ['HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
    ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', '/v', 'InstallPath']
  ];
  for (const args of queries) {
    try {
      const out = execFileSync(resolveSystemBinary('reg.exe'), ['query', ...args], {
        timeout: 2500,
        windowsHide: true,
        encoding: 'utf8'
      });
      const m = /(?:SteamPath|InstallPath)\s+REG_SZ\s+(.+)/i.exec(out);
      if (m && m[1]) {
        return m[1].trim().replace(/\//g, '\\');
      }
    } catch {}
  }
  return '';
}

function parseRiotProductSettingsYaml(yamlText = '') {
  const m = /product_install_full_path\s*:\s*["']?([^"'\r\n]+)["']?/i.exec(String(yamlText || ''));
  if (!m) return '';
  const raw = m[1].trim();
  return process.platform === 'win32' ? raw.replace(/\//g, '\\') : raw;
}

function getAvailableWindowsDriveRoots() {
  if (process.platform !== 'win32') return [];
  const roots = [];
  for (let code = 67; code <= 90; code += 1) {
    const drive = `${String.fromCharCode(code)}:\\`;
    try {
      if (fs.existsSync(drive)) roots.push(drive);
    } catch {}
  }
  return roots;
}

function parseXboxMicrosoftGameConfig(xmlText = '') {
  const str = String(xmlText || '');
  const exeMatch = /<Executable[^>]*Name="([^"]+\.exe)"/i.exec(str);
  const titleMatch = /<ShellVisuals[^>]*DefaultDisplayName="([^"]+)"/i.exec(str)
    || /<Identity[^>]*Name="([^"]+)"/i.exec(str);
  if (!exeMatch) return null;
  return {
    executable: exeMatch[1].trim(),
    displayName: titleMatch ? titleMatch[1].trim() : ''
  };
}

function queryRegistryInstalledGames() {
  if (process.platform !== 'win32') return [];
  const results = [];
  const psScript = [
    "$out = @();",
    // GOG Games
    "Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games' -ErrorAction SilentlyContinue | ForEach-Object {",
    "  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
    "  if ($p.gameName -and ($p.exe -or $p.path)) { $out += [PSCustomObject]@{ name = [string]$p.gameName; exe = [string]$p.exe; dir = [string]$p.path; source = 'GOG' } }",
    "};",
    // Ubisoft Connect
    "Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs' -ErrorAction SilentlyContinue | ForEach-Object {",
    "  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
    "  if ($p.InstallDir) { $out += [PSCustomObject]@{ name = (Split-Path $p.InstallDir -Leaf); exe = ''; dir = [string]$p.InstallDir; source = 'Ubisoft' } }",
    "};",
    // EA Games / EA App / Origin
    "foreach ($eaKey in @('HKLM:\\SOFTWARE\\EA Games', 'HKLM:\\SOFTWARE\\WOW6432Node\\Origin Games')) {",
    "  Get-ChildItem $eaKey -ErrorAction SilentlyContinue | ForEach-Object {",
    "    $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
    "    $dir = if ($p.'Install Dir') { [string]$p.'Install Dir' } elseif ($p.InstallDir) { [string]$p.InstallDir } else { '' };",
    "    if ($dir) { $out += [PSCustomObject]@{ name = (Split-Path $_.Name -Leaf); exe = ''; dir = $dir; source = 'EA App' } }",
    "  };",
    "};",
    // Battle.net / Blizzard Entertainment titles via Uninstall Registry (excludes Battle.net launcher itself)
    "Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall' -ErrorAction SilentlyContinue | ForEach-Object {",
    "  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
    "  if ($p.Publisher -match 'Blizzard Entertainment' -and $p.InstallLocation -and $p.DisplayName -and $p.DisplayName -notmatch 'Battle\\.net') {",
    "    $out += [PSCustomObject]@{ name = [string]$p.DisplayName; exe = ''; dir = [string]$p.InstallLocation; source = 'Battle.net' }",
    "  }",
    "};",
    "ConvertTo-Json -InputObject @($out) -Compress"
  ].join(' ');

  try {
    const stdout = execFileSync(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { timeout: 3500, maxBuffer: 2 * 1024 * 1024, windowsHide: true, encoding: 'utf8' }
    );
    const parsed = JSON.parse(String(stdout || '[]').trim());
    const arr = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
    for (const item of arr) {
      if (item && (item.exe || item.dir)) results.push(item);
    }
  } catch {}
  return results;
}

/**
 * 100% user-mode read-only scan of Steam (Registry + multi-drive VDF + AppID denylist),
 * Epic Games (incomplete/engine category filter + PE check), Riot Games (Metadata YAML + multi-drive),
 * Xbox/Game Pass (MicrosoftGame.config), GOG, Ubisoft Connect, EA App/Origin, and Battle.net.
 */
function detectInstalledGames(options = {}) {
  const env = options.env || process.env;
  const minBytes = Number.isFinite(options.minBytes) ? options.minBytes : MIN_GAME_EXE_BYTES;
  const allowSyntheticNonPe = Boolean(options.allowSyntheticNonPe);
  const results = [];
  const seen = new Set();

  const pushGame = (entry) => {
    if (!entry || !entry.processName) return;
    const base = path.basename(entry.processName).replace(/\.exe$/i, '').trim();
    if (!base || SKIP_EXE_RE.test(`${base}.exe`) || isDisallowedGameProfileProcess(base)) return;

    // If the file exists on disk, strictly verify PE header does not indicate a Console/CLI utility
    let subsystem = entry.subsystem || 'GUI';
    if (entry.fullPath && fs.existsSync(entry.fullPath)) {
      const pe = inspectPeBinary(entry.fullPath);
      if (pe.validPe && pe.isConsole) return;
      if (process.platform === 'win32' && !allowSyntheticNonPe && (!pe.validPe || !pe.isGui)) return;
      if (pe.validPe) subsystem = pe.subsystem;
    }

    const key = base.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      name: String(entry.name || suggestGameNameFromExe(entry.processName)).trim().slice(0, 80),
      processName: `${base}.exe`,
      fullPath: String(entry.fullPath || ''),
      source: String(entry.source || 'Installed'),
      engineHint: String(entry.engineHint || 'Verified Win64'),
      confidence: String(entry.confidence || 'manifest-verified'),
      subsystem
    });
  };

  // 1. Steam libraries (Registry SteamPath + standard roots + multi-drive libraryfolders.vdf)
  const regSteam = options.skipRegistry ? '' : readSteamPathFromRegistry();
  const steamCandidates = [
    options.steamRoot,
    regSteam,
    path.join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam'),
    path.join(env.ProgramFiles || 'C:\\Program Files', 'Steam')
  ].filter(Boolean);

  const steamRoots = new Set();
  for (const cand of steamCandidates) {
    const vdf = path.join(cand, 'steamapps', 'libraryfolders.vdf');
    if (fs.existsSync(vdf)) {
      steamRoots.add(cand);
      try {
        for (const lib of parseSteamLibraryFolders(fs.readFileSync(vdf, 'utf8'))) {
          steamRoots.add(lib);
        }
      } catch {}
    } else if (fs.existsSync(path.join(cand, 'steamapps'))) {
      steamRoots.add(cand);
    }
  }

  for (const root of steamRoots) {
    const steamapps = path.join(root, 'steamapps');
    if (!fs.existsSync(steamapps)) continue;
    try {
      const files = fs.readdirSync(steamapps).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
      for (const file of files) {
        try {
          const parsed = parseSteamAppManifest(fs.readFileSync(path.join(steamapps, file), 'utf8'));
          if (!parsed) continue;
          if (parsed.appId && SKIP_STEAM_APP_IDS.has(parsed.appId)) continue;
          if (SKIP_STEAM_APP_RE.test(parsed.name)) continue;
          // StateFlags 4 = Fully Installed; skip uninstalled/aborted manifests (StateFlags === 0)
          if (parsed.stateFlags === 0) continue;

          const commonRoot = path.join(steamapps, 'common');
          const gameDir = path.join(commonRoot, parsed.installDir);
          if (!isManifestPathInsideRoot(gameDir, commonRoot)) continue;
          const exeHit = findPrimaryGameExe(gameDir, 4, parsed.name, {
            minBytes,
            allowSyntheticNonPe,
            manifestVerified: false
          });
          if (exeHit) {
            pushGame({
              name: parsed.name,
              processName: exeHit.processName,
              fullPath: exeHit.fullPath,
              source: 'Steam',
              engineHint: exeHit.engineHint,
              confidence: exeHit.confidence === 'heuristic-verified' ? 'manifest-verified' : exeHit.confidence,
              subsystem: exeHit.subsystem
            });
          }
        } catch {}
      }
    } catch {}
  }

  // 2. Epic Games manifests
  const epicDir = options.epicManifestsDir
    || path.join(env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  if (fs.existsSync(epicDir)) {
    try {
      const items = fs.readdirSync(epicDir).filter((f) => /\.item$/i.test(f));
      for (const file of items) {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(epicDir, file), 'utf8'));
          if (!data?.DisplayName || !data?.LaunchExecutable) continue;
          if (data.bIsIncompleteInstall === true) continue;
          const cats = Array.isArray(data.AppCategories) ? data.AppCategories.map((c) => String(c).toLowerCase()) : [];
          if (cats.some((c) => /^(engines|plugins|mods|tools|samples|assets|editors)/.test(c)) && !cats.includes('games')) {
            continue;
          }
          if (/^(Unreal Engine|Fab |Quixel|Twinmotion|MetaHuman)/i.test(data.DisplayName)) continue;

          const full = data.InstallLocation ? path.join(data.InstallLocation, data.LaunchExecutable) : data.LaunchExecutable;
          if (data.InstallLocation && !isManifestPathInsideRoot(full, data.InstallLocation)) continue;
          const procName = path.basename(full);
          const pe = fs.existsSync(full) ? inspectPeBinary(full) : null;
          const launchIsValidGame = /\.exe$/i.test(procName) && !SKIP_EXE_RE.test(procName) && !(pe?.validPe && pe.isConsole);

          if (launchIsValidGame) {
            const sigs = data.InstallLocation ? detectGameDirectorySignals(data.InstallLocation, 2) : { engineHint: '' };
            pushGame({
              name: data.DisplayName,
              processName: procName,
              fullPath: full,
              source: 'Epic Games',
              engineHint: sigs.engineHint || (/-win64-shipping\.exe$/i.test(procName) ? 'Unreal Engine' : 'Epic Manifest'),
              confidence: 'manifest-verified',
              subsystem: pe?.validPe ? pe.subsystem : 'GUI'
            });
          } else if (data.InstallLocation && fs.existsSync(data.InstallLocation)) {
            const exeHit = findPrimaryGameExe(data.InstallLocation, 4, data.DisplayName, {
              minBytes,
              allowSyntheticNonPe
            });
            if (exeHit) {
              pushGame({
                name: data.DisplayName,
                processName: exeHit.processName,
                fullPath: exeHit.fullPath,
                source: 'Epic Games',
                engineHint: exeHit.engineHint,
                confidence: exeHit.confidence,
                subsystem: exeHit.subsystem
              });
            }
          }
        } catch {}
      }
    } catch {}
  }

  // 3. Riot Games (ProgramData Metadata YAML + RiotClientInstalls.json + multi-drive Riot Games folders)
  const riotRoots = new Set();
  const riotDirectPaths = [];
  if (options.riotRoot) riotRoots.add(options.riotRoot);
  if (options.riotMetadataDir && fs.existsSync(options.riotMetadataDir)) {
    try {
      for (const ent of fs.readdirSync(options.riotMetadataDir, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const metaDir = path.join(options.riotMetadataDir, ent.name);
        for (const f of fs.readdirSync(metaDir)) {
          if (/\.product_settings\.yaml$/i.test(f)) {
            const installPath = parseRiotProductSettingsYaml(fs.readFileSync(path.join(metaDir, f), 'utf8'));
            if (installPath) riotDirectPaths.push(installPath);
          }
        }
      }
    } catch {}
  }
  if (!options.riotRoot) {
    riotRoots.add('C:\\Riot Games');
    for (const drive of getAvailableWindowsDriveRoots()) {
      const candidate = path.join(drive, 'Riot Games');
      if (fs.existsSync(candidate)) riotRoots.add(candidate);
    }
    const riotProgramData = path.join(env.ProgramData || 'C:\\ProgramData', 'Riot Games');
    const riotInstallJson = path.join(riotProgramData, 'RiotClientInstalls.json');
    if (fs.existsSync(riotInstallJson)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(riotInstallJson, 'utf8'));
        const rcPath = parsed?.rc_default || parsed?.rc_live || '';
        if (rcPath) {
          const parentDir = path.dirname(path.dirname(rcPath));
          if (parentDir && fs.existsSync(parentDir)) riotRoots.add(parentDir);
        }
      } catch {}
    }
    const metaRoot = path.join(riotProgramData, 'Metadata');
    if (fs.existsSync(metaRoot)) {
      try {
        for (const ent of fs.readdirSync(metaRoot, { withFileTypes: true })) {
          if (!ent.isDirectory()) continue;
          const metaDir = path.join(metaRoot, ent.name);
          for (const f of fs.readdirSync(metaDir)) {
            if (/\.product_settings\.yaml$/i.test(f)) {
              const installPath = parseRiotProductSettingsYaml(fs.readFileSync(path.join(metaDir, f), 'utf8'));
              if (installPath) riotDirectPaths.push(installPath);
            }
          }
        }
      } catch {}
    }
  }

  for (const directDir of riotDirectPaths) {
    if (!fs.existsSync(directDir)) continue;
    const valDirect = path.join(directDir, 'ShooterGame', 'Binaries', 'Win64', 'VALORANT-Win64-Shipping.exe');
    if (fs.existsSync(valDirect)) {
      pushGame({ name: 'Valorant', processName: 'VALORANT-Win64-Shipping.exe', fullPath: valDirect, source: 'Riot Games', engineHint: 'Unreal Engine', confidence: 'manifest-verified' });
    }
    const lolDirect = path.join(directDir, 'Game', 'League of Legends.exe');
    if (fs.existsSync(lolDirect)) {
      pushGame({ name: 'League of Legends', processName: 'League of Legends.exe', fullPath: lolDirect, source: 'Riot Games', engineHint: 'Riot Engine', confidence: 'manifest-verified' });
    }
  }

  for (const riotRoot of riotRoots) {
    if (!fs.existsSync(riotRoot)) continue;
    const valExe = path.join(riotRoot, 'VALORANT', 'live', 'ShooterGame', 'Binaries', 'Win64', 'VALORANT-Win64-Shipping.exe');
    if (fs.existsSync(valExe)) {
      pushGame({ name: 'Valorant', processName: 'VALORANT-Win64-Shipping.exe', fullPath: valExe, source: 'Riot Games', engineHint: 'Unreal Engine', confidence: 'manifest-verified' });
    }
    const lolExe = path.join(riotRoot, 'League of Legends', 'Game', 'League of Legends.exe');
    if (fs.existsSync(lolExe)) {
      pushGame({ name: 'League of Legends', processName: 'League of Legends.exe', fullPath: lolExe, source: 'Riot Games', engineHint: 'Riot Engine', confidence: 'manifest-verified' });
    }
  }

  // 4. Xbox / PC Game Pass (MicrosoftGame.config inside <Drive>:\XboxGames)
  const xboxRoots = options.xboxGamesRoots
    ? (Array.isArray(options.xboxGamesRoots) ? options.xboxGamesRoots : [options.xboxGamesRoots])
    : getAvailableWindowsDriveRoots().map((d) => path.join(d, 'XboxGames'));

  for (const xboxRoot of xboxRoots) {
    if (!xboxRoot || !fs.existsSync(xboxRoot)) continue;
    try {
      const entries = fs.readdirSync(xboxRoot, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const contentDir = path.join(xboxRoot, ent.name, 'Content');
        const cfgPath = path.join(contentDir, 'MicrosoftGame.config');
        if (fs.existsSync(cfgPath)) {
          try {
            const parsed = parseXboxMicrosoftGameConfig(fs.readFileSync(cfgPath, 'utf8'));
            if (parsed?.executable) {
              const full = path.join(contentDir, parsed.executable);
              if (!isManifestPathInsideRoot(full, contentDir)) continue;
              const sigs = detectGameDirectorySignals(contentDir, 2);
              pushGame({
                name: parsed.displayName || ent.name,
                processName: path.basename(parsed.executable),
                fullPath: full,
                source: 'Xbox / Game Pass',
                engineHint: sigs.engineHint || 'GDK / DirectX',
                confidence: 'manifest-verified'
              });
            }
          } catch {}
        }
      }
    } catch {}
  }

  // 5. GOG, Ubisoft Connect, EA App / Origin & Battle.net (Windows Registry read-only scan)
  const regGames = Array.isArray(options.registryGames)
    ? options.registryGames
    : (!options.skipRegistry && process.platform === 'win32' ? queryRegistryInstalledGames() : []);

  for (const item of regGames) {
    if (!item) continue;
    if (item.exe && fs.existsSync(item.exe) && !SKIP_EXE_RE.test(path.basename(item.exe))) {
      const sigs = item.dir && fs.existsSync(item.dir) ? detectGameDirectorySignals(item.dir, 2) : { engineHint: '' };
      pushGame({
        name: item.name,
        processName: path.basename(item.exe),
        fullPath: item.exe,
        source: item.source || 'Registry',
        engineHint: sigs.engineHint || 'Registry Verified',
        confidence: 'registry-verified'
      });
    } else if (item.dir && fs.existsSync(item.dir)) {
      const hit = findPrimaryGameExe(item.dir, 3, item.name, {
        minBytes,
        allowSyntheticNonPe
      });
      if (hit) {
        pushGame({
          name: item.name,
          processName: hit.processName,
          fullPath: hit.fullPath,
          source: item.source || 'Registry',
          engineHint: hit.engineHint,
          confidence: hit.confidence === 'heuristic-verified' ? 'registry-verified' : hit.confidence,
          subsystem: hit.subsystem
        });
      }
    }
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
}

const DETECT_GAMES_CACHE_TTL_MS = 20000;
let detectedGamesCache = { value: null, at: 0 };
let detectedGamesInFlight = null;

function queryRegistryInstalledGamesAsync() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve([]);
      return;
    }
    const psScript = [
      "$out = @();",
      "Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games' -ErrorAction SilentlyContinue | ForEach-Object {",
      "  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
      "  if ($p.gameName -and ($p.exe -or $p.path)) { $out += [PSCustomObject]@{ name = [string]$p.gameName; exe = [string]$p.exe; dir = [string]$p.path; source = 'GOG' } }",
      "};",
      "Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs' -ErrorAction SilentlyContinue | ForEach-Object {",
      "  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
      "  if ($p.InstallDir) { $out += [PSCustomObject]@{ name = (Split-Path $p.InstallDir -Leaf); exe = ''; dir = [string]$p.InstallDir; source = 'Ubisoft' } }",
      "};",
      "foreach ($eaKey in @('HKLM:\\SOFTWARE\\EA Games', 'HKLM:\\SOFTWARE\\WOW6432Node\\Origin Games')) {",
      "  Get-ChildItem $eaKey -ErrorAction SilentlyContinue | ForEach-Object {",
      "    $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
      "    $dir = if ($p.'Install Dir') { [string]$p.'Install Dir' } elseif ($p.InstallDir) { [string]$p.InstallDir } else { '' };",
      "    if ($dir) { $out += [PSCustomObject]@{ name = (Split-Path $_.Name -Leaf); exe = ''; dir = $dir; source = 'EA App' } }",
      "  };",
      "};",
      "Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall' -ErrorAction SilentlyContinue | ForEach-Object {",
      "  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue;",
      "  if ($p.Publisher -match 'Blizzard Entertainment' -and $p.InstallLocation -and $p.DisplayName -and $p.DisplayName -notmatch 'Battle\\.net') {",
      "    $out += [PSCustomObject]@{ name = [string]$p.DisplayName; exe = ''; dir = [string]$p.InstallLocation; source = 'Battle.net' }",
      "  }",
      "};",
      "ConvertTo-Json -InputObject @($out) -Compress"
    ].join(' ');

    execFile(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { timeout: 3500, maxBuffer: 2 * 1024 * 1024, windowsHide: true, encoding: 'utf8' },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([]);
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout).trim());
          const arr = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
          resolve(arr.filter((item) => item && (item.exe || item.dir)));
        } catch {
          resolve([]);
        }
      }
    );
  });
}

/**
 * Non-blocking cached installed-game detector for IPC handlers so Electron's main thread
 * never stalls on PowerShell registry scans.
 */
async function detectInstalledGamesAsync(options = {}) {
  const hasCustomOpts = Boolean(options.steamRoot || options.epicManifestsDir || options.riotRoot || options.riotMetadataDir || options.xboxGamesRoots || options.registryGames || options.forceRefresh);
  if (!hasCustomOpts && detectedGamesCache.value && (Date.now() - detectedGamesCache.at) < DETECT_GAMES_CACHE_TTL_MS) {
    return detectedGamesCache.value;
  }
  if (!hasCustomOpts && detectedGamesInFlight) {
    return await detectedGamesInFlight;
  }
  const run = async () => {
    const regGames = Array.isArray(options.registryGames)
      ? options.registryGames
      : (!options.skipRegistry && process.platform === 'win32' ? await queryRegistryInstalledGamesAsync() : []);
    // Yield briefly before scanning and resolve any directory-only registry entries asynchronously
    const resolvedRegGames = await Promise.all(regGames.map(async (item) => {
      if (!item || (item.exe && !SKIP_EXE_RE.test(path.basename(item.exe))) || !item.dir) return item;
      const hit = await findPrimaryGameExeAsync(item.dir, 3, item.name, {
        minBytes: Number.isFinite(options.minBytes) ? options.minBytes : MIN_GAME_EXE_BYTES,
        allowSyntheticNonPe: Boolean(options.allowSyntheticNonPe)
      });
      return hit ? { ...item, exe: hit.fullPath } : item;
    }));
    const list = detectInstalledGames({ ...options, registryGames: resolvedRegGames });
    if (!hasCustomOpts) {
      detectedGamesCache = { value: list, at: Date.now() };
    }
    return list;
  };
  if (hasCustomOpts) return await run();
  detectedGamesInFlight = run().finally(() => {
    detectedGamesInFlight = null;
  });
  return await detectedGamesInFlight;
}

/**
 * 100% user-mode listing of active non-system running processes for quick .exe selection.
 */
function listRunningUserProcesses() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve([]);
      return;
    }
    const psScript = [
      "$procs = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName } |",
      "  Group-Object ProcessName | ForEach-Object {",
      "    $first = $_.Group | Sort-Object { if ($_.MainWindowTitle) { 0 } else { 1 } } | Select-Object -First 1;",
      "    [PSCustomObject]@{ name = $first.ProcessName; title = [string]$first.MainWindowTitle; path = try { [string]$first.Path } catch { '' } }",
      "  };",
      "ConvertTo-Json -InputObject @($procs) -Compress"
    ].join(' ');

    execFile(
      resolveSystemBinary('powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { timeout: 6000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([]);
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout).trim());
          const arr = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
          const clean = [];
          const seen = new Set();
          for (const item of arr) {
            const base = String(item?.name || '').replace(/\.exe$/i, '').trim();
            if (!base) continue;
            const lower = base.toLowerCase();
            if (seen.has(lower) || isDisallowedGameProfileProcess(base)) continue;
            seen.add(lower);
            const title = String(item?.title || '').trim();
            clean.push({
              processName: `${base}.exe`,
              suggestedName: suggestGameNameFromExe(base),
              windowTitle: title.slice(0, 100),
              fullPath: String(item?.path || '').slice(0, 260),
              hasWindow: Boolean(title)
            });
          }
          clean.sort((a, b) => (Number(b.hasWindow) - Number(a.hasWindow)) || a.processName.localeCompare(b.processName));
          resolve(clean.slice(0, 80));
        } catch {
          resolve([]);
        }
      }
    );
  });
}

module.exports = {
  VALID_HUD_CORNERS,
  VALID_PRIORITY_MODES,
  SKIP_EXE_RE,
  SKIP_STEAM_APP_RE,
  SKIP_STEAM_APP_IDS,
  isDisallowedGameProfileProcess,
  normalizeGameProfile,
  loadGameProfiles,
  saveGameProfiles,
  loadWatcherSettings,
  saveWatcherSettings,
  loadSessionDigests,
  appendSessionDigest,
  clearSessionDigests,
  evaluateActiveGameProfile,
  buildSessionDigest,
  createGameProfileWatcher,
  suggestGameNameFromExe,
  parseSteamLibraryFolders,
  parseSteamAppManifest,
  parseRiotProductSettingsYaml,
  parseXboxMicrosoftGameConfig,
  inspectPeBinary,
  detectGameDirectorySignals,
  detectGameDirectorySignalsAsync,
  findPrimaryGameExe,
  findPrimaryGameExeAsync,
  detectInstalledGames,
  detectInstalledGamesAsync,
  listRunningUserProcesses,
  parseTasklistCsvNames
};
