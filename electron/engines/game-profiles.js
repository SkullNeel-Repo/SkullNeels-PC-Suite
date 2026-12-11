const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const appPaths = require('./app-paths');
const { writeJsonAtomicSync, readJsonResilientSync, suiteLogger } = require('./engine-utils');
const { isProtectedProcessName } = require('./anticheat-guard');

const PROFILE_FILE_NAME = 'game_profiles.json';
const DIGEST_FILE_NAME = 'game_session_digests.json';
const WATCHER_SETTINGS_FILE_NAME = 'game_watcher_settings.json';
const VALID_POWER_PLANS = new Set(['unchanged', 'balanced', 'high_performance', 'ultimate_performance']);
const VALID_HUD_CORNERS = new Set(['unchanged', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'hidden']);
const PROCESS_NAME_RE = /^[a-zA-Z0-9._\- ]{2,96}$/;
const MAX_DIGESTS = 20;
const EXIT_DEBOUNCE_TICKS = 3;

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
  'javaw': 'Minecraft (Java)'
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

const SKIP_EXE_RE = /(unins|setup|install|redist|vcredist|dxsetup|crash|reporter|updater|launcher|bootstrap|anticheat|easyanticheat|battleye|beclient|vgc|vgtray|helper|overlay|cefsubprocess|webhelper|ueprereq|prereq)/i;

function getProfilesPath(userDataPath) {
  return appPaths.getCanonicalFilePath(PROFILE_FILE_NAME, userDataPath);
}

function getDigestsPath(userDataPath) {
  return appPaths.getCanonicalFilePath(DIGEST_FILE_NAME, userDataPath);
}

function getWatcherSettingsPath(userDataPath) {
  return appPaths.getCanonicalFilePath(WATCHER_SETTINGS_FILE_NAME, userDataPath);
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
  if (!baseProc || isProtectedProcessName(baseProc)) return null;

  const powerPlan = VALID_POWER_PLANS.has(raw.powerPlan) ? raw.powerPlan : 'unchanged';
  const hudCorner = VALID_HUD_CORNERS.has(raw.hudCorner) ? raw.hudCorner : 'unchanged';

  return {
    id: String(raw.id || `gp-${baseProc.toLowerCase()}-${idx}`).slice(0, 64),
    name: String(raw.name || baseProc).trim().slice(0, 80),
    processName: `${baseProc}.exe`,
    enabled: raw.enabled !== false,
    powerPlan,
    hudCorner,
    dnsPresetId: String(raw.dnsPresetId || 'unchanged').trim().slice(0, 64),
    autoShowHud: Boolean(raw.autoShowHud),
    notes: String(raw.notes || '').trim().slice(0, 180)
  };
}

function loadGameProfiles(userDataPath) {
  const file = getProfilesPath(userDataPath);
  const raw = readJsonResilientSync(file, []);
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => normalizeGameProfile(item, idx)).filter(Boolean);
}

function saveGameProfiles(profiles, userDataPath) {
  const file = getProfilesPath(userDataPath);
  const clean = (Array.isArray(profiles) ? profiles : [])
    .slice(0, 64)
    .map((item, idx) => normalizeGameProfile(item, idx))
    .filter(Boolean);
  writeJsonAtomicSync(file, clean);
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
  if (isProtectedProcessName(proc)) {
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
 * Computes a concise post-game session digest from collected telemetry ticks.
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
  const peakCpuTemp = cpuTemps.length > 0 ? Math.round(Math.max(...cpuTemps)) : null;
  const peakGpuTemp = gpuTemps.length > 0 ? Math.round(Math.max(...gpuTemps)) : null;
  const throttleEvents = samples.filter(s => Boolean(s.throttled) || Number(s.cpuTemp) >= 92 || Number(s.gpuTemp) >= 85).length;

  const endedAt = Date.now();
  const startedAt = Number(session?.startedAt) || endedAt;
  const durationSec = Math.max(1, Math.round((endedAt - startedAt) / 1000));
  const smoothnessGrade = count === 0 ? 'Telemetry Only'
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
    avgFps: avgFt > 0 ? Math.round(1000 / avgFt) : 0,
    fps1Low: p99Ft > 0 ? Math.round(1000 / p99Ft) : 0,
    fps01Low: p999Ft > 0 ? Math.round(1000 / p999Ft) : 0,
    avgFrameTimeMs: count > 0 ? Number(avgFt.toFixed(2)) : 0,
    stutterCount,
    stutterRatePct,
    peakCpuTemp,
    peakGpuTemp,
    throttleEvents,
    smoothnessGrade
  };
}

/**
 * Stateful, 100% user-mode foreground game profile watcher.
 * Driven passively by telemetry stats ticks — zero process injection, zero hooks, zero full-access process handles.
 */
