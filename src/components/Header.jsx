import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Minus,
  Square,
  X,
  Terminal,
  Cpu,
  RefreshCw,
  Zap,
  Check,
  ArrowDownToLine,
  Power,
  Palette,
  Monitor,
  Settings,
  Gauge
} from 'lucide-react';

import { useActionModal } from '../context/ActionModalContext';
import { useTheme } from '../context/ThemeContext';

const FONT_SIZE_OPTIONS = [
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
  { id: 'xlarge', label: 'X-Large' }
];

export default React.memo(function Header({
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
    hudFontSize: 'medium'
  },
  onUpdateTraySetting,
  onHideToTray,
  onQuitApp,
  isOverlayEnabled = false,
  onToggleOverlay,
  isNetOverlayEnabled = true,
  onToggleNetOverlay,
  onOpenThemePicker
}) {
  const { showToast } = useActionModal();
  const { theme } = useTheme();
  const [isFlushingRam, setIsFlushingRam] = useState(false);
  const [flushSuccess, setFlushSuccess] = useState(false);
  const [freedNotice, setFreedNotice] = useState(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsRef = useRef(null);

  const [hwStats, setHwStats] = useState(null);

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

  return (
    <header
      className="h-14 bg-[#090c12]/88 backdrop-blur-md border-b border-white/[0.1] flex items-center justify-between px-4 select-none z-50 shadow-[0_8px_32px_rgba(0,0,0,0.8)] relative shrink-0"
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
          <span className="chrono-badge bg-[#ff5500]/15 text-[#ff6e26] border border-[#ff5500]/45 rounded-full px-2.5">
            REV 2.0
          </span>
        </div>
      </div>

      {/* Uncluttered Right Bar: Telemetry + Quick Trim + Settings Gear + Window Controls */}
      <div className="flex items-center space-x-2.5 text-xs" style={{ WebkitAppRegion: 'no-drag' }}>
        {sysStats && (
          <div className="hidden md:flex items-center space-x-2">
            <div className="flex items-center space-x-2 chrono-well px-3 py-1.5 rounded-full">
              <div className="relative w-5 h-5 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 -rotate-90" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="9.5" stroke="#161c28" strokeWidth="2.5" fill="none" />
                  <circle
                    cx="12"
                    cy="12"
                    r="9.5"
                    stroke={ramPercent > 85 ? '#ef4444' : ramPercent > 70 ? '#f59e0b' : 'var(--th-accent)'}
                    strokeWidth="2.5"
                    strokeDasharray="59.69"
                    strokeDashoffset={59.69 - (59.69 * (ramPercent / 100))}
                    strokeLinecap="round"
                    fill="none"
                    className="transition-all duration-500"
                  />
                </svg>
                <Cpu className="w-2.5 h-2.5 text-slate-300 absolute" />
              </div>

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

        {/* Unified App Settings Gear Control Center */}
        <div className="relative" ref={settingsRef}>
          <button
            type="button"
            onClick={() => setIsSettingsOpen(v => !v)}
            aria-label="Open App Settings"
            title="App Settings (Themes, Overlay Font Size, HUDs, System Tray, Startup & Diagnostics)"
            className={`relative w-8 h-8 flex items-center justify-center rounded-full border transition cursor-pointer ${
              isSettingsOpen
                ? 'bg-[#ff5500]/20 border-[#ff5500]/75 text-[#ff7029] shadow-[0_0_14px_rgba(255,85,0,0.3)]'
                : 'chrono-btn-subtle text-slate-200 hover:text-white'
            }`}
          >
            <Settings className={`w-4 h-4 transition-transform duration-300 ${isSettingsOpen ? 'rotate-45' : ''}`} />
            {!isAdmin && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>

          {isSettingsOpen && (
            <div className="absolute right-0 mt-2.5 w-[23rem] max-h-[calc(100vh-5rem)] overflow-y-auto chrono-popover rounded-2xl p-4 space-y-3.5 z-50 font-sans">
              {/* Popover Title + Privilege Pill */}
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center space-x-2">
                  <Settings className="w-3.5 h-3.5 text-[#ff661a]" />
                  <span className="text-[11px] font-extrabold text-white uppercase tracking-wider">
                    App & Telemetry Settings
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
                  onClick={() => {
                    setIsSettingsOpen(false);
                    onOpenThemePicker?.();
                  }}
                  className="w-full chrono-well hover:border-[#ff5500]/60 px-3 py-2 rounded-xl flex items-center justify-between transition cursor-pointer border border-white/10"
                >
                  <div className="flex items-center space-x-2 min-w-0">
                    <Palette className="w-3.5 h-3.5 text-[#ff661a] shrink-0" />
                    <span className="text-[11px] font-bold text-white truncate">
                      {theme?.name || 'Forged Carbon'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-[#ff7029] font-bold shrink-0 ml-2">
                    THEME STUDIO
                  </span>
                </button>
              </div>

              {/* Overlay Font Size (FPS Top-Right & Net Speed Bottom-Left Only) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  <span>Overlay Font Size</span>
                  <span className="text-[9px] text-slate-500 font-normal">FPS & Net HUDs</span>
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
              </div>

              {/* Overlays & Tray Switches */}
              <div className="space-y-1 text-xs border-t border-white/10 pt-2.5">
                <button
                  type="button"
                  onClick={onToggleOverlay}
                  title="Anti-cheat safe desktop & Borderless Fullscreen HUD (Exclusive D3D Fullscreen bypasses Windows DWM)"
                  className="w-full flex items-center justify-between hover:bg-white/[0.04] p-1.5 rounded-lg transition cursor-pointer"
                >
                  <span className="flex items-center space-x-2 text-slate-200 text-[11px]">
                    <Monitor className="w-3.5 h-3.5 text-[#22f3c4]" />
                    <span>Top-Right FPS / CPU / GPU HUD</span>
                  </span>
                  <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border ${
                    isOverlayEnabled
                      ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                      : 'bg-black/40 text-slate-400 border-white/10'
                  }`}>
                    {isOverlayEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleNetOverlay ? onToggleNetOverlay() : onUpdateTraySetting?.({ showTraySpeedWidget: !isNetOverlayEnabled })}
                  className="w-full flex items-center justify-between hover:bg-white/[0.04] p-1.5 rounded-lg transition cursor-pointer"
                >
                  <span className="flex items-center space-x-2 text-slate-200 text-[11px]">
                    <Gauge className="w-3.5 h-3.5 text-[#ff7029]" />
                    <span>Bottom-Left Live Internet Traffic</span>
                  </span>
                  <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border ${
                    isNetOverlayEnabled
                      ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                      : 'bg-black/40 text-slate-400 border-white/10'
                  }`}>
                    {isNetOverlayEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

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
            onClick={() => onHideToTray?.()}
            className="w-7 h-7 flex items-center justify-center text-cyan-400/80 hover:text-cyan-300 hover:bg-cyan-500/15 rounded-lg transition cursor-pointer"
            title="Hide to Windows System Tray"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </button>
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
