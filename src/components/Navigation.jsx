import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  ShieldAlert,
  Cpu,
  Terminal,
  Monitor,
  Activity
} from 'lucide-react';
import ForgedIcon from './ForgedIcon';
import { useTheme } from '../context/ThemeContext';

const NAV_SECTIONS = [
  {
    code: 'COCKPIT',
    secIcon: 'sec_cockpit',
    items: [
      { id: 'overview', icon: 'overview', label: 'Overview', desc: 'Live Flight Telemetry' }
    ]
  },
  {
    code: 'CLEANUP & STORAGE',
    secIcon: 'sec_cleaner',
    items: [
      { id: 'cleaner', icon: 'general', label: 'System & Clean', desc: 'Temp, OS & Browser Purge' },
      { id: 'storage', icon: 'largefiles', label: 'Storage Analyzer', desc: 'Large Files, MD5 & Links' }
    ]
  },
  {
    code: 'PERFORMANCE & APPS',
    secIcon: 'sec_perf',
    items: [
      { id: 'optimizer', icon: 'optimizer', label: 'PC Optimization', desc: 'RAM, Drives, Startup & Services' },
      { id: 'debloaters', icon: 'debloaters', label: 'Game & Debloater', desc: 'Gaming Ultra & 10 Tweaks' },
      { id: 'apps', icon: 'tools', label: 'Apps & Scheduler', desc: 'Uninstaller & Auto Tasks' }
    ]
  },
  {
    code: 'NETWORK & SECURITY',
    secIcon: 'sec_sec',
    items: [
      { id: 'network', icon: 'network', label: 'Network & Wi-Fi', desc: 'Sockets, Repairs & Wi-Fi Keys' },
      { id: 'speedtest', icon: 'speedtest', label: 'Speedtest', desc: 'Ookla-Grade Bench & Ping' },
      { id: 'security', icon: 'dns', label: 'DNS & Recovery', desc: 'DoH Shield & Restore Points' }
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

  return (
    <div className="grid grid-cols-2 gap-1.5 pt-0.5 font-mono text-[9.5px]">
      <div
        className="bg-black/45 border border-white/[0.06] rounded-lg px-2 py-1 flex flex-col"
        title={
          hwStats.cpuTemp != null
            ? `CPU Core / Package Temperature: ${hwStats.cpuTemp}°C`
            : 'Zero-driver anti-cheat safe mode active (reads Windows ACPI / optional MSI Afterburner shared memory when open — no kernel drivers)'
        }
      >
        <div className="flex items-center justify-between text-slate-400">
          <span className="font-bold">CPU</span>
          <span
            className="font-bold"
            style={{ color: hwStats.cpuTemp != null ? getLevelTextColor(hwStats.cpuTemp, 'temp', isLight) : undefined }}
          >
            {hwStats.cpuTemp !== null && hwStats.cpuTemp !== undefined ? `${hwStats.cpuTemp}°C` : '--°C'}
          </span>
        </div>
        <div
          className="font-extrabold text-[11px] leading-tight"
          style={{ color: getLevelTextColor(hwStats.cpuUsage ?? 0, 'usage', isLight) }}
        >
          {hwStats.cpuUsage ?? 0}%
        </div>
      </div>

      <div className="bg-black/45 border border-white/[0.06] rounded-lg px-2 py-1 flex flex-col">
        <div className="flex items-center justify-between text-slate-400">
          <span className="font-bold">GPU</span>
          <span
            className="font-bold"
            style={{ color: hwStats.gpuTemp != null ? getLevelTextColor(hwStats.gpuTemp, 'temp', isLight) : undefined }}
          >
            {hwStats.gpuTemp !== null && hwStats.gpuTemp !== undefined ? `${hwStats.gpuTemp}°C` : '--°C'}
          </span>
        </div>
        <div
          className="font-extrabold text-[11px] leading-tight"
          style={{ color: getLevelTextColor(hwStats.gpuUsage ?? 0, 'usage', isLight) }}
        >
          {hwStats.gpuUsage ?? 0}%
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
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const ramPercent = sysStats?.memUsagePercent ?? 0;

  return (
    <aside className="w-[17.5rem] xl:w-[18.75rem] my-2.5 ml-3 glass-dock rounded-2xl flex flex-col justify-between py-1.5 px-2 select-none shrink-0 font-sans z-20 overflow-hidden">
      {/* Scrollable Navigation Sections with Adaptive Vertical Rhythm */}
      <div className="space-y-0.5 [@media(min-height:980px)]:space-y-2 overflow-y-auto pr-0.5 min-h-0">
        {NAV_SECTIONS.map((sec) => (
          <div key={sec.code} className="space-y-0.5 [@media(min-height:980px)]:space-y-1">
            <div className="px-2 flex items-center gap-1.5">
              <ForgedIcon name={sec.secIcon} size={12} />
              <span className="text-[9px] font-mono font-bold text-slate-400/90 tracking-[0.14em] uppercase">
                {sec.code}
              </span>
              <span className="h-[1px] flex-1 ml-1 bg-gradient-to-r from-white/10 to-transparent" />
            </div>

            <nav className="space-y-[2px] [@media(min-height:980px)]:space-y-1">
              {sec.items.map((tab) => {
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    onClick={() => onSelectTab(tab.id)}
                    title={`${tab.label} — ${tab.desc}`}
                    className={`w-full flex items-center justify-between px-2.5 py-[2px] [@media(min-height:980px)]:py-1.5 rounded-full text-xs transition-all cursor-pointer text-left ${
                      isActive 
                        ? 'glass-nav-pill-active text-white font-extrabold' 
                        : 'glass-nav-pill text-slate-300 font-semibold hover:text-white'
                    }`}
                  >
                    <div className="flex items-center space-x-2 truncate">
                      <ForgedIcon name={tab.icon || tab.id} size={19} active={isActive} />

                      <div className="flex flex-col truncate">
                        <span className="truncate tracking-wide text-[11px] leading-tight">
                          {tab.label}
                        </span>
                        <span className={`hidden [@media(min-height:980px)]:block text-[8.5px] font-mono truncate leading-tight ${
                          isActive ? 'text-orange-200/80 font-medium' : 'text-slate-500'
                        }`}>
                          {tab.desc}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      {/* Lower Chassis Instrument Bay (RAM, CPU/GPU Telemetry, Game HUD & Console) */}
      <div className="mt-1 space-y-1 shrink-0">
        {sysStats && (
          <div className="hidden [@media(min-height:640px)]:flex flex-col space-y-1 chrono-well rounded-xl p-1.5 border border-white/[0.08] bg-black/45">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-1">
              <div className="flex items-center space-x-1.5 min-w-0">
                <Cpu className="w-3 h-3 text-[#ff661a] shrink-0" />
                <span className="text-[9px] font-mono font-bold text-slate-300 uppercase tracking-widest truncate">
                  {sysStats.hostname || 'WORKSTATION'}
                </span>
              </div>
              <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border flex items-center space-x-1 ${
                isAdmin
                  ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                  : 'bg-amber-950/70 text-amber-300 border-amber-500/40'
              }`}>
                {isAdmin ? <ShieldCheck className="w-2.5 h-2.5" /> : <ShieldAlert className="w-2.5 h-2.5" />}
                <span>{isAdmin ? 'ADMIN' : 'STD'}</span>
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-400">MEMORY LOAD</span>
                <span className="text-white font-bold">
                  {sysStats.usedMemGB}/{sysStats.totalMemGB} GB <span className="text-[#ff661a]">({ramPercent}%)</span>
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/80 overflow-hidden border border-white/[0.05]">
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

            <div className="flex items-center justify-between text-[8.5px] font-mono text-slate-400 pt-0.5 gap-1">
              <span className="shrink-0 whitespace-nowrap">{sysStats.cpuCores || 0}T · {sysStats.uptimeHours || '0'}h up</span>
              <div className="flex items-center space-x-1 shrink-0">
                {onToggleOverlay && (
                  <button
                    type="button"
                    onClick={onToggleOverlay}
                    title="Toggle Top-Right FPS / CPU / GPU Overlay"
                    className={`flex items-center space-x-0.5 px-1.5 py-0.5 rounded border transition cursor-pointer ${
                      isOverlayEnabled
                        ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/50'
                        : 'border-white/10 hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Monitor className="w-2.5 h-2.5" />
                    <span>{isOverlayEnabled ? 'HUD ON' : 'HUD'}</span>
                  </button>
                )}
                {onToggleNetOverlay && (
                  <button
                    type="button"
                    onClick={onToggleNetOverlay}
                    title="Toggle Bottom-Left Live Internet Traffic Overlay"
                    className={`flex items-center space-x-0.5 px-1.5 py-0.5 rounded border transition cursor-pointer ${
                      isNetOverlayEnabled
                        ? 'bg-cyan-950/75 text-cyan-300 border-cyan-500/50'
                        : 'border-white/10 hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Activity className="w-2.5 h-2.5" />
                    <span>{isNetOverlayEnabled ? 'NET ON' : 'NET'}</span>
                  </button>
                )}
                {onToggleLogs && (
                  <button
                    type="button"
                    onClick={onToggleLogs}
                    className={`flex items-center space-x-0.5 px-1.5 py-0.5 rounded transition cursor-pointer ${
                      isLogOpen
                        ? 'bg-[#ff5500]/20 text-[#ff7733] border border-[#ff5500]/40'
                        : 'hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Terminal className="w-2.5 h-2.5" />
                    <span>LOG</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Floating Chassis Footer Status */}
        <div className="pt-2 border-t border-white/[0.08] px-2 flex items-center justify-between text-[10px] font-mono">
          <div className="flex items-center space-x-2">
            <div className="w-2 h-2 rounded-full bg-[#22f3c4] shadow-[0_0_8px_#22f3c4]" />
            <span className="font-semibold text-slate-300 tracking-wider">FORGED CORE</span>
          </div>
          <span className="text-slate-500">v2.0</span>
        </div>
      </div>
    </aside>
  );
});
