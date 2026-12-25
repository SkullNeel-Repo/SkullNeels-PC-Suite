import React, { useRef, useEffect } from 'react';
import { Terminal, Trash2, X, ChevronDown, CheckCircle2, AlertTriangle, Info } from 'lucide-react';

export default function LogDrawer({ isOpen, onClose, logs, onClearLogs }) {
  const scrollRef = useRef(null);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="h-64 bg-[#07090e]/92 backdrop-blur-md border-t border-white/[0.12] flex flex-col z-40 shrink-0 font-mono shadow-[0_-12px_32px_rgba(0,0,0,0.85)]">
      {/* Console Bar */}
      <div className="h-10 bg-[#0b0f17]/90 px-4 flex items-center justify-between border-b border-white/[0.08]">
        <div className="flex items-center space-x-2.5">
          <Terminal className="w-4 h-4 text-[#ff661a]" />
          <span className="text-xs font-extrabold text-white tracking-widest uppercase">
            SKULLNEEL'S PC SUITE // EXECUTION STREAM
          </span>
          <span className="text-[10px] bg-black/60 text-[#ff5500] border border-[#ff5500]/30 px-2 py-0.5 rounded font-bold">
            {logs.length} RECORDS
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={onClearLogs}
            className="flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[10px] text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 transition cursor-pointer"
            title="Clear Console"
          >
            <Trash2 className="w-3 h-3" />
            <span>CLEAR</span>
          </button>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/5 rounded-lg transition cursor-pointer"
            title="Collapse Console"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Log Output Stream */}
      <div 
        ref={scrollRef}
        className="flex-1 p-3 overflow-y-auto text-xs space-y-1.5 bg-[#05070a] shadow-[inset_0_2px_8px_rgba(0,0,0,0.95)]"
      >
        {logs.length === 0 ? (
          <div className="text-slate-600 italic py-8 text-center text-xs">
            No execution commands run yet. Execute a cleaner, optimizer, or network task to view real-time logs.
          </div>
        ) : (
          logs.map((log, index) => {
            let icon = <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />;
            let textColor = 'text-slate-300';

            if (log.type === 'error' || log.status === 'error') {
              icon = <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />;
              textColor = 'text-rose-300';
            } else if (log.type === 'success' || log.status === 'success') {
              icon = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />;
              textColor = 'text-emerald-300';
            }

            return (
              <div 
                key={`${log.time}-${log.title || 'log'}-${index}`}
                className="flex items-start space-x-2 py-1 px-2 rounded-lg hover:bg-white/[0.03] border border-transparent hover:border-white/5 transition"
              >
                <span className="text-[10px] text-slate-500 shrink-0 mt-0.5">
                  [{log.time}]
                </span>
                {icon}
                <div className="flex-1 overflow-x-auto">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-white">{typeof log.title === 'object' ? JSON.stringify(log.title) : log.title}</span>
                    {log.command && (
                      <span className="text-[10px] bg-black/80 text-[#ff5500] border border-[#ff5500]/30 px-1.5 py-0.2 rounded font-mono">
                        {typeof log.command === 'object' ? JSON.stringify(log.command) : log.command}
                      </span>
                    )}
                  </div>
                  {log.message && (
                    <div className={`mt-0.5 text-[11px] leading-relaxed ${textColor}`}>
                      {typeof log.message === 'object' ? JSON.stringify(log.message) : log.message}
                    </div>
                  )}
                  {log.output && log.output !== log.message && (
                    <pre className="mt-1 text-[10px] text-slate-400 bg-black/80 p-2 rounded-lg border border-white/5 whitespace-pre-wrap">
                      {typeof log.output === 'object' ? JSON.stringify(log.output) : log.output}
                    </pre>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
