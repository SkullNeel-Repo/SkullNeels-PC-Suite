const TELEMETRY_DECK_MODES = ['off', 'compact', 'important', 'detailed'];
const TELEMETRY_DECK_CYCLE = ['compact', 'important', 'detailed', 'off'];
const DEFAULT_TELEMETRY_DECK_HOTKEY = 'Alt+Shift+P';
const DEFAULT_TELEMETRY_DECK_CORNER = 'top-left';
const DEFAULT_HUD_SCALE = 1.0;
const MIN_HUD_SCALE = 0.75;
const MAX_HUD_SCALE = 1.5;

const TELEMETRY_DECK_LABELS = {
  off: 'Off',
  compact: 'Compact',
  important: 'Important',
  detailed: 'Detailed'
};

// Processes that should NEVER be displayed as an active game title
const NON_GAME_PROCESS_RE = /^(?:explorer|dwm|taskmgr|cmd|powershell|pwsh|conhost|windowsterminal|chrome|msedge|firefox|brave|opera|vivaldi|discord|spotify|steam|steamwebhelper|epicgameslauncher|battle\.net|riotclientservices|riotclientux|electron|code|cursor|notepad|notepad\+\+|devenv|skullneel.*|sn_telemetry|searchhost|shellexperiencehost|startmenuexperiencehost|lockapp|applicationframehost|systemsettings|widgetboard|textinputhost|obs64|obs32|nvidia\s*share|amdsoftware|radeonsoftware|msiafterburner|rtss|hwinfo64|vlc|mpv|wmplayer|excel|winword|powerpnt|outlook|teams|slack|zoom|telegram|whatsapp|postman|git|node|python|javaw?)$/i;

// Known exe -> accurate display title mapping (case-insensitive substring/exact key)
const KNOWN_GAME_TITLES = [
  [/^cs2(?:\.exe)?$/i, 'Counter-Strike 2', true],
  [/^csgo(?:\.exe)?$/i, 'CS:GO', true],
  [/^valorant(?:-win64-shipping)?(?:\.exe)?$/i, 'VALORANT', true],
  [/^r5apex(?:\.exe)?$/i, 'Apex Legends', true],
  [/^fortniteclient-win64-shipping(?:\.exe)?$/i, 'Fortnite', true],
  [/^overwatch(?:\.exe)?$/i, 'Overwatch 2', true],
  [/^rainbowsix(?:_vulkan|_be)?(?:\.exe)?$/i, 'Rainbow Six Siege', true],
  [/^rocketleague(?:\.exe)?$/i, 'Rocket League', true],
  [/^cod(?:\.exe)?$|^modernwarfare(?:\.exe)?$/i, 'Call of Duty', true],
  [/^tslgame(?:\.exe)?$|^pubg(?:\.exe)?$/i, 'PUBG', true],
  [/^league of legends(?:\.exe)?$|^leagueclientux(?:\.exe)?$/i, 'League of Legends', true],
  [/^dota2(?:\.exe)?$/i, 'Dota 2', true],
  [/^rustclient(?:\.exe)?$/i, 'Rust', true],
  [/^escapefromtarkov(?:\.exe)?$/i, 'Escape from Tarkov', true],
  [/^destiny2(?:\.exe)?$/i, 'Destiny 2', true],
  [/^bf2042(?:\.exe)?$/i, 'Battlefield 2042', true],
  [/^bfv(?:\.exe)?$/i, 'Battlefield V', true],
  [/^bf1(?:\.exe)?$/i, 'Battlefield 1', true],
  [/^huntgame(?:\.exe)?$/i, 'Hunt: Showdown', true],
  [/^helldivers2(?:\.exe)?$/i, 'Helldivers 2', true],
  [/^marvelrivals(?:-win64-shipping)?(?:\.exe)?$/i, 'Marvel Rivals', true],
  [/^deadlock(?:\.exe)?$/i, 'Deadlock', true],
  [/^thefinals(?:\.exe)?$|^discovery(?:\.exe)?$/i, 'THE FINALS', true],
  [/^fc2[456](?:\.exe)?$|^fifa2[23](?:\.exe)?$/i, 'EA Sports FC', true],
  [/^warframe(?:\.x64)?(?:\.exe)?$/i, 'Warframe', true],
  [/^gtav(?:_enhanced)?(?:\.exe)?$|^gta5(?:_enhanced)?(?:\.exe)?$/i, 'GTA V', true],
  [/^gtavi(?:\.exe)?$|^gta6(?:\.exe)?$/i, 'GTA VI', true],
  [/^cyberpunk2077(?:\.exe)?$/i, 'Cyberpunk 2077', false],
  [/^eldenring(?:\.exe)?$/i, 'ELDEN RING', false],
  [/^rdr2(?:\.exe)?$/i, 'Red Dead Redemption 2', false],
  [/^witcher3(?:\.exe)?$/i, 'The Witcher 3', false],
  [/^bg3(?:_dx11)?(?:\.exe)?$/i, "Baldur's Gate 3", false],
  [/^starfield(?:\.exe)?$/i, 'Starfield', false],
  [/^hogwartslegacy(?:\.exe)?$/i, 'Hogwarts Legacy', false],
  [/^forzahorizon5(?:\.exe)?$/i, 'Forza Horizon 5', true],
  [/^spider-?man(?:2|remastered)?(?:\.exe)?$/i, 'Spider-Man', false],
  [/^alanwake2(?:\.exe)?$/i, 'Alan Wake 2', false],
  [/^blackmythwukong(?:\.exe)?$|^b1-win64-shipping(?:\.exe)?$/i, 'Black Myth: Wukong', false],
  [/^stardewvalley(?:\.exe)?$/i, 'Stardew Valley', false],
  [/^minecraft(?:\.windows)?(?:\.exe)?$/i, 'Minecraft', true],
  [/^robloxplayerbeta(?:\.exe)?$/i, 'Roblox', true],
  [/^genshinimpact(?:\.exe)?$/i, 'Genshin Impact', true],
  [/^honkaistarrail(?:\.exe)?$/i, 'Honkai: Star Rail', true]
];

