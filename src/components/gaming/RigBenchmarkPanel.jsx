import React, { useState, useEffect, useCallback } from 'react';
import SafetyTierBadge from '../SafetyTierBadge';
import {
  Play,
  BookmarkCheck,
  Trash2,
  Cpu,
  HardDrive,
  MemoryStick,
  TrendingUp,
  TrendingDown,
  Loader2,
  Gauge
} from 'lucide-react';
import Icon3D from '../Icon3D';

function DeltaBadge({ pct }) {
  if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) return null;
  const val = Number(pct);
  const isPos = val > 0;
  const isNeg = val < 0;
  const color = isPos ? 'text-emerald-300' : isNeg ? 'text-rose-300' : 'text-slate-400';
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-mono font-bold tabular-nums ${color}`}>
      {isPos ? <TrendingUp className="w-3 h-3" /> : isNeg ? <TrendingDown className="w-3 h-3" /> : null}
      {isPos ? `+${val.toFixed(1)}%` : `${val.toFixed(1)}%`} vs baseline
    </span>
  );
}

export default function RigBenchmarkPanel({ onLog }) {
  const [state, setState] = useState({ baseline: null, history: [], latest: null, delta: null });
  const [isRunning, setIsRunning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [stageLabel, setStageLabel] = useState('');

  const loadState = useCallback(async () => {
    try {
      const res = await window.electronAPI?.getRigBenchmarkState?.();
      if (res?.ok) {
        setState({
          baseline: res.baseline || null,
          history: Array.isArray(res.history) ? res.history : [],
          latest: res.latest || null,
          delta: res.delta || null
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleRunBenchmark = async () => {
    setIsRunning(true);
    setStageLabel('Testing CPU SHA-256 compute, RAM bandwidth & SSD I/O...');
    try {
      const res = await window.electronAPI?.runQuickRigBenchmark?.();
      if (res?.ok) {
        setState({
          baseline: res.baseline || null,
          history: Array.isArray(res.history) ? res.history : [],
          latest: res.run || res.latest || null,
          delta: res.delta || null
        });
        onLog?.({
          title: 'Quick Rig Benchmark Complete',
          type: 'success',
          message: `Overall Score ${res.run?.overallScore} (CPU ${res.run?.cpu?.score} · RAM ${res.run?.ram?.bandwidthMBs} MB/s · SSD ${res.run?.ssd?.seqReadMBs} MB/s).`
        });
      }
    } finally {
      setIsRunning(false);
      setStageLabel('');
    }
  };

  const handleSaveBaseline = async () => {
    if (!state.latest) return;
    setIsSaving(true);
    try {
      const res = await window.electronAPI?.saveRigBenchmarkBaseline?.(state.latest);
      if (res?.ok) {
        setState((prev) => ({
          ...prev,
          baseline: res.baseline || state.latest,
          delta: res.delta || { overallPct: 0, cpuPct: 0, ramPct: 0, ssdSeqPct: 0, ssdWritePct: 0 }
        }));
        onLog?.({
          title: 'Benchmark Baseline Saved',
          type: 'info',
          message: `Saved Score ${state.latest.overallScore} as your Before-Optimizer reference baseline.`
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearHistory = async () => {
    const res = await window.electronAPI?.clearRigBenchmarkHistory?.();
    if (res?.ok) {
      setState((prev) => ({ ...prev, history: [] }));
    }
  };

  const latest = state.latest;
  const baseline = state.baseline;
  const delta = state.delta;

  return (
    <section aria-label="Quick Rig Benchmark Before vs After Optimizer" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4">
        <SafetyTierBadge
          compact
          tier="safe_recommended"
          plainSummary="100% user-mode synthetic CPU, RAM & temp-file disk benchmark. Cleans up its temporary test file immediately."
        />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Icon3D name="speedtest" size={26} active className="shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
                Quick Rig Benchmark (Before vs. After Optimizer)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Measure real CPU compute throughput, RAM copy bandwidth, and SSD sequential / 4K random I/O in seconds, then compare exact percentage gains against your baseline.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {latest && (
              <button
                type="button"
                onClick={handleSaveBaseline}
                disabled={isRunning || isSaving}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 hover:text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <BookmarkCheck className="w-3.5 h-3.5 text-cyan-300" />
                <span>Set as Before Baseline</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRunBenchmark}
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isRunning ? 'Benchmarking...' : 'Run Quick Benchmark'}</span>
            </button>
          </div>
        </div>

        {isRunning && (
          <div className="chrono-well rounded-xl p-3 flex items-center gap-3 text-xs font-mono text-cyan-200">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{stageLabel || 'Running multi-stage hardware benchmark...'}</span>
          </div>
        )}

        {/* Primary Composite + 3 Subsystem Scores */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="chrono-well rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
              <span>Overall Suite Score</span>
              <Gauge className="w-4 h-4 text-[#ff661a]" />
            </div>
            <div className="text-2xl font-black text-white">
              {latest ? latest.overallScore.toLocaleString() : '--'}
            </div>
            <div>{delta ? <DeltaBadge pct={delta.overallPct} /> : <span className="text-[11px] text-slate-500">Run to record score</span>}</div>
          </div>

          <div className="chrono-well rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
              <span>CPU Compute</span>
              <Cpu className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-black text-white">
              {latest?.cpu ? latest.cpu.score.toLocaleString() : '--'}
            </div>
            <div className="text-[11px] text-slate-400">
              {latest?.cpu ? `${Number(latest.cpu.opsPerSec).toLocaleString()} hash/s · ${latest.cpu.cores} threads` : 'SHA-256 & compute'}
            </div>
            {delta && <DeltaBadge pct={delta.cpuPct} />}
          </div>

          <div className="chrono-well rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
              <span>RAM Bandwidth</span>
              <MemoryStick className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-black text-white">
              {latest?.ram ? `${Number(latest.ram.bandwidthMBs).toLocaleString()} MB/s` : '--'}
            </div>
            <div className="text-[11px] text-slate-400">
              {latest?.ram ? `Score ${latest.ram.score.toLocaleString()} · ${latest.ram.totalGB} GB RAM` : 'Sequential memory copy'}
            </div>
            {delta && <DeltaBadge pct={delta.ramPct} />}
          </div>

          <div className="chrono-well rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
              <span>SSD / NVMe I/O</span>
              <HardDrive className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-black text-white">
              {latest?.ssd ? `${Number(latest.ssd.seqReadMBs).toLocaleString()} MB/s` : '--'}
            </div>
            <div className="text-[11px] text-slate-400">
              {latest?.ssd ? `Write ${latest.ssd.seqWriteMBs} MB/s · ${Number(latest.ssd.random4kIops).toLocaleString()} 4K IOPS` : 'Seq Read/Write + 4K'}
            </div>
            {delta && <DeltaBadge pct={delta.ssdSeqPct} />}
          </div>
        </div>

        {/* Before vs After Comparison Strip */}
        {baseline && latest && (
          <div className="chrono-well rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
            <div className="space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Before-Optimizer Baseline Reference</div>
              <div className="text-white font-bold">
                Baseline: {baseline.overallScore.toLocaleString()} pts · CPU {baseline.cpu?.score?.toLocaleString()} · RAM {baseline.ram?.bandwidthMBs?.toLocaleString()} MB/s · SSD {baseline.ssd?.seqReadMBs?.toLocaleString()} MB/s
              </div>
            </div>
            <div className="text-[11px] text-slate-400">
              Latest Duration: <strong className="text-white">{((latest.durationMs || 0) / 1000).toFixed(2)}s</strong>
            </div>
          </div>
        )}

        {/* Recent Run History */}
        {state.history.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-400">
                Recent Benchmark Runs ({state.history.length})
              </span>
              <button
                type="button"
                onClick={handleClearHistory}
                className="inline-flex items-center gap-1 text-[10.5px] font-mono text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear History</span>
              </button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-left border-collapse font-mono text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-[10px] uppercase text-slate-400">
                    <th className="py-2 px-3">Recorded</th>
                    <th className="py-2 px-3 text-right">Overall</th>
                    <th className="py-2 px-3 text-right">CPU</th>
                    <th className="py-2 px-3 text-right">RAM MB/s</th>
                    <th className="py-2 px-3 text-right">SSD Read</th>
                    <th className="py-2 px-3 text-right">SSD Write</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {state.history.slice(0, 6).map((item) => (
                    <tr key={item.id} className="hover:bg-white/[0.03]">
                      <td className="py-2 px-3 text-slate-300">
                        {new Date(item.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-white">{item.overallScore?.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right text-cyan-200">{item.cpu?.score?.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right text-emerald-200">{item.ram?.bandwidthMBs?.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right text-amber-200">{item.ssd?.seqReadMBs?.toLocaleString()} MB/s</td>
                      <td className="py-2 px-3 text-right text-slate-300">{item.ssd?.seqWriteMBs?.toLocaleString()} MB/s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
