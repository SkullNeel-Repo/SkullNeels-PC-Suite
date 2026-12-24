import React, { useState, useEffect, useCallback } from 'react';
import { TrendingUp, RefreshCw } from 'lucide-react';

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

export default function TrendHistoryCharts() {
  const [trends, setTrends] = useState(null);
  const [loading, setLoading] = useState(false);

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

  const smartWear = (trends?.smart || []).map((s) => s.wearPercent);
  const batteryWear = (trends?.battery || []).map((b) => b.wearPercent);
  const benchOverall = (trends?.benchmarks || []).map((b) => b.overallScore);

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

        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="chrono-btn-subtle flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="chrono-well rounded-xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10.5px] font-mono">
            <span className="text-slate-400 uppercase">SSD Wear (%)</span>
            <span className="text-white font-bold">
              {typeof smartWear[0] === 'number' ? `${smartWear[0]}%` : 'Unavailable'}
            </span>
          </div>
          <MiniSparkline values={smartWear} color="var(--th-accent, #38bdf8)" label="SSD wear trend" />
        </div>

        <div className="chrono-well rounded-xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10.5px] font-mono">
            <span className="text-slate-400 uppercase">Battery Wear (%)</span>
            <span className="text-white font-bold">
              {typeof batteryWear[0] === 'number' ? `${batteryWear[0]}%` : 'Unavailable'}
            </span>
          </div>
          <MiniSparkline values={batteryWear} color="var(--th-warn, #f59e0b)" label="Battery wear trend" />
        </div>

        <div className="chrono-well rounded-xl p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10.5px] font-mono">
            <span className="text-slate-400 uppercase">Benchmark Score</span>
            <span className="text-white font-bold">
              {typeof benchOverall[0] === 'number' ? benchOverall[0] : 'No runs'}
            </span>
          </div>
          <MiniSparkline values={benchOverall} color="var(--th-ok, #34d399)" label="Rig benchmark trend" />
        </div>
      </div>
    </section>
  );
}
