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
  Gauge,
  ArrowUpCircle,
  ArrowDownToLine
} from 'lucide-react';

import { useActionModal } from '../context/ActionModalContext';
import { useTheme } from '../context/ThemeContext';
import { getThemeSignature } from '../themes/themeSignatures.mjs';
import Icon3D from './Icon3D';
import ThemeSignatureEmblem from './ThemeSignatureEmblem';

const FONT_SIZE_OPTIONS = [
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
  { id: 'xlarge', label: 'X-Large' }
];

const VISUAL_MODE_OPTIONS = [
  { id: 'full_3d', label: 'Full 3D' },
  { id: 'lite', label: 'Lite' },
  { id: 'reduced_motion', label: 'Reduced' }
];

const CORNER_OPTIONS = [
  { id: 'top-left', short: 'TL', label: 'Top-Left' },
  { id: 'top-center', short: 'TC', label: 'Top-Center' },
  { id: 'top-right', short: 'TR', label: 'Top-Right' },
  { id: 'middle-left', short: 'ML', label: 'Middle-Left (Avoids Corners)' },
  { id: 'middle-right', short: 'MR', label: 'Middle-Right (Avoids Corners)' },
  { id: 'bottom-left', short: 'BL', label: 'Bottom-Left' },
  { id: 'bottom-center', short: 'BC', label: 'Bottom-Center' },
  { id: 'bottom-right', short: 'BR', label: 'Bottom-Right' }
];
const VALID_CORNER_IDS = CORNER_OPTIONS.map((c) => c.id);
const HUD_GRID_CELLS = [
  'top-left', 'top-center', 'top-right',
  'middle-left', '__game__', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right'
];

const HUD_LAYOUT_OPTIONS = [
  { id: 'horizontal', label: 'Horizontal' },
  { id: 'vertical', label: 'Vertical' },
  { id: 'side-stack', label: 'Side-Edge' }
];

const STATS_METRIC_CONTROLS = [
  { key: 'fps', label: 'FPS' },
  { key: 'fps1Low', label: '1% Low FPS' },
  { key: 'fps01Low', label: '0.1% Low FPS' },
  { key: 'frameTimeMs', label: 'Frame Time (ms)' },
  { key: 'sparkline', label: 'Sparkline Graph' },
  { key: 'microBars', label: 'CPU/GPU Micro-Bars' },
  { key: 'cpuUsage', label: 'CPU Usage (%)' },
  { key: 'cpuTemp', label: 'CPU Temp (°C)' },
  { key: 'gpuUsage', label: 'GPU Usage (%)' },
  { key: 'gpuTemp', label: 'GPU Temp (°C)' },
  { key: 'ram', label: 'RAM Usage (%)' },
  { key: 'gameProfile', label: 'Game Profile Badge' }
];

const NET_METRIC_CONTROLS = [
  { key: 'download', label: 'Download (↓)' },
  { key: 'upload', label: 'Upload (↑)' },
  { key: 'sessionTotal', label: 'Session Total' },
  { key: 'sparkline', label: 'Activity Sparkline' },
  { key: 'autoDimIdle', label: 'Auto-Dim Idle' },
  { key: 'ping', label: 'Live Ping (ms)' }
];

const VISUAL_ONLY_HUD_KEYS = new Set(['sparkline', 'microBars', 'autoDimIdle']);

const DEFAULT_STATS_METRICS = {
  fps: true,
  fps1Low: true,
  fps01Low: false,
  frameTimeMs: true,
  cpuUsage: true,
  cpuTemp: true,
  gpuUsage: true,
  gpuTemp: true,
  ram: true,
  gameProfile: true,
  sparkline: true,
  microBars: true
};

const DEFAULT_NET_METRICS = {
  download: true,
  upload: true,
  sessionTotal: true,
  sparkline: true,
  autoDimIdle: true,
  ping: false
};

