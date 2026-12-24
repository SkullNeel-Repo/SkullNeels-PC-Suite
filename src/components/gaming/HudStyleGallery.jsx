import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Monitor, Layers, Gauge, RotateCcw } from 'lucide-react';
import { useActionModal } from '../../context/ActionModalContext';

const DEFAULT_HOTKEY = 'Alt+Shift+P';

const MODE_OPTIONS = [
  { id: 'compact', step: '1st Press', label: 'Compact', sub: 'Enigma × Vodka slim glass pill' },
  { id: 'important', step: '2nd Press', label: 'Important', sub: 'LMB × Vodka tactical glass card' },
  { id: 'detailed', step: '3rd Press', label: 'Detailed', sub: 'Vodka × LMB × Enigma full deck' },
  { id: 'off', step: '4th Press', label: 'Off', sub: '5th press turns back on to Compact' }
];

const NEXT_MODE_MAP = {
  off: 'compact',
  compact: 'important',
  important: 'detailed',
  detailed: 'off'
};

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

const NET_METRIC_CONTROLS = [
  { key: 'download', label: 'Download (↓)' },
  { key: 'upload', label: 'Upload (↑)' },
  { key: 'sessionTotal', label: 'Session Total' },
  { key: 'sparkline', label: 'Activity Sparkline' },
  { key: 'autoDimIdle', label: 'Auto-Dim Idle' },
  { key: 'ping', label: 'Live Ping (ms)' }
];

const VISUAL_ONLY_HUD_KEYS = new Set(['sparkline', 'microBars', 'autoDimIdle']);

const DEFAULT_NET_METRICS = {
  download: true,
  upload: true,
  sessionTotal: true,
  sparkline: true,
  autoDimIdle: true,
  ping: false
};

const PREVIEW_SCENARIOS = {
  online: {
    label: 'Online FPS (CS2)',
    gameName: 'Counter-Strike 2',
    fps: 184,
    ft: 5.4,
    low1: 146,
    low01: 121,
    longest: 9.8,
    gpu: 72,
    cpu: 54,
    whole: 63,
    busiest: 78,
    ramPct: 44,
    ramGb: 14.1,
    ramTotalGb: 32,
    vramUsed: 5.4,
    vramTotal: 12,
    cpuTemp: 62,
    gpuTemp: 61,
    pingMs: 14,
    powerPlan: 'Ultimate Performance',
    priority: 'High Foreground',
    ultraMode: 'Active',
    advTone: 'good',
    advTitle: 'Balanced frame pacing',
    advHint: 'CPU & GPU headroom healthy for competitive play',
    spark: [5.2, 5.5, 5.4, 5.3, 5.8, 5.4, 5.2, 5.6, 5.4, 5.3, 5.5, 5.4, 5.2, 5.4]
  },
  story: {
    label: 'Story (Cyberpunk)',
    gameName: 'Cyberpunk 2077',
    fps: 54,
    ft: 18.5,
    low1: 43,
    low01: 35,
    longest: 28.4,
    gpu: 98,
    cpu: 41,
    whole: 70,
    busiest: 56,
    ramPct: 58,
    ramGb: 18.6,
    ramTotalGb: 32,
    vramUsed: 10.6,
    vramTotal: 12,
    cpuTemp: 68,
    gpuTemp: 79,
    pingMs: null,
    powerPlan: 'High Performance',
    priority: 'High Foreground',
    ultraMode: 'Partial',
    advTone: 'amber',
    advTitle: 'GPU is the limit',
    advHint: 'Lower upscaling, shadows, or ray tracing',
    spark: [17.4, 18.2, 19.8, 17.9, 21.2, 18.1, 18.9, 22.1, 18.5, 17.8, 19.4, 18.3, 18.6, 18.5]
  },
  drop: {
    label: 'Heavy Drop (GTA VI)',
    gameName: 'GTA VI',
    fps: 26,
    ft: 38.5,
    low1: 19,
    low01: 15,
    longest: 52.1,
    gpu: 99,
    cpu: 91,
    whole: 95,
    busiest: 97,
    ramPct: 89,
    ramGb: 28.5,
    ramTotalGb: 32,
    vramUsed: 11.7,
    vramTotal: 12,
    cpuTemp: 87,
    gpuTemp: 88,
    pingMs: null,
    powerPlan: 'Ultimate Performance',
    priority: 'High Foreground',
    ultraMode: 'Active',
    advTone: 'danger',
    advTitle: 'High system pressure',
    advHint: 'Close background apps or lower draw distance',
    spark: [34.2, 39.4, 37.1, 44.8, 36.5, 41.2, 38.8, 49.0, 39.2, 37.6, 42.5, 38.1, 39.0, 38.5]
  },
  idle: {
    label: 'Idle / Desktop (Blank)',
    gameName: '',
    fps: 0,
    ft: 0,
    low1: 0,
    low01: 0,
    longest: 0,
    gpu: 6,
    cpu: 12,
    whole: 9,
    busiest: 18,
    ramPct: 31,
    ramGb: 9.9,
    ramTotalGb: 32,
    vramUsed: 0,
    vramTotal: 0,
    cpuTemp: 41,
    gpuTemp: 38,
    pingMs: null,
    powerPlan: 'Balanced',
    priority: 'Balanced',
    ultraMode: 'Off',
    advTone: 'neutral',
    advTitle: 'System telemetry ready',
    advHint: 'Launch a game to capture live frame pacing',
    spark: [0, 0, 0, 0, 0, 0, 0, 0]
  },
  framegen: {
    label: 'Frame Gen (FG)',
    gameName: 'Cyberpunk 2077',
    fps: 120,
    renderedFps: 60,
    frameGenActive: true,
    ft: 16.6,
    low1: 52,
    low01: 44,
    longest: 24.8,
    gpu: 88,
    cpu: 49,
    whole: 69,
    busiest: 72,
    ramPct: 48,
    ramGb: 15.4,
    ramTotalGb: 32,
    vramUsed: 10.6,
    vramTotal: 12,
    cpuTemp: 66,
    gpuTemp: 69,
    pingMs: null,
    powerPlan: 'Ultimate Performance',
    priority: 'High Foreground',
    ultraMode: 'Active',
    advTone: 'good',
    advTitle: 'Frame Generation detected',
    advHint: 'Extra frames inserted between rendered frames',
    spark: [16.4, 16.8, 16.5, 16.9, 16.3, 17.1, 16.5, 16.6]
  }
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
  const n = Number(pct) || 0;
  if (n >= 85) return '#ef4444';
  if (n >= 60) return '#f59e0b';
  return '#22c55e';
}

