/**
 * Static registry and deterministic ranking engine for the Ctrl+K Command Palette.
 * Covers every workstation tab, subtab, and quick action without any OS hooks.
 */
export const PALETTE_STATIC_ENTRIES = [
  // Quick Actions
  {
    id: 'action:flush-ram',
    kind: 'action',
    actionId: 'flushRam',
    category: 'Quick Actions',
    title: 'Flush RAM Working Set',
    subtitle: 'Trim idle process working sets safely in user mode (skips active games)',
    shortcutHint: 'TRIM',
    priority: 100,
    keywords: ['ram', 'memory', 'trim', 'flush', 'working set', 'free memory']
  },
  {
    id: 'action:quick-clean',
    kind: 'action',
    actionId: 'quickClean',
    category: 'Quick Actions',
    title: 'Quick Clean Temp & Cache',
    subtitle: 'Sweep user %TEMP%, Windows Temp, and Recycle Bin safely',
    shortcutHint: 'CLEAN',
    priority: 98,
    keywords: ['quick clean', 'temp', 'cache', 'junk', 'recycle bin', 'sweep']
  },
  {
    id: 'action:toggle-game-hud',
    kind: 'action',
    actionId: 'toggleGameHud',
    category: 'Quick Actions',
    title: 'Toggle In-Game Stats HUD',
    subtitle: 'Show or hide the anti-cheat-safe click-through FPS, 1%/0.1% Lows, CPU & GPU overlay',
    shortcutHint: 'HUD',
    priority: 96,
    keywords: ['game hud', 'fps', 'overlay', 'stats hud', '1% low', 'frame time']
  },
  {
    id: 'action:toggle-net-hud',
    kind: 'action',
    actionId: 'toggleNetHud',
    category: 'Quick Actions',
    title: 'Toggle Live Net Traffic HUD',
    subtitle: 'Show or hide the floating download/upload bandwidth overlay widget',
    shortcutHint: 'NET',
    priority: 94,
    keywords: ['net hud', 'traffic', 'bandwidth', 'speed widget', 'network overlay']
  },
  {
    id: 'action:gaming-ultra',
    kind: 'action',
    actionId: 'toggleGamingUltra',
    category: 'Quick Actions',
    title: 'Toggle Gaming Ultra Mode',
    subtitle: 'Switch Ultimate Performance power plan, 0% core park & unthrottled gaming net',
    shortcutHint: 'BOOST',
    priority: 92,
    keywords: ['gaming ultra', 'boost', 'power plan', 'core park', 'latency', 'fps boost']
  },
  {
    id: 'action:flush-dns',
    kind: 'action',
    actionId: 'flushDns',
    category: 'Quick Actions',
    title: 'Flush DNS Resolver Cache',
    subtitle: 'Execute ipconfig /flushdns to clear stale local DNS lookup records',
    shortcutHint: 'DNS',
    priority: 90,
    keywords: ['flush dns', 'dnscache', 'ipconfig', 'resolver cache']
  },
  {
    id: 'action:dns-leak-test',
    kind: 'action',
    actionId: 'runDnsLeakTest',
    category: 'Quick Actions',
    title: 'Run DNS Leak Test',
    subtitle: 'Audit OS-stub egress resolvers & Windows 11 DoH encryption status',
    shortcutHint: 'AUDIT',
    priority: 88,
    keywords: ['dns leak', 'leak test', 'doh', 'privacy', 'egress', 'audit']
  },
  {
    id: 'action:theme-picker',
    kind: 'action',
    actionId: 'openThemePicker',
    category: 'Quick Actions',
    title: 'Open Theme Picker (18 Themes)',
    subtitle: 'Switch UI theme & sculpted icon palette across light, glass & dark surfaces',
    shortcutHint: 'THEME',
    priority: 86,
    keywords: ['theme', 'appearance', 'dark mode', 'light mode', 'glass', 'colors', 'icons']
  },
  {
    id: 'action:export-diagnostics',
    kind: 'action',
    actionId: 'exportDiagnostics',
    category: 'Quick Actions',
    title: 'Export Diagnostic Report (.md / .json)',
    subtitle: 'Save rig-enriched, privacy-sanitized system & network diagnostics to file',
    shortcutHint: 'EXPORT',
    priority: 84,
    keywords: ['export', 'diagnostic', 'report', 'markdown', 'json', 'rig', 'sanitized']
  },
  {
    id: 'action:copy-diagnostics',
    kind: 'action',
    actionId: 'copyDiagnostics',
    category: 'Quick Actions',
    title: 'Copy Diagnostic Report to Clipboard',
    subtitle: 'Build privacy-redacted Markdown diagnostics and copy to clipboard',
    shortcutHint: 'COPY',
    priority: 82,
    keywords: ['copy', 'clipboard', 'diagnostic', 'report', 'markdown']
  },
  {
    id: 'action:check-updates',
    kind: 'action',
    actionId: 'checkUpdates',
    category: 'Quick Actions',
    title: 'Check Suite Updates',
    subtitle: 'Check stable GitHub releases, view Before/After changelogs & SHA-256 verification',
    shortcutHint: 'UPDATE',
    priority: 80,
    keywords: ['update', 'release', 'version', 'changelog', 'self-update', 'upgrade']
  },
  {
    id: 'action:revert-all-changes',
    kind: 'action',
    actionId: 'revertAllChanges',
    category: 'Quick Actions',
    title: 'Revert All Suite Changes',
    subtitle: 'Preview Config Ledger dry-run rollback plan to restore original Windows baselines',
    shortcutHint: 'ROLLBACK',
    priority: 78,
    keywords: ['revert', 'rollback', 'ledger', 'undo', 'restore baseline', 'suite changes']
  },

  // Tabs & Subtabs
  {
    id: 'nav:overview',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'cockpit',
    category: 'Navigation',
    title: 'Overview — Flight Telemetry & Health Cockpit',
    subtitle: 'Live gauges, quick pads, PC Health Score & workstation matrix',
    priority: 70,
    keywords: ['overview', 'home', 'cockpit', 'dashboard', 'health']
  },
  {
    id: 'nav:overview-hardware',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    category: 'Overview',
    title: 'Hardware, Power & Drivers (SMART & Battery)',
    subtitle: 'Verified WMI/CIM rig specs, NVMe SMART wear, battery report, sleep drain & driver age',
    priority: 69,
    keywords: ['hardware', 'rig', 'specs', 'smart', 'nvme', 'battery', 'power', 'drivers']
  },
  {
    id: 'nav:overview-triage',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'triage',
    category: 'Overview',
    title: 'Diagnostics, Smart Triage & BSOD Crash Doctor',
    subtitle: 'Event Viewer BSOD stop codes, Kernel-Power 41 analysis & symptom finder',
    priority: 68,
    keywords: ['triage', 'diagnostics', 'bsod', 'crash doctor', 'event viewer', 'stop code']
  },
  {
    id: 'nav:cleaner-general',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'general',
    category: 'System & Clean',
    title: 'Quick & Temp Clean',
    subtitle: 'User %TEMP%, Windows Temp, Recycle Bin, Thumbnails, Logs, Crash Dumps',
    priority: 66,
    keywords: ['cleaner', 'general', 'temp', 'recycle bin', 'thumbnails', 'logs', 'wer', 'clipboard']
  },
  {
    id: 'nav:cleaner-system',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'system',
    category: 'System & Clean',
    title: 'Windows System Clean (DISM / WinSxS)',
    subtitle: 'Windows Update Cache, Delivery Optimization, Prefetch, Event Logs & WinSxS analysis',
    priority: 65,
    keywords: ['system clean', 'winsxs', 'dism', 'update cache', 'prefetch', 'event logs', 'resetbase']
  },
  {
    id: 'nav:cleaner-browser',
    kind: 'navigate',
    tab: 'cleaner',
    subTab: 'browser',
    category: 'System & Clean',
    title: 'Browser Cache Purge',
    subtitle: 'Chrome, Edge, Brave, Firefox cache, history & cookies with open-app detection',
    priority: 64,
    keywords: ['browser', 'chrome', 'edge', 'brave', 'firefox', 'cookies', 'history', 'cache']
  },
  {
    id: 'nav:storage-visualizer',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'visualizer',
    category: 'Storage Analyzer',
    title: 'Disk Space Sunburst Visualizer',
    subtitle: 'Interactive WizTree-Lite folder sunburst and treemap drill-down',
    priority: 63,
    keywords: ['storage', 'visualizer', 'sunburst', 'treemap', 'wiztree', 'folder size']
  },
  {
    id: 'nav:storage-largefiles',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'largefiles',
    category: 'Storage Analyzer',
    title: 'Large Files Finder',
    subtitle: 'Scan drives for oversized files and reclaim storage safely',
    priority: 62,
    keywords: ['storage', 'large files', 'disk usage', 'big files']
  },
  {
    id: 'nav:storage-duplicates',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'duplicates',
    category: 'Storage Analyzer',
    title: 'Duplicate File Hunter',
    subtitle: 'Recursive size & SHA-256 duplicate scan with truncation alerts',
    priority: 61,
    keywords: ['duplicates', 'duplicate files', 'sha256', 'sha-256', 'hunter', 'dedupe']
  },
  {
    id: 'nav:storage-shortcuts',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'shortcuts',
    category: 'Storage Analyzer',
    title: 'Empty Dirs & Broken Shortcuts',
    subtitle: 'Bottom-up empty folder prune and broken .lnk shortcut cleaner',
    priority: 60,
    keywords: ['empty dirs', 'shortcuts', 'broken shortcuts', 'lnk', 'folders']
  },
  {
    id: 'nav:optimizer-memory',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'memory',
    category: 'PC Optimization',
    title: 'RAM & Storage Drives',
    subtitle: 'Circular RAM working set instrument & per-drive NVMe/SSD/HDD visualizer',
    priority: 58,
    keywords: ['optimizer', 'ram', 'memory', 'drives', 'nvme', 'ssd', 'hdd']
  },
  {
    id: 'nav:optimizer-startup',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'startup',
    category: 'PC Optimization',
    title: 'Boot Startup Apps',
    subtitle: 'Inspect & remove HKCU, HKLM, WOW6432Node & ProgramData startup entries',
    priority: 57,
    keywords: ['startup', 'boot', 'autorun', 'startup programs']
  },
  {
    id: 'nav:optimizer-services',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'services',
    category: 'PC Optimization',
    title: 'Background Services',
    subtitle: 'Tune non-essential services safely (HDD SysMain caution, Config Ledger tracked)',
    priority: 56,
    keywords: ['services', 'sysmain', 'diagtrack', 'windows services']
  },
  {
    id: 'nav:debloaters',
    kind: 'navigate',
    tab: 'optimizer',
    subTab: 'debloaters',
    category: 'PC Optimization',
    title: 'Windows Debloaters & Telemetry Tweaks',
    subtitle: 'Disable telemetry, NTFS tuning, Hibernation & baseline Config Ledger',
    priority: 55,
    keywords: ['debloater', 'debloat', 'tweaks', 'hibernation', 'telemetry', 'ntfs', 'bloatware']
  },
  {
    id: 'nav:gaming-ultra',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'ultra',
    category: 'Gaming Hub',
    title: 'Gaming Hub — Ultra Mode & Boost',
    subtitle: 'Ultimate Performance power plan, 0% core park & unthrottled gaming network',
    priority: 54,
    keywords: ['gaming', 'gaming hub', 'gaming ultra', 'fps boost', 'power plan', 'core park']
  },
  {
    id: 'nav:gaming-hud',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'hudstyles',
    category: 'Gaming Hub',
    title: 'In-Game HUD & Overlay Studio',
    subtitle: 'Interactive HUD styles, 8-zone screen anchors, metrics, font size, opacity & hotkey',
    priority: 54,
    keywords: ['hud', 'overlay', 'safe zone', 'hud style', 'opacity', 'hotkey', 'font size']
  },
  {
    id: 'nav:smart-health',
    kind: 'navigate',
    tab: 'smart',
    subTab: null,
    category: 'Storage & Health',
    title: 'SSD / NVMe SMART Health & Wear Monitor',
    subtitle: 'Live TBW wear %, temperatures, power-on hours & early failure warnings',
    priority: 67,
    keywords: ['smart', 'nvme', 'ssd', 'wear', 'tbw', 'disk health']
  },
  {
    id: 'nav:gaming-profiles',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'profiles',
    category: 'Gaming Hub',
    title: 'Per-Game Automatic Profile Switcher',
    subtitle: 'Auto-apply power plan, HUD corner & DNS when launching games (anti-cheat safe)',
    priority: 53,
    keywords: ['game profiles', 'auto switch', 'profiles', 'foreground game']
  },
  {
    id: 'nav:storage-captures',
    kind: 'navigate',
    tab: 'storage',
    subTab: 'captures',
    category: 'Storage Analyzer',
    title: 'Game Captures & Clips Manager',
    subtitle: 'Inspect and manage Windows Game Bar captures, clips & screenshots',
    priority: 52,
    keywords: ['captures', 'clips', 'screenshots', 'game bar', 'dvr', 'recordings']
  },
  {
    id: 'nav:gaming-framepacing',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'framepacing',
    category: 'Gaming Hub',
    title: 'Frame Pacing, 1%/0.1% Lows & Stutter Analytics',
    subtitle: 'Live ETW frame-time graph, stutter grade and CSV session export',
    priority: 53,
    keywords: ['frame pacing', 'frame time', 'frametime', '1% low', '0.1% low', 'stutter']
  },
  {
    id: 'nav:appstore-browse',
    kind: 'navigate',
    tab: 'appstore',
    subTab: 'browse',
    category: 'AppStore',
    title: 'AppStore — Browse Apps, Drivers & 1-Click Runtimes',
    subtitle: 'Install Browsers, Gaming Tools, GPU/Mobo/RGB Drivers & .NET/VC++/DirectX Packs',
    priority: 58,
    keywords: ['appstore', 'browse', 'runtimes', 'dotnet', 'vcredist', 'directx', 'drivers', 'nvidia', 'amd', 'openrgb', 'gcc', 'lian li']
  },
  {
    id: 'nav:apps-uninstaller',
    kind: 'navigate',
    tab: 'appstore',
    subTab: 'uninstall',
    category: 'AppStore',
    title: 'AppStore — Installed Apps & Revo Uninstaller',
    subtitle: 'Browse installed EXE/MSI/Store apps with logos & uninstall with deep leftover cleanup',
    priority: 54,
    keywords: ['uninstaller', 'uninstall', 'installed', 'apps', 'software', 'programs', 'logos', 'revo', 'leftovers', 'remove app']
  },
  {
    id: 'nav:apps-updates',
    kind: 'navigate',
    tab: 'appstore',
    subTab: 'updates',
    category: 'AppStore',
    title: 'AppStore — Available App Updates',
    subtitle: 'Scan & update outdated installed apps in-place at existing install locations',
    priority: 51,
    keywords: ['winget', 'app updates', 'updates', 'packages', 'outdated apps']
  },
  {
    id: 'nav:apps-extensions',
    kind: 'navigate',
    tab: 'apps',
    subTab: 'extensions',
    category: 'Apps & Scheduler',
    title: 'Browser Extension Security Audit',
    subtitle: 'Inspect Chrome, Edge, Brave & Firefox extensions for high-risk permissions',
    priority: 50,
    keywords: ['extensions', 'browser addons', 'permissions', 'chrome', 'edge', 'firefox']
  },
  {
    id: 'nav:apps-scheduler',
    kind: 'navigate',
    tab: 'apps',
    subTab: 'scheduler',
    category: 'Apps & Scheduler',
    title: 'Maintenance Scheduler',
    subtitle: 'Configure automated RunLevel Limited background temp & cache maintenance',
    priority: 50,
    keywords: ['scheduler', 'scheduled task', 'automation', 'cron', 'maintenance']
  },
  {
    id: 'nav:network-sockets',
    kind: 'navigate',
    tab: 'network',
    subTab: 'sockets',
    category: 'Network & Wi-Fi',
    title: 'Socket Guard & Inspector',
    subtitle: 'Live TCP connections, opt-in ETW per-app bandwidth, and process firewall blocks',
    priority: 48,
    keywords: ['sockets', 'connections', 'firewall', 'bandwidth', 'etw', 'network guard']
  },
  {
    id: 'nav:network-dns',
    kind: 'navigate',
    tab: 'network',
    subTab: 'dns',
    category: 'Network & Wi-Fi',
    title: 'DNS & DoH Shield',
    subtitle: 'Cloudflare/NextDNS/Quad9/Custom DoH profiles, benchmark & OS-stub leak audit',
    priority: 48,
    keywords: ['dns', 'doh', 'cloudflare', 'nextdns', 'quad9', 'adguard', 'dhcp', 'leak']
  },
  {
    id: 'nav:network-lan',
    kind: 'navigate',
    tab: 'network',
    subTab: 'lan',
    category: 'Network & Wi-Fi',
    title: 'LAN Subnet Scanner',
    subtitle: 'Discover active devices on your local network subnet (read-only)',
    priority: 47,
    keywords: ['lan', 'subnet', 'scanner', 'local network', 'devices', 'arp']
  },
  {
    id: 'nav:network-route',
    kind: 'navigate',
    tab: 'network',
    subTab: 'route',
    category: 'Network & Wi-Fi',
    title: 'Route & Packet-Loss Diagnostics (MTR-Lite)',
    subtitle: 'Hop-by-hop ICMP latency and packet-loss trace to pinpoint ISP bottlenecks',
    priority: 47,
    keywords: ['route', 'traceroute', 'mtr', 'hops', 'packet loss', 'isp']
  },
  {
    id: 'nav:network-repair',
    kind: 'navigate',
    tab: 'network',
    subTab: 'repair',
    category: 'Network & Wi-Fi',
    title: 'Adapter & IP Repairs',
    subtitle: 'Flush DNS, Release/Renew IP, Winsock Reset, TCP/IP Stack, ARP Cache & Ping',
    priority: 47,
    keywords: ['repair', 'winsock', 'tcpip', 'arp', 'adapter', 'ping', 'ipconfig']
  },
  {
    id: 'nav:network-wifi',
    kind: 'navigate',
    tab: 'network',
    subTab: 'wifi',
    category: 'Network & Wi-Fi',
    title: 'Wi-Fi Key Viewer',
    subtitle: 'View saved wireless profiles and reveal single SSID keys on explicit click',
    priority: 46,
    keywords: ['wifi', 'wi-fi', 'password', 'ssid', 'wlan', 'wireless key']
  },
  {
    id: 'nav:speedtest',
    kind: 'navigate',
    tab: 'speedtest',
    subTab: null,
    category: 'Network & Security',
    title: 'Speedtest Bench',
    subtitle: 'Multi-endpoint Cloudflare/LibreSpeed/Custom HTTPS throughput & bufferbloat bench',
    priority: 44,
    keywords: ['speedtest', 'bandwidth', 'download', 'upload', 'latency', 'jitter', 'ookla', 'librespeed']
  },
  {
    id: 'nav:security-checkpoints',
    kind: 'navigate',
    tab: 'security',
    subTab: 'checkpoints',
    category: 'Restore & Rollback',
    title: 'Restore & Rollback (Config Ledger)',
    subtitle: 'Windows System Restore points, Action Timeline & Atomic Suite Config Ledger',
    priority: 40,
    keywords: ['checkpoints', 'restore point', 'rollback', 'config ledger', 'recovery', 'timeline']
  },
  {
    id: 'nav:bottleneck-audit',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'hardware',
    category: 'Overview',
    title: 'Rig Bottleneck Audit (Read-Only)',
    subtitle: 'Check display Hz, single-channel RAM, XMP hints, PCIe, SSD headroom & pagefile',
    priority: 52,
    keywords: ['bottleneck', 'hz', 'ram channel', 'xmp', 'pcie', 'pagefile']
  },
  {
    id: 'nav:culprit-triage',
    kind: 'navigate',
    tab: 'overview',
    subTab: 'triage',
    category: 'Overview',
    title: 'Why Is My PC Slow? (Live Culprit Triage)',
    subtitle: 'Demand-only top CPU/RAM/Disk/Net processes & warn-only background conflicts',
    priority: 53,
    keywords: ['slow pc', 'culprit', 'top cpu', 'top ram', 'conflicts']
  },
  {
    id: 'nav:gaming-latency',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'latency',
    category: 'Gaming Hub',
    title: 'Display, Input & Latency Stack Checklist',
    subtitle: 'Read-only Hz, VRR, Game Mode, HAGS, FSO & mouse accel checks',
    priority: 52,
    keywords: ['latency', 'vrr', 'hags', 'fso', 'mouse acceleration', 'game mode']
  },
  {
    id: 'nav:gaming-history',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'history',
    category: 'Gaming Hub',
    title: 'Game Session History & Revert Verification',
    subtitle: 'FPS, 1%/0.1% lows, peak temps, peak VRAM & clean revert badge',
    priority: 51,
    keywords: ['session history', 'digests', 'vram', 'reverted cleanly']
  },
  {
    id: 'nav:gaming-workprofiles',
    kind: 'navigate',
    tab: 'gaming',
    subTab: 'workprofiles',
    category: 'Gaming Hub',
    title: 'Daily Work & Battery Profiles',
    subtitle: 'Reversible Focus, Calls & Battery power plan profiles',
    priority: 50,
    keywords: ['work profile', 'focus', 'battery', 'meetings']
  }
];

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fuzzySubsequenceScore(text, token) {
  if (!token || token.length < 2) return 0;
  let ti = 0;
  let gaps = 0;
  let lastMatch = -1;
  for (let i = 0; i < text.length && ti < token.length; i++) {
    if (text[i] === token[ti]) {
      if (lastMatch !== -1 && i - lastMatch > 1) {
        gaps += (i - lastMatch - 1);
      }
      lastMatch = i;
      ti++;
    }
  }
  if (ti < token.length) return 0;
  return Math.max(10, 45 - Math.min(35, gaps * 2));
}