function createGameProfileWatcher(options = {}) {
  const userDataPath = options.userDataPath;
  const onApplyProfile = typeof options.onApplyProfile === 'function' ? options.onApplyProfile : async () => ({ applied: [] });
  const onRevertProfile = typeof options.onRevertProfile === 'function' ? options.onRevertProfile : async () => ({ reverted: true });
  const onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : () => {};
  const onSessionDigest = typeof options.onSessionDigest === 'function' ? options.onSessionDigest : () => {};
  const exitDebounceTicks = Number.isInteger(options.exitDebounceTicks) && options.exitDebounceTicks >= 1
    ? options.exitDebounceTicks
    : EXIT_DEBOUNCE_TICKS;
  const minDigestSamples = Number.isInteger(options.minDigestSamples) && options.minDigestSamples >= 1
    ? options.minDigestSamples
    : 3;

  let settings = loadWatcherSettings(userDataPath);
  /** @type {{ profile: any, startedAt: number, baseline: any, samples: any[], missCount: number, appliedActions: string[] } | null} */
  let activeSession = null;
  let lastTransitionAt = '';
  let transitionInFlight = false;

  function getStatus() {
    return {
      watcherEnabled: settings.watcherEnabled,
      postGameDigestEnabled: settings.postGameDigestEnabled,
      activeProfile: activeSession ? {
        id: activeSession.profile.id,
        name: activeSession.profile.name,
        processName: activeSession.profile.processName,
        powerPlan: activeSession.profile.powerPlan,
        hudCorner: activeSession.profile.hudCorner,
        startedAt: new Date(activeSession.startedAt).toISOString(),
        sampleCount: activeSession.samples.length,
        appliedActions: activeSession.appliedActions
      } : null,
      lastTransitionAt,
      recentDigestsCount: loadSessionDigests(userDataPath).length
    };
  }

  function configure(patch = {}) {
    settings = saveWatcherSettings(patch, userDataPath);
    if (!settings.watcherEnabled && activeSession) {
      void revertActiveSession('watcher-disabled');
    }
    const status = getStatus();
    try { onStateChange(status); } catch {}
    return status;
  }

  async function revertActiveSession(reason = 'game-exited') {
    if (!activeSession || transitionInFlight) return null;
    transitionInFlight = true;
    const ended = activeSession;
    activeSession = null;
    let digest = null;
    try {
      await onRevertProfile(ended.profile, ended.baseline, reason);
      lastTransitionAt = new Date().toISOString();
      suiteLogger.info('game-watcher', `Reverted profile "${ended.profile.name}" (${reason}).`);

      if (settings.postGameDigestEnabled && ended.samples.length >= minDigestSamples) {
        digest = buildSessionDigest({
          gameName: ended.profile.name,
          processName: ended.profile.processName,
          profileId: ended.profile.id,
          startedAt: ended.startedAt,
          samples: ended.samples
        });
        appendSessionDigest(digest, userDataPath);
        try { onSessionDigest(digest); } catch {}
      }
    } catch (err) {
      suiteLogger.warn('game-watcher', `Failed to revert profile "${ended.profile.name}": ${err?.message || err}`);
    } finally {
      transitionInFlight = false;
      try { onStateChange(getStatus()); } catch {}
    }
    return digest;
  }

  async function handleStatsTick(stats) {
    if (!settings.watcherEnabled || transitionInFlight) return getStatus();
    const fgApp = String(stats?.fpsApp || '').trim();
    const profiles = loadGameProfiles(userDataPath);
    const evalRes = evaluateActiveGameProfile(fgApp, profiles);

    if (evalRes.matched && evalRes.profile) {
      // Same game already active -> record telemetry sample & reset exit debounce
      if (activeSession && activeSession.profile.id === evalRes.profile.id) {
        activeSession.missCount = 0;
        const fps = Number(stats?.fps);
        const ft = Number(stats?.avgFrameTimeMs) || (fps > 0 ? Number((1000 / fps).toFixed(2)) : 0);
        if (ft > 0 || Number.isFinite(Number(stats?.gpuTemp)) || Number.isFinite(Number(stats?.cpuTemp))) {
          activeSession.samples.push({
            ts: Date.now(),
            fps: fps > 0 ? fps : 0,
            frameTimeMs: ft,
            cpuTemp: Number.isFinite(Number(stats?.cpuTemp)) ? Number(stats.cpuTemp) : null,
            gpuTemp: Number.isFinite(Number(stats?.gpuTemp)) ? Number(stats.gpuTemp) : null,
            throttled: (Number(stats?.cpuTemp) >= 92) || (Number(stats?.gpuTemp) >= 85)
          });
          if (activeSession.samples.length > 600) {
            activeSession.samples.splice(0, activeSession.samples.length - 600);
          }
        }
        return getStatus();
      }

      // Switched directly from one matched game to another
      if (activeSession) {
        await revertActiveSession('switched-game');
      }

      transitionInFlight = true;
      try {
        const applyRes = await onApplyProfile(evalRes.profile);
        activeSession = {
          profile: evalRes.profile,
          startedAt: Date.now(),
          baseline: applyRes?.baseline || null,
          appliedActions: Array.isArray(applyRes?.applied) ? applyRes.applied : [],
          samples: [],
          missCount: 0
        };
        lastTransitionAt = new Date().toISOString();
        suiteLogger.info('game-watcher', `Auto-applied profile "${evalRes.profile.name}" for ${evalRes.profile.processName}.`, {
          powerPlan: evalRes.profile.powerPlan,
          hudCorner: evalRes.profile.hudCorner
        });
      } catch (err) {
        suiteLogger.warn('game-watcher', `Failed to apply profile "${evalRes.profile.name}": ${err?.message || err}`);
      } finally {
        transitionInFlight = false;
        try { onStateChange(getStatus()); } catch {}
      }
      return getStatus();
    }

    // No match on this tick — increment debounce counter before reverting
    if (activeSession) {
      activeSession.missCount += 1;
      if (activeSession.missCount >= exitDebounceTicks) {
        await revertActiveSession('game-exited');
      }
    }
    return getStatus();
  }

  return {
    getStatus,
    configure,
    handleStatsTick,
    revertActiveSession,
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
  const nameMatch = /"name"\s+"([^"]+)"/i.exec(str);
  const dirMatch = /"installdir"\s+"([^"]+)"/i.exec(str);
  if (!nameMatch || !dirMatch) return null;
  return {
    name: nameMatch[1].trim(),
    installDir: dirMatch[1].trim()
  };
}

