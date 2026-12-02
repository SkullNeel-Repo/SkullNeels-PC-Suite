import React from 'react';
import {
  Search,
  Loader2,
  RefreshCw,
  ArrowUpCircle,
  AlertTriangle,
  X,
  ShieldAlert
} from 'lucide-react';

export default function WingetUpdatesPanel({
  wingetStatus,
  outdatedApps,
  filteredOutdatedApps,
  wingetHasScanned,
  wingetSearch,
  setWingetSearch,
  isScanningWinget,
  wingetError,
  updatingWingetId,
  wingetProgress,
  safeUpdatableCount,
  onScanWinget,
  onUpdateAllSafeWinget,
  onUpdateWingetPackage,
  onAbortWinget
}) {
  return (
    <div className="space-y-4">
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-cyan-500/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="winget-updates-caption" className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                App Updates (Winget)
              </h3>
              {wingetStatus.version && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-950/60 border border-cyan-500/40 text-cyan-300">
                  WINGET {wingetStatus.version}
                </span>
              )}
              {wingetHasScanned && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#ff5500]/15 border border-[#ff5500]/40 text-[#ff7029]">
                  {outdatedApps.length} OUTDATED
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Scans outdated applications via Windows Package Manager (winget.exe). Anti-cheat and game launcher packages are protected automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={wingetSearch}
                onChange={(e) => setWingetSearch(e.target.value)}
                aria-label="Filter outdated Winget packages"
                placeholder="Filter packages..."
                className="bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
              />
            </div>

            <button
              type="button"
              onClick={onScanWinget}
              disabled={isScanningWinget || Boolean(updatingWingetId)}
              className="px-4 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer flex items-center space-x-1.5 disabled:opacity-50"
            >
              {isScanningWinget ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{isScanningWinget ? 'SCANNING...' : 'SCAN UPDATES'}</span>
            </button>

            {safeUpdatableCount > 0 && (
              <button
                type="button"
                onClick={onUpdateAllSafeWinget}
                disabled={isScanningWinget || Boolean(updatingWingetId)}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5 disabled:opacity-50"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>UPDATE ALL SAFE ({safeUpdatableCount})</span>
              </button>
            )}
          </div>
        </div>

        {wingetStatus.available === false && (
          <div className="chrono-well p-4 rounded-xl border border-amber-500/40 bg-amber-950/20 flex items-start space-x-3 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-300">Windows Package Manager (winget.exe) Not Available</div>
              <div className="text-slate-300 mt-0.5">{wingetStatus.error || 'Install Microsoft App Installer from Microsoft Store to enable Winget scanning.'}</div>
            </div>
          </div>
        )}

        {wingetError && wingetStatus.available !== false && (
          <div className="chrono-well p-3 rounded-xl border border-rose-500/40 bg-rose-950/25 text-xs font-mono text-rose-200">
            {wingetError}
          </div>
        )}

        {updatingWingetId && wingetProgress && (
          <div className="chrono-well p-3.5 rounded-xl border border-[#ff5500]/50 space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff661a] shrink-0" />
                <span className="text-white font-bold truncate">
                  {wingetProgress.id}: {wingetProgress.line || wingetProgress.stage}
                </span>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                {typeof wingetProgress.percent === 'number' && (
                  <span className="text-[#ff7029] font-bold">{wingetProgress.percent}%</span>
                )}
                <button
                  type="button"
                  onClick={onAbortWinget}
                  className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-600 border border-rose-500/45 text-rose-200 hover:text-white text-[10px] font-bold cursor-pointer flex items-center space-x-1"
                >
                  <X className="w-3 h-3" />
                  <span>ABORT</span>
                </button>
              </div>
            </div>
            {typeof wingetProgress.percent === 'number' && (
              <div className="w-full h-1.5 rounded-full bg-black/75 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#ff5500] to-[#ff8533] transition-all duration-200"
                  style={{ width: `${Math.max(4, wingetProgress.percent)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {!wingetHasScanned ? (
          <div className="chrono-well p-8 rounded-xl text-center text-xs text-slate-400 font-mono">
            Click SCAN UPDATES above to detect outdated packages installed on Windows.
          </div>
        ) : filteredOutdatedApps.length === 0 ? (
          <div className="chrono-well p-8 rounded-xl text-center text-xs text-emerald-300 font-mono">
            {outdatedApps.length === 0 ? 'All detected Winget packages are up to date.' : 'No packages match your filter.'}
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="winget-updates-caption"
            className="chrono-well rounded-xl overflow-auto max-h-[54vh] border border-white/[0.06]"
          >
            <table className="w-full text-left border-collapse text-xs">
              <caption className="sr-only">Outdated Winget packages and update actions</caption>
              <thead className="sticky top-0 z-10 bg-[#0b0f17]/95 backdrop-blur border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Application</th>
                  <th scope="col" className="px-4 py-3 font-bold">Package ID</th>
                  <th scope="col" className="px-4 py-3 font-bold">Installed</th>
                  <th scope="col" className="px-4 py-3 font-bold">Available</th>
                  <th scope="col" className="px-4 py-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredOutdatedApps.map((pkg) => {
                  const isUpdatingThis = updatingWingetId === pkg.id;
                  return (
                    <tr key={pkg.id} className="hover:bg-white/[0.02] transition">
                      <th scope="row" className="px-4 py-3 font-sans font-bold text-white align-middle">
                        <div className="flex items-center space-x-2">
                          <span className="truncate max-w-[260px]" title={pkg.name}>{pkg.name}</span>
                          {pkg.protected && (
                            <span className="inline-flex items-center space-x-1 text-[9px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/45 text-amber-300 shrink-0">
                              <ShieldAlert className="w-2.5 h-2.5" />
                              <span>PROTECTED</span>
                            </span>
                          )}
                        </div>
                      </th>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-300 align-middle">{pkg.id}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-400 align-middle">{pkg.version}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-emerald-300 font-bold align-middle">{pkg.available}</td>
                      <td className="px-4 py-3 text-right align-middle">
                        {pkg.protected ? (
                          <span className="text-[10px] font-mono text-amber-300/80">
                            Anti-Cheat / Launcher Guard
                          </span>
                        ) : (
                          <div className="inline-flex items-center space-x-1.5">
                            <button
                              type="button"
                              aria-label={`Update ${pkg.name} silently`}
                              onClick={() => onUpdateWingetPackage(pkg, false)}
                              disabled={Boolean(updatingWingetId)}
                              className="px-3 py-1.5 rounded-xl chrono-btn text-[11px] font-mono font-bold transition inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                            >
                              {isUpdatingThis ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowUpCircle className="w-3 h-3" />}
                              <span>UPDATE</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Update ${pkg.name} interactively`}
                              onClick={() => onUpdateWingetPackage(pkg, true)}
                              disabled={Boolean(updatingWingetId)}
                              className="px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[10px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-50"
                            >
                              INTERACTIVE
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
