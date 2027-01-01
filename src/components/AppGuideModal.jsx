import { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Lightbulb,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  List,
  RotateCcw,
  Check,
  Search,
  ShieldCheck,
  Eye,
  Compass,
  MousePointerClick,
  CheckCircle2
} from 'lucide-react';
import Icon3D from './Icon3D';
import AppGuidePreview from './AppGuidePreview';
import { useTheme } from '../context/ThemeContext';
import {
  GUIDE_DISMISSED_KEY,
  GUIDE_PROGRESS_KEY,
  GUIDE_SHORTCUTS,
  GUIDE_SAFETY_META,
  GUIDE_MINI_TOURS,
  GUIDE_RECAP_ACTIONS,
  resolveTrackSteps,
  getTrackMeta,
  sanitizeGuideProgress,
  filterGuideSteps,
  computeSpotlightRect,
  computeVeilPanes,
  computeAnchoredLayout
} from '../utils/appGuideCatalog.mjs';

export { GUIDE_DISMISSED_KEY, GUIDE_PROGRESS_KEY, GUIDE_SHORTCUTS, GUIDE_MINI_TOURS, filterGuideSteps };

export const GUIDE_QUICK_STARTS = GUIDE_MINI_TOURS.slice(0, 4).map((t) => ({
  id: `goal-${t.id}`,
  label: t.label,
  tab: t.ctaTab,
  subTab: t.ctaSubTab,
  stepId: t.stepIds[0],
  trackId: t.id
}));