function getFpsColor(fps) {
  if (!fps) return '#cbd5e1';
  if (fps < 30) return '#f87171';
  if (fps < 60) return '#fbbf24';
  if (fps >= 120) return '#4ade80';
  return '#f8fafc';
}

function getFtColor(ms) {
  if (!ms) return '#cbd5e1';
  if (ms > 33.4) return '#f87171';
  if (ms > 16.8) return '#fbbf24';
  if (ms <= 8.5) return '#4ade80';
  return '#f8fafc';
}

function getTempColor(t) {
  if (!t) return '#cbd5e1';
  if (t >= 85) return '#fca5a5';
  if (t >= 70) return '#fde68a';
  return '#86efac';
}

function getPingColor(ms) {
  if (!ms) return '#cbd5e1';
  if (ms >= 80) return '#fca5a5';
  if (ms >= 40) return '#fde68a';
  return '#86efac';
}

function getRailColor(tone, ft) {
  if (tone === 'danger' || (ft > 33.4)) return '#ef4444';
  if (tone === 'amber' || (ft > 16.8)) return '#f59e0b';
  if (tone === 'good') return '#22c55e';
  return '#22d3ee';
}

function SparkArea({ samples, w, h, ft }) {
  const active = samples && samples.some((v) => v > 0);
  const stroke = !active ? '#64748b' : ft > 33.4 ? '#f87171' : ft > 16.8 ? '#fb923c' : ft <= 8.5 ? '#4ade80' : '#22d3ee';
  const fill = !active ? 'rgba(100,116,139,0.12)' : ft > 33.4 ? 'rgba(248,113,113,0.24)' : ft > 16.8 ? 'rgba(249,115,22,0.26)' : ft <= 8.5 ? 'rgba(74,222,128,0.22)' : 'rgba(34,211,238,0.22)';
  const maxVal = active ? Math.max(16, Math.ceil(Math.max(...samples) * 1.15)) : 33;
  const step = w / Math.max(1, samples.length - 1);
  const pts = active
    ? samples.map((v, i) => `${(i * step).toFixed(1)},${((h - 3) - Math.max(0, Math.min(1, v / maxVal)) * (h - 6)).toFixed(1)}`).join(' ')
    : `0,${h - 3} ${w},${h - 3}`;
  const area = `0,${h} ${pts} ${w},${h}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="block w-full h-full rounded bg-white/[0.04]">
      <polygon points={area} fill={fill} />
      <polyline points={pts} fill="none" stroke={stroke} strokeWidth="1.7" />
    </svg>
  );
}

function computeFrameGenPreview(fps, renderedFpsRaw, flag) {
  const hasFps = Number(fps) > 0;
  if (!hasFps) return { renderedFps: null, isFgActive: false, ratio: null, badgeText: '', tooltip: '' };
  const displayed = Math.round(Number(fps));
  const rendered = Number(renderedFpsRaw) > 0 ? Math.round(Number(renderedFpsRaw)) : displayed;
  const rawRatio = rendered > 0 ? displayed / rendered : 1;
  const isFgActive = Boolean(flag || (rendered > 0 && rawRatio >= 1.30 && (displayed - rendered) >= 8));
  if (!isFgActive) return { renderedFps: rendered, isFgActive: false, ratio: 1, badgeText: '', tooltip: '' };
  let mult = null;
  if (rendered > 0 && rawRatio >= 1.30) {
    let bestErr = Infinity;
    for (const cand of [2, 3, 4, 5, 6]) {
      const relErr = Math.abs(rawRatio - cand) / cand;
      if (relErr <= 0.12 && relErr < bestErr) {
        mult = cand;
        bestErr = relErr;
      }
    }
  }
  const ratio = Number(rawRatio.toFixed(2));
  return {
    renderedFps: rendered,
    isFgActive: true,
    ratio,
    badgeText: mult ? `FG ${mult}x` : 'FG',
    tooltip: `Displayed ${displayed} / Rendered ${rendered} FPS (~${ratio.toFixed(2)}x)`
  };
}

function DeckCardPreview({ mode, scenario, scale, opacity, activeHotkey }) {
  const s = PREVIEW_SCENARIOS[scenario] || PREVIEW_SCENARIOS.online;
  const hasFps = s.fps > 0;
  const fg = computeFrameGenPreview(s.fps, s.renderedFps, s.frameGenActive);
  const renderedFps = fg.renderedFps ?? s.fps;
  const isFgActive = fg.isFgActive;
  const hasGame = Boolean(s.gameName);
  const rail = getRailColor(s.advTone, s.ft);
  const hasVram = s.vramTotal > 0;
  const vramPct = hasVram ? Math.round((s.vramUsed / s.vramTotal) * 100) : 0;

  if (mode === 'off') {
    return (
      <div
        data-testid="hud-deck-preview"
        data-hud-preview-mode="off"
        className="px-3.5 py-2 rounded-lg border border-dashed border-white/25 bg-black/55 font-mono text-[11px] text-slate-300"
      >
        HUD OFF — press <strong className="text-cyan-300">{activeHotkey || 'button'}</strong> to turn ON (Compact)
      </div>
    );
  }

  if (mode === 'compact') {
    return (
      <div
        data-testid="hud-deck-preview"
        data-hud-preview-mode="compact"
        className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full border border-white/25 whitespace-nowrap font-mono"
        style={{
          background: 'linear-gradient(90deg, rgba(8,12,19,0.76) 0%, rgba(12,17,26,0.70) 100%)',
          backdropFilter: 'blur(14px) saturate(140%)',
          WebkitBackdropFilter: 'blur(14px) saturate(140%)',
          boxShadow: '0 6px 20px rgba(0,0,0,0.50), inset 0 1px 0 rgba(255,255,255,0.14)',
          borderLeft: `2.5px solid ${rail}`,
          textShadow: '0 1px 2px rgba(0,0,0,0.85)',
          opacity,
          zoom: scale
        }}
      >
        <img src="/logo.png" alt="Suite" className="w-5 h-5 rounded object-cover opacity-95 shrink-0 ring-1 ring-white/20" />
        {hasGame && <span className="font-sans font-extrabold text-[11.5px] text-slate-50 tracking-wide">{s.gameName}</span>}
        {hasGame && <span className="w-px h-3.5 bg-white/20" />}
        <span className="inline-flex items-baseline gap-1">
          <span className="italic font-black text-[14px]" style={{ color: getFpsColor(s.fps) }}>{hasFps ? s.fps : '--'}</span>
          <span className="text-[9.5px] text-slate-300/80">FPS</span>
        </span>
        {isFgActive && (
          <span title={fg.tooltip} className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wider leading-none text-amber-200 bg-amber-500/20 border border-amber-400/50">
            {fg.badgeText}
          </span>
        )}
        <span className="w-px h-3.5 bg-white/20" />
        <span className="inline-flex items-baseline gap-1 text-[11px] font-bold">
          <span className="text-[9.5px] text-slate-300/75">CPU</span>
          <span style={{ color: getLoadColor(s.cpu) }}>{s.cpu}%</span>
          {s.cpuTemp > 0 && <span className="text-[10px]" style={{ color: getTempColor(s.cpuTemp) }}>{s.cpuTemp}°C</span>}
        </span>
        <span className="inline-flex items-baseline gap-1 text-[11px] font-bold">
          <span className="text-[9.5px] text-slate-300/75">GPU</span>
          <span style={{ color: getLoadColor(s.gpu) }}>{s.gpu}%</span>
          {s.gpuTemp > 0 && <span className="text-[10px]" style={{ color: getTempColor(s.gpuTemp) }}>{s.gpuTemp}°C</span>}
        </span>
        {s.pingMs !== null && (
          <>
            <span className="w-px h-3.5 bg-white/20" />
            <span className="inline-flex items-baseline gap-1 text-[11px] font-bold">
              <span className="text-[9.5px] text-slate-300/75">PING</span>
              <span style={{ color: getPingColor(s.pingMs) }}>{s.pingMs}ms</span>
            </span>
          </>
        )}
      </div>
    );
  }

  if (mode === 'important') {
    return (
      <div
        data-testid="hud-deck-preview"
        data-hud-preview-mode="important"
        className="relative w-[274px] rounded-[10px] border border-white/25 overflow-hidden"
        style={{
          background: 'linear-gradient(165deg, rgba(8,12,19,0.78) 0%, rgba(10,15,24,0.70) 100%)',
          backdropFilter: 'blur(14px) saturate(140%)',
          WebkitBackdropFilter: 'blur(14px) saturate(140%)',
          boxShadow: '0 10px 30px rgba(0,0,0,0.54), inset 0 1px 0 rgba(255,255,255,0.14)',
          borderTop: `2px solid ${rail}`,
          textShadow: '0 1px 2px rgba(0,0,0,0.85)',
          opacity,
          zoom: scale
        }}
      >
        <img src="/logo.png" alt="" className="pointer-events-none absolute -right-3 -bottom-4 w-28 h-28 object-contain opacity-[0.06]" />
        <div className="relative z-10">
          <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
            <img src="/logo.png" alt="Suite" className="w-5 h-5 rounded object-cover opacity-95 ring-1 ring-white/20 shrink-0" />
            {hasGame && <span className="text-[11.5px] font-extrabold text-white truncate">{s.gameName}</span>}
            {hasFps && <span className="ml-auto text-[10px] font-mono text-slate-300/70">LIVE</span>}
          </div>
          <div className="flex items-end justify-between px-3 pb-2 gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[36px] font-black italic leading-none tracking-tight" style={{ color: getFpsColor(s.fps) }}>
                {hasFps ? s.fps : '--'}
              </span>
              <span className="text-[11.5px] font-extrabold italic text-slate-300">FPS</span>
              {isFgActive && (
                <span title={fg.tooltip} className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-extrabold tracking-wider leading-none text-amber-200 bg-amber-500/20 border border-amber-400/50 self-center">
                  {fg.badgeText}
                </span>
              )}
            </div>
            <div className="flex gap-1.5 font-mono">
              <div className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 leading-tight">
                <div className="text-[8px] text-slate-400">1% LOW</div>
                <div className="text-[11px] font-bold" style={{ color: getFpsColor(s.low1) }}>{hasFps ? s.low1 : '--'}</div>
              </div>
              <div className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 leading-tight">
                <div className="text-[8px] text-slate-400">FRAME</div>
                <div className="text-[11px] font-bold" style={{ color: getFtColor(s.ft) }}>{hasFps ? `${s.ft.toFixed(1)}ms` : '--'}</div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 px-3 py-1.5 border-t border-white/10 font-mono text-[9.5px]">
            {[['GPU', s.gpu], ['CPU', s.cpu], ['RAM', s.ramPct]].map(([lbl, pct]) => (
              <div key={lbl} className="space-y-1">
                <div className="flex justify-between text-slate-300/80">
                  <span>{lbl}</span>
                  <strong style={{ color: getLoadColor(pct) }}>{pct}%</strong>
                </div>
                <div className="h-1 rounded-full bg-white/15 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: getLoadColor(pct) }} />
                </div>
              </div>
            ))}
          </div>
          <div className="h-[22px]">
            <SparkArea samples={s.spark} w={274} h={22} ft={s.ft} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="hud-deck-preview"
      data-hud-preview-mode="detailed"
      className="relative w-[300px] rounded-[11px] border border-white/25 p-2.5 overflow-hidden"
      style={{
        background: 'linear-gradient(175deg, rgba(8,12,19,0.80) 0%, rgba(10,14,22,0.72) 100%)',
        backdropFilter: 'blur(14px) saturate(140%)',
        WebkitBackdropFilter: 'blur(14px) saturate(140%)',
        boxShadow: '0 14px 36px rgba(0,0,0,0.58), inset 0 1px 0 rgba(255,255,255,0.14)',
        borderTop: `2px solid ${rail}`,
        textShadow: '0 1px 2px rgba(0,0,0,0.85)',
        opacity,
        zoom: scale
      }}
    >
      <img src="/logo.png" alt="" className="pointer-events-none absolute -right-3 -bottom-4 w-32 h-32 object-contain opacity-[0.06]" />
      <div className="relative z-10 space-y-1.5">
        <div className="flex items-center gap-2">
          <img src="/logo.png" alt="Suite" className="w-5 h-5 rounded object-cover opacity-95 ring-1 ring-white/20 shrink-0" />
          {hasGame && <span className="text-[12px] font-extrabold text-white truncate">{s.gameName}</span>}
        </div>
        <div className="flex items-end justify-between py-0.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[38px] font-black italic leading-none tracking-tight" style={{ color: getFpsColor(s.fps) }}>
              {hasFps ? s.fps : '--'}
            </span>
            <span className="text-[12px] font-extrabold italic text-slate-300">FPS</span>
            {isFgActive && (
              <span title={fg.tooltip} className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-extrabold tracking-wider leading-none text-amber-200 bg-amber-500/20 border border-amber-400/50 self-center">
                {fg.badgeText}
              </span>
            )}
          </div>
          <div className="text-right font-mono leading-tight space-y-0.5 pb-0.5">
            <div className="text-[9.5px] font-bold text-cyan-300">{hasFps ? 'LIVE' : 'STANDBY'}</div>
            <div className="text-[10.5px] text-slate-200">{hasFps ? `${renderedFps} rendered FPS` : '-- rendered FPS'}</div>
          </div>
        </div>
        <div className="h-px bg-white/10" />
        <div className="flex justify-between text-[10.5px] text-slate-300">
          <span>Real frame time</span>
          <strong className="font-mono" style={{ color: getFtColor(s.ft) }}>{hasFps ? `${s.ft.toFixed(1)} ms` : '-- ms'}</strong>
        </div>
        <div className="h-[46px]">
          <SparkArea samples={s.spark} w={274} h={46} ft={s.ft} />
        </div>
        <div className="grid grid-cols-3 gap-1.5 font-mono">
          <div className="px-1.5 py-1 rounded bg-white/[0.06] border border-white/10">
            <div className="text-[8px] text-slate-400">1% LOW</div>
            <div className="text-[11.5px] font-bold" style={{ color: getFpsColor(s.low1) }}>{hasFps ? s.low1 : '--'}</div>
          </div>
          <div className="px-1.5 py-1 rounded bg-white/[0.06] border border-white/10">
            <div className="text-[8px] text-slate-400">0.1% LOW</div>
            <div className="text-[11.5px] font-bold" style={{ color: getFpsColor(s.low01) }}>{hasFps ? s.low01 : '--'}</div>
          </div>
          <div className="px-1.5 py-1 rounded bg-white/[0.06] border border-white/10">
            <div className="text-[8px] text-slate-400">MAX 60S</div>
            <div className="text-[11.5px] font-bold" style={{ color: getFtColor(s.longest) }}>{hasFps ? `${s.longest.toFixed(1)}ms` : '--'}</div>
          </div>
        </div>
        <div className="px-2 py-1.5 rounded-md bg-white/[0.05] border-l-2" style={{ borderLeftColor: rail }}>
          <div className="text-[11px] font-extrabold" style={{ color: s.advTone === 'danger' ? '#fca5a5' : s.advTone === 'amber' ? '#fde68a' : s.advTone === 'good' ? '#86efac' : '#f8fafc' }}>
            {s.advTitle}
          </div>
          <div className="text-[9.5px] text-slate-300/80">{s.advHint}</div>
        </div>
        <div className="space-y-1 text-[10.5px]">
          {[
            ['GPU', s.gpu, `${s.gpu}%`],
            ['CPU', s.cpu, `${s.cpu}%`],
            ['Whole PC', s.whole, `${s.whole}%`],
            ['Busiest thread', s.busiest, `${s.busiest}%`],
            ['RAM', s.ramPct, `${s.ramGb.toFixed(1)} GB`]
          ].map(([lbl, pct, val]) => (
            <div key={lbl} className="grid grid-cols-[80px_1fr_50px] items-center gap-2">
              <span className="text-slate-300/80 truncate">{lbl}</span>
              <div className="h-[5px] rounded-full bg-white/15 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: getLoadColor(pct) }} />
              </div>
              <span className="font-mono font-bold text-right" style={{ color: getLoadColor(pct) }}>{val}</span>
            </div>
          ))}
        </div>
        <div className="h-px bg-white/10" />
        <div className="flex justify-between text-[10.5px]">
          <span className="text-slate-300/80">VRAM</span>
          <span className="font-mono font-bold" style={{ color: hasVram ? getLoadColor(vramPct) : '#cbd5e1' }}>
            {hasVram ? `${s.vramUsed.toFixed(1)} of ${s.vramTotal} GB` : 'Driver-managed'}
          </span>
        </div>
        {hasVram && (
          <div className="h-1.5 rounded bg-white/10 overflow-hidden">
            <div className="h-full rounded" style={{ width: `${vramPct}%`, background: getLoadColor(vramPct) }} />
          </div>
        )}
        <div className="flex justify-between text-[10.5px]">
          <span className="text-slate-300/80">Temps (CPU / GPU)</span>
          <span className="font-mono font-bold">
            <span style={{ color: getTempColor(s.cpuTemp) }}>{s.cpuTemp}°C</span>
            <span className="text-slate-500"> / </span>
            <span style={{ color: getTempColor(s.gpuTemp) }}>{s.gpuTemp}°C</span>
          </span>
        </div>
        <div className="flex justify-between text-[10.5px]">
          <span className="text-slate-300/80">RAM Pool</span>
          <span className="font-mono font-bold text-slate-100">{s.ramGb.toFixed(1)} / {s.ramTotalGb} GB</span>
        </div>
        {s.pingMs !== null && (
          <div className="flex justify-between text-[10.5px]">
            <span className="text-slate-300/80">Game Server Ping</span>
            <span className="font-mono font-bold" style={{ color: getPingColor(s.pingMs) }}>{s.pingMs} ms</span>
          </div>
        )}
        <div className="h-px bg-white/10" />
        <div className="flex justify-between text-[10.5px]">
          <span className="text-slate-300/80">Power Plan</span>
          <span
            className="font-mono font-bold"
            style={{ color: /ultimate/i.test(s.powerPlan) ? '#4ade80' : /high/i.test(s.powerPlan) ? '#fde68a' : '#e2e8f0' }}
          >
            {s.powerPlan}
          </span>
        </div>
        <div className="flex justify-between text-[10.5px]">
          <span className="text-slate-300/80">Priority</span>
          <span
            className="font-mono font-bold"
            style={{ color: /high/i.test(s.priority) ? '#4ade80' : '#e2e8f0' }}
          >
            {s.priority}
          </span>
        </div>
        <div className="flex justify-between text-[10.5px]">
          <span className="text-slate-300/80">Gaming Ultra Mode</span>
          <span
            className="font-mono font-bold"
            style={{ color: s.ultraMode === 'Active' ? '#4ade80' : s.ultraMode === 'Partial' ? '#fbbf24' : '#94a3b8' }}
          >
            {s.ultraMode}
          </span>
        </div>
        <div className="h-px bg-white/10" />
        <div className="flex justify-between text-[9.5px] font-mono text-slate-400">
          <span>{hasFps ? 'Live' : 'Standby'}</span>
          <span>{activeHotkey ? `Cycle: ${activeHotkey}` : 'Hotkey disabled'}</span>
        </div>
      </div>
    </div>
  );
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
  const [scenario, setScenario] = useState('online');
  const hotkeyInputRef = useRef(null);

  const traySettings = propTraySettings || localSettings || {
    statsHudMode: 'compact',
    statsHudScale: 1.0,
    statsHudCorner: 'top-left',
    netHudCorner: 'bottom-left',
    hudOpacity: 0.85,
    hudToggleHotkey: DEFAULT_HOTKEY,
    netHudMetrics: DEFAULT_NET_METRICS,
    showTraySpeedWidget: true
  };

  const activeMode = ['off', 'compact', 'important', 'detailed'].includes(traySettings.statsHudMode)
    ? traySettings.statsHudMode
    : (propOverlayEnabled ? 'compact' : 'off');
  const isOverlayEnabled = activeMode !== 'off' || (typeof propOverlayEnabled === 'boolean' ? propOverlayEnabled : localOverlayEnabled);
  const isNetOverlayEnabled = typeof propNetOverlayEnabled === 'boolean'
    ? propNetOverlayEnabled
    : traySettings.showTraySpeedWidget !== false;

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
      ...(partial.netHudMetrics ? { netHudMetrics: { ...(prev?.netHudMetrics || DEFAULT_NET_METRICS), ...partial.netHudMetrics } } : {})
    }));
    return await window.electronAPI?.updateTraySettings?.(partial);
  }, [onUpdateTraySetting]);

  const handleSetMode = useCallback(async (mode) => {
    await applySettingPatch({ statsHudMode: mode, showStatsOverlay: mode !== 'off' });
    setLocalOverlayEnabled(mode !== 'off');
    showToast?.({
      title: mode === 'off' ? 'Telemetry HUD Disabled' : `Telemetry HUD: ${mode.toUpperCase()}`,
      message: mode === 'off'
        ? 'Overlay hidden. Press your cycle hotkey anytime to turn back on to Compact.'
        : 'Unified Vodka × LMB × Enigma translucent glass HUD updated.',
      type: 'success',
      statusLabel: 'HUD UPDATED'
    });
  }, [applySettingPatch, showToast]);

  const handleCycleMode = useCallback(async () => {
    const next = NEXT_MODE_MAP[activeMode] || 'compact';
    await handleSetMode(next);
  }, [activeMode, handleSetMode]);

  const handleToggleStatsHud = useCallback(async () => {
    if (onToggleOverlay) {
      await onToggleOverlay();
      return;
    }
    await handleSetMode(isOverlayEnabled ? 'off' : 'compact');
  }, [onToggleOverlay, isOverlayEnabled, handleSetMode]);

  const handleToggleNetHud = useCallback(async () => {
    if (onToggleNetOverlay) {
      onToggleNetOverlay();
      return;
    }
    await applySettingPatch({ showTraySpeedWidget: !isNetOverlayEnabled });
  }, [onToggleNetOverlay, applySettingPatch, isNetOverlayEnabled]);

  const activeScale = Number.isFinite(Number(traySettings.statsHudScale))
    ? Math.min(1.5, Math.max(0.75, Number(traySettings.statsHudScale)))
    : 1.0;
  const activeStatsCorner = VALID_CORNER_IDS.includes(traySettings.statsHudCorner)
    ? traySettings.statsHudCorner
    : 'top-left';
  const activeStatsOffsetX = Math.max(0, Math.min(320, Number(traySettings.statsHudOffsetX) || 0));
  const activeStatsOffsetY = Math.max(0, Math.min(320, Number(traySettings.statsHudOffsetY) || 0));
  const activeNetCorner = VALID_CORNER_IDS.includes(traySettings.netHudCorner)
    ? traySettings.netHudCorner
    : 'bottom-left';
  const activeNetOffsetX = Math.max(0, Math.min(320, Number(traySettings.netHudOffsetX) || 0));
  const activeNetOffsetY = Math.max(0, Math.min(320, Number(traySettings.netHudOffsetY) || 0));
  const activeOpacity = (typeof traySettings.hudOpacity === 'number' && Number.isFinite(traySettings.hudOpacity))
    ? Math.min(1, Math.max(0.4, traySettings.hudOpacity))
    : 0.85;
  const activeNetMetrics = { ...DEFAULT_NET_METRICS, ...(traySettings.netHudMetrics || {}) };
  const netMetricsRef = useRef(activeNetMetrics);
  netMetricsRef.current = activeNetMetrics;
  const anyNetMetricTicked = Object.entries(activeNetMetrics).some(([k, v]) => !VISUAL_ONLY_HUD_KEYS.has(k) && Boolean(v));
  const activeHotkey = typeof traySettings.hudToggleHotkey === 'string' ? traySettings.hudToggleHotkey : DEFAULT_HOTKEY;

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
    hotkeyInputRef.current?.blur?.();
  };

  const anchorPosClass = {
    'top-left': 'top-4 left-4',
    'top-center': 'top-4 left-1/2 -translate-x-1/2',
    'top-right': 'top-4 right-4',
    'middle-left': 'top-1/2 left-4 -translate-y-1/2',
    'middle-right': 'top-1/2 right-4 -translate-y-1/2',
    'bottom-left': 'bottom-4 left-4',
    'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2',
    'bottom-right': 'bottom-4 right-4'
  }[activeStatsCorner] || 'top-4 left-4';

  const nextLabel = MODE_OPTIONS.find((m) => m.id === (NEXT_MODE_MAP[activeMode] || 'compact'))?.label || 'Compact';

  return (
    <div className="space-y-5">
      {/* Unified 3-in-1 Telemetry Deck Studio */}
      <div data-hud-style-gallery="true" data-search-target="gaming-hud-studio" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-cyan-400/35">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-300 shrink-0" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Unified Telemetry Deck HUD (Vodka × LMB × Enigma)
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              One translucent glass HUD with real app logo watermark, accurate active game title (blank when idle), online-only game ping, dynamic color coding, and customizable single-hotkey cycling.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Preview game scenario">
            {Object.entries(PREVIEW_SCENARIOS).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                aria-pressed={scenario === key}
                onClick={() => setScenario(key)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition-colors duration-100 cursor-pointer ${
                  scenario === key
                    ? 'bg-[#ff5500] border-[#ff7a33] text-white shadow-[0_0_16px_rgba(255,85,0,0.28)]'
                    : 'bg-[#10141d] border-white/15 text-slate-200 hover:bg-[#182030] hover:text-white hover:border-white/30'
                }`}
              >
                {cfg.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Glass Viewport Stage */}
        <div
          className="relative min-h-[650px] rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center"
          style={{
            background:
              'radial-gradient(ellipse at 18% 18%, rgba(255,214,153,0.28), transparent 38%), ' +
              'radial-gradient(ellipse at 68% 26%, rgba(255,148,77,0.34), transparent 44%), ' +
              'radial-gradient(ellipse at 25% 75%, rgba(34,211,238,0.24), transparent 44%), ' +
              'repeating-linear-gradient(135deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 2px, transparent 2px, transparent 28px), ' +
              'linear-gradient(155deg, #27344a 0%, #3a2d38 42%, #172030 75%, #0b0e14 100%)'
          }}
        >
          <div className="pointer-events-none text-center text-white/20 font-mono text-[11px] uppercase tracking-[0.18em]">
            Simulated Game Frame · Frosted Glass Pane
          </div>
          <div className={`absolute z-10 transition-all duration-150 ${anchorPosClass}`}>
            <DeckCardPreview
              mode={activeMode}
              scenario={scenario}
              scale={Math.min(1.15, activeScale)}
              opacity={activeOpacity}
              activeHotkey={activeHotkey}
            />
          </div>
        </div>

        {/* 4-Step Mode Selector */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {MODE_OPTIONS.map((opt) => {
            const isActive = activeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSetMode(opt.id)}
                className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                  isActive
                    ? 'border-cyan-400/70 bg-cyan-950/25 shadow-[0_0_20px_rgba(34,211,238,0.14)]'
                    : 'border-white/10 bg-black/30 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-cyan-300 font-bold">{opt.step}</span>
                  {isActive && <span className="text-emerald-300 font-bold">ACTIVE</span>}
                </div>
                <div className="text-xs font-extrabold text-white mt-1">{opt.label}</div>
                <div className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">{opt.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Placement, Resize Scale, Opacity, Customizable Hotkey & Live Net HUD */}
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Sizing, Glass Opacity, Customizable Hotkey &amp; 8-Zone Placement
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Resize smoothly from 75% to 150%, rebind the single 1→2→3→4→5 cycle hotkey, and position both HUDs independently across all 8 perimeter anchors.
            </p>
          </div>
          <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border bg-emerald-950/75 text-emerald-300 border-emerald-500/45">
            ANTI-CHEAT SAFE · 0 INJECTION
          </span>
        </div>

        {/* Size Scale, Glass Opacity & Customizable Hotkey Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <label htmlFor="hud-scale-slider" className="text-slate-300 font-bold uppercase tracking-wider">
                Stats HUD Size (Resize)
              </label>
              <div className="flex items-center gap-2">
                <span className="text-cyan-300 font-bold">{Math.round(activeScale * 100)}%</span>
                <button
                  type="button"
                  onClick={() => applySettingPatch({ statsHudScale: 1.0 })}
                  className="text-[9.5px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer inline-flex items-center gap-0.5"
                  title="Reset size to 100%"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> 100%
                </button>
              </div>
            </div>
            <input
              id="hud-scale-slider"
              type="range"
              min="0.75"
              max="1.5"
              step="0.05"
              value={activeScale}
              onChange={(e) => applySettingPatch({ statsHudScale: Number(e.target.value) })}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div className="chrono-well rounded-xl p-3 space-y-2 border border-white/10">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <label htmlFor="hud-opacity-slider" className="text-slate-300 font-bold uppercase tracking-wider">
                Glass Opacity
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
                Cycle Hotkey (Customizable)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleApplyHotkey(DEFAULT_HOTKEY)}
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
            <div className="flex items-center gap-1.5">
              <input
                ref={hotkeyInputRef}
                id="hud-hotkey-input"
                type="text"
                readOnly
                value={activeHotkey || 'Disabled'}
                onKeyDown={handleHotkeyKeyDown}
                title="Focus and press any modifier + key combination (e.g. Ctrl+Shift+H), or Backspace to disable"
                className="flex-1 min-w-0 bg-[#07090e] border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono font-bold text-cyan-300 focus:outline-none focus-visible:outline-2 focus-visible:outline-[#ff5500] cursor-pointer"
              />
              <button
                type="button"
                onClick={handleCycleMode}
                className="px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold bg-[#ff5500] hover:bg-[#ff6a1f] text-white cursor-pointer whitespace-nowrap"
              >
                → {nextLabel}
              </button>
            </div>
            {hotkeyError && (
              <div className="text-[9.5px] font-mono text-amber-300 leading-snug">{hotkeyError}</div>
            )}
          </div>
        </div>

        {/* Stats HUD & Live Net Traffic HUD Split Panels */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* Stats HUD 8-Zone Anchor Block */}
          <div data-testid="stats-hud-settings-block" className="chrono-well border border-white/10 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleToggleStatsHud}
                title="Anti-cheat safe translucent glass Telemetry Deck HUD"
                className="flex-1 flex items-center justify-between hover:bg-white/[0.04] p-1.5 rounded-lg transition cursor-pointer"
              >
                <span className="flex items-center space-x-2 text-slate-100 text-xs font-bold">
                  <Monitor className="w-4 h-4 text-[#22f3c4]" />
                  <span>In-Game Telemetry HUD</span>
                </span>
                <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${
                  isOverlayEnabled
                    ? 'bg-emerald-950/75 text-emerald-300 border-emerald-500/45'
                    : 'bg-black/40 text-slate-400 border-white/10'
                }`}>
                  {isOverlayEnabled ? activeMode.toUpperCase() : 'OFF'}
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

            <div className="pt-2 border-t border-white/[0.06] flex flex-wrap gap-2 text-[10px] font-mono text-slate-400">
              <span>• Frosted glass pane for crisp visibility</span>
              <span>• Blank game title when idle</span>
              <span>• Online-only contextual ping</span>
            </div>
          </div>

          {/* Live Net Traffic HUD Block (UNTOUCHED) */}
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
