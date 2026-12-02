import React from 'react';
import { Loader2, HardDrive, ExternalLink, Trash2, AlertTriangle, X } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

export default function LargeFilesPanel({
  largeFiles,
  isScanningFiles,
  confirmDeletePath,
  setConfirmDeletePath,
  deletingPath,
  safety,
  onLog,
  showToast,
  onScanLargeFiles,
  onPermanentDeleteFile
}) {
  return (
    <div className="space-y-4">
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-purple-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Large File &amp; Drive Space Visualizer
              </h3>
              {largeFiles.length > 0 && (
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40 font-mono">
                  {(largeFiles.reduce((s, f) => s + (f.sizeMB || 0), 0) / 1024).toFixed(2)} GB TOTAL
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Finds large files (&gt; 500 MB) across user profile folders. Permanent deletion bypasses the Recycle Bin.
            </p>
          </div>

          <button
            onClick={onScanLargeFiles}
            disabled={isScanningFiles}
            className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5 shrink-0"
          >
            {isScanningFiles ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
            <span>{isScanningFiles ? 'SCANNING STORAGE...' : 'SCAN LARGE FILES'}</span>
          </button>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Large Files Deletion Warning"
          safety={safety || {
            tier: 'caution',
            plainSummary: 'Scanning is read-only, but clicking PERMANENT DELETE removes the file directly from disk without sending it to the Recycle Bin.',
            expectedImpact: 'Reclaims large chunks of storage from forgotten ISOs, videos, or installers.',
            sideEffects: 'Permanent deletion cannot be undone; use the Explorer icon to inspect unfamiliar files first.',
            nativeMethod: 'User-mode directory scan + direct fs.unlink on confirmed paths.',
            chips: ['Irreversible']
          }}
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

              return (
                <div
                  key={file.path}
                  className={`chrono-well p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                    isConfirming ? 'border-rose-500/70 bg-rose-950/20' : 'hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-bold text-white truncate">{file.name}</div>
                    <div className="text-[10px] text-slate-400 font-mono truncate select-all" title={file.path}>
                      {file.path}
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
                          title="Permanently delete this file (bypasses Recycle Bin)"
                          className="px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/50 text-rose-300 hover:text-white text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>PERMANENT DELETE</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center space-x-1.5 animate-in fade-in duration-150">
                        <button
                          onClick={() => onPermanentDeleteFile(file.path, file.name)}
                          disabled={isDeleting}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-400 text-white text-xs font-mono font-extrabold uppercase transition flex items-center space-x-1.5 shadow-[0_0_16px_rgba(244,63,94,0.45)] cursor-pointer"
                        >
                          {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                          <span>{isDeleting ? 'DELETING...' : 'CONFIRM DELETE'}</span>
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
    </div>
  );
}