export const GUIDE_STEPS = [
  {
    id: 'welcome',
    group: 'Start Here',
    icon: 'overview',
    previewId: 'welcome',
    selector: '[data-testid="header-guide-bulb"]',
    inPageSelector: null,
    placement: 'bottom-end',
    title: 'Interactive App Tour',
    kicker: 'User-Mode · Anti-Cheat Safe',
    summary:
      'Pick a quick goal mini-tour or walk through every section. Highlighted buttons stay live so you can click and explore right through the spotlight.',
    proDetails:
      'Runs 100% in user mode with zero kernel drivers, hooks, or game memory access. All reversible tweaks are recorded before changing Windows.',
    safetyLevel: 'read-only',
    safetyNote: 'Opening or stepping through the tour never changes your PC.',
    tip: 'Use arrow keys to move between steps, or reopen anytime from this lightbulb.',
    keywords: 'welcome start tour guide safety user-mode anti-cheat shortcuts ctrl k hud alt shift p mini-tour',
    tools: [],
    target: null
  },
  {
    id: 'overview',
    group: 'Cockpit',
    icon: 'overview',
    previewId: 'overview',
    selector: '[data-tour="overview"]',
    inPageSelector: '[data-testid="open-rig-check-wizard"]',
    placement: 'right',
    title: 'Overview & System Triage',
    kicker: 'Cockpit · Hardware · Triage',
    summary:
      'See live CPU, GPU, and memory health at a glance, spot what is slowing your PC down, and launch a guided Rig Check whenever you want a quick checkup.',
    proDetails:
      'Aggregates 1Hz CPU/GPU/VRAM telemetry, battery and hardware health readouts, bottleneck analysis, Crash Doctor reports, background culprit ranking, and redacted diagnostic exports.',
    safetyLevel: 'read-only',
    safetyNote: 'Monitoring and triage scans inspect readings without altering settings.',
    tip: 'Try clicking the spotlighted Rig Check Wizard button right through the tour.',
    keywords: 'overview cockpit telemetry hardware battery bottleneck crash doctor triage culprit cpu gpu ram rig check wizard diagnostic export',
    tools: [
      { label: 'Cockpit', tab: 'overview', subTab: 'cockpit' },
      { label: 'Hardware', tab: 'overview', subTab: 'hardware' },
      { label: 'Triage', tab: 'overview', subTab: 'triage' }
    ],
    target: { tab: 'overview', subTab: 'cockpit', label: 'Open Overview' }
  },
  {
    id: 'cleaner',
    group: 'Cleanup & Storage',
    icon: 'cleaner',
    previewId: 'cleaner',
    selector: '[data-tour="cleaner"]',
    inPageSelector: '[data-tour-action="cleaner-analyze"]',
    placement: 'right',
    title: 'System Cleanup',
    kicker: 'Quick Clean · Windows OS',
    summary:
      'Clear everyday temporary files safely to recover free space, and check whether old Windows Update leftovers are taking room.',
    proDetails:
      'Sweeps temp folders, crash dumps, and optional WinSxS / DISM update component backups. Browser caches live separately in the Browsers tab.',
    safetyLevel: 'guided',
    safetyNote: 'Analyze previews every byte first before anything is removed.',
    tip: 'Click Analyze inside the spotlight to preview safe junk without deleting anything.',
    keywords: 'cleaner clean temp junk cache winsxs dism windows update logs disk space analyze',
    tools: [
      { label: 'Quick & Temp', tab: 'cleaner', subTab: 'general' },
      { label: 'Windows OS', tab: 'cleaner', subTab: 'system' }
    ],
    target: { tab: 'cleaner', subTab: 'general', label: 'Open Cleanup' }
  },
  {
    id: 'storage',
    group: 'Cleanup & Storage',
    icon: 'storage',
    previewId: 'storage',
    selector: '[data-tour="storage"]',
    inPageSelector: '[aria-label="Storage Analyzer & File Tools"]',
    placement: 'right',
    title: 'Storage Analyzer',
    kicker: '5 Disk Tools · Visual Explorer',
    summary:
      'See exactly which folders, game clips, giant files, or duplicate copies are filling your drive so you can clean with confidence.',
    proDetails:
      'Includes an interactive sunburst map, captures browser, large-file finder, byte-verified SHA-256 duplicate hunter, and dead shortcut cleaner.',
    safetyLevel: 'read-only',
    safetyNote: 'Scanning maps your folders safely; nothing deletes unless you confirm.',
    tip: 'Duplicates are matched by full file fingerprint so unique files are never flagged.',
    keywords: 'storage disk space sunburst visualizer captures clips large files duplicates sha256 shortcuts orphans',
    tools: [
      { label: 'Visualizer', tab: 'storage', subTab: 'visualizer' },
      { label: 'Captures', tab: 'storage', subTab: 'captures' },
      { label: 'Large Files', tab: 'storage', subTab: 'largefiles' },
      { label: 'Duplicates', tab: 'storage', subTab: 'duplicates' },
      { label: 'Dead Links', tab: 'storage', subTab: 'shortcuts' }
    ],
    target: { tab: 'storage', subTab: 'visualizer', label: 'Open Storage Analyzer' }
  },
  {
    id: 'smart',
    group: 'Cleanup & Storage',
    icon: 'smart_drive',
    previewId: 'smart',
    selector: '[data-tour="smart"]',
    inPageSelector: '[data-tour-action="smart-rescan"]',
    placement: 'right',
    title: 'SSD & NVMe Health',
    kicker: 'Drive Wear · Temperatures · Warnings',
    summary:
      'Check how healthy your SSDs and hard drives are, track temperature trends, and catch early wear signs before important files are at risk.',
    proDetails:
      'Reads SMART attributes, estimated wear / TBW consumption, power-on hours, and thermal advisories via documented Windows storage interfaces.',
    safetyLevel: 'read-only',
    safetyNote: 'Pure health check — never writes to or modifies drive firmware.',
    tip: 'Use Deep SMART Rescan to refresh live wear and temperature readings.',
    keywords: 'smart ssd nvme drive health wear tbw temperature trend warning disk',
    tools: [
      { label: 'SMART Health', tab: 'smart', subTab: null }
    ],
    target: { tab: 'smart', subTab: null, label: 'Open SMART Health' }
  },
  {
    id: 'optimizer',
    group: 'Performance & Gaming',
    icon: 'optimizer',
    previewId: 'optimizer',
    selector: '[data-tour="optimizer"]',
    inPageSelector: '[data-tour-action="optimizer-refresh"]',
    placement: 'right',
    title: 'PC Optimization',
    kicker: 'Memory · Startup · Services · Debloat',
    summary:
      'Speed up startup by trimming heavy launch apps, free idle memory on demand, and toggle optional Windows cleanup tweaks you can always undo.',
    proDetails:
      'Uses working-set trimming on non-protected processes, startup delay/disable controls, service review, and Config Ledger backed reversible debloat toggles.',
    safetyLevel: 'reversible',
    safetyNote: 'Every tweak records its original value first. RAM is never auto-flushed mid-game.',
    tip: 'Start with Startup apps for the fastest everyday boot improvement.',
    keywords: 'optimizer memory ram trim startup boot delay services debloat tweak slow',
    tools: [
      { label: 'Memory', tab: 'optimizer', subTab: 'memory' },
      { label: 'Startup', tab: 'optimizer', subTab: 'startup' },
      { label: 'Services', tab: 'optimizer', subTab: 'services' },
      { label: 'Debloaters', tab: 'optimizer', subTab: 'debloaters' }
    ],
    target: { tab: 'optimizer', subTab: 'memory', label: 'Open Optimization' }
  },
  {
    id: 'browsers',
    group: 'Performance & Gaming',
    icon: 'browser',
    previewId: 'browsers',
    selector: '[data-tour="browsers"]',
    inPageSelector: '[aria-label="Browser views"]',
    placement: 'right',
    title: 'Browsers & Extensions',
    kicker: 'Optimizer · Cache Purge · Extensions',
    summary:
      'Keep your browsers fast and light: trim background memory use, clear old caches without losing logins, and spot extensions asking for broad access.',
    proDetails:
      'Detects Chromium and Gecko profiles, applies reversible per-user memory and bloat policies via Config Ledger, trims working-set RAM, and audits extension permissions and footprint.',
    safetyLevel: 'reversible',
    safetyNote: 'Open browsers never force-close silently — you pick Live-Safe or Graceful Relaunch.',
    tip: 'Check Browser Extensions to review high-memory or wide-permission add-ons.',
    keywords: 'browsers chrome edge brave vivaldi opera arc firefox waterfox librewolf zen memory saver sleeping tabs cache purge cookies history extensions addons permissions audit',
    tools: [
      { label: 'Browser Optimizer', tab: 'browsers', subTab: 'optimizer' },
      { label: 'Cache Purge', tab: 'browsers', subTab: 'cache' },
      { label: 'Browser Extensions', tab: 'browsers', subTab: 'extensions' }
    ],
    target: { tab: 'browsers', subTab: 'optimizer', label: 'Open Browsers' }
  },
  {
    id: 'discord_audio',
    group: 'Performance & Gaming',
    icon: 'gaming',
    previewId: 'discord_audio',
    selector: '[data-tour="discord_audio"]',
    inPageSelector: '[aria-label="Discord and Audio sections"]',
    placement: 'right',
    title: 'Discord & Audio Studio',
    kicker: 'Optimizer · Voice Studio · Mic Hygiene',
    summary:
      'Optimize Discord with GPU hardware acceleration (NVENC/AMF/QuickSync/AV1), run the ultra-low-footprint Voice Studio (isolated hidden audio host with 0 VRAM compositing, lazy on-demand capture nodes, NVIDIA Broadcast / AMD first, then dual-mono 48 kHz RNNoise WASM + Full-Band Zero-Leak Headset Shield), use the one-click Leak Finder probe, and bridge safely via VB-CABLE or Voicemeeter.',
    proDetails:
      'Auto-detects Discord Stable, PTB, and Canary channels, backs up settings.json atomically, keeps the 4-step walkthrough on top with a launchable 60-Second Voice Setup Wizard (progress stepper with Back, Skip, Review & Apply diff summary) and VB-CABLE-first Bridge Wizard (native StudioDialog with exact Discord input name + Copy Name in Step 3), and organizes Voice Studio into a calm Step 1 screen (Input Mic, Gain & adjustable Noise Gate threshold slider with Raw Input meter marker, grouped Find Leak & 60s Setup Wizard helpers, Auto-Tune wizard with smart inline hints, Smart Mic Setup Presets with auto-detection and checkbox diff table, Zero-Leak / Balanced / Off AEC3-grade 130 ms dual-path Echo Shield with per-bin ERLE/coherence NLP, Stage 2 full-band 0–24 kHz MMSE-STSA noise suppression, keyboard click cut, coil-whine cleaner, and subtle -68 dBFS comfort noise, unified persistent Undo banner across all setup tools, one-click Reset Defaults (preserves mic/output with Undo), CPU/RAM/0-VRAM readout with Eco Resource Optimizer, slim Hear Raw / Hear Cleaned / Test 5s A/B quick strip, and collapsible live Split Raw/Clean Spectrogram) plus Step 2 Pro Drawer & Tools (canonical Raw vs Cleaned A/B player with A/B Loop, synced Flip, dedicated Headphones Monitor output + Feedback-Loop Guard, and Undo Clear, Loopback Reference Output picker with inline Dual Capture eConsole/eCommunications chip, Stereo Mix / digital leak audit, dynamic de-esser, plosive guard, room de-reverb, VAD-gated anti-hiss clarity restore, 3-band EQ, noise gate depth & threshold, synced headset leak floor, per-mic auto-recall covering all gate/shield settings, Discord readiness check, 1-click redacted Copy Support Bundle for cross-rig bug reports, and read-only Voicemeeter diagnostics). Mic & Audio Hygiene sorts needs-attention checks first with an inline All/Needs Attention filter, Copy Summary, collapsible searchable troubleshooting guides with Copy Fix, honest clipboard error feedback, and a collapsible local GPU driver audit.',
    safetyLevel: 'reversible',
    safetyNote: '100% user-mode & anti-cheat safe. Zero custom kernel drivers bundled; safe cache purges keep Discord logins intact.',
    tip: 'Click Find Leak while wearing your earphones/IEMs to spot shared-ground electrical crosstalk and keep Discord Krisp Off whenever Voice Studio is active.',
    keywords: 'discord ptb canary optimizer cache hardware acceleration openh264 nvenc amf quicksync av1 voice mic microphone auto studio 60s setup wizard onboarding auto-tune calibrate wizard smart preset iem headset usb desk mic mechanical keyboard loud room xlr diff preview eco optimizer resource cpu ram vram undo clear loop raw cleaned a/b gain noise gate threshold slider room noise rnnoise wasm noise suppression tone guard broadcast polish original transparent hum guard de-esser plosive de-reverb wasapi loopback aec echo cancellation youtube discord leak stereo mix leak finder crosstalk iem earphone headset zero-leak hf bleed cut pro drawer per-mic pro mode loudness match wav export amd nvidia rtx voicemeeter vb-cable 48khz drift ducking audio hygiene filter troubleshooting search copy summary spectrogram waterfall frequency band isolation',
    tools: [
      { label: 'Discord Optimizer', tab: 'discord_audio', subTab: 'discord' },
      { label: 'Voice Input Studio', tab: 'discord_audio', subTab: 'voice' },
      { label: 'Mic & Audio Hygiene', tab: 'discord_audio', subTab: 'hygiene' }
    ],
    target: { tab: 'discord_audio', subTab: 'discord', label: 'Open Discord & Audio' }
  },
  {
    id: 'gaming',
    group: 'Performance & Gaming',
    icon: 'gaming',
    previewId: 'gaming',
    selector: '[data-tour="gaming"]',
    inPageSelector: '[aria-label="Gaming Hub sections"]',
    placement: 'right',
    title: 'Gaming Hub & HUD Studio',
    kicker: 'Launchpad · Live HUD · Frame Pacing',
    summary:
      'Prepare your PC before playing with one-click Gaming Ultra mode, customize your in-game FPS & thermal overlay with opacity and contrast presets, and check frame pacing after a match.',
    proDetails:
      'Combines Pre-Game Launchpad health/driver checks, HUD overlay studio (PC CPU, SYS RAM, TOTAL VRAM, rolling 60s peak, P95 frame-time graph ceiling, frame-spike counter, Dynamic ~X.Xx FG badge, text outlines, Clear/Smoked/Solid opacity presets, and customizable chart colors), auto-switching game/work profiles, and session benchmarks.',
    safetyLevel: 'reversible',
    safetyNote: 'Game-mode tweaks auto-restore when you exit so desktop settings stay clean.',
    tip: 'Press Alt+Shift+P anytime to show or hide your live in-game HUD.',
    keywords: 'gaming launchpad pre-game health driver check auto restore rollback ultra mode hud overlay studio vram thermal trend graph frame pacing spike p95 opacity clear smoked solid contrast fg frame gen 1% low profiles latency history benchmark alt shift p fps',
    tools: [
      { label: 'Launchpad & Boost', tab: 'gaming', subTab: 'launchpad' },
      { label: 'HUD & Overlay', tab: 'gaming', subTab: 'hudstyles' },
      { label: 'Profiles & Focus', tab: 'gaming', subTab: 'profiles' },
      { label: 'Frame Pacing & Latency', tab: 'gaming', subTab: 'diagnostics' },
      { label: 'History & Benchmark', tab: 'gaming', subTab: 'history' }
    ],
    target: { tab: 'gaming', subTab: 'launchpad', label: 'Open Gaming Hub' }
  },
  {
    id: 'appstore',
    group: 'Apps & Automation',
    icon: 'appstore',
    previewId: 'appstore',
    selector: '[data-tour="appstore"]',
    inPageSelector: '[aria-label="AppStore Sections"]',
    placement: 'right',
    title: 'AppStore & Deep Uninstall',
    kicker: 'Browse · Updates · Leftover Cleanup',
    summary:
      'Install trusted apps, VPNs, and missing gaming runtimes, keep installed software up to date, and remove stubborn leftover files when uninstalling.',
    proDetails:
      'Wraps curated Winget installs (.NET, VC++, DirectX), a categorized VPN directory (Free, Account, Trial, Paid badges), stable update discovery, and deep uninstall leftover scanning across app data, registry references, and scheduled tasks.',
    safetyLevel: 'guided',
    safetyNote: 'Shows every package update or leftover item for review before acting.',
    tip: 'Deep Uninstall catches leftover folders standard Windows removal leaves behind.',
    keywords: 'appstore store install vpn runtime dotnet vcredist directx winget update uninstall leftover',
    tools: [
      { label: 'Browse & Runtimes', tab: 'appstore', subTab: 'browse' },
      { label: 'Updates', tab: 'appstore', subTab: 'updates' },
      { label: 'Deep Uninstall', tab: 'appstore', subTab: 'uninstall' }
    ],
    target: { tab: 'appstore', subTab: 'browse', label: 'Open AppStore' }
  },
  {
    id: 'apps',
    group: 'Apps & Automation',
    icon: 'automation_rules',
    previewId: 'apps',
    selector: '[data-tour="apps"]',
    inPageSelector: '[aria-label="Automation Rules & Scheduler"]',
    placement: 'right',
    title: 'Automation & Scheduler',
    kicker: 'IF → THEN Rules · Dry-Run · Recurring Jobs',
    summary:
      'Set simple automatic rules—like alerting you when GPU heat spikes—or schedule routine maintenance while keeping games protected.',
    proDetails:
      'Supports user-mode IF → THEN triggers (including GPU temperature and VRAM thresholds), starter templates, dry-run simulation previews, an undo log, and Windows Task Scheduler jobs.',
    safetyLevel: 'guided',
    safetyNote: 'Run Dry-Run first to preview what triggers and confirm games are skipped.',
    tip: 'Starter templates help you build a safe rule in seconds.',
    keywords: 'automation rules if then gpu temp thermal vram threshold dry run undo log templates scheduler recurring task maintenance',
    tools: [
      { label: 'Automation Rules', tab: 'apps', subTab: 'automation' },
      { label: 'Scheduler', tab: 'apps', subTab: 'scheduler' }
    ],
    target: { tab: 'apps', subTab: 'automation', label: 'Open Automation' }
  },
  {
    id: 'network',
    group: 'Network & Speed',
    icon: 'network',
    previewId: 'network',
    selector: '[data-tour="network"]',
    inPageSelector: '[data-tour-action="network-refresh"]',
    placement: 'right',
    title: 'Network & DNS',
    kicker: 'Sockets · Encrypted DNS · Repairs · Wi-Fi',
    summary:
      'Check which apps are using bandwidth, switch to faster private DNS servers, troubleshoot laggy routes, and recover saved Wi-Fi passwords.',
    proDetails:
      'Covers per-process socket inspection, DoH DNS presets (Cloudflare, NextDNS, etc.), DNS leak audits, LAN device scanning, Winsock/stack repair flows, traceroute diagnostics, and saved WLAN keys.',
    safetyLevel: 'reversible',
    safetyNote: 'DNS switches and network tweaks remember your prior adapter config for rollback.',
    tip: 'Use Route diagnostics or DNS Changer first when web pages or matches stall.',
    keywords: 'network dns doh nextdns sockets bandwidth lan scanner repair route ping traceroute wifi password key',
    tools: [
      { label: 'Sockets', tab: 'network', subTab: 'sockets' },
      { label: 'DNS Changer', tab: 'network', subTab: 'dns' },
      { label: 'LAN Scanner', tab: 'network', subTab: 'lan' },
      { label: 'Repair', tab: 'network', subTab: 'repair' },
      { label: 'Route', tab: 'network', subTab: 'route' },
      { label: 'Wi-Fi Keys', tab: 'network', subTab: 'wifi' }
    ],
    target: { tab: 'network', subTab: 'sockets', label: 'Open Network & DNS' }
  },
  {
    id: 'speedtest',
    group: 'Network & Speed',
    icon: 'speedtest',
    previewId: 'speedtest',
    selector: '[data-tour="speedtest"]',
    inPageSelector: '[data-tour-action="speedtest-go"]',
    placement: 'right',
    title: 'Speedtest & Net HUD',
    kicker: 'Multi-Node · Latency · Live Trace',
    summary:
      'Measure download, upload, ping, and stability under load with plain-language explanations next to every metric so results are easy to read.',
    proDetails:
      'Runs multi-node throughput benchmarks (Cloudflare, LibreSpeed, or custom HTTPS endpoints), tracks idle vs. loaded bufferbloat ping and jitter, and switches live between Mbps, MB/s, and GB/s.',
    safetyLevel: 'read-only',
    safetyNote: 'Measures your internet line only — makes zero Windows configuration changes.',
    tip: 'Click GO inside the spotlight to test your connection, or hover info icons for tips.',
    keywords: 'speedtest download upload ping jitter bufferbloat bandwidth cloudflare librespeed hud mbps',
    tools: [
      { label: 'Speedtest', tab: 'speedtest', subTab: null }
    ],
    target: { tab: 'speedtest', subTab: null, label: 'Open Speedtest' }
  },
  {
    id: 'security',
    group: 'Safety & Recovery',
    icon: 'checkpoints',
    previewId: 'security',
    selector: '[data-tour="security"]',
    inPageSelector: '[data-tour-action="security-checkpoint"]',
    placement: 'right',
    title: 'Recovery & Backups',
    kicker: 'Restore Points · Ledger · Timeline · Backup',
    summary:
      'Your safety net before making big changes: create a Windows restore point, review every tweak and action timeline, or roll everything back and export a profile backup.',
    proDetails:
      'Includes four views: Windows Restore Points, Suite Config Ledger rollback journal, Action Timeline history (with offline crash log viewer), and exportable JSON Suite Profile Backups.',
    safetyLevel: 'reversible',
    safetyNote: 'Built specifically to protect your setup and make changes easy to undo.',
    tip: 'Create a quick checkpoint right here before running deep cleanup or debloat tools.',
    keywords: 'recovery backup restore point rollback revert ledger action timeline crash log json profile undo safety checkpoint',
    tools: [
      { label: 'Restore Points, Ledger & Backups', tab: 'security', subTab: null }
    ],
    target: { tab: 'security', subTab: null, label: 'Open Recovery & Backups' }
  }
];

