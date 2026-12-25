import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Lightbulb,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  List,
  RotateCcw,
  Check,
  Search
} from 'lucide-react';
import Icon3D from './Icon3D';
import { useTheme } from '../context/ThemeContext';

export const GUIDE_DISMISSED_KEY = 'sn_app_guide_dismissed_v1';
export const GUIDE_PROGRESS_KEY = 'sn_app_guide_progress_v1';

export const GUIDE_QUICK_STARTS = [
  { id: 'goal-disk', label: 'Free disk space', tab: 'cleaner', subTab: 'general', stepId: 'cleaner' },
  { id: 'goal-gaming', label: 'Tune for gaming', tab: 'gaming', subTab: 'profiles', stepId: 'gaming' },
  { id: 'goal-slow', label: 'Fix slow boot', tab: 'optimizer', subTab: 'startup', stepId: 'optimizer' },
  { id: 'goal-safety', label: 'Backup & health', tab: 'security', subTab: null, stepId: 'security' }
];

export const GUIDE_SHORTCUTS = [
  { keys: ['Ctrl', 'K'], label: 'Command Palette' },
  { keys: ['Alt', 'Shift', 'P'], label: 'Toggle Game HUD' },
  { keys: ['←', '→'], label: 'Step tour' },
  { keys: ['Esc'], label: 'Exit tour' }
];

