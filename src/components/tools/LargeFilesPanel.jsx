import React, { useState } from 'react';
import { Loader2, HardDrive, ExternalLink, Trash2, AlertTriangle, X, CheckSquare, Square, RotateCcw } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import StickyActionBar from '../StickyActionBar';

export default function LargeFilesPanel({
  largeFiles,
  largeRootPath = '',
  setLargeRootPath,
  largeMaxDepth = 6,
  setLargeMaxDepth,
  deleteMode = 'recycle',
  setDeleteMode,
  isScanningFiles,
  scanProgress,
  confirmDeletePath,
  setConfirmDeletePath,
  deletingPath,
  safety,
  onLog,
  showToast,
  onScanLargeFiles,
  onAbortScan,
  onPermanentDeleteFile
}) {
  const [selectedPaths, setSelectedPaths] = useState(() => new Set());
  const isRecycleMode = deleteMode !== 'permanent';

  const toggleSelect = (p) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const selectAll = () => setSelectedPaths(new Set(largeFiles.map((f) => f.path)));
  const clearAll = () => setSelectedPaths(new Set());

  const handleBatchDelete = async () => {
    const targets = largeFiles.filter((f) => selectedPaths.has(f.path));
    for (const f of targets) {
      await onPermanentDeleteFile?.(f.path, f.name);
    }
    setSelectedPaths(new Set());
  };

  const selectedMB = largeFiles
    .filter((f) => selectedPaths.has(f.path))
    .reduce((sum, f) => sum + (f.sizeMB || 0), 0);

  return (
    <div data-search-target="storage-largefiles" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-purple-500/40">
        <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Large File &amp; Drive Space Scanner
              </h3>
              {largeFiles.length > 0 && (
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40 font-mono">
                  {(largeFiles.reduce((s, f) => s + (f.sizeMB || 0), 0) / 1024).toFixed(2)} GB TOTAL
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Finds large files (&gt; 500 MB) across user folders or whole drives. <span className="text-slate-300 font-medium">Folder Depth</span> sets how many nested subfolder levels to search (Quick = fastest, Deep = most thorough).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {setDeleteMode && (
              <div
                role="group"
                aria-label="Large files deletion mode"
                className="inline-flex rounded-xl border border-white/15 bg-black/40 p-0.5 text-[11px] font-mono"
              >
                <button
                  type="button"
                  onClick={() => setDeleteMode('recycle')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer flex items-center gap-1 ${
                    isRecycleMode
                      ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Recycle Bin</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteMode('permanent')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer flex items-center gap-1 ${
                    !isRecycleMode
                      ? 'bg-rose-950/70 text-rose-300 border border-rose-500/45'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Permanent</span>
                </button>
              </div>
            )}

            {setLargeRootPath && (
              <select
                value={largeRootPath}
                onChange={(e) => setLargeRootPath(e.target.value)}
                disabled={isScanningFiles}
                aria-label="Large files scan scope"
                className="sn-select rounded-xl px-2.5 py-2 text-xs font-mono"
              >
                <option value="">User Folders</option>
                <option value="C:\">Drive C:\</option>
                <option value="D:\">Drive D:\</option>
                <option value="E:\">Drive E:\</option>
              </select>
            )}

            {setLargeMaxDepth && (
              <label
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400"
                title="How many nested subfolder levels deep to scan. Quick (4) is fastest; Standard (6) balances speed and coverage; Deep (8) reaches deeply nested folders."
              >
                <span className="hidden sm:inline text-slate-400">Depth:</span>
                <select
                  value={largeMaxDepth}
                  onChange={(e) => setLargeMaxDepth(Number(e.target.value))}
                  disabled={isScanningFiles}
                  aria-label="Folder scan depth (subfolder levels)"
                  className="sn-select rounded-xl px-2.5 py-2 text-xs font-mono"
                >
                  <option value={4}>Quick (4 folders deep)</option>
                  <option value={6}>Standard (6 folders deep)</option>
                  <option value={8}>Deep (8 folders deep)</option>
                </select>
              </label>
            )}

            {isScanningFiles && onAbortScan ? (
              <button
                type="button"
                onClick={onAbortScan}
                className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-600 border border-rose-500/50 text-rose-200 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>CANCEL SCAN</span>
              </button>
            ) : (
              <button
                onClick={onScanLargeFiles}
                disabled={isScanningFiles}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5 shrink-0"
              >
                {isScanningFiles ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
                <span>{isScanningFiles ? 'SCANNING...' : 'SCAN LARGE FILES'}</span>
              </button>
            )}
          </div>
        </div>

        {isScanningFiles && scanProgress && (
          <div className="chrono-well rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono text-cyan-300">
            <span className="truncate">
              Scanning: {scanProgress.currentPath || scanProgress.phase || 'Walking directories...'}
            </span>
            <span className="shrink-0 text-slate-300">
              {scanProgress.scannedFiles != null ? `${Number(scanProgress.scannedFiles).toLocaleString()} files` : ''}
            </span>
          </div>
        )}

        <SafetyTierBadge
          variant="banner"
          title={isRecycleMode ? 'Large Files — Recycle Bin Safe Mode Active' : 'Large Files — Permanent Deletion Warning'}
          safety={isRecycleMode ? {
            tier: 'safe_recommended',
            plainSummary: 'Recycle Bin mode is enabled by default. Confirmed files are moved safely to Windows Recycle Bin so you can restore them anytime, and protected OS / anti-cheat paths are blocked.',
            expectedImpact: 'Reclaims storage safely from forgotten ISOs, videos, or installers with full undo capability.',
            sideEffects: 'Files stay in Windows Recycle Bin until you empty it.',
            nativeMethod: 'Electron shell.trashItem (Windows SHFileOperation Recycle Bin) + Anti-Cheat path guard.',
            chips: ['Recoverable']
          } : (safety || {
            tier: 'caution',
            plainSummary: 'Permanent mode bypasses the Recycle Bin and unlinks confirmed files directly from disk.',
            expectedImpact: 'Immediately reclaims disk space from large files.',
            sideEffects: 'Permanent deletion cannot be undone; use the Explorer icon to inspect unfamiliar files first.',
            nativeMethod: 'User-mode directory scan + direct fs.unlink on confirmed paths.',
            chips: ['Irreversible']
          })}
          onLog={onLog}
          showToast={showToast}
        />

        <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3 max-h-[56vh] overflow-y-auto pr-1">
          {largeFiles.length === 0 ? (
            <div className="chrono-well p-6 text-center text-xs text-slate-400 font-mono rounded-xl 2xl:col-span-2">
              Click Scan Large Files above to discover files larger than 500 MB.
            </div>
          ) : (
            largeFiles.map((file) => {
              const isConfirming = confirmDeletePath === file.path;
              const isDeleting = deletingPath === file.path;
              const isChecked = selectedPaths.has(file.path);

              return (
                <div
                  key={file.path}
                  className={`chrono-well p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                    isConfirming ? 'border-rose-500/70 bg-rose-950/20' : isChecked ? 'border-[#ff5500]/55' : 'hover:border-white/20'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleSelect(file.path)}
                      aria-label={`Select ${file.name}`}
                      className="mt-0.5 text-[#ff5500] shrink-0 cursor-pointer"
                    >
                      {isChecked ? <CheckSquare className="w-4 h-4 text-[#ff5500]" /> : <Square className="w-4 h-4 text-slate-600" />}
                    </button>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-white truncate">{file.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono truncate select-all" title={file.path}>
                        {file.path}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0 self-end sm:self-center">
                    <span className="font-mono text-xs font-bold text-[#ff661a] bg-[#ff5500]/10 px-2.5 py-1.5 rounded-lg border border-[#ff5500]/35">
                      {file.sizeMB >= 1024 ? `${(file.sizeMB / 1024).toFixed(2)} GB (${file.sizeMB} MB)` : `${file.sizeMB} MB`}
                    </span>

                    {!isConfirming ? (
                      <>
                        <button
                          onClick={() => window.electronAPI?.showItemInFolder?.(file.path)}
                          title="Show file in Windows Explorer"
                          className="p-2 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setConfirmDeletePath(file.path)}
                          disabled={Boolean(deletingPath)}
                          title={isRecycleMode ? 'Move this file to Windows Recycle Bin (recoverable)' : 'Permanently delete this file (bypasses Recycle Bin)'}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                            isRecycleMode
                              ? 'bg-emerald-950/60 hover:bg-emerald-600 border-emerald-500/45 text-emerald-300 hover:text-white'
                              : 'bg-rose-950/70 hover:bg-rose-600 border-rose-500/50 text-rose-300 hover:text-white'
                          }`}
                        >
                          {isRecycleMode ? <RotateCcw className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                          <span>{isRecycleMode ? 'RECYCLE BIN' : 'PERMANENT DELETE'}</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center space-x-1.5 animate-in fade-in duration-150">
                        <button
                          onClick={() => onPermanentDeleteFile(file.path, file.name)}
                          disabled={isDeleting}
                          className={`px-3 py-1.5 rounded-lg border text-white text-xs font-mono font-extrabold uppercase transition flex items-center space-x-1.5 cursor-pointer ${
                            isRecycleMode
                              ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400'
                              : 'bg-rose-600 hover:bg-rose-500 border-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.45)]'
                          }`}
                        >
                          {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                          <span>{isDeleting ? 'WORKING...' : isRecycleMode ? 'CONFIRM RECYCLE' : 'CONFIRM DELETE'}</span>
                        </button>
                        <button
                          onClick={() => setConfirmDeletePath(null)}
                          disabled={isDeleting}
                          className="p-1.5 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <StickyActionBar
        selectedCount={selectedPaths.size}
        totalCount={largeFiles.length}
        detailText={selectedMB > 0 ? `Selected: ${selectedMB >= 1024 ? `${(selectedMB / 1024).toFixed(2)} GB` : `${selectedMB} MB`}` : ''}
        onSelectAll={largeFiles.length > 0 ? selectAll : undefined}
        onClear={clearAll}
        secondaryAction={{
          label: isScanningFiles ? 'SCANNING...' : 'SCAN LARGE FILES',
          onClick: onScanLargeFiles,
          disabled: isScanningFiles,
          icon: isScanningFiles ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />
        }}
        primaryAction={{
          label: deletingPath ? 'WORKING...' : (isRecycleMode ? 'RECYCLE SELECTED' : 'DELETE SELECTED'),
          onClick: handleBatchDelete,
          disabled: Boolean(deletingPath) || selectedPaths.size === 0,
          icon: isRecycleMode ? <RotateCcw className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />
        }}
      />
    </div>
  );
}
