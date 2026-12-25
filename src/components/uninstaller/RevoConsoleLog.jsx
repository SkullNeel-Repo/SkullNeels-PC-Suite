import React from 'react';
import { Terminal, ChevronDown, ChevronUp } from 'lucide-react';

export default function RevoConsoleLog({
  opLogs,
  logsExpanded,
  setLogsExpanded,
  logEndRef
}) {
  return (
    <div className="border-t border-white/[0.08] bg-[#05070b] shrink-0">
      <button
        type="button"
        onClick={() => setLogsExpanded(v => !v)}
        className="w-full px-5 py-2 flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 hover:text-white transition cursor-pointer bg-white/[0.02]"
      >
        <span className="flex items-center space-x-2">
          <Terminal className="w-3.5 h-3.5 text-[#ff661a]" />
          <span>Live Operation &amp; Verification Log ({opLogs.length} events)</span>
        </span>
        {logsExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
      </button>

      {logsExpanded && (
        <div className="px-5 pb-3 pt-1 max-h-32 overflow-y-auto font-mono text-[11px] space-y-1">
          {opLogs.map((l, idx) => (
            <div key={`${l.time}-${l.phase}-${idx}`} className="flex items-start space-x-2 leading-snug">
              <span className="text-slate-600 shrink-0">[{l.time}]</span>
              <span className={`uppercase font-bold shrink-0 ${
                l.level === 'success' ? 'text-emerald-400' :
                l.level === 'error' ? 'text-rose-400' :
                l.level === 'warn' ? 'text-amber-300' :
                'text-cyan-400'
              }`}>
                [{l.phase}]
              </span>
              <span className="text-slate-300 break-all">{l.message}</span>
            </div>
          ))}
          <div ref={logEndRef} />
        </div>
      )}
    </div>
  );
}
