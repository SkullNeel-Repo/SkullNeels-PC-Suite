import React from 'react';
import { Loader2, Search, Trash2 } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import StickyActionBar from '../StickyActionBar';

export default function OrphanShortcutsPanel({
  emptyDirs,
  brokenShortcuts,
  shortcutScanInfo,
  isScanningShortcuts,
  isCleaningShortcuts,
  safety,
  onLog,
  showToast,
  onScanShortcuts,
  onCleanShortcuts,
  onDeleteSingleOrphan
}) {
  return (
    <div data-search-target="storage-shortcuts" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-amber-500/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Broken Shortcuts &amp; Orphan Empty Folder Sweeper
            </h3>
            <p className="text-xs text-slate-400">
              Scans Desktop and Start Menu for dead .lnk files and Temp for empty folders.
              {shortcutScanInfo.totalShortcuts > 0 && (
                <span className="ml-2 font-mono text-[11px] text-amber-300">
                  Scanned {shortcutScanInfo.scannedShortcuts}/{shortcutScanInfo.totalShortcuts} shortcuts{shortcutScanInfo.truncated ? ' (capped)' : ''}.
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={onScanShortcuts}
              disabled={isScanningShortcuts}
              className="px-4 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer flex items-center space-x-1.5"
            >
              {isScanningShortcuts ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <Search className="w-3.5 h-3.5" />}
              <span>{isScanningShortcuts ? 'SCANNING...' : 'SCAN ORPHANS'}</span>
            </button>

            {(emptyDirs.length > 0 || brokenShortcuts.length > 0) && (
              <button
                onClick={onCleanShortcuts}
                disabled={isCleaningShortcuts}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5"
              >
                {isCleaningShortcuts ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>CLEAN ALL ({emptyDirs.length + brokenShortcuts.length})</span>
              </button>
            )}
          </div>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Orphan Shortcut & Empty Dir Clarity"
          safety={safety || {
            tier: 'safe_recommended',
            plainSummary: 'Identifies Desktop/Start Menu .lnk shortcuts pointing to missing targets and bottom-up empty folders in %TEMP%.',
            expectedImpact: 'Cleans dead shortcuts and empty temp directory clutter without touching real programs.',
            sideEffects: 'Shortcuts pointing to disconnected USB/network drives may appear broken while offline.',
            nativeMethod: 'WScript.Shell .lnk inspection + bottom-up empty dir walk.',
            chips: []
          }}
          onLog={onLog}
          showToast={showToast}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest block">
              BROKEN SHORTCUTS ({brokenShortcuts.length})
            </span>
            <div className="chrono-well p-3 rounded-xl max-h-[52vh] overflow-y-auto space-y-2 font-mono text-xs">
              {brokenShortcuts.length === 0 ? (
                <div className="text-slate-500 text-center py-4">No broken shortcuts detected.</div>
              ) : (
                brokenShortcuts.map((b, i) => (
                  <div key={b.Path || i} className="border-b border-white/5 pb-2 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-rose-300 truncate">{b.Name}</div>
                      <div className="text-[10px] text-slate-500 truncate" title={b.Target}>Target: {b.Target}</div>
                    </div>
                    <button
                      onClick={() => onDeleteSingleOrphan(b.Path, b.Name)}
                      title="Permanently delete broken shortcut"
                      className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-600 border border-rose-500/40 text-rose-300 hover:text-white transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest block">
              EMPTY ORPHAN DIRECTORIES ({emptyDirs.length})
            </span>
            <div className="chrono-well p-3 rounded-xl max-h-[52vh] overflow-y-auto space-y-1.5 font-mono text-xs">
              {emptyDirs.length === 0 ? (
                <div className="text-slate-500 text-center py-4">No empty directories found.</div>
              ) : (
                emptyDirs.map((d, i) => (
                  <div key={d || i} className="flex items-center justify-between gap-2 border-b border-white/5 pb-1.5">
                    <span className="text-[11px] text-slate-300 truncate" title={d}>
                      {d}
                    </span>
                    <button
                      onClick={() => onDeleteSingleOrphan(d, d.split('\\').pop() || d)}
                      title="Permanently delete empty directory"
                      className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-600 border border-rose-500/40 text-rose-300 hover:text-white transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <StickyActionBar
        selectedCount={emptyDirs.length + brokenShortcuts.length}
        selectionLabel="orphans found"
        detailText={`${brokenShortcuts.length} broken shortcuts · ${emptyDirs.length} empty dirs`}
        secondaryAction={{
          label: isScanningShortcuts ? 'SCANNING...' : 'SCAN ORPHANS',
          onClick: onScanShortcuts,
          disabled: isScanningShortcuts,
          icon: isScanningShortcuts ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <Search className="w-3.5 h-3.5" />
        }}
        primaryAction={{
          label: isCleaningShortcuts ? 'CLEANING...' : `CLEAN ALL (${emptyDirs.length + brokenShortcuts.length})`,
          onClick: onCleanShortcuts,
          disabled: isCleaningShortcuts || (emptyDirs.length + brokenShortcuts.length) === 0,
          icon: isCleaningShortcuts ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />
        }}
      />
    </div>
  );
}
