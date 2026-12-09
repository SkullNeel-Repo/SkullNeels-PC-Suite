import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  RefreshCw,
  RotateCcw,
  Download,
  Gauge,
  AlertTriangle
} from 'lucide-react';
import { useActionModal } from '../../context/ActionModalContext';

function getSmoothnessTone(grade) {
  if (!grade) return 'info';
  if (/Butter|Excellent|Good/i.test(grade)) return 'keep';
  if (/Noticeable|Moderate/i.test(grade)) return 'warning';
  if (/Heavy|Severe/i.test(grade)) return 'danger';
  return 'info';
}

export default function FrameTimeAnalyticsCard({ onLog }) {
  const { showToast } = useActionModal();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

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
          message: 'Frame-time telemetry session exported as CSV.',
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

  const svgWidth = 640;
  const svgHeight = 140;
  const padX = 12;
  const padY = 12;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padY * 2;

  const points = samples.map((s, idx) => {
    const x = samples.length > 1 ? padX + (idx / (samples.length - 1)) * plotW : padX + plotW / 2;
    const ft = Number(s.frameTimeMs) || 0;
    const y = padY + plotH - Math.min(1, ft / maxFt) * plotH;
    return { x, y, ft, isSpike: ft >= stutterThreshold, sample: s };
  });

  const polylineStr = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr = points.length > 1
    ? `${padX},${padY + plotH} ${polylineStr} ${points[points.length - 1].x.toFixed(1)},${padY + plotH}`
    : '';

  return (
    <div data-search-target="optimizer-frametime" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-cyan-400/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-4 h-4 text-[#22f3c4]" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Frame-Time Graph &amp; Stutter Session Summary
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
            ETW user-mode frame pacing telemetry{session?.appName ? ` for ${session.appName}` : ''} — tracks 1% lows, 0.1% lows, and micro-stutter spikes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 font-mono">
        {[
          { label: 'AVG FPS', val: session?.avgFps ? `${session.avgFps}` : '--', sub: `${session?.avgFrameTimeMs || 0} ms avg`, accent: 'text-[#22f3c4]' },
          { label: '1% LOW', val: session?.fps1Low ? `${session.fps1Low}` : '--', sub: 'Sustained dips', accent: 'text-cyan-300' },
          { label: '0.1% LOW', val: session?.fps01Low ? `${session.fps01Low}` : '--', sub: 'Worst spikes', accent: 'text-amber-300' },
          { label: 'P99 FRAME TIME', val: session?.p99FrameTimeMs ? `${session.p99FrameTimeMs} ms` : '--', sub: `Peak: ${session?.maxFrameTimeMs || 0} ms`, accent: 'text-white' },
          { label: 'STUTTER RATE', val: `${session?.stutterRatePct ?? 0}%`, sub: `${session?.stutterCount ?? 0} spike(s)`, accent: (session?.stutterRatePct ?? 0) > 5 ? 'text-rose-400' : 'text-emerald-400' }
        ].map((kpi) => (
          <div key={kpi.label} className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400">{kpi.label}</div>
            <div className={`text-base font-black mt-0.5 ${kpi.accent}`}>{kpi.val}</div>
            <div className="text-[10px] text-slate-500">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Live Frame-Time Waveform */}
      <div className="chrono-well rounded-2xl p-3.5 space-y-2">
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span className="flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#ff661a]" />
            FRAME-TIME TIMELINE (LOWER &amp; FLATTER IS SMOOTHER)
          </span>
          <span className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#22f3c4]" /> Normal
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> Stutter Spike
            </span>
          </span>
        </div>

        {samples.length === 0 ? (
          <div className="h-36 flex flex-col items-center justify-center gap-1.5 text-xs font-mono text-slate-500">
            <AlertTriangle className="w-5 h-5 text-slate-600" />
            <span>No active game frame samples recorded yet. Launch a game with HUD telemetry enabled.</span>
          </div>
        ) : (
          <div className="w-full overflow-hidden">
            <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-36" role="img" aria-label="Frame-time graph">
              <defs>
                <linearGradient id="ftFillGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22f3c4" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#22f3c4" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {/* 16.6ms (60 FPS) Reference Line */}
              <line
                x1={padX}
                x2={svgWidth - padX}
                y1={padY + plotH - Math.min(1, 16.67 / maxFt) * plotH}
                y2={padY + plotH - Math.min(1, 16.67 / maxFt) * plotH}
                stroke="rgba(245,158,11,0.35)"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              {areaStr && <polygon points={areaStr} fill="url(#ftFillGrad)" />}
              <polyline
                fill="none"
                stroke="#22f3c4"
                strokeWidth="2"
                strokeLinejoin="round"
                points={polylineStr}
              />
              {points
                .filter((p) => p.isSpike)
                .map((p, idx) => (
                  <circle
                    key={idx}
                    cx={p.x}
                    cy={p.y}
                    r="4"
                    fill="#f43f5e"
                    stroke="#fff"
                    strokeWidth="1"
                  />
                ))}
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