const ONLINE_GAME_NAME_RE = /\b(?:counter-?strike|cs2|cs:go|valorant|apex legends|fortnite|overwatch|rainbow six|rocket league|call of duty|warzone|pubg|league of legends|dota|rust|tarkov|destiny|battlefield|hunt:\s*showdown|helldivers|marvel rivals|deadlock|the finals|ea sports fc|fifa|warframe|gta\s*(?:v|5|vi|6|online)|forza horizon|minecraft|roblox|genshin|star rail|multiplayer|ranked)\b/i;

function normalizeTelemetryDeckMode(raw, fallback = 'off') {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (TELEMETRY_DECK_MODES.includes(clean)) return clean;
  }
  return TELEMETRY_DECK_MODES.includes(fallback) ? fallback : 'off';
}

function normalizeHudScale(raw, fallback = DEFAULT_HUD_SCALE) {
  if (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) {
    const n = Number(raw);
    if (Number.isFinite(n)) {
      return Math.round(Math.min(MAX_HUD_SCALE, Math.max(MIN_HUD_SCALE, n)) * 100) / 100;
    }
  }
  return Math.round(Math.min(MAX_HUD_SCALE, Math.max(MIN_HUD_SCALE, Number(fallback) || DEFAULT_HUD_SCALE)) * 100) / 100;
}

/**
 * Single-key 4-step cycle:
 * 1st press: off -> compact
 * 2nd press: compact -> important
 * 3rd press: important -> detailed
 * 4th press: detailed -> off
 * 5th press: off -> compact (repeats)
 */
function getNextTelemetryDeckMode(currentMode) {
  const cur = normalizeTelemetryDeckMode(currentMode, 'off');
  switch (cur) {
    case 'off':
      return 'compact';
    case 'compact':
      return 'important';
    case 'important':
      return 'detailed';
    case 'detailed':
    default:
      return 'off';
  }
}

function getTelemetryDeckStepMeta(mode) {
  const cur = normalizeTelemetryDeckMode(mode, 'off');
  const next = getNextTelemetryDeckMode(cur);
  const pressMap = { off: 0, compact: 1, important: 2, detailed: 3 };
  return {
    mode: cur,
    label: TELEMETRY_DECK_LABELS[cur],
    nextMode: next,
    nextLabel: TELEMETRY_DECK_LABELS[next],
    stepIndex: pressMap[cur]
  };
}

