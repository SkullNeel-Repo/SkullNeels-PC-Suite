import React, { useState, useMemo } from 'react';
import { Search, RefreshCw, Trash2, FolderOpen } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import StickyActionBar from '../StickyActionBar';
import AppBrandLogo from '../appstore/AppBrandLogo';

const PAGE_BATCH_SIZE = 60;

const SOURCE_FILTERS = [
  { id: 'all', label: 'All Installed' },
  { id: 'exe', label: 'Desktop (EXE)' },
  { id: 'msi', label: 'Windows Installer (MSI)' },
  { id: 'appx', label: 'Microsoft Store' }
];

export default React.memo(function AppUninstallerPanel({
  apps,
  filteredApps,
  appIcons,
  appSearch,
  setAppSearch,
  isAppsLoading,
  safety,
  onLog,
  showToast,
  getAppKey,
  onRefresh,
  onOpenFolder,
  onUninstall,
  hideInlineSearch = false
}) {
  const [sourceFilter, setSourceFilter] = useState('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_BATCH_SIZE);

  const sourceCounts = useMemo(() => {
    const counts = { all: 0, exe: 0, msi: 0, appx: 0 };
    for (const app of filteredApps) {
      if (!app || typeof app !== 'object') continue;
      counts.all += 1;
      if (app.sourceType === 'appx') counts.appx += 1;
      else if (app.windowsInstaller) counts.msi += 1;
      else counts.exe += 1;
    }
    return counts;
  }, [filteredApps]);

  const scopedApps = useMemo(() => {
    if (sourceFilter === 'all') return filteredApps;
    return filteredApps.filter((app) => {
      if (!app || typeof app !== 'object') return false;
      if (sourceFilter === 'appx') return app.sourceType === 'appx';
      if (sourceFilter === 'msi') return app.sourceType !== 'appx' && Boolean(app.windowsInstaller);
      return app.sourceType !== 'appx' && !app.windowsInstaller;
    });
  }, [filteredApps, sourceFilter]);

  const visibleApps = useMemo(() => scopedApps.slice(0, visibleLimit), [scopedApps, visibleLimit]);

  return (
    <div data-search-target="apps-uninstaller" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-[#ff5500]/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                Installed Applications &amp; Deep Uninstaller
              </h3>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 tabular-nums">
                {apps.length} INSTALLED
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Official app logos, install folder inspector &amp; Revo-style 5-stage deep residue cleaner (Registry, LocalLow, Explorer handlers, Scheduled Tasks &amp; Shortcuts).
            </p>
          </div>

          <div className="flex items-center space-x-2">
            {!hideInlineSearch && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  type="text"
                  value={appSearch}
                  onChange={(e) => {
                    setAppSearch(e.target.value);
                    setVisibleLimit(PAGE_BATCH_SIZE);
                  }}
                  aria-label="Search installed apps and uninstaller"
                  placeholder="Search installed apps..."
                  className="bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
                />
              </div>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={isAppsLoading}
              aria-label="Refresh installed apps list"
              className="p-2 rounded-xl chrono-btn-subtle text-slate-400 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isAppsLoading ? 'animate-spin text-[#ff5500]' : ''}`} />
            </button>
          </div>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Revo-Grade Uninstaller Safety & Leftover Guide"
          safety={safety || {
            tier: 'caution',
            plainSummary: 'Runs each application’s official uninstaller first, then scans Registry, AppData (Roaming/Local/LocalLow), ProgramData, Explorer context-menu handlers, Scheduled Tasks & shortcuts.',
            expectedImpact: 'Cleanly removes unwanted apps and hidden residue without touching anti-cheat, launchers, or OS core folders.',
            sideEffects: 'Always review checked leftover items before confirming deletion; Advanced mode includes shell handlers, tasks, dotfiles, and prefetch.',
            nativeMethod: 'Native MSI/EXE/AppX uninstaller + anti-cheat/protected folder guard.',
            chips: ['Make Restore Point First', 'Close App First']
          }}
          onLog={onLog}
          showToast={showToast}
        />

        {/* Source Filters (No tablist role outside SubTabBar) */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter installed apps by installer type">
          {SOURCE_FILTERS.map((f) => {
            const active = sourceFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSourceFilter(f.id);
                  setVisibleLimit(PAGE_BATCH_SIZE);
                }}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                  active
                    ? 'chrono-btn border-transparent'
                    : 'chrono-btn-subtle text-slate-300 hover:text-white'
                }`}
              >
                <span>{f.label}</span>
                <span className="text-[10px] opacity-80 tabular-nums">({sourceCounts[f.id] ?? 0})</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-h-[54vh] overflow-y-auto pr-1">
          {visibleApps.length === 0 ? (
            <div className="chrono-well p-6 text-center text-xs text-slate-400 font-mono rounded-xl xl:col-span-2">
              {appSearch
                ? `No installed applications match "${appSearch}".`
                : 'No matching applications found for this filter.'}
            </div>
          ) : (
            visibleApps.map((app, i) => {
              const appKey = getAppKey(app);
              const iconUrl = appIcons[appKey];
              const isStore = app.sourceType === 'appx';
              const isMsi = !isStore && app.windowsInstaller;
              const installFolder = app.installLocation || app.inferredInstallDir || '';

              return (
                <div key={`${appKey}-${i}`} className="chrono-list-row chrono-well p-3 rounded-xl flex items-center justify-between gap-3 hover:border-white/15 transition">
                  <div className="flex items-center space-x-3 min-w-0 flex-1">
                    <AppBrandLogo
                      iconUrl={iconUrl}
                      name={app.name}
                      publisher={app.publisher}
                      size={40}
                    />

                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[13px] font-bold text-white truncate" title={app.name}>
                          {app.name}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-400 font-mono truncate tabular-nums">
                        <span
                          className={
                            isStore
                              ? 'text-cyan-300 font-semibold'
                              : isMsi
                              ? 'text-sky-300 font-semibold'
                              : 'text-slate-300 font-semibold'
                          }
                          title={isStore ? 'Reinstallable anytime from Microsoft Store' : 'Classic Win32 desktop installer'}
                        >
                          {isStore ? 'Store' : isMsi ? 'MSI' : 'EXE'}
                        </span>
                        {(() => {
                          const metaParts = [];
                          if (app.publisher && app.publisher !== 'Unknown') metaParts.push(app.publisher);
                          if (app.version) metaParts.push(`v${app.version}`);
                          return metaParts.length > 0 ? <span> · {metaParts.join(' · ')}</span> : <span> · Registered App</span>;
                        })()}
                        {app.sizeMB > 0 && <span className="text-[#ff7029] font-bold"> · {app.sizeMB} MB</span>}
                      </div>
                      {installFolder && (
                        <div className="text-[10px] text-slate-400 font-mono truncate" title={installFolder}>
                          {installFolder}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {installFolder && onOpenFolder && (
                      <button
                        type="button"
                        onClick={() => onOpenFolder(installFolder)}
                        title={`Open install folder: ${installFolder}`}
                        aria-label={`Open install folder for ${app.name}`}
                        className="p-1.5 rounded-xl chrono-btn-subtle text-slate-300 hover:text-white cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onUninstall(app)}
                      aria-label={`Uninstall ${app.name}`}
                      className="px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-rose-300 hover:text-white hover:border-rose-500/50 text-[11px] font-mono font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>UNINSTALL</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {scopedApps.length > visibleLimit && (
          <div className="flex items-center justify-between pt-1 text-xs font-mono text-slate-400">
            <span>Showing {visibleApps.length} of {scopedApps.length} apps</span>
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + 100)}
              className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-bold text-slate-200 hover:text-white cursor-pointer"
            >
              LOAD MORE (+{Math.min(100, scopedApps.length - visibleLimit)})
            </button>
          </div>
        )}
      </div>

      <StickyActionBar
        selectedCount={scopedApps.length}
        totalCount={apps.length}
        selectionLabel="apps listed"
        detailText={appSearch ? `Filter: "${appSearch}"` : 'Inspect folders or click UNINSTALL for Revo deep sweep'}
        onClear={appSearch ? () => setAppSearch('') : undefined}
        clearLabel="Clear Search"
        primaryAction={{
          label: isAppsLoading ? 'REFRESHING...' : 'REFRESH APPS',
          onClick: onRefresh,
          disabled: isAppsLoading,
          icon: <RefreshCw className={`w-3.5 h-3.5 ${isAppsLoading ? 'animate-spin' : ''}`} />
        }}
      />
    </div>
  );
});
