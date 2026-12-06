import React, { useState } from 'react';
import { Loader2, Copy, Trash2, X, CheckSquare, Square } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import StickyActionBar from '../StickyActionBar';

export default function DuplicateHunterPanel({
  dupFolder,
  setDupFolder,
  duplicateGroups,
  isScanningDups,
  confirmDeletePath,
  setConfirmDeletePath,
  deletingPath,
  safety,
  onLog,
  showToast,
  onScanDuplicates,
  onPermanentDeleteFile
}) {
  const [selectedPaths, setSelectedPaths] = useState(() => new Set());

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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Duplicate File Hunter (MD5 Verified)
            </h3>
            <p className="text-xs text-slate-400">
              Detects bit-for-bit duplicate files inside user profile directories so you can safely delete extra copies permanently.
            </p>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <select
              value={dupFolder}
              onChange={(e) => setDupFolder(e.target.value)}
              className="bg-[#07090e] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#ff5500]"
            >
              <option value="Downloads">Downloads</option>
              <option value="Documents">Documents</option>
              <option value="Desktop">Desktop</option>
              <option value="Pictures">Pictures</option>
            </select>

            <button
              onClick={onScanDuplicates}
              disabled={isScanningDups}
              className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5"
            >
              {isScanningDups ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{isScanningDups ? 'HASHING...' : 'FIND DUPLICATES'}</span>
            </button>
          </div>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="MD5 Duplicate Verification & Deletion"
          safety={safety || {
            tier: 'caution',
            plainSummary: 'Groups files only when both file size and cryptographic MD5 hash match 100%. Deleting a duplicate permanently removes that copy.',
            expectedImpact: 'Safely identifies exact duplicate downloads, media, and documents.',
            sideEffects: 'Always keep at least one ORIGINAL copy; permanent deletion bypasses the Recycle Bin.',
            nativeMethod: 'Recursive size bucketing + streaming MD5 verification.',
            chips: ['Irreversible']
          }}
          onLog={onLog}
          showToast={showToast}
        />

        <div className="space-y-3 max-h-[56vh] overflow-y-auto pr-1">
          {duplicateGroups.length === 0 ? (
            <div className="chrono-well p-6 text-center text-xs text-slate-400 font-mono rounded-xl">
              Select a folder and click Find Duplicates above to verify identical files by MD5 hash.
            </div>
          ) : (
            duplicateGroups.map((group) => (
              <div key={group.hash} className="chrono-well p-3.5 rounded-xl space-y-2 font-mono text-xs">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-1.5">
                  <span className="text-[10px] text-slate-400">
                    MD5: <strong className="text-cyan-400">{group.hash.slice(0, 12)}...</strong>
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
                            className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/50 text-rose-300 hover:text-white text-[10px] font-bold transition flex items-center space-x-1 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>DELETE</span>
                          </button>
                        ) : (
                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              onClick={() => onPermanentDeleteFile(f.path, f.name)}
                              disabled={isDeleting}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-extrabold transition cursor-pointer"
                            >
                              {isDeleting ? '...' : 'CONFIRM'}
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
          label: deletingPath ? 'DELETING...' : 'DELETE SELECTED',
          onClick: handleBatchDelete,
          disabled: Boolean(deletingPath) || selectedPaths.size === 0,
          icon: <Trash2 className="w-3.5 h-3.5" />
        }}
      />
    </div>
  );
}
