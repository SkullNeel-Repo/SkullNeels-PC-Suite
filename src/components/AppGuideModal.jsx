import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Lightbulb, X, ChevronLeft, ChevronRight, ArrowRight, CheckCircle2 } from 'lucide-react';
import Icon3D from './Icon3D';
import { useTheme } from '../context/ThemeContext';

export const GUIDE_DISMISSED_KEY = 'sn_app_guide_dismissed_v1';

export const GUIDE_STEPS = [
  {
    id: 'welcome',
    icon: 'overview',
    title: 'Welcome to SkullNeel’s PC Suite',
    badge: '100% USER-MODE',
    summary:
      'Every cleaner, optimizer, telemetry monitor, and updater in this suite runs in documented Windows user-mode — zero kernel drivers, zero anti-cheat risk, and zero forced changes.',
    highlights: [
      'Click the Bulb icon in the Header anytime to reopen this guide.',
      'Press Ctrl+K anywhere to jump straight to any tool or setting.',
      'Use Skip Guide or Esc at any step to jump straight to work.'
    ],
    target: null
  },
  {
    id: 'overview',
    icon: 'overview',
    title: 'Overview & System Triage',
    badge: 'COCKPIT',
    summary: 'Your live workstation cockpit, verified hardware health specs, and culprit triage.',
    highlights: [
      'Cockpit: live RAM, CPU/GPU telemetry, quick health fixes & maintenance alerts.',
      'Hardware: rig profile, battery/SSD cards, power wake & driver advisor.',
      'Triage: culprit ranking, semantic search match & Crash Doctor.'
    ],
    target: { tab: 'overview', subTab: 'cockpit', label: 'Open Overview' }
  },
  {
    id: 'security',
    icon: 'checkpoints',
    title: 'Recovery & Backups',
    badge: 'SAFETY FIRST',
    summary: 'Create Windows restore points and roll back any suite tweak in one click.',
    highlights: [
      'Immutable Config Ledger tracks original Windows state before changes.',
      'One-click Revert All Suite Changes restores saved baselines safely.',
      'Export and restore portable JSON suite configuration backups.'
    ],
    target: { tab: 'security', subTab: 'checkpoints', label: 'Open Recovery & Backups' }
  },
  {
    id: 'cleaner',
    icon: 'cleaner',
    title: 'System & Browser Cleanup',
    badge: 'PRECISION PURGE',
    summary: 'Lock-safe temp junk sweeper, deep Windows OS/WinSxS cleanup, and browser cache purge.',
    highlights: [
      'Quick & Temp Clean: safe daily cache and WebView2/shader cleanup.',
      'Windows System Clean: DISM WinSxS analyzer, Update lock check & logs.',
      'Browser Cache Purge: Chrome, Edge, Firefox & Chromium profiles.'
    ],
    target: { tab: 'cleaner', subTab: 'general', label: 'Open Cleanup' }
  },
  {
    id: 'storage',
    icon: 'storage',
    title: 'Storage Analyzer',
    badge: '5 DISK TOOLS',
    summary: 'Visualize disk usage and reclaim space from clips, large files, duplicates, and dead links.',
    highlights: [
      'Space Visualizer: interactive sunburst drive explorer.',
      'Game Captures, Large Files (>500 MB) & SHA-256 Duplicate Hunter.',
      'Orphans & Links: broken shortcuts and empty directory sweeper.'
    ],
    target: { tab: 'storage', subTab: 'visualizer', label: 'Open Storage Analyzer' }
  },
  {
    id: 'smart',
    icon: 'smart_drive',
    title: 'SSD / NVMe SMART Health',
    badge: 'WEAR MONITOR',
    summary: 'Track physical drive health %, TBW wear, temperatures, and early warnings.',
    highlights: [
      'Filter across All Physical Drives, NVMe SSDs, or Early Warnings.',
      'Live temperature and wear tracks for proactive backup decisions.'
    ],
    target: { tab: 'smart', subTab: null, label: 'Open SMART Health' }
  },
  {
    id: 'optimizer',
    icon: 'optimizer',
    title: 'PC Optimization',
    badge: 'TUNING',
    summary: 'Trim idle RAM, manage startup apps, review safe services, and debloat non-essential packages.',
    highlights: [
      'Memory: manual working-set trim (never auto-flushes while gaming).',
      'Startup & Services: protected anti-cheat exclusions + quiet batch actions.',
      'Debloaters: reversible, default-unchecked risk tiers.'
    ],
    target: { tab: 'optimizer', subTab: 'memory', label: 'Open Optimization' }
  },
  {
    id: 'gaming',
    icon: 'gaming',
    title: 'Gaming Hub & HUD Studio',
    badge: '8 MODULES',
    summary: 'Gaming Ultra mode, in-game HUD customization, ETW 1%/0.1% lows, profiles, and benchmarks.',
    highlights: [
      'Gaming Ultra Mode & Game Profiles with automatic exe switching.',
      'HUD & Overlay Studio: 4-corner layout, opacity, metric ticks & Alt+Shift+O.',
      'Frame Pacing, Latency Checklist, Session History, Work Profiles & Rig Benchmark.'
    ],
    target: { tab: 'gaming', subTab: 'ultra', label: 'Open Gaming Hub' }
  },
  {
    id: 'appstore',
    icon: 'appstore',
    title: 'AppStore & Runtime Center',
    badge: '3 SECTIONS',
    summary: 'Curated software catalog, 1-click runtime packs, Winget updates, and Revo-grade uninstall.',
    highlights: [
      'Browse: workflow apps & .NET/VC++/DirectX runtimes with custom paths.',
      'Updates: stable-only Winget scanner with hold-off safety advisories.',
      'Uninstall: deep leftover file, registry & scheduled-task cleanup.'
    ],
    target: { tab: 'appstore', subTab: 'browse', label: 'Open AppStore' }
  },
  {
    id: 'apps',
    icon: 'apps',
    title: 'Apps & Automated Maintenance',
    badge: '2 UTILITIES',
    summary: 'Audit browser extension permissions and schedule lightweight recurring maintenance.',
    highlights: [
      'Browser Extensions: permission security audit across installed browsers.',
      'Maintenance Scheduler: Windows Task Scheduler limited-privilege jobs.'
    ],
    target: { tab: 'apps', subTab: 'extensions', label: 'Open Apps & Scheduler' }
  },
  {
    id: 'network',
    icon: 'network',
    title: 'Network & DNS',
    badge: 'DIAGNOSTICS',
    summary: 'Repair sockets, inspect live per-app bandwidth, switch DoH DNS, scan LAN, and manage Wi-Fi keys.',
    highlights: [
      'Sockets & Repair: ETW per-app bandwidth watch & safe stack resets.',
      'DNS Changer: OS-stub leak audit, presets & NextDNS linked-IP sync.',
      'LAN Scanner, Route Diagnostics & opt-in per-SSID Wi-Fi key reveal.'
    ],
    target: { tab: 'network', subTab: 'sockets', label: 'Open Network & DNS' }
  },
  {
    id: 'speedtest',
    icon: 'speedtest',
    title: 'Speedtest & Live Net HUD',
    badge: 'MULTI-NODE',
    summary: 'Benchmark download, upload, ping, and jitter across Cloudflare, LibreSpeed, or custom HTTPS endpoints.',
    highlights: [
      'Switch units between Mbps, MBps, and GBps live.',
      'Toggle the Live Internet Traffic HUD directly from Speedtest or sidebar.'
    ],
    target: { tab: 'speedtest', subTab: null, label: 'Open Speedtest' }
  }
];