function scoreSingleToken(item, token) {
  const title = String(item.title || '').toLowerCase();
  const subtitle = String(item.subtitle || '').toLowerCase();
  const category = String(item.category || '').toLowerCase();
  const keywords = Array.isArray(item.keywords) ? item.keywords.map(k => String(k).toLowerCase()) : [];

  let best = 0;
  const wordPrefixRe = new RegExp(`(?:^|[\\s\\-_/(&])${escapeRegExp(token)}`, 'i');

  if (title === token) best = Math.max(best, 1000);
  else if (title.startsWith(token)) best = Math.max(best, 720);
  else if (wordPrefixRe.test(title)) best = Math.max(best, 520);
  else if (title.includes(token)) best = Math.max(best, 340);

  for (const kw of keywords) {
    if (kw === token) best = Math.max(best, 420);
    else if (kw.startsWith(token)) best = Math.max(best, 300);
    else if (wordPrefixRe.test(kw)) best = Math.max(best, 240);
    else if (kw.includes(token)) best = Math.max(best, 180);
  }

  if (subtitle.startsWith(token) || wordPrefixRe.test(subtitle)) best = Math.max(best, 150);
  else if (subtitle.includes(token)) best = Math.max(best, 110);

  if (category.includes(token)) best = Math.max(best, 90);

  if (best === 0) {
    const fuzzy = fuzzySubsequenceScore(title, token);
    if (fuzzy > 0) best = fuzzy;
  }

  return best;
}

