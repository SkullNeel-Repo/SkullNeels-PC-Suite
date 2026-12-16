import React from 'react';
import {
  Search,
  Loader2,
  RefreshCw,
  ArrowUpCircle,
  AlertTriangle,
  X,
  ShieldAlert,
  ShieldCheck,
  ExternalLink,
  CheckSquare,
  Square,
  Pin,
  Cpu,
  HardDrive
} from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import StickyActionBar from '../StickyActionBar';
import { classifyWingetFallback } from '../../hooks/useSafetyAndRig';
import AppBrandLogo from '../appstore/AppBrandLogo';

const WINGET_CATEGORY_TABS = [
  { id: 'all', label: 'All' },
  { id: 'third_party', label: '3rd-Party Apps' },
  { id: 'system_runtime', label: 'System & Runtimes' },
  { id: 'drivers_hardware', label: 'Drivers & Hardware' },
  { id: 'games_launchers', label: 'Games & Launchers' }
];

export default function WingetUpdatesPanel({
  wingetStatus,
  outdatedApps,
  filteredOutdatedApps,
  wingetHasScanned,
  wingetSearch,
  setWingetSearch,
  isScanningWinget,
  wingetError,
  wingetFailedMap = {},
  updatingWingetId,
  wingetProgress,
  safeUpdatableCount = 0,
  checkedSafeUpdatableCount = 0,
  selectedWingetIds = new Set(),
  wingetCategoryFilter = 'all',
  setWingetCategoryFilter,
  wingetCategoryCounts = { all: 0, third_party: 0, system_runtime: 0, drivers_hardware: 0, games_launchers: 0 },
  wingetScanMeta = { lowDiskSpace: false, freeDiskGB: null },
  loadingChangelogId = null,
  resolveSafety,
  onLog,
  showToast,
  onToggleWingetSelect,
  onSelectSafeStableWinget,
  onClearWingetSelection,
  onOpenPackageReleaseNotes,
  onScanWinget,
  onUpdateAllSafeWinget,
  onUpdateWingetPackage,
  onAbortWinget,
  hideInlineSearch = false
}) {
  const updatesOverviewSafety = resolveSafety?.('winget_updates') || {
    tier: 'safe_recommended',
    plainSummary: 'Strictly Stable-Only updates via winget.exe. Alpha, Beta, RC, Canary, Preview, and PTB builds are permanently excluded.',
    expectedImpact: 'Keeps verified 3rd-party tools & runtimes patched while leaving drivers and launchers unchecked by default.',
    sideEffects: 'Always check vendor changelogs and create a Restore Point before updating hardware drivers.',
    nativeMethod: 'winget.exe upgrade --exact + bundled advisory & pin checks.',
    chips: ['Close App First']
  };

  return (
    <div data-search-target="apps-winget" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-cyan-500/40">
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
              <span className="safety-tier-badge rounded-full border font-mono font-bold uppercase" data-tier="safe_recommended">
                STABLE-ONLY CHANNEL
              </span>
              {wingetHasScanned && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#ff5500]/15 border border-[#ff5500]/40 text-[#ff7029]">
                  {outdatedApps.length} OUTDATED
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Lists only apps with available stable updates. Updates apply in-place at each app&apos;s original install folder — unstable/beta builds, protected launchers, and flagged releases are guarded.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!hideInlineSearch && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  type="text"
                  value={wingetSearch}
                  onChange={(e) => setWingetSearch(e.target.value)}
                  aria-label="Filter outdated Winget packages"
                  placeholder="Filter packages..."
                  className="bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
                />
              </div>
            )}

            <button
              type="button"
              onClick={onScanWinget}
              disabled={isScanningWinget || Boolean(updatingWingetId)}
              className="px-4 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer flex items-center space-x-1.5 disabled:opacity-50"
            >
              {isScanningWinget ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{isScanningWinget ? 'SCANNING...' : 'SCAN UPDATES'}</span>
            </button>

            {wingetHasScanned && outdatedApps.length > 0 && (
              <button
                type="button"
                onClick={onUpdateAllSafeWinget}
                disabled={isScanningWinget || Boolean(updatingWingetId) || checkedSafeUpdatableCount === 0}
                className="px-4 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center space-x-1.5 disabled:opacity-50"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>UPDATE CHECKED ({checkedSafeUpdatableCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Category Clarity Banner */}
        <SafetyTierBadge
          variant="banner"
          title="Winget Stable-Only & Category Guard"
          safety={updatesOverviewSafety}
          onLog={onLog}
          showToast={showToast}
        />

        {/* Low Disk Space Warning (< 2 GB free on C:) */}
        {wingetScanMeta?.lowDiskSpace && (
          <div className="safety-holdoff-banner rounded-xl border p-3.5 flex items-start gap-3 text-xs">
            <HardDrive className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-extrabold uppercase tracking-wider">
                Low Disk Space Warning — Less than 2 GB Free on C:\
              </div>
              <div className="mt-0.5 font-sans">
                {wingetScanMeta.freeDiskGB !== null && wingetScanMeta.freeDiskGB !== undefined
                  ? `Only ${Number(wingetScanMeta.freeDiskGB).toFixed(2)} GB free on C:\\. `
                  : ''}
                Clean temporary files first before running batch app or runtime upgrades to avoid partial installer failures.
              </div>
            </div>
          </div>
        )}

        {/* Category Filter Pills + Safe & Stable Batch Selector */}
        {wingetHasScanned && outdatedApps.length > 0 && (
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Winget package categories">
              {WINGET_CATEGORY_TABS.map((tab) => {
                const isActive = wingetCategoryFilter === tab.id;
                const count = wingetCategoryCounts[tab.id] ?? 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setWingetCategoryFilter?.(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'chrono-btn border-transparent'
                        : 'chrono-btn-subtle text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="text-[10px] opacity-85">({count})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] shrink-0">
              <button
                type="button"
                onClick={onSelectSafeStableWinget}
                disabled={safeUpdatableCount === 0}
                className="px-3 py-1.5 rounded-xl safety-tier-badge border font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                data-tier="safe_recommended"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Select Safe &amp; Stable Only ({safeUpdatableCount})</span>
              </button>
              <button
                type="button"
                onClick={onClearWingetSelection}
                className="px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white font-mono font-bold cursor-pointer"
              >
                Clear ({checkedSafeUpdatableCount})
              </button>
            </div>
          </div>
        )}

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
            Click SCAN UPDATES above to detect outdated stable packages installed on Windows.
          </div>
        ) : filteredOutdatedApps.length === 0 ? (
          <div className="chrono-well p-8 rounded-xl text-center text-xs text-emerald-300 font-mono">
            {outdatedApps.length === 0 ? 'All detected Winget packages are up to date.' : 'No packages match your current category or search filter.'}
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="winget-updates-caption"
            className="chrono-well rounded-xl overflow-auto max-h-[58vh] border border-white/[0.06]"
          >
            <table className="w-full text-left border-collapse text-xs">
              <caption className="sr-only">Outdated Winget packages and update actions</caption>
              <thead className="sticky top-0 z-10 bg-[#0b0f17]/95 backdrop-blur border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                <tr>
                  <th scope="col" className="px-3 py-3 font-bold w-10 text-center">Sel</th>
                  <th scope="col" className="px-3 py-3 font-bold">Application &amp; Safety Clarity</th>
                  <th scope="col" className="px-3 py-3 font-bold">Package ID</th>
                  <th scope="col" className="px-3 py-3 font-bold">Installed</th>
                  <th scope="col" className="px-3 py-3 font-bold">Available</th>
                  <th scope="col" className="px-3 py-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredOutdatedApps.map((pkg) => {
                  const isUpdatingThis = updatingWingetId === pkg.id;
                  const isChecked = selectedWingetIds.has(pkg.id);
                  const cat = classifyWingetFallback(pkg);
                  const advisoryObj = (pkg.advisory && typeof pkg.advisory === 'object') ? pkg.advisory : pkg.advisoryMatch;
                  const isHoldOff = Boolean(pkg.holdOff || advisoryObj?.severity === 'hold_off' || pkg.advisorySeverity === 'hold_off');
                  const advisorySummary = typeof pkg.advisory === 'string'
                    ? pkg.advisory
                    : (advisoryObj?.summary || pkg.holdOffReason || '');
                  const advisoryRec = advisoryObj?.recommendation || pkg.advisoryRecommendation || '';
                  const isCheckboxDisabled = Boolean(pkg.protected || isHoldOff);

                  const rowMetaId = `winget_${cat}`;
                  const extraChips = [
                    ...(pkg.isRunning ? ['Close App First'] : []),
                    ...(cat === 'drivers_hardware' ? ['Make Restore Point First', 'Interactive Installer', 'Reboot May Be Required'] : [])
                  ];
                  const pkgSafety = resolveSafety
                    ? resolveSafety(rowMetaId, {
                        ...pkg,
                        tier: pkg.tier || (isHoldOff ? 'advanced' : cat === 'drivers_hardware' || cat === 'games_launchers' ? 'caution' : 'safe_recommended'),
                        chips: [...(Array.isArray(pkg.chips) ? pkg.chips : []), ...extraChips]
                      })
                    : {
                        tier: pkg.tier || 'safe_recommended',
                        chips: extraChips,
                        plainSummary: advisorySummary,
                        sideEffects: pkg.rigAdvisory || ''
                      };

                  const isChangelogBusy = loadingChangelogId === pkg.id;
                  const recommendInteractive = Boolean(pkg.interactiveRecommended || cat === 'drivers_hardware');

                  return (
                    <tr key={pkg.id} className="hover:bg-white/[0.02] transition">
                      <td className="px-3 py-3 align-top text-center">
                        <button
                          type="button"
                          disabled={isCheckboxDisabled}
                          aria-label={`Select ${pkg.name} for batch update`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleWingetSelect?.(pkg);
                          }}
                          className={`p-1 rounded transition ${
                            isCheckboxDisabled ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer hover:bg-white/10'
                          }`}
                          title={
                            pkg.protected
                              ? 'Protected by Anti-Cheat / Launcher policy'
                              : isHoldOff
                              ? 'Hold-Off advisory active — excluded from batch updates'
                              : isChecked
                              ? 'Uncheck from batch update'
                              : 'Check for batch update'
                          }
                        >
                          {isChecked && !isCheckboxDisabled ? (
                            <CheckSquare className="w-4 h-4 text-[#ff5500]" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-500" />
                          )}
                        </button>
                      </td>

                      <th scope="row" className="px-3 py-3 font-sans font-bold text-white align-top space-y-2 min-w-[290px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <AppBrandLogo name={pkg.name} publisher={pkg.id} size={28} />
                          <span className="truncate max-w-[230px]" title={pkg.name}>{pkg.name}</span>

                          {pkg.protected && (
                            <span className="inline-flex items-center space-x-1 text-[9px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/45 text-amber-300 shrink-0">
                              <ShieldAlert className="w-2.5 h-2.5" />
                              <span>PROTECTED</span>
                            </span>
                          )}

                          {pkg.pinned && (
                            <span className="safety-chip inline-flex items-center gap-1 rounded-full border font-mono font-bold" data-chip-tone="info">
                              <Pin className="w-2.5 h-2.5" />
                              <span>PINNED</span>
                            </span>
                          )}

                          {pkg.isRunning && (
                            <span className="safety-chip inline-flex items-center gap-1 rounded-full border font-mono font-bold" data-chip-tone="warning">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              <span>Close App First</span>
                            </span>
                          )}

                          {cat === 'drivers_hardware' && pkg.vendorMatch && (
                            <span className="safety-chip inline-flex items-center gap-1 rounded-full border font-mono font-bold" data-chip-tone="keep">
                              <Cpu className="w-2.5 h-2.5" />
                              <span>
                                {pkg.driverVendor
                                  ? `MATCHES YOUR ${String(pkg.driverVendor).toUpperCase()}`
                                  : typeof pkg.vendorMatch === 'string'
                                  ? `MATCHES YOUR ${pkg.vendorMatch.toUpperCase()}`
                                  : 'RIG HARDWARE MATCH'}
                              </span>
                            </span>
                          )}
                        </div>

                        {isHoldOff && (
                          <div className="safety-holdoff-banner rounded-xl border p-2.5 text-[11px] font-sans space-y-1">
                            <div className="font-mono font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              <span>HOLD OFF — KNOWN ISSUES REPORTED</span>
                            </div>
                            {advisorySummary && (
                              <div className="font-normal leading-snug">
                                {advisorySummary}
                              </div>
                            )}
                            {advisoryRec && (
                              <div className="font-semibold text-[10.5px]">
                                Recommendation: {advisoryRec}
                              </div>
                            )}
                          </div>
                        )}

                        {!isHoldOff && (advisorySummary || advisoryRec) && (
                          <div className="safety-chip rounded-lg border px-2.5 py-1.5 text-[10.5px] font-sans font-normal block space-y-0.5" data-chip-tone="warning">
                            {advisorySummary && (
                              <div>
                                <strong>Advisory:</strong> {advisorySummary}
                              </div>
                            )}
                            {advisoryRec && (
                              <div className="font-semibold">
                                Recommendation: {advisoryRec}
                              </div>
                            )}
                          </div>
                        )}

                        <SafetyTierBadge
                          compact
                          safety={pkgSafety}
                          restoreLabel={pkg.name}
                          onLog={onLog}
                          showToast={showToast}
                        />
                      </th>

                      <td className="px-3 py-3 font-mono text-[11px] text-slate-300 align-top">
                        <div>{pkg.id}</div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPackageReleaseNotes?.(pkg);
                          }}
                          disabled={isChangelogBusy}
                          className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg chrono-btn-subtle text-[10px] font-mono font-bold text-cyan-300 hover:text-white cursor-pointer disabled:opacity-60"
                        >
                          {isChangelogBusy ? (
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          ) : (
                            <ExternalLink className="w-2.5 h-2.5" />
                          )}
                          <span>Vendor Changelog</span>
                        </button>
                      </td>

                      <td className="px-3 py-3 font-mono text-[11px] text-slate-400 align-top">{pkg.version}</td>
                      <td className="px-3 py-3 font-mono text-[11px] text-emerald-300 font-bold align-top">{pkg.available}</td>

                      <td className="px-3 py-3 text-right align-top">
                        {pkg.protected ? (
                          <span className="text-[10px] font-mono text-amber-300/80">
                            Anti-Cheat / Launcher Guard
                          </span>
                        ) : isHoldOff ? (
                          <div className="inline-flex flex-col items-end gap-1.5">
                            <span className="text-[10px] font-mono font-bold text-rose-300">
                              Silent / Batch Blocked
                            </span>
                            <button
                              type="button"
                              aria-label={`Override hold off and update ${pkg.name} interactively`}
                              onClick={() => onUpdateWingetPackage(pkg, true, { confirmHoldOff: true })}
                              disabled={Boolean(updatingWingetId)}
                              className="px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[10px] font-mono font-bold text-amber-300 hover:text-white transition cursor-pointer disabled:opacity-50"
                            >
                              {isUpdatingThis ? 'UPDATING...' : 'INTERACTIVE OVERRIDE'}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-end gap-1.5">
                            <div className="inline-flex items-center space-x-1.5">
                              <button
                                type="button"
                                aria-label={`Update ${pkg.name} ${recommendInteractive ? 'interactively' : 'silently'}`}
                                onClick={() => onUpdateWingetPackage(pkg, recommendInteractive)}
                                disabled={Boolean(updatingWingetId)}
                                className="px-3 py-1.5 rounded-xl chrono-btn text-[11px] font-mono font-bold transition inline-flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                              >
                                {isUpdatingThis ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowUpCircle className="w-3 h-3" />}
                                <span>{recommendInteractive ? 'INTERACTIVE' : 'UPDATE'}</span>
                              </button>
                              {!recommendInteractive && (
                                <button
                                  type="button"
                                  aria-label={`Update ${pkg.name} interactively`}
                                  onClick={() => onUpdateWingetPackage(pkg, true)}
                                  disabled={Boolean(updatingWingetId)}
                                  className="px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[10px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-50"
                                >
                                  INTERACTIVE
                                </button>
                              )}
                            </div>
                            {wingetFailedMap[pkg.id] && (
                              <div className="flex flex-col items-end gap-1 max-w-[260px] text-right">
                                <span className="text-[10px] font-mono text-rose-300 leading-snug break-words">
                                  {wingetFailedMap[pkg.id]}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Retry ${pkg.name} interactively`}
                                  onClick={() => onUpdateWingetPackage(pkg, true, { confirmHoldOff: Boolean(isHoldOff) })}
                                  disabled={Boolean(updatingWingetId)}
                                  className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35 text-[10px] font-mono font-bold text-rose-200 hover:bg-rose-500/25 transition cursor-pointer disabled:opacity-50"
                                >
                                  Retry Interactive
                                </button>
                              </div>
                            )}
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

      {wingetHasScanned && outdatedApps.length > 0 && (
        <StickyActionBar
          selectedCount={selectedWingetIds.size}
          totalCount={outdatedApps.length}
          selectionLabel="packages selected"
          detailText={checkedSafeUpdatableCount > 0 ? `${checkedSafeUpdatableCount} ready for batch update` : ''}
          onSafeRecommended={onSelectSafeStableWinget}
          safeRecommendedLabel="Safe & Stable Only"
          onClear={onClearWingetSelection}
          secondaryAction={{
            label: isScanningWinget ? 'SCANNING...' : 'RESCAN',
            onClick: onScanWinget,
            disabled: isScanningWinget || Boolean(updatingWingetId),
            icon: <RefreshCw className={`w-3.5 h-3.5 ${isScanningWinget ? 'animate-spin' : ''}`} />
          }}
          primaryAction={{
            label: updatingWingetId ? 'UPDATING...' : `UPDATE SELECTED (${checkedSafeUpdatableCount})`,
            onClick: onUpdateAllSafeWinget,
            disabled: Boolean(updatingWingetId) || checkedSafeUpdatableCount === 0,
            icon: updatingWingetId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUpCircle className="w-3.5 h-3.5" />
          }}
        />
      )}
    </div>
  );
}
