import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  AlertTriangle,
  ShieldAlert,
  FileText,
  ChevronDown,
  ChevronUp,
  CheckCircle2
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

function getGradeTone(grade) {
  if (!grade) return 'info';
  if (/Rock Solid|Stable|Clean/i.test(grade)) return 'keep';
  if (/Minor/i.test(grade)) return 'warning';
  return 'danger';
}

function getSeverityTone(sev) {
  if (sev === 'high' || sev === 'critical') return 'danger';
  if (sev === 'medium') return 'warning';
  return 'info';
}

export default function CrashDoctorPanel({ onLog }) {
  const [lookbackDays, setLookbackDays] = useState(30);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedUid, setExpandedUid] = useState(null);

  const runAnalysis = useCallback(async (daysOverride) => {
    const days = daysOverride ?? lookbackDays;
    setLoading(true);
    try {
      const res = await window.electronAPI?.analyzeCrashes?.({ lookbackDays: days });
      if (res) {
        setReport(res);
        if (Array.isArray(res.events) && res.events.length > 0) {
          setExpandedUid(res.events[0].uid);
        }
        onLog?.({
          title: 'Crash Doctor Analysis Complete',
          type: 'info',
          message: `Stability: ${res.stabilityGrade || 'Analyzed'} (${(res.events || []).length} event(s) over ${days} days).`
        });
      }
    } catch (err) {
      onLog?.({ title: 'Crash Doctor Error', type: 'error', message: err?.message || 'Could not inspect event logs.' });
    } finally {
      setLoading(false);
    }
  }, [lookbackDays, onLog]);

  useEffect(() => {
    runAnalysis(30);
  }, []);

  const counts = report?.counts || { bsodCount: 0, kernelPowerCount: 0, gpuTdrCount: 0, appCrashCount: 0, minidumpCount: 0 };
  const events = Array.isArray(report?.events) ? report.events : [];
  const minidumps = Array.isArray(report?.minidumps) ? report.minidumps : [];

  return (
    <div data-search-target="checkpoints-crash-doctor" className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-rose-500/40">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Icon3D name="crash_doctor" size={22} active className="shrink-0" />
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              BSOD &amp; Crash Doctor (Plain-English Event Analyzer)
            </h3>
            {report?.stabilityGrade && (
              <span
                className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5"
                data-chip-tone={getGradeTone(report.stabilityGrade)}
              >
                {report.stabilityGrade}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Translates Windows BugChecks, Kernel-Power 41 reboots, GPU TDR resets (LiveKernelEvent 141), and Minidumps into actionable fixes.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={lookbackDays}
            onChange={(e) => {
              const next = Number(e.target.value);
              setLookbackDays(next);
              runAnalysis(next);
            }}
            aria-label="Crash Doctor lookback window"
            className="bg-[#07090e] border border-white/15 rounded-xl px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-[#ff5500]"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>

          <button
            type="button"
            onClick={() => runAnalysis()}
            disabled={loading}
            className="px-3.5 py-1.5 rounded-xl chrono-btn text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>ANALYZE</span>
          </button>
        </div>
      </div>

      <SafetyTierBadge
        variant="banner"
        title="100% Read-Only Event Log & Minidump Inspection"
        safety={{
          tier: 'safe_recommended',
          plainSummary: 'Reads Windows System/Application crash logs and lists C:\\Windows\\Minidump files without modifying drivers or system files.',
          nativeMethod: 'Read-only Get-WinEvent + Stop Code translation dictionary.'
        }}
      />

      {/* Counter Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono">
        {[
          { label: 'BSOD BUGCHECKS', value: counts.bsodCount, danger: counts.bsodCount > 0 },
          { label: 'KERNEL-POWER 41', value: counts.kernelPowerCount, danger: counts.kernelPowerCount > 0 },
          { label: 'GPU TDR RESETS', value: counts.gpuTdrCount, warn: counts.gpuTdrCount > 0 },
          { label: 'APP CRASHES', value: counts.appCrashCount, warn: counts.appCrashCount > 2 },
          { label: 'MINIDUMP FILES', value: counts.minidumpCount, danger: counts.minidumpCount > 0 }
        ].map((item) => (
          <div key={item.label} className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400">{item.label}</div>
            <div className={`text-lg font-black mt-0.5 ${item.danger ? 'text-rose-400' : item.warn ? 'text-amber-300' : 'text-emerald-400'}`}>
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Events List */}
      <div className="space-y-2.5">
        {events.length === 0 ? (
          <div className="chrono-well rounded-xl p-6 flex items-center justify-center gap-2 text-xs font-mono text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <span>{loading ? 'Inspecting Windows Event Logs...' : `Zero critical BSOD or crash events detected in the last ${lookbackDays} days.`}</span>
          </div>
        ) : (
          events.map((evt) => {
            const isOpen = expandedUid === evt.uid;
            return (
              <div key={evt.uid} className="chrono-well rounded-xl border border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedUid(isOpen ? null : evt.uid)}
                  className="w-full p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.02] transition"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {evt.severity === 'high' ? (
                        <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span className="text-xs font-bold text-white font-mono">
                        {evt.stopName || evt.provider || `Event #${evt.eventId}`}
                      </span>
                      {evt.stopCode && (
                        <code className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/60 border border-white/10 text-cyan-300">
                          {evt.stopCode}
                        </code>
                      )}
                      <span
                        className="safety-chip rounded-full border font-mono font-bold text-[9px] px-2 py-0.5 uppercase"
                        data-chip-tone={getSeverityTone(evt.severity)}
                      >
                        {evt.severity || 'info'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {evt.faultingModule ? `Module: ${evt.faultingModule} • ` : ''}
                      {evt.faultingApp ? `App: ${evt.faultingApp} • ` : ''}
                      {evt.timestamp ? new Date(evt.timestamp).toLocaleString() : ''}
                    </div>
                  </div>
                  {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-1 border-t border-white/[0.06] space-y-2 text-xs">
                    {evt.likelyCause && (
                      <div>
                        <span className="font-mono text-[10px] font-bold uppercase text-amber-300 mr-1.5">Likely Cause:</span>
                        <span className="text-slate-200">{evt.likelyCause}</span>
                      </div>
                    )}
                    {evt.remediation && (
                      <div>
                        <span className="font-mono text-[10px] font-bold uppercase text-emerald-300 mr-1.5">Recommended Fix:</span>
                        <span className="text-slate-200">{evt.remediation}</span>
                      </div>
                    )}
                    {evt.summary && (
                      <div className="text-[11px] font-mono text-slate-400 pt-1">{evt.summary}</div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {minidumps.length > 0 && (
        <div className="chrono-well rounded-xl p-3 space-y-1.5 font-mono text-[11px]">
          <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-rose-400" />
            <span>MINIDUMP ARCHIVE ({minidumps.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {minidumps.map((d) => (
              <span key={d.name} className="px-2 py-1 rounded bg-black/50 border border-white/10 text-slate-300">
                {d.name} ({d.sizeKB} KB)
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
