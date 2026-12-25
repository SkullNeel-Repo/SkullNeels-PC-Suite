import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, CheckCircle2, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';

export default function BrowserGracefulRestartModal({
  promptState,
  isLight,
  onCancel,
  onApplyLiveSafeOnly,
  onGracefulOptimizeRelaunch,
  onForceCloseRemaining
}) {
  const step = promptState?.step;
  const isBusy = step === 'closing' || step === 'optimizing' || step === 'relaunching';

  useEffect(() => {
    if (!promptState) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [promptState, onCancel]);

  if (!promptState) return null;

  const {
    browser,
    actionLabel,
    errorMessage,
    remainingCount,
    summaryText
  } = promptState;

  const borderCls = 'border-white/[0.08]';
  const surfaceCls = 'chrono-plate text-white';
  const mutedCls = 'text-slate-400';

  const steps = [
    { id: 'closing', label: 'Close gracefully (preserves open tabs & session)' },
    { id: 'optimizing', label: 'Run file-safe cache, lock, shader & DB maintenance' },
    { id: 'relaunching', label: 'Relaunch browser with session restore' }
  ];

  const activeIdx = step === 'closing' ? 0 : step === 'optimizing' ? 1 : step === 'relaunching' ? 2 : step === 'done' ? 3 : -1;

  const modal = (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Optimize running browser ${browser?.name || ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel?.();
      }}
    >
      <div className={`w-full max-w-lg rounded-2xl border shadow-2xl ${surfaceCls} ${borderCls}`}>
        <div className={`flex items-start justify-between gap-3 border-b px-6 py-4 ${borderCls}`}>
          <div>
            <h2 className="text-base font-semibold">
              {step === 'done'
                ? `${browser?.name} optimized & relaunched`
                : `${browser?.name} is currently running`}
            </h2>
            <p className={`text-xs mt-0.5 ${mutedCls}`}>
              Action: {actionLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close modal"
            title={isBusy ? 'Abort and return to app' : 'Close modal'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${borderCls} ${isLight ? 'hover:bg-slate-100' : 'hover:bg-white/[0.08]'}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {step === 'confirm' && (
            <>
              <p className={`text-sm leading-relaxed ${mutedCls}`}>
                File-level repairs (caches, shader rebuilds, stale locks, and SQLite compaction) require{' '}
                <strong className={isLight ? 'text-slate-900' : 'text-white'}>{browser?.name}</strong> to close cleanly so nothing is corrupted.
              </p>
              <div className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${borderCls} ${isLight ? 'bg-slate-50' : 'bg-white/[0.03]'}`}>
                <p className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  Safe Graceful Close Protocol
                </p>
                <p className={mutedCls}>
                  Sends a normal window-close signal first (never force-kills silently). Cookies, passwords, bookmarks, and open tabs remain untouched.
                </p>
              </div>
            </>
          )}

          {(isBusy || step === 'done') && (
            <ol className="space-y-2.5 text-xs">
              {steps.map((s, idx) => {
                const done = activeIdx > idx;
                const current = activeIdx === idx;
                return (
                  <li key={s.id} className="flex items-center gap-2.5">
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    ) : current ? (
                      <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
                    ) : (
                      <span className={`h-4 w-4 rounded-full border shrink-0 ${borderCls}`} />
                    )}
                    <span className={done || current ? '' : mutedCls}>{s.label}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {step === 'done' && summaryText && (
            <p className={`rounded-xl border px-3.5 py-2.5 text-xs ${borderCls} text-emerald-500`}>
              {summaryText}
            </p>
          )}

          {(step === 'stuck' || step === 'error') && (
            <div className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${isLight ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-amber-400/35 bg-amber-500/10 text-amber-200'}`}>
              <p className="inline-flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {step === 'stuck' ? `${remainingCount || 1} process(es) did not exit yet` : 'Could not complete step'}
              </p>
              <p>{errorMessage || 'Save any unsaved forms/dialogs inside the browser and try again.'}</p>
            </div>
          )}
        </div>

        <div className={`flex flex-wrap items-center justify-end gap-2 border-t px-6 py-4 ${borderCls}`}>
          {step === 'confirm' && (
            <>
              <button
                type="button"
                onClick={onCancel}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border ${borderCls}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onApplyLiveSafeOnly}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border ${isLight ? 'border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200' : 'border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/10'}`}
              >
                Apply Live-Safe Only
              </button>
              <button
                type="button"
                onClick={onGracefulOptimizeRelaunch}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Close, Optimize &amp; Relaunch
              </button>
            </>
          )}

          {step === 'stuck' && (
            <>
              <button
                type="button"
                onClick={onCancel}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border ${borderCls}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onGracefulOptimizeRelaunch}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border ${borderCls}`}
              >
                Retry Graceful Close
              </button>
              <button
                type="button"
                onClick={onForceCloseRemaining}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-500"
              >
                Force Close Remaining &amp; Continue
              </button>
            </>
          )}

          {isBusy && (
            <div className="flex w-full items-center justify-between gap-3">
              <span className={`text-[11px] ${mutedCls}`}>
                Taking too long? You can safely abort and return to the app.
              </span>
              <button
                type="button"
                onClick={onCancel}
                className={`shrink-0 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${isLight ? 'border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200' : 'border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/10'}`}
              >
                Cancel &amp; Return to App
              </button>
            </div>
          )}

          {(step === 'done' || step === 'error') && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
