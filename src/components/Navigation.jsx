import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ScrollText,
  Monitor,
  Activity,
  ChevronRight
} from 'lucide-react';
import Icon3D from './Icon3D';
import ThemeSignatureEmblem from './ThemeSignatureEmblem';
import { getThemeSignature } from '../themes/themeSignatures.mjs';
import { useTheme } from '../context/ThemeContext';

const NAV_SECTIONS = [
  {
    code: 'COCKPIT & SAFETY',
    secIcon: 'sec_cockpit',
    items: [
      { id: 'overview', icon: 'overview', label: 'Overview', desc: 'Cockpit, Hardware & Triage' },
      { id: 'security', icon: 'checkpoints', label: 'Recovery & Backups', desc: 'Restore Points, Rollback & JSON' }
    ]
  },
  {
    code: 'CLEANUP & STORAGE',
    secIcon: 'sec_cleaner',
    items: [
      { id: 'cleaner', icon: 'cleaner', label: 'System & Clean', desc: 'Temp, OS & Browser Purge' },
      { id: 'storage', icon: 'storage', label: 'Storage Analyzer', desc: 'Sunburst, Large Files & Dupes' },
      { id: 'smart', icon: 'smart_drive', label: 'SSD / NVMe SMART', desc: 'Health %, TBW Wear & Temp' }
    ]
  },
  {
    code: 'PERFORMANCE & GAMING',
    secIcon: 'sec_perf',
    items: [
      { id: 'optimizer', icon: 'optimizer', label: 'PC Optimization', desc: 'RAM, Startup, Services & Debloat' },
      { id: 'browsers', icon: 'browser', label: 'Browsers', desc: 'RAM/CPU/GPU Tune & Fault Doctor' },
      { id: 'gaming', icon: 'gaming', label: 'Gaming Hub', desc: 'Gaming Ultra, Profiles & Frame HUD' }
    ]
  },
  {
    code: 'APPS & AUTOMATION',
    secIcon: 'sec_apps',
    items: [
      { id: 'appstore', icon: 'appstore', label: 'AppStore', desc: 'Browse, Runtimes, Updates & Uninstall' },
      { id: 'apps', icon: 'apps', label: 'Apps & Scheduler', desc: 'Extensions & Auto-Maintenance' }
    ]
  },
  {
    code: 'NETWORK & SPEED',
    secIcon: 'sec_network',
    items: [
      { id: 'network', icon: 'network', label: 'Network & DNS', desc: 'Sockets, DoH DNS, Repairs & Wi-Fi' },
      { id: 'speedtest', icon: 'speedtest', label: 'Speedtest', desc: 'Multi-Node Bench & Ping' }
    ]
  }
];

function getLevelTextColor(value, kind, isLight) {
  const n = Number(value);
  const high = n >= 80;
  const moderate = kind === 'temp' ? n >= 65 : n >= 50;
  if (high) return isLight ? '#dc2626' : '#ff123d';
  if (moderate) return isLight ? '#d97706' : '#ffaa00';
  return isLight ? '#059669' : '#39ff14';
}

