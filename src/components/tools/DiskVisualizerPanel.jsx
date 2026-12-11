import React, { useState, useEffect, useCallback } from 'react';
import {
  FolderOpen,
  ChevronRight,
  Loader2,
  XCircle,
  ExternalLink,
  HardDrive,
  RotateCcw
} from 'lucide-react';
import Icon3D from '../Icon3D';
import SafetyTierBadge from '../SafetyTierBadge';

const SEGMENT_COLORS = [
  '#ff661a',
  '#22f3c4',
  '#38bdf8',
  '#a855f7',
  '#f59e0b',
  '#ec4899',
  '#10b981',
  '#6366f1'
];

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
  const [treeResult, setTreeResult] = useState(null);
  const [breadcrumbs, setBreadcrumbs] = useState([]);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [scanning, setScanning] = useState(false);

  const runScan = useCallback(async (targetOverride) => {
    const target = (targetOverride ?? (rootPath === 'custom' ? customPath.trim() : rootPath)) || 'C:\\';
    setScanning(true);
    onLog?.({
      title: 'Disk Space Visualizer Scan',
      type: 'info',
      message: `Mapping folder sizes under ${target}...`
    });
    try {
      const res = await window.electronAPI?.analyzeDiskSpaceTree?.(target, { maxDepth: 4, topChildren: 10 });
      if (res?.root) {
        setTreeResult(res);
        setBreadcrumbs([res.root]);
        setHoveredIdx(null);
        onLog?.({
          title: 'Disk Space Tree Ready',
          type: 'success',
          message: `Mapped ${formatBytes(res.root.sizeBytes)} across ${(res.scannedEntries || 0).toLocaleString()} entries in ${target}.`
        });
      }
    } catch (err) {
      onLog?.({ title: 'Disk Tree Error', type: 'error', message: err?.message || 'Scan failed' });
    } finally {
      setScanning(false);
    }
  }, [rootPath, customPath, onLog]);

  useEffect(() => {
    runScan('C:\\');
  }, []);

  const handleAbort = async () => {
    await window.electronAPI?.abortDiskTreeScan?.();
    setScanning(false);
    onLog?.({ title: 'Disk Tree Scan Cancelled', type: 'warning', message: 'Aborted active directory walk.' });
  };

  const currentNode = breadcrumbs[breadcrumbs.length - 1] || treeResult?.root || null;
  const children = Array.isArray(currentNode?.children) ? currentNode.children : [];
  const totalBytes = Number(currentNode?.sizeBytes) || 1;

  // Compute SVG donut ring segments
  const ringRadius = 64;
  const ringCircumference = 2 * Math.PI * ringRadius;
  let cumulativeOffset = 0;
  const ringSegments = children.map((child, idx) => {
    const share = Math.max(0.01, (Number(child.sizeBytes) || 0) / totalBytes);
    const dashLen = share * ringCircumference;
    const seg = {
      child,
      idx,
      color: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
      dashArray: `${Math.max(2, dashLen - 2)} ${ringCircumference}`,
      dashOffset: -cumulativeOffset,
      pct: Math.round(share * 1000) / 10
    };
    cumulativeOffset += dashLen;
    return seg;
  });

  const focusedNode = hoveredIdx !== null && children[hoveredIdx] ? children[hoveredIdx] : currentNode;

  const drillInto = (node) => {
    if (!node || !Array.isArray(node.children) || node.children.length === 0) return;
    setBreadcrumbs((prev) => [...prev, node]);
    setHoveredIdx(null);
  };

  const jumpToBreadcrumb = (index) => {
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
    setHoveredIdx(null);
  };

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
              Visualize what is consuming drive space by folder. Click any subfolder block to drill down.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={rootPath}
              onChange={(e) => setRootPath(e.target.value)}
              aria-label="Disk visualizer drive scope"
              className="bg-[#07090e] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#ff5500]"
            >
              <option value="C:\">Drive C:\</option>
              <option value="D:\">Drive D:\</option>
              <option value="E:\">Drive E:\</option>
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

        <SafetyTierBadge
          variant="banner"
          title="100% Read-Only Storage Map"
          safety={{
            tier: 'safe_recommended',
            plainSummary: 'Reads directory sizes without modifying or deleting any files. Use Explorer icons to inspect large folders before removing anything.',
            nativeMethod: 'Bounded non-blocking user-mode directory traversal with AbortSignal cancellation.'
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
            <span>Walking folder hierarchy and aggregating sizes...</span>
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
                <svg className="w-48 h-48 -rotate-90" viewBox="0 0 160 160" role="img" aria-label="Disk usage sunburst chart">
                  <circle
                    cx="80"
                    cy="80"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(148,163,184,0.14)"
                    strokeWidth="22"
                  />
                  {ringSegments.map((seg) => (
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
                      className="transition-all duration-200 cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(seg.idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onClick={() => drillInto(seg.child)}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
                  <span className="text-[10px] font-mono text-slate-400 truncate max-w-[110px]">
                    {focusedNode?.name}
                  </span>
                  <span className="text-base font-mono font-black text-white">
                    {formatBytes(focusedNode?.sizeBytes)}
                  </span>
                  <span className="text-[10px] font-mono text-[#22f3c4]">
                    {focusedNode?.fileCount ? `${Number(focusedNode.fileCount).toLocaleString()} files` : ''}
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
              {children.length === 0 ? (
                <div className="chrono-well rounded-xl p-6 text-center text-xs font-mono text-slate-400">
                  Leaf folder — no further subdirectories to expand.
                </div>
              ) : (
                children.map((child, idx) => {
                  const pct = Math.max(1, Math.round(((Number(child.sizeBytes) || 0) / totalBytes) * 1000) / 10);
                  const canDrill = Array.isArray(child.children) && child.children.length > 0;
                  const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];

                  return (
                    <div
                      key={`${child.path}-${idx}`}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onClick={() => canDrill && drillInto(child)}
                      className={`chrono-well rounded-xl p-3 space-y-1.5 border transition ${
                        canDrill ? 'cursor-pointer hover:border-white/25' : 'border-transparent'
                      } ${hoveredIdx === idx ? 'border-white/30' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-xs font-bold text-white truncate" title={child.path}>
                            {child.name}
                          </span>
                          {canDrill && (
                            <span className="text-[9px] font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/30 px-1.5 py-0.5 rounded shrink-0">
                              DRILL IN ({child.children.length})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                          <span className="font-bold text-white">{formatBytes(child.sizeBytes)}</span>
                          <span className="text-[10px] text-slate-400 w-11 text-right">{pct}%</span>
                          {child.type !== 'other' && (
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
