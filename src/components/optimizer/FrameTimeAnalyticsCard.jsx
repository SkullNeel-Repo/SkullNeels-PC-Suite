import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  RotateCcw,
  Download,
  AlertTriangle,
  Flame,
  Thermometer
} from 'lucide-react';
import Icon3D from '../Icon3D';
import HudStyleGallery from '../gaming/HudStyleGallery';
import { useActionModal } from '../../context/ActionModalContext';
import { useTheme } from '../../context/ThemeContext';

function getSmoothnessTone(grade) {
  if (!grade) return 'info';
  if (/Butter|Excellent|Good/i.test(grade)) return 'keep';
  if (/Noticeable|Moderate/i.test(grade)) return 'warning';
  if (/Heavy|Severe/i.test(grade)) return 'danger';
  return 'info';
}

export default function FrameTimeAnalyticsCard({ onLog }) {
  const { showToast } = useActionModal();
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [showThermal, setShowThermal] = useState(true);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getFrameTimeSession?.();
      if (res) setSession(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const handleReset = async () => {
    await window.electronAPI?.resetFrameTimeSession?.();
    await loadSession();
    showToast?.({
      title: 'Frame-Time Session Reset',
      message: 'Cleared recorded rolling frame-time samples.',
      type: 'info',
      statusLabel: 'RESET'
    });
    onLog?.({ title: 'Frame-Time Session Cleared', type: 'info', message: 'Rolling frame-time buffer reset.' });
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await window.electronAPI?.exportFrameTimeCsv?.();
      if (res?.success && res.csv) {
        const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `frametime-session-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast?.({
          title: 'CSV Exported',
          message: 'Frame-time & thermal telemetry session exported as CSV.',
          type: 'success',
          statusLabel: 'EXPORTED'
        });
      }
    } finally {
      setExporting(false);
    }
  };

  const samples = Array.isArray(session?.samples) ? session.samples : [];
  const maxFt = Math.max(25, ...samples.map((s) => Number(s.frameTimeMs) || 0));
  const avgFt = Number(session?.avgFrameTimeMs) || 0;
  const stutterThreshold = Math.max(16.67, avgFt * 1.65);

  const hasThermalData = Boolean(
    session?.hasThermalData ||
    samples.some((s) => Number(s.cpuTemp) > 0 || Number(s.gpuTemp) > 0)
  );
  const thermalVisible = showThermal && hasThermalData;

  const svgWidth = 640;
  const svgHeight = 152;
  const padX = 12;
  const padY = 12;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padY * 2;

  const points = samples.map((s, idx) => {
    const x = samples.length > 1 ? padX + (idx / (samples.length - 1)) * plotW : padX + plotW / 2;
    const ft = Number(s.frameTimeMs) || 0;
    const y = padY + plotH - Math.min(1, ft / maxFt) * plotH;
    const cpuTemp = Number(s.cpuTemp) || 0;
    const gpuTemp = Number(s.gpuTemp) || 0;
    const cpuY = cpuTemp > 0 ? padY + plotH - Math.min(1, Math.max(0, (cpuTemp - 25) / 80)) * plotH : null;
    const gpuY = gpuTemp > 0 ? padY + plotH - Math.min(1, Math.max(0, (gpuTemp - 25) / 80)) * plotH : null;
    return {
      x,
      y,
      ft,
      cpuTemp,
      gpuTemp,
      cpuY,
      gpuY,
      throttled: Boolean(s.throttled),
      isSpike: ft >= stutterThreshold,
      sample: s
    };
  });

  const polylineStr = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr = points.length > 1
    ? `${padX},${padY + plotH} ${polylineStr} ${points[points.length - 1].x.toFixed(1)},${padY + plotH}`
    : '';
  const cpuTempLine = points.filter((p) => p.cpuY !== null).map((p) => `${p.x.toFixed(1)},${p.cpuY.toFixed(1)}`).join(' ');
  const gpuTempLine = points.filter((p) => p.gpuY !== null).map((p) => `${p.x.toFixed(1)},${p.gpuY.toFixed(1)}`).join(' ');
  const throttlePoints = points.filter((p) => p.throttled);

  return (
    <div className="space-y-5">
      <div data-search-target="optimizer-frametime" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-cyan-400/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Icon3D name="speedtest" size={20} active className="shrink-0" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Frame-Time Graph &amp; Thermal Stutter Correlation
            </h3>
            {session?.smoothnessGrade && (
              <span
                className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5"
                data-chip-tone={getSmoothnessTone(session.smoothnessGrade)}
              >
                {session.smoothnessGrade}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            ETW user-mode frame pacing telemetry{session?.appName ? ` for ${session.appName}` : ''} — correlates micro-stutters with CPU/GPU thermal throttling.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasThermalData && (
            <button
              type="button"
              onClick={() => setShowThermal((v) => !v)}
              aria-pressed={thermalVisible}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold border flex items-center gap-1.5 cursor-pointer transition ${
                thermalVisible
                  ? 'bg-amber-950/60 border-amber-500/45 text-amber-300'
                  : 'chrono-well border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              <Thermometer className="w-3.5 h-3.5" />
              <span>{thermalVisible ? 'THERMAL ON' : 'THERMAL OFF'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadSession}
            disabled={loading}
            className="chrono-well px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>REFRESH</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="chrono-well px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>RESET</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || samples.length === 0}
            className="px-3.5 py-1.5 rounded-xl chrono-btn text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>EXPORT CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip (Frame Pacing + Thermal Throttling) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 2xl:grid-cols-7 gap-2.5 font-mono">
        {[
          { label: 'AVG FPS', val: session?.avgFps ? `${session.avgFps}` : '--', sub: `${session?.avgFrameTimeMs || 0} ms avg`, accent: 'text-[#22f3c4]' },
          { label: '1% LOW', val: session?.fps1Low ? `${session.fps1Low}` : '--', sub: 'Sustained lows', accent: 'text-cyan-300' },
          { label: '0.1% LOW', val: session?.fps01Low ? `${session.fps01Low}` : '--', sub: 'Worst dips', accent: 'text-amber-300' },
          { label: 'P99 FRAME TIME', val: session?.p99FrameTimeMs ? `${session.p99FrameTimeMs} ms` : '--', sub: `Peak ${session?.maxFrameTimeMs || 0} ms`, accent: 'text-white' },
          { label: 'STUTTER RATE', val: `${session?.stutterRatePct ?? 0}%`, sub: `${session?.stutterCount ?? 0} spike(s)`, accent: (session?.stutterRatePct ?? 0) > 5 ? 'text-rose-400' : 'text-emerald-400' },
          {
            label: 'PEAK CPU / GPU',
            val: hasThermalData ? `${session?.peakCpuTemp || '--'}° / ${session?.peakGpuTemp || '--'}°` : '--',
            sub: hasThermalData ? `Avg ${session?.avgCpuTemp || '--'}°/${session?.avgGpuTemp || '--'}°C` : 'No thermal probe',
            accent: (session?.peakCpuTemp || 0) >= 88 || (session?.peakGpuTemp || 0) >= 85 ? 'text-rose-400' : 'text-amber-300'
          },
          {
            label: 'THROTTLE EVENTS',
            val: `${session?.throttleCount ?? 0}`,
            sub: (session?.throttleCount ?? 0) > 0 ? 'Thermal spike' : 'Zero throttling',
            accent: (session?.throttleCount ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-400'
          }
        ].map((kpi) => (
          <div key={kpi.label} className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400">{kpi.label}</div>
            <div className={`text-sm font-black mt-0.5 ${kpi.accent}`}>{kpi.val}</div>
            <div className="text-[10px] text-slate-500">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Live Frame-Time & Thermal Waveform */}
      <div className="chrono-well rounded-2xl p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
          <span className="flex items-center gap-1.5">
            <Icon3D name="overview" size={16} active className="shrink-0" />
            FRAME-TIME &amp; THERMAL TIMELINE (LOWER &amp; FLATTER IS SMOOTHER)
          </span>
          <span className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#22f3c4]" /> Frame Time
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> Stutter Spike
            </span>
            {thermalVisible && (
              <>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-amber-400 inline-block" /> CPU °C
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-[#ff661a] inline-block" /> GPU °C
                </span>
                {throttlePoints.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                    <Flame className="w-3 h-3" /> Throttle ({throttlePoints.length})
                  </span>
                )}
              </>
            )}
          </span>
        </div>

        {samples.length === 0 ? (
          <div className="h-36 flex flex-col items-center justify-center gap-1.5 text-xs font-mono text-slate-500">
            <AlertTriangle className="w-5 h-5 text-slate-600" />
            <span>No active game frame samples recorded yet. Launch a game with HUD telemetry enabled.</span>
          </div>
        ) : (
          <div className="w-full overflow-hidden">
            <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-36" role="img" aria-label="Frame-time and thermal overlay graph">
              <defs>
                <linearGradient id="ftFillGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={isLight ? '#0d9488' : '#22f3c4'} stopOpacity={isLight ? '0.24' : '0.28'} />
                  <stop offset="100%" stopColor={isLight ? '#0d9488' : '#22f3c4'} stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {/* 16.6ms (60 FPS) Reference Line */}
              <line
                x1={padX}
                x2={svgWidth - padX}
                y1={padY + plotH - Math.min(1, 16.67 / maxFt) * plotH}
                y2={padY + plotH - Math.min(1, 16.67 / maxFt) * plotH}
                stroke={isLight ? 'rgba(180,83,9,0.45)' : 'rgba(245,158,11,0.35)'}
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              {areaStr && <polygon points={areaStr} fill="url(#ftFillGrad)" />}
              <polyline
                fill="none"
                stroke={isLight ? '#0d9488' : '#22f3c4'}
                strokeWidth="2.1"
                strokeLinejoin="round"
                points={polylineStr}
              />
              {thermalVisible && cpuTempLine && (
                <polyline
                  fill="none"
                  stroke={isLight ? '#d97706' : '#fbbf24'}
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                  points={cpuTempLine}
                />
              )}
              {thermalVisible && gpuTempLine && (
                <polyline
                  fill="none"
                  stroke={isLight ? '#ea580c' : '#ff661a'}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                  points={gpuTempLine}
                />
              )}
              {points
                .filter((p) => p.isSpike)
                .map((p, idx) => (
                  <circle
                    key={`spike-${idx}`}
                    cx={p.x}
                    cy={p.y}
                    r="3.8"
                    fill={isLight ? '#e11d48' : '#f43f5e'}
                    stroke="#fff"
                    strokeWidth="1"
                  />
                ))}
              {thermalVisible && throttlePoints.map((p, idx) => {
                const ty = Math.min(p.cpuY ?? p.y, p.gpuY ?? p.y);
                return (
                  <polygon
                    key={`thr-${idx}`}
                    points={`${p.x},${ty - 5} ${p.x + 4.5},${ty} ${p.x},${ty + 5} ${p.x - 4.5},${ty}`}
                    fill={isLight ? '#be123c' : '#fb7185'}
                    stroke="#fff"
                    strokeWidth="0.9"
                  />
                );
              })}
            </svg>
          </div>
        )}
        </div>
      </div>

      <HudStyleGallery onLog={onLog} />
    </div>
  );
}
