import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Minus,
  Square,
  X,
  Terminal,
  RefreshCw,
  Zap,
  Check,
  Power,
  Monitor,
  ArrowUpCircle,
  ArrowDownToLine,
  Lightbulb
} from 'lucide-react';

import { useActionModal } from '../context/ActionModalContext';
import { useTheme } from '../context/ThemeContext';
import { getThemeSignature } from '../themes/themeSignatures.mjs';
import Icon3D from './Icon3D';
import ThemeSignatureEmblem from './ThemeSignatureEmblem';

const VISUAL_MODE_OPTIONS = [
  { id: 'full_3d', label: 'Full 3D' },
  { id: 'lite', label: 'Lite' },
  { id: 'reduced_motion', label: 'Reduced' }
];

export default React.memo(function Header({
  appVersion = '',
  isAdmin,
  onRestartAdmin,
  sysStats,
  isLogOpen,
  onToggleLogs,
  onRefreshStats,
  onLog,
  traySettings = {
    closeToTray: true,
    runAtStartup: false,
    startMinimized: false,
    visualMode: 'full_3d',
    hibernateWindowInTray: false
  },
  onUpdateTraySetting,
  onHideToTray,
  onQuitApp,
  onOpenThemePicker,
  onOpenCommandPalette,
  onOpenGuide,
  onOpenHudStudio,
  availableUpdate = null,
  onOpenUpdateModal,
  onCheckUpdates,
  onOneClickUpdate,
  isCheckingUpdates = false,
  isOneClickUpdating = false,
  updateProgress = null
}) {
  const { showToast } = useActionModal();
  const {
    theme,
    themeId,
    visualMode,
    effectiveVisualMode,
    themeMotionMode,
    effectiveThemeMotion,
    prefersReducedMotion,
    visualSleep,
    selectVisualMode,
    selectThemeMotionMode
  } = useTheme();
  const themeSig = getThemeSignature(themeId);
  const [isFlushingRam, setIsFlushingRam] = useState(false);
  const [flushSuccess, setFlushSuccess] = useState(false);
  const [freedNotice, setFreedNotice] = useState(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [fetchedVersion, setFetchedVersion] = useState('');
  const settingsRef = useRef(null);

  useEffect(() => {
    if (appVersion) return;
    let active = true;
    window.electronAPI?.getAppVersion?.().then((v) => {
      if (active && typeof v === 'string' && v.trim()) {
        setFetchedVersion(v.trim());
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [appVersion]);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const handleOutside = (e) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target)) {
        setIsSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isSettingsOpen]);

  const handleMinimize = () => window.electronAPI?.minimizeWindow?.();
  const handleMaximize = () => window.electronAPI?.maximizeWindow?.();
  const handleClose = () => window.electronAPI?.closeWindow?.();

  const handleFlushRam = async () => {
    if (isFlushingRam) return;
    setIsFlushingRam(true);
    try {
      const res = await window.electronAPI?.flushRamWorkingSet?.();
      if (res && res.success) {
        const freedMsg = res.freedBytes > 0 ? `-${res.freedFormatted}` : 'Trimmed';
        setFreedNotice(freedMsg);
        setFlushSuccess(true);
        setTimeout(() => {
          setFlushSuccess(false);
          setFreedNotice(null);
        }, 3000);

        const msg = `Memory trimmed cleanly! Reclaimed ${res.freedFormatted || 'idle cached'} RAM. Available: ${res.newFreeGB || sysStats?.freeMemGB || ''} GB.`;
        showToast?.({ title: 'RAM Working Set Trimmed', message: msg, type: 'success', statusLabel: 'COMPLETED' });
        if (onLog) {
          onLog({ title: 'Kernel RAM Working Set Flush', type: 'success', message: msg });
        }
        if (onRefreshStats) onRefreshStats();
      } else {
        const err = res?.error || 'Windows Memory Manager did not release additional pages.';
        showToast?.({ title: 'RAM Trim Notice', message: err, type: 'warning', statusLabel: 'NOTICE' });
        if (onRefreshStats) onRefreshStats();
      }
    } catch (e) {
      showToast?.({ title: 'RAM Flush Failed', message: e.message, type: 'error', statusLabel: 'FAILED' });
      if (onLog) {
        onLog({ title: 'RAM Flush Failed', type: 'error', message: e.message });
      }
    } finally {
      setIsFlushingRam(false);
    }
  };

  const ramPercent = sysStats?.memUsagePercent || 0;
  const rawVersion = String(appVersion || fetchedVersion || '').trim();
  const versionBadgeText = rawVersion
    ? `v${rawVersion.replace(/^v/i, '')}`
    : '';

  return (
    <header
      className="h-14 sn-app-header flex items-center justify-between px-4 select-none z-50 shadow-[0_8px_32px_rgba(0,0,0,0.6)] relative shrink-0"
      style={{ WebkitAppRegion: 'drag' }}
    >
      {/* Top micro specular hairline */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />

      {/* Brand & Emblem (Always Preserved) */}
      <div className="flex items-center space-x-3" style={{ WebkitAppRegion: 'no-drag' }}>
        <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden shadow-[0_4px_14px_rgba(0,0,0,0.85),0_0_16px_rgba(255,85,0,0.2)]">
          <img
            src="./logo.png"
            alt="SkullNeel's PC Suite Emblem"
            className="w-9 h-9 object-contain select-none pointer-events-none"
          />
        </div>
        <div className="flex items-center space-x-2.5">
          <span className="font-extrabold text-white text-sm tracking-[0.16em] uppercase font-sans">
            SKULLNEEL'S PC SUITE
          </span>
          {versionBadgeText && (
            <span className="chrono-badge bg-[#ff5500]/15 text-[#ff6e26] border border-[#ff5500]/45 rounded-full px-2.5">
              {versionBadgeText}
            </span>
          )}
          {availableUpdate?.version && (
            <button
              type="button"
              onClick={() => onOneClickUpdate?.()}
              disabled={isOneClickUpdating}
              aria-label={`Update v${availableUpdate.version} available — Click to download & install`}
              title={`Update v${availableUpdate.version} available — Click to download & install`}
              className="flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-emerald-950/80 hover:bg-emerald-900/85 border border-emerald-500/60 text-emerald-300 text-[10.5px] font-mono font-bold transition cursor-pointer disabled:opacity-75 shadow-[0_0_12px_rgba(16,185,129,0.22)]"
            >
              <ArrowUpCircle className={`w-3.5 h-3.5 text-emerald-400 ${isOneClickUpdating ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span>
                {isOneClickUpdating
                  ? (updateProgress?.phase === 'verifying'
                      ? 'Verifying...'
                      : updateProgress?.phase === 'installing'
                      ? 'Installing...'
                      : updateProgress?.phase === 'checking'
                      ? 'Checking...'
                      : `${updateProgress?.percent || 0}%`)
                  : `↑ v${availableUpdate.version}`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Uncluttered Right Bar: Command Palette + Telemetry + Quick Trim + Settings Gear + Window Controls */}
      <div className="flex items-center space-x-2 text-xs" style={{ WebkitAppRegion: 'no-drag' }}>
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Open Command Palette (Ctrl+K)"
            title="Command Palette (Ctrl+K)"
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-full chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer"
          >
            <Icon3D name="semantic_match" size={14} active />
            <span className="hidden lg:inline text-[10.5px] font-mono font-bold">Palette</span>
            <kbd className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/50 border border-white/15 text-slate-300">
              Ctrl+K
            </kbd>
          </button>
        )}

        {sysStats && (
          <div className="hidden md:flex items-center space-x-2">
            <div className="flex items-center space-x-2 chrono-well px-3 py-1.5 rounded-full">
              <Icon3D name="ram" size={16} />

              <div className="flex items-center space-x-1.5 font-mono leading-none">
                <span className="text-[10px] text-slate-400 font-bold">RAM</span>
                <span className="text-xs font-bold text-white">
                  {sysStats.usedMemGB}<span className="text-slate-500 font-normal">/{sysStats.totalMemGB}G</span>
                </span>
                <span className="text-[10px] font-bold text-[#ff661a]">{ramPercent}%</span>
              </div>

              <button
                type="button"
                onClick={onRefreshStats}
                aria-label="Refresh hardware telemetry"
                title="Refresh hardware telemetry"
                className="hover:text-[#ff661a] text-slate-500 transition cursor-pointer p-0.5"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            <button
              onClick={handleFlushRam}
              disabled={isFlushingRam}
              title="Force Windows Memory Manager to trim idle working sets"
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold tracking-wider uppercase transition cursor-pointer ${
                flushSuccess
                  ? 'bg-emerald-950/90 border border-emerald-500 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                  : 'chrono-btn'
              }`}
            >
              {flushSuccess ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Zap className={`w-3.5 h-3.5 ${isFlushingRam ? 'animate-bounce' : ''}`} />
              )}
              <span className="font-mono">
                {isFlushingRam ? 'TRIMMING...' : flushSuccess ? (freedNotice || 'TRIMMED') : 'TRIM RAM'}
              </span>
            </button>
          </div>
        )}

        {/* Permanent App Guide / Walkthrough Bulb Icon — always accessible & skippable */}
        {onOpenGuide && (
          <button
            type="button"
            onClick={onOpenGuide}
            data-testid="header-guide-bulb"
            aria-label="Open App Guide & Walkthrough"
            aria-haspopup="dialog"
            title="App Guide & Walkthrough (available anytime)"
            className="w-8 h-8 flex items-center justify-center rounded-full chrono-btn-subtle border border-amber-400/30 text-amber-300 hover:text-amber-200 hover:border-amber-300/60 transition cursor-pointer shrink-0"
          >
            <Lightbulb className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        {/* Active Theme Iconic World Crest — One-Click Theme Studio Trigger */}
        {onOpenThemePicker && (
          <button
            type="button"
            onClick={onOpenThemePicker}
            aria-label={`Open Theme Studio (Current: ${theme?.name || 'Forged Carbon'})`}
            title={`Theme Studio — ${theme?.name || 'Forged Carbon'} (${themeSig.motifTitle})`}
            className="h-8 px-2.5 flex items-center space-x-1.5 rounded-full chrono-btn-subtle border transition cursor-pointer hover:scale-[1.03]"
            style={{ borderColor: `${theme?.accentHex || '#ff5500'}55` }}
          >
            <ThemeSignatureEmblem themeId={themeId} size={18} />
            <span className="hidden xl:inline text-[10px] font-mono font-extrabold tracking-wider uppercase text-slate-200 max-w-[168px] truncate">
              {themeSig.signatureLabel}
            </span>
          </button>
        )}

        {/* Unified App Settings Gear Control Center */}
        <div className="relative" ref={settingsRef}>
          <button
            type="button"
            onClick={() => setIsSettingsOpen(v => !v)}
            aria-expanded={isSettingsOpen}
            aria-controls="app-settings-popover"
            aria-label="Open App Settings"
            title="App Settings (Themes, Overlay Font Size, HUDs, System Tray, Startup & Diagnostics)"
            className={`relative w-8 h-8 flex items-center justify-center rounded-full border transition cursor-pointer ${
              isSettingsOpen
                ? 'bg-[#ff5500]/20 border-[#ff5500]/75 text-[#ff7029] shadow-[0_0_14px_rgba(255,85,0,0.3)]'
                : 'chrono-btn-subtle text-slate-200 hover:text-white'
            }`}
          >
            <Icon3D name="settings" size={16} active={isSettingsOpen} className={`transition-transform duration-300 ${isSettingsOpen ? 'rotate-45' : ''}`} />
            {!isAdmin && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>

          {isSettingsOpen && (
            <div
              id="app-settings-popover"
              className="absolute right-0 mt-2.5 w-[25.5rem] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5rem)] overflow-y-auto chrono-popover rounded-2xl p-4 space-y-3.5 z-50 font-sans"
            >
              {/* Popover Title + Privilege Pill */}
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center space-x-2">
                  <Icon3D name="settings" size={18} active />
                  <span className="text-[11px] font-extrabold text-white uppercase tracking-wider">
                    App &amp; Telemetry Settings
                  </span>
                </div>
                {isAdmin ? (
                  <span className="inline-flex items-center space-x-1 text-[9px] font-mono font-bold text-emerald-300 bg-emerald-950/75 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                    <ShieldCheck className="w-2.5 h-2.5 text-emerald-400" />
                    <span>ELEVATED</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onRestartAdmin}
                    className="inline-flex items-center space-x-1 text-[9px] font-mono font-bold text-amber-300 bg-amber-950/75 border border-amber-500/45 px-2 py-0.5 rounded-full hover:bg-amber-900/80 cursor-pointer"
                  >
                    <ShieldAlert className="w-2.5 h-2.5 text-amber-400" />
                    <span>RESTART ADMIN</span>
                  </button>
                )}
              </div>

              {/* UI Theme Switcher */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  Appearance & Icons
                </div>
                <button
                  type="button"
                  data-testid="open-theme-studio"
                  aria-label="Open Theme Studio"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    onOpenThemePicker?.();
                  }}
                  className="w-full chrono-well hover:border-[#ff5500]/60 px-3 py-2 rounded-xl flex items-center justify-between transition cursor-pointer border border-white/10"
                >
                  <div className="flex items-center space-x-2 min-w-0">
                    <ThemeSignatureEmblem themeId={themeId} size={18} className="shrink-0" />
                    <div className="min-w-0 text-left">
                      <div className="text-[11px] font-bold text-white truncate leading-tight">
                        {theme?.name || 'Forged Carbon'}
                      </div>
                      <div className="text-[9px] font-mono text-slate-400 truncate leading-tight">
                        {themeSig.motifTitle}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-[#ff7029] font-bold shrink-0 ml-2">
                    STUDIO
                  </span>
                </button>

                {/* 3D Visual Engine Mode */}
                <div className="bg-black/35 border border-white/10 rounded-xl p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-300 font-bold uppercase tracking-wider">
                      3D Visual Stage Mode
                    </span>
                    <span className="text-[9px] text-cyan-300 font-bold uppercase">
                      {visualSleep ? 'SLEEP (0% GPU)' : (prefersReducedMotion ? 'OS REDUCED' : effectiveVisualMode.replace('_', ' '))}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-black/45 p-1 rounded-lg border border-white/10" role="group" aria-label="3D visual engine mode">
                    {VISUAL_MODE_OPTIONS.map((opt) => {
                      const active = (traySettings.visualMode || visualMode) === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            selectVisualMode?.(opt.id);
                            onUpdateTraySetting?.({ visualMode: opt.id });
                          }}
                          className={`py-1 rounded-md text-[10px] font-mono font-bold transition cursor-pointer ${
                            active
                              ? 'chrono-btn'
                              : 'text-slate-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Theme Collector Motion: Animated A1 vs Static S1 */}
                <div className="bg-black/35 border border-white/10 rounded-xl p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-300 font-bold uppercase tracking-wider">
                      Theme Motion Style
                    </span>
                    <span className="text-[9px] text-emerald-300 font-bold uppercase">
                      {visualSleep ? 'AUTO-FROZEN' : (effectiveThemeMotion === 'animated' ? 'A1 KINETIC' : 'S1 GLOW ONLY')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 bg-black/45 p-1 rounded-lg border border-white/10" role="group" aria-label="Theme collector motion mode">
                    {[
                      { id: 'animated', label: 'Animated (A1)' },
                      { id: 'static', label: 'Static (S1)' }
                    ].map((opt) => {
                      const active = (traySettings.themeMotionMode || themeMotionMode) === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            selectThemeMotionMode?.(opt.id);
                            onUpdateTraySetting?.({ themeMotionMode: opt.id });
                          }}
                          className={`py-1 rounded-md text-[10px] font-mono font-bold transition cursor-pointer ${
                            active
                              ? 'chrono-btn'
                              : 'text-slate-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Window, System Tray & HUD Studio Shortcut */}
              <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                {onOpenHudStudio && (
                  <button
                    type="button"
                    data-testid="open-hud-studio"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onOpenHudStudio();
                    }}
                    className="w-full chrono-well hover:border-[#ff5500]/60 px-3 py-2 rounded-xl flex items-center justify-between transition cursor-pointer border border-white/10"
                  >
                    <span className="flex items-center gap-2 text-[11px] font-bold text-white">
                      <Monitor className="w-3.5 h-3.5 text-[#22f3c4]" />
                      <span>In-Game HUD &amp; Overlay Studio</span>
                    </span>
                    <span className="text-[10px] font-mono text-[#ff7029] font-bold">
                      GAMING HUB →
                    </span>
                  </button>
                )}

                <label className="flex items-center justify-between cursor-pointer hover:bg-white/[0.04] px-2 py-1.5 rounded-xl transition">
                  <span className="text-slate-200 text-[11px] font-medium">Close [X] hides to System Tray</span>
                  <span className="relative inline-flex items-center shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(traySettings.closeToTray)}
                      onChange={(e) => onUpdateTraySetting?.({ closeToTray: e.target.checked })}
                      className="sr-only"
                    />
                    <span
                      className={`w-9 h-5 rounded-full border transition-colors flex items-center px-0.5 ${
                        traySettings.closeToTray
                          ? 'bg-[var(--th-accent)] border-[var(--th-accent)]'
                          : 'bg-black/45 border-white/15'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                          traySettings.closeToTray ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </span>
                </label>

                <label className="flex items-center justify-between cursor-pointer hover:bg-white/[0.04] px-2 py-1.5 rounded-xl transition">
                  <span className="text-slate-200 text-[11px] font-medium">Launch on Windows Startup</span>
                  <span className="relative inline-flex items-center shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(traySettings.runAtStartup)}
                      onChange={(e) => onUpdateTraySetting?.({ runAtStartup: e.target.checked })}
                      className="sr-only"
                    />
                    <span
                      className={`w-9 h-5 rounded-full border transition-colors flex items-center px-0.5 ${
                        traySettings.runAtStartup
                          ? 'bg-[var(--th-accent)] border-[var(--th-accent)]'
                          : 'bg-black/45 border-white/15'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                          traySettings.runAtStartup ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </span>
                </label>

                <label className="flex items-center justify-between cursor-pointer hover:bg-white/[0.04] px-2 py-1.5 rounded-xl transition">
                  <span className="text-slate-200 text-[11px] font-medium">Start minimized in Tray</span>
                  <span className="relative inline-flex items-center shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(traySettings.startMinimized)}
                      onChange={(e) => onUpdateTraySetting?.({ startMinimized: e.target.checked })}
                      className="sr-only"
                    />
                    <span
                      className={`w-9 h-5 rounded-full border transition-colors flex items-center px-0.5 ${
                        traySettings.startMinimized
                          ? 'bg-[var(--th-accent)] border-[var(--th-accent)]'
                          : 'bg-black/45 border-white/15'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                          traySettings.startMinimized ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </span>
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer hover:bg-white/[0.04] px-2 py-1.5 rounded-xl transition">
                  <div className="min-w-0">
                    <div className="text-slate-200 text-[11px] font-medium">Hibernate window after 60s in Tray</div>
                    <div className="text-[9px] font-mono text-slate-400">Destroys hidden window to minimize RAM; tray &amp; HUDs stay active</div>
                  </div>
                  <span className="relative inline-flex items-center shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(traySettings.hibernateWindowInTray)}
                      onChange={(e) => onUpdateTraySetting?.({ hibernateWindowInTray: e.target.checked })}
                      className="sr-only"
                    />
                    <span
                      className={`w-9 h-5 rounded-full border transition-colors flex items-center px-0.5 ${
                        traySettings.hibernateWindowInTray
                          ? 'bg-[var(--th-accent)] border-[var(--th-accent)]'
                          : 'bg-black/45 border-white/15'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                          traySettings.hibernateWindowInTray ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </span>
                </label>
              </div>

              {/* App Updates (Stable-Only) */}
              <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  <span>Suite Updates (Stable-Only)</span>
                  {availableUpdate?.version && (
                    <span className="text-emerald-300">v{availableUpdate.version} Ready</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onOpenUpdateModal?.();
                      onCheckUpdates?.();
                    }}
                    disabled={isCheckingUpdates}
                    className="flex-1 chrono-well hover:border-[#ff5500]/60 px-3 py-1.5 rounded-xl flex items-center justify-between transition cursor-pointer border border-white/10"
                  >
                    <span className="flex items-center gap-2 text-[11px] font-bold text-white">
                      <Icon3D name="suite_update" size={18} active={Boolean(availableUpdate?.version)} />
                      <span>{isCheckingUpdates ? 'Checking...' : 'Check Updates'}</span>
                    </span>
                    <span className="text-[10px] font-mono text-[#ff7029] font-bold">
                      {availableUpdate?.version ? `v${availableUpdate.version}` : 'VIEW'}
                    </span>
                  </button>
                </div>
                <label className="flex items-center justify-between cursor-pointer hover:bg-white/[0.04] px-2 py-1 rounded-xl transition">
                  <span className="text-slate-300 text-[10.5px] font-medium">Weekly update check (notify only)</span>
                  <input
                    type="checkbox"
                    checked={traySettings.autoCheckUpdatesWeekly !== false}
                    onChange={(e) => onUpdateTraySetting?.({ autoCheckUpdatesWeekly: e.target.checked })}
                    className="w-3.5 h-3.5 accent-[#ff5500] rounded cursor-pointer"
                  />
                </label>
              </div>

              {/* Footer Quick Utilities */}
              <div className="pt-2.5 border-t border-white/10 grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    onToggleLogs?.();
                  }}
                  className={`py-1.5 px-2 rounded-lg font-bold flex items-center justify-center space-x-1 cursor-pointer border ${
                    isLogOpen
                      ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-[#ff7029]'
                      : 'chrono-btn-subtle text-slate-300 hover:text-white'
                  }`}
                >
                  <Terminal className="w-3 h-3" />
                  <span>CONSOLE</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    onHideToTray?.();
                  }}
                  className="py-1.5 px-2 rounded-lg chrono-btn-subtle text-cyan-300 hover:text-white font-bold flex items-center justify-center space-x-1 cursor-pointer"
                >
                  <ArrowDownToLine className="w-3 h-3" />
                  <span>TRAY</span>
                </button>

                <button
                  type="button"
                  onClick={() => onQuitApp?.()}
                  className="py-1.5 px-2 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/45 text-rose-300 hover:text-white font-bold flex items-center justify-center space-x-1 transition cursor-pointer"
                >
                  <Power className="w-3 h-3" />
                  <span>QUIT</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Minimal Glass Window Controls */}
        <div className="flex items-center space-x-0.5 pl-1 border-l border-white/10">
          <button
            type="button"
            onClick={handleMinimize}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
            aria-label="Minimize to Taskbar"
            title="Minimize to Taskbar"
          >
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleMaximize}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
            aria-label="Maximize Window"
            title="Maximize"
          >
            <Square className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-rose-600/80 rounded-lg transition cursor-pointer"
            aria-label={traySettings.closeToTray ? 'Minimize to System Tray' : 'Quit Application'}
            title={traySettings.closeToTray ? 'Minimize to System Tray (Right-click tray icon to Quit)' : 'Quit Application'}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
});
