import React, { createContext, useContext, useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { resolveActionDiagnostics } from '../utils/actionDiagnostics';
import { formatBytes, nowTimestamp } from '../utils/actionHelpers';

const ActionModalContext = createContext(null);

export function useActionModal() {
  return useContext(ActionModalContext);
}

export function ActionModalProvider({ children, isAdmin, onRestartAdmin }) {
  const [modalState, setModalState] = useState({
    isOpen: false,
    phase: 'idle', // 'running' | 'completed'
    title: '',
    subtitle: '',
    iconName: 'general',
    mode: 'actions', // 'clean' | 'actions'
    items: [],
    currentIndex: -1,
    totalCount: 0,
    liveNote: '',
    footerNote: '',
    startedAt: '',
    completedAt: ''
  });

  const [lastCompletedReport, setLastCompletedReport] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [undoToast, setUndoToast] = useState(null);
  const [backgroundTasks, setBackgroundTasks] = useState({});
  const bgTasksRef = useRef(new Set());
  const runIdRef = useRef(0);
  const abortCtrlRef = useRef(null);
  const toastTimersRef = useRef(new Map());
  const undoToastTimerRef = useRef(null);

  const dismissUndoToast = useCallback(() => {
    if (undoToastTimerRef.current) {
      clearTimeout(undoToastTimerRef.current);
      undoToastTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  const showUndoToast = useCallback(({
    label = 'Last action completed',
    entryId = null,
    onUndo = null,
    durationMs = 6000
  } = {}) => {
    if (undoToastTimerRef.current) {
      clearTimeout(undoToastTimerRef.current);
      undoToastTimerRef.current = null;
    }
    const id = `undo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setUndoToast({ id, label, entryId, onUndo, isUndoing: false });
    if (durationMs > 0) {
      undoToastTimerRef.current = setTimeout(() => {
        undoToastTimerRef.current = null;
        setUndoToast((curr) => (curr?.id === id ? null : curr));
      }, durationMs);
    }
    return id;
  }, []);

  const handleExecuteUndoToast = useCallback(async () => {
    const active = undoToast;
    if (!active || active.isUndoing) return;
    if (undoToastTimerRef.current) {
      clearTimeout(undoToastTimerRef.current);
      undoToastTimerRef.current = null;
    }
    setUndoToast((curr) => (curr?.id === active.id ? { ...curr, isUndoing: true } : curr));
    try {
      if (typeof active.onUndo === 'function') {
        await active.onUndo();
      } else if (active.entryId && typeof window.electronAPI?.revertLedgerEntry === 'function') {
        await window.electronAPI.revertLedgerEntry(active.entryId);
      }
      setUndoToast(null);
    } catch {
      setUndoToast((curr) => (curr?.id === active.id ? { ...curr, isUndoing: false } : curr));
    }
  }, [undoToast]);

  useEffect(() => {
    if (!undoToast) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        dismissUndoToast();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoToast, dismissUndoToast]);

  const dismissToast = useCallback((id) => {
    const t = toastTimersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      toastTimersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(item => item.id !== id));
  }, []);

  const showToast = useCallback((toastOrTitle, legacyType = 'success') => {
    const opts = typeof toastOrTitle === 'string'
      ? { title: toastOrTitle, type: legacyType }
      : (toastOrTitle && typeof toastOrTitle === 'object' ? toastOrTitle : {});
    const {
      title,
      message = '',
      type = 'success', // 'success' | 'info' | 'warning' | 'error'
      statusLabel = '',
      requiresAdmin = false,
      durationMs
    } = opts;
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const autoMs = typeof durationMs === 'number'
      ? durationMs
      : (type === 'error' || requiresAdmin ? 7500 : 4500);
    setToasts(prev => [...prev.slice(-3), {
      id,
      title: title || 'Action Completed',
      message: String(message || ''),
      type,
      statusLabel,
      requiresAdmin: Boolean(requiresAdmin)
    }]);
    if (autoMs > 0) {
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts(prev => prev.filter(item => item.id !== id));
      }, autoMs);
      toastTimersRef.current.set(id, timer);
    }
    return id;
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      if (undoToastTimerRef.current) {
        clearTimeout(undoToastTimerRef.current);
        undoToastTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (modalState.phase === 'completed' && modalState.completedAt) {
      setLastCompletedReport(modalState);
    }
  }, [modalState]);

  /**
   * Immediately opens a live-progress & final-confirmation popup modal and runs `executor`.
   */
  const runActionModal = useCallback(async ({
    title,
    subtitle = '',
    iconName = 'general',
    mode = 'actions',
    steps = [],
    footerNote = '',
    executor
  }) => {
    const myRunId = ++runIdRef.current;
    const ctrl = new AbortController();
    abortCtrlRef.current = ctrl;
    const initialItems = steps.map((s, idx) => ({
      id: s.id || `step_${idx}`,
      name: s.name || `Step ${idx + 1}`,
      detailBadge: s.detailBadge || '',
      state: 'pending', // 'pending' | 'running' | 'done'
      actionStatus: 'QUEUED',
      message: s.pendingMessage || 'Waiting in queue...',
      reasoning: '',
      solution: '',
      freedSize: 0,
      freedSizeFormatted: '0 B',
      deletedCount: 0,
      lockedCount: 0,
      lockedSize: 0,
      lockedSizeFormatted: '0 B',
      sampleLocked: []
    }));

    setModalState({
      isOpen: true,
      phase: 'running',
      title,
      subtitle,
      iconName,
      mode,
      items: initialItems,
      currentIndex: initialItems.length > 0 ? 0 : -1,
      totalCount: initialItems.length,
      liveNote: initialItems[0]?.name ? `Starting: ${initialItems[0].name}...` : 'Executing...',
      footerNote,
      startedAt: nowTimestamp(),
      completedAt: ''
    });

    const startStep = (index, note) => {
      if (runIdRef.current !== myRunId) return;
      setModalState(prev => {
        const nextItems = prev.items.map((item, i) =>
          i === index
            ? { ...item, state: 'running', actionStatus: 'RUNNING', message: note || `Executing ${item.name}...` }
            : item
        );
        return {
          ...prev,
          currentIndex: index,
          liveNote: note || `Processing (${index + 1}/${prev.totalCount}): ${nextItems[index]?.name || ''}`,
          items: nextItems
        };
      });
    };

    const finishStep = (index, outcome = {}) => {
      if (runIdRef.current !== myRunId) return;
      setModalState(prev => {
        const target = prev.items[index] || { id: `step_${index}`, name: outcome.name || `Step ${index + 1}` };
        const diag = resolveActionDiagnostics({
          category: outcome.category || (mode === 'clean' ? 'general' : 'system'),
          name: outcome.name || target.name,
          success: outcome.success !== false,
          actionStatus: outcome.actionStatus,
          message: outcome.message,
          error: outcome.error,
          res: outcome.res,
          isAdmin,
          requiresAdmin: outcome.requiresAdmin,
          reverted: outcome.reverted
        });

        const nextItems = prev.items.map((item, i) =>
          i === index
            ? {
                ...item,
                name: outcome.name || item.name,
                detailBadge: outcome.detailBadge || item.detailBadge,
                state: 'done',
                ...diag
              }
            : item
        );
        return { ...prev, items: nextItems };
      });
    };

    const setNote = (note) => {
      if (runIdRef.current !== myRunId) return;
      setModalState(prev => ({ ...prev, liveNote: note }));
    };

    try {
      await executor({ startStep, finishStep, setNote, signal: ctrl.signal });
    } catch (unexpectedErr) {
      if (runIdRef.current === myRunId) {
        setModalState(prev => {
          const nextItems = prev.items.map((item) => {
            if (item.state === 'done') return item;
            const diag = resolveActionDiagnostics({
              category: mode === 'clean' ? 'general' : 'system',
              name: item.name,
              success: false,
              error: unexpectedErr?.message || 'Unexpected error during execution.',
              isAdmin
            });
            return { ...item, state: 'done', ...diag };
          });
          return { ...prev, items: nextItems };
        });
      }
    }

    if (runIdRef.current !== myRunId) return;

    const doneTime = nowTimestamp();
    setModalState(prev => {
      const finalizedItems = prev.items.map(item =>
        item.state === 'done'
          ? item
          : {
              ...item,
              state: 'done',
              ...resolveActionDiagnostics({
                category: mode === 'clean' ? 'general' : 'system',
                name: item.name,
                success: false,
                actionStatus: 'SKIPPED',
                message: 'Skipped before completion.',
                isAdmin
              })
            }
      );

      return {
        ...prev,
        phase: 'completed',
        items: finalizedItems,
        currentIndex: finalizedItems.length,
        liveNote: 'All operations finalized.',
        completedAt: doneTime
      };
    });
  }, [isAdmin]);

  const cancelRunningAction = useCallback(() => {
    if (modalState.phase !== 'running') return;
    runIdRef.current += 1;
    try { abortCtrlRef.current?.abort(); } catch {}
    try { window.electronAPI?.abortActiveClean?.(); } catch {}
    const doneTime = nowTimestamp();
    setModalState(prev => {
      const finalizedItems = prev.items.map(item =>
        item.state === 'done'
          ? item
          : {
              ...item,
              state: 'done',
              ...resolveActionDiagnostics({
                category: prev.mode === 'clean' ? 'general' : 'system',
                name: item.name,
                success: false,
                actionStatus: 'SKIPPED',
                message: 'Cancelled by user.',
                isAdmin
              })
            }
      );
      return {
        ...prev,
        phase: 'completed',
        items: finalizedItems,
        currentIndex: finalizedItems.length,
        liveNote: 'Cancelled by user.',
        completedAt: doneTime
      };
    });
  }, [modalState.phase, isAdmin]);

  const closeModal = useCallback(() => {
    setModalState(prev => (prev.phase === 'running' ? prev : { ...prev, isOpen: false }));
  }, []);

  const reopenLastReport = useCallback(() => {
    if (!lastCompletedReport) return;
    setModalState({ ...lastCompletedReport, isOpen: true });
  }, [lastCompletedReport]);

  const totalFreed = modalState.items.reduce((s, i) => s + (i.freedSize || 0), 0);
  const totalDeleted = modalState.items.reduce((s, i) => s + (i.deletedCount || 0), 0);
  const totalLocked = modalState.items.reduce((s, i) => s + (i.lockedCount || 0), 0);
  const totalLockedSize = modalState.items.reduce((s, i) => s + (i.lockedSize || 0), 0);

  const runBackgroundTask = useCallback(async ({
    id,
    title = 'Background Task',
    currentName = 'Working...',
    run,
    onSuccessToast,
    onErrorToast
  }) => {
    if (!id || typeof run !== 'function' || bgTasksRef.current.has(id)) return null;
    bgTasksRef.current.add(id);
    setBackgroundTasks((prev) => ({
      ...prev,
      [id]: { running: true, result: prev[id]?.result || null, error: null, title, currentName }
    }));
    window.electronAPI?.updateProgressWidget?.({
      active: true,
      minimized: true,
      title,
      currentName,
      total: 1,
      completed: 0,
      failed: 0,
      queuedCount: 0,
      progressPct: 35,
      nextItems: []
    });
    try {
      const result = await run();
      setBackgroundTasks((prev) => ({
        ...prev,
        [id]: { running: false, result, error: null, title, currentName: 'Completed' }
      }));
      window.electronAPI?.hideProgressWidget?.();
      const toastInfo = typeof onSuccessToast === 'function' ? onSuccessToast(result) : null;
      if (toastInfo) {
        showToast(toastInfo);
      } else {
        showToast({ title: `${title} Complete`, message: 'Results are ready in the app.', type: 'success' });
      }
      return result;
    } catch (err) {
      const msg = err?.message || 'Task failed.';
      setBackgroundTasks((prev) => ({
        ...prev,
        [id]: { running: false, result: prev[id]?.result || null, error: msg, title, currentName: 'Failed' }
      }));
      window.electronAPI?.hideProgressWidget?.();
      const toastInfo = typeof onErrorToast === 'function' ? onErrorToast(err) : null;
      showToast(toastInfo || { title: `${title} Failed`, message: msg, type: 'error' });
      return null;
    } finally {
      bgTasksRef.current.delete(id);
    }
  }, [showToast]);

  const contextValue = useMemo(() => ({
    modalState: {
      ...modalState,
      freedFormatted: formatBytes(totalFreed),
      deletedCount: totalDeleted,
      lockedCount: totalLocked,
      lockedSizeFormatted: formatBytes(totalLockedSize)
    },
    hasLastReport: Boolean(lastCompletedReport),
    lastCompletedReport,
    toasts,
    showToast,
    dismissToast,
    undoToast,
    showUndoToast,
    dismissUndoToast,
    backgroundTasks,
    runBackgroundTask,
    runActionModal,
    cancelRunningAction,
    closeModal,
    reopenLastReport,
    isAdmin,
    onRestartAdmin
  }), [
    modalState,
    totalFreed,
    totalDeleted,
    totalLocked,
    totalLockedSize,
    lastCompletedReport,
    toasts,
    showToast,
    dismissToast,
    undoToast,
    showUndoToast,
    dismissUndoToast,
    backgroundTasks,
    runBackgroundTask,
    runActionModal,
    cancelRunningAction,
    closeModal,
    reopenLastReport,
    isAdmin,
    onRestartAdmin
  ]);

  return (
    <ActionModalContext.Provider value={contextValue}>
      {children}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="undo-last-action-toast"
          className="fixed bottom-5 right-5 z-[90] max-w-sm rounded-xl border px-4 py-3 shadow-2xl flex items-center gap-3 font-sans backdrop-blur-md"
          style={{
            backgroundColor: 'var(--surface-card)',
            color: 'var(--text-primary)',
            borderColor: 'color-mix(in srgb, var(--th-accent) 55%, var(--border-subtle))'
          }}
        >
          <span className="text-xs font-medium leading-snug min-w-0 truncate flex-1">
            {undoToast.label}
          </span>
          {(undoToast.onUndo || undoToast.entryId) && (
            <button
              type="button"
              disabled={undoToast.isUndoing}
              onClick={handleExecuteUndoToast}
              className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-extrabold uppercase tracking-wider cursor-pointer shrink-0 border transition disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--th-accent)] focus-visible:outline-offset-2"
              style={{
                backgroundColor: 'var(--th-accent)',
                color: 'var(--th-btn-text, #07090d)',
                borderColor: 'transparent'
              }}
            >
              {undoToast.isUndoing ? 'Undoing…' : 'Undo'}
            </button>
          )}
          <button
            type="button"
            onClick={dismissUndoToast}
            aria-label="Dismiss undo notification (Escape)"
            className="text-xs font-mono px-1.5 py-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--th-accent)]"
          >
            ✕
          </button>
        </div>
      )}
    </ActionModalContext.Provider>
  );
}
