import { useState, useCallback, useEffect } from 'react';
import { getTabCache } from '../utils/tabDataCache';

export function useSchedulerTool({ onLog, isAdmin, showToast }) {
  const [taskStatus, setTaskStatus] = useState(() => getTabCache('tools:apps')?.taskStatus || { exists: false, state: 'Unknown', history: [] });
  const [scheduleFreq, setScheduleFreq] = useState(() => getTabCache('tools:apps')?.scheduleFreq || 'daily');
  const [scheduleTime, setScheduleTime] = useState(() => getTabCache('tools:apps')?.scheduleTime || '09:00');
  const [isUpdatingTask, setIsUpdatingTask] = useState(false);
  const [isRunningTaskNow, setIsRunningTaskNow] = useState(false);

  const loadScheduler = useCallback(async () => {
    try {
      const status = await window.electronAPI?.getScheduledTaskStatus?.();
      if (status) {
        setTaskStatus(status);
        if (status.exists && status.frequency) {
          setScheduleFreq(String(status.frequency).toLowerCase());
          if (status.time) setScheduleTime(status.time);
        } else if (status.savedConfig?.frequency) {
          setScheduleFreq(String(status.savedConfig.frequency).toLowerCase());
          if (status.savedConfig.time) setScheduleTime(status.savedConfig.time);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    const unsub = window.electronAPI?.onScheduledMaintenanceRun?.(() => {
      loadScheduler();
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [loadScheduler]);

  const handleRunTaskNow = async () => {
    setIsRunningTaskNow(true);
    try {
      const res = await window.electronAPI?.runScheduledTaskNow?.();
      if (res?.status) {
        setTaskStatus(res.status);
      } else {
        await loadScheduler();
      }
      if (res?.success) {
        const sum = res.lastSummary || res.status?.lastSummary;
        const formatted = res.formattedResult;
        const detail = formatted?.body
          || (sum
            ? `Swept ${sum.tempSweptItems ?? 0} temp item(s) and trimmed ${sum.trimmedProcs ?? 0} background process(es).`
            : 'Executed silent background RAM trim & temp sweep cleanly.');
        onLog?.({
          title: formatted?.title || 'Scheduled Maintenance Executed',
          type: formatted?.type || 'success',
          message: detail
        });
        showToast({
          title: formatted?.title || 'Maintenance Task Executed',
          statusLabel: formatted?.statusLabel || 'COMPLETED',
          type: formatted?.type || 'success',
          message: detail
        });
      } else {
        const errMsg = res?.error || 'Could not trigger scheduled maintenance task.';
        onLog?.({ title: 'Task Execution Failed', type: 'error', message: errMsg });
        showToast({ title: 'Task Execution Failed', statusLabel: 'FAILED', type: 'error', message: errMsg, requiresAdmin: !isAdmin });
      }
    } catch (e) {
      showToast({ title: 'Scheduler Error', statusLabel: 'ERROR', type: 'error', message: e?.message || 'Failed to run scheduled task.', requiresAdmin: !isAdmin });
    } finally {
      setIsRunningTaskNow(false);
    }
  };

  const handleCreateTask = async () => {
    if (scheduleFreq !== 'onlogon' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduleTime || '')) {
      showToast({
        title: 'Invalid Schedule Time',
        statusLabel: 'VALIDATION',
        type: 'warning',
        message: 'Please select a valid 24-hour execution time (HH:MM) before registering.'
      });
      return;
    }
    setIsUpdatingTask(true);
    onLog?.({
      title: 'Configuring Scheduled Silent Maintenance',
      type: 'info',
      message: `Registering Windows Task Scheduler job for ${scheduleFreq} silent RAM trim & temp sweep...`
    });

    try {
      const res = await window.electronAPI?.createScheduledTask?.(scheduleFreq, scheduleTime);
      if (res?.success) {
        const msg = `Windows Task Scheduler job "SkullNeelMaintenance" registered (${scheduleFreq}${scheduleFreq !== 'onlogon' ? ` at ${scheduleTime}` : ''}).`;
        onLog?.({ title: 'Scheduled Task Activated', type: 'success', message: msg });
        showToast({ title: 'Scheduled Maintenance Active', statusLabel: 'APPLIED', type: 'success', message: msg });
        loadScheduler();
      } else {
        const errMsg = res?.error || 'Requires Administrator privileges to register scheduled system tasks.';
        onLog?.({ title: 'Scheduled Task Failed', type: 'error', message: errMsg });
        showToast({ title: 'Scheduled Task Failed', statusLabel: 'FAILED', type: 'error', message: errMsg, requiresAdmin: !isAdmin });
      }
    } catch (e) {
      onLog?.({ title: 'Scheduler Error', type: 'error', message: e.message });
      showToast({ title: 'Scheduler Error', statusLabel: 'ERROR', type: 'error', message: e.message || 'Could not register scheduled task.', requiresAdmin: !isAdmin });
    } finally {
      setIsUpdatingTask(false);
    }
  };

  const handleRemoveTask = async () => {
    setIsUpdatingTask(true);
    try {
      const res = await window.electronAPI?.removeScheduledTask?.();
      if (res?.success) {
        const msg = 'Deleted automated maintenance task "SkullNeelMaintenance" from Windows Task Scheduler.';
        onLog?.({ title: 'Scheduled Task Removed', type: 'info', message: msg });
        showToast({ title: 'Scheduled Task Removed', statusLabel: 'REVERTED', type: 'info', message: msg });
        loadScheduler();
      } else {
        const errMsg = res?.error || 'Could not delete scheduled task.';
        onLog?.({ title: 'Remove Task Failed', type: 'error', message: errMsg });
        showToast({ title: 'Could Not Remove Task', statusLabel: 'FAILED', type: 'error', message: errMsg, requiresAdmin: !isAdmin });
      }
    } catch (e) {
      onLog?.({ title: 'Scheduler Error', type: 'error', message: e.message });
      showToast({ title: 'Scheduler Error', statusLabel: 'ERROR', type: 'error', message: e.message || 'Could not delete scheduled task.', requiresAdmin: !isAdmin });
    } finally {
      setIsUpdatingTask(false);
    }
  };

  return {
    taskStatus,
    scheduleFreq,
    setScheduleFreq,
    scheduleTime,
    setScheduleTime,
    isUpdatingTask,
    isRunningTaskNow,
    loadScheduler,
    handleRunTaskNow,
    handleCreateTask,
    handleRemoveTask
  };
}