/**
 * Ranks command palette items deterministically by match quality and base priority.
 */
export function rankPaletteItems(items, rawQuery = '') {
  const list = Array.isArray(items) ? items : [];
  const query = String(rawQuery || '').trim().toLowerCase();

  if (!query) {
    return [...list].sort((a, b) => {
      const pa = Number(a.priority) || 0;
      const pb = Number(b.priority) || 0;
      if (pb !== pa) return pb - pa;
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
  }

  const tokens = query.split(/\s+/).filter(Boolean);
  const scored = [];

  for (const item of list) {
    const title = String(item.title || '').toLowerCase();
    const keywords = Array.isArray(item.keywords) ? item.keywords.map(k => String(k).toLowerCase()) : [];

    let totalScore = 0;
    let allTokensMatched = true;

    for (const tok of tokens) {
      const tokScore = scoreSingleToken(item, tok);
      if (tokScore <= 0) {
        allTokensMatched = false;
        break;
      }
      totalScore += tokScore;
    }

    if (!allTokensMatched) continue;

    // Full-phrase bonuses so exact multi-word queries like "flush ram" or "dns leak" float cleanly to #1
    if (title === query) totalScore += 1200;
    else if (title.startsWith(query)) totalScore += 650;
    else if (title.includes(query)) totalScore += 420;
    else if (keywords.some(k => k === query)) totalScore += 500;
    else if (keywords.some(k => k.includes(query))) totalScore += 260;

    if (item.kind === 'action') totalScore += 25;
    totalScore += (Number(item.priority) || 0) * 0.1;

    scored.push({ item, score: totalScore });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const pa = Number(a.item.priority) || 0;
    const pb = Number(b.item.priority) || 0;
    if (pb !== pa) return pb - pa;
    return String(a.item.title || '').localeCompare(String(b.item.title || ''));
  });

  return scored.map(entry => entry.item);
}
