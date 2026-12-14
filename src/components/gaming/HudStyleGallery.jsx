import React, { useState, useEffect, useCallback } from 'react';
import { Check, Monitor, Layers } from 'lucide-react';
import { useActionModal } from '../../context/ActionModalContext';

function getLoadColor(pct) {
  if (pct >= 85) return { fill: '#ef4444', text: '#fca5a5', label: 'High Load' };
  if (pct >= 60) return { fill: '#f59e0b', text: '#fcd34d', label: 'Moderate' };
  return { fill: '#22c55e', text: '#86efac', label: 'Optimal' };
}

function CapacityMicroBar({ label, pct, temp, extraText, widthClass = 'w-20' }) {
  const safePct = Math.max(0, Math.min(100, Math.round(pct)));
  const freePct = 100 - safePct;
  const tone = getLoadColor(safePct);

  return (
    <div className="flex flex-col gap-0.5 font-mono tabular-nums" title={`${label} ${safePct}% used · ${freePct}% available`}>
      <div className="flex items-baseline justify-between gap-1.5 text-[10px] leading-none">
        <span className="font-bold text-slate-200 tracking-wide">{label}</span>
        <span className="font-black" style={{ color: tone.text }}>{safePct}%</span>
        {temp && <span className="text-[9.5px] font-bold text-amber-300">{temp}</span>}
        {extraText && <span className="text-[9px] font-bold text-cyan-200">{extraText}</span>}
      </div>
      <div
        className={`relative h-[6px] ${widthClass} rounded-full border border-white/35 overflow-hidden`}
        style={{
          background: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 5px, rgba(6,10,18,0.86) 5px, rgba(6,10,18,0.86) 7px)'
        }}
        role="progressbar"
        aria-label={`${label} usage`}
        aria-valuenow={safePct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full transition-[width] duration-200"
          style={{
            width: `${safePct}%`,
            backgroundColor: tone.fill,
            borderRight: safePct > 0 && safePct < 100 ? '1.5px solid rgba(255,255,255,0.9)' : 'none',
            boxShadow: `0 0 6px ${tone.fill}88`
          }}
        />
      </div>
    </div>
  );
}

const HUD_STYLE_OPTIONS = [
  {
    id: 'side-stack',
    code: 'OPTION C',
    name: 'Vertical Side-Edge Minimal Stack',
    summary: 'Razor-thin theme rail docked to the Middle-Right screen edge. Keeps all 4 game corners 100% clear with % capacity bars.',
    patch: {
      statsHudLayout: 'side-stack',
      statsHudCorner: 'middle-right',
      netHudCorner: 'middle-left',
      statsHudOffsetX: 6,
      statsHudOffsetY: 0,
      statsHudMetrics: {
        fps: true,
        fps1Low: true,
        fps01Low: false,
        frameTimeMs: true,
        cpuUsage: true,
        cpuTemp: true,
        gpuUsage: true,
        gpuTemp: true,
        ram: true,
        sparkline: true,
        microBars: true,
        gameProfile: true
      }
    }
  },
  {
    id: 'horizontal-pro',
    code: 'OPTION A',
    name: 'Horizontal Single-Line Pro Telemetry',
    summary: 'Classic top-right boxless strip with FPS, 1% Low, live frame-time sparkline, and color-coded % filled CPU/GPU/RAM bars.',
    patch: {
      statsHudLayout: 'horizontal',
      statsHudCorner: 'top-right',
      statsHudMetrics: {
        fps: true,
        fps1Low: true,
        fps01Low: false,
        frameTimeMs: true,
        cpuUsage: true,
        cpuTemp: true,
        gpuUsage: true,
        gpuTemp: true,
        ram: true,
        sparkline: true,
        microBars: true,
        gameProfile: true
      }
    }
  },
  {
    id: 'esports-framepacing',
    code: 'OPTION B',
    name: 'Esports Frame-Pacing & 0.1% Lows',
    summary: 'Full competitive telemetry strip showing FPS, 1% Low, 0.1% Low, frame-time waveform, and live CPU/GPU load capacity bars.',
    patch: {
      statsHudLayout: 'horizontal',
      statsHudCorner: 'top-left',
      statsHudMetrics: {
        fps: true,
        fps1Low: true,
        fps01Low: true,
        frameTimeMs: true,
        cpuUsage: true,
        cpuTemp: false,
        gpuUsage: true,
        gpuTemp: false,
        ram: false,
        sparkline: true,
        microBars: true,
        gameProfile: true
      }
    }
  },
  {
    id: 'vertical-corner',
    code: 'OPTION D',
    name: 'Compact Vertical Corner Stack',
    summary: 'Boxless vertical readout in Top-Left corner with crisp drop-shadow halo text and stacked % capacity bars.',
    patch: {
      statsHudLayout: 'vertical',
      statsHudCorner: 'top-left',
      statsHudMetrics: {
        fps: true,
        fps1Low: true,
        fps01Low: false,
        frameTimeMs: false,
        cpuUsage: true,
        cpuTemp: true,
        gpuUsage: true,
        gpuTemp: true,
        ram: true,
        sparkline: false,
        microBars: true,
        gameProfile: false
      }
    }
  },
  {
    id: 'minimal-fps',
    code: 'OPTION E',
    name: 'Ultra-Minimal FPS + Frame Time Only',
    summary: 'Zero-clutter minimalist counter displaying only live FPS, 1% Low, and frame time (ms) in the top corner.',
    patch: {
      statsHudLayout: 'horizontal',
      statsHudCorner: 'top-right',
      statsHudMetrics: {
        fps: true,
        fps1Low: true,
        fps01Low: false,
        frameTimeMs: true,
        cpuUsage: false,
        cpuTemp: false,
        gpuUsage: false,
        gpuTemp: false,
        ram: false,
        sparkline: false,
        microBars: false,
        gameProfile: false
      }
    }
  }
];