export default function AppGuideModal({ isOpen, onClose, onNavigate }) {
  const dialogRef = useRef(null);
  const [stepIndex, setStepIndex] = useState(0);
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);

  const step = GUIDE_STEPS[stepIndex] || GUIDE_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === GUIDE_STEPS.length - 1;

  const markDismissed = useCallback(() => {
    try {
      window.localStorage?.setItem(GUIDE_DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors in restricted contexts
    }
  }, []);

  const handleClose = useCallback(() => {
    markDismissed();
    onClose?.();
  }, [markDismissed, onClose]);

  const handleNext = useCallback(() => {
    if (isLast) {
      handleClose();
    } else {
      setStepIndex((i) => Math.min(GUIDE_STEPS.length - 1, i + 1));
    }
  }, [isLast, handleClose]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  const handleJump = useCallback(() => {
    if (step?.target?.tab && typeof onNavigate === 'function') {
      onNavigate(step.target.tab, step.target.subTab ?? null);
    }
    handleClose();
  }, [step, onNavigate, handleClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      setStepIndex(0);
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose, handleNext, handlePrev]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="app-guide-title"
      aria-describedby="app-guide-summary"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className={`fixed inset-0 m-auto w-[min(92vw,38rem)] p-0 rounded-2xl border shadow-2xl overflow-hidden backdrop:bg-black/70 font-sans ${
        isLight
          ? 'bg-white/95 border-slate-300 text-slate-900'
          : 'bg-[#0b0f18]/98 border-white/15 text-slate-100'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`flex items-center justify-between px-5 py-3.5 border-b ${
          isLight ? 'border-slate-200 bg-slate-50/90' : 'border-white/10 bg-black/35'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-7 h-7 rounded-lg flex items-center justify-center border shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--th-accent) 18%, transparent)',
              borderColor: 'color-mix(in srgb, var(--th-accent) 45%, transparent)',
              color: 'var(--th-accent)'
            }}
          >
            <Lightbulb className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-mono font-extrabold uppercase tracking-wider truncate">
              App Guide &amp; Walkthrough
            </span>
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                isLight
                  ? 'border-slate-300 text-slate-600 bg-white'
                  : 'border-white/15 text-slate-300 bg-white/5'
              }`}
            >
              {stepIndex + 1} / {GUIDE_STEPS.length}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            data-testid="guide-skip-top"
            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-bold uppercase tracking-wider border transition cursor-pointer ${
              isLight
                ? 'border-slate-300 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                : 'border-white/15 text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            Skip Guide
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close App Guide"
            className={`p-1 rounded-lg transition cursor-pointer ${
              isLight ? 'text-slate-500 hover:bg-slate-200' : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Step Content */}
      <div className="p-6 space-y-4">
        <div className="flex items-start gap-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-black/45 border-white/10'
            }`}
          >
            <Icon3D name={step.icon} size={30} active />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="app-guide-title" className="text-base font-extrabold tracking-wide">
                {step.title}
              </h3>
              <span
                className="text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full border uppercase"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--th-accent) 14%, transparent)',
                  borderColor: 'color-mix(in srgb, var(--th-accent) 40%, transparent)',
                  color: isLight ? 'var(--accent-text, var(--th-accent))' : 'var(--th-accent)'
                }}
              >
                {step.badge}
              </span>
            </div>
            <p
              id="app-guide-summary"
              className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}
            >
              {step.summary}
            </p>
          </div>
        </div>

        <ul
          className={`space-y-2 rounded-xl p-4 border text-xs ${
            isLight
              ? 'bg-slate-50 border-slate-200 text-slate-700'
              : 'bg-black/35 border-white/[0.08] text-slate-200'
          }`}
        >
          {step.highlights.map((line, i) => (
            <li key={i} className="flex items-start gap-2.5 leading-snug">
              <CheckCircle2
                className="w-3.5 h-3.5 mt-0.5 shrink-0"
                style={{ color: 'var(--th-accent)' }}
                aria-hidden="true"
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>

        {/* Step Progress Dots */}
        <div className="flex items-center justify-center gap-1.5 pt-1" role="tablist" aria-label="Walkthrough steps">
          {GUIDE_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={idx === stepIndex}
              aria-label={`Step ${idx + 1}: ${s.title}`}
              onClick={() => setStepIndex(idx)}
              className="h-1.5 rounded-full transition-all cursor-pointer"
              style={{
                width: idx === stepIndex ? '1.5rem' : '0.45rem',
                backgroundColor:
                  idx === stepIndex
                    ? 'var(--th-accent)'
                    : isLight
                      ? 'rgba(15,23,42,0.18)'
                      : 'rgba(255,255,255,0.2)'
              }}
            />
          ))}
        </div>
      </div>

      {/* Footer Controls */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t ${
          isLight ? 'border-slate-200 bg-slate-50/90' : 'border-white/10 bg-black/35'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrev}
            disabled={isFirst}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isLight
                ? 'border-slate-300 text-slate-700 hover:bg-slate-200'
                : 'border-white/15 text-slate-200 hover:bg-white/10'
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          {step.target && (
            <button
              type="button"
              onClick={handleJump}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                isLight
                  ? 'border-slate-300 text-slate-800 bg-white hover:bg-slate-100'
                  : 'border-white/20 text-white bg-white/[0.06] hover:bg-white/[0.12]'
              }`}
            >
              <span>{step.target.label}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleNext}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-mono font-extrabold uppercase tracking-wider text-white transition cursor-pointer chrono-btn"
        >
          <span>{isLast ? 'Finish' : 'Next'}</span>
          {!isLast && <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
        </button>
      </div>
    </dialog>
  );
}
