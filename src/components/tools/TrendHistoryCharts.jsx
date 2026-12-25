import React, { useState, useEffect, useCallback } from 'react';
import { TrendingUp, RefreshCw, AlertTriangle, Trash2 } from 'lucide-react';

function MiniSparkline({ values = [], color = 'currentColor', label = 'Trend' }) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length < 2) {
    return (
      <div className="text-[10.5px] font-mono text-slate-400 py-3">
        Not enough snapshots yet ({clean.length}/2 needed)
      </div>
    );
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = Math.max(1, max - min);
  const width = 200;
  const height = 44;
  const pts = clean
    .slice()
    .reverse()
    .map((val, idx, arr) => {
      const x = (idx / Math.max(1, arr.length - 1)) * (width - 8) + 4;
      const y = height - 6 - (((val - min) / span) * (height - 12));
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-11 overflow-visible"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

function formatDeltaPct(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  const sign = val > 0 ? '+' : '';
  return `${sign}${val}%`;
}

export default function TrendHistoryCharts() {
  const [trends, setTrends] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getRigTrends?.();
      if (res?.ok) setTrends(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleClearAll = useCallback(async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setLoading(true);
    try {
      const res = await window.electronAPI?.clearRigTrends?.('all');
      if (res?.ok) {
        await load();
      }
    } finally {
      setLoading(false);
    }
  }, [confirmClear, load]);

  const smartEntries = Array.isArray(trends?.smart) ? trends.smart : [];
  const batteryEntries = Array.isArray(trends?.battery) ? trends.battery : [];
  const benchEntries = Array.isArray(trends?.benchmarks) ? trends.benchmarks : [];

  const smartWear = smartEntries.map((s) => s.wearPercent);
  const batteryWear = batteryEntries.map((b) => b.wearPercent);
  const benchOverall = benchEntries.map((b) => b.overallScore);

  const latestSmart = smartEntries[0] || null;
  const latestBattery = batteryEntries[0] || null;
  const latestBench = benchEntries[0] || null;
  const smartWarnings = Array.isArray(latestSmart?.deltaWarnings) ? latestSmart.deltaWarnings : [];
  const hasAnyHistory = smartEntries.length > 0 || batteryEntries.length > 0 || benchEntries.length > 0;
  const limits = trends?.limits || { smart: 90, battery: 90, benchmarks: 60 };

  return (
    <section
      data-search-target="smart-trend-charts"
      aria-label="Long-Term Hardware Trend Charts"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Long-Term Health &amp; Performance Trends
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Lightweight capped history for SMART wear, battery wear, and Rig Benchmark scores (zero external charting libraries).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasAnyHistory && (
            <button
              type="button"
              onClick={handleClearAll}
              disabled={loading}
              className="chrono-btn-subtle flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3 h-3" />
              <span>{confirmClear ? 'Confirm Clear' : 'Clear'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setConfirmClear(false);
              load();
            }}
            disabled={loading}
            className="chrono-btn-subtle flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {smartWarnings.length > 0 && (
        <div className="chrono-well rounded-xl px-3.5 py-2.5 border border-amber-500/35 space-y-1">
          {smartWarnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-2 text-[11px] font-mono text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="chrono-well rounded-xl p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px] font-mono">
            <span className="text-slate-400 uppercase">SSD Wear (%)</span>
            <span className="text-white font-bold">
              {typeof smartWear[0] === 'number' ? `${smartWear[0]}%` : 'Unavailable'}
            </span>
          </div>
          <MiniSparkline values={smartWear} color="var(--th-accent, #38bdf8)" label="SSD wear trend" />
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>{smartEntries.length}/{limits.smart} snapshots</span>
            <span>{latestSmart?.mediaErrors !== null && latestSmart?.mediaErrors !== undefined ? `${latestSmart.mediaErrors} err` : 'Errors N/A'}</span>
          </div>
        </div>

        <div className="chrono-well rounded-xl p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px] font-mono">
            <span className="text-slate-400 uppercase">Battery Wear (%)</span>
            <span className="text-white font-bold">
              {typeof batteryWear[0] === 'number' ? `${batteryWear[0]}%` : 'Unavailable'}
            </span>
          </div>
          <MiniSparkline values={batteryWear} color="var(--th-warn, #f59e0b)" label="Battery wear trend" />
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>{batteryEntries.length}/{limits.battery} snapshots</span>
            <span>
              {typeof latestBattery?.sleepDrainPctPerHr === 'number'
                ? `${latestBattery.sleepDrainPctPerHr}%/h sleep`
                : (typeof latestBattery?.cycleCount === 'number' ? `${latestBattery.cycleCount} cycles` : 'Cycles N/A')}
            </span>
          </div>
        </div>

        <div className="chrono-well rounded-xl p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px] font-mono">
            <span className="text-slate-400 uppercase">Benchmark Score</span>
            <span className="text-white font-bold">
              {typeof benchOverall[0] === 'number' ? benchOverall[0] : 'No runs'}
            </span>
          </div>
          <MiniSparkline values={benchOverall} color="var(--th-ok, #34d399)" label="Rig benchmark trend" />
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>{benchEntries.length}/{limits.benchmarks} runs</span>
            <span className={
              typeof latestBench?.deltas?.overallPct === 'number'
                ? (latestBench.deltas.overallPct >= 0 ? 'text-emerald-400' : 'text-amber-400')
                : ''
            }>
              {formatDeltaPct(latestBench?.deltas?.overallPct) || (latestBench?.ioMode === 'unbuffered_direct' ? 'Direct I/O' : 'OS Cache')}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
