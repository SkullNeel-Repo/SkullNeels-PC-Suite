import React from 'react';
import { CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';

export default function RevoCompleteStage({
  app,
  verification,
  deleteResult,
  onRetryLockedCleanup
}) {
  const isClean = Boolean(!verification?.registryExists && !verification?.installDirExists && !(deleteResult?.failedFiles?.length));

  return (
    <div className="space-y-4">
      <div className={`p-4 rounded-xl border flex items-start space-x-3 ${
        isClean
          ? 'bg-emerald-950/35 border-emerald-500/50'
          : 'bg-amber-950/35 border-amber-500/50'
      }`}>
        {isClean ? (
          <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
        )}
        <div className="space-y-1">
          <h4 className="text-sm font-extrabold text-white uppercase">
            {isClean
              ? `Verified Removed: "${app.name}"`
              : `Partial Cleanup Completed for "${app.name}"`}
          </h4>
          <p className="text-xs text-slate-300">
            Post-uninstall system verification has completed. Inspect every status metric below and in the live console.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
        <div className="chrono-well p-3 rounded-xl">
          <div className="text-[10px] text-slate-500">REGISTRY ENTRY</div>
          <div className={`font-extrabold mt-1 ${verification?.registryExists ? 'text-rose-400' : 'text-emerald-400'}`}>
            {verification?.registryExists ? 'STILL PRESENT' : 'VERIFIED GONE ✓'}
          </div>
        </div>
        <div className="chrono-well p-3 rounded-xl">
          <div className="text-[10px] text-slate-500">INSTALL FOLDER</div>
          <div className={`font-extrabold mt-1 ${verification?.installDirExists ? 'text-amber-300' : 'text-emerald-400'}`}>
            {verification?.installDirExists ? 'REMAINS LOCKED' : 'VERIFIED GONE ✓'}
          </div>
        </div>
        <div className="chrono-well p-3 rounded-xl">
          <div className="text-[10px] text-slate-500">REGISTRY PURGED</div>
          <div className="font-extrabold text-cyan-300 mt-1">
            {deleteResult?.deletedRegistryCount ?? 0} Items
          </div>
        </div>
        <div className="chrono-well p-3 rounded-xl">
          <div className="text-[10px] text-slate-500">DISK RECLAIMED</div>
          <div className="font-extrabold text-[#ff661a] mt-1">
            {deleteResult?.deletedFileCount ?? 0} Paths ({deleteResult?.freedMB ?? 0} MB)
          </div>
        </div>
      </div>

      {((deleteResult?.failedFiles?.length || 0) > 0 || (deleteResult?.failedRegistry?.length || 0) > 0) && (
        <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2.5 font-mono text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-rose-300 font-bold uppercase text-[11px]">
              Locked or Access-Denied Leftovers
            </span>
            {deleteResult?.failedFiles?.length > 0 && (
              <button
                type="button"
                onClick={onRetryLockedCleanup}
                className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold flex items-center space-x-1 transition cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>KILL LOCKS &amp; RETRY DELETE</span>
              </button>
            )}
          </div>
          <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
            {deleteResult?.failedFiles?.map((f, i) => (
              <div key={`file-${f.path || i}`} className="text-rose-200 truncate">
                • {f.path} — {f.error}
              </div>
            ))}
            {deleteResult?.failedRegistry?.map((r, i) => (
              <div key={`reg-${r.path || i}`} className="text-rose-200 truncate">
                • {r.path} — {r.error}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
