export const ACTION_BADGE_MAP = {
  CLEANED: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
  COMPLETED: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
  APPLIED: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
  REVERTED: 'bg-cyan-950/80 text-cyan-300 border-cyan-500/50',
  PARTIAL: 'bg-amber-950/80 text-amber-300 border-amber-500/50',
  'IN USE / LOCKED': 'bg-orange-950/80 text-orange-300 border-orange-500/50',
  'ALREADY CLEAN': 'bg-slate-900 text-cyan-300 border-cyan-500/35',
  SKIPPED: 'bg-slate-900 text-slate-300 border-white/15',
  'ADMIN REQUIRED': 'bg-rose-950/80 text-rose-300 border-rose-500/50',
  FAILED: 'bg-rose-950/80 text-rose-300 border-rose-500/50'
};

export function nowTimestamp() {
  return new Date().toLocaleTimeString('en-US', { hour12: false });
}

export function formatBytes(bytes, decimals = 1) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const dm = decimals < 0 ? 0 : decimals;
  if (n < 1024) return `${parseFloat(n.toFixed(dm))} B`;
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(k)), sizes.length - 1);
  return parseFloat((n / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

export function normalizeCleanItem(target, res) {
  return {
    id: target.id,
    name: target.name,
    freedSize: res?.freedSize || 0,
    freedSizeFormatted: res?.freedSizeFormatted || formatBytes(res?.freedSize || 0),
    deletedCount: res?.deletedCount || 0,
    lockedCount: res?.lockedCount || 0,
    lockedSize: res?.lockedSize || 0,
    lockedSizeFormatted: res?.lockedSizeFormatted || formatBytes(res?.lockedSize || 0),
    sampleLocked: Array.isArray(res?.sampleLocked) ? res.sampleLocked : [],
    status: res?.status || 'success',
    actionStatus: res?.actionStatus || (res?.deletedCount > 0 ? 'CLEANED' : res?.lockedCount > 0 ? 'IN USE / LOCKED' : 'ALREADY CLEAN'),
    message: res?.message || 'Cleanup step completed.'
  };
}

export function normalizeCleanError(target, err) {
  return {
    id: target.id,
    name: target.name,
    freedSize: 0,
    freedSizeFormatted: '0 B',
    deletedCount: 0,
    lockedCount: 0,
    lockedSize: 0,
    lockedSizeFormatted: '0 B',
    sampleLocked: [],
    status: 'error',
    actionStatus: 'FAILED',
    message: err?.message || 'Unexpected IPC error during cleanup.'
  };
}

export async function analyzeTargetsConcurrently({
  targets = [],
  selectedIds,
  onTargetError,
  concurrency = 4
}) {
  const results = {};
  const list = (Array.isArray(targets) ? targets : []).filter(t => t && selectedIds?.has?.(t.id));
  if (list.length === 0) return results;

  let idx = 0;
  const workerCount = Math.min(concurrency, list.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (idx < list.length) {
      const target = list[idx++];
      try {
        const res = await window.electronAPI.analyzeTarget(target);
        if (res) results[target.id] = res;
      } catch (e) {
        onTargetError?.(target, e);
      }
    }
  }));
  return results;
}

/**
 * Shared runner that opens the global ActionExecutionModal immediately on click,
 * reports live step-by-step progress across selected cleanup targets, logs to Execution Stream,
 * and returns a map of normalized per-target outcomes.
 */
export async function executeCleanWithModal({
  runActionModal,
  title,
  subtitle,
  iconName,
  category = 'general',
  selectedTargets,
  startTitle = 'Cleaning Started',
  startMessage = `Processing ${selectedTargets.length} selected target(s)...`,
  onLog
}) {
  const actionMap = {};

  onLog?.({
    title: startTitle,
    type: 'info',
    message: startMessage
  });

  await runActionModal({
    title,
    subtitle,
    iconName,
    mode: 'clean',
    steps: selectedTargets.map(t => ({
      id: t.id,
      name: t.name,
      pendingMessage: `Queued: ${t.name}`
    })),
    executor: async ({ startStep, finishStep, setNote, signal }) => {
      for (let i = 0; i < selectedTargets.length; i++) {
        if (signal?.aborted) break;
        const target = selectedTargets[i];
        startStep(i, `Cleaning (${i + 1}/${selectedTargets.length}): ${target.name}...`);
        onLog?.({
          title: `Cleaning: ${target.name}`,
          type: 'info',
          message: `Scanning & purging ${target.name}...`
        });

        try {
          const res = await window.electronAPI.cleanTarget(target);
          const norm = normalizeCleanItem(target, res);
          actionMap[target.id] = norm;
          finishStep(i, {
            category,
            name: target.name,
            success: norm.status !== 'error' && norm.actionStatus !== 'ADMIN REQUIRED',
            actionStatus: norm.actionStatus,
            message: norm.message,
            res,
            requiresAdmin: Boolean(target.requiresAdmin)
          });
          onLog?.({
            title: `[${norm.actionStatus}] ${target.name}`,
            type: norm.status === 'success' ? 'success' : (norm.status === 'error' || norm.status === 'locked') ? 'error' : 'info',
            message: norm.message
          });
        } catch (e) {
          const errItem = normalizeCleanError(target, e);
          actionMap[target.id] = errItem;
          finishStep(i, {
            category,
            name: target.name,
            success: false,
            error: errItem.message,
            requiresAdmin: Boolean(target.requiresAdmin)
          });
          onLog?.({
            title: `[FAILED] ${target.name}`,
            type: 'error',
            message: errItem.message
          });
        }
      }
      setNote('Finalizing cleanup summary & recalculating storage...');
    }
  });

  return actionMap;
}

