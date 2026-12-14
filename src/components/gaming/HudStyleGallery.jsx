import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Check, Monitor, Layers, Gauge } from 'lucide-react';
import { useActionModal } from '../../context/ActionModalContext';

const FONT_SIZE_OPTIONS = [
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
  { id: 'xlarge', label: 'X-Large' }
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

function resolveActiveStyleId(s) {
  if (!s) return 'side-stack';
  if (s.statsHudLayout === 'side-stack') return 'side-stack';
  if (s.statsHudLayout === 'vertical') return 'vertical-corner';
  if (s.statsHudMetrics?.fps01Low) return 'esports-framepacing';
  if (s.statsHudMetrics && s.statsHudMetrics.cpuUsage === false && s.statsHudMetrics.gpuUsage === false) {
    return 'minimal-fps';
  }
  return 'horizontal-pro';
}

export default function HudStyleGallery({
  onLog,
  isAdmin = false,
  traySettings: propTraySettings,
  onUpdateTraySetting,
  isOverlayEnabled: propOverlayEnabled,
  onToggleOverlay,
  isNetOverlayEnabled: propNetOverlayEnabled,
  onToggleNetOverlay
}) {
  const { showToast } = useActionModal();
  const [localSettings, setLocalSettings] = useState(null);
  const [localOverlayEnabled, setLocalOverlayEnabled] = useState(false);
  const [hwStats, setHwStats] = useState(null);
  const [hotkeyError, setHotkeyError] = useState('');
  const [applyingId, setApplyingId] = useState('');
  const [simLoad, setSimLoad] = useState('gaming');

  const traySettings = propTraySettings || localSettings || {
    hudFontSize: 'medium',
    statsHudCorner: 'top-right',
    statsHudLayout: 'horizontal',
    netHudCorner: 'bottom-left',
    hudOpacity: 1.0,
    hudToggleHotkey: 'Alt+Shift+O',
    statsHudMetrics: DEFAULT_STATS_METRICS,
    netHudMetrics: DEFAULT_NET_METRICS,
    showTraySpeedWidget: true
  };
  const isOverlayEnabled = typeof propOverlayEnabled === 'boolean' ? propOverlayEnabled : localOverlayEnabled;
  const isNetOverlayEnabled = typeof propNetOverlayEnabled === 'boolean'
    ? propNetOverlayEnabled
    : traySettings.showTraySpeedWidget !== false;
  const selectedStyleId = resolveActiveStyleId(traySettings);

  useEffect(() => {
    let active = true;
    if (!propTraySettings) {
      window.electronAPI?.getTraySettings?.().then((s) => {
        if (active && s) setLocalSettings(s);
      }).catch(() => {});
    }
    if (typeof propOverlayEnabled !== 'boolean') {
      window.electronAPI?.getOverlayState?.().then((ov) => {
        if (active && typeof ov === 'boolean') setLocalOverlayEnabled(ov);
      }).catch(() => {});
    }
    window.electronAPI?.getHardwareStats?.().then((hw) => {
      if (active && hw) setHwStats(hw);
    }).catch(() => {});
    return () => { active = false; };
  }, [propTraySettings, propOverlayEnabled]);

  const applySettingPatch = useCallback(async (partial) => {
    if (onUpdateTraySetting) {
      return await onUpdateTraySetting(partial);
    }
    setLocalSettings((prev) => ({
      ...(prev || {}),
      ...partial,
      ...(partial.statsHudMetrics ? { statsHudMetrics: { ...(prev?.statsHudMetrics || DEFAULT_STATS_METRICS), ...partial.statsHudMetrics } } : {}),
      ...(partial.netHudMetrics ? { netHudMetrics: { ...(prev?.netHudMetrics || DEFAULT_NET_METRICS), ...partial.netHudMetrics } } : {})
    }));
    return await window.electronAPI?.updateTraySettings?.(partial);
  }, [onUpdateTraySetting]);

  const handleToggleStatsHud = useCallback(async () => {
    if (onToggleOverlay) {
      await onToggleOverlay();
      return;
    }
    const next = !isOverlayEnabled;
    const res = await window.electronAPI?.toggleStatsOverlay?.(next);
    setLocalOverlayEnabled(typeof res === 'boolean' ? res : next);
  }, [onToggleOverlay, isOverlayEnabled]);

  const handleToggleNetHud = useCallback(async () => {
    if (onToggleNetOverlay) {
      onToggleNetOverlay();
      return;
    }
    await applySettingPatch({ showTraySpeedWidget: !isNetOverlayEnabled });
  }, [onToggleNetOverlay, applySettingPatch, isNetOverlayEnabled]);

  const handleApplyStyle = useCallback(async (option) => {
    setApplyingId(option.id);
    try {
      await applySettingPatch({
        showStatsOverlay: true,
        ...option.patch
      });
      if (typeof propOverlayEnabled !== 'boolean') {
        setLocalOverlayEnabled(true);
      }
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
  }, [applySettingPatch, propOverlayEnabled, onLog, showToast]);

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
    applySettingPatch({ statsHudMetrics: nextStats });
  };

  const handleToggleNetMetric = (key, checked) => {
    const nextNet = { ...netMetricsRef.current, [key]: checked };
    netMetricsRef.current = nextNet;
    applySettingPatch({ netHudMetrics: nextNet });
  };

  const handleApplyHotkey = async (nextKey) => {
    setHotkeyError('');
    const res = await applySettingPatch({ hudToggleHotkey: nextKey });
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

  return (
    <div className="space-y-5">
      <div data-hud-style-gallery="true" data-search-target="gaming-hud-studio" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-emerald-400/35">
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

      {/* Unified Live HUD Placement, Metrics, Opacity, Font Size & Hotkey Controls */}
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Overlay Placement, Metrics, Font Size &amp; Hotkey Controls
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Fine-tune screen zone anchoring, edge nudges, visible metrics, opacity, font scale, and global toggle shortcut — 100% user-mode and anti-cheat safe.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applySettingPatch({ statsHudCorner: 'top-right', netHudCorner: 'bottom-left', statsHudOffsetX: 0, statsHudOffsetY: 96, netHudOffsetX: 0, netHudOffsetY: 64 })}
              className="text-[10.5px] font-mono font-bold px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/15 text-slate-200 hover:text-white cursor-pointer"
              title="Offsets HUDs cleanly below/above typical corner minimaps & kill feeds"
            >
              Clear Minimap Safe-Zone
            </button>
            <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border bg-emerald-950/75 text-emerald-300 border-emerald-500/45">
              ANTI-CHEAT SAFE · 0 INJECTION
            </span>
          </div>
        </div>

        {/* Font Size, Opacity & Global Hotkey Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
            <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-300 uppercase tracking-wider">
              <span>Overlay Font Size</span>
              <span className="text-[9.5px] text-slate-400 font-normal">FPS &amp; Net HUDs</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 bg-black/45 p-1 rounded-xl border border-white/10" role="group" aria-label="Overlay font size">
              {FONT_SIZE_OPTIONS.map((opt) => {
                const active = activeFontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => applySettingPatch({ hudFontSize: opt.id })}
                    className={`py-1.5 rounded-lg text-[10.5px] font-mono font-bold transition cursor-pointer ${
                      active ? 'chrono-btn' : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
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
              onChange={(e) => applySettingPatch({ hudOpacity: Number(e.target.value) })}
              className="w-full accent-[#ff5500] cursor-pointer"
            />
          </div>

          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <label htmlFor="hud-hotkey-input" className="text-slate-300 font-bold uppercase tracking-wider">
                Stats HUD Global Hotkey
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleApplyHotkey('Alt+Shift+O')}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyHotkey('')}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-rose-950/60 text-slate-400 hover:text-rose-200 cursor-pointer"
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
              className="w-full bg-[#07090e] border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono font-bold text-cyan-300 focus:outline-none focus-visible:outline-2 focus-visible:outline-[#ff5500] cursor-pointer"
            />
            {hotkeyError && (
              <div className="text-[9.5px] font-mono text-amber-300 leading-snug">{hotkeyError}</div>
            )}
          </div>
        </div>

        {/* Stats HUD & Net HUD Split Panels */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* Stats HUD Block */}
          <div data-testid="stats-hud-settings-block" className="chrono-well border border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleToggleStatsHud}
                title="Anti-cheat safe desktop & Borderless Fullscreen HUD"
                className="flex-1 flex items-center justify-between hover:bg-white/[0.04] p-1.5 rounded-lg transition cursor-pointer"
              >
                <span className="flex items-center space-x-2 text-slate-100 text-xs font-bold">
                  <Monitor className="w-4 h-4 text-[#22f3c4]" />
                  <span>In-Game Stats HUD</span>
                </span>
                <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${
                  isOverlayEnabled
                    ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                    : 'bg-black/40 text-slate-400 border-white/10'
                }`}>
                  {isOverlayEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-12 gap-3 items-center pt-2 border-t border-white/[0.06]">
              <div className="col-span-6 grid grid-cols-3 gap-1 bg-black/55 p-1.5 rounded-lg border border-white/10" role="group" aria-label="Stats HUD 8-zone anchor">
                {HUD_GRID_CELLS.map((cellId) => {
                  if (cellId === '__game__') {
                    return (
                      <span key="stats-game" className="text-[8px] font-mono text-slate-500 flex items-center justify-center uppercase select-none">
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
                      onClick={() => applySettingPatch({ statsHudCorner: cellId })}
                      className={`py-1 rounded text-[9.5px] font-mono font-bold cursor-pointer transition ${
                        active ? 'bg-[#ff5500] text-white' : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {opt.short}
                    </button>
                  );
                })}
              </div>
              <div className="col-span-6 space-y-1.5 font-mono text-[10px]">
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
                  onChange={(e) => applySettingPatch({ statsHudOffsetX: Number(e.target.value) })}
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
                  onChange={(e) => applySettingPatch({ statsHudOffsetY: Number(e.target.value) })}
                  className="w-full accent-[#ff5500] cursor-pointer h-1.5"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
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
                      onClick={() => applySettingPatch({ statsHudLayout: opt.id })}
                      className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition ${
                        active ? 'bg-[#ff5500] text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-2 gap-y-0.5 pt-2 border-t border-white/[0.06]">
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
              <div className="text-[10px] font-mono text-amber-300">
                All Stats HUD metrics unticked — window auto-hidden until a metric is checked.
              </div>
            )}
          </div>

          {/* Live Net Traffic HUD Block */}
          <div data-testid="net-hud-settings-block" className="chrono-well border border-white/10 rounded-xl p-3.5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleToggleNetHud}
                  className="flex-1 flex items-center justify-between hover:bg-white/[0.04] p-1.5 rounded-lg transition cursor-pointer"
                >
                  <span className="flex items-center space-x-2 text-slate-100 text-xs font-bold">
                    <Gauge className="w-4 h-4 text-[#ff7029]" />
                    <span>Live Net Traffic HUD</span>
                  </span>
                  <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${
                    isNetOverlayEnabled
                      ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                      : 'bg-black/40 text-slate-400 border-white/10'
                  }`}>
                    {isNetOverlayEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-12 gap-3 items-center pt-2 border-t border-white/[0.06]">
                <div className="col-span-6 grid grid-cols-3 gap-1 bg-black/55 p-1.5 rounded-lg border border-white/10" role="group" aria-label="Net HUD 8-zone anchor">
                  {HUD_GRID_CELLS.map((cellId) => {
                    if (cellId === '__game__') {
                      return (
                        <span key="net-game" className="text-[8px] font-mono text-slate-500 flex items-center justify-center uppercase select-none">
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
                        onClick={() => applySettingPatch({ netHudCorner: cellId })}
                        className={`py-1 rounded text-[9.5px] font-mono font-bold cursor-pointer transition ${
                          active ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {opt.short}
                      </button>
                    );
                  })}
                </div>
                <div className="col-span-6 space-y-1.5 font-mono text-[10px]">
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
                    onChange={(e) => applySettingPatch({ netHudOffsetX: Number(e.target.value) })}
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
                    onChange={(e) => applySettingPatch({ netHudOffsetY: Number(e.target.value) })}
                    className="w-full accent-cyan-400 cursor-pointer h-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2 border-t border-white/[0.06]">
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
                <div className="text-[10px] font-mono text-amber-300">
                  All Net HUD metrics unticked — window auto-hidden until a metric is checked.
                </div>
              )}
            </div>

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
                className="w-full text-left bg-amber-950/45 hover:bg-amber-900/55 border border-amber-500/40 rounded-lg p-2.5 text-[10.5px] font-mono text-amber-200 transition cursor-pointer"
              >
                <div className="font-bold text-amber-300">
                  {isAdmin ? 'Enable Performance Log Users (ETW FPS)' : 'Elevate Once for Standalone ETW FPS'}
                </div>
                <div className="text-[9.5px] text-amber-200/80 mt-0.5">
                  Driverless Windows DXGI/Vulkan trace (zero injection, anti-cheat safe)
                </div>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
