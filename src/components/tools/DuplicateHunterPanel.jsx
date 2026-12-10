import React, { useState } from 'react';
import { Loader2, Copy, Trash2, X, CheckSquare, Square, RotateCcw } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import StickyActionBar from '../StickyActionBar';

export default function DuplicateHunterPanel({
  dupFolder,
  setDupFolder,
  dupMaxDepth = 6,
  setDupMaxDepth,
  deleteMode = 'recycle',
  setDeleteMode,
  duplicateGroups,
  isScanningDups,
  scanProgress,
  confirmDeletePath,
  setConfirmDeletePath,
  deletingPath,
  safety,
  onLog,
  showToast,
  onScanDuplicates,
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

  const selectDuplicateCopiesOnly = () => {
    const next = new Set();
    for (const g of duplicateGroups) {
      g.files.forEach((f, idx) => {
        if (idx > 0) next.add(f.path);
      });
    }
    setSelectedPaths(next);
  };

  const clearAll = () => setSelectedPaths(new Set());

  const handleBatchDelete = async () => {
    for (const g of duplicateGroups) {
      for (const f of g.files) {
        if (selectedPaths.has(f.path)) {
          await onPermanentDeleteFile?.(f.path, f.name);
        }
      }
    }
    setSelectedPaths(new Set());
  };

  return (
    <div data-search-target="storage-duplicates" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-amber-500/40">
        <div className="flex flex-col gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="space-y-1">
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Duplicate File Hunter (SHA-256 Verified)
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Detects bit-for-bit duplicate files via SHA-256 hashing. <span className="text-slate-300 font-medium">Folder Depth</span> sets how many nested subfolder levels to check (Quick = fastest, Deep = most thorough).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {setDeleteMode && (
              <div
                role="group"
                aria-label="Duplicate files deletion mode"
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

            <select
              value={dupFolder}
              onChange={(e) => setDupFolder(e.target.value)}
              disabled={isScanningDups}
              aria-label="Duplicate hunter scan folder"
              className="sn-select rounded-xl px-3 py-2 text-xs font-mono"
            >
              <option value="Downloads">Downloads</option>
              <option value="Documents">Documents</option>
              <option value="Desktop">Desktop</option>
              <option value="Pictures">Pictures</option>
              <option value="C:\">Drive C:\</option>
              <option value="D:\">Drive D:\</option>
              <option value="E:\">Drive E:\</option>
            </select>

            {setDupMaxDepth && (
              <label
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400"
                title="How many nested subfolder levels deep to search for duplicates. Quick (4) is fastest; Standard (6) balances speed and coverage; Deep (8) reaches deeply nested folders."
              >
                <span className="hidden sm:inline text-slate-400">Depth:</span>
                <select
                  value={dupMaxDepth}
                  onChange={(e) => setDupMaxDepth(Number(e.target.value))}
                  disabled={isScanningDups}
                  aria-label="Duplicate scan folder depth (subfolder levels)"
                  className="sn-select rounded-xl px-2.5 py-2 text-xs font-mono"
                >
                  <option value={4}>Quick (4 folders deep)</option>
                  <option value={6}>Standard (6 folders deep)</option>
                  <option value={8}>Deep (8 folders deep)</option>
                </select>
              </label>
            )}

            {isScanningDups && onAbortScan ? (
              <button
                type="button"
                onClick={onAbortScan}
                className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-600 border border-rose-500/50 text-rose-200 text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>CANCEL</span>
              </button>
            ) : (
              <button
                onClick={onScanDuplicates}
                disabled={isScanningDups}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5"
              >
                {isScanningDups ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{isScanningDups ? 'HASHING...' : 'FIND DUPLICATES'}</span>
              </button>
            )}
          </div>
        </div>

        {isScanningDups && scanProgress && (
          <div className="chrono-well rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono text-amber-300">
            <span className="truncate">
              {scanProgress.phase || 'Hashing'}: {scanProgress.currentPath || 'Processing candidate buckets...'}
            </span>
            <span className="shrink-0 text-slate-300">
              {scanProgress.hashedFiles != null ? `${Number(scanProgress.hashedFiles).toLocaleString()} hashed` : ''}
            </span>
          </div>
        )}

        <SafetyTierBadge
          variant="banner"
          title={isRecycleMode ? 'SHA-256 Duplicate Verification — Recycle Bin Safe Mode' : 'SHA-256 Duplicate Verification — Permanent Delete'}
          safety={isRecycleMode ? {
            tier: 'safe_recommended',
            plainSummary: 'Groups files only when size, header fingerprint, and full SHA-256 hash match 100%. Recycle Bin mode sends extra copies safely to Windows Recycle Bin so you can undo anytime.',
            expectedImpact: 'Safely removes exact duplicate downloads, media, and documents while keeping ORIGINAL copies.',
            sideEffects: 'Removed copies stay recoverable in Windows Recycle Bin.',
            nativeMethod: 'Size bucketing + parallel SHA-256 verification + shell.trashItem.',
            chips: ['Recoverable']
          } : (safety || {
            tier: 'caution',
            plainSummary: 'Groups files only when file size, partial header fingerprint, and full cryptographic SHA-256 hash match 100%. Deleting a duplicate permanently removes that copy.',
            expectedImpact: 'Safely identifies exact duplicate downloads, media, and documents.',
            sideEffects: 'Always keep at least one ORIGINAL copy; permanent deletion bypasses the Recycle Bin.',
            nativeMethod: 'Size bucketing + parallel bounded-concurrency streaming SHA-256 verification.',
            chips: ['Irreversible']
          })}
          onLog={onLog}
          showToast={showToast}
        />

        <div className="space-y-3 max-h-[56vh] overflow-y-auto pr-1">
          {duplicateGroups.length === 0 ? (
            <div className="chrono-well p-6 text-center text-xs text-slate-400 font-mono rounded-xl">
              Select a folder or drive and click Find Duplicates above to verify identical files by SHA-256 hash.
            </div>
          ) : (
            duplicateGroups.map((group) => (
              <div key={group.hash} className="chrono-well p-3.5 rounded-xl space-y-2 font-mono text-xs">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-1.5">
                  <span className="text-[10px] text-slate-400">
                    {(group.algorithm || 'SHA-256').toUpperCase()}: <strong className="text-cyan-400">{group.hash.slice(0, 14)}...</strong>
                  </span>
                  <span className="text-[10px] font-bold text-[#ff661a] bg-[#ff5500]/10 px-2 py-0.5 rounded border border-[#ff5500]/30">
                    {group.files.length} COPIES • {group.sizeMB} MB EACH
                  </span>
                </div>

                <div className="space-y-1.5">
                  {group.files.map((f, fIdx) => {
                    const isConfirming = confirmDeletePath === f.path;
                    const isDeleting = deletingPath === f.path;
                    const isChecked = selectedPaths.has(f.path);
                    return (
                      <div key={f.path} className="flex items-center justify-between gap-2 bg-black/40 p-2 rounded-lg border border-white/[0.05]">
                        <button
                          type="button"
                          disabled={fIdx === 0}
                          onClick={() => toggleSelect(f.path)}
                          aria-label={`Select duplicate ${f.name}`}
                          className={`shrink-0 ${fIdx === 0 ? 'opacity-25 cursor-not-allowed' : 'cursor-pointer text-[#ff5500]'}`}
                        >
                          {isChecked ? <CheckSquare className="w-4 h-4 text-[#ff5500]" /> : <Square className="w-4 h-4 text-slate-600" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center space-x-2">
                            <span className="text-white font-bold truncate">{f.name}</span>
                            {fIdx === 0 && (
                              <span className="text-[9px] bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 px-1.5 rounded">
                                ORIGINAL
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate select-all">{f.path}</div>
                        </div>

                        {!isConfirming ? (
                          <button
                            onClick={() => setConfirmDeletePath(f.path)}
                            disabled={Boolean(deletingPath)}
                            className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition flex items-center space-x-1 cursor-pointer shrink-0 ${
                              isRecycleMode
                                ? 'bg-emerald-950/60 hover:bg-emerald-600 border-emerald-500/45 text-emerald-300 hover:text-white'
                                : 'bg-rose-950/70 hover:bg-rose-600 border-rose-500/50 text-rose-300 hover:text-white'
                            }`}
                          >
                            {isRecycleMode ? <RotateCcw className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                            <span>{isRecycleMode ? 'RECYCLE' : 'DELETE'}</span>
                          </button>
                        ) : (
                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              onClick={() => onPermanentDeleteFile(f.path, f.name)}
                              disabled={isDeleting}
                              className={`px-2.5 py-1 rounded-lg text-white text-[10px] font-extrabold transition cursor-pointer ${
                                isRecycleMode ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
                              }`}
                            >
                              {isDeleting ? '...' : isRecycleMode ? 'RECYCLE' : 'CONFIRM'}
                            </button>
                            <button
                              onClick={() => setConfirmDeletePath(null)}
                              disabled={isDeleting}
                              className="p-1 rounded-lg chrono-btn-subtle text-slate-300 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <StickyActionBar
        selectedCount={selectedPaths.size}
        selectionLabel="copies selected"
        onSafeRecommended={duplicateGroups.length > 0 ? selectDuplicateCopiesOnly : undefined}
        safeRecommendedLabel="Select Extra Copies"
        onClear={clearAll}
        secondaryAction={{
          label: isScanningDups ? 'HASHING...' : 'FIND DUPLICATES',
          onClick: onScanDuplicates,
          disabled: isScanningDups,
          icon: isScanningDups ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />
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
