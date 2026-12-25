import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X,
  RotateCcw,
  Loader2,
  GitCompareArrows,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

function formatStateValue(kind, state) {
  if (!state || typeof state !== 'object') return '—';
  switch (kind) {
    case 'debloat_tweak': {
      const base = state.isApplied ? 'Applied (Debloated)' : 'Windows Default';
      if (state.ntfsDisableLastAccessUpdate !== undefined) {
        const hexLa = `0x${(Number(state.ntfsDisableLastAccessUpdate) >>> 0).toString(16)}`;
        return `${base} (8.3=${state.ntfsDisable8dot3NameCreation ?? '?'}, LastAccess=${hexLa})`;
      }
      return base;
    }
    case 'service_mode':
      return `${state.startType || 'Unknown'}${state.status ? ` (${state.status})` : ''}`;
    case 'gaming_ultra':
      return state.active ? 'Engaged (Max Performance)' : 'Balanced / Standby';
    case 'dns_adapter':
      if (state.isDhcp) return 'Automatic (DHCP)';
      return `${Array.isArray(state.ipv4) && state.ipv4.length > 0 ? state.ipv4.join(', ') : 'Custom'}${state.dohTemplate ? ' + DoH' : ''}`;
    case 'startup_item':
      return state.exists ? `Enabled (${state.command || state.path || 'Run Key'})` : 'Delayed / Removed';
    case 'power_plan':
      return state.name || state.guid || 'Balanced';
    default: {
      const entries = Object.entries(state).slice(0, 3);
      if (entries.length === 0) return '—';
      return entries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ');
    }
  }
}

