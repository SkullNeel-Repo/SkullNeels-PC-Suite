import React, { useState, useEffect, useCallback } from 'react';
import { Clock, CheckCircle2 } from 'lucide-react';
import Icon3D from '../Icon3D';
import { useActionModal } from '../../context/ActionModalContext';

const INTERVAL_OPTIONS = [
  { label: 'Off', minutes: 0 },
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '60 min', minutes: 60 }
];

export default function NextDnsAutoRefreshBar({ onLog }) {
  const { showToast } = useActionModal();
  const [config, setConfig] = useState({ enabled: false, intervalMinutes: 0, lastSyncAt: null });
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    const res = await window.electronAPI?.getLinkedIpAutoRefresh?.().catch(() => null);
    if (res && typeof res === 'object') {
      setConfig({
        enabled: Boolean(res.enabled),
        intervalMinutes: Number(res.intervalMinutes) || 0,
        lastSyncAt: res.lastSyncAt || null
      });
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSelectInterval = async (minutes) => {
    setSaving(true);
    try {
      const res = await window.electronAPI?.setLinkedIpAutoRefresh?.(minutes);
      if (res && typeof res === 'object') {
        setConfig({
          enabled: Boolean(res.enabled),
          intervalMinutes: Number(res.intervalMinutes) || 0,
          lastSyncAt: res.lastSyncAt || null
        });
        const label = minutes > 0 ? `Every ${minutes} minutes` : 'Disabled';
        showToast?.({
          title: 'NextDNS Linked-IP Auto-Refresh',
          message: `Scheduled background IP sync set to: ${label}.`,
          type: 'success',
          statusLabel: minutes > 0 ? 'SCHEDULED' : 'OFF'
        });
        onLog?.({
          title: 'NextDNS Auto-Refresh Updated',
          type: 'info',
          message: `Linked-IP auto-refresh interval set to ${label}.`
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-search-target="dns-nextdns-autorefresh"
      className="chrono-plate rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border-t border-t-cyan-400/35"
    >
      <div className="space-y-0.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Icon3D name="scheduler" size={20} active={Boolean(config.enabled)} className="shrink-0" />
          <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
            Scheduled NextDNS Linked-IP Auto-Refresh &amp; Tray Quick-Switch
          </h3>
          <span
            className="safety-chip rounded-full border font-mono font-bold text-[10px] px-2 py-0.5"
            data-chip-tone={config.enabled ? 'keep' : 'info'}
          >
            {config.enabled ? `EVERY ${config.intervalMinutes} MIN` : 'MANUAL'}
          </span>
        </div>
        <p className="text-xs text-slate-400">
          Keeps your dynamic home IP linked to NextDNS automatically in the background (also accessible from the Windows System Tray DNS submenu).
        </p>
        {config.lastSyncAt && (
          <div className="text-[10px] font-mono text-emerald-300 flex items-center gap-1 pt-0.5">
            <CheckCircle2 className="w-3 h-3" />
            <span>Last sync: {new Date(config.lastSyncAt).toLocaleString()}</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0 font-mono text-xs">
        <Clock className="w-3.5 h-3.5 text-slate-500 mr-1" />
        {INTERVAL_OPTIONS.map((opt) => {
          const active = config.intervalMinutes === opt.minutes;
          return (
            <button
              key={opt.minutes}
              type="button"
              disabled={saving}
              onClick={() => handleSelectInterval(opt.minutes)}
              className={`px-3 py-1.5 rounded-xl font-bold border transition cursor-pointer disabled:opacity-50 ${
                active
                  ? 'bg-[#ff5500]/20 border-[#ff5500] text-white'
                  : 'chrono-well border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