const SIMULATED_LOAD_PRESETS = {
  low: { label: 'Low Load', fps: 240, low1: 224, low01: 206, ms: '4.2ms', cpu: 28, cpuTemp: '46°C', gpu: 42, gpuTemp: '51°C', ram: 34, ramText: '10.9G' },
  gaming: { label: 'Gaming', fps: 164, low1: 141, low01: 122, ms: '6.1ms', cpu: 44, cpuTemp: '56°C', gpu: 76, gpuTemp: '65°C', ram: 54, ramText: '17.3G' },
  heavy: { label: 'Heavy 4K', fps: 112, low1: 89, low01: 74, ms: '8.9ms', cpu: 86, cpuTemp: '74°C', gpu: 95, gpuTemp: '78°C', ram: 88, ramText: '28.2G' }
};

function HudPreviewStage({ styleId, simLoad }) {
  const s = SIMULATED_LOAD_PRESETS[simLoad] || SIMULATED_LOAD_PRESETS.gaming;
  const captionPos =
    styleId === 'side-stack'
      ? 'top-2.5 left-2.5 text-left'
      : styleId === 'vertical-corner'
        ? 'top-2.5 right-2.5 text-right'
        : styleId === 'esports-framepacing'
          ? 'bottom-2 right-2.5 text-right'
          : 'bottom-2 left-2.5 text-left';
  return (
    <div
      className="relative h-[156px] w-full rounded-xl overflow-hidden border border-white/10 select-none"
      style={{
        background: 'radial-gradient(circle at 24% 32%, rgba(30,58,138,0.42), rgba(7,10,18,0.96) 66%), linear-gradient(135deg, #0b1120 0%, #05070e 100%)'
      }}
    >
      {/* Subtle simulated gameplay horizon grid so HUD legibility is clear */}
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage: 'linear-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.16) 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }}
      />
      <div
        className={`absolute ${captionPos} text-[9px] font-mono text-slate-400/75 pointer-events-none`}
      >
        1440p · 0% Blur
      </div>

      {styleId === 'side-stack' && (
        <div
          className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-2 flex flex-col items-end gap-1.5 rounded-l-md border-r-2 border-cyan-300"
          style={{ background: 'linear-gradient(270deg, rgba(4,6,12,0.72) 0%, rgba(4,6,12,0.16) 100%)' }}
        >
          <div className="flex items-baseline gap-1 font-mono tabular-nums leading-none">
            <span className="text-[9px] font-bold text-slate-300">FPS</span>
            <span className="text-sm font-black text-[#22f3c4]">{s.fps}</span>
            <span className="text-[9px] font-bold text-cyan-200">1% {s.low1}</span>
          </div>
          <CapacityMicroBar label="CPU" pct={s.cpu} temp={s.cpuTemp} widthClass="w-24" />
          <CapacityMicroBar label="GPU" pct={s.gpu} temp={s.gpuTemp} widthClass="w-24" />
          <CapacityMicroBar label="RAM" pct={s.ram} extraText={s.ramText} widthClass="w-24" />
        </div>
      )}

      {styleId === 'horizontal-pro' && (
        <div className="absolute top-2.5 right-2.5 left-2.5 flex flex-wrap items-center justify-end gap-2.5 px-2 py-1 font-mono tabular-nums">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[9px] font-bold text-slate-300">FPS</span>
            <span className="text-sm font-black text-[#22f3c4]">{s.fps}</span>
            <svg viewBox="0 0 42 12" className="w-9 h-3 self-center">
              <polyline fill="none" stroke="#22f3c4" strokeWidth="1.5" points="0,8 6,7 12,8 18,5 24,8 30,7 36,6 42,7" />
            </svg>
            <span className="text-[9.5px] font-bold text-cyan-200">{s.ms}</span>
          </div>
          <span className="w-px h-4 bg-white/25" />
          <CapacityMicroBar label="CPU" pct={s.cpu} temp={s.cpuTemp.replace('C', '')} widthClass="w-16" />
          <CapacityMicroBar label="GPU" pct={s.gpu} temp={s.gpuTemp.replace('C', '')} widthClass="w-16" />
          <CapacityMicroBar label="RAM" pct={s.ram} widthClass="w-14" />
        </div>
      )}

      {styleId === 'esports-framepacing' && (
        <div className="absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-center gap-2.5 px-2 py-1 font-mono tabular-nums">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[9px] font-bold text-amber-300">★ VALORANT</span>
            <span className="text-sm font-black text-[#22f3c4]">{s.fps}</span>
            <span className="text-[9px] font-bold text-cyan-200">1% {s.low1}</span>
            <span className="text-[9px] font-bold text-amber-300">0.1% {s.low01}</span>
          </div>
          <svg viewBox="0 0 54 14" className="w-12 h-3.5">
            <polyline fill="none" stroke="#22f3c4" strokeWidth="1.6" points="0,9 9,8 18,9 27,8 36,6 45,8 54,8" />
          </svg>
          <CapacityMicroBar label="CPU" pct={s.cpu} widthClass="w-16" />
          <CapacityMicroBar label="GPU" pct={s.gpu} widthClass="w-16" />
        </div>
      )}

      {styleId === 'vertical-corner' && (
        <div className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1.5 px-1.5 py-1">
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums leading-none">
            <span className="text-[9px] font-bold text-slate-300">FPS</span>
            <span className="text-sm font-black text-[#22f3c4]">{s.fps}</span>
            <span className="text-[9px] font-bold text-cyan-200">1% {s.low1}</span>
          </div>
          <CapacityMicroBar label="CPU" pct={s.cpu} temp={s.cpuTemp} widthClass="w-24" />
          <CapacityMicroBar label="GPU" pct={s.gpu} temp={s.gpuTemp} widthClass="w-24" />
          <CapacityMicroBar label="RAM" pct={s.ram} extraText={s.ramText} widthClass="w-24" />
        </div>
      )}

      {styleId === 'minimal-fps' && (
        <div className="absolute top-3 right-3 flex items-baseline gap-2.5 font-mono tabular-nums px-2 py-1">
          <span className="text-[10px] font-bold text-slate-300">FPS</span>
          <span className="text-base font-black text-[#22f3c4]">{s.fps}</span>
          <span className="text-[10px] font-bold text-cyan-200">1% {s.low1}</span>
          <span className="text-[10px] font-bold text-slate-300">{s.ms}</span>
        </div>
      )}
    </div>
  );
}

