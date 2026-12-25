import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FolderOpen,
  ChevronRight,
  Loader2,
  XCircle,
  ExternalLink,
  HardDrive,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

const SEGMENT_COLORS = [
  '#ff661a',
  '#38bdf8',
  '#a855f7',
  '#f59e0b',
  '#ec4899',
  '#6366f1',
  '#14b8a6',
  '#f97316'
];
const FREE_SPACE_COLOR = '#22f3c4';

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num >= 1e12) return `${(num / 1e12).toFixed(2)} TB`;
  if (num >= 1e9) return `${(num / 1e9).toFixed(2)} GB`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(1)} MB`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(1)} KB`;
  return `${num} B`;
}

export default function DiskVisualizerPanel({ onLog }) {
  const [rootPath, setRootPath] = useState('C:\\');
  const [customPath, setCustomPath] = useState('');
  const [drives, setDrives] = useState([]);
  const [treeResult, setTreeResult] = useState(null);
  const [breadcrumbs, setBreadcrumbs] = useState([]);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [includeFreeSlice, setIncludeFreeSlice] = useState(true);

  const loadDrives = useCallback(async () => {
    try {
      const list = await window.electronAPI?.getDriveSpace?.();
      if (Array.isArray(list) && list.length > 0) {
        setDrives(list.filter(Boolean));
      }
    } catch {}
  }, []);

  const runScan = useCallback(async (targetOverride) => {
    const target = (targetOverride ?? (rootPath === 'custom' ? customPath.trim() : rootPath)) || 'C:\\';
    setScanning(true);
    onLog?.({
      title: 'Disk Space Visualizer Scan',
      type: 'info',
      message: `Mapping occupied & available free space under ${target}...`
    });
    try {
      const res = await window.electronAPI?.analyzeDiskSpaceTree?.(target, { maxDepth: 4, topChildren: 10 });
      if (res?.root) {
        setTreeResult(res);
        setBreadcrumbs([res.root]);
        setHoveredIdx(null);
        const freeSummary = res.volumeStats?.freeBytes ? ` · ${formatBytes(res.volumeStats.freeBytes)} free` : '';
        onLog?.({
          title: 'Disk Space Tree Ready',
          type: 'success',
          message: `Mapped ${formatBytes(res.root.sizeBytes)} occupied across ${(res.scannedEntries || 0).toLocaleString()} entries in ${target}${freeSummary}.`
        });
      }
    } catch (err) {
      onLog?.({ title: 'Disk Tree Error', type: 'error', message: err?.message || 'Scan failed' });
    } finally {
      setScanning(false);
    }
  }, [rootPath, customPath, onLog]);

  useEffect(() => {
    loadDrives();
    runScan('C:\\');
  }, []);

  const handleAbort = async () => {
    await window.electronAPI?.abortDiskTreeScan?.();
    setScanning(false);
    onLog?.({ title: 'Disk Tree Scan Cancelled', type: 'warning', message: 'Aborted active directory walk.' });
  };

  // Resolve real volumeStats from either analyzeDiskSpaceTree().volumeStats or getDriveSpace()
  const volumeStats = useMemo(() => {
    if (treeResult?.volumeStats && Number(treeResult.volumeStats.totalBytes) > 0) {
      return treeResult.volumeStats;
    }
    const activeTarget = (rootPath === 'custom' ? customPath : rootPath) || 'C:\\';
    const matchLetter = String(activeTarget).trim().slice(0, 2).toUpperCase();
    const matchedDrive = drives.find((d) => {
      const raw = String(d?.drive || d?.name || d?.letter || '').toUpperCase();
      return raw.startsWith(matchLetter);
    });
    if (matchedDrive) {
      const totalBytes = Number(matchedDrive.totalBytes) || ((Number(matchedDrive.totalGB) || 0) * (1024 ** 3));
      const freeBytes = Number(matchedDrive.freeBytes) || ((Number(matchedDrive.freeGB) || 0) * (1024 ** 3));
      const usedBytes = Number(matchedDrive.usedBytes) || Math.max(0, totalBytes - freeBytes);
      if (totalBytes > 0) {
        return {
          root: `${matchLetter}\\`,
          totalBytes,
          usedBytes,
          freeBytes,
          usedPercent: Number(((usedBytes / totalBytes) * 100).toFixed(1)),
          freePercent: Number(((freeBytes / totalBytes) * 100).toFixed(1))
        };
      }
    }
    return null;
  }, [treeResult, drives, rootPath, customPath]);

  const currentNode = breadcrumbs[breadcrumbs.length - 1] || treeResult?.root || null;
  const isAtRoot = breadcrumbs.length <= 1;
  const baseChildren = Array.isArray(currentNode?.children) ? currentNode.children : [];

  const displayItems = useMemo(() => {
    if (isAtRoot && includeFreeSlice && volumeStats && volumeStats.freeBytes > 0) {
      return [
        ...baseChildren,
        {
          name: 'Available Free Space',
          path: volumeStats.root || rootPath,
          sizeBytes: volumeStats.freeBytes,
          fileCount: 0,
          type: 'free_space',
          children: []
        }
      ];
    }
    return baseChildren;
  }, [baseChildren, isAtRoot, includeFreeSlice, volumeStats, rootPath]);

  const totalRingBytes = useMemo(() => {
    if (isAtRoot && includeFreeSlice && volumeStats && volumeStats.freeBytes > 0) {
      return Math.max(1, (Number(currentNode?.sizeBytes) || 0) + volumeStats.freeBytes);
    }
    return Math.max(1, Number(currentNode?.sizeBytes) || 1);
  }, [currentNode, isAtRoot, includeFreeSlice, volumeStats]);

  // Compute SVG donut ring segments (cap/rescale sum to 1.0 so segments never overlap/wrap)
  const ringRadius = 64;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const rawShares = displayItems.map((child) =>
    Math.max(0.01, (Number(child.sizeBytes) || 0) / totalRingBytes)
  );
  const shareSum = rawShares.reduce((acc, s) => acc + s, 0);
  const scaleFactor = shareSum > 1 ? 1 / shareSum : 1;
  let cumulativeOffset = 0;
  const ringSegments = displayItems.map((child, idx) => {
    const rawShare = (Number(child.sizeBytes) || 0) / totalRingBytes;
    const share = rawShares[idx] * scaleFactor;
    const dashLen = share * ringCircumference;
    const isFree = child.type === 'free_space';
    const seg = {
      child,
      idx,
      color: isFree ? FREE_SPACE_COLOR : SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
      dashArray: `${Math.max(1, dashLen - 1.5)} ${ringCircumference}`,
      dashOffset: -cumulativeOffset,
      pct: Math.round(rawShare * 1000) / 10
    };
    cumulativeOffset += dashLen;
    return seg;
  });

  const focusedNode = hoveredIdx !== null && displayItems[hoveredIdx] ? displayItems[hoveredIdx] : currentNode;

  const drillInto = (node) => {
    if (!node || node.type === 'free_space' || !Array.isArray(node.children) || node.children.length === 0) return;
    setBreadcrumbs((prev) => [...prev, node]);
    setHoveredIdx(null);
  };

  const jumpToBreadcrumb = (index) => {
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
    setHoveredIdx(null);
  };

  const driveOptions = useMemo(() => {
    if (drives.length > 0) {
      const seen = new Set();
      const opts = [];
      for (const d of drives) {
        const rawCandidate = String(d?.mount || d?.drive || d?.deviceId || d?.caption || d?.name || d?.letter || '').trim();
        const raw = (rawCandidate || 'C:').replace(/\\+$/, '');
        const root = /^[A-Za-z]$/.test(raw) ? `${raw.toUpperCase()}:\\` : `${raw}\\`;
        const key = root.toUpperCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const freeText = d?.freeFormatted || (d?.freeGB !== undefined ? `${d.freeGB} GB` : '');
        const totalText = d?.totalFormatted || (d?.totalGB !== undefined ? `${d.totalGB} GB` : '');
        opts.push({
          value: root,
          label: freeText && totalText ? `Drive ${root} (${freeText} free / ${totalText})` : `Drive ${root}`
        });
      }
      if (opts.length > 0) return opts;
    }
    return [
      { value: 'C:\\', label: 'Drive C:\\' },
      { value: 'D:\\', label: 'Drive D:\\' },
      { value: 'E:\\', label: 'Drive E:\\' }
    ];
  }, [drives]);

  return (
    <div data-search-target="storage-visualizer" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4 border-t border-t-cyan-400/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Icon3D name="storage" size={20} active className="shrink-0" />
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Interactive Disk Space Sunburst &amp; Treemap (WizTree-Lite)
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Compare total drive capacity, occupied folder space, and available free space. Click any subfolder block to drill down.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={rootPath}
              onChange={(e) => {
                const next = e.target.value;
                setRootPath(next);
                if (next !== 'custom') runScan(next);
              }}
              aria-label="Disk visualizer drive scope"
              className="bg-[#07090e] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#ff5500]"
            >
              {driveOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
              <option value="custom">Custom Path...</option>
            </select>

            {rootPath === 'custom' && (
              <input
                type="text"
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                placeholder="e.g. C:\Users"
                className="bg-[#07090e] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono w-44 focus:outline-none focus:border-[#ff5500]"
              />
            )}

            {scanning ? (
              <button
                type="button"
                onClick={handleAbort}
                className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-600 border border-rose-500/50 text-rose-200 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>CANCEL SCAN</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => runScan()}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>ANALYZE SPACE</span>
              </button>
            )}
          </div>
        </div>

        {/* Drive Volume Capacity Overview — Occupied vs Available Free Space */}
        {volumeStats && (
          <div className="chrono-well rounded-2xl p-3.5 space-y-2.5 border border-emerald-500/20 font-mono">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-black/35 border border-white/[0.07] px-3 py-2">
                <div className="text-[9.5px] text-slate-400 uppercase tracking-wider">Volume Capacity ({volumeStats.root})</div>
                <div className="text-sm font-black text-white mt-0.5">{formatBytes(volumeStats.totalBytes)}</div>
              </div>
              <div className="rounded-xl bg-black/35 border border-[#ff661a]/25 px-3 py-2">
                <div className="text-[9.5px] text-slate-400 uppercase tracking-wider">Occupied Space ({volumeStats.usedPercent}%)</div>
                <div className="text-sm font-black text-[#ff7029] mt-0.5">{formatBytes(volumeStats.usedBytes)}</div>
              </div>
              <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/35 px-3 py-2">
                <div className="text-[9.5px] text-emerald-300/90 uppercase tracking-wider flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-[#22f3c4]" />
                  <span>Available Free Space ({volumeStats.freePercent}%)</span>
                </div>
                <div className="text-sm font-black text-[#22f3c4] mt-0.5">{formatBytes(volumeStats.freeBytes)}</div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-2.5 rounded-full bg-slate-900/90 overflow-hidden flex border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-[#ff5500] to-[#ff8533] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, volumeStats.usedPercent))}%` }}
                  title={`Occupied: ${formatBytes(volumeStats.usedBytes)} (${volumeStats.usedPercent}%)`}
                />
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-[#22f3c4] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, volumeStats.freePercent))}%` }}
                  title={`Available Free: ${formatBytes(volumeStats.freeBytes)} (${volumeStats.freePercent}%)`}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-sm bg-[#ff661a]" />
                    Occupied ({formatBytes(volumeStats.usedBytes)})
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#22f3c4]">
                    <span className="w-2 h-2 rounded-sm bg-[#22f3c4]" />
                    Available Free ({formatBytes(volumeStats.freeBytes)})
                  </span>
                </div>
                {isAtRoot && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={includeFreeSlice}
                      onChange={(e) => setIncludeFreeSlice(e.target.checked)}
                      className="accent-[#22f3c4]"
                    />
                    <span>Show Free Space in Chart</span>
                  </label>
                )}
              </div>
            </div>
          </div>
        )}

        <SafetyTierBadge
          variant="banner"
          title="100% Read-Only Storage Map"
          safety={{
            tier: 'safe_recommended',
            plainSummary: 'Reads directory sizes and volume free space without modifying or deleting any files. Use Explorer icons to inspect large folders before removing anything.',
            nativeMethod: 'Bounded non-blocking user-mode directory traversal + OS statfs volume capacity query.'
          }}
        />

        {/* Breadcrumb Navigation */}
        {breadcrumbs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 chrono-well rounded-xl px-3 py-2 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb.path}-${idx}`}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                  <button
                    type="button"
                    onClick={() => jumpToBreadcrumb(idx)}
                    className={`px-2 py-0.5 rounded-lg transition cursor-pointer ${
                      idx === breadcrumbs.length - 1
                        ? 'bg-[#ff5500]/20 text-[#ff7029] font-bold'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
            {breadcrumbs.length > 1 && (
              <button
                type="button"
                onClick={() => jumpToBreadcrumb(0)}
                className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>ROOT</span>
              </button>
            )}
          </div>
        )}

        {scanning ? (
          <div className="chrono-well rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-slate-300 font-mono text-xs">
            <Loader2 className="w-7 h-7 text-[#ff661a] animate-spin" />
            <span>Walking folder hierarchy and reading available volume free space...</span>
          </div>
        ) : !currentNode ? (
          <div className="chrono-well rounded-2xl p-8 text-center text-xs text-slate-400 font-mono">
            Select a drive or folder above and click Analyze Space.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Interactive Sunburst Ring */}
            <div className="lg:col-span-5 chrono-well rounded-2xl p-4 flex flex-col items-center justify-center space-y-3">
              <div className="relative w-48 h-48 flex items-center justify-center">
                <svg className="w-48 h-48 -rotate-90" viewBox="0 0 160 160" role="img" aria-label="Disk usage and free space sunburst chart">
                  <circle
                    cx="80"
                    cy="80"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(148,163,184,0.14)"
                    strokeWidth="22"
                  />
                  {ringSegments.map((seg) => {
                    const segCanDrill = seg.child?.type !== 'free_space' && Array.isArray(seg.child?.children) && seg.child.children.length > 0;
                    return (
                      <circle
                        key={`${seg.child.path}-${seg.idx}`}
                        cx="80"
                        cy="80"
                        r={ringRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={hoveredIdx === seg.idx ? 26 : 22}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        role={segCanDrill ? 'button' : undefined}
                        tabIndex={segCanDrill ? 0 : undefined}
                        aria-label={`${seg.child.name} (${formatBytes(seg.child.sizeBytes)})`}
                        className="transition-all duration-200 cursor-pointer focus:outline-none focus-visible:stroke-white"
                        onMouseEnter={() => setHoveredIdx(seg.idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onFocus={() => setHoveredIdx(seg.idx)}
                        onBlur={() => setHoveredIdx(null)}
                        onClick={() => drillInto(seg.child)}
                        onKeyDown={(e) => {
                          if (segCanDrill && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            drillInto(seg.child);
                          }
                        }}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
                  <span className="text-[10px] font-mono text-slate-400 truncate max-w-[110px]">
                    {focusedNode?.name}
                  </span>
                  <span className={`text-base font-mono font-black ${focusedNode?.type === 'free_space' ? 'text-[#22f3c4]' : 'text-white'}`}>
                    {formatBytes(focusedNode?.sizeBytes)}
                  </span>
                  <span className="text-[10px] font-mono text-[#22f3c4]">
                    {focusedNode?.type === 'free_space'
                      ? 'Available Space'
                      : focusedNode?.fileCount
                        ? `${Number(focusedNode.fileCount).toLocaleString()} files`
                        : ''}
                  </span>
                </div>
              </div>

              <div className="w-full text-[10px] font-mono text-slate-400 flex items-center justify-between border-t border-white/[0.06] pt-2">
                <span>Entries scanned: {(treeResult?.scannedEntries || 0).toLocaleString()}</span>
                <span>{treeResult?.truncated ? 'Capped for speed' : 'Complete'}</span>
              </div>
            </div>

            {/* Right: Proportional Treemap & Drill-Down Bars */}
            <div className="lg:col-span-7 space-y-2">
              {displayItems.length === 0 ? (
                <div className="chrono-well rounded-xl p-6 text-center text-xs font-mono text-slate-400">
                  Leaf folder — no further subdirectories to expand.
                </div>
              ) : (
                displayItems.map((child, idx) => {
                  const isFree = child.type === 'free_space';
                  const pct = Math.max(0.1, Math.round(((Number(child.sizeBytes) || 0) / totalRingBytes) * 1000) / 10);
                  const canDrill = !isFree && Array.isArray(child.children) && child.children.length > 0;
                  const color = isFree ? FREE_SPACE_COLOR : SEGMENT_COLORS[idx % SEGMENT_COLORS.length];

                  return (
                    <div
                      key={`${child.path}-${child.type}-${idx}`}
                      role={canDrill ? 'button' : undefined}
                      tabIndex={canDrill ? 0 : undefined}
                      aria-label={canDrill ? `Open ${child.name} (${formatBytes(child.sizeBytes)})` : undefined}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onClick={() => canDrill && drillInto(child)}
                      onKeyDown={(e) => {
                        if (canDrill && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          drillInto(child);
                        }
                      }}
                      className={`chrono-well rounded-xl p-3 space-y-1.5 border transition ${
                        isFree
                          ? 'border-emerald-500/35 bg-emerald-950/20'
                          : canDrill
                            ? 'cursor-pointer hover:border-white/25 border-transparent'
                            : 'border-transparent'
                      } ${hoveredIdx === idx ? 'border-white/30' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          {isFree
                            ? <CheckCircle2 className="w-3.5 h-3.5 text-[#22f3c4] shrink-0" />
                            : <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                          <span className={`text-xs font-bold truncate ${isFree ? 'text-[#22f3c4]' : 'text-white'}`} title={child.path}>
                            {child.name}
                          </span>
                          {isFree && (
                            <span className="text-[9px] font-mono text-emerald-200 bg-emerald-950/70 border border-emerald-400/40 px-1.5 py-0.5 rounded shrink-0">
                              UNALLOCATED / FREE
                            </span>
                          )}
                          {canDrill && (
                            <span className="text-[9px] font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/30 px-1.5 py-0.5 rounded shrink-0">
                              DRILL IN ({child.children.length})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                          <span className={`font-bold ${isFree ? 'text-[#22f3c4]' : 'text-white'}`}>{formatBytes(child.sizeBytes)}</span>
                          <span className="text-[10px] text-slate-400 w-11 text-right">{pct}%</span>
                          {!isFree && child.type !== 'other' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                window.electronAPI?.showItemInFolder?.(child.path);
                              }}
                              title="Show folder in Explorer"
                              className="p-1 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="h-2 rounded-full bg-slate-900/80 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