export const GUIDE_STEPS = [
  {
    id: 'welcome',
    group: 'Start Here',
    icon: 'overview',
    selector: '[data-testid="header-guide-bulb"]',
    placement: 'bottom-end',
    title: 'Interactive App Tour',
    kicker: '100% User-Mode · Anti-Cheat Safe',
    summary:
      'No blocking popups — this walkthrough spotlights each real section and switches the live app beside you as you go. Reopen anytime from this lightbulb button.',
    tip: 'Use arrow keys to step through, or pick a goal below to jump straight there.',
    keywords: 'welcome start tour guide safety user-mode anti-cheat shortcuts ctrl k hud alt shift p',
    tools: [],
    target: null
  },
  {
    id: 'overview',
    group: 'Cockpit & Safety',
    icon: 'overview',
    selector: '[data-tour="overview"]',
    placement: 'right',
    title: 'Overview & System Triage',
    kicker: 'Cockpit · Hardware · Triage',
    summary:
      'Watch live CPU, GPU, and RAM health, inspect hardware bottlenecks, and rank background apps causing slowdowns.',
    tip: 'Click any sub-tool below to switch the live view while the tour stays open.',
    keywords: 'overview cockpit telemetry hardware battery bottleneck crash doctor triage culprit cpu gpu ram',
    tools: [
      { label: 'Cockpit', tab: 'overview', subTab: 'cockpit' },
      { label: 'Hardware', tab: 'overview', subTab: 'hardware' },
      { label: 'Triage', tab: 'overview', subTab: 'triage' }
    ],
    target: { tab: 'overview', subTab: 'cockpit', label: 'Open Overview' }
  },
  {
    id: 'security',
    group: 'Cockpit & Safety',
    icon: 'checkpoints',
    selector: '[data-tour="security"]',
    placement: 'right',
    title: 'Recovery & Backups',
    kicker: 'Restore Points · Config Ledger · JSON',
    summary:
      'Every reversible suite tweak records its original Windows value first so you can undo any change or restore everything in one click.',
    tip: 'Create a quick restore point here before running deep cleanup or debloat actions.',
    keywords: 'recovery backup restore point rollback revert ledger json undo safety',
    tools: [
      { label: 'Restore Points & Ledger', tab: 'security', subTab: null }
    ],
    target: { tab: 'security', subTab: null, label: 'Open Recovery & Backups' }
  },
  {
    id: 'cleaner',
    group: 'Cleanup & Storage',
    icon: 'cleaner',
    selector: '[data-tour="cleaner"]',
    placement: 'right',
    title: 'System & Browser Cleanup',
    kicker: 'Quick Clean · Windows OS · Browsers',
    summary:
      'Sweep daily temporary files safely, analyze Windows Update / WinSxS storage, and clear browser caches across Chrome, Edge, and Firefox.',
    tip: 'Close open browsers before purging caches so locked files can be reclaimed.',
    keywords: 'cleaner clean temp junk cache browser chrome edge firefox winsxs dism windows update logs',
    tools: [
      { label: 'Quick & Temp', tab: 'cleaner', subTab: 'general' },
      { label: 'Windows OS', tab: 'cleaner', subTab: 'system' },
      { label: 'Browsers', tab: 'cleaner', subTab: 'browser' }
    ],
    target: { tab: 'cleaner', subTab: 'general', label: 'Open Cleanup' }
  },
  {
    id: 'storage',
    group: 'Cleanup & Storage',
    icon: 'storage',
    selector: '[data-tour="storage"]',
    placement: 'right',
    title: 'Storage Analyzer',
    kicker: '5 Disk Tools · Visual Explorer',
    summary:
      'Pinpoint what fills your drive with an interactive sunburst map, game clips browser, large-file finder, SHA-256 duplicate hunter, and dead-link cleaner.',
    tip: 'Duplicate matches are SHA-256 verified so unique files are never flagged.',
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
    selector: '[data-tour="smart"]',
    placement: 'right',
    title: 'SSD / NVMe SMART Health',
    kicker: 'Drive Wear · Temperatures · Warnings',
    summary:
      'Track physical drive health %, wear levels, power-on hours, and temperatures to catch aging SSDs before data is at risk.',
    tip: 'Filter to Early Warnings to focus on drives showing wear or errors.',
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
    selector: '[data-tour="optimizer"]',
    placement: 'right',
    title: 'PC Optimization',
    kicker: 'Memory · Startup · Services · Debloat',
    summary:
      'Trim idle RAM on demand, delay non-essential startup apps for faster boot, review safe services, and toggle reversible debloat tweaks.',
    tip: 'RAM is never auto-flushed mid-game, and anti-cheat entries stay protected.',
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
    selector: '[data-tour="browsers"]',
    placement: 'right',
    title: 'Browsers — Optimizer, Fault Doctor & Extensions',
    kicker: '11 Browsers · Safe Balanced · Pro Mode · Extension Audit',
    summary:
      'Detect installed Chromium and Gecko browsers, apply verified per-user memory and bloat policies with Config Ledger rollback, repair caches, locks, and SQLite databases safely, and audit browser extension permissions per browser.',
    tip: 'Running browsers never force-close silently — choose Live-Safe only or Graceful Close & Relaunch.',
    keywords: 'browsers chrome edge brave vivaldi opera arc firefox waterfox librewolf zen memory saver sleeping tabs fault doctor vacuum extensions addons permissions audit',
    tools: [
      { label: 'Browser Optimizer', tab: 'browsers', subTab: 'optimizer' },
      { label: 'Browser Extensions', tab: 'browsers', subTab: 'extensions' }
    ],
    target: { tab: 'browsers', subTab: 'optimizer', label: 'Open Browsers' }
  },
  {
    id: 'gaming',
    group: 'Performance & Gaming',
    icon: 'gaming',
    selector: '[data-tour="gaming"]',
    placement: 'right',
    title: 'Gaming Hub & HUD Studio',
    kicker: '8 Modules · Auto-Switch · Live Telemetry',
    summary:
      'Run Gaming Ultra Mode, auto-switch per-game profiles with crash-safe auto-revert, customize the frosted HUD, and track 1% / 0.1% frame pacing.',
    tip: 'Press Alt+Shift+P anytime to toggle your live in-game HUD.',
    keywords: 'gaming ultra mode hud overlay studio frame pacing 1% low profiles auto switch latency history work benchmark alt shift p fps',
    tools: [
      { label: 'Ultra Mode', tab: 'gaming', subTab: 'ultra' },
      { label: 'HUD Studio', tab: 'gaming', subTab: 'hudstyles' },
      { label: 'Frame Pacing', tab: 'gaming', subTab: 'framepacing' },
      { label: 'Auto-Switch', tab: 'gaming', subTab: 'profiles' },
      { label: 'Latency', tab: 'gaming', subTab: 'latency' },
      { label: 'History', tab: 'gaming', subTab: 'history' },
      { label: 'Work Focus', tab: 'gaming', subTab: 'workprofiles' },
      { label: 'Benchmark', tab: 'gaming', subTab: 'benchmark' }
    ],
    target: { tab: 'gaming', subTab: 'ultra', label: 'Open Gaming Hub' }
  },
  {
    id: 'appstore',
    group: 'Apps & Automation',
    icon: 'appstore',
    selector: '[data-tour="appstore"]',
    placement: 'right',
    title: 'AppStore & Runtime Center',
    kicker: 'Browse · Updates · Deep Uninstall',
    summary:
      'Install curated software and gaming runtimes (.NET, VC++, DirectX), manage stable Winget updates, and clean leftover files on uninstall.',
    tip: 'Use Deep Uninstall to catch leftover folders, registry entries, and tasks.',
    keywords: 'appstore store install runtime dotnet vcredist directx winget update uninstall revo leftover',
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
    icon: 'apps',
    selector: '[data-tour="apps"]',
    placement: 'right',
    title: 'Maintenance Scheduler',
    kicker: 'Task Scheduler · Recurring Automation',
    summary:
      'Schedule lightweight recurring cleanup jobs via Windows Task Scheduler with limited privileges only — zero silent system tweaks.',
    tip: 'Scheduled tasks run only when enabled and can be removed at any time.',
    keywords: 'scheduler automation recurring task maintenance cron timer',
    tools: [
      { label: 'Scheduler', tab: 'apps', subTab: 'scheduler' }
    ],
    target: { tab: 'apps', subTab: 'scheduler', label: 'Open Scheduler' }
  },
  {
    id: 'network',
    group: 'Network & Speed',
    icon: 'network',
    selector: '[data-tour="network"]',
    placement: 'right',
    title: 'Network & DNS',
    kicker: '6 Tools · Sockets · DoH DNS · Diagnostics',
    summary:
      'Monitor per-app bandwidth, switch encrypted DNS presets, audit DNS leaks, scan your LAN, repair sockets, trace routes, and reveal saved Wi-Fi keys.',
    tip: 'Try Route Diagnostics or DNS Changer first when ping spikes or sites lag.',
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
    selector: '[data-tour="speedtest"]',
    placement: 'right',
    title: 'Speedtest & Live Net HUD',
    kicker: 'Multi-Node · Mbps / MBps / GBps',
    summary:
      'Benchmark download, upload, ping, and jitter against Cloudflare, LibreSpeed, or custom HTTPS endpoints, and toggle the live network HUD.',
    tip: 'Switch speed units live without rerunning the benchmark.',
    keywords: 'speedtest download upload ping jitter bandwidth cloudflare librespeed hud mbps',
    tools: [
      { label: 'Speedtest', tab: 'speedtest', subTab: null }
    ],
    target: { tab: 'speedtest', subTab: null, label: 'Open Speedtest' }
  }
];