function mapKeyEventToAccelerator(e) {
  const rawKey = e.key || '';
  if (['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(rawKey)) {
    return { pending: true };
  }
  if (!e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
    if (rawKey === 'Backspace' || rawKey === 'Delete') {
      return { accelerator: '' };
    }
    return { error: 'Bare modifierless keys are not allowed. Hold Alt, Ctrl, or Shift.' };
  }
  const mods = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');

  let keyToken = '';
  if (rawKey === ' ') keyToken = 'Space';
  else if (rawKey === '+') keyToken = 'Plus';
  else if (/^Arrow(Up|Down|Left|Right)$/i.test(rawKey)) keyToken = rawKey.replace(/^Arrow/i, '');
  else if (/^[a-z]$/i.test(rawKey) || /^F(?:[1-9]|1[0-9]|2[0-4])$/i.test(rawKey)) keyToken = rawKey.toUpperCase();
  else if (/^[0-9]$/.test(rawKey)) keyToken = rawKey;
  else if (['Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'Tab', 'Escape'].includes(rawKey)) keyToken = rawKey;
  else if (/^[,.\-\/\\[\];'`=]$/.test(rawKey)) keyToken = rawKey;
  else return { error: `Key "${rawKey}" is not supported as a global hotkey.` };

  return { accelerator: [...mods, keyToken].join('+') };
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
    showTraySpeedWidget: true,
    hudFontSize: 'medium',
    statsHudCorner: 'top-right',
    statsHudLayout: 'horizontal',
    netHudCorner: 'bottom-left',
    hudOpacity: 1.0,
    hudToggleHotkey: 'Alt+Shift+O',
    statsHudMetrics: DEFAULT_STATS_METRICS,
    netHudMetrics: DEFAULT_NET_METRICS,
    enablePerAppBandwidth: false,
    visualMode: 'full_3d',
    hibernateWindowInTray: false
  },
  onUpdateTraySetting,
  onHideToTray,
  onQuitApp,
  isOverlayEnabled = false,
  onToggleOverlay,
  isNetOverlayEnabled = true,
  onToggleNetOverlay,
  onOpenThemePicker,
  onOpenCommandPalette,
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
  const [hotkeyError, setHotkeyError] = useState('');
  const [fetchedVersion, setFetchedVersion] = useState('');
  const settingsRef = useRef(null);

  const [hwStats, setHwStats] = useState(null);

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

  // Only inspect ETW FPS advisory while Settings popover is open (zero idle Header re-renders)
  useEffect(() => {
    if (!isSettingsOpen) return;
    let active = true;
    window.electronAPI?.getHardwareStats?.().then((hw) => {
      if (active && hw) setHwStats(hw);
    }).catch(() => {});
    const unsub = window.electronAPI?.onHardwareStats?.((hw) => {
      if (!active || !hw) return;
      setHwStats((prev) => {
        if (prev && prev.fpsAdvisory === hw.fpsAdvisory) return prev;
        return hw;
      });
    });
    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
    };
  }, [isSettingsOpen]);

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
  const activeFontSize = ['medium', 'large', 'xlarge'].includes(traySettings.hudFontSize)
    ? traySettings.hudFontSize
    : 'medium';
  const activeStatsCorner = VALID_CORNER_IDS.includes(traySettings.statsHudCorner)
    ? traySettings.statsHudCorner
    : 'top-right';
  const activeStatsLayout = (traySettings.statsHudLayout === 'vertical' || traySettings.statsHudLayout === 'side-stack')
    ? traySettings.statsHudLayout
    : 'horizontal';
  const activeStatsOffsetX = Math.max(0, Math.min(320, Number(traySettings.statsHudOffsetX) || 0));
  const activeStatsOffsetY = Math.max(0, Math.min(320, Number(traySettings.statsHudOffsetY) || 0));
  const activeNetCorner = VALID_CORNER_IDS.includes(traySettings.netHudCorner)
    ? traySettings.netHudCorner
    : 'bottom-left';
  const activeNetOffsetX = Math.max(0, Math.min(320, Number(traySettings.netHudOffsetX) || 0));
  const activeNetOffsetY = Math.max(0, Math.min(320, Number(traySettings.netHudOffsetY) || 0));
  const activeOpacity = (typeof traySettings.hudOpacity === 'number' && Number.isFinite(traySettings.hudOpacity))
    ? Math.min(1, Math.max(0.4, traySettings.hudOpacity))
    : 1.0;
  const activeStatsMetrics = { ...DEFAULT_STATS_METRICS, ...(traySettings.statsHudMetrics || {}) };
  const activeNetMetrics = { ...DEFAULT_NET_METRICS, ...(traySettings.netHudMetrics || {}) };
  const statsMetricsRef = useRef(activeStatsMetrics);
  const netMetricsRef = useRef(activeNetMetrics);
  statsMetricsRef.current = activeStatsMetrics;
  netMetricsRef.current = activeNetMetrics;
  const anyStatsMetricTicked = Object.entries(activeStatsMetrics).some(([k, v]) => !VISUAL_ONLY_HUD_KEYS.has(k) && Boolean(v));
  const anyNetMetricTicked = Object.entries(activeNetMetrics).some(([k, v]) => !VISUAL_ONLY_HUD_KEYS.has(k) && Boolean(v));
  const activeHotkey = typeof traySettings.hudToggleHotkey === 'string' ? traySettings.hudToggleHotkey : 'Alt+Shift+O';

  const handleToggleStatsMetric = (key, checked) => {
    const nextStats = { ...statsMetricsRef.current, [key]: checked };
    statsMetricsRef.current = nextStats;
    onUpdateTraySetting?.({ statsHudMetrics: nextStats });
  };

  const handleToggleNetMetric = (key, checked) => {
    const nextNet = { ...netMetricsRef.current, [key]: checked };
    netMetricsRef.current = nextNet;
    onUpdateTraySetting?.({ netHudMetrics: nextNet });
  };

  const handleApplyHotkey = async (nextKey) => {
    setHotkeyError('');
    const res = await onUpdateTraySetting?.({ hudToggleHotkey: nextKey });
    if (res?.hotkeyError) {
      setHotkeyError(res.hotkeyError);
    }
  };

  const handleHotkeyKeyDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const mapped = mapKeyEventToAccelerator(e);
    if (mapped.pending) return;
    if (mapped.error) {
      setHotkeyError(mapped.error);
      return;
    }
    handleApplyHotkey(mapped.accelerator);
  };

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
                onClick={onRefreshStats}
                title="Refresh hardware telemetry"
                className="hover:text-[#ff661a] text-slate-500 transition cursor-pointer p-0.5"
              >
                <RefreshCw className="w-3 h-3" />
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

              {/* Overlay Font Size & Opacity */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  <span>Overlay Font Size</span>
                  <span className="text-[9px] text-slate-500 font-normal">FPS &amp; Net HUDs</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 bg-black/45 p-1 rounded-xl border border-white/10" role="group" aria-label="Overlay font size">
                  {FONT_SIZE_OPTIONS.map((opt) => {
                    const active = activeFontSize === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateTraySetting?.({ hudFontSize: opt.id })}
                        className={`py-1 rounded-lg text-[10.5px] font-mono font-bold transition cursor-pointer ${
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

                <div className="bg-black/35 border border-white/10 rounded-xl px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <label htmlFor="hud-opacity-slider" className="text-slate-300 font-bold uppercase tracking-wider">
                      HUD Opacity
                    </label>
                    <span className="text-[#ff7029] font-bold">{Math.round(activeOpacity * 100)}%</span>
                  </div>
                  <input
                    id="hud-opacity-slider"
                    type="range"
                    min="0.4"
                    max="1"
                    step="0.05"
                    value={activeOpacity}
                    onChange={(e) => onUpdateTraySetting?.({ hudOpacity: Number(e.target.value) })}
                    className="w-full accent-[#ff5500] cursor-pointer"
                  />
                </div>

                <div className="bg-black/35 border border-white/10 rounded-xl px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <label htmlFor="hud-hotkey-input" className="text-slate-300 font-bold uppercase tracking-wider">
                      Stats HUD Global Hotkey
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleApplyHotkey('Alt+Shift+O')}
                        className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyHotkey('')}
                        className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-950/60 text-slate-400 hover:text-rose-200 cursor-pointer"
                      >
                        Disable
                      </button>
                    </div>
                  </div>
                  <input
                    id="hud-hotkey-input"
                    type="text"
                    readOnly
                    value={activeHotkey || 'Disabled'}
                    onKeyDown={handleHotkeyKeyDown}
                    title="Focus and press a modifier + key combination (e.g. Alt+Shift+O), or Backspace to disable"
                    className="w-full bg-[#07090e] border border-white/15 rounded-lg px-2.5 py-1 text-[11px] font-mono font-bold text-cyan-300 focus:outline-none focus-visible:outline-2 focus-visible:outline-[#ff5500] cursor-pointer"
                  />
                  {hotkeyError && (
                    <div className="text-[9.5px] font-mono text-amber-300 leading-snug">
                      {hotkeyError}
                    </div>
                  )}
                </div>
              </div>

              {/* Overlays, Granular Metric Ticks & 8-Zone Anti-Collision Anchors */}
              <div className="space-y-2 text-xs border-t border-white/10 pt-2.5">
                <div className="flex items-center justify-between gap-1.5 px-1">
                  <span className="text-[9.5px] font-mono uppercase tracking-wider text-slate-400">
                    Game HUD Safe-Zone Presets
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateTraySetting?.({ statsHudLayout: 'side-stack', statsHudCorner: 'middle-right', netHudCorner: 'middle-left', statsHudOffsetX: 6, statsHudOffsetY: 0, netHudOffsetX: 10, netHudOffsetY: 0 })}
                      className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60 cursor-pointer"
                      title="Option C: Places minimal vertical side-edge Stats HUD on Middle-Right and Net HUD on Middle-Left so game corners stay unobstructed"
                    >
                      Option C: Side-Edge
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateTraySetting?.({ statsHudCorner: 'top-right', netHudCorner: 'bottom-left', statsHudOffsetX: 0, statsHudOffsetY: 96, netHudOffsetX: 0, netHudOffsetY: 64 })}
                      className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/5 border border-white/15 text-slate-300 hover:text-white cursor-pointer"
                      title="Offsets HUDs cleanly below/above typical corner minimaps & kill feeds"
                    >
                      Clear Minimap
                    </button>
                  </div>
                </div>

                {/* Stats HUD Block */}
                <div data-testid="stats-hud-settings-block" className="bg-black/30 border border-white/10 rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={onToggleOverlay}
                      title="Anti-cheat safe desktop & Borderless Fullscreen HUD"
                      className="flex-1 flex items-center justify-between hover:bg-white/[0.04] p-1 rounded-lg transition cursor-pointer"
                    >
                      <span className="flex items-center space-x-2 text-slate-200 text-[11px] font-semibold">
                        <Monitor className="w-3.5 h-3.5 text-[#22f3c4]" />
                        <span>In-Game Stats HUD</span>
                      </span>
                      <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border ${
                        isOverlayEnabled
                          ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                          : 'bg-black/40 text-slate-400 border-white/10'
                      }`}>
                        {isOverlayEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>

                  {/* 8-Zone Monitor Grid + Edge Nudge Offsets for Stats HUD */}
                  <div className="grid grid-cols-12 gap-2 items-center pt-1 border-t border-white/[0.06]">
                    <div className="col-span-6 grid grid-cols-3 gap-0.5 bg-black/55 p-1 rounded-lg border border-white/10" role="group" aria-label="Stats HUD 8-zone anchor">
                      {HUD_GRID_CELLS.map((cellId) => {
                        if (cellId === '__game__') {
                          return (
                            <span key="stats-game" className="text-[7.5px] font-mono text-slate-500 flex items-center justify-center uppercase select-none">
                              GAME
                            </span>
                          );
                        }
                        const opt = CORNER_OPTIONS.find((c) => c.id === cellId);
                        const active = activeStatsCorner === cellId;
                        return (
                          <button
                            key={cellId}
                            type="button"
                            aria-label={`Stats HUD ${opt.label}`}
                            aria-pressed={active}
                            title={`Anchor Stats HUD: ${opt.label}`}
                            onClick={() => onUpdateTraySetting?.({ statsHudCorner: cellId })}
                            className={`py-0.5 rounded text-[8.5px] font-mono font-bold cursor-pointer transition ${
                              active ? 'bg-[#ff5500] text-white' : 'text-slate-400 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            {opt.short}
                          </button>
                        );
                      })}
                    </div>
                    <div className="col-span-6 space-y-1 font-mono text-[9px]">
                      <div className="flex items-center justify-between text-slate-400">
                        <span>Nudge X</span>
                        <span className="text-[#ff7029] font-bold">{activeStatsOffsetX}px</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="320"
                        step="8"
                        aria-label="Stats HUD horizontal edge offset"
                        value={activeStatsOffsetX}
                        onChange={(e) => onUpdateTraySetting?.({ statsHudOffsetX: Number(e.target.value) })}
                        className="w-full accent-[#ff5500] cursor-pointer h-1.5"
                      />
                      <div className="flex items-center justify-between text-slate-400">
                        <span>Nudge Y</span>
                        <span className="text-[#ff7029] font-bold">{activeStatsOffsetY}px</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="320"
                        step="8"
                        aria-label="Stats HUD vertical edge offset"
                        value={activeStatsOffsetY}
                        onChange={(e) => onUpdateTraySetting?.({ statsHudOffsetY: Number(e.target.value) })}
                        className="w-full accent-[#ff5500] cursor-pointer h-1.5"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                      OSD Layout
                    </span>
                    <div className="grid grid-cols-3 gap-1 bg-black/50 p-0.5 rounded-lg border border-white/10" role="group" aria-label="Stats HUD layout">
                      {HUD_LAYOUT_OPTIONS.map((opt) => {
                        const active = activeStatsLayout === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onUpdateTraySetting?.({ statsHudLayout: opt.id })}
                            className={`px-2 py-0.5 rounded text-[9.5px] font-mono font-bold cursor-pointer transition ${
                              active ? 'bg-[#ff5500] text-white' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-1 border-t border-white/[0.06]">
                    {STATS_METRIC_CONTROLS.map((m) => (
                      <label
                        key={m.key}
                        className="flex items-center gap-2 min-h-[30px] px-1.5 rounded-lg hover:bg-white/[0.04] cursor-pointer text-[10.5px] font-mono text-slate-200 select-none"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(activeStatsMetrics[m.key])}
                          onChange={(e) => handleToggleStatsMetric(m.key, e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#ff5500] rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ff5500] focus-visible:outline-offset-2"
                        />
                        <span className="truncate">{m.label}</span>
                      </label>
                    ))}
                  </div>
                  {isOverlayEnabled && !anyStatsMetricTicked && (
                    <div className="text-[9.5px] font-mono text-amber-300">
                      All Stats HUD metrics unticked — window auto-hidden until a metric is checked.
                    </div>
                  )}
                </div>

                {/* Live Net Traffic HUD Block */}
                <div data-testid="net-hud-settings-block" className="bg-black/30 border border-white/10 rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleNetOverlay ? onToggleNetOverlay() : onUpdateTraySetting?.({ showTraySpeedWidget: !isNetOverlayEnabled })}
                      className="flex-1 flex items-center justify-between hover:bg-white/[0.04] p-1 rounded-lg transition cursor-pointer"
                    >
                      <span className="flex items-center space-x-2 text-slate-200 text-[11px] font-semibold">
                        <Gauge className="w-3.5 h-3.5 text-[#ff7029]" />
                        <span>Live Net Traffic HUD</span>
                      </span>
                      <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border ${
                        isNetOverlayEnabled
                          ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                          : 'bg-black/40 text-slate-400 border-white/10'
                      }`}>
                        {isNetOverlayEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>

                  {/* 8-Zone Monitor Grid + Edge Nudge Offsets for Net HUD */}
                  <div className="grid grid-cols-12 gap-2 items-center pt-1 border-t border-white/[0.06]">
                    <div className="col-span-6 grid grid-cols-3 gap-0.5 bg-black/55 p-1 rounded-lg border border-white/10" role="group" aria-label="Net HUD 8-zone anchor">
                      {HUD_GRID_CELLS.map((cellId) => {
                        if (cellId === '__game__') {
                          return (
                            <span key="net-game" className="text-[7.5px] font-mono text-slate-500 flex items-center justify-center uppercase select-none">
                              GAME
                            </span>
                          );
                        }
                        const opt = CORNER_OPTIONS.find((c) => c.id === cellId);
                        const active = activeNetCorner === cellId;
                        return (
                          <button
                            key={cellId}
                            type="button"
                            aria-label={`Net HUD ${opt.label}`}
                            aria-pressed={active}
                            title={`Anchor Net HUD: ${opt.label}`}
                            onClick={() => onUpdateTraySetting?.({ netHudCorner: cellId })}
                            className={`py-0.5 rounded text-[8.5px] font-mono font-bold cursor-pointer transition ${
                              active ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            {opt.short}
                          </button>
                        );
                      })}
                    </div>
                    <div className="col-span-6 space-y-1 font-mono text-[9px]">
                      <div className="flex items-center justify-between text-slate-400">
                        <span>Nudge X</span>
                        <span className="text-cyan-300 font-bold">{activeNetOffsetX}px</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="320"
                        step="8"
                        aria-label="Net HUD horizontal edge offset"
                        value={activeNetOffsetX}
                        onChange={(e) => onUpdateTraySetting?.({ netHudOffsetX: Number(e.target.value) })}
                        className="w-full accent-cyan-400 cursor-pointer h-1.5"
                      />
                      <div className="flex items-center justify-between text-slate-400">
                        <span>Nudge Y</span>
                        <span className="text-cyan-300 font-bold">{activeNetOffsetY}px</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="320"
                        step="8"
                        aria-label="Net HUD vertical edge offset"
                        value={activeNetOffsetY}
                        onChange={(e) => onUpdateTraySetting?.({ netHudOffsetY: Number(e.target.value) })}
                        className="w-full accent-cyan-400 cursor-pointer h-1.5"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.06]">
                    {NET_METRIC_CONTROLS.map((m) => (
                      <label
                        key={m.key}
                        className="flex items-center gap-1.5 min-h-[30px] px-1.5 rounded-lg hover:bg-white/[0.04] cursor-pointer text-[10.5px] font-mono text-slate-200 select-none"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(activeNetMetrics[m.key])}
                          onChange={(e) => handleToggleNetMetric(m.key, e.target.checked)}
                          className="w-3.5 h-3.5 accent-cyan-400 rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2 shrink-0"
                        />
                        <span className="truncate">{m.label}</span>
                      </label>
                    ))}
                  </div>
                  {isNetOverlayEnabled && !anyNetMetricTicked && (
                    <div className="text-[9.5px] font-mono text-amber-300">
                      All Net HUD metrics unticked — window auto-hidden until a metric is checked.
                    </div>
                  )}
                </div>

                {/* Opt-In ETW Per-App Bandwidth Watcher */}
                <label className="flex items-center justify-between gap-2 min-h-[36px] bg-black/30 border border-white/10 rounded-xl px-2.5 py-1.5 cursor-pointer hover:bg-white/[0.04] transition select-none">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-200 font-semibold">Live Per-App Bandwidth (User-Mode ETW)</div>
                    <div className="text-[9px] font-mono text-slate-400">0% CPU when unticked or window hidden</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(traySettings.enablePerAppBandwidth)}
                    onChange={(e) => onUpdateTraySetting?.({ enablePerAppBandwidth: e.target.checked })}
                    className="w-4 h-4 accent-[#ff5500] rounded shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ff5500] focus-visible:outline-offset-2"
                  />
                </label>

                {hwStats?.fpsAdvisory === 'needs-admin' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await window.electronAPI?.enableStandaloneTelemetry?.();
                      if (res?.requiresRelogon) {
                        onLog?.({
                          title: 'ETW Telemetry Group Configured',
                          type: 'info',
                          message: 'Added your account to Performance Log Users (S-1-5-32-559). Please sign out and sign back in to Windows for standalone ETW FPS tracing.'
                        });
                      } else if (res?.addedToPerfLogUsers === false && res?.error) {
                        onLog?.({
                          title: 'ETW Telemetry Setup Failed',
                          type: 'error',
                          message: res.error
                        });
                      }
                    }}
                    className="w-full text-left bg-amber-950/45 hover:bg-amber-900/55 border border-amber-500/40 rounded-lg p-2 text-[10px] font-mono text-amber-200 transition cursor-pointer"
                  >
                    <div className="font-bold text-amber-300">
                      {isAdmin ? 'Enable Performance Log Users (ETW FPS)' : 'Elevate Once for Standalone ETW FPS'}
                    </div>
                    <div className="text-[9px] text-amber-200/80 mt-0.5">
                      Driverless Windows DXGI/Vulkan trace (zero injection, anti-cheat safe)
                    </div>
                  </button>
                )}

                <div className="bg-black/35 border border-emerald-500/20 rounded-lg p-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] text-slate-200 font-semibold">Telemetry &amp; HUD Mode</span>
                    <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded border bg-emerald-950/75 text-emerald-300 border-emerald-500/45">
                      ANTI-CHEAT SAFE
                    </span>
                  </div>
                  <p className="text-[9px] font-mono text-slate-400 leading-snug">
                    100% user-mode &amp; zero kernel drivers (NVML, Windows ACPI, PDH &amp; ETW). Safe with Vanguard, FACEIT, EAC, BattlEye &amp; VAC.
                  </p>
                </div>

                {isOverlayEnabled && (
                  <div className="px-1.5 py-0.5 text-[9.5px] text-slate-400 font-mono leading-snug">
                    HUD is injection-free (VAC/Vanguard/FACEIT safe); use Borderless / Windowed Fullscreen in games.
                  </div>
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
            onClick={handleMinimize}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
            title="Minimize to Taskbar"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleMaximize}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition cursor-pointer"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={handleClose}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-rose-600/80 rounded-lg transition cursor-pointer"
            title={traySettings.closeToTray ? 'Minimize to System Tray (Right-click tray icon to Quit)' : 'Quit Application'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
});
