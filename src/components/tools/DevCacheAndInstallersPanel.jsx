import React, { useState, useCallback } from 'react';
import { Package, Download, RefreshCw, Loader2, Info } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

export default function DevCacheAndInstallersPanel({ onLog }) {
  const [minAgeDays, setMinAgeDays] = useState(30);
  const [installers, setInstallers] = useState(null);
  const [devCaches, setDevCaches] = useState(null);
  const [loading, setLoading] = useState(false);

  const runScan = useCallback(async () => {
    setLoading(true);
    try {
      const [instRes, devRes] = await Promise.all([
        window.electronAPI?.scanOldInstallersInDownloads?.({ minAgeDays }),
        window.electronAPI?.scanDevCachesAndGuides?.()
      ]);
      if (instRes?.ok) setInstallers(instRes);
      if (devRes?.ok) setDevCaches(devRes);
      onLog?.({ title: 'Opt-In Cache Review Ready', type: 'info', message: 'Inspected old installers and developer caches (read-only).' });
    } finally {
      setLoading(false);
    }
  }, [minAgeDays, onLog]);

  return (
    <section
      data-search-target="tools-dev-caches"
      aria-label="Developer Caches and Old Installers Review"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Package className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Dev Caches, Shader Rebuild &amp; Old Installers (Opt-In)
            </h3>
            <SafetyTierBadge entryId="dev_caches_npm_pip" compact />
          </div>
          <p className="text-xs text-slate-400">
            Strictly unchecked by default. Review npm, pip, Cargo, NuGet, IDE caches, Downloads installers, and read-only WSL/Docker compaction instructions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Minimum installer age"
            value={minAgeDays}
            onChange={(e) => setMinAgeDays(Number(e.target.value))}
            className="chrono-well px-2.5 py-1.5 rounded-lg text-xs font-mono text-white cursor-pointer"
          >
            <option value={30}>&gt; 30 days</option>
            <option value={90}>&gt; 90 days</option>
          </select>
          <button
            type="button"
            onClick={runScan}
            disabled={loading}
            className="chrono-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>Scan Opt-In</span>
          </button>
        </div>
      </div>

      {!installers && !devCaches && !loading && (
        <div className="chrono-well rounded-xl p-4 text-xs text-slate-400">
          Nothing is selected or deleted automatically. Click <strong className="text-white">Scan Opt-In</strong> to inspect sizes safely.
        </div>
      )}

      {installers && (
        <div className="chrono-well rounded-xl p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Old Installers &amp; Archives in Downloads (&gt;{installers.minAgeDays}d)</span>
              <SafetyTierBadge entryId="old_installers_downloads" compact />
            </div>
            <span className="font-mono text-amber-400 font-bold">{installers.totalCount} file(s) · {installers.totalFormatted}</span>
          </div>
          {installers.items?.length > 0 ? (
            <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] font-mono">
              {installers.items.slice(0, 12).map((f) => (
                <div key={f.path} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white/[0.03]">
                  <span className="text-white truncate">{f.name}</span>
                  <span className="text-slate-400 shrink-0">{f.sizeFormatted} · {f.ageDays}d old</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-slate-400">No old installers matching this age threshold.</div>
          )}
        </div>
      )}

      {devCaches && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="chrono-well rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-white">Developer Package Caches</strong>
              <span className="font-mono text-cyan-400 font-bold">{devCaches.totalFormatted}</span>
            </div>
            <div className="space-y-1 font-mono text-[11px]">
              {(devCaches.caches || []).map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">{c.label}</span>
                  <span className="text-slate-400">{c.exists ? c.sizeFormatted : 'Not installed'}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="chrono-well rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <Info className="w-3.5 h-3.5 text-cyan-400" />
              <span>{devCaches.wslDockerGuide?.title}</span>
            </div>
            <ul className="space-y-1 text-[11px] text-slate-400 list-disc pl-4">
              {(devCaches.wslDockerGuide?.steps || []).map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ul>
            <p className="text-[10.5px] text-slate-400 pt-1">
              {devCaches.shaderRebuildInfo?.note}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