export function filterGuideSteps(steps, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return steps;
  return steps.filter((s) => {
    const haystack = [
      s.title,
      s.group,
      s.kicker,
      s.summary,
      s.tip,
      s.keywords,
      ...(s.tools || []).map((t) => t.label)
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

function readSavedProgress() {
  try {
    const raw = window.localStorage?.getItem(GUIDE_PROGRESS_KEY);
    if (!raw) return { lastStepId: 'welcome', visited: ['welcome'] };
    const parsed = JSON.parse(raw);
    const validIds = new Set(GUIDE_STEPS.map((s) => s.id));
    const visited = Array.isArray(parsed?.visited)
      ? [...new Set(parsed.visited.filter((id) => validIds.has(id)))]
      : ['welcome'];
    const lastStepId = validIds.has(parsed?.lastStepId) ? parsed.lastStepId : 'welcome';
    return { lastStepId, visited: visited.length ? visited : ['welcome'] };
  } catch {
    return { lastStepId: 'welcome', visited: ['welcome'] };
  }
}

function writeSavedProgress(lastStepId, visitedIds) {
  try {
    window.localStorage?.setItem(
      GUIDE_PROGRESS_KEY,
      JSON.stringify({ lastStepId, visited: [...new Set(visitedIds)] })
    );
  } catch {
    // ignore storage limits
  }
}

function computeAnchoredLayout(targetRect, cardSize, placement = 'right') {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const margin = 14;
  const gap = 14;
  const preferredWidth = vw < 720 ? vw - margin * 2 : 392;
  const cw = Math.min(preferredWidth, vw - margin * 2);
  const maxCardHeight = Math.max(180, vh - margin * 2);
  const ch = Math.min(cardSize.height || 260, maxCardHeight);

  // Mobile / narrow screens: clean bottom dock so live UI stays visible above
  if (vw < 720 || !targetRect) {
    return {
      left: Math.max(margin, Math.round((vw - cw) / 2)),
      top: Math.max(margin, Math.round(vh - ch - margin)),
      arrowSide: 'none',
      arrowOffset: 0,
      width: cw,
      maxHeight: maxCardHeight
    };
  }

  let left = margin;
  let top = margin;
  let arrowSide = 'left';
  let arrowOffset = 28;

  if (placement === 'bottom-end') {
    left = Math.min(vw - cw - margin, Math.max(margin, Math.round(targetRect.right - cw + 12)));
    top = Math.min(vh - ch - margin, Math.max(margin, Math.round(targetRect.bottom + gap)));
    arrowSide = 'top';
    arrowOffset = Math.max(20, Math.min(cw - 24, Math.round(targetRect.left + targetRect.width / 2 - left)));
  } else {
    // Default: anchor right next to the sidebar navigation item
    const preferredLeft = Math.round(targetRect.right + gap);
    if (preferredLeft + cw <= vw - margin) {
      left = preferredLeft;
      arrowSide = 'left';
    } else {
      left = Math.max(margin, Math.round(vw - cw - margin));
      arrowSide = 'none';
    }
    const desiredTop = Math.round(targetRect.top - 18);
    top = Math.max(margin, Math.min(vh - ch - margin, desiredTop));
    arrowOffset = Math.max(20, Math.min(ch - 26, Math.round(targetRect.top + targetRect.height / 2 - top)));
  }

  return { left, top, arrowSide, arrowOffset, width: cw, maxHeight: maxCardHeight };
}

export default function AppGuideModal({ isOpen, onClose, onNavigate }) {
  const cardRef = useRef(null);
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);

  const [stepId, setStepId] = useState('welcome');
  const [visitedIds, setVisitedIds] = useState(['welcome']);
  const [activeSubTool, setActiveSubTool] = useState(null);
  const [showChapterMenu, setShowChapterMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [targetRect, setTargetRect] = useState(null);
  const [cardPos, setCardPos] = useState(null);

  const activeStep = useMemo(
    () => GUIDE_STEPS.find((s) => s.id === stepId) || GUIDE_STEPS[0],
    [stepId]
  );
  const filteredSteps = useMemo(() => filterGuideSteps(GUIDE_STEPS, searchQuery), [searchQuery]);
  const stepIndex = GUIDE_STEPS.findIndex((s) => s.id === activeStep.id);
  const isFirst = stepIndex <= 0;
  const isLast = stepIndex >= GUIDE_STEPS.length - 1;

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
    (nextId, { syncView = true, subTabOverride = undefined } = {}) => {
      const targetStep = GUIDE_STEPS.find((s) => s.id === nextId);
      if (!targetStep) return;
      setStepId(nextId);
      setShowChapterMenu(false);
      setVisitedIds((prev) => {
        const next = prev.includes(nextId) ? prev : [...prev, nextId];
        writeSavedProgress(nextId, next);
        return next;
      });
      if (syncView && targetStep.target?.tab) {
        const chosenSub = subTabOverride !== undefined ? subTabOverride : targetStep.target.subTab ?? null;
        navigateLive(targetStep.target.tab, chosenSub);
      } else {
        setActiveSubTool(null);
      }
    },
    [navigateLive]
  );

  const handleNext = useCallback(() => {
    if (isLast) {
      handleClose();
    } else {
      const nextStep = GUIDE_STEPS[Math.min(GUIDE_STEPS.length - 1, stepIndex + 1)];
      goToStep(nextStep.id);
    }
  }, [isLast, stepIndex, handleClose, goToStep]);

  const handlePrev = useCallback(() => {
    const prevStep = GUIDE_STEPS[Math.max(0, stepIndex - 1)];
    goToStep(prevStep.id);
  }, [stepIndex, goToStep]);

  const handleRestart = useCallback(() => {
    setSearchQuery('');
    setVisitedIds(['welcome']);
    setStepId('welcome');
    setActiveSubTool(null);
    setShowChapterMenu(false);
    writeSavedProgress('welcome', ['welcome']);
  }, []);

  // Measure the real target element in the DOM for the spotlight cutout
  const readTargetRect = useCallback(() => {
    const el = activeStep?.selector ? document.querySelector(activeStep.selector) : null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    const pad = activeStep.id === 'welcome' ? 6 : 4;
    return {
      top: Math.max(2, Math.round(r.top - pad)),
      left: Math.max(2, Math.round(r.left - pad)),
      right: Math.min(window.innerWidth - 2, Math.round(r.right + pad)),
      bottom: Math.min(window.innerHeight - 2, Math.round(r.bottom + pad)),
      width: Math.max(12, Math.round(r.width + pad * 2)),
      height: Math.max(12, Math.round(r.height + pad * 2)),
      radius: activeStep.id === 'welcome' ? 999 : 12
    };
  }, [activeStep]);

  const measureAndPosition = useCallback(() => {
    if (!isOpen) return;
    const rect = readTargetRect();
    setTargetRect(rect);
    const el = cardRef.current;
    const cardHeight = el ? Math.min(el.scrollHeight || el.getBoundingClientRect().height || 260, Math.max(180, window.innerHeight - 28)) : 260;
    const next = computeAnchoredLayout(
      rect,
      { width: 392, height: cardHeight },
      activeStep.placement
    );
    setCardPos(next);
  }, [isOpen, readTargetRect, activeStep]);

  // Resume saved progress on open
  useEffect(() => {
    if (!isOpen) return;
    const saved = readSavedProgress();
    setStepId(saved.lastStepId);
    setVisitedIds(saved.visited.includes(saved.lastStepId) ? saved.visited : [...saved.visited, saved.lastStepId]);
    setSearchQuery('');
    setShowChapterMenu(false);
    const savedStep = GUIDE_STEPS.find((s) => s.id === saved.lastStepId);
    if (savedStep?.target?.tab && typeof onNavigate === 'function') {
      onNavigate(savedStep.target.tab, savedStep.target.subTab ?? null);
      setActiveSubTool(`${savedStep.target.tab}:${savedStep.target.subTab ?? 'root'}`);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset cardPos immediately on close so next open snaps fresh without ghosting
  useEffect(() => {
    if (!isOpen) {
      setTargetRect(null);
      setCardPos(null);
    }
  }, [isOpen]);

  // Synchronously snap target into view, measure spotlight cutout & card coordinates before paint
  useLayoutEffect(() => {
    if (!isOpen) return;
    const el = activeStep?.selector ? document.querySelector(activeStep.selector) : null;
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      } catch {
        // fallback for older engines
        try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
      }
    }
    measureAndPosition();
    const raf1 = requestAnimationFrame(measureAndPosition);
    const onViewport = () => measureAndPosition();
    window.addEventListener('resize', onViewport);
    window.addEventListener('scroll', onViewport, true);
    return () => {
      cancelAnimationFrame(raf1);
      window.removeEventListener('resize', onViewport);
      window.removeEventListener('scroll', onViewport, true);
    };
  }, [isOpen, activeStep, showChapterMenu, searchQuery, measureAndPosition]);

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
      } else if (e.key === 'ArrowRight' && !typingInInput) {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' && !typingInInput) {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, searchQuery, showChapterMenu, handleClose, handleNext, handlePrev]);

  if (!isOpen) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const borderCls = isLight ? 'border-slate-300' : 'border-white/15';
  const subtleCls = isLight ? 'text-slate-600' : 'text-slate-400';
  const accentTextStyle = { color: isLight ? 'var(--accent-text, var(--th-accent))' : 'var(--th-accent)' };

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none font-sans"
      data-testid="guide-tour-layer"
    >
      {/* Dimmed backdrop with crisp live SVG cutout around the real UI element */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-auto"
        width={vw}
        height={vh}
        aria-hidden="true"
        onClick={handleClose}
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
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill={isLight ? 'rgba(15, 23, 42, 0.36)' : 'rgba(2, 6, 16, 0.62)'}
          mask="url(#sn-tour-spotlight-mask)"
        />
      </svg>

      {/* Crisp spotlight highlight ring framing the live target element */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="fixed pointer-events-none"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            borderRadius: targetRect.radius,
            boxShadow: '0 0 0 2px var(--th-accent), 0 0 0 6px color-mix(in srgb, var(--th-accent) 24%, transparent)'
          }}
        />
      )}

      {/* Non-modal anchored Coachmark Card (never traps focus or covers the spotlighted element) */}
      <dialog
        ref={cardRef}
        open
        aria-modal="false"
        aria-labelledby="app-guide-title"
        aria-describedby="app-guide-summary"
        data-testid="guide-coachmark"
        style={{
          left: cardPos ? cardPos.left : 14,
          top: cardPos ? cardPos.top : 14,
          width: cardPos ? cardPos.width : Math.min(392, vw - 28),
          maxHeight: cardPos ? cardPos.maxHeight : Math.max(180, vh - 28),
          margin: 0,
          visibility: cardPos ? 'visible' : 'hidden'
        }}
        className={`fixed pointer-events-auto p-0 rounded-2xl border shadow-2xl overflow-visible bg-transparent ${
          isLight ? 'border-slate-300 text-slate-900' : 'border-white/15 text-slate-100'
        }`}
      >
        {/* Pointing caret aimed straight at the spotlighted control */}
        {cardPos?.arrowSide === 'left' && (
          <span
            aria-hidden="true"
            className={`absolute -left-[7px] w-3.5 h-3.5 rotate-45 border-l border-b z-10 ${
              isLight ? 'bg-white border-slate-300' : 'bg-[#0c121e] border-white/15'
            }`}
            style={{ top: cardPos.arrowOffset - 7 }}
          />
        )}
        {cardPos?.arrowSide === 'top' && (
          <span
            aria-hidden="true"
            className={`absolute -top-[7px] w-3.5 h-3.5 rotate-45 border-l border-t z-10 ${
              isLight ? 'bg-white border-slate-300' : 'bg-[#0c121e] border-white/15'
            }`}
            style={{ left: cardPos.arrowOffset - 7 }}
          />
        )}

        {/* Inner scrollable shell so carets stay unclipped while mobile heights clamp cleanly */}
        <div
          className={`flex flex-col rounded-2xl overflow-hidden ${
            isLight ? 'bg-white' : 'bg-[#0c121e]'
          }`}
          style={{ maxHeight: cardPos ? cardPos.maxHeight - 2 : Math.max(178, vh - 30) }}
        >
        {/* Top Strip */}
        <div className={`shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
          <div className={`flex items-center gap-1.5 text-xs font-medium min-w-0 tabular-nums ${subtleCls}`}>
            <Lightbulb className="w-3.5 h-3.5 shrink-0" style={accentTextStyle} aria-hidden="true" />
            <span className="whitespace-nowrap">
              Step {stepIndex + 1} of {GUIDE_STEPS.length}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={handleRestart}
                title="Restart tour"
                aria-label="Restart tour"
                className={`p-1 rounded-md transition cursor-pointer ${
                  isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              data-testid="guide-skip-top"
              className={`px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                isLight ? 'text-slate-600 hover:bg-slate-100' : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              Skip Guide
            </button>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close App Guide"
              className={`p-1 rounded-md transition cursor-pointer ${
                isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {showChapterMenu ? (
            <div className="space-y-2.5">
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
                  placeholder="Jump to a section or tool..."
                  aria-label="Search walkthrough chapters"
                  className={`w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border outline-none ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500'
                      : 'bg-black/40 border-white/15 text-slate-100 placeholder:text-slate-500 focus:border-white/35'
                  }`}
                />
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-transparent space-y-0.5 pr-0.5">
                {filteredSteps.length === 0 ? (
                  <p className={`text-xs py-3 px-2 ${subtleCls}`}>No matches for “{searchQuery}”.</p>
                ) : (
                  filteredSteps.map((s) => {
                    const active = s.id === activeStep.id;
                    const visited = visitedIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => goToStep(s.id)}
                        data-testid={`guide-chapter-${s.id}`}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs transition cursor-pointer ${
                          active
                            ? isLight
                              ? 'bg-slate-200/80 text-slate-950 font-semibold'
                              : 'bg-white/10 text-white font-semibold'
                            : isLight
                              ? 'text-slate-700 hover:bg-slate-100'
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

              <p
                id="app-guide-summary"
                className={`text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}
              >
                {activeStep.summary}
              </p>

              {/* Welcome Step: Quick Goals + Verified Keyboard Shortcuts */}
              {activeStep.id === 'welcome' ? (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    {GUIDE_QUICK_STARTS.map((goal) => (
                      <button
                        key={goal.id}
                        type="button"
                        onClick={() => goToStep(goal.stepId, { syncView: true, subTabOverride: goal.subTab })}
                        data-testid={goal.id}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${
                          isLight
                            ? 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                            : 'border-white/10 bg-white/[0.04] text-slate-100 hover:bg-white/[0.09]'
                        }`}
                      >
                        <span className="truncate">{goal.label}</span>
                        <ArrowUpRight className={`w-3.5 h-3.5 shrink-0 opacity-60 ${subtleCls}`} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                  <div className={`space-y-1.5 pt-2.5 border-t text-[11px] ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    {GUIDE_SHORTCUTS.map((sc) => (
                      <div key={sc.label} className="flex items-center justify-between gap-3">
                        <span className={subtleCls}>{sc.label}</span>
                        <span className="flex items-center gap-1 shrink-0">
                          {sc.keys.map((k) => (
                            <kbd
                              key={k}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border leading-none ${
                                isLight
                                  ? 'bg-slate-100 border-slate-300 text-slate-800'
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
                /* Live Sub-Tool Switcher — updates the real screen right behind the coachmark */
                <div className="space-y-1.5 pt-0.5">
                  <div className={`text-[11px] font-medium ${subtleCls}`}>
                    Try switching views live:
                  </div>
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
                              : isLight
                                ? 'border-slate-300 text-slate-700 hover:bg-slate-100'
                                : 'border-white/15 text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          {tool.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {activeStep.tip && (
                <p className={`text-[11px] leading-snug pt-2 border-t ${isLight ? 'border-slate-200' : 'border-white/[0.08]'} ${subtleCls}`}>
                  {activeStep.tip}
                </p>
              )}
            </>
          )}
        </div>

        {/* Progress Track + Footer Actions */}
        <div className={`shrink-0 border-t ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
          <div
            className="h-0.5 transition-all duration-200"
            style={{
              width: `${Math.max(8, ((stepIndex + 1) / GUIDE_STEPS.length) * 100)}%`,
              backgroundColor: 'var(--th-accent)'
            }}
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowChapterMenu((v) => !v)}
                data-testid="guide-chapters-toggle"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                  showChapterMenu
                    ? isLight
                      ? 'bg-slate-200 border-slate-300 text-slate-950'
                      : 'bg-white/15 border-white/25 text-white'
                    : `${borderCls} ${isLight ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-200 hover:bg-white/10'}`
                }`}
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showChapterMenu ? 'Close list' : 'All steps'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrev}
                disabled={isFirst}
                aria-label="Previous step"
                className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${borderCls} ${
                  isLight ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap chrono-btn"
            >
              <span>{isLast ? 'Done' : isFirst ? 'Start Tour' : 'Next'}</span>
              {!isLast && <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          </div>
        </div>
        </div>
      </dialog>
    </div>
  );
}
