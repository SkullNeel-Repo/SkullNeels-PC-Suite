import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  AlertTriangle,
  Lock,
  ShieldAlert,
  Info,
  X,
  Check,
  ShieldCheck,
  FileWarning,
  Loader2,
  Lightbulb,
  HelpCircle,
  Clock,
  Minimize2
} from 'lucide-react';
import Icon3D from './Icon3D';
import ActionStageHost from './ActionStageHost';
import { useActionModal } from '../context/ActionModalContext';

const STATUS_STYLES = {
  RUNNING: {
    badge: 'bg-[#ff5500]/20 text-[#ff8844] border-[#ff5500]/60',
    border: 'border-[#ff5500]/50 shadow-[0_0_14px_rgba(255,85,0,0.16)]',
    icon: Loader2,
    iconClass: 'text-[#ff661a] animate-spin'
  },
  QUEUED: {
    badge: 'bg-slate-900 text-slate-400 border-white/10',
    border: 'border-white/[0.06] opacity-70',
    icon: Clock,
    iconClass: 'text-slate-500'
  },
  CLEANED: {
    badge: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
    border: 'border-emerald-500/35',
    icon: CheckCircle2,
    iconClass: 'text-emerald-400'
  },
  COMPLETED: {
    badge: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
    border: 'border-emerald-500/35',
    icon: CheckCircle2,
    iconClass: 'text-emerald-400'
  },
  APPLIED: {
    badge: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
    border: 'border-emerald-500/35',
    icon: CheckCircle2,
    iconClass: 'text-emerald-400'
  },
  REVERTED: {
    badge: 'bg-cyan-950/80 text-cyan-300 border-cyan-500/50',
    border: 'border-cyan-500/35',
    icon: Info,
    iconClass: 'text-cyan-400'
  },
  BLOCKED: {
    badge: 'bg-rose-950/80 text-rose-300 border-rose-500/55',
    border: 'border-rose-500/45',
    icon: ShieldAlert,
    iconClass: 'text-rose-400'
  },
  'RE-ENABLED': {
    badge: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
    border: 'border-emerald-500/35',
    icon: ShieldCheck,
    iconClass: 'text-emerald-400'
  },
  TRUSTED: {
    badge: 'bg-cyan-950/80 text-cyan-300 border-cyan-500/50',
    border: 'border-cyan-500/35',
    icon: CheckCircle2,
    iconClass: 'text-cyan-400'
  },
  PARTIAL: {
    badge: 'bg-amber-950/80 text-amber-300 border-amber-500/50',
    border: 'border-amber-500/40',
    icon: AlertTriangle,
    iconClass: 'text-amber-400'
  },
  'IN USE / LOCKED': {
    badge: 'bg-orange-950/80 text-orange-300 border-orange-500/50',
    border: 'border-orange-500/40',
    icon: Lock,
    iconClass: 'text-orange-400'
  },
  'ALREADY CLEAN': {
    badge: 'bg-slate-900 text-cyan-300 border-cyan-500/35',
    border: 'border-white/10',
    icon: Info,
    iconClass: 'text-cyan-400'
  },
  SKIPPED: {
    badge: 'bg-slate-900 text-slate-300 border-white/15',
    border: 'border-white/10',
    icon: Info,
    iconClass: 'text-slate-400'
  },
  'ADMIN REQUIRED': {
    badge: 'bg-rose-950/80 text-rose-300 border-rose-500/55',
    border: 'border-rose-500/45',
    icon: ShieldAlert,
    iconClass: 'text-rose-400'
  },
  FAILED: {
    badge: 'bg-rose-950/80 text-rose-300 border-rose-500/55',
    border: 'border-rose-500/45',
    icon: AlertTriangle,
    iconClass: 'text-rose-400'
  }
};

