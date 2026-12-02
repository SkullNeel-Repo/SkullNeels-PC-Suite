import React from 'react';
import { Database, FolderOpen, ExternalLink } from 'lucide-react';

export default function RevoReviewStage({
  nativeResult,
  verification,
  leftoverViewTab,
  setLeftoverViewTab,
  registryItems,
  fileItems,
  onSelectAllCurrent,
  onToggleRegItem,
  onToggleFileItem
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
        <div className="chrono-well p-3 rounded-xl">
          <div className="text-[10px] text-slate-500 uppercase font-bold">Built-in Uninstaller</div>
          <div className={`text-xs font-extrabold mt-1 ${
            nativeResult?.skippedNative
              ? 'text-amber-300'
              : nativeResult?.exitCode === 0 || nativeResult?.exitCode === 3010
              ? 'text-emerald-400'
              : 'text-rose-400'
          }`}>
            {nativeResult?.skippedNative
              ? 'SKIPPED / BINARY MISSING'
              : `EXIT CODE: ${nativeResult?.exitCode ?? '0'}`}
          </div>
        </div>

        <div className="chrono-well p-3 rounded-xl">
          <div className="text-[10px] text-slate-500 uppercase font-bold">Registry Uninstall Entry</div>
          <div className={`text-xs font-extrabold mt-1 ${
            verification?.registryExists ? 'text-rose-400' : 'text-emerald-400'
          }`}>
            {verification?.registryExists ? 'STILL PRESENT (PURGEABLE)' : 'REMOVED ✓'}
          </div>
        </div>

        <div className="chrono-well p-3 rounded-xl">
          <div className="text-[10px] text-slate-500 uppercase font-bold">Install Directory</div>
          <div className={`text-xs font-extrabold mt-1 ${
            verification?.installDirExists ? 'text-amber-300' : 'text-emerald-400'
          }`}>
            {verification?.installDirExists ? 'LEFTOVERS DETECTED' : 'CLEAN ✓'}
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => setLeftoverViewTab('registry')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer ${
              leftoverViewTab === 'registry'
                ? 'bg-[#ff5500]/20 border border-[#ff5500]/70 text-[#ff7733]'
                : 'chrono-btn-subtle text-slate-400 hover:text-white'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>REGISTRY ({registryItems.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setLeftoverViewTab('files')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition flex items-center space-x-1.5 cursor-pointer ${
              leftoverViewTab === 'files'
                ? 'bg-[#ff5500]/20 border border-[#ff5500]/70 text-[#ff7733]'
                : 'chrono-btn-subtle text-slate-400 hover:text-white'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>FILES &amp; SHORTCUTS ({fileItems.length})</span>
          </button>
        </div>

        <div className="flex items-center space-x-2 text-[11px] font-mono">
          <button
            type="button"
            onClick={() => onSelectAllCurrent(true)}
            className="text-cyan-400 hover:text-cyan-300 font-bold hover:underline cursor-pointer"
          >
            [ SELECT ALL ]
          </button>
          <span className="text-slate-700">|</span>
          <button
            type="button"
            onClick={() => onSelectAllCurrent(false)}
            className="text-slate-400 hover:text-white font-bold hover:underline cursor-pointer"
          >
            [ DESELECT ALL ]
          </button>
        </div>
      </div>

      {leftoverViewTab === 'registry' && (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1 font-mono text-xs">
          {registryItems.length === 0 ? (
            <div className="chrono-well p-6 rounded-xl text-center text-emerald-400 text-xs">
              Zero leftover registry entries found in this scan mode.
            </div>
          ) : (
            registryItems.map(item => (
              <label
                key={item.id}
                className={`p-3 rounded-xl border flex items-start space-x-3 cursor-pointer transition ${
                  item.checked ? 'bg-[#ff5500]/10 border-[#ff5500]/45' : 'chrono-well opacity-70'
                }`}
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => onToggleRegItem(item.id)}
                  className="mt-1 accent-[#ff5500] w-4 h-4 shrink-0 cursor-pointer"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold bg-black/70 text-cyan-300 border border-cyan-500/30 px-1.5 py-0.5 rounded">
                      {item.hive} • {item.kind}
                    </span>
                    <span className="text-[10px] font-bold text-[#ff7733]">
                      {item.reason}
                    </span>
                  </div>
                  <div className="text-[11px] text-white break-all select-all">
                    {item.displayPath}
                    {item.valueName ? ` -> [${item.valueName}]` : ''}
                  </div>
                  {item.preview && (
                    <div className="text-[10px] text-slate-400 truncate">
                      Value: {item.preview}
                    </div>
                  )}
                </div>
              </label>
            ))
          )}
        </div>
      )}

      {leftoverViewTab === 'files' && (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1 font-mono text-xs">
          {fileItems.length === 0 ? (
            <div className="chrono-well p-6 rounded-xl text-center text-emerald-400 text-xs">
              Zero leftover folders, files, or dead shortcuts found in this scan mode.
            </div>
          ) : (
            fileItems.map(item => (
              <div
                key={item.id}
                className={`p-3 rounded-xl border flex items-start justify-between gap-2 transition ${
                  item.checked ? 'bg-[#ff5500]/10 border-[#ff5500]/45' : 'chrono-well opacity-70'
                }`}
              >
                <label className="flex items-start space-x-3 min-w-0 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => onToggleFileItem(item.id)}
                    className="mt-1 accent-[#ff5500] w-4 h-4 shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold bg-black/70 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded">
                        {item.kind}
                      </span>
                      <span className="text-[10px] text-slate-300">{item.reason}</span>
                      <span className="text-[10px] font-bold text-[#ff661a]">
                        ({item.itemCount} item{item.itemCount === 1 ? '' : 's'} • {item.sizeMB} MB)
                      </span>
                    </div>
                    <div className="text-[11px] text-white break-all select-all">
                      {item.path}
                    </div>
                  </div>
                </label>

                <button
                  type="button"
                  onClick={() => window.electronAPI?.showItemInFolder?.(item.path)}
                  title="Inspect folder/file in Windows Explorer"
                  className="p-1.5 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