// Isolated telemetry leaf so 1Hz hardware samples never re-render Navigation or workstation tabs
const SidebarHardwareSensors = React.memo(function SidebarHardwareSensors({ isLight }) {
  const [hwStats, setHwStats] = useState({ cpuUsage: 0, cpuTemp: null, gpuUsage: 0, gpuTemp: null, cpuTempAdvisory: '' });

  useEffect(() => {
    let active = true;
    const apply = (hw) => {
      if (!active || !hw) return;
      setHwStats((prev) => {
        const cpuU = hw.cpuUsage ?? 0;
        const cpuT = hw.cpuTemp ?? null;
        const gpuU = hw.gpuUsage ?? 0;
        const gpuT = hw.gpuTemp ?? null;
        const adv = hw.cpuTempAdvisory || '';
        if (prev.cpuUsage === cpuU && prev.cpuTemp === cpuT && prev.gpuUsage === gpuU && prev.gpuTemp === gpuT && prev.cpuTempAdvisory === adv) {
          return prev;
        }
        return { cpuUsage: cpuU, cpuTemp: cpuT, gpuUsage: gpuU, gpuTemp: gpuT, cpuTempAdvisory: adv };
      });
    };

    window.electronAPI?.getHardwareStats?.().then(apply).catch(() => {});
    const unsub = window.electronAPI?.onHardwareStats?.(apply);
    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const cpuPct = Math.max(0, Math.min(100, Math.round(Number(hwStats.cpuUsage ?? 0))));
  const gpuPct = Math.max(0, Math.min(100, Math.round(Number(hwStats.gpuUsage ?? 0))));
  const cpuColor = getLevelTextColor(cpuPct, 'usage', isLight);
  const gpuColor = getLevelTextColor(gpuPct, 'usage', isLight);

  return (
    <div className="grid grid-cols-2 gap-1.5 font-mono text-[9.5px] tabular-nums">
      <div
        className="bg-black/45 border border-white/[0.07] rounded-lg px-2 py-1.5 flex flex-col gap-1"
        title={
          hwStats.cpuTemp != null
            ? `CPU ${cpuPct}% used · ${100 - cpuPct}% available (${hwStats.cpuTemp}°C)`
            : `CPU ${cpuPct}% used · ${100 - cpuPct}% available — Zero-driver anti-cheat safe mode`
        }
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-baseline gap-1 leading-tight">
            <span className="text-[9px] text-slate-400 font-bold">CPU</span>
            <span className="font-extrabold text-[11px]" style={{ color: cpuColor }}>
              {cpuPct}%
            </span>
          </div>
          <span
            className="font-bold text-[10px] text-slate-300"
            style={{ color: hwStats.cpuTemp != null ? getLevelTextColor(hwStats.cpuTemp, 'temp', isLight) : undefined }}
          >
            {hwStats.cpuTemp !== null && hwStats.cpuTemp !== undefined ? `${hwStats.cpuTemp}°C` : '--°C'}
          </span>
        </div>
        <div
          className="h-1.5 w-full rounded-full border border-white/20 bg-slate-950/90 overflow-hidden"
          role="progressbar"
          aria-label="CPU usage"
          aria-valuenow={cpuPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full transition-[width,background-color] duration-200"
            style={{
              width: `${cpuPct}%`,
              backgroundColor: cpuColor,
              borderRight: cpuPct > 0 && cpuPct < 100 ? '1px solid rgba(255,255,255,0.8)' : 'none'
            }}
          />
        </div>
      </div>

      <div
        className="bg-black/45 border border-white/[0.07] rounded-lg px-2 py-1.5 flex flex-col gap-1"
        title={`GPU ${gpuPct}% used · ${100 - gpuPct}% available${hwStats.gpuTemp != null ? ` (${hwStats.gpuTemp}°C)` : ''}`}
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-baseline gap-1 leading-tight">
            <span className="text-[9px] text-slate-400 font-bold">GPU</span>
            <span className="font-extrabold text-[11px]" style={{ color: gpuColor }}>
              {gpuPct}%
            </span>
          </div>
          <span
            className="font-bold text-[10px] text-slate-300"
            style={{ color: hwStats.gpuTemp != null ? getLevelTextColor(hwStats.gpuTemp, 'temp', isLight) : undefined }}
          >
            {hwStats.gpuTemp !== null && hwStats.gpuTemp !== undefined ? `${hwStats.gpuTemp}°C` : '--°C'}
          </span>
        </div>
        <div
          className="h-1.5 w-full rounded-full border border-white/20 bg-slate-950/90 overflow-hidden"
          role="progressbar"
          aria-label="GPU usage"
          aria-valuenow={gpuPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full transition-[width,background-color] duration-200"
            style={{
              width: `${gpuPct}%`,
              backgroundColor: gpuColor,
              borderRight: gpuPct > 0 && gpuPct < 100 ? '1px solid rgba(255,255,255,0.8)' : 'none'
            }}
          />
        </div>
      </div>
    </div>
  );
});

export default React.memo(function Navigation({
  activeTab,
  onSelectTab,
  sysStats,
  isAdmin,
  isLogOpen,
  onToggleLogs,
  isOverlayEnabled = false,
  onToggleOverlay,
  isNetOverlayEnabled = true,
  onToggleNetOverlay
}) {
  const { theme, themeId } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const sig = getThemeSignature(themeId);
  const ramPercent = sysStats?.memUsagePercent ?? 0;

  return (
    <aside className="w-[17rem] xl:w-[18.25rem] my-2 ml-3 glass-dock rounded-2xl flex flex-col justify-between py-2 [@media(min-height:960px)]:py-2.5 px-2.5 select-none shrink-0 font-sans z-20 overflow-hidden">
      {/* Precision Machined Navigation Rail — Balanced to keep all modules unclipped on 900p and airy on high-DPI */}
      <div className="space-y-1 [@media(min-height:960px)]:space-y-1.5 overflow-y-auto pr-0.5 min-h-0">
        {NAV_SECTIONS.map((sec) => (
          <div key={sec.code} className="space-y-[2px] [@media(min-height:960px)]:space-y-0.5">
            <div className="px-2 flex items-center gap-1.5">
              <Icon3D name={sec.secIcon} size={13} active />
              <span className={`text-[9.5px] font-mono font-bold tracking-[0.14em] uppercase whitespace-nowrap ${
                isLight ? 'text-slate-600' : 'text-slate-400'
              }`}>
                {sec.code}
              </span>
              <span className={`h-[1px] flex-1 ml-1 bg-gradient-to-r to-transparent ${
                isLight ? 'from-slate-900/15 via-slate-900/5' : 'from-white/15 via-white/5'
              }`} />
            </div>

            <nav className="space-y-[2px] [@media(min-height:960px)]:space-y-[3px]">
              {sec.items.map((tab) => {
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-tour={tab.id}
                    onClick={() => onSelectTab(tab.id)}
                    title={`${tab.label} — ${tab.desc}`}
                    className={`group w-full flex items-center justify-between px-2.5 py-[3.5px] [@media(min-height:960px)]:py-[5px] rounded-xl text-xs cursor-pointer text-left ${
                      isActive
                        ? (isLight ? 'glass-nav-pill-active text-slate-950 font-bold' : 'glass-nav-pill-active text-white font-bold')
                        : (isLight ? 'glass-nav-pill text-slate-800 font-semibold hover:text-slate-950' : 'glass-nav-pill text-slate-200 font-medium hover:text-white')
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                          isActive
                            ? (isLight
                                ? 'bg-white border-rose-500/35 shadow-sm'
                                : 'bg-black/45 border-[#ff5500]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]')
                            : (isLight
                                ? 'bg-slate-900/[0.06] border-slate-900/10 group-hover:border-slate-900/20'
                                : 'bg-black/30 border-white/[0.07] group-hover:border-white/[0.16]')
                        }`}
                      >
                        <Icon3D name={tab.icon || tab.id} size={18} active={isActive} />
                      </span>

                      <div className="flex flex-col min-w-0">
                        <span className="truncate tracking-[0.01em] text-[12.5px] leading-snug">
                          {tab.label}
                        </span>
                        <span className={`hidden [@media(min-height:960px)]:block text-[9px] font-mono truncate leading-tight ${
                          isActive
                            ? (isLight ? 'font-semibold' : 'text-orange-200/85 font-medium')
                            : (isLight ? 'text-slate-600' : 'text-slate-400')
                        }`} style={isActive && isLight ? { color: 'var(--accent-text)' } : undefined}>
                          {tab.desc}
                        </span>
                      </div>
                    </div>

                    <ChevronRight
                      className={`w-3.5 h-3.5 shrink-0 transition-all duration-150 ${
                        isActive
                          ? 'text-[#ff7a33] opacity-100 translate-x-0'
                          : 'text-slate-500 opacity-0 -translate-x-1 group-hover:opacity-80 group-hover:translate-x-0'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      {/* Compact Lower Chassis Instrument Bay (RAM, CPU/GPU Telemetry, Game HUD & Console) */}
      <div className="mt-1.5 [@media(min-height:960px)]:mt-2 space-y-1.5 [@media(min-height:960px)]:space-y-2 shrink-0">
        {sysStats && (
          <div className="hidden [@media(min-height:680px)]:flex flex-col space-y-1.5 [@media(min-height:960px)]:space-y-2 chrono-well rounded-xl p-2 [@media(min-height:960px)]:p-2.5 border border-white/[0.08]">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-1 [@media(min-height:960px)]:pb-1.5 gap-2">
              <div className="flex items-center space-x-1.5 min-w-0">
                <Icon3D name="cpu_chip" size={14} active className="shrink-0" />
                <span className="text-[10px] font-mono font-bold text-slate-200 uppercase tracking-wider truncate">
                  {sysStats.hostname || 'WORKSTATION'}
                </span>
              </div>
              <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border flex items-center space-x-1 shrink-0 ${
                isAdmin
                  ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                  : 'bg-amber-950/70 text-amber-300 border-amber-500/40'
              }`}>
                {isAdmin ? <ShieldCheck className="w-2.5 h-2.5" /> : <ShieldAlert className="w-2.5 h-2.5" />}
                <span>{isAdmin ? 'ADMIN' : 'STD'}</span>
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                <span className="text-slate-400">MEMORY</span>
                <span className="text-white font-bold">
                  {sysStats.usedMemGB}/{sysStats.totalMemGB} GB <span className="text-[#ff7029]">({ramPercent}%)</span>
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/80 overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(4, ramPercent))}%`,
                    background: ramPercent > 85
                      ? 'linear-gradient(90deg, #f97316, #ef4444)'
                      : 'linear-gradient(90deg, var(--th-accent), var(--th-secondary))'
                  }}
                />
              </div>
            </div>

            {/* Real-Time CPU & GPU Usage + Temperature Matrix (Isolated 1Hz Subscriber) */}
            <SidebarHardwareSensors isLight={isLight} />

            <div className="grid grid-cols-3 gap-1.5 text-[9.5px] font-mono text-slate-400 pt-1.5 border-t border-white/[0.06]">
              {onToggleOverlay && (
                <button
                  type="button"
                  onClick={onToggleOverlay}
                  title="Toggle In-Game Stats HUD (FPS / Frame-Time / CPU / GPU)"
                  className={`flex items-center justify-center gap-1 px-1.5 py-1 rounded-md border transition cursor-pointer whitespace-nowrap ${
                    isOverlayEnabled
                      ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/50'
                      : 'border-white/10 hover:bg-white/10 text-slate-300'
                  }`}
                >
                  <Monitor className="w-2.5 h-2.5 shrink-0" />
                  <span>{isOverlayEnabled ? 'HUD ON' : 'HUD'}</span>
                </button>
              )}
              {onToggleNetOverlay && (
                <button
                  type="button"
                  onClick={onToggleNetOverlay}
                  title="Toggle Live Internet Traffic HUD"
                  className={`flex items-center justify-center gap-1 px-1.5 py-1 rounded-md border transition cursor-pointer whitespace-nowrap ${
                    isNetOverlayEnabled
                      ? 'bg-cyan-950/75 text-cyan-300 border-cyan-500/50'
                      : 'border-white/10 hover:bg-white/10 text-slate-300'
                  }`}
                >
                  <Activity className="w-2.5 h-2.5 shrink-0" />
                  <span>{isNetOverlayEnabled ? 'NET ON' : 'NET'}</span>
                </button>
              )}
              {onToggleLogs && (
                <button
                  type="button"
                  onClick={onToggleLogs}
                  className={`flex items-center justify-center gap-1 px-1.5 py-1 rounded-md border transition cursor-pointer whitespace-nowrap ${
                    isLogOpen
                      ? 'bg-[#ff5500]/20 text-[#ff7733] border-[#ff5500]/45'
                      : 'border-white/10 hover:bg-white/10 text-slate-300'
                  }`}
                >
                  <ScrollText className="w-2.5 h-2.5 shrink-0" />
                  <span>LOG</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Quiet Chassis Footer — Active Theme Collector Crest */}
        <div className="pt-1.5 border-t border-white/[0.08] px-1.5 flex items-center justify-between text-[9.5px] font-mono text-slate-400 tabular-nums gap-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300 tracking-wider min-w-0 truncate">
            <ThemeSignatureEmblem themeId={themeId} size={15} className="shrink-0" />
            <span className="truncate">{sig.signatureLabel}</span>
          </span>
          <span className="text-slate-400 shrink-0">
            {sysStats ? `${sysStats.cpuCores || 0}T · ${sysStats.uptimeHours || '0'}h` : 'USER-MODE'}
          </span>
        </div>
      </div>
    </aside>
  );
});
