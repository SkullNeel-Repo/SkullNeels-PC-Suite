import React, { useState, useEffect } from 'react';
import { Bell, X, ArrowRight } from 'lucide-react';

export default function MaintenanceAlertsBar({ onSelectTab }) {
  const [alerts, setAlerts] = useState([]);
  const [dismissedIds, setDismissedIds] = useState(() => new Set());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await window.electronAPI?.getMaintenanceAlerts?.();
        if (alive && Array.isArray(res?.alerts)) {
          setAlerts(res.alerts);
        }
      } catch {}
    };
    load();
    return () => { alive = false; };
  }, []);

  const visible = alerts.filter((a) => !dismissedIds.has(a.id));
  if (visible.length === 0) return null;

  return (
    <section
      aria-label="Maintenance Alerts"
      className="chrono-plate rounded-2xl p-3.5 sm:p-4 space-y-2"
    >
      <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300">
        <Bell className="w-3.5 h-3.5 text-amber-400" />
        <span>Maintenance Reminders ({visible.length})</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {visible.map((alert) => (
          <div
            key={alert.id}
            className={`chrono-well rounded-xl px-3 py-2 flex items-start justify-between gap-2 border ${
              alert.severity === 'critical'
                ? 'border-rose-500/40'
                : alert.severity === 'warning'
                  ? 'border-amber-500/35'
                  : 'border-white/[0.08]'
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-white truncate">{alert.title}</div>
              <div className="text-[11px] text-slate-400 leading-snug">{alert.detail}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {alert.actionLabel && alert.target?.tab && (
                <button
                  type="button"
                  onClick={() => onSelectTab?.(alert.target.tab, alert.target.subTab || null)}
                  className="chrono-btn-subtle px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>{alert.actionLabel}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                aria-label={`Dismiss ${alert.title}`}
                onClick={() => setDismissedIds((prev) => new Set([...prev, alert.id]))}
                className="chrono-btn-subtle p-1 rounded-lg cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
