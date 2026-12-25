import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Minus,
  Square,
  X,
  Terminal,
  Power,
  Monitor,
  ArrowUpCircle,
  ArrowDownToLine,
  Lightbulb,
  Settings,
  ChevronRight,
  RefreshCw
} from 'lucide-react';

import { useTheme } from '../context/ThemeContext';
import { getThemeSignature } from '../themes/themeSignatures.mjs';
import Icon3D from './Icon3D';
import ThemeSignatureEmblem from './ThemeSignatureEmblem';

const VISUAL_MODE_OPTIONS = [
  { id: 'full_3d', label: 'Full 3D' },
  { id: 'lite', label: 'Lite' },
  { id: 'reduced_motion', label: 'Reduced' }
];

const MOTION_MODE_OPTIONS = [
  { id: 'animated', label: 'Animated' },
  { id: 'static', label: 'Static' }
];

function SettingSwitch({ label, description, checked, onChange, isLight }) {
  return (
    <label
      className={`flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-xl cursor-pointer transition-colors ${
        isLight ? 'hover:bg-slate-100/80' : 'hover:bg-white/[0.04]'
      }`}
    >
      <span className="min-w-0">
        <span className={`block text-[12.5px] font-medium leading-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
          {label}
        </span>
        {description && (
          <span className={`block text-[11px] leading-snug mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            {description}
          </span>
        )}
      </span>
      <span className="relative inline-flex items-center shrink-0">
        <input
          type="checkbox"
          checked={Boolean(checked)}
          onChange={(e) => onChange(e.target.checked)}
          className="sr-only peer"
        />
        <span
          className={`w-9 h-[20px] rounded-full transition-colors duration-200 flex items-center px-[2px] border peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--th-accent)]/60 ${
            checked
              ? 'border-transparent'
              : isLight
                ? 'bg-slate-200 border-slate-300'
                : 'bg-white/[0.08] border-white/15'
          }`}
          style={checked ? { backgroundColor: 'var(--th-accent)' } : undefined}
        >
          <span
            className={`w-4 h-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.28)] transition-transform duration-200 ${
              checked ? 'translate-x-[14px]' : 'translate-x-0'
            }`}
          />
        </span>
      </span>
    </label>
  );
}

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
  onOpenFirstRunWizard,
  availableUpdate = null,
  onOpenUpdateModal,
  onCheckUpdates,
  onOneClickUpdate,
  isCheckingUpdates = false,
  isOneClickUpdating = false,
  updateProgress = null
}) {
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
  const isLight = Boolean(theme?.isLight);
  const themeSig = getThemeSignature(themeId);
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
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setIsSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isSettingsOpen]);

  const handleMinimize = () => window.electronAPI?.minimizeWindow?.();
  const handleMaximize = () => window.electronAPI?.maximizeWindow?.();
  const handleClose = () => window.electronAPI?.closeWindow?.();

  const rawVersion = String(appVersion || fetchedVersion || '').trim();
  const versionBadgeText = rawVersion
    ? `v${rawVersion.replace(/^v/i, '')}`
    : '';
  const visualStatusText = visualSleep
    ? 'Sleeping · 0% GPU'
    : prefersReducedMotion
      ? 'OS reduced motion'
      : effectiveVisualMode === 'full_3d'
        ? 'Full GPU stage'
        : effectiveVisualMode === 'lite'
          ? 'Balanced load'
          : 'Minimal effects';
  const motionStatusText = visualSleep
    ? 'Auto-paused'
    : effectiveThemeMotion === 'animated'
      ? 'Ambient kinetic'
      : 'Static glow';

  const dividerCls = isLight ? 'border-slate-200/90' : 'border-white/[0.08]';
  const sectionLabelCls = `text-[11px] font-semibold tracking-[0.04em] ${isLight ? 'text-slate-500' : 'text-slate-400'}`;
  const rowHoverCls = isLight ? 'hover:bg-slate-100/90' : 'hover:bg-white/[0.05]';
  const segTrackCls = isLight
    ? 'bg-slate-100 border border-slate-200/90'
    : 'bg-black/35 border border-white/[0.08]';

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

      {/* Clean Streamlined Right Bar: Command Palette + Guide + Theme Icon + Settings Gear + Window Controls */}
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

        {/* Permanent App Guide / Walkthrough Bulb Icon — always accessible & skippable */}
        {onOpenGuide && (
          <button
            type="button"
            onClick={onOpenGuide}
            data-testid="header-guide-bulb"
            aria-label="Open App Guide & Walkthrough"
            aria-haspopup="dialog"
            title="App Guide & Walkthrough"
            className={`group w-8 h-8 flex items-center justify-center rounded-full border transition-all duration-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
              isLight
                ? 'bg-amber-50 border-amber-400/60 text-amber-600 hover:bg-amber-100 hover:border-amber-500 shadow-[0_1px_4px_rgba(245,158,11,0.18)]'
                : 'bg-amber-400/[0.11] border-amber-300/35 text-amber-300 hover:bg-amber-400/20 hover:border-amber-300/65 hover:text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.14)] hover:shadow-[0_0_16px_rgba(251,191,36,0.28)]'
            }`}
          >
            <Lightbulb
              className="w-[17px] h-[17px] transition-transform duration-200 group-hover:scale-110"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </button>
        )}

        {/* Icon-Only Theme Studio Trigger */}
        {onOpenThemePicker && (
          <button
            type="button"
            onClick={onOpenThemePicker}
            aria-label={`Open Theme Studio (Current: ${theme?.name || 'Forged Carbon'})`}
            title={`Theme Studio — ${theme?.name || 'Forged Carbon'} (${themeSig.motifTitle})`}
            className="w-8 h-8 flex items-center justify-center rounded-full chrono-btn-subtle border transition-all duration-200 cursor-pointer shrink-0 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]/60"
            style={{ borderColor: `${theme?.accentHex || '#ff5500'}55` }}
          >
            <ThemeSignatureEmblem themeId={themeId} size={18} />
          </button>
        )}

        {/* Unified App Settings Gear Control Center */}
        <div className="relative" ref={settingsRef}>
          <button
            type="button"
            onClick={() => setIsSettingsOpen((v) => !v)}
            aria-expanded={isSettingsOpen}
            aria-controls="app-settings-popover"
            aria-label="Open Settings"
            title={isAdmin ? 'Settings' : 'Settings (Standard user — click to restart as Administrator)'}
            className={`relative w-8 h-8 flex items-center justify-center rounded-full border transition-all duration-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]/60 ${
              isSettingsOpen
                ? 'border-[var(--th-accent)] text-white shadow-[0_0_16px_color-mix(in_srgb,var(--th-accent)_32%,transparent)]'
                : isLight
                  ? 'bg-white/90 border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                  : 'chrono-btn-subtle text-slate-200 hover:text-white'
            }`}
            style={
              isSettingsOpen
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--th-accent) 20%, transparent)',
                    color: isLight ? 'var(--accent-text, var(--th-accent))' : '#ffffff'
                  }
                : undefined
            }
          >
            <Settings
              className={`w-[17px] h-[17px] transition-transform duration-300 ${isSettingsOpen ? 'rotate-90' : ''}`}
              strokeWidth={1.9}
              aria-hidden="true"
            />
            {!isAdmin && (
              <span
                className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ${
                  isLight ? 'ring-white' : 'ring-[#0a0f18]'
                }`}
              />
            )}
          </button>

          {isSettingsOpen && (
            <div
              id="app-settings-popover"
              role="dialog"
              aria-label="Settings"
              className={`absolute right-0 mt-2.5 w-[23.5rem] max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-4.75rem)] overflow-y-auto rounded-2xl border z-50 font-sans backdrop-blur-xl transition-all ${
                isLight
                  ? 'bg-white/[0.97] border-slate-200/95 text-slate-900 shadow-[0_24px_60px_rgba(15,23,42,0.18),0_2px_10px_rgba(15,23,42,0.06)]'
                  : 'bg-[#0b1019]/[0.96] border-white/[0.12] text-slate-100 shadow-[0_26px_70px_rgba(0,0,0,0.68),0_0_0_1px_rgba(255,255,255,0.03)_inset]'
              }`}
            >
              {/* Popover Header */}
              <div className={`px-5 pt-4 pb-3.5 flex items-center justify-between gap-3 border-b ${dividerCls}`}>
                <div className="min-w-0">
                  <div className={`text-[15px] font-semibold tracking-tight leading-tight ${isLight ? 'text-slate-950' : 'text-white'}`}>
                    Settings
                  </div>
                  <div className={`text-[11.5px] leading-tight mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {versionBadgeText ? `SkullNeel's PC Suite ${versionBadgeText}` : 'Preferences & system tray'}
                  </div>
                </div>
                {isAdmin ? (
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium shrink-0 ${
                      isLight ? 'text-emerald-700' : 'text-emerald-300'
                    }`}
                  >
                    <ShieldCheck className={`w-3.5 h-3.5 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} aria-hidden="true" />
                    <span>Admin</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onRestartAdmin}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                      isLight
                        ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                        : 'bg-amber-500/10 border-amber-400/35 text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Restart Admin</span>
                  </button>
                )}
              </div>

              <div className="px-5 py-4 space-y-5">
                {/* Appearance Section */}
                <section className="space-y-3">
                  <h3 className={sectionLabelCls}>Appearance</h3>

                  <button
                    type="button"
                    data-testid="open-theme-studio"
                    aria-label="Open Theme Studio"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onOpenThemePicker?.();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 -mx-2.5 rounded-xl transition cursor-pointer text-left ${rowHoverCls}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                          isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10'
                        }`}
                      >
                        <ThemeSignatureEmblem themeId={themeId} size={20} />
                      </span>
                      <div className="min-w-0">
                        <div className={`text-[13px] font-semibold truncate leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {theme?.name || 'Forged Carbon'}
                        </div>
                        <div className={`text-[11px] truncate leading-tight mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          {themeSig.motifTitle} · Browse themes
                        </div>
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} aria-hidden="true" />
                  </button>

                  {/* Visual Quality Segmented Control */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className={`font-medium ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                        Visual quality
                      </span>
                      <span className={`text-[11px] tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {visualStatusText}
                      </span>
                    </div>
                    <div
                      className={`grid grid-cols-3 gap-0.5 p-0.5 rounded-xl ${segTrackCls}`}
                      role="group"
                      aria-label="Visual quality mode"
                    >
                      {VISUAL_MODE_OPTIONS.map((opt) => {
                        const active = (traySettings.visualMode || visualMode) === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              selectVisualMode?.(opt.id);
                              onUpdateTraySetting?.({ visualMode: opt.id });
                            }}
                            className={`py-1.5 rounded-[10px] text-[11.5px] font-medium transition-all cursor-pointer ${
                              active
                                ? isLight
                                  ? 'bg-white text-slate-950 shadow-[0_1px_3px_rgba(15,23,42,0.12)] font-semibold'
                                  : 'bg-white/[0.14] text-white shadow-[0_1px_4px_rgba(0,0,0,0.35)] font-semibold'
                                : isLight
                                  ? 'text-slate-600 hover:text-slate-900'
                                  : 'text-slate-400 hover:text-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Theme Motion Segmented Control */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className={`font-medium ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                        Theme motion
                      </span>
                      <span className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {motionStatusText}
                      </span>
                    </div>
                    <div
                      className={`grid grid-cols-2 gap-0.5 p-0.5 rounded-xl ${segTrackCls}`}
                      role="group"
                      aria-label="Theme collector motion mode"
                    >
                      {MOTION_MODE_OPTIONS.map((opt) => {
                        const active = (traySettings.themeMotionMode || themeMotionMode) === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              selectThemeMotionMode?.(opt.id);
                              onUpdateTraySetting?.({ themeMotionMode: opt.id });
                            }}
                            className={`py-1.5 rounded-[10px] text-[11.5px] font-medium transition-all cursor-pointer ${
                              active
                                ? isLight
                                  ? 'bg-white text-slate-950 shadow-[0_1px_3px_rgba(15,23,42,0.12)] font-semibold'
                                  : 'bg-white/[0.14] text-white shadow-[0_1px_4px_rgba(0,0,0,0.35)] font-semibold'
                                : isLight
                                  ? 'text-slate-600 hover:text-slate-900'
                                  : 'text-slate-400 hover:text-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Behavior & Tray Section */}
                <section className={`pt-4 border-t ${dividerCls}`}>
                  <h3 className={`${sectionLabelCls} mb-1.5`}>Behavior &amp; Tray</h3>
                  <div className={`divide-y ${isLight ? 'divide-slate-100' : 'divide-white/[0.05]'}`}>
                    <SettingSwitch
                      label="Hide to tray on close"
                      checked={Boolean(traySettings.closeToTray)}
                      onChange={(v) => onUpdateTraySetting?.({ closeToTray: v })}
                      isLight={isLight}
                    />
                    <SettingSwitch
                      label="Launch on Windows startup"
                      checked={Boolean(traySettings.runAtStartup)}
                      onChange={(v) => onUpdateTraySetting?.({ runAtStartup: v })}
                      isLight={isLight}
                    />
                    <SettingSwitch
                      label="Start minimized in tray"
                      checked={Boolean(traySettings.startMinimized)}
                      onChange={(v) => onUpdateTraySetting?.({ startMinimized: v })}
                      isLight={isLight}
                    />
                    <SettingSwitch
                      label="Hibernate after 60s in tray"
                      description="Frees UI memory; HUD & tray stay live"
                      checked={Boolean(traySettings.hibernateWindowInTray)}
                      onChange={(v) => onUpdateTraySetting?.({ hibernateWindowInTray: v })}
                      isLight={isLight}
                    />
                  </div>
                </section>

                {/* Overlays & Updates Section */}
                <section className={`pt-4 border-t space-y-1 ${dividerCls}`}>
                  <h3 className={`${sectionLabelCls} mb-2`}>Overlays &amp; Updates</h3>

                  {onOpenHudStudio && (
                    <button
                      type="button"
                      data-testid="open-hud-studio"
                      onClick={() => {
                        setIsSettingsOpen(false);
                        onOpenHudStudio();
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 -mx-2.5 rounded-xl transition cursor-pointer text-left ${rowHoverCls}`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                            isLight ? 'bg-teal-50 border-teal-200 text-teal-700' : 'bg-teal-400/10 border-teal-300/20 text-teal-300'
                          }`}
                        >
                          <Monitor className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className={`block text-[12.5px] font-semibold leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                            In-Game HUD Studio
                          </span>
                          <span className={`block text-[11px] leading-tight mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            Toggle anytime with Alt+Shift+P
                          </span>
                        </span>
                      </span>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onOpenUpdateModal?.();
                      onCheckUpdates?.();
                    }}
                    disabled={isCheckingUpdates}
                    className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 -mx-2.5 rounded-xl transition cursor-pointer text-left disabled:opacity-60 ${rowHoverCls}`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                          availableUpdate?.version
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : isLight
                              ? 'bg-slate-50 border-slate-200 text-slate-600'
                              : 'bg-white/[0.04] border-white/10 text-slate-300'
                        }`}
                      >
                        {isCheckingUpdates ? (
                          <RefreshCw className="w-4 h-4 animate-spin" strokeWidth={1.85} aria-hidden="true" />
                        ) : (
                          <ArrowUpCircle className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className={`block text-[12.5px] font-semibold leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {isCheckingUpdates ? 'Checking for updates...' : 'Suite Updates'}
                        </span>
                        <span
                          className={`block text-[11px] leading-tight mt-0.5 ${
                            availableUpdate?.version
                              ? isLight
                                ? 'text-emerald-700 font-medium'
                                : 'text-emerald-300 font-medium'
                              : isLight
                                ? 'text-slate-500'
                                : 'text-slate-400'
                          }`}
                        >
                          {availableUpdate?.version
                            ? `v${availableUpdate.version} ready to install`
                            : 'Stable release channel'}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} aria-hidden="true" />
                  </button>

                  <div className="pt-0.5">
                    <SettingSwitch
                      label="Weekly update check"
                      description="Notify only — never installs automatically"
                      checked={traySettings.autoCheckUpdatesWeekly !== false}
                      onChange={(v) => onUpdateTraySetting?.({ autoCheckUpdatesWeekly: v })}
                      isLight={isLight}
                    />
                  </div>
                </section>
              </div>

              {/* Footer Quick Utilities */}
              <div
                className={`px-4 py-3 border-t flex items-center justify-between gap-2 ${dividerCls} ${
                  isLight ? 'bg-slate-50/90' : 'bg-black/25'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onToggleLogs?.();
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium transition cursor-pointer border ${
                      isLogOpen
                        ? isLight
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white/[0.14] text-white border-white/25'
                        : isLight
                          ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Console</span>
                  </button>

                  {onOpenFirstRunWizard && (
                    <button
                      type="button"
                      data-testid="header-open-rig-wizard"
                      onClick={() => {
                        setIsSettingsOpen(false);
                        onOpenFirstRunWizard();
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium transition cursor-pointer border ${
                        isLight
                          ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      <span>Wizard</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      onHideToTray?.();
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium transition cursor-pointer border ${
                      isLight
                        ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tray</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onQuitApp?.()}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium transition cursor-pointer ${
                    isLight
                      ? 'text-rose-600 hover:bg-rose-50 hover:text-rose-700'
                      : 'text-rose-300/90 hover:bg-rose-500/15 hover:text-rose-200'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Quit</span>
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
