import React from 'react';
import { Search, RefreshCw, Trash2 } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import StickyActionBar from '../StickyActionBar';

export default function AppUninstallerPanel({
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
  getAppMonogram,
  onRefresh,
  onUninstall
}) {
  return (
    <div data-search-target="apps-uninstaller" className="space-y-4">
      <div className="chrono-plate rounded-2xl p-4 shadow-2xl space-y-3 border-t border-t-[#ff5500]/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
              Deep Application Uninstaller &amp; Residue Sweeper
            </h3>
            <p className="text-xs text-slate-400">
              {apps.length} programs registered in Windows registry.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search apps..."
                className="bg-[#07090e] border border-[#1b2230] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#ff5500] font-mono"
              />
            </div>

            <button
              onClick={onRefresh}
              disabled={isAppsLoading}
              className="p-2 rounded-xl chrono-btn-subtle text-slate-400 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isAppsLoading ? 'animate-spin text-[#ff5500]' : ''}`} />
            </button>
          </div>
        </div>

        <SafetyTierBadge
          variant="banner"
          title="Uninstaller Safety & Leftover Guide"
          safety={safety || {
            tier: 'caution',
            plainSummary: 'Runs each application’s official uninstaller first, then scans AppData, ProgramData, and Registry for residual files using your chosen depth (Safe, Moderate, or Advanced).',
            expectedImpact: 'Cleanly removes unwanted apps and leftover folders without breaking other installed software.',
            sideEffects: 'Always review checked leftover items before confirming deletion; Moderate/Advanced modes may list shared config folders.',
            nativeMethod: 'Native MSI/EXE/AppX uninstaller + anti-cheat/protected folder guard.',
            chips: ['Make Restore Point First', 'Close App First']
          }}
          onLog={onLog}
          showToast={showToast}
        />

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-h-[54vh] overflow-y-auto pr-1">
          {filteredApps.length === 0 ? (
            <div className="chrono-well p-6 text-center text-xs text-slate-500 font-mono rounded-xl xl:col-span-2">
              No matching applications found.
            </div>
          ) : (
            filteredApps.map((app, i) => {
              const appKey = getAppKey(app);
              const iconUrl = appIcons[appKey];
              const isStore = app.sourceType === 'appx';
              const isMsi = !isStore && app.windowsInstaller;

              return (
                <div key={`${appKey}-${i}`} className="chrono-list-row chrono-well p-3 rounded-xl flex items-center justify-between gap-3 hover:border-white/15 transition">
                  <div className="flex items-center space-x-3 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.65)] ${
                        iconUrl
                          ? 'bg-black/55 border-white/15 p-1.5'
                          : isStore
                          ? 'bg-gradient-to-br from-cyan-500/20 to-teal-950/60 border-cyan-500/35 text-cyan-300'
                          : isMsi
                          ? 'bg-gradient-to-br from-sky-500/20 to-slate-900 border-sky-500/35 text-sky-300'
                          : 'bg-gradient-to-br from-[#ff5500]/20 to-slate-900 border-[#ff5500]/35 text-[#ff7733]'
                      }`}
                    >
                      {iconUrl ? (
                        <img
                          src={iconUrl}
                          alt=""
                          className="w-full h-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]"
                        />
                      ) : (
                        <span className="font-mono font-extrabold text-xs tracking-wider">
                          {getAppMonogram(app.name)}
                        </span>
                      )}
                    </div>

                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-white truncate">{app.name}</span>
                        <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                          isStore
                            ? 'bg-cyan-950/60 border-cyan-500/35 text-cyan-300'
                            : isMsi
                            ? 'bg-sky-950/60 border-sky-500/35 text-sky-300'
                            : 'bg-white/5 border-white/10 text-slate-300'
                        }`} title={isStore ? 'Reinstallable anytime from Microsoft Store' : 'Classic Win32 desktop installer'}>
                          {isStore ? 'STORE • REINSTALLABLE' : isMsi ? 'MSI • DESKTOP' : 'EXE • DESKTOP'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">
                        {(() => {
                          const metaParts = [];
                          if (app.publisher && app.publisher !== 'Unknown') metaParts.push(app.publisher);
                          if (app.version) metaParts.push(`v${app.version}`);
                          return metaParts.length > 0 ? <span>{metaParts.join(' • ')}</span> : <span>Registered Application</span>;
                        })()}
                        {app.sizeMB > 0 && <span className="text-[#ff5500] font-bold"> • {app.sizeMB} MB</span>}
                        {app.inferredInstallDir && <span className="text-slate-500"> • {app.inferredInstallDir}</span>}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => onUninstall(app)}
                    className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-rose-400 hover:text-white hover:border-rose-500/50 text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>UNINSTALL</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <StickyActionBar
        selectedCount={filteredApps.length}
        totalCount={apps.length}
        selectionLabel="apps listed"
        detailText={appSearch ? `Filter: "${appSearch}"` : 'Select any app above to uninstall & sweep leftovers'}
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
}
