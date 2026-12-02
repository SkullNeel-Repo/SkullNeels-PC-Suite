import React from 'react';
import { AlertTriangle, Loader2, PowerOff } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';
import { useSafetyAndRig } from '../../hooks/useSafetyAndRig';

export default function RevoPrepareStage({
  app,
  inspectInfo,
  isInspecting,
  isClosingProcs,
  createCheckpoint,
  setCreateCheckpoint,
  scanMode,
  setScanMode,
  silentMode,
  setSilentMode,
  onCloseLockingProcesses
}) {
  const { resolveSafety } = useSafetyAndRig();
  const baseSafety = resolveSafety('app_uninstaller');
  const hasLocks = Boolean(inspectInfo?.runningProcesses?.length > 0);
  const stageSafety = {
    ...baseSafety,
    tier: scanMode === 'advanced' ? 'advanced' : scanMode === 'safe' ? 'optional' : 'caution',
    chips: Array.from(new Set([
      ...(baseSafety.chips || []),
      ...(hasLocks ? ['Close App First'] : []),
      ...(scanMode === 'advanced' ? ['Irreversible'] : [])
    ])),
    plainSummary:
      scanMode === 'safe'
        ? 'Safe scan checks standard install folder & primary uninstall registry keys only.'
        : scanMode === 'moderate'
        ? 'Moderate scan adds AppData, ProgramData, Start Menu shortcuts, and vendor registry keys.'
        : 'Advanced scan performs deep signature matching across AppData & Registry — verify every item before deleting.'
  };

  return (
    <div className="space-y-4">
      {isInspecting || !inspectInfo ? (
        <div className="chrono-well p-6 rounded-xl flex items-center justify-center space-x-3 text-xs font-mono text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#ff5500]" />
          <span>Inspecting registry uninstall targets, install directory, and active process locks...</span>
        </div>
      ) : (
        <>
          <SafetyTierBadge
            variant="banner"
            title={`Pre-Uninstall Safety (${scanMode.toUpperCase()} Leftover Scan)`}
            safety={stageSafety}
            restoreLabel={`Uninstall ${app?.name || 'Application'}`}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
            <div className="chrono-well p-3 rounded-xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-500 uppercase font-bold">Registry Target</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  inspectInfo.registryExists ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' : 'bg-slate-900 text-slate-400'
                }`}>
                  {inspectInfo.registryExists ? 'REGISTERED' : app.sourceType === 'appx' ? 'APPX PACKAGE' : 'NOT FOUND'}
                </span>
              </div>
              <div className="text-[11px] text-slate-300 break-all select-all">
                {inspectInfo.registryPath || app.packageFullName || 'No registry key path'}
              </div>
            </div>

            <div className="chrono-well p-3 rounded-xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-500 uppercase font-bold">Install Directory</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  inspectInfo.installDirExists ? 'bg-[#ff5500]/15 text-[#ff661a] border border-[#ff5500]/40' : 'bg-slate-900 text-slate-400'
                }`}>
                  {inspectInfo.installDirExists ? 'ON DISK' : 'UNSPECIFIED / MISSING'}
                </span>
              </div>
              <div className="text-[11px] text-slate-300 break-all select-all">
                {inspectInfo.inferredInstallDir || 'Will scan AppData / ProgramData / Shortcuts by app signature'}
              </div>
            </div>
          </div>

          <div className="chrono-well p-3 rounded-xl space-y-1.5 font-mono text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-500 uppercase font-bold">Native Uninstaller Command</span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                inspectInfo.binaryExists
                  ? 'bg-cyan-950/70 text-cyan-300 border border-cyan-500/40'
                  : 'bg-rose-950/70 text-rose-300 border border-rose-500/40'
              }`}>
                {inspectInfo.binaryExists ? `VERIFIED (${inspectInfo.strategy.toUpperCase()})` : 'UNINSTALLER BINARY MISSING'}
              </span>
            </div>
            <div className="bg-black/60 border border-white/5 rounded-lg p-2 text-[11px] text-slate-200 break-all select-all">
              {silentMode && inspectInfo.quietDisplayCommand ? inspectInfo.quietDisplayCommand : inspectInfo.displayCommand}
            </div>
            {!inspectInfo.binaryExists && (
              <p className="text-[11px] text-amber-300 font-sans pt-1">
                The built-in uninstaller file is missing or corrupt. Use Forced Revo Scan below to remove the leftover entry, files, and shortcuts cleanly.
              </p>
            )}
          </div>

          {inspectInfo.runningProcesses?.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-500/50 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-xs font-extrabold text-amber-200 uppercase">
                    {inspectInfo.runningProcesses.length} Active Process(es) Locking App Files
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCloseLockingProcesses}
                  disabled={isClosingProcs}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-mono font-extrabold flex items-center space-x-1.5 transition cursor-pointer shrink-0"
                >
                  {isClosingProcs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PowerOff className="w-3.5 h-3.5" />}
                  <span>CLOSE RUNNING PROCESSES</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {inspectInfo.runningProcesses.map(p => (
                  <span key={p.pid} className="bg-black/60 border border-amber-500/30 text-amber-200 px-2 py-0.5 rounded">
                    {p.name}.exe (PID {p.pid})
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="chrono-well p-4 rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div>
                <div className="text-xs font-extrabold text-white uppercase tracking-wide">
                  Revo Leftover Scan Depth
                </div>
                <div className="text-[11px] text-slate-400">
                  Executed automatically right after the built-in uninstaller finishes.
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 bg-black/60 p-1 rounded-xl border border-white/10 font-mono text-[11px]">
                {[
                  { id: 'safe', label: 'SAFE' },
                  { id: 'moderate', label: 'MODERATE' },
                  { id: 'advanced', label: 'ADVANCED' }
                ].map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setScanMode(m.id)}
                    className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      scanMode === m.id
                        ? 'chrono-btn'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-start space-x-2.5 p-2.5 rounded-xl bg-black/35 border border-white/10 cursor-pointer hover:border-[#ff5500]/40 transition">
                <input
                  type="checkbox"
                  checked={createCheckpoint}
                  onChange={(e) => setCreateCheckpoint(e.target.checked)}
                  className="mt-0.5 accent-[#ff5500] w-4 h-4 cursor-pointer"
                />
                <div>
                  <div className="font-bold text-slate-200">Create System Restore Point First</div>
                  <div className="text-[10px] text-slate-400">
                    Optional Revo Stage-1 safety snapshot (adds ~15-30s before uninstall).
                  </div>
                </div>
              </label>

              <label className={`flex items-start space-x-2.5 p-2.5 rounded-xl bg-black/35 border border-white/10 transition ${
                inspectInfo.hasQuietOption ? 'cursor-pointer hover:border-cyan-500/40' : 'opacity-50 cursor-not-allowed'
              }`}>
                <input
                  type="checkbox"
                  checked={silentMode}
                  disabled={!inspectInfo.hasQuietOption}
                  onChange={(e) => setSilentMode(e.target.checked)}
                  className="mt-0.5 accent-cyan-400 w-4 h-4 cursor-pointer"
                />
                <div>
                  <div className="font-bold text-slate-200">Quiet / Unattended Native Uninstall</div>
                  <div className="text-[10px] text-slate-400">
                    {inspectInfo.hasQuietOption
                      ? 'Unchecked = shows native uninstaller window so you can watch/confirm.'
                      : 'Not supported by this installer — interactive window will open.'}
                  </div>
                </div>
              </label>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
