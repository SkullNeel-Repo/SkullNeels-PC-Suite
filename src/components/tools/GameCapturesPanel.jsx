import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Film,
  Image as ImageIcon,
  FolderOpen,
  Trash2,
  RefreshCw,
  CheckSquare,
  Square,
  Loader2
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

function formatBytes(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= 1024 ** 3) return `${(b / (1024 ** 3)).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / (1024 ** 2)).toFixed(1)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${Math.round(b)} B`;
}

export default function GameCapturesPanel({ onLog }) {
  const [scanData, setScanData] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [sourceFilter, setSourceFilter] = useState('All');
  const [sortBy, setSortBy] = useState('size');
  const [selectedPaths, setSelectedPaths] = useState(() => new Set());
  const [feedback, setFeedback] = useState('');

  const runScan = useCallback(async () => {
    setIsScanning(true);
    setFeedback('');
    try {
      const res = await window.electronAPI?.scanGameCaptures?.();
      if (res?.ok) {
        setScanData(res);
        setSelectedPaths(new Set());
      }
    } finally {
      setIsScanning(false);
    }
  }, []);

  useEffect(() => {
    runScan();
  }, [runScan]);

  const clips = Array.isArray(scanData?.clips) ? scanData.clips : [];

  const sourceList = useMemo(() => {
    const counts = scanData?.bySource || {};
    return ['All', ...Object.keys(counts).sort()];
  }, [scanData]);

  const visibleClips = useMemo(() => {
    const list = clips.filter((c) => sourceFilter === 'All' || c.source === sourceFilter);
    return [...list].sort((a, b) => {
      if (sortBy === 'date') return Date.parse(b.modifiedAt || 0) - Date.parse(a.modifiedAt || 0);
      return (b.sizeBytes || 0) - (a.sizeBytes || 0);
    });
  }, [clips, sourceFilter, sortBy]);

  const toggleSelect = (p) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const allSelected = visibleClips.length > 0 && visibleClips.every((c) => selectedPaths.has(c.path));
    if (allSelected) {
      setSelectedPaths(new Set());
    } else {
      setSelectedPaths(new Set(visibleClips.map((c) => c.path)));
    }
  };

  const selectedBytes = useMemo(() => {
    return clips.filter((c) => selectedPaths.has(c.path)).reduce((a, b) => a + (b.sizeBytes || 0), 0);
  }, [clips, selectedPaths]);

  const handleDeleteSelected = async () => {
    if (selectedPaths.size === 0) return;
    setIsDeleting(true);
    setFeedback('');
    try {
      const list = Array.from(selectedPaths);
      const res = await window.electronAPI?.deleteGameCaptures?.(list, { permanent: false });
      if (res?.ok) {
        const msg = `Moved ${res.deletedCount} capture(s) to Recycle Bin — reclaimed ${formatBytes(res.reclaimedBytes)}.`;
        setFeedback(msg);
        onLog?.({ title: 'Game Captures Cleaned', type: 'success', message: msg });
        await runScan();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section aria-label="Game Clips and Captures Manager" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4">
        {(() => {
          const oldClips = clips.filter((c) => c.modifiedAt && (Date.now() - Date.parse(c.modifiedAt)) > 30 * 24 * 60 * 60 * 1000);
          const totalBytes = clips.reduce((a, c) => a + (c.sizeBytes || 0), 0);
          if (oldClips.length === 0 && totalBytes < 10 * 1024 ** 3) return null;
          return (
            <div className="chrono-well rounded-xl px-3.5 py-2.5 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-amber-300 font-semibold">
                {oldClips.length > 0
                  ? `${oldClips.length} capture(s) are older than 30 days`
                  : `Captures folder uses ${formatBytes(totalBytes)}`}
                {' — review before moving to Recycle Bin.'}
              </span>
              {oldClips.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedPaths(new Set(oldClips.map((c) => c.path)))}
                  className="chrono-btn-subtle px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-bold cursor-pointer"
                >
                  Select Older Than 30d
                </button>
              )}
            </div>
          );
        })()}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Icon3D name="largefiles" size={26} active className="shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
                Game Clips &amp; Captures Manager
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto-scans Xbox Game Bar, NVIDIA ShadowPlay, OBS Studio, Steam, Medal &amp; AMD ReLive captures so you can open or reclaim tens of gigabytes safely via Recycle Bin.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={runScan}
              disabled={isScanning}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 hover:text-white cursor-pointer disabled:opacity-50"
            >
              {isScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Rescan Clips</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              disabled={selectedPaths.size === 0 || isDeleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>
                {selectedPaths.size > 0
                  ? `Recycle ${selectedPaths.size} (${formatBytes(selectedBytes)})`
                  : 'Select Clips to Clean'}
              </span>
            </button>
          </div>
        </div>

        <SafetyTierBadge
          compact
          tier="safe_recommended"
          plainSummary="Deleted clips are moved to the Windows Recycle Bin by default so you can restore them anytime."
        />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Clips &amp; Captures Found</div>
            <div className="text-lg font-black text-white mt-0.5">{clips.length}</div>
          </div>
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Total Capture Footprint</div>
            <div className="text-lg font-black text-amber-300 mt-0.5">{formatBytes(scanData?.totalBytes || 0)}</div>
          </div>
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Selected to Reclaim</div>
            <div className="text-lg font-black text-emerald-300 mt-0.5">{formatBytes(selectedBytes)}</div>
          </div>
          <div className="chrono-well rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Capture Sources</div>
            <div className="text-sm font-bold text-cyan-300 mt-1">{Math.max(0, sourceList.length - 1)} detected</div>
          </div>
        </div>

        {feedback && (
          <div className="rounded-xl px-3.5 py-2.5 border sn-tone-success text-xs font-mono">
            {feedback}
          </div>
        )}

        {/* Filters & Sort Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Capture source filters">
            {sourceList.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer border whitespace-nowrap ${
                  sourceFilter === src
                    ? 'bg-[#ff5500]/20 border-[#ff5500]/60 text-white'
                    : 'chrono-btn-subtle border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {src}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs font-mono">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="px-2.5 py-1.5 rounded-lg chrono-btn-subtle text-[11px] text-slate-200 hover:text-white cursor-pointer"
            >
              {visibleClips.length > 0 && visibleClips.every((c) => selectedPaths.has(c.path)) ? 'Deselect All' : 'Select All Visible'}
            </button>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort game clips"
              className="rounded-lg px-2.5 py-1.5 sn-select text-[11px]"
            >
              <option value="size">Sort: Largest First</option>
              <option value="date">Sort: Newest First</option>
            </select>
          </div>
        </div>

        {/* Clips Table */}
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left border-collapse font-mono text-xs tabular-nums">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3 w-10">Pick</th>
                <th className="py-2.5 px-3">Capture File</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-3 text-right">Size</th>
                <th className="py-2.5 px-3">Modified</th>
                <th className="py-2.5 px-3 text-right">Folder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {visibleClips.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-slate-400">
                    {isScanning ? 'Scanning Videos, Captures, OBS, ShadowPlay, and Steam folders...' : 'No large game clips or recordings found.'}
                  </td>
                </tr>
              ) : (
                visibleClips.map((clip) => {
                  const checked = selectedPaths.has(clip.path);
                  return (
                    <tr key={clip.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => toggleSelect(clip.path)}
                          aria-label={`Select ${clip.name}`}
                          className="text-slate-300 hover:text-white cursor-pointer"
                        >
                          {checked ? <CheckSquare className="w-4 h-4 text-[#ff661a]" /> : <Square className="w-4 h-4" />}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 max-w-[340px]">
                        <div className="flex items-center gap-2 min-w-0">
                          {clip.mediaType === 'video' ? (
                            <Film className="w-4 h-4 text-cyan-400 shrink-0" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate" title={clip.name}>{clip.name}</div>
                            <div className="text-[10px] text-slate-400 truncate" title={clip.folder}>{clip.folder}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-200">{clip.source}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-amber-300">{formatBytes(clip.sizeBytes)}</td>
                      <td className="py-2.5 px-3 text-slate-400">{new Date(clip.modifiedAt).toLocaleDateString()}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => window.electronAPI?.showItemInFolder?.(clip.path)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg chrono-btn-subtle text-[10.5px] text-cyan-300 hover:text-white cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>Open</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
