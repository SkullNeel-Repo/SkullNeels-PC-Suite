import React, { useState, useCallback } from 'react';
import { SlidersHorizontal, ExternalLink, RefreshCw, Loader2 } from 'lucide-react';
import SafetyTierBadge from '../SafetyTierBadge';

function statusBadge(status) {
  if (status === 'optimal') return 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10';
  if (status === 'attention' || status === 'warning') return 'text-amber-400 border-amber-500/35 bg-amber-500/10';
  return 'text-slate-400 border-white/[0.1] bg-white/[0.04]';
}

export default function LatencyStackChecklist() {
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(false);

  const runCheck = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.runDisplayLatencyAudit?.();
      if (res?.ok) setAudit(res);
    } finally {
      setLoading(false);
    }
  }, []);

  const openSettings = (uri) => {
    if (!uri) return;
    window.electronAPI?.openWindowsSettings?.(uri);
  };

  return (
    <section
      data-search-target="gaming-latency-stack"
      aria-label="Display, Input and Latency Stack Checklist"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
              Display, Input &amp; Latency Stack Checklist
            </h3>
            <SafetyTierBadge entryId="display_latency_audit" compact />
          </div>
          <p className="text-xs text-slate-400">
            100% read-only audit with allowlisted deep-links into native Windows Settings. Zero hidden registry changes.
          </p>
        </div>

        <button
          type="button"
          onClick={runCheck}
          disabled={loading}
          className="chrono-btn flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono font-bold cursor-pointer disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>{audit ? 'Re-Check Stack' : 'Inspect Stack'}</span>
        </button>
      </div>

      {!audit && !loading && (
        <div className="chrono-well rounded-xl p-4 text-xs text-slate-400">
          Click <strong className="text-white">Inspect Stack</strong> to check refresh rate, VRR, Game Mode, HAGS, FSO, mouse acceleration, Bluetooth audio profile, and privacy permissions.
        </div>
      )}

      {audit && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(audit.items || []).map((item) => (
            <div key={item.id} className="chrono-well rounded-xl p-3.5 flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-400">{item.category}</div>
                    <div className="text-xs font-bold text-white">{item.title}</div>
                  </div>
                  <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase ${statusBadge(item.status)}`}>
                    {item.status}
                  </span>
                </div>
                <div className="text-xs font-mono text-cyan-400">{item.valueLabel}</div>
                <p className="text-[11px] text-slate-400 leading-snug">{item.guidance}</p>
              </div>
              {item.msSettingsUri && (
                <div>
                  <button
                    type="button"
                    onClick={() => openSettings(item.msSettingsUri)}
                    className="chrono-btn-subtle inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-bold cursor-pointer"
                  >
                    <span>Open Windows Setting</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
