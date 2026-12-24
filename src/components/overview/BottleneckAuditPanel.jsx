import React, { useState, useCallback } from 'react';
import { RefreshCw, AlertTriangle, CheckCircle2, Info, ExternalLink, Loader2 } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

function severityTone(sev) {
  if (sev === 'critical') return 'border-rose-500/40 bg-rose-500/10 text-rose-400';
  if (sev === 'warning') return 'border-amber-500/40 bg-amber-500/10 text-amber-400';
  return 'border-cyan-500/35 bg-cyan-500/10 text-cyan-400';
}

export default function BottleneckAuditPanel({ onSelectTab, onLog }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runAudit = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await window.electronAPI?.runBottleneckAudit?.();
      if (res?.ok) {
        setReport(res);
        onLog?.({
          title: 'Bottleneck Audit Complete',
          type: 'info',
          message: `${res.summary?.totalFindings ?? 0} finding(s) — ${res.summary?.healthLabel || 'Checked'}`
        });
      } else {
        setError(res?.error || 'Unable to complete rig bottleneck audit.');
      }
    } catch (err) {
      setError(err?.message || 'Unable to run bottleneck audit.');
    } finally {
      setLoading(false);
    }
  }, [onLog]);

  const handleAction = (finding) => {
    const target = finding?.fixTarget || {};
    if (target.msSettingsUri) {
      window.electronAPI?.openWindowsSettings?.(target.msSettingsUri);
      return;
    }
    if (target.tab) {
      onSelectTab?.(target.tab, target.subTab || null);
    }
  };

  return (
    <section
      data-search-target="overview-bottleneck-audit"
      aria-label="Rig Bottleneck Audit"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Rig Bottleneck Audit
            </h3>
            <SafetyTierBadge entryId="bottleneck_audit" compact />
          </div>
          <p className="text-xs text-slate-400">
            Read-only check for display Hz mismatch, single-channel RAM, XMP/EXPO hints, PCIe link info, SSD headroom, pagefile, and throttle clues.
          </p>
        </div>

        <button
          type="button"
          onClick={runAudit}
          disabled={loading}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>{report ? 'Re-Run Audit' : 'Run Audit'}</span>
        </button>
      </div>

      {error && (
        <div className="chrono-well rounded-xl p-3 text-xs text-rose-400 border border-rose-500/35">
          {error}
        </div>
      )}

      {!report && !loading && (
        <div className="chrono-well rounded-xl p-4 text-xs text-slate-400">
          Demand-only diagnostic (0% idle load). Click <strong className="text-white">Run Audit</strong> to inspect your PC without modifying any settings.
        </div>
      )}

      {report && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-xs">
            <div className="chrono-well rounded-xl p-3">
              <div className="text-[10px] uppercase text-slate-400">RAM Channel</div>
              <div className="font-bold text-white mt-0.5">{report.ram?.channelHint || 'Unavailable'}</div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                {report.ram?.configuredClockMHz ? `${report.ram.configuredClockMHz} MT/s` : 'Clock Unavailable'}
              </div>
            </div>
            <div className="chrono-well rounded-xl p-3">
              <div className="text-[10px] uppercase text-slate-400">PCIe Link</div>
              <div className="font-bold text-white mt-0.5">{report.pcie?.available ? 'Reported' : 'Unavailable'}</div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">{report.pcie?.label || 'Unavailable'}</div>
            </div>
            <div className="chrono-well rounded-xl p-3">
              <div className="text-[10px] uppercase text-slate-400">Pagefile</div>
              <div className="font-bold text-white mt-0.5">{report.pagefile?.label || 'Unavailable'}</div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                {report.pagefile?.automaticManaged === true ? 'Auto-managed' : (report.pagefile?.automaticManaged === false ? 'Manual' : 'Unavailable')}
              </div>
            </div>
            <div className="chrono-well rounded-xl p-3">
              <div className="text-[10px] uppercase text-slate-400">Throttle Bits</div>
              <div className="font-bold text-white mt-0.5">{report.thermal?.label || 'Unavailable'}</div>
              <div className="text-[10.5px] text-slate-400 mt-0.5">User-mode view</div>
            </div>
          </div>

          {report.findings?.length === 0 ? (
            <div className="chrono-well rounded-xl p-3.5 flex items-center gap-2 text-xs text-emerald-400 border border-emerald-500/30">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>No obvious configuration bottlenecks detected across exposed Windows user-mode checks.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {report.findings.map((f) => (
                <div key={f.id} className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${severityTone(f.severity)}`}>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      {f.severity === 'info' ? <Info className="w-3.5 h-3.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate">{f.title}</span>
                    </div>
                    <p className="text-[11px] opacity-90">{f.impact}</p>
                    <p className="text-[11px] opacity-80">{f.recommendation}</p>
                  </div>
                  {f.fixLabel && (
                    <button
                      type="button"
                      onClick={() => handleAction(f)}
                      className="chrono-btn-subtle shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold cursor-pointer"
                    >
                      <span>{f.fixLabel}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {Array.isArray(report.unavailableMetrics) && report.unavailableMetrics.length > 0 && (
            <div className="text-[10.5px] font-mono text-slate-400">
              Unavailable in user mode on this host: {report.unavailableMetrics.map((m) => m.metric).join(', ')}.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
