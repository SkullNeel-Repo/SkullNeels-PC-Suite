import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Zap, ShieldCheck, ArrowRight } from 'lucide-react';

export default function BrowserProPreviewModal({
  preview,
  isLight,
  onCancel,
  onConfirm
}) {
  useEffect(() => {
    if (!preview) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview, onCancel]);

  if (!preview) return null;

  const borderCls = isLight ? 'border-slate-200' : 'border-white/10';
  const surfaceCls = isLight ? 'bg-white text-slate-900' : 'bg-[#0e1522] text-slate-100';
  const mutedCls = isLight ? 'text-slate-600' : 'text-slate-400';

  const totalItems = (preview.deltas || []).reduce((acc, d) => acc + d.items.length, 0);

  const modal = (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Pro Mode optimization preview"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className={`flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border shadow-2xl ${surfaceCls} ${borderCls}`}>
        <div className={`flex items-start justify-between gap-3 border-b px-6 py-4 ${borderCls}`}>
          <div>
            <h2 className="text-base font-semibold inline-flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" />
              Preview Pro Mode (Aggressive, Stable &amp; Uncompromised)
            </h2>
            <p className={`text-xs mt-0.5 ${mutedCls}`}>
              {totalItems} verified change(s) across {preview.deltas.length} browser(s) · 100% reversible via Config Ledger
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close Pro Mode preview"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${borderCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <div className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${borderCls} ${isLight ? 'bg-emerald-50/60 text-emerald-900' : 'bg-emerald-500/10 text-emerald-200'}`}>
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
            <span>
              Security isolation, Hardware Acceleration, cookies, passwords, history, bookmarks, and ad-block shields stay completely untouched.
            </span>
          </div>

          {preview.deltas.map((d) => (
            <section key={d.browserId} className={`rounded-xl border ${borderCls}`}>
              <header className={`flex items-center justify-between border-b px-4 py-2.5 ${borderCls}`}>
                <h3 className="text-sm font-semibold">{d.browserName}</h3>
                <span className={`text-[11px] tabular-nums ${mutedCls}`}>
                  {d.items.length} change(s){d.isRunning ? ' · Currently running' : ''}
                </span>
              </header>
              {d.items.length === 0 ? (
                <p className={`px-4 py-3 text-xs ${mutedCls}`}>Already aligned with Pro Mode.</p>
              ) : (
                <div className={`divide-y ${borderCls}`}>
                  {d.items.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-4 px-4 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium">{item.label}</p>
                        <p className={`text-[11px] mt-0.5 ${mutedCls}`}>
                          {(item.impactTags || []).join(' · ')}
                          {item.requiresClosed ? ' · Requires browser closed' : ' · Live-safe'}
                        </p>
                      </div>
                      <div className="shrink-0 inline-flex items-center gap-1.5 font-mono text-[11px] whitespace-nowrap">
                        <span className={mutedCls}>{item.fromLabel}</span>
                        <ArrowRight className="h-3 w-3 opacity-60" />
                        <span className={isLight ? 'text-emerald-700 font-semibold' : 'text-emerald-400 font-semibold'}>
                          {item.toLabel}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>

        <div className={`flex items-center justify-end gap-2 border-t px-6 py-4 ${borderCls}`}>
          <button
            type="button"
            onClick={onCancel}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border ${borderCls}`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-500"
          >
            <Zap className="h-3.5 w-3.5" />
            Apply Pro Mode
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