function findPrimaryGameExe(dirPath, maxDepth = 3) {
  if (!dirPath || !fs.existsSync(dirPath)) return null;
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
        if (/^(_commonredist|redist|directx|dotnet|vcredist|easyanticheat|battleye|logs|crash|saved|__pycache__)$/i.test(ent.name)) {
          continue;
        }
        walk(full, depth + 1);
      } else if (ent.isFile() && /\.exe$/i.test(ent.name)) {
        const baseNoExt = ent.name.replace(/\.exe$/i, '');
        if (SKIP_EXE_RE.test(ent.name) || isProtectedProcessName(baseNoExt)) continue;
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {}
        // Prefer Unreal *-Win64-Shipping.exe or largest binary
        const shippingBonus = /-win64-shipping\.exe$/i.test(ent.name) ? 500_000_000 : 0;
        const score = size + shippingBonus;
        if (!best || score > best.score) {
          best = { processName: ent.name, fullPath: full, score };
        }
      }
    }
  }

  walk(dirPath, 0);
  return best ? { processName: best.processName, fullPath: best.fullPath } : null;
}

/**
 * 100% user-mode read-only scan of Steam, Epic Games, and Riot Games install folders.
 */
function detectInstalledGames(options = {}) {
  const env = options.env || process.env;
  const results = [];
  const seen = new Set();

  const pushGame = (entry) => {
    if (!entry || !entry.processName) return;
    const base = path.basename(entry.processName).replace(/\.exe$/i, '').trim();
    if (!base || isProtectedProcessName(base)) return;
    const key = base.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      name: String(entry.name || suggestGameNameFromExe(entry.processName)).trim().slice(0, 80),
      processName: `${base}.exe`,
      fullPath: String(entry.fullPath || ''),
      source: String(entry.source || 'Installed')
    });
  };

  // 1. Steam libraries
  const steamCandidates = [
    options.steamRoot,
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
          if (!parsed || /Steamworks Common Redistributables/i.test(parsed.name)) continue;
          const gameDir = path.join(steamapps, 'common', parsed.installDir);
          const exeHit = findPrimaryGameExe(gameDir, 3);
          if (exeHit) {
            pushGame({
              name: parsed.name,
              processName: exeHit.processName,
              fullPath: exeHit.fullPath,
              source: 'Steam'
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
          const full = data.InstallLocation ? path.join(data.InstallLocation, data.LaunchExecutable) : data.LaunchExecutable;
          const procName = path.basename(full);
          if (/\.exe$/i.test(procName)) {
            pushGame({
              name: data.DisplayName,
              processName: procName,
              fullPath: full,
              source: 'Epic Games'
            });
          }
        } catch {}
      }
    } catch {}
  }

  // 3. Riot Games (Valorant / League of Legends)
  const riotRoot = options.riotRoot || 'C:\\Riot Games';
  if (fs.existsSync(riotRoot)) {
    const valExe = path.join(riotRoot, 'VALORANT', 'live', 'ShooterGame', 'Binaries', 'Win64', 'VALORANT-Win64-Shipping.exe');
    if (fs.existsSync(valExe)) {
      pushGame({ name: 'Valorant', processName: 'VALORANT-Win64-Shipping.exe', fullPath: valExe, source: 'Riot Games' });
    }
    const lolExe = path.join(riotRoot, 'League of Legends', 'Game', 'League of Legends.exe');
    if (fs.existsSync(lolExe)) {
      pushGame({ name: 'League of Legends', processName: 'League of Legends.exe', fullPath: lolExe, source: 'Riot Games' });
    }
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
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
      'powershell.exe',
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
            if (seen.has(lower) || IGNORED_SYSTEM_PROCESSES.has(lower) || isProtectedProcessName(base)) continue;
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
  detectInstalledGames,
  listRunningUserProcesses
};