function cleanExeToDisplayName(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const base = trimmed.split(/[\\/]/).pop() || '';
  if (!base) return '';
  const noExt = base.replace(/\.exe$/i, '').trim();
  if (!noExt || NON_GAME_PROCESS_RE.test(noExt) || NON_GAME_PROCESS_RE.test(base)) {
    return '';
  }
  for (let i = 0; i < KNOWN_GAME_TITLES.length; i += 1) {
    const [re, label] = KNOWN_GAME_TITLES[i];
    if (re.test(base) || re.test(noExt)) {
      return label;
    }
  }
  if (/^(?:foreground|desktop|idle|system|none|unknown|system telemetry)$/i.test(noExt)) {
    return '';
  }
  // Strip common Unreal/shipping suffixes
  const cleaned = noExt
    .replace(/[-_](?:win64|win32|x64|x86)[-_]shipping$/i, '')
    .replace(/[-_](?:dx11|dx12|vulkan|be|eac)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || NON_GAME_PROCESS_RE.test(cleaned)) return '';
  return cleaned;
}

/**
 * Returns the accurate active game display name, or '' (blank) when no game is active.
 */
function resolveActiveGameName(stats = {}) {
  if (!stats || typeof stats !== 'object') return '';
  const profileName = String(stats.activeGameProfile || '').trim();
  if (profileName && !/^(?:default|none|system|system telemetry|desktop|foreground)$/i.test(profileName)) {
    return profileName;
  }
  const fromApp = cleanExeToDisplayName(stats.fpsApp);
  if (fromApp) return fromApp;
  const fromExe = cleanExeToDisplayName(stats.fpsExe);
  if (fromExe) return fromExe;
  return '';
}

function isRelevantOnlineGame(gameNameOrExe, stats = null) {
  if (stats && typeof stats.isOnlineGame === 'boolean') {
    return stats.isOnlineGame;
  }
  const raw = String(gameNameOrExe || '').trim();
  if (!raw) return false;
  const base = raw.split(/[\\/]/).pop() || '';
  const noExt = base.replace(/\.exe$/i, '').trim();
  for (let i = 0; i < KNOWN_GAME_TITLES.length; i += 1) {
    const [re, label, isOnline] = KNOWN_GAME_TITLES[i];
    if (re.test(base) || re.test(noExt) || label.toLowerCase() === raw.toLowerCase()) {
      return Boolean(isOnline);
    }
  }
  return ONLINE_GAME_NAME_RE.test(raw);
}

/**
 * Anti-cheat safe contextual ping resolver:
 * Only returns a ping number when a relevant online game is active AND
 * a real user-mode measured pingMs (> 0) is available. Otherwise returns null (hidden).
 */
function resolveGamePingForHud(stats = {}, activeGameName = '') {
  if (!stats || typeof stats !== 'object') return null;
  const resolvedName = activeGameName || resolveActiveGameName(stats);
  if (!resolvedName) return null;
  if (!isRelevantOnlineGame(resolvedName, stats) && !isRelevantOnlineGame(stats.fpsApp || stats.fpsExe, stats)) {
    return null;
  }
  const ping = Number(stats.pingMs);
  if (!Number.isFinite(ping) || ping <= 0 || ping > 999) {
    return null;
  }
  if (stats.pingScope === 'local' || stats.pingScope === 'gateway') {
    return null;
  }
  return Math.round(ping);
}

