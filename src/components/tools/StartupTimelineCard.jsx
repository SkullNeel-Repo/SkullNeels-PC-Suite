import React, { useState, useEffect, useCallback } from 'react';
import { Clock, RefreshCw } from 'lucide-react';

function badgeTone(eventType) {
  if (eventType === 'added') return 'border-amber-500/35 bg-amber-500/10 text-amber-400';
  if (eventType === 'removed') return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400';
  return 'border-cyan-500/35 bg-cyan-500/10 text-cyan-400';
}

export default function StartupTimelineCard() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.getRigTrends?.();
      if (res?.ok && Array.isArray(res.startupTimeline)) {
        setEvents(res.startupTimeline);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section
      data-search-target="tools-startup-timeline"
      aria-label="Startup Changes Timeline"
      className="chrono-plate rounded-2xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
            Startup Change Timeline
          </h3>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="chrono-btn-subtle flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {events.length === 0 ? (
        <div className="chrono-well rounded-xl p-3.5 text-xs text-slate-400">
          No startup entry changes recorded yet. Startup Watchdog diffs are logged here automatically when detected.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-56 overflow-y-auto">
          {events.slice(0, 30).map((ev) => (
            <div key={ev.id} className="chrono-well rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-bold text-white">{ev.name}</span>{' '}
                <span className="font-mono text-[10.5px] text-slate-400">{ev.location}</span>
                {ev.command && (
                  <div className="font-mono text-[10px] text-slate-400 truncate max-w-xl">{ev.command}</div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase ${badgeTone(ev.eventType)}`}>
                  {ev.eventType.replace(/_/g, ' ')}
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {ev.ts ? new Date(ev.ts).toLocaleDateString() : ''}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