export default function HudStyleGallery({ onLog }) {
  const { showToast } = useActionModal();
  const [selectedStyleId, setSelectedStyleId] = useState('side-stack');
  const [applyingId, setApplyingId] = useState('');
  const [simLoad, setSimLoad] = useState('gaming');

  useEffect(() => {
    let active = true;
    window.electronAPI?.getTraySettings?.().then((s) => {
      if (!active || !s) return;
      if (s.statsHudLayout === 'side-stack') {
        setSelectedStyleId('side-stack');
      } else if (s.statsHudLayout === 'vertical') {
        setSelectedStyleId('vertical-corner');
      } else if (s.statsHudMetrics?.fps01Low) {
        setSelectedStyleId('esports-framepacing');
      } else if (s.statsHudMetrics && s.statsHudMetrics.cpuUsage === false && s.statsHudMetrics.gpuUsage === false) {
        setSelectedStyleId('minimal-fps');
      } else {
        setSelectedStyleId('horizontal-pro');
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const handleApplyStyle = useCallback(async (option) => {
    setApplyingId(option.id);
    try {
      await window.electronAPI?.updateTraySettings?.({
        showStatsOverlay: true,
        ...option.patch
      });
      setSelectedStyleId(option.id);
      showToast?.({
        title: `HUD Style Applied: ${option.name}`,
        message: 'Live in-game overlay updated with zero-blur rendering and % filled CPU/GPU capacity bars.',
        type: 'success',
        statusLabel: 'HUD UPDATED'
      });
      onLog?.({
        title: 'HUD Style Updated',
        type: 'success',
        message: `Switched overlay preset to ${option.name} (${option.patch.statsHudLayout} · ${option.patch.statsHudCorner}).`
      });
    } finally {
      setApplyingId('');
    }
  }, [onLog, showToast]);

  return (
    <div data-hud-style-gallery="true" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-emerald-400/35">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-300 shrink-0" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Interactive In-Game HUD Style Chooser
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare live browser-rendered HUD layouts below — every CPU, GPU, and RAM micro-bar shows exact % color-coded load against remaining available capacity. Click any style to apply.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="chrono-well p-1 rounded-xl border border-white/10 flex items-center gap-1" role="group" aria-label="Simulate hardware load">
            {Object.entries(SIMULATED_LOAD_PRESETS).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSimLoad(key)}
                className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition cursor-pointer ${
                  simLoad === key ? 'chrono-btn' : 'text-slate-300 hover:text-white'
                }`}
              >
                {cfg.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2.5 text-[10px] font-mono text-slate-300">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-1.5 rounded-full bg-emerald-500 inline-block" /> &lt;60%</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-1.5 rounded-full bg-amber-500 inline-block" /> 60–84%</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-1.5 rounded-full bg-rose-500 inline-block" /> 85%+</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {HUD_STYLE_OPTIONS.map((option) => {
          const isActive = selectedStyleId === option.id;
          return (
            <div
              key={option.id}
              data-hud-style-card={option.id}
              data-hud-active={isActive ? 'true' : 'false'}
              onClick={() => handleApplyStyle(option)}
              className={`rounded-2xl p-3 flex flex-col justify-between gap-3 border transition-colors cursor-pointer ${
                isActive
                  ? 'border-cyan-400/70 bg-cyan-950/20 shadow-[0_0_24px_rgba(34,211,238,0.14)]'
                  : 'border-white/10 bg-black/30 hover:border-white/25'
              }`}
            >
              <div className="space-y-2.5">
                <HudPreviewStage styleId={option.id} simLoad={simLoad} />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold text-cyan-300 tracking-wider">{option.code}</span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300">
                        <Check className="w-3 h-3" /> ACTIVE
                      </span>
                    )}
                  </div>
                  <h4 className="text-xs font-extrabold text-white mt-0.5">{option.name}</h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed mt-1">{option.summary}</p>
                </div>
              </div>

              <button
                type="button"
                aria-pressed={isActive}
                disabled={applyingId === option.id}
                onClick={(e) => {
                  e.stopPropagation();
                  handleApplyStyle(option);
                }}
                className={`w-full py-2 px-3 rounded-xl text-[11px] font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  isActive
                    ? 'chrono-btn text-white'
                    : 'chrono-btn-subtle border border-white/15 text-slate-200 hover:text-white'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{isActive ? 'ACTIVE HUD STYLE' : 'APPLY THIS HUD STYLE'}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