function computeRollingLongestFrameMs(history, windowMs = 60000, nowMs = Date.now()) {
  if (!Array.isArray(history) || history.length === 0) return null;
  const cutoff = nowMs - Math.max(1000, Number(windowMs) || 60000);
  let maxMs = 0;
  for (let i = 0; i < history.length; i += 1) {
    const entry = history[i];
    if (!entry || typeof entry !== 'object') continue;
    const ts = Number(entry.ts);
    const ms = Number(entry.ms);
    if (Number.isFinite(ts) && ts >= cutoff && Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs > 0 ? Number(maxMs.toFixed(1)) : null;
}

/**
 * Pure user-mode bottleneck advisor.
 * Uses only real CPU / GPU / RAM / FPS metrics — never fabricates values.
 */
function analyzeHudBottleneck(stats = {}) {
  const fps = Number(stats?.fps);
  const hasFps = Number.isFinite(fps) && fps > 0;
  const cpu = Number(stats?.cpuUsage);
  const gpu = Number(stats?.gpuUsage);
  const ram = Number(stats?.ramUsage);
  const low1 = Number(stats?.fps1Low);
  const hasCpu = Number.isFinite(cpu) && cpu >= 0;
  const hasGpu = Number.isFinite(gpu) && gpu >= 0;
  const hasRam = Number.isFinite(ram) && ram >= 0;
  const capFps = Number(stats?.fpsCap);

  if (hasFps && Number.isFinite(capFps) && capFps >= 24 && Math.abs(fps - capFps) <= 2 && (!hasGpu || gpu < 90)) {
    return {
      headline: `Capped at ${Math.round(capFps)} FPS`,
      hint: 'Raise the frame rate limit in Settings',
      tone: 'amber'
    };
  }
  if (!hasFps) {
    if (stats?.fpsAdvisory === 'needs-admin') {
      return {
        headline: 'ETW FPS needs elevation',
        hint: 'Run as Administrator to stream live game frames',
        tone: 'amber'
      };
    }
    return {
      headline: 'System telemetry ready',
      hint: 'Launch a game to capture live frame pacing',
      tone: 'neutral'
    };
  }
  if (hasGpu && gpu >= 95 && (!hasCpu || cpu < 88)) {
    return {
      headline: 'GPU is the limit',
      hint: 'Lower upscaling, shadows, or ray tracing',
      tone: 'amber'
    };
  }
  if (hasCpu && cpu >= 90 && (!hasGpu || gpu < 85)) {
    return {
      headline: 'CPU is the limit',
      hint: 'Close background tasks or lower draw distance',
      tone: 'danger'
    };
  }
  if (hasRam && ram >= 90) {
    return {
      headline: 'High RAM pressure',
      hint: 'Trim background apps to prevent page-file hitching',
      tone: 'danger'
    };
  }
  if (Number.isFinite(low1) && low1 > 0 && fps >= 40 && (low1 / fps) < 0.62) {
    return {
      headline: 'Frame-time variance detected',
      hint: 'Enable Reflex/Anti-Lag or cap FPS slightly below avg',
      tone: 'amber'
    };
  }
  return {
    headline: 'Balanced frame pacing',
    hint: 'CPU & GPU headroom healthy for smooth gameplay',
    tone: 'good'
  };
}

function getTelemetryDeckWindowSize(mode, scale = DEFAULT_HUD_SCALE) {
  const s = normalizeHudScale(scale, DEFAULT_HUD_SCALE);
  let base;
  switch (normalizeTelemetryDeckMode(mode, 'off')) {
    case 'compact':
      base = { width: 420, height: 48 };
      break;
    case 'important':
      base = { width: 290, height: 196 };
      break;
    case 'detailed':
    default:
      base = { width: 320, height: 470 };
      break;
  }
  return {
    width: Math.ceil(base.width * s),
    height: Math.ceil(base.height * s)
  };
}

function getLoadTone(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n) || n < 0) return 'neutral';
  if (n >= 85) return 'danger';
  if (n >= 60) return 'amber';
  return 'good';
}

function getFpsTone(fps) {
  const n = Number(fps);
  if (!Number.isFinite(n) || n <= 0) return 'neutral';
  if (n < 30) return 'danger';
  if (n < 60) return 'amber';
  if (n >= 120) return 'good';
  return 'cool';
}

function getFrameTimeTone(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return 'neutral';
  if (n > 33.4) return 'danger';
  if (n > 16.8) return 'amber';
  if (n <= 8.5) return 'good';
  return 'cool';
}

function getTempTone(tempC) {
  const n = Number(tempC);
  if (!Number.isFinite(n) || n <= 0) return 'neutral';
  if (n >= 85) return 'danger';
  if (n >= 70) return 'amber';
  return 'good';
}

function getPingTone(pingMs) {
  const n = Number(pingMs);
  if (!Number.isFinite(n) || n <= 0) return 'neutral';
  if (n >= 80) return 'danger';
  if (n >= 40) return 'amber';
  return 'good';
}

const TONE_HEX = {
  good: '#4ade80',
  cool: '#f8fafc',
  cyan: '#22d3ee',
  amber: '#fbbf24',
  danger: '#f87171',
  neutral: '#cbd5e1'
};

module.exports = {
  TELEMETRY_DECK_MODES,
  TELEMETRY_DECK_CYCLE,
  TELEMETRY_DECK_LABELS,
  DEFAULT_TELEMETRY_DECK_HOTKEY,
  DEFAULT_TELEMETRY_DECK_CORNER,
  DEFAULT_HUD_SCALE,
  MIN_HUD_SCALE,
  MAX_HUD_SCALE,
  TONE_HEX,
  normalizeTelemetryDeckMode,
  normalizeHudScale,
  getNextTelemetryDeckMode,
  getTelemetryDeckStepMeta,
  resolveActiveGameName,
  isRelevantOnlineGame,
  resolveGamePingForHud,
  computeRollingLongestFrameMs,
  analyzeHudBottleneck,
  getTelemetryDeckWindowSize,
  getLoadTone,
  getFpsTone,
  getFrameTimeTone,
  getTempTone,
  getPingTone
};
