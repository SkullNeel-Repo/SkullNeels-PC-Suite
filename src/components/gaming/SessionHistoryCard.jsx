import React, { useState, useEffect, useCallback } from 'react';
import { History, Trash2, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';

export default function SessionHistoryCard({ onLog }) {
  const [digests, setDigests] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getGameSessionDigests?.();
      if (Array.isArray(res)) setDigests(res);
      else if (Array.isArray(res?.digests)) setDigests(res.digests);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleClear = async () => {
    await window.electronAPI?.clearGameSessionDigests?.();
    setDigests([]);
    onLog?.({ title: 'Session History Cleared', type: 'info', message: 'Removed stored game session digests.' });
  };

  return (
    <section
      data-search-target="gaming-session-history"
      aria-label="Game Session History"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Game Session History &amp; Revert Verification
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Tracks average FPS, 1% / 0.1% lows, peak CPU/GPU temperatures, peak VRAM, and whether your baseline reverted cleanly after exit.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadHistory}
            disabled={loading}
            className="chrono-btn-subtle flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {digests.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="chrono-btn-subtle flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {digests.length === 0 ? (
        <div className="chrono-well rounded-xl p-4 text-xs text-slate-400">
          No game sessions logged yet. Launch a game with an enabled Game Profile to record FPS, lows, VRAM peaks, and clean baseline restoration.
        </div>
      ) : (
        <div className="space-y-2.5">
          {digests.map((d) => (
            <div key={d.id} className="chrono-well rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-extrabold text-white">{d.gameName}</span>{' '}
                  <span className="font-mono text-[10.5px] text-slate-400">({d.processName}) · {d.durationSec}s</span>
                </div>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold ${
                  d.revertedCleanly !== false
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                }`}>
                  {d.revertedCleanly !== false ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                  <span>{d.revertedCleanly !== false ? 'Reverted Cleanly' : 'Revert Issue'}</span>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono text-[11px]">
                <div><span className="text-slate-400">Avg:</span> <strong className="text-white">{d.avgFps || 'N/A'} FPS</strong></div>
                <div><span className="text-slate-400">1% Low:</span> <strong className="text-white">{d.fps1Low || 'N/A'}</strong></div>
                <div><span className="text-slate-400">0.1% Low:</span> <strong className="text-white">{d.fps01Low || 'N/A'}</strong></div>
                <div><span className="text-slate-400">Peak CPU:</span> <strong className="text-white">{d.peakCpuTemp != null ? `${d.peakCpuTemp}°C` : 'N/A'}</strong></div>
                <div><span className="text-slate-400">Peak GPU:</span> <strong className="text-white">{d.peakGpuTemp != null ? `${d.peakGpuTemp}°C` : 'N/A'}</strong></div>
                <div><span className="text-slate-400">Peak VRAM:</span> <strong className="text-white">{d.peakVramMB != null ? `${d.peakVramMB} MB` : (d.peakVramPercent != null ? `${d.peakVramPercent}%` : 'N/A')}</strong></div>
              </div>
              {d.revertError && (
                <div className="text-[11px] text-rose-400 font-mono">Revert error: {d.revertError}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