const VALID_STEP_IDS = GUIDE_STEPS.map((s) => s.id);
const VALID_TRACK_IDS = ['full', ...GUIDE_MINI_TOURS.map((t) => t.id)];

function readSavedProgress() {
  try {
    const raw = window.localStorage?.getItem(GUIDE_PROGRESS_KEY);
    if (!raw) return sanitizeGuideProgress(null, VALID_STEP_IDS, VALID_TRACK_IDS);
    return sanitizeGuideProgress(JSON.parse(raw), VALID_STEP_IDS, VALID_TRACK_IDS);
  } catch {
    return sanitizeGuideProgress(null, VALID_STEP_IDS, VALID_TRACK_IDS);
  }
}

function writeSavedProgress(progress) {
  try {
    window.localStorage?.setItem(
      GUIDE_PROGRESS_KEY,
      JSON.stringify({
        activeTrack: progress.activeTrack,
        lastStepId: progress.lastStepId,
        visited: [...new Set(progress.visited)],
        completedTracks: [...new Set(progress.completedTracks || [])]
      })
    );
  } catch {
    // ignore storage limits
  }
}

function prefersReducedMotion() {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  } catch {}
  return document.documentElement?.dataset?.liteMode === '1';
}

function isElementVisible(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return false;
  const r = el.getBoundingClientRect();
  return r.width > 8 && r.height > 8 && r.bottom > 0 && r.right > 0;
}