export default function SnapshotDiffModal({
  isOpen,
  onClose,
  ledgerEntries = null,
  onRevertEntry = null,
  revertingId = null,
  onRefresh = null
}) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const dialogRef = useRef(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'modified' | 'reverted'
  const [fetchedEntries, setFetchedEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [localRevertingId, setLocalRevertingId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const entries = useMemo(() => {
    if (Array.isArray(ledgerEntries) && ledgerEntries.length > 0) return ledgerEntries;
    if (Array.isArray(ledgerEntries) && fetchedEntries.length === 0) return ledgerEntries;
    return fetchedEntries;
  }, [ledgerEntries, fetchedEntries]);

  const loadLedger = useCallback(async () => {
    if (typeof window.electronAPI?.getSuiteConfigLedger !== 'function') return;
    setIsLoading(true);
    try {
      const data = await window.electronAPI.getSuiteConfigLedger();
      if (data && Array.isArray(data.entries)) {
        setFetchedEntries(data.entries);
      }
    } catch {
      // Graceful degradation when IPC is unavailable
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    if (!Array.isArray(ledgerEntries)) {
      loadLedger();
    }
  }, [isOpen, ledgerEntries, loadLedger]);

  // Native <dialog> open/close lifecycle with Escape & backdrop light-dismiss fallback
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      dialog.returnValue = '';
      if (isOpen) onClose?.();
    };
    const handleCancel = (e) => {
      e.preventDefault();
      dialog.close();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    let cleanupBackdrop = null;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e) => { pressedOutside = isOutside(e); };
      const onPointerUp = (e) => {
        if (pressedOutside && isOutside(e) && dialog.open) dialog.close();
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupBackdrop = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      cleanupBackdrop?.();
    };
  }, [isOpen, onClose]);

  const counts = useMemo(() => {
    let modified = 0;
    let reverted = 0;
    for (const e of entries) {
      if (e.status === 'reverted') reverted += 1;
      else modified += 1;
    }
    return { total: entries.length, modified, reverted };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (filter === 'modified') return entries.filter((e) => e.status !== 'reverted');
    if (filter === 'reverted') return entries.filter((e) => e.status === 'reverted');
    return entries;
  }, [entries, filter]);

  const handleUndoRow = async (entry) => {
    if (!entry || revertingId || localRevertingId) return;
    setFeedback(null);
    if (onRevertEntry) {
      await onRevertEntry(entry);
      return;
    }
    setLocalRevertingId(entry.id);
    try {
      const res = await window.electronAPI?.revertLedgerEntry?.(entry.id);
      if (res?.success) {
        setFeedback({ type: 'success', text: `Restored "${entry.label}" to original baseline.` });
        await loadLedger();
        onRefresh?.();
      } else {
        setFeedback({ type: 'error', text: res?.error || `Could not revert "${entry.label}".` });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Unexpected error during rollback.' });
    } finally {
      setLocalRevertingId(null);
    }
  };

  const activeBusyId = revertingId || localRevertingId;
  const baselinePct = counts.total > 0 ? Math.round((counts.reverted / counts.total) * 100) : 100;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="snapshot-diff-title"
      className="sn-modal-dialog chrono-popover rounded-2xl w-[min(64rem,calc(100vw-2rem))] max-h-[min(48rem,calc(100vh-3rem))] border-t-2 border-t-[var(--th-accent)] p-0 overflow-hidden shadow-2xl m-auto"
      style={{
        backgroundColor: 'var(--surface-card)',
        color: 'var(--text-primary)'
      }}
    >
      <div className="flex flex-col max-h-[min(48rem,calc(100vh-3rem))] font-sans">
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-slate-200 bg-slate-50/80' : 'border-white/[0.08] bg-black/30'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--th-accent) 16%, transparent)',
                borderColor: 'color-mix(in srgb, var(--th-accent) 45%, transparent)',
                color: 'var(--th-accent)'
              }}
            >
              <GitCompareArrows className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="snapshot-diff-title" className="text-sm font-extrabold uppercase tracking-wider truncate">
                Before vs. Current Snapshot Diff
              </h2>
              <p className="text-[11.5px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                Side-by-side comparison of every ledger-tracked change against its captured pre-suite baseline.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (onRefresh ? onRefresh() : loadLedger())}
              disabled={isLoading}
              aria-label="Refresh snapshot diff"
              className="p-2 rounded-lg chrono-btn-subtle cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                if (dialogRef.current?.open) dialogRef.current.close();
                else onClose?.();
              }}
              aria-label="Close Snapshot Diff"
              className={`p-2 rounded-lg transition cursor-pointer ${
                isLight ? 'hover:bg-slate-200 text-slate-600' : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary & Filter Strip */}
        <div
          className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-slate-200 bg-white/70' : 'border-white/[0.06] bg-black/15'
          }`}
        >
          <div className="flex items-center gap-2 font-mono text-[11px]">
            {[
              { id: 'all', label: `All (${counts.total})` },
              { id: 'modified', label: `Modified (${counts.modified})` },
              { id: 'reverted', label: `At Baseline (${counts.reverted})` }
            ].map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer border ${
                    active
                      ? 'sn-tone-info'
                      : isLight
                        ? 'border-slate-200 text-slate-600 hover:bg-slate-100'
                        : 'border-white/10 text-slate-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 min-w-[14rem]">
            <span className="text-[10.5px] font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
              Baseline Match: <strong>{baselinePct}%</strong>
            </span>
            <div className="sn-track flex-1 h-2 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${baselinePct}%`,
                  backgroundColor: baselinePct === 100 ? '#10b981' : 'var(--th-accent)'
                }}
              />
            </div>
          </div>
        </div>

        {/* Inline Feedback */}
        {feedback && (
          <div
            role="status"
            className={`mx-5 mt-3 px-3.5 py-2 rounded-xl border text-xs font-mono flex items-center gap-2 shrink-0 ${
              feedback.type === 'success' ? 'sn-tone-success' : 'sn-tone-danger'
            }`}
          >
            {feedback.type === 'success'
              ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Diff Table */}
        <div className="flex-1 overflow-auto p-5">
          {filteredEntries.length === 0 ? (
            <div className="chrono-well rounded-2xl p-8 text-center space-y-2">
              <ShieldCheck className="w-7 h-7 mx-auto opacity-70" style={{ color: 'var(--th-accent)' }} aria-hidden="true" />
              <div className="text-xs font-bold">
                {entries.length === 0
                  ? 'No ledger-tracked changes recorded yet.'
                  : 'No entries match the current filter.'}
              </div>
              <p className="text-[11.5px] max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
                Changes to power plans, DNS, DoH, startup delays, Windows services, and debloater tweaks are captured here automatically with their original baseline.
              </p>
            </div>
          ) : (
            <div className="rounded-xl overflow-auto border" style={{ borderColor: 'var(--border-subtle)' }}>
              <table className="w-full text-left border-collapse text-xs">
                <caption className="sr-only">Side-by-side before and current configuration diff</caption>
                <thead
                  className={`sticky top-0 z-10 text-[10px] font-mono uppercase tracking-wider border-b ${
                    isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-[#0b0f17] text-slate-400 border-white/10'
                  }`}
                >
                  <tr>
                    <th scope="col" className="px-4 py-3 font-bold">Setting / Target</th>
                    <th scope="col" className="px-4 py-3 font-bold">Before (Original)</th>
                    <th scope="col" className="px-4 py-3 font-bold">Current State</th>
                    <th scope="col" className="px-4 py-3 font-bold">Status</th>
                    <th scope="col" className="px-4 py-3 font-bold text-right">Undo</th>
                  </tr>
                </thead>
                <tbody className={isLight ? 'divide-y divide-slate-200/80' : 'divide-y divide-white/[0.06]'}>
                  {filteredEntries.map((entry) => {
                    const isModified = entry.status !== 'reverted';
                    const isBusy = activeBusyId === entry.id;
                    const toneClass = !isModified
                      ? 'sn-tone-success'
                      : entry.reversible
                        ? 'sn-tone-warn'
                        : 'sn-tone-neutral';
                    return (
                      <tr
                        key={entry.id}
                        className={isLight ? 'hover:bg-slate-50 transition' : 'hover:bg-white/[0.025] transition'}
                      >
                        <th scope="row" className="px-4 py-3 font-bold align-top">
                          <div className="text-xs font-bold">{entry.label}</div>
                          <div className="text-[10px] font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {entry.category || entry.kind}
                            {entry.updatedAt ? ` · ${new Date(entry.updatedAt).toLocaleString()}` : ''}
                          </div>
                        </th>
                        <td className="px-4 py-3 font-mono text-[11px] align-top">
                          <span className="inline-block px-2 py-0.5 rounded sn-tone-success border">
                            {formatStateValue(entry.kind, entry.originalState)}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] align-top">
                          <span className={`inline-block px-2 py-0.5 rounded border ${isModified ? 'sn-tone-info' : 'sn-tone-neutral'}`}>
                            {formatStateValue(entry.kind, entry.currentState)}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span className={`inline-block text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${toneClass}`}>
                            {!isModified ? 'AT BASELINE' : entry.reversible ? 'MODIFIED' : 'MANUAL'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          {isModified && entry.reversible ? (
                            <button
                              type="button"
                              aria-label={`Undo ${entry.label}`}
                              disabled={Boolean(activeBusyId)}
                              onClick={() => handleUndoRow(entry)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg chrono-btn-subtle text-[11px] font-mono font-bold cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                              <span>Undo</span>
                            </button>
                          ) : (
                            <span className="text-[10.5px] font-mono" style={{ color: 'var(--text-muted)' }}>
                              {!isModified ? 'Reverted' : 'Manual'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3 border-t flex items-center justify-between gap-3 text-[11px] font-mono shrink-0 ${
            isLight ? 'border-slate-200 bg-slate-50/80 text-slate-600' : 'border-white/[0.08] bg-black/25 text-slate-400'
          }`}
        >
          <span>Press <kbd className="px-1.5 py-0.5 rounded border border-current/20">Esc</kbd> to close</span>
          <button
            type="button"
            onClick={() => {
              if (dialogRef.current?.open) dialogRef.current.close();
              else onClose?.();
            }}
            className="px-3.5 py-1.5 rounded-lg chrono-btn-subtle font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
