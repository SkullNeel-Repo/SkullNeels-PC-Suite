import React, { useState, useCallback } from 'react';
import { ShieldCheck, ExternalLink, Loader2, Stethoscope } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

export default function SystemHealthConfidenceCard({ onLog }) {
  const [confidence, setConfidence] = useState(null);
  const [componentHealth, setComponentHealth] = useState(null);
  const [loadingConf, setLoadingConf] = useState(false);
  const [loadingHealth, setLoadingHealth] = useState(false);

  const runConfidenceCheck = useCallback(async () => {
    setLoadingConf(true);
    try {
      const res = await window.electronAPI?.runBackupAndDriverConfidenceCheck?.();
      if (res?.ok) setConfidence(res);
    } finally {
      setLoadingConf(false);
    }
  }, []);

  const runComponentCheck = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const res = await window.electronAPI?.runReadOnlyComponentHealthCheck?.();
      if (res?.ok) {
        setComponentHealth(res);
        onLog?.({ title: 'Read-Only Health Check Complete', type: 'info', message: res.verdict });
      }
    } finally {
      setLoadingHealth(false);
    }
  }, [onLog]);

  return (
    <section
      data-search-target="overview-health-confidence"
      aria-label="System Health and Backup Confidence"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Backup Confidence, Drivers &amp; Read-Only File Health
            </h3>
            <SafetyTierBadge entryId="backup_confidence_check" compact />
          </div>
          <p className="text-xs text-slate-400">
            Verify recovery protection, check official vendor driver/BIOS ages (&gt;9 months), and run read-only DISM/SFC checks before considering any repairs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={runConfidenceCheck}
            disabled={loadingConf}
            className="chrono-btn-subtle flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            {loadingConf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            <span>Check Backups &amp; Drivers</span>
          </button>
          <button
            type="button"
            onClick={runComponentCheck}
            disabled={loadingHealth}
            className="chrono-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            {loadingHealth ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Stethoscope className="w-3.5 h-3.5" />}
            <span>Read-Only DISM / SFC</span>
          </button>
        </div>
      </div>

      {confidence && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="font-mono text-[10px] uppercase text-slate-400">Backup Confidence</div>
            <div className="text-base font-extrabold text-white">
              {confidence.backup?.label || 'Unavailable'}
              {confidence.backup?.score !== null && ` (${confidence.backup.score}/100)`}
            </div>
            <div className="text-[11px] text-slate-400">
              Restore Point: {confidence.backup?.lastRestorePointDaysAgo !== null ? `${confidence.backup.lastRestorePointDaysAgo}d ago` : 'Unavailable'} · Ledger: {confidence.backup?.ledgerHealthy ? 'Healthy' : 'Recovered'}
            </div>
            <button
              type="button"
              onClick={() => window.electronAPI?.openWindowsSettings?.('ms-settings:backup')}
              className="chrono-btn-subtle mt-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-mono cursor-pointer"
            >
              <span>Windows Backup</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          <div className="chrono-well rounded-xl p-3 space-y-1">
            <div className="font-mono text-[10px] uppercase text-slate-400">Driver &amp; BIOS Age</div>
            <div className="text-[11px] text-white font-semibold">
              GPU Driver: {confidence.drivers?.gpuDriverAgeMonths !== null ? `${confidence.drivers.gpuDriverAgeMonths} mo` : 'Unavailable'}
              {confidence.drivers?.gpuDriverOld ? ' (Update review suggested)' : ''}
            </div>
            <div className="text-[11px] text-white font-semibold">
              System BIOS: {confidence.drivers?.biosAgeMonths !== null ? `${confidence.drivers.biosAgeMonths} mo` : 'Unavailable'}
            </div>
            <div className="text-[10.5px] text-slate-400">Never auto-installs third-party drivers.</div>
          </div>

          <div className="chrono-well rounded-xl p-3 space-y-1.5">
            <div className="font-mono text-[10px] uppercase text-slate-400">Official Vendor Portals</div>
            <div className="flex flex-wrap gap-1.5">
              {(confidence.drivers?.portals || []).map((p) => (
                <button
                  key={p.vendor}
                  type="button"
                  onClick={() => window.electronAPI?.openExternalUrl?.(p.url)}
                  className="chrono-btn-subtle px-2 py-1 rounded-lg text-[10.5px] font-mono inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{p.vendor}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {componentHealth && (
        <div className="chrono-well rounded-xl p-3.5 space-y-1 text-xs border border-white/[0.08]">
          <div className="font-mono text-[10.5px] uppercase text-cyan-400 font-bold">
            Read-Only Verdict · DISM: {componentHealth.dismStatus} · SFC: {componentHealth.sfcStatus}
          </div>
          <p className="text-white">{componentHealth.verdict}</p>
        </div>
      )}
    </section>
  );
}
