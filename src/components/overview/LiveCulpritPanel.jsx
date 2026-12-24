import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Activity, ChevronDown, ChevronUp, Copy, FolderOpen, RotateCcw, AlertTriangle, RefreshCw } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

const POLL_INTERVAL_MS = 3500;

export default function LiveCulpritPanel({ onLog }) {
  const [expanded, setExpanded] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState('cpu');
  const [feedback, setFeedback] = useState('');
  const timerRef = useRef(null);
  const mountedRef = useRef(true);

  const fetchSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getLiveCulpritSnapshot?.();
      if (mountedRef.current && res?.ok) {
        setSnapshot(res);
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  // Demand-only polling: runs ONLY while expanded and stops immediately on collapse or unmount
  useEffect(() => {
    mountedRef.current = true;
    if (!expanded) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      window.electronAPI?.stopCulpritTriage?.();
      return () => {
        mountedRef.current = false;
      };
    }

    fetchSnapshot();
    timerRef.current = setInterval(fetchSnapshot, POLL_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      window.electronAPI?.stopCulpritTriage?.();
    };
  }, [expanded, fetchSnapshot]);

  const rows = category === 'cpu'
    ? (snapshot?.topCpu || [])
    : category === 'ram'
      ? (snapshot?.topRam || [])
      : category === 'disk'
        ? (snapshot?.topDisk || [])
        : (snapshot?.topNet || []);

  const handleCopy = async (item) => {
    const text = [
      `Process: ${item.friendlyName || item.name} (${item.name})`,
      `PID: ${item.pid}`,
      `CPU: ${item.cpuPercent ?? 'Unavailable'}%`,
      `RAM: ${item.ramMB ?? 'Unavailable'} MB`,
      `Disk: ${item.diskMBps ?? 'Unavailable'} MB/s`,
      `Path: ${item.path || 'Unavailable'}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(`Copied details for ${item.name}`);
    } catch {
      setFeedback('Unable to copy to clipboard.');
    }
  };

  const handleOpenLocation = async (item) => {
    const res = await window.electronAPI?.openCulpritFileLocation?.(item.path);
    if (!res?.ok) setFeedback(res?.error || 'Could not reveal file location.');
  };

  const handleRestart = async (item) => {
    const res = await window.electronAPI?.restartUserProcess?.({
      pid: item.pid,
      name: item.name,
      executablePath: item.path
    });
    if (res?.ok) {
      setFeedback(res.note || `Sent close request to ${item.name}.`);
      onLog?.({ title: 'Process Restart Requested', type: 'info', message: item.name });
      fetchSnapshot();
    } else {
      setFeedback(res?.error || 'Refused to close process.');
    }
  };

  return (
    <section
      data-search-target="overview-culprit-triage"
      aria-label="Why Is My PC Slow Live Culprit Triage"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-3"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Why Is My PC Slow? (Live Culprit Triage)
            </h3>
            <SafetyTierBadge entryId="live_culprit_triage" compact />
          </div>
          <p className="text-xs text-slate-400">
            Demand-only snapshot (0% idle load when collapsed). Shows top CPU, RAM, Disk &amp; Network offenders and background conflict warnings.
          </p>
        </div>
        <span className="chrono-btn-subtle p-2 rounded-lg shrink-0">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 pt-2 border-t border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'cpu', label: 'Top CPU' },
                { id: 'ram', label: 'Top RAM' },
                { id: 'disk', label: 'Top Disk' },
                { id: 'net', label: 'Top Network' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCategory(t.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-mono font-bold cursor-pointer ${
                    category === t.id ? 'chrono-btn' : 'chrono-btn-subtle'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={fetchSnapshot}
              disabled={loading}
              className="chrono-btn-subtle flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {Array.isArray(snapshot?.conflicts) && snapshot.conflicts.length > 0 && (
            <div className="space-y-1.5">
              {snapshot.conflicts.map((c) => (
                <div key={c.id} className="chrono-well rounded-xl px-3 py-2 border border-amber-500/35 flex items-start gap-2 text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-amber-300">{c.label}</strong>{' '}
                    <span className="text-slate-300">({c.processName}) — {c.advice}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {Array.isArray(snapshot?.browsers) && snapshot.browsers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="text-slate-400">Browser RAM:</span>
              {snapshot.browsers.map((b) => (
                <span key={b.browser} className="chrono-well px-2.5 py-1 rounded-lg text-white">
                  {b.browser}: {b.totalRamMB} MB ({b.processCount} proc)
                </span>
              ))}
            </div>
          )}

          {feedback && (
            <div className="text-[11px] font-mono text-cyan-400">{feedback}</div>
          )}

          <div className="space-y-2">
            {rows.length === 0 ? (
              <div className="chrono-well rounded-xl p-3 text-xs text-slate-400">
                {category === 'net' && snapshot?.networkMetricAvailable === false
                  ? 'Per-process network rate is Unavailable in this snapshot — use the Per-App Bandwidth monitor in Network tab.'
                  : (snapshot?.unavailableReason || 'No active process samples available yet.')}
              </div>
            ) : (
              rows.map((item) => (
                <div key={`${item.pid}-${item.name}`} className="chrono-well rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {item.friendlyName}{' '}
                      <span className="font-mono text-[10.5px] text-slate-400">({item.name} · PID {item.pid})</span>
                    </div>
                    <div className="font-mono text-[10.5px] text-slate-400">
                      CPU: {item.cpuPercent ?? 'N/A'}% · RAM: {item.ramMB ?? 'N/A'} MB · Disk: {item.diskMBps ?? 'N/A'} MB/s
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      title="Copy Details"
                      className="chrono-btn-subtle p-1.5 rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {item.canOpenLocation && (
                      <button
                        type="button"
                        onClick={() => handleOpenLocation(item)}
                        title="Open File Location"
                        className="chrono-btn-subtle p-1.5 rounded-lg cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {item.canRestart && (
                      <button
                        type="button"
                        onClick={() => handleRestart(item)}
                        title="Safely Close User Process"
                        className="chrono-btn-subtle px-2 py-1 rounded-lg flex items-center gap-1 text-[10.5px] font-mono cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Close</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