function SafetyIcon({ level, className }) {
  if (level === 'reversible') return <RotateCcw className={className} aria-hidden="true" />;
  if (level === 'guided') return <ShieldCheck className={className} aria-hidden="true" />;
  return <Eye className={className} aria-hidden="true" />;
}

export default function AppGuideModal({ isOpen, onClose, onNavigate }) {
  const cardRef = useRef(null);
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);

  const [activeTrack, setActiveTrack] = useState('full');
  const [stepId, setStepId] = useState('welcome');
  const [visitedIds, setVisitedIds] = useState(['welcome']);
  const [completedTracks, setCompletedTracks] = useState([]);
  const [activeSubTool, setActiveSubTool] = useState(null);
  const [showChapterMenu, setShowChapterMenu] = useState(false);
  const [chapterTab, setChapterTab] = useState('full');
  const [searchQuery, setSearchQuery] = useState('');
  const [proOpen, setProOpen] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const [targetRect, setTargetRect] = useState(null);
  const [targetSource, setTargetSource] = useState('sidebar');
  const [cardPos, setCardPos] = useState(null);
  const [veilPulse, setVeilPulse] = useState(0);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720
  }));

  const trackSteps = useMemo(() => resolveTrackSteps(GUIDE_STEPS, activeTrack), [activeTrack]);
  const activeTrackMeta = useMemo(() => getTrackMeta(activeTrack), [activeTrack]);
  const activeStep = useMemo(
    () => trackSteps.find((s) => s.id === stepId) || GUIDE_STEPS.find((s) => s.id === stepId) || trackSteps[0] || GUIDE_STEPS[0],
    [trackSteps, stepId]
  );
  const filteredSteps = useMemo(() => filterGuideSteps(GUIDE_STEPS, searchQuery), [searchQuery]);
  const stepIndex = Math.max(0, trackSteps.findIndex((s) => s.id === activeStep.id));
  const isFirst = stepIndex <= 0;
  const isLast = stepIndex >= trackSteps.length - 1;
  const reducedMotion = prefersReducedMotion();

  const persist = useCallback((nextTrack, nextStepId, nextVisited, nextCompleted) => {
    writeSavedProgress({
      activeTrack: nextTrack,
      lastStepId: nextStepId,
      visited: nextVisited,
      completedTracks: nextCompleted
    });
  }, []);

  const markDismissed = useCallback(() => {
    try {
      window.localStorage?.setItem(GUIDE_DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleClose = useCallback(() => {
    markDismissed();
    setShowChapterMenu(false);
    setShowRecap(false);
    onClose?.();
  }, [markDismissed, onClose]);

  const navigateLive = useCallback(
    (tab, subTab = null) => {
      if (tab && typeof onNavigate === 'function') {
        onNavigate(tab, subTab ?? null);
        setActiveSubTool(`${tab}:${subTab ?? 'root'}`);
      }
    },
    [onNavigate]
  );

  const goToStep = useCallback(
    (nextId, { trackOverride = undefined, syncView = true, subTabOverride = undefined } = {}) => {
      const targetStep = GUIDE_STEPS.find((s) => s.id === nextId);
      if (!targetStep) return;
      const nextTrack = trackOverride !== undefined ? trackOverride : activeTrack;
      setActiveTrack(nextTrack);
      setStepId(nextId);
      setShowChapterMenu(false);
      setShowRecap(false);
      setProOpen(false);
      setVisitedIds((prev) => {
        const nextVisited = prev.includes(nextId) ? prev : [...prev, nextId];
        persist(nextTrack, nextId, nextVisited, completedTracks);
        return nextVisited;
      });
      if (syncView && targetStep.target?.tab) {
        const chosenSub = subTabOverride !== undefined ? subTabOverride : targetStep.target.subTab ?? null;
        navigateLive(targetStep.target.tab, chosenSub);
      } else {
        setActiveSubTool(null);
      }
    },
    [activeTrack, completedTracks, navigateLive, persist]
  );

  const startMiniTour = useCallback(
    (trackId) => {
      const meta = getTrackMeta(trackId);
      if (!meta || !meta.stepIds.length) return;
      goToStep(meta.stepIds[0], { trackOverride: trackId, syncView: true });
    },
    [goToStep]
  );

  const startFullTour = useCallback(() => {
    const nextStep = GUIDE_STEPS[1] || GUIDE_STEPS[0];
    goToStep(nextStep.id, { trackOverride: 'full', syncView: true });
  }, [goToStep]);

  const handleFinishTrack = useCallback(() => {
    const nextCompleted = completedTracks.includes(activeTrack)
      ? completedTracks
      : [...completedTracks, activeTrack];
    setCompletedTracks(nextCompleted);
    setShowChapterMenu(false);
    setProOpen(false);
    setShowRecap(true);
    persist(activeTrack, activeStep.id, visitedIds, nextCompleted);
  }, [activeTrack, activeStep.id, completedTracks, persist, visitedIds]);

  const handleNext = useCallback(() => {
    if (showRecap) {
      handleClose();
      return;
    }
    if (activeTrack === 'full' && activeStep.id === 'welcome') {
      startFullTour();
      return;
    }
    if (isLast) {
      handleFinishTrack();
      return;
    }
    const nextStep = trackSteps[Math.min(trackSteps.length - 1, stepIndex + 1)];
    if (nextStep) goToStep(nextStep.id);
  }, [showRecap, handleClose, activeTrack, activeStep.id, startFullTour, isLast, handleFinishTrack, trackSteps, stepIndex, goToStep]);

  const handlePrev = useCallback(() => {
    if (showRecap) {
      setShowRecap(false);
      return;
    }
    const prevStep = trackSteps[Math.max(0, stepIndex - 1)];
    if (prevStep) goToStep(prevStep.id);
  }, [showRecap, trackSteps, stepIndex, goToStep]);

  const handleRestart = useCallback(() => {
    setSearchQuery('');
    setShowChapterMenu(false);
    setShowRecap(false);
    setProOpen(false);
    setActiveTrack('full');
    setStepId('welcome');
    setVisitedIds(['welcome']);
    setActiveSubTool(null);
    persist('full', 'welcome', ['welcome'], completedTracks);
  }, [completedTracks, persist]);

  const handleVeilClick = useCallback(() => {
    setVeilPulse((n) => n + 1);
  }, []);

  // Dual-target resolver: prefer live in-page interactive control, fall back seamlessly to sidebar anchor
  const resolveTarget = useCallback(() => {
    if (showRecap) {
      return { rect: null, source: 'recap', placement: 'bottom-end' };
    }
    const vp = { width: window.innerWidth || 1280, height: window.innerHeight || 720 };
    if (activeStep?.inPageSelector) {
      const inPageEl = document.querySelector(activeStep.inPageSelector);
      if (isElementVisible(inPageEl)) {
        return {
          rect: computeSpotlightRect(inPageEl.getBoundingClientRect(), vp, 6, 12),
          source: 'in-page',
          placement: 'auto',
          el: inPageEl
        };
      }
    }
    const sidebarEl = activeStep?.selector ? document.querySelector(activeStep.selector) : null;
    if (isElementVisible(sidebarEl)) {
      return {
        rect: computeSpotlightRect(
          sidebarEl.getBoundingClientRect(),
          vp,
          activeStep.id === 'welcome' ? 6 : 4,
          activeStep.id === 'welcome' ? 999 : 12
        ),
        source: 'sidebar',
        placement: activeStep.placement || 'right',
        el: sidebarEl
      };
    }
    return { rect: null, source: 'none', placement: 'right', el: null };
  }, [activeStep, showRecap]);

  const measureAndPosition = useCallback(() => {
    if (!isOpen) return;
    const vp = { width: window.innerWidth || 1280, height: window.innerHeight || 720 };
    setViewport((prev) => (prev.width === vp.width && prev.height === vp.height ? prev : vp));
    const resolved = resolveTarget();
    setTargetRect(resolved.rect);
    setTargetSource(resolved.source);
    const el = cardRef.current;
    const measuredHeight = el
      ? Math.min(el.scrollHeight || el.getBoundingClientRect().height || 340, Math.max(200, vp.height - 28))
      : 340;
    const nextPos = showRecap
      ? {
          left: Math.max(14, Math.round((vp.width - Math.min(420, vp.width - 28)) / 2)),
          top: Math.max(14, Math.round((vp.height - Math.min(measuredHeight, vp.height - 28)) / 2)),
          arrowSide: 'none',
          arrowOffset: 0,
          width: Math.min(420, vp.width - 28),
          maxHeight: Math.max(200, vp.height - 28)
        }
      : computeAnchoredLayout(resolved.rect, { width: 400, height: measuredHeight }, resolved.placement, vp);
    setCardPos(nextPos);
  }, [isOpen, resolveTarget, showRecap]);

  // Resume saved progress on open
  useEffect(() => {
    if (!isOpen) return;
    const saved = readSavedProgress();
    setActiveTrack(saved.activeTrack);
    setStepId(saved.lastStepId);
    setVisitedIds(saved.visited.includes(saved.lastStepId) ? saved.visited : [...saved.visited, saved.lastStepId]);
    setCompletedTracks(saved.completedTracks || []);
    setSearchQuery('');
    setShowChapterMenu(false);
    setShowRecap(false);
    setProOpen(false);
    const savedStep = GUIDE_STEPS.find((s) => s.id === saved.lastStepId);
    if (savedStep?.target?.tab && typeof onNavigate === 'function') {
      onNavigate(savedStep.target.tab, savedStep.target.subTab ?? null);
      setActiveSubTool(`${savedStep.target.tab}:${savedStep.target.subTab ?? 'root'}`);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) {
      setTargetRect(null);
      setCardPos(null);
    }
  }, [isOpen]);

  // Synchronously position before paint and re-measure briefly as lazy tab panels mount
  useLayoutEffect(() => {
    if (!isOpen) return;
    const scrollTarget = () => {
      const candidate =
        (activeStep?.inPageSelector && document.querySelector(activeStep.inPageSelector)) ||
        (activeStep?.selector && document.querySelector(activeStep.selector));
      if (candidate && typeof candidate.scrollIntoView === 'function') {
        try {
          candidate.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        } catch {
          try { candidate.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
        }
      }
    };
    if (!showRecap) scrollTarget();
    measureAndPosition();
    const raf1 = requestAnimationFrame(measureAndPosition);
    const t1 = window.setTimeout(measureAndPosition, 120);
    const t2 = window.setTimeout(measureAndPosition, 340);
    const onViewport = () => measureAndPosition();
    window.addEventListener('resize', onViewport);
    window.addEventListener('scroll', onViewport, true);
    return () => {
      cancelAnimationFrame(raf1);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', onViewport);
      window.removeEventListener('scroll', onViewport, true);
    };
  }, [isOpen, activeStep, activeTrack, showChapterMenu, chapterTab, searchQuery, proOpen, showRecap, measureAndPosition]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      const typingInInput = tag === 'input' || tag === 'textarea';
      if (e.key === 'Escape') {
        if (typingInInput && searchQuery) {
          e.preventDefault();
          setSearchQuery('');
          return;
        }
        if (showChapterMenu) {
          e.preventDefault();
          setShowChapterMenu(false);
          return;
        }
        e.preventDefault();
        handleClose();
      } else if (e.key === 'ArrowRight' && !typingInInput && !showRecap) {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' && !typingInInput) {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, searchQuery, showChapterMenu, showRecap, handleClose, handleNext, handlePrev]);

  if (!isOpen) return null;

  const vw = viewport.width;
  const vh = viewport.height;
  const veilPanes = computeVeilPanes(targetRect, viewport);
  const veilFill = isLight ? 'rgba(15, 23, 42, 0.34)' : 'rgba(2, 6, 16, 0.58)';
  const subtleCls = isLight ? 'text-slate-600' : 'text-slate-400';
  const bodyTextCls = isLight ? 'text-slate-700' : 'text-slate-200';
  const borderCls = isLight ? 'border-slate-900/15' : 'border-white/15';
  const dividerCls = isLight ? 'border-slate-900/10' : 'border-white/10';
  const surfaceHoverCls = isLight ? 'hover:bg-slate-900/[0.06]' : 'hover:bg-white/[0.09]';
  const accentTextStyle = { color: 'var(--accent-text, var(--th-accent))' };
  const glideTransition = reducedMotion
    ? 'none'
    : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease';
  const safetyMeta = GUIDE_SAFETY_META[activeStep.safetyLevel] || GUIDE_SAFETY_META['read-only'];
  const progressPct = showRecap
    ? 100
    : Math.max(8, ((stepIndex + 1) / Math.max(1, trackSteps.length)) * 100);

  const glassCardStyle = {
    background: 'var(--surface-popover, var(--surface-card))',
    backdropFilter: 'var(--surface-backdrop, blur(18px) saturate(145%))',
    borderColor: isLight ? 'rgba(15, 23, 42, 0.16)' : 'var(--border-subtle, rgba(255, 255, 255, 0.16))',
    borderTopColor: 'var(--border-card-top, rgba(255, 255, 255, 0.28))',
    boxShadow: isLight
      ? '0 22px 48px -18px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(var(--th-accent-rgb), 0.14)'
      : '0 24px 56px -16px rgba(0, 0, 0, 0.72), 0 0 28px -12px rgba(var(--th-accent-rgb), 0.28)'
  };

  const caretBgStyle = {
    background: isLight ? 'rgba(252, 253, 255, 0.96)' : 'rgba(16, 22, 32, 0.95)',
    borderColor: isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.18)'
  };

  const recapActions = activeTrackMeta
    ? [
        {
          id: 'recap-primary',
          label: activeTrackMeta.ctaLabel,
          tab: activeTrackMeta.ctaTab,
          subTab: activeTrackMeta.ctaSubTab
        },
        ...GUIDE_RECAP_ACTIONS.filter((a) => a.tab !== activeTrackMeta.ctaTab).slice(0, 2)
      ]
    : GUIDE_RECAP_ACTIONS;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none font-sans" data-testid="guide-tour-layer">
      {/* Visual SVG spotlight mask (pointer-events-none so cutout remains genuinely clickable) */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-none"
        width={vw}
        height={vh}
        aria-hidden="true"
      >
        <defs>
          <mask id="sn-tour-spotlight-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.left}
                y={targetRect.top}
                width={targetRect.width}
                height={targetRect.height}
                rx={targetRect.radius}
                ry={targetRect.radius}
                fill="black"
                style={
                  reducedMotion
                    ? undefined
                    : { transition: 'x 280ms cubic-bezier(0.22, 1, 0.36, 1), y 280ms cubic-bezier(0.22, 1, 0.36, 1), width 280ms cubic-bezier(0.22, 1, 0.36, 1), height 280ms cubic-bezier(0.22, 1, 0.36, 1)' }
                }
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill={veilFill}
          mask="url(#sn-tour-spotlight-mask)"
        />
      </svg>

      {/* 4-pane click-through hit-testing veil: blocks stray background clicks while leaving the spotlight hole 100% live */}
      <div data-testid="guide-veil-panes" aria-hidden="true">
        {veilPanes.map((pane) => (
          <div
            key={pane.id}
            onClick={handleVeilClick}
            className="fixed pointer-events-auto"
            style={{
              top: pane.top,
              left: pane.left,
              width: pane.width,
              height: pane.height
            }}
          />
        ))}
      </div>

      {/* Crisp animated spotlight highlight ring framing the live control */}
      {targetRect && (
        <div
          key={veilPulse}
          aria-hidden="true"
          className="fixed top-0 left-0 pointer-events-none"
          style={{
            width: targetRect.width,
            height: targetRect.height,
            borderRadius: targetRect.radius,
            transform: `translate3d(${targetRect.left}px, ${targetRect.top}px, 0)`,
            transition: reducedMotion
              ? 'none'
              : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), width 280ms cubic-bezier(0.22, 1, 0.36, 1), height 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            boxShadow: veilPulse > 0
              ? '0 0 0 2.5px var(--th-accent), 0 0 0 9px color-mix(in srgb, var(--th-accent) 28%, transparent)'
              : '0 0 0 2px var(--th-accent), 0 0 0 6px color-mix(in srgb, var(--th-accent) 22%, transparent)'
          }}
        />
      )}

      {/* Non-modal theme-matched glass coachmark card */}
      <dialog
        ref={cardRef}
        open
        aria-modal="false"
        aria-labelledby="app-guide-title"
        aria-describedby="app-guide-summary"
        data-testid="guide-coachmark"
        data-target-source={targetSource}
        style={{
          left: 0,
          top: 0,
          width: cardPos ? cardPos.width : Math.min(400, vw - 28),
          maxHeight: cardPos ? cardPos.maxHeight : Math.max(200, vh - 28),
          margin: 0,
          transform: cardPos ? `translate3d(${cardPos.left}px, ${cardPos.top}px, 0)` : 'translate3d(14px, 14px, 0)',
          transition: glideTransition,
          visibility: cardPos ? 'visible' : 'hidden'
        }}
        className={`fixed pointer-events-auto p-0 rounded-2xl border overflow-visible bg-transparent ${
          isLight ? 'text-slate-900' : 'text-slate-100'
        }`}
      >
        {/* Pointing caret aimed at the spotlighted control */}
        {!showRecap && cardPos?.arrowSide === 'left' && (
          <span
            aria-hidden="true"
            className="absolute -left-[7px] w-3.5 h-3.5 rotate-45 border-l border-b z-10"
            style={{ ...caretBgStyle, top: cardPos.arrowOffset - 7 }}
          />
        )}
        {!showRecap && cardPos?.arrowSide === 'right' && (
          <span
            aria-hidden="true"
            className="absolute -right-[7px] w-3.5 h-3.5 rotate-45 border-r border-t z-10"
            style={{ ...caretBgStyle, top: cardPos.arrowOffset - 7 }}
          />
        )}
        {!showRecap && cardPos?.arrowSide === 'top' && (
          <span
            aria-hidden="true"
            className="absolute -top-[7px] w-3.5 h-3.5 rotate-45 border-l border-t z-10"
            style={{ ...caretBgStyle, left: cardPos.arrowOffset - 7 }}
          />
        )}
        {!showRecap && cardPos?.arrowSide === 'bottom' && (
          <span
            aria-hidden="true"
            className="absolute -bottom-[7px] w-3.5 h-3.5 rotate-45 border-r border-b z-10"
            style={{ ...caretBgStyle, left: cardPos.arrowOffset - 7 }}
          />
        )}

        {/* Inner glass shell matching all 18 app themes via semantic CSS tokens */}
        <div
          className="flex flex-col rounded-2xl overflow-hidden border"
          style={{
            ...glassCardStyle,
            maxHeight: cardPos ? cardPos.maxHeight - 2 : Math.max(198, vh - 30)
          }}
        >
          {/* Top Strip */}
          <div className={`shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b ${dividerCls}`}>
            <div className={`flex items-center gap-1.5 text-xs font-medium min-w-0 tabular-nums ${subtleCls}`}>
              <Lightbulb className="w-3.5 h-3.5 shrink-0" style={accentTextStyle} aria-hidden="true" />
              <span className="truncate whitespace-nowrap">
                {showRecap
                  ? activeTrackMeta ? `${activeTrackMeta.label} · Done` : 'Full Tour · Done'
                  : activeTrackMeta
                    ? `${activeTrackMeta.label} · ${stepIndex + 1} of ${trackSteps.length}`
                    : `Step ${stepIndex + 1} of ${trackSteps.length}`}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {(stepIndex > 0 || activeTrack !== 'full' || showRecap) && (
                <button
                  type="button"
                  onClick={handleRestart}
                  title="Restart tour"
                  aria-label="Restart tour"
                  className={`p-1 rounded-md transition cursor-pointer ${subtleCls} ${surfaceHoverCls}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                data-testid="guide-skip-top"
                className={`px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  isLight ? 'text-slate-700 hover:bg-slate-900/[0.06]' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                Skip Guide
              </button>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close App Guide"
                className={`p-1 rounded-md transition cursor-pointer ${subtleCls} ${surfaceHoverCls}`}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            {showRecap ? (
              <div className="space-y-3.5" data-testid="guide-recap">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className={`w-7 h-7 shrink-0 mt-0.5 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <h3 id="app-guide-title" className="text-base font-bold tracking-tight leading-snug">
                      {activeTrackMeta ? `${activeTrackMeta.label} complete` : 'Tour complete'}
                    </h3>
                    <p id="app-guide-summary" className={`text-xs leading-relaxed ${bodyTextCls}`}>
                      You explored{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {visitedIds.length}/{GUIDE_STEPS.length}
                      </span>{' '}
                      sections. Pick a recommended next step below, or jump into another quick mini-tour anytime from the lightbulb.
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className={`text-[11px] font-medium ${subtleCls}`}>Recommended next steps</div>
                  <div className="space-y-1.5">
                    {recapActions.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          navigateLive(act.tab, act.subTab);
                          handleClose();
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${borderCls} ${surfaceHoverCls}`}
                      >
                        <span className="truncate">{act.label}</span>
                        <ArrowUpRight className={`w-3.5 h-3.5 shrink-0 ${subtleCls}`} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className={`pt-2.5 border-t space-y-2 ${dividerCls}`}>
                  <div className={`text-[11px] font-medium ${subtleCls}`}>Try another mini-tour</div>
                  <div className="flex flex-wrap gap-1.5">
                    {GUIDE_MINI_TOURS.filter((t) => t.id !== activeTrack).slice(0, 3).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => startMiniTour(t.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer whitespace-nowrap ${borderCls} ${surfaceHoverCls}`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : showChapterMenu ? (
              <div className="space-y-2.5">
                <div className={`grid grid-cols-2 gap-1 p-1 rounded-lg border ${dividerCls} ${isLight ? 'bg-slate-900/[0.04]' : 'bg-black/25'}`}>
                  <button
                    type="button"
                    onClick={() => setChapterTab('full')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                      chapterTab === 'full'
                        ? isLight ? 'bg-white text-slate-950 shadow-sm' : 'bg-white/15 text-white'
                        : subtleCls
                    }`}
                  >
                    Full tour · {GUIDE_STEPS.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChapterTab('mini')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                      chapterTab === 'mini'
                        ? isLight ? 'bg-white text-slate-950 shadow-sm' : 'bg-white/15 text-white'
                        : subtleCls
                    }`}
                  >
                    Mini-tours · {GUIDE_MINI_TOURS.length}
                  </button>
                </div>

                {chapterTab === 'mini' ? (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                    {GUIDE_MINI_TOURS.map((tour) => {
                      const done = completedTracks.includes(tour.id);
                      const active = activeTrack === tour.id;
                      return (
                        <button
                          key={tour.id}
                          type="button"
                          onClick={() => startMiniTour(tour.id)}
                          data-testid={`guide-minitour-${tour.id}`}
                          className={`w-full text-left px-3 py-2 rounded-lg border transition cursor-pointer ${
                            active
                              ? isLight ? 'bg-slate-900/[0.06] border-slate-900/25' : 'bg-white/10 border-white/25'
                              : `${borderCls} ${surfaceHoverCls}`
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">{tour.label}</span>
                            <span className={`text-[11px] font-mono tabular-nums shrink-0 ${subtleCls}`}>
                              {done ? 'Done' : `${tour.stepIds.length} steps`}
                            </span>
                          </div>
                          <p className={`text-[11px] leading-snug mt-0.5 ${subtleCls}`}>{tour.description}</p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search
                        className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${subtleCls}`}
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        autoFocus
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        data-testid="guide-search-input"
                        placeholder="Search sections, safety notes, or tools..."
                        aria-label="Search walkthrough chapters"
                        className={`w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border outline-none ${
                          isLight
                            ? 'bg-white/75 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500'
                            : 'bg-black/40 border-white/15 text-slate-100 placeholder:text-slate-500 focus:border-white/35'
                        }`}
                      />
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5">
                      {filteredSteps.length === 0 ? (
                        <p className={`text-xs py-3 px-2 ${subtleCls}`}>No matches for “{searchQuery}”.</p>
                      ) : (
                        filteredSteps.map((s) => {
                          const active = s.id === activeStep.id && activeTrack === 'full';
                          const visited = visitedIds.includes(s.id);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => goToStep(s.id, { trackOverride: 'full' })}
                              data-testid={`guide-chapter-${s.id}`}
                              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs transition cursor-pointer ${
                                active
                                  ? isLight
                                    ? 'bg-slate-900/[0.08] text-slate-950 font-semibold'
                                    : 'bg-white/12 text-white font-semibold'
                                  : isLight
                                    ? 'text-slate-700 hover:bg-slate-900/[0.05]'
                                    : 'text-slate-300 hover:bg-white/[0.06]'
                              }`}
                            >
                              <Icon3D name={s.icon} size={16} active={active} />
                              <span className="flex-1 truncate">{s.title}</span>
                              {visited && (
                                <Check className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} aria-hidden="true" />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <div className="shrink-0 mt-0.5">
                    <Icon3D name={activeStep.icon} size={26} active />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h3 id="app-guide-title" className="text-base font-bold tracking-tight leading-snug">
                      {activeStep.title}
                    </h3>
                    <p className={`text-[11px] font-medium ${subtleCls}`}>
                      <span style={accentTextStyle}>{activeStep.group}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{activeStep.kicker}</span>
                    </p>
                  </div>
                </div>

                {/* Lightweight inline SVG visual mini-preview */}
                {activeStep.id !== 'welcome' && (
                  <AppGuidePreview previewId={activeStep.previewId} isLight={isLight} />
                )}

                <p id="app-guide-summary" className={`text-xs leading-relaxed ${bodyTextCls}`}>
                  {activeStep.summary}
                </p>

                {/* Live click-through indicator when spotlighting an in-page control */}
                {targetSource === 'in-page' && activeStep.id !== 'welcome' && (
                  <p className={`flex items-center gap-1.5 text-[11px] font-medium ${subtleCls}`}>
                    <MousePointerClick className="w-3.5 h-3.5 shrink-0" style={accentTextStyle} aria-hidden="true" />
                    <span>Spotlighted control is live — click it directly anytime.</span>
                  </p>
                )}

                {/* Guided safety & undo line (explicit icon + label + text, never color-only) */}
                {activeStep.id !== 'welcome' && (
                  <div className={`flex items-start gap-2 pt-2 border-t text-[11px] leading-snug ${dividerCls}`}>
                    <SafetyIcon
                      level={activeStep.safetyLevel}
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        activeStep.safetyLevel === 'reversible'
                          ? isLight ? 'text-emerald-700' : 'text-emerald-400'
                          : activeStep.safetyLevel === 'guided'
                            ? isLight ? 'text-amber-700' : 'text-amber-300'
                            : subtleCls
                      }`}
                    />
                    <span className={subtleCls}>
                      <strong className={isLight ? 'text-slate-900 font-semibold' : 'text-slate-100 font-semibold'}>
                        {safetyMeta.label}
                      </strong>
                      <span aria-hidden="true"> · </span>
                      {activeStep.safetyNote}
                    </span>
                  </div>
                )}

                {/* Welcome Step: Curated Goal Mini-Tours + Shortcuts */}
                {activeStep.id === 'welcome' ? (
                  <div className="space-y-3 pt-1">
                    <div className={`flex items-center justify-between text-[11px] font-medium ${subtleCls}`}>
                      <span className="inline-flex items-center gap-1.5">
                        <Compass className="w-3.5 h-3.5" style={accentTextStyle} aria-hidden="true" />
                        <span>Pick a quick mini-tour</span>
                      </span>
                      <span className="font-mono tabular-nums">{GUIDE_MINI_TOURS.length} tracks</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {GUIDE_MINI_TOURS.map((tour) => {
                        const done = completedTracks.includes(tour.id);
                        return (
                          <button
                            key={tour.id}
                            type="button"
                            onClick={() => startMiniTour(tour.id)}
                            data-testid={`goal-${tour.id}`}
                            className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-left transition cursor-pointer ${borderCls} ${surfaceHoverCls}`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium truncate">{tour.label}</div>
                              <div className={`text-[10px] font-mono tabular-nums ${subtleCls}`}>
                                {done ? 'Completed' : `${tour.stepIds.length} steps`}
                              </div>
                            </div>
                            {done ? (
                              <Check className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} aria-hidden="true" />
                            ) : (
                              <ArrowUpRight className={`w-3.5 h-3.5 shrink-0 opacity-65 ${subtleCls}`} aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className={`space-y-1.5 pt-2.5 border-t text-[11px] ${dividerCls}`}>
                      {GUIDE_SHORTCUTS.map((sc) => (
                        <div key={sc.label} className="flex items-center justify-between gap-3">
                          <span className={subtleCls}>{sc.label}</span>
                          <span className="flex items-center gap-1 shrink-0">
                            {sc.keys.map((k) => (
                              <kbd
                                key={k}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono border leading-none ${
                                  isLight
                                    ? 'bg-slate-900/[0.04] border-slate-300 text-slate-800'
                                    : 'bg-white/[0.06] border-white/15 text-slate-200'
                                }`}
                              >
                                {k}
                              </kbd>
                            ))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : activeStep.tools?.length > 1 ? (
                  <div className="space-y-1.5 pt-0.5">
                    <div className={`text-[11px] font-medium ${subtleCls}`}>Switch view live:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeStep.tools.map((tool) => {
                        const toolKey = `${tool.tab}:${tool.subTab ?? 'root'}`;
                        const selected = activeSubTool === toolKey;
                        return (
                          <button
                            key={toolKey}
                            type="button"
                            onClick={() => navigateLive(tool.tab, tool.subTab)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer whitespace-nowrap ${
                              selected
                                ? isLight
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-950 border-white'
                                : `${borderCls} ${isLight ? 'text-slate-700' : 'text-slate-200'} ${surfaceHoverCls}`
                            }`}
                          >
                            {tool.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Expandable Pro / Technical details disclosure */}
                {activeStep.proDetails && (
                  <div className={`pt-2 border-t ${dividerCls}`}>
                    <button
                      type="button"
                      onClick={() => setProOpen((v) => !v)}
                      aria-expanded={proOpen}
                      data-testid="guide-pro-details-toggle"
                      className={`w-full flex items-center justify-between gap-2 text-[11px] font-medium cursor-pointer transition ${subtleCls} ${isLight ? 'hover:text-slate-900' : 'hover:text-white'}`}
                    >
                      <span>Technical details</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-150 ${proOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {proOpen && (
                      <p className={`text-[11px] leading-relaxed mt-1.5 ${bodyTextCls}`} data-testid="guide-pro-details-body">
                        {activeStep.proDetails}
                      </p>
                    )}
                  </div>
                )}

                {activeStep.tip && (
                  <p className={`text-[11px] leading-snug pt-2 border-t ${dividerCls} ${subtleCls}`}>
                    {activeStep.tip}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Progress Track + Footer Actions */}
          <div className={`shrink-0 border-t ${dividerCls}`}>
            <div className={`h-0.5 w-full overflow-hidden ${isLight ? 'bg-slate-900/[0.08]' : 'bg-white/[0.08]'}`} aria-hidden="true">
              <div
                className="h-full w-full origin-left"
                style={{
                  transform: `scaleX(${(Math.max(0, Math.min(100, progressPct)) / 100).toFixed(4)})`,
                  backgroundColor: 'var(--th-accent)',
                  transition: reducedMotion ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)'
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowRecap(false);
                    setShowChapterMenu((v) => !v);
                  }}
                  data-testid="guide-chapters-toggle"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                    showChapterMenu
                      ? isLight
                        ? 'bg-slate-900/[0.08] border-slate-900/20 text-slate-950'
                        : 'bg-white/15 border-white/25 text-white'
                      : `${borderCls} ${isLight ? 'text-slate-700' : 'text-slate-200'} ${surfaceHoverCls}`
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showChapterMenu ? 'Close list' : 'All steps'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrev}
                  disabled={isFirst && !showRecap}
                  aria-label="Previous step"
                  className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${borderCls} ${
                    isLight ? 'text-slate-700' : 'text-slate-200'
                  } ${surfaceHoverCls}`}
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap chrono-btn"
              >
                <span>
                  {showRecap
                    ? 'Done'
                    : isLast
                      ? 'Finish'
                      : activeTrack === 'full' && activeStep.id === 'welcome'
                        ? 'Start Tour'
                        : 'Next'}
                </span>
                {!showRecap && !isLast && <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </div>
  );
}