export default function ActionExecutionModal() {
  const ctx = useActionModal();
  const dialogRef = useRef(null);
  const isRunningRef = useRef(false);
  const prevPhaseRef = useRef('idle');
  const [isMinimized, setIsMinimized] = useState(false);
  const modalState = ctx?.modalState;
  const closeModal = ctx?.closeModal;
  const isOpen = Boolean(modalState?.isOpen);
  const phase = modalState?.phase;
  isRunningRef.current = isOpen && phase === 'running';

  useEffect(() => {
    if (!isOpen) {
      setIsMinimized(false);
      window.electronAPI?.hideProgressWidget?.();
    }
  }, [isOpen]);

  useEffect(() => {
    const unsub = window.electronAPI?.onProgressWidgetRestore?.(() => {
      setIsMinimized(false);
    });
    return () => { unsub?.(); };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !isMinimized) {
      if (!dialog.open) {
        try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
      }
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [isOpen, isMinimized]);

  useEffect(() => {
    if (!isOpen) {
      prevPhaseRef.current = 'idle';
      return;
    }
    const items = Array.isArray(modalState?.items) ? modalState.items : [];
    const total = Number(modalState?.totalCount) || items.length;
    const completed = items.filter((i) => i.state === 'done').length;
    const failed = items.filter((i) => i.actionStatus === 'FAILED' || i.actionStatus === 'ADMIN REQUIRED').length;
    const runningItem = items.find((i) => i.state === 'running');
    const queuedItems = items.filter((i) => i.state === 'queued' || (!i.state && i.state !== 'done' && i.state !== 'running'));
    const progressPct = total > 0 ? Math.round((completed / total) * 100) : (phase === 'running' ? 25 : 100);

    if (prevPhaseRef.current === 'running' && phase !== 'running') {
      if (isMinimized) {
        if (failed > 0) {
          // Any failure: restore main app window + re-open modal so user sees exact failures
          window.electronAPI?.restoreProgressWidget?.();
          setIsMinimized(false);
        } else {
          // Zero failures: close & clear floating widget and dismiss cleanly
          window.electronAPI?.hideProgressWidget?.();
          setIsMinimized(false);
          closeModal?.();
        }
      } else {
        window.electronAPI?.hideProgressWidget?.();
      }
    } else if (phase === 'running' && isMinimized) {
      window.electronAPI?.updateProgressWidget?.({
        active: true,
        minimized: true,
        title: String(modalState?.title || 'Updating...'),
        currentName: String(runningItem?.name || modalState?.liveNote || 'Working...'),
        total,
        completed,
        failed,
        queuedCount: queuedItems.length,
        progressPct,
        nextItems: queuedItems.slice(0, 3).map((q) => String(q.name || '')).filter(Boolean)
      });
    } else if (!isMinimized) {
      window.electronAPI?.hideProgressWidget?.();
    }
    prevPhaseRef.current = phase;
  }, [isOpen, phase, isMinimized, modalState, closeModal]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleCancel = (e) => {
      if (isRunningRef.current) e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      if (!isRunningRef.current && isOpen && !isMinimized) closeModal?.();
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [isOpen, isMinimized, closeModal]);

  if (!ctx) return null;

  const { cancelRunningAction, toasts = [], dismissToast, isAdmin, onRestartAdmin } = ctx;
  const {
    title,
    subtitle,
    iconName = 'general',
    mode = 'actions',
    items = [],
    totalCount = 0,
    liveNote = '',
    footerNote = '',
    startedAt = '',
    completedAt = '',
    freedFormatted = '0 B',
    deletedCount = 0,
    lockedCount = 0,
    lockedSizeFormatted = '0 B'
  } = modalState;

  const toastHost = toasts.length > 0 ? (
    <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 w-full max-w-sm pointer-events-none font-sans">
      {toasts.map((t) => {
        const isErr = t.type === 'error';
        const isWarn = t.type === 'warning';
        const borderCls = isErr
          ? 'border-rose-500/60 bg-rose-950/90'
          : isWarn
            ? 'border-amber-500/55 bg-amber-950/90'
            : t.type === 'info'
              ? 'border-cyan-500/50 bg-[#0c1420]/95'
              : 'border-emerald-500/55 bg-[#0a1915]/95';
        const IconComp = isErr ? AlertTriangle : isWarn ? ShieldAlert : t.type === 'info' ? Info : CheckCircle2;
        const iconCls = isErr ? 'text-rose-400' : isWarn ? 'text-amber-400' : t.type === 'info' ? 'text-cyan-400' : 'text-emerald-400';

        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto rounded-xl border p-3 shadow-[0_14px_36px_rgba(0,0,0,0.85)] backdrop-blur-xl flex items-start gap-2.5 ${borderCls}`}
          >
            <IconComp className={`w-4 h-4 shrink-0 mt-0.5 ${iconCls}`} />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-white truncate">{t.title}</span>
                {t.statusLabel && (
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/45 border border-white/10 text-slate-200 uppercase shrink-0">
                    {t.statusLabel}
                  </span>
                )}
              </div>
              {t.message && (
                <p className="text-[11px] text-slate-200/90 leading-snug">{t.message}</p>
              )}
              {t.requiresAdmin && !isAdmin && onRestartAdmin && (
                <button
                  type="button"
                  onClick={() => { dismissToast(t.id); onRestartAdmin(); }}
                  className="mt-1 inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/50 text-amber-200 text-[10px] font-mono font-bold cursor-pointer"
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>ELEVATE ADMIN</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss confirmation"
              className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  ) : null;

  if (!isOpen || isMinimized) return toastHost;

  const isRunning = phase === 'running';
  const doneCount = items.filter(i => i.state === 'done').length;
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : (isRunning ? 25 : 100);
  const totalFreedBytes = items.reduce((sum, i) => sum + (Number(i.freedSize) || 0), 0);

  const succeededCount = items.filter(i =>
    ['CLEANED', 'COMPLETED', 'APPLIED', 'REVERTED', 'BLOCKED', 'RE-ENABLED', 'TRUSTED'].includes(i.actionStatus)
  ).length;
  const adminBlockedCount = items.filter(i => i.actionStatus === 'ADMIN REQUIRED').length;
  const failedCount = items.filter(i => i.actionStatus === 'FAILED').length;
  const lockedItemsCount = items.filter(i =>
    ['IN USE / LOCKED', 'PARTIAL'].includes(i.actionStatus)
  ).length;
  const hasAdminRequired = adminBlockedCount > 0;
  const hasLocked = lockedCount > 0 || lockedItemsCount > 0;
  const hasFailed = failedCount > 0;

  let overallLabel = 'IN PROGRESS';
  let overallBadgeClass = 'bg-[#ff5500]/15 text-[#ff7029] border-[#ff5500]/50';
  if (!isRunning) {
    if (mode === 'clean') {
      if (deletedCount > 0 && !hasLocked && !hasAdminRequired && !hasFailed) {
        overallLabel = 'ALL CLEANED';
        overallBadgeClass = 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50';
      } else if (deletedCount > 0) {
        overallLabel = 'PARTIAL CLEANUP';
        overallBadgeClass = 'bg-amber-950/80 text-amber-300 border-amber-500/50';
      } else if (hasAdminRequired) {
        overallLabel = 'ELEVATION NEEDED';
        overallBadgeClass = 'bg-rose-950/80 text-rose-300 border-rose-500/50';
      } else if (hasFailed) {
        overallLabel = 'ACTION FAILED';
        overallBadgeClass = 'bg-rose-950/80 text-rose-300 border-rose-500/50';
      } else if (hasLocked) {
        overallLabel = 'FILES IN USE';
        overallBadgeClass = 'bg-orange-950/80 text-orange-300 border-orange-500/50';
      } else {
        overallLabel = 'ALREADY CLEAN';
        overallBadgeClass = 'bg-slate-900 text-cyan-300 border-cyan-500/40';
      }
    } else {
      if (succeededCount === items.length && items.length > 0) {
        overallLabel = 'ALL COMPLETED';
        overallBadgeClass = 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50';
      } else if (succeededCount > 0) {
        overallLabel = 'PARTIAL COMPLETION';
        overallBadgeClass = 'bg-amber-950/80 text-amber-300 border-amber-500/50';
      } else if (hasAdminRequired) {
        overallLabel = 'ELEVATION NEEDED';
        overallBadgeClass = 'bg-rose-950/80 text-rose-300 border-rose-500/50';
      } else if (hasFailed) {
        overallLabel = 'ACTION FAILED';
        overallBadgeClass = 'bg-rose-950/80 text-rose-300 border-rose-500/50';
      } else {
        overallLabel = 'COMPLETED';
        overallBadgeClass = 'bg-slate-900 text-cyan-300 border-cyan-500/40';
      }
    }
  }

  const content = (
    <>
      {toastHost}
      <dialog
        ref={dialogRef}
        closedby={isRunning ? 'none' : 'any'}
        aria-label={title}
        className="sn-modal-dialog chrono-plate rounded-2xl max-w-3xl w-[min(48rem,calc(100vw-2rem))] p-0 text-slate-100 shadow-[0_28px_80px_rgba(0,0,0,0.98)] border-t-2 border-t-[#ff5500] overflow-hidden font-sans max-h-[88vh] m-auto"
      >
      <div className="flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between bg-black/45 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <Icon3D name={iconName} size={32} active />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-white tracking-wider uppercase truncate">
                  {title}
                </h3>
                <span className={`chrono-badge border font-mono ${overallBadgeClass}`}>
                  {isRunning ? `RUNNING ${doneCount}/${totalCount}` : overallLabel}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">
                {subtitle || `${items.length} action(s)`} • {isRunning ? `Started at ${startedAt}` : `Completed at ${completedAt || startedAt}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isRunning && (
              <button
                type="button"
                onClick={() => setIsMinimized(true)}
                data-testid="action-modal-minimize-widget"
                className="p-1.5 rounded-lg text-slate-300 hover:text-cyan-300 hover:bg-cyan-500/15 transition cursor-pointer shrink-0"
                aria-label="Minimize to floating widget"
                title="Minimize to small floating widget (stays visible in app or system tray)"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={closeModal}
              disabled={isRunning}
              className={`p-1.5 rounded-lg transition shrink-0 ${
                isRunning
                  ? 'text-slate-600 cursor-not-allowed'
                  : 'text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer'
              }`}
              aria-label="Close popup"
              title={isRunning ? 'Operation in progress...' : 'Close window'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Progress Strip (Highlighted while running; summary strip once done) */}
        <div className="px-5 py-3.5 bg-black/30 border-b border-white/[0.06] space-y-3 shrink-0 font-mono">
          <ActionStageHost
            active={isRunning}
            iconName={iconName}
            title={title}
            mode={mode}
            items={items}
            progressPct={progressPct}
            metricValue={mode === 'clean' ? (totalFreedBytes > 0 ? totalFreedBytes / (1024 * 1024) : deletedCount) : progressPct}
            metricUnit={mode === 'clean' ? (totalFreedBytes > 0 ? 'MB' : 'items') : '%'}
            metricLabel={mode === 'clean' ? (totalFreedBytes > 0 ? 'Reclaimed' : 'Items') : 'Progress'}
            metricDecimals={mode === 'clean' && totalFreedBytes > 0 ? 1 : 0}
            statusLabel={liveNote || (isRunning ? 'Executing...' : 'Finalized')}
            compact
          />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center space-x-2 text-slate-200 min-w-0">
                {isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff661a] shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
                <span className="truncate">{liveNote || (isRunning ? 'Executing tasks...' : 'Execution finished.')}</span>
              </div>
              <span className="text-[#ff7029] font-extrabold shrink-0 pl-2">
                {progressPct}%
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-black/75 border border-white/[0.08] overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isRunning
                    ? 'bg-gradient-to-r from-[#ff5500] to-[#ff8533]'
                    : (hasFailed || hasAdminRequired) && succeededCount === 0 && deletedCount === 0
                      ? 'bg-rose-500'
                      : (hasLocked || hasAdminRequired || hasFailed)
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.max(isRunning ? 8 : 100, progressPct)}%` }}
              />
            </div>
          </div>

          {!isRunning && (
            mode === 'clean' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">Space Reclaimed</div>
                  <div className={`text-sm font-extrabold mt-0.5 ${deletedCount > 0 ? 'text-emerald-400' : 'text-slate-200'}`}>
                    {freedFormatted}
                  </div>
                </div>
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">Files Removed</div>
                  <div className="text-sm font-extrabold text-white mt-0.5">
                    {deletedCount.toLocaleString()}
                  </div>
                </div>
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">In Use / Protected</div>
                  <div className={`text-sm font-extrabold mt-0.5 ${lockedCount > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
                    {lockedCount.toLocaleString()} <span className="text-[11px] font-normal">({lockedSizeFormatted})</span>
                  </div>
                </div>
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">Targets Actioned</div>
                  <div className="text-sm font-extrabold text-[#ff7029] mt-0.5">
                    {items.length}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">Succeeded</div>
                  <div className={`text-sm font-extrabold mt-0.5 ${succeededCount > 0 ? 'text-emerald-400' : 'text-slate-300'}`}>
                    {succeededCount} / {items.length}
                  </div>
                </div>
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">Errors / Failed</div>
                  <div className={`text-sm font-extrabold mt-0.5 ${failedCount > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                    {failedCount}
                  </div>
                </div>
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">Admin Required</div>
                  <div className={`text-sm font-extrabold mt-0.5 ${adminBlockedCount > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
                    {adminBlockedCount}
                  </div>
                </div>
                <div className="chrono-well p-2.5 rounded-xl">
                  <div className="text-[10px] text-slate-400 uppercase">Actions Processed</div>
                  <div className="text-sm font-extrabold text-[#ff7029] mt-0.5">
                    {items.length}
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        {/* Live Action Cards + Details / Reasoning / Solution */}
        <div className="px-5 py-4 overflow-y-auto space-y-2.5 flex-1 min-h-0">
          {items.map((item, idx) => {
            const label = item.actionStatus || 'COMPLETED';
            const style = STATUS_STYLES[label] || STATUS_STYLES.COMPLETED;
            const StatusIcon = style.icon;
            const isIssue = ['PARTIAL', 'IN USE / LOCKED', 'ADMIN REQUIRED', 'FAILED'].includes(label);
            const hasRemainingLock = (item.lockedCount || 0) > 0;

            return (
              <div
                key={item.id || idx}
                className={`chrono-well rounded-xl p-3.5 border transition-all space-y-2 ${style.border}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <StatusIcon className={`w-4 h-4 shrink-0 ${style.iconClass}`} />
                    <span className="font-bold text-xs text-white tracking-wide truncate">
                      {item.name}
                    </span>
                    <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border uppercase ${style.badge}`}>
                      {label}
                    </span>
                  </div>

                  {item.state === 'done' && mode === 'clean' ? (
                    <div className="flex items-center space-x-3 text-[11px] font-mono shrink-0">
                      <span className="text-emerald-400 font-bold">
                        -{item.freedSizeFormatted || '0 B'} ({(item.deletedCount || 0).toLocaleString()} deleted)
                      </span>
                      {hasRemainingLock && (
                        <span className="text-amber-300 font-semibold">
                          {item.lockedCount.toLocaleString()} locked ({item.lockedSizeFormatted || '0 B'})
                        </span>
                      )}
                    </div>
                  ) : item.detailBadge ? (
                    <span className="text-[10px] font-mono text-slate-400 bg-black/55 px-2 py-0.5 rounded border border-white/10 shrink-0 max-w-[260px] truncate">
                      {item.detailBadge}
                    </span>
                  ) : null}
                </div>

                {/* Action Result Message */}
                <p className="text-xs text-slate-200 leading-relaxed pl-6">
                  {item.message}
                </p>

                {/* Locked Sample Handles */}
                {Array.isArray(item.sampleLocked) && item.sampleLocked.length > 0 && (
                  <div className="pl-6 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-amber-300/90">
                    <FileWarning className="w-3 h-3 shrink-0 text-amber-400" />
                    <span>Held open by active process/service:</span>
                    {item.sampleLocked.map((fname, fIdx) => (
                      <span
                        key={`${item.id}-lock-${fIdx}`}
                        className="px-1.5 py-0.5 rounded bg-black/60 border border-amber-500/25 text-amber-200 truncate max-w-[240px]"
                      >
                        {fname}
                      </span>
                    ))}
                  </div>
                )}

                {/* Reasoning & Recommended Solution (Always detailed after step completion) */}
                {item.state === 'done' && (
                  <div className={`ml-6 rounded-lg p-2.5 border text-[11px] space-y-1.5 ${
                    isIssue
                      ? 'bg-black/45 border-amber-500/25'
                      : 'bg-black/30 border-white/[0.06]'
                  }`}>
                    {item.reasoning && (
                      <div className="flex items-start space-x-2 text-slate-300">
                        <HelpCircle className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isIssue ? 'text-amber-400' : 'text-cyan-400'}`} />
                        <div>
                          <span className="font-mono font-bold uppercase text-[10px] text-slate-400 mr-1.5">
                            Reason:
                          </span>
                          <span>{item.reasoning}</span>
                        </div>
                      </div>
                    )}
                    {item.solution && (
                      <div className="flex items-start space-x-2 text-slate-200">
                        <Lightbulb className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isIssue ? 'text-[#ff7029]' : 'text-emerald-400'}`} />
                        <div>
                          <span className="font-mono font-bold uppercase text-[10px] text-[#ff7029] mr-1.5">
                            Solution:
                          </span>
                          <span>{item.solution}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-black/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-400 leading-snug">
            {isRunning
              ? 'Executing system action(s)... Please wait until completion before closing.'
              : (footerNote || (hasAdminRequired && !isAdmin
                  ? 'One or more steps require Administrator privileges. Click ELEVATE ADMIN to restart elevated.'
                  : hasLocked
                    ? 'Active file handles cannot be unlinked while open in running software or Windows services.'
                    : 'All actioned tasks completed with full verification details above.'))}
          </div>

          <div className="flex items-center space-x-2.5 shrink-0">
            {isRunning && (
              <button
                type="button"
                onClick={cancelRunningAction}
                className="px-3.5 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/45 text-rose-200 text-xs font-mono font-bold uppercase tracking-wider flex items-center space-x-1.5 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>CANCEL</span>
              </button>
            )}
            {!isRunning && hasAdminRequired && !isAdmin && onRestartAdmin && (
              <button
                type="button"
                onClick={onRestartAdmin}
                className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-300 text-xs font-mono font-bold uppercase tracking-wider flex items-center space-x-1.5 transition cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>ELEVATE ADMIN</span>
              </button>
            )}
            <button
              type="button"
              onClick={closeModal}
              disabled={isRunning}
              className={`px-5 py-2 rounded-xl text-xs font-mono font-extrabold uppercase tracking-wider flex items-center space-x-1.5 transition ${
                isRunning
                  ? 'bg-white/5 border border-white/10 text-slate-500 cursor-not-allowed'
                  : 'chrono-btn cursor-pointer'
              }`}
            >
              {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{isRunning ? 'ACTIONING...' : 'CONFIRM & CLOSE'}</span>
            </button>
          </div>
        </div>
      </div>
      </dialog>
    </>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
