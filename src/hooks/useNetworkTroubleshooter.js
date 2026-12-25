import { useState, useEffect, useMemo, useRef } from 'react';
import { useActionModal } from '../context/ActionModalContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';
import { safeText, normalizeConnClassification } from '../utils/networkHelpers';

export function useNetworkTroubleshooter({ onLog, isAdmin, initialSubTab = 'sockets', subTabKey = 0 }) {
  const { runActionModal, showToast, hasLastReport, reopenLastReport } = useActionModal();
  const validTabs = ['sockets', 'dns', 'lan', 'repair', 'route', 'wifi'];
  const [subTab, setSubTab] = useState(
    validTabs.includes(initialSubTab) ? initialSubTab : 'sockets'
  );

  useEffect(() => {
    if (validTabs.includes(initialSubTab)) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabKey]);

  const [adapters, setAdapters] = useState(() => getTabCache('network')?.adapters || []);
  const [selectedAdapter, setSelectedAdapter] = useState(() => getTabCache('network')?.selectedAdapter || '');
  const [publicIp, setPublicIp] = useState(() => getTabCache('network')?.publicIp || 'Fetching...');
  const [isLoadingAdapters, setIsLoadingAdapters] = useState(false);
  const [runningAction, setRunningAction] = useState(null);
  const [actionStatuses, setActionStatuses] = useState({});

  const [safetyTarget, setSafetyTarget] = useState(null);
  const [isCreatingCheckpoint, setIsCreatingCheckpoint] = useState(false);

  const [connections, setConnections] = useState(() => getTabCache('network')?.connections || []);
  const [isLoadingConns, setIsLoadingConns] = useState(false);
  const [connFilter, setConnFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [includeListening, setIncludeListening] = useState(() => Boolean(getTabCache('network')?.includeListening));
  const [killingPid, setKillingPid] = useState(null);
  const [securityPolicy, setSecurityPolicy] = useState(() => getTabCache('network')?.securityPolicy || { blocked: [], trustedFalsePositives: [] });
  const [guardAlerts, setGuardAlerts] = useState([]);

  const [enablePerAppBandwidth, setEnablePerAppBandwidth] = useState(false);
  const [appBandwidth, setAppBandwidth] = useState({ etwStatus: -1, processes: [], updatedAt: 0 });
  const [appBwSort, setAppBwSort] = useState({ key: 'rxBps', dir: 'desc' });
  const [appBwSortStatus, setAppBwSortStatus] = useState('');

  const mountedRef = useRef(true);
  const pendingTimersRef = useRef(new Set());
  const includeListeningRef = useRef(includeListening);
  includeListeningRef.current = includeListening;
  const connSeqRef = useRef(0);

  const scheduleNetworkRefresh = (delayMs = 2500) => {
    const id = setTimeout(() => {
      pendingTimersRef.current.delete(id);
      if (mountedRef.current) {
        refreshNetworkInfo();
      }
    }, delayMs);
    pendingTimersRef.current.add(id);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const id of pendingTimersRef.current) {
        clearTimeout(id);
      }
      pendingTimersRef.current.clear();
    };
  }, []);

  const refreshNetworkInfo = async (force = true) => {
    const cached = getTabCache('network');
    if (force || !cached?.adapters?.length) setIsLoadingAdapters(true);
    try {
      if (window.electronAPI) {
        const pAdapters = Promise.resolve(window.electronAPI.getAdapters?.()).then((rawList) => {
          const adpList = Array.isArray(rawList) ? rawList.filter(Boolean) : [];
          patchTabCache('network', { adapters: adpList });
          if (!mountedRef.current) return;
          setAdapters(adpList);
          if (adpList.length > 0) {
            const first = safeText(adpList[0]?.Name, '');
            setSelectedAdapter((prev) => {
              const chosen = prev || first;
              patchTabCache('network', { selectedAdapter: chosen });
              return chosen;
            });
          }
        }).catch(() => {});

        const pIp = Promise.resolve(window.electronAPI.getPublicIp?.()).then((pub) => {
          const ipStr = safeText(pub?.ip, 'Unavailable');
          patchTabCache('network', { publicIp: ipStr });
          if (!mountedRef.current) return;
          setPublicIp(ipStr);
        }).catch(() => {});

        await Promise.all([pAdapters, pIp]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (mountedRef.current) setIsLoadingAdapters(false);
    }
  };

  const loadActiveConnections = async (force = true) => {
    const seq = ++connSeqRef.current;
    const useListening = Boolean(includeListeningRef.current);
    const cached = getTabCache('network');
    const hasWarm = Boolean(cached?.connections?.length && cached.includeListening === useListening);
    if (force || !hasWarm) setIsLoadingConns(true);
    try {
      if (window.electronAPI?.getActiveConnections) {
        const rawConns = await window.electronAPI.getActiveConnections({ includeListening: useListening });
        if (seq !== connSeqRef.current) return;
        const list = Array.isArray(rawConns) ? rawConns.filter(Boolean) : [];
        patchTabCache('network', { connections: list, includeListening: useListening });
        if (mountedRef.current) setConnections(list);
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (mountedRef.current && seq === connSeqRef.current) setIsLoadingConns(false);
    }
  };

  const loadSecurityPolicy = async () => {
    try {
      if (window.electronAPI?.getSecurityPolicy) {
        const pol = await window.electronAPI.getSecurityPolicy();
        const safePol = {
          blocked: Array.isArray(pol?.blocked) ? pol.blocked.filter(Boolean) : [],
          trustedFalsePositives: Array.isArray(pol?.trustedFalsePositives) ? pol.trustedFalsePositives.filter(Boolean) : []
        };
        patchTabCache('network', { securityPolicy: safePol });
        if (mountedRef.current) setSecurityPolicy(safePol);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    refreshNetworkInfo(false);
    loadSecurityPolicy();
    let mounted = true;
    window.electronAPI?.getTraySettings?.().then((s) => {
      if (mounted && s && typeof s.enablePerAppBandwidth === 'boolean') {
        setEnablePerAppBandwidth(s.enablePerAppBandwidth);
      }
    }).catch(() => {});
    const unsubSettings = window.electronAPI?.onTraySettingsChanged?.((next) => {
      if (mounted && next && typeof next.enablePerAppBandwidth === 'boolean') {
        setEnablePerAppBandwidth(next.enablePerAppBandwidth);
      }
    });
    return () => {
      mounted = false;
      if (typeof unsubSettings === 'function') unsubSettings();
    };
  }, []);

  useEffect(() => {
    const watching = subTab === 'sockets' && Boolean(enablePerAppBandwidth);
    if (!watching) {
      window.electronAPI?.setAppBandwidthWatch?.(false).catch?.(() => {});
      return undefined;
    }
    let active = true;
    window.electronAPI?.setAppBandwidthWatch?.(true).then((initial) => {
      if (active && initial) setAppBandwidth(initial);
    }).catch(() => {});
    const unsub = window.electronAPI?.onAppBandwidth?.((payload) => {
      if (active && payload) setAppBandwidth(payload);
    });
    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
      window.electronAPI?.setAppBandwidthWatch?.(false).catch?.(() => {});
    };
  }, [subTab, enablePerAppBandwidth]);

  useEffect(() => {
    loadActiveConnections(false);
  }, [includeListening]);

  useEffect(() => {
    if (!window.electronAPI?.onNetworkGuardBlocked) return;
    const unsub = window.electronAPI.onNetworkGuardBlocked((caught) => {
      if (!mountedRef.current) return;
      if (!Array.isArray(caught) || caught.length === 0) return;
      const names = caught.map(c => safeText(c.processName, `PID ${c.pid}`)).join(', ');
      setGuardAlerts(prev => [
        { id: Date.now(), text: `Active Guard auto-stopped blocked executable: ${names}`, items: caught },
        ...prev.slice(0, 4)
      ]);
      onLog?.({
        title: 'Active Guard Blocked Process Launch',
        type: 'warning',
        message: `Blocked process attempt stopped (${names}). If this is a false positive, click RE-ENABLE (FALSE POSITIVE) in Quarantine Policy.`
      });
      loadActiveConnections(true);
      loadSecurityPolicy();
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const handleKillConnection = async (conn) => {
    const pid = conn.pid ?? conn.PID ?? conn.OwningProcess;
    const numericPid = Number(pid) || 0;
    const name = safeText(conn.processName, '') || safeText(conn.ProcessName, 'Socket process');
    const localPort = safeText(conn.localPort, '') || safeText(conn.LocalPort, '');
    if (!numericPid || numericPid <= 4) return;
    setKillingPid(pid);
    onLog({
      title: 'Terminating Network Process',
      type: 'info',
      message: `Terminating PID ${numericPid} (${name})${localPort ? ` on port ${localPort}` : ''}...`
    });

    try {
      await runActionModal({
        title: `Terminate Socket Process: ${name}`,
        subtitle: `Stopping PID ${numericPid}${localPort ? ` (Port ${localPort})` : ''}`,
        iconName: 'sockets',
        mode: 'actions',
        steps: [{ id: `kill_${pid}`, name: `${name} (PID ${pid})`, pendingMessage: `Terminating PID ${numericPid}...` }],
        executor: async ({ startStep, finishStep }) => {
          startStep(0, `Terminating process ${name} (PID ${numericPid})...`);
          try {
            const res = await window.electronAPI?.killProcess?.(pid);
            if (res && res.success) {
              const msg = `Terminated process ${name} (PID ${pid})${localPort ? ` on port ${localPort}` : ''}.`;
              finishStep(0, { category: 'network', success: true, actionStatus: 'COMPLETED', message: msg });
              onLog({ title: 'Socket Terminated', type: 'success', message: msg });
              await loadActiveConnections();
            } else {
              const errMsg = res?.error || 'Requires Administrator rights or the process is protected by Windows.';
              finishStep(0, { category: 'network', success: false, error: errMsg, requiresAdmin: !isAdmin });
              onLog({ title: 'Termination Failed', type: 'error', message: errMsg });
            }
          } catch (err) {
            finishStep(0, { category: 'network', success: false, error: err.message, requiresAdmin: !isAdmin });
            onLog({ title: 'Kill Error', type: 'error', message: err.message });
          }
        }
      });
    } finally {
      setKillingPid(null);
    }
  };

  const handleBlockAndPrevent = async (conn) => {
    const pid = Number(conn.pid ?? conn.PID ?? conn.OwningProcess) || 0;
    const procName = safeText(conn.processName, '') || safeText(conn.ProcessName, 'Unknown');
    const procPath = safeText(conn.processPath, '') || safeText(conn.ProcessPath, '');
    const reason = safeText(conn.classificationReason, 'Marked harmful / unwanted by user in Socket Inspector.');

    onLog({
      title: 'Blocking & Preventing Executable',
      type: 'warning',
      message: `Terminating and blocking ${procName}${procPath ? ` (${procPath})` : ''}...`
    });

    await runActionModal({
      title: `Prevent Harmful / Unwanted Process: ${procName}`,
      subtitle: procPath || `PID ${pid} • Terminate, NTFS Launch Lock & Firewall Block`,
      iconName: 'sockets',
      mode: 'actions',
      steps: [
        { id: 'blk_term', name: `Terminate Active ${procName} Instance(s)`, pendingMessage: 'Stopping running process PIDs...' },
        { id: 'blk_acl', name: 'Lock Executable on Disk (NTFS Execute-Deny)', pendingMessage: 'Waiting for process termination...' },
        { id: 'blk_fw', name: 'Create Windows Defender Firewall Block Rules', pendingMessage: 'Waiting for disk lock...' },
        { id: 'blk_pol', name: 'Save Quarantine Policy & Arm Active Guard', pendingMessage: 'Waiting for firewall rules...' }
      ],
      executor: async ({ startStep, finishStep }) => {
        startStep(0, `Terminating ${procName} and applying launch prevention...`);
        try {
          const res = await window.electronAPI?.blockProcess?.({ pid, processName: procName, processPath: procPath, reason });

          if (!res || (!res.success && res.error)) {
            const err = res?.error || 'Blocking refused or failed.';
            finishStep(0, { category: 'network', success: false, error: err, requiresAdmin: !isAdmin });
            finishStep(1, { category: 'network', actionStatus: 'SKIPPED', success: true, message: 'Aborted before modifying disk permissions.' });
            finishStep(2, { category: 'network', actionStatus: 'SKIPPED', success: true, message: 'Aborted before modifying Windows Firewall.' });
            finishStep(3, { category: 'network', actionStatus: 'SKIPPED', success: true, message: 'No quarantine rule recorded.' });
            onLog({ title: 'Block Refused / Failed', type: 'error', message: err });
            return;
          }

          const s = res.steps || {};
          finishStep(0, {
            category: 'network',
            success: Boolean(s.terminate?.success),
            actionStatus: s.terminate?.success ? 'COMPLETED' : 'FAILED',
            message: s.terminate?.message || 'Process termination evaluated.',
            requiresAdmin: !isAdmin && !s.terminate?.success
          });
          startStep(1, 'Applying NTFS Execute-Deny permission lock...');
          finishStep(1, {
            category: 'network',
            success: s.acl?.skipped ? true : Boolean(s.acl?.success),
            actionStatus: s.acl?.skipped ? 'SKIPPED' : (s.acl?.success ? 'BLOCKED' : (s.acl?.requiresAdmin ? 'ADMIN REQUIRED' : 'FAILED')),
            message: s.acl?.message || 'NTFS ACL evaluated.',
            error: (!s.acl?.success && !s.acl?.skipped) ? s.acl?.message : '',
            requiresAdmin: Boolean(s.acl?.requiresAdmin)
          });
          startStep(2, 'Applying Windows Defender Firewall Inbound & Outbound blocks...');
          finishStep(2, {
            category: 'network',
            success: s.firewall?.skipped ? true : Boolean(s.firewall?.success),
            actionStatus: s.firewall?.skipped ? 'SKIPPED' : (s.firewall?.success ? 'BLOCKED' : (s.firewall?.requiresAdmin ? 'ADMIN REQUIRED' : 'FAILED')),
            message: s.firewall?.message || 'Firewall rule step evaluated.',
            error: (!s.firewall?.success && !s.firewall?.skipped) ? s.firewall?.message : '',
            requiresAdmin: Boolean(s.firewall?.requiresAdmin)
          });
          startStep(3, 'Arming SkullNeel Active Guard...');
          finishStep(3, {
            category: 'network',
            success: true,
            actionStatus: 'BLOCKED',
            message: s.policy?.message || `Quarantined ${procName}. Use RE-ENABLE anytime if False Positive.`
          });

          onLog({
            title: 'Process Prevented & Quarantined',
            type: 'success',
            message: `${procName} blocked. False positive? Re-enable under Quarantine Policy below.`
          });

          await Promise.all([loadActiveConnections(), loadSecurityPolicy()]);
        } catch (err) {
          finishStep(0, { category: 'network', success: false, error: err.message, requiresAdmin: !isAdmin });
          onLog({ title: 'Block Error', type: 'error', message: err.message });
        }
      }
    });
  };

  const handleReenableFalsePositive = async (blockedEntry) => {
    const labelName = safeText(blockedEntry.fileName, '') || safeText(blockedEntry.processName, 'Executable');
    const targetPath = safeText(blockedEntry.processPath, '');

    onLog({
      title: 'Re-enabling False Positive',
      type: 'info',
      message: `Removing execution & firewall locks for ${labelName}...`
    });

    await runActionModal({
      title: `Re-Enable False Positive: ${labelName}`,
      subtitle: targetPath || 'Removing launch prevention, firewall block & whitelisting',
      iconName: 'sockets',
      mode: 'actions',
      steps: [
        { id: 'unblk_acl', name: 'Restore NTFS Execute Permission', pendingMessage: 'Removing Execute-Deny ACE...' },
        { id: 'unblk_fw', name: 'Remove Windows Defender Firewall Block Rules', pendingMessage: 'Checking firewall rules...' },
        { id: 'unblk_pol', name: 'Clear Quarantine & Whitelist (Trusted FP)', pendingMessage: 'Updating security policy...' }
      ],
      executor: async ({ startStep, finishStep }) => {
        startStep(0, `Restoring launch permissions for ${labelName}...`);
        try {
          const res = await window.electronAPI?.unblockProcess?.({
            id: blockedEntry.id,
            processName: blockedEntry.processName,
            processPath: targetPath,
            markTrusted: true
          });
          const s = res?.steps || {};
          finishStep(0, {
            category: 'network',
            success: s.acl?.skipped ? true : Boolean(s.acl?.success),
            actionStatus: s.acl?.skipped ? 'SKIPPED' : (s.acl?.success ? 'RE-ENABLED' : (s.acl?.requiresAdmin ? 'ADMIN REQUIRED' : 'FAILED')),
            message: s.acl?.message || 'Disk permission check finished.',
            error: (!s.acl?.success && !s.acl?.skipped) ? s.acl?.message : '',
            requiresAdmin: Boolean(s.acl?.requiresAdmin)
          });
          startStep(1, 'Clearing Windows Defender Firewall rules...');
          finishStep(1, {
            category: 'network',
            success: s.firewall?.skipped ? true : Boolean(s.firewall?.success),
            actionStatus: s.firewall?.skipped ? 'SKIPPED' : (s.firewall?.success ? 'RE-ENABLED' : (s.firewall?.requiresAdmin ? 'ADMIN REQUIRED' : 'FAILED')),
            message: s.firewall?.message || 'Firewall rule cleanup finished.',
            error: (!s.firewall?.success && !s.firewall?.skipped) ? s.firewall?.message : '',
            requiresAdmin: Boolean(s.firewall?.requiresAdmin)
          });
          startStep(2, 'Whitelisting executable as Verified False Positive...');
          finishStep(2, {
            category: 'network',
            success: Boolean(res?.success),
            actionStatus: res?.success ? 'RE-ENABLED' : (res?.requiresAdmin ? 'ADMIN REQUIRED' : 'FAILED'),
            message: s.policy?.message || 'Policy updated.',
            error: !res?.success ? (s.policy?.message || 'Could not clear quarantine lock.') : '',
            requiresAdmin: Boolean(res?.requiresAdmin)
          });

          if (res?.success) {
            onLog({ title: 'Executable Re-Enabled', type: 'success', message: `${labelName} re-enabled and marked Trusted (False Positive).` });
          } else {
            onLog({ title: 'Re-Enable Needs Elevation', type: 'warning', message: s.policy?.message || 'Administrator privileges needed to finish unblocking.' });
          }

          await Promise.all([loadActiveConnections(), loadSecurityPolicy()]);
        } catch (err) {
          finishStep(0, { category: 'network', success: false, error: err.message, requiresAdmin: !isAdmin });
          onLog({ title: 'Re-Enable Error', type: 'error', message: err.message });
        }
      }
    });
  };

  const handleMarkFalsePositive = async (conn) => {
    const procName = safeText(conn.processName, '') || safeText(conn.ProcessName, 'Process');
    const procPath = safeText(conn.processPath, '') || safeText(conn.ProcessPath, '');
    const sha256 = safeText(conn.sha256, '');

    try {
      const res = await window.electronAPI?.markFalsePositive?.({
        processName: procName,
        processPath: procPath,
        sha256,
        note: 'Marked safe (False Positive) directly from Socket Inspector.'
      });
      if (res?.success) {
        onLog({ title: 'Marked Safe (False Positive)', type: 'success', message: `${procName} trusted as False Positive.` });
        showToast({
          title: `Verified Safe: ${procName}`,
          statusLabel: 'TRUSTED',
          type: 'success',
          message: `${procName} added to Trusted False Positive allowlist and reclassified to NEEDED.`
        });
        await Promise.all([loadActiveConnections(), loadSecurityPolicy()]);
      } else {
        const errMsg = res?.error || 'Could not update False Positive allowlist.';
        onLog({ title: 'False Positive Override Failed', type: 'error', message: errMsg });
        showToast({ title: `Could Not Trust ${procName}`, statusLabel: 'FAILED', type: 'error', message: errMsg });
      }
    } catch (e) {
      onLog({ title: 'False Positive Error', type: 'error', message: e.message });
      showToast({ title: 'Allowlist Error', statusLabel: 'ERROR', type: 'error', message: e.message || 'Could not update False Positive allowlist.' });
    }
  };

  const handleRevokeTrust = async (fpEntry) => {
    const labelName = safeText(fpEntry.fileName, '') || safeText(fpEntry.processName, 'Executable');
    try {
      await window.electronAPI?.revokeFalsePositive?.(fpEntry.id);
      onLog({ title: 'Trust Override Revoked', type: 'info', message: `${labelName} returned to normal heuristic inspection.` });
      showToast({
        title: `Trust Revoked: ${labelName}`,
        statusLabel: 'REVERTED',
        type: 'info',
        message: `Removed Trusted False Positive override for ${labelName}. Live heuristic inspection resumed.`
      });
      await Promise.all([loadActiveConnections(), loadSecurityPolicy()]);
    } catch (e) {
      onLog({ title: 'Revoke Trust Error', type: 'error', message: e.message });
      showToast({ title: 'Revoke Failed', statusLabel: 'ERROR', type: 'error', message: e.message || `Could not revoke trust for ${labelName}.` });
    }
  };

  const currentAdapterData = adapters.find(a => a.Name === selectedAdapter) || adapters[0];

  const troubleshooterActions = [
    {
      id: 'flushdns',
      number: '01',
      title: 'Flush DNS Resolver Cache',
      description: 'Purges outdated or corrupt DNS lookup records to resolve domain resolution failures.',
      command: 'ipconfig /flushdns',
      fn: () => window.electronAPI?.flushDns?.()
    },
    {
      id: 'renewip',
      number: '02',
      title: 'Release & Renew IP Address',
      description: 'Releases current DHCP lease and negotiates a fresh local IP address from your router.',
      command: 'ipconfig /release && ipconfig /renew',
      fn: () => window.electronAPI?.releaseRenewIp?.(),
      requiresAdmin: true
    },
    {
      id: 'resetwinsock',
      number: '03',
      title: 'Reset Winsock Catalog',
      description: 'Restores Windows network socket API to clean defaults, resolving socket drops.',
      command: 'netsh winsock reset',
      fn: () => window.electronAPI?.resetWinsock?.(),
      requiresAdmin: true
    },
    {
      id: 'resettcpip',
      number: '04',
      title: 'Reset TCP/IP Protocol Stack',
      description: 'Re-writes core TCP/IP stack registry keys to resolve stubborn Internet failure.',
      command: 'netsh int ip reset',
      fn: () => window.electronAPI?.resetTcpIp?.(),
      requiresAdmin: true
    },
    {
      id: 'cleararp',
      number: '05',
      title: 'Clear ARP Address Cache',
      description: 'Purges local ARP gateway table to eliminate subnet routing conflicts.',
      command: 'netsh interface ip delete arpcache',
      fn: () => window.electronAPI?.clearArp?.(),
      requiresAdmin: true
    }
  ];

  const runNetworkActions = async (actions) => {
    if (!Array.isArray(actions) || actions.length === 0) return;
    const isBatch = actions.length > 1;
    const isStackReset = !isBatch && (actions[0].id === 'resettcpip' || actions[0].id === 'resetwinsock');

    if (!isBatch && !isStackReset) {
      const action = actions[0];
      setRunningAction(action.id);
      setActionStatuses(prev => ({ ...prev, [action.id]: 'running' }));
      onLog({ title: action.title, command: action.command, type: 'info', message: `Executing: ${action.command}...` });

      try {
        const res = await action.fn();
        const isSuccess = Boolean(res?.success || res?.code === 0);
        const detailMsg = safeText(res?.details, '') || safeText(res?.stdout, '') || safeText(res?.stderr, '') || (isSuccess ? 'Command completed.' : 'Command failed.');
        setActionStatuses(prev => ({ ...prev, [action.id]: isSuccess ? 'success' : 'error' }));
        onLog({ title: action.title, command: action.command, type: isSuccess ? 'success' : 'error', message: detailMsg, output: res?.stdout || res?.stderr });
        showToast({
          title: action.title,
          statusLabel: isSuccess ? 'COMPLETED' : 'FAILED',
          type: isSuccess ? 'success' : 'error',
          message: detailMsg,
          requiresAdmin: !isSuccess && Boolean(action.requiresAdmin)
        });
        if (isSuccess && action.id === 'renewip') {
          scheduleNetworkRefresh(2500);
        }
      } catch (err) {
        setActionStatuses(prev => ({ ...prev, [action.id]: 'error' }));
        onLog({ title: action.title, command: action.command, type: 'error', message: err.message });
        showToast({
          title: action.title,
          statusLabel: 'FAILED',
          type: 'error',
          message: err.message || 'Network command failed.',
          requiresAdmin: Boolean(action.requiresAdmin)
        });
      } finally {
        setRunningAction(null);
      }
      return;
    }

    await runActionModal({
      title: isBatch ? 'Network Stack Recovery — Full 5-Step Suite' : `Network Recovery: ${actions[0].title}`,
      subtitle: `${actions.length} Windows network stack command(s)`,
      iconName: 'repair',
      mode: 'actions',
      steps: actions.map(a => ({ id: a.id, name: a.title, detailBadge: a.command, pendingMessage: `Queued: ${a.command}` })),
      executor: async ({ startStep, finishStep, setNote, signal }) => {
        let shouldRefreshNet = false;
        for (let i = 0; i < actions.length; i++) {
          if (signal?.aborted) break;
          const action = actions[i];
          setRunningAction(action.id);
          setActionStatuses(prev => ({ ...prev, [action.id]: 'running' }));
          startStep(i, `Executing (${i + 1}/${actions.length}): ${action.command}...`);
          onLog({ title: action.title, command: action.command, type: 'info', message: `Executing: ${action.command}...` });

          try {
            const res = await action.fn();
            const isSuccess = Boolean(res?.success || res?.code === 0);
            const detailMsg = safeText(res?.details, '') || safeText(res?.stdout, '') || safeText(res?.stderr, '') || (isSuccess ? 'Command completed.' : 'Command failed.');

            setActionStatuses(prev => ({ ...prev, [action.id]: isSuccess ? 'success' : 'error' }));
            finishStep(i, {
              category: 'network',
              name: action.title,
              success: isSuccess,
              actionStatus: isSuccess ? 'COMPLETED' : undefined,
              detailBadge: action.command,
              message: detailMsg,
              error: !isSuccess ? detailMsg : '',
              requiresAdmin: Boolean(action.requiresAdmin)
            });
            onLog({ title: action.title, command: action.command, type: isSuccess ? 'success' : 'error', message: detailMsg, output: res?.stdout || res?.stderr });

            if (action.id === 'renewip') shouldRefreshNet = true;
          } catch (err) {
            setActionStatuses(prev => ({ ...prev, [action.id]: 'error' }));
            finishStep(i, { category: 'network', name: action.title, success: false, error: err.message, detailBadge: action.command, requiresAdmin: Boolean(action.requiresAdmin) });
            onLog({ title: action.title, command: action.command, type: 'error', message: err.message });
          } finally {
            setRunningAction(null);
          }
        }
        if (shouldRefreshNet) {
          setNote('Refreshing network adapter IP & DNS status...');
          scheduleNetworkRefresh(2500);
        }
      }
    });
  };

  const triggerActionWithSafety = (action) => {
    if (action.id === 'resettcpip' || action.id === 'resetwinsock') {
      setSafetyTarget({
        name: action.title,
        desc: 'This operation resets low-level Windows networking registry keys and socket API bindings.',
        execute: () => runNetworkActions([action])
      });
      return;
    }
    runNetworkActions([action]);
  };

  const triggerRunAllWithSafety = () => {
    setSafetyTarget({
      name: 'Full Network Stack & TCP/IP Reset (All 5 Fixes)',
      desc: 'This operation flushes DNS, renews DHCP, and re-writes core Winsock and TCP/IP stack registry keys.',
      execute: () => runNetworkActions(troubleshooterActions)
    });
  };

  const handleConfirmCheckpointAndProceed = async () => {
    if (!safetyTarget) return;
    const toRun = safetyTarget.execute;
    const actionTitle = safetyTarget.name;
    setIsCreatingCheckpoint(true);
    onLog({ title: 'Creating Pre-Network-Reset Checkpoint', type: 'info', message: 'Creating Windows System Protection restore point before network resets...' });

    let checkpointSucceeded = false;
    let errMsg = '';
    try {
      const desc = `PC Suite: Before ${actionTitle}`;
      const res = await window.electronAPI?.createRestorePoint?.(desc);
      if (res?.success) {
        checkpointSucceeded = true;
        onLog({ title: 'Safety Checkpoint Created', type: 'success', message: `Restore snapshot "${desc}" created successfully.` });
      } else {
        errMsg = safeText(res?.error, 'Windows Restore Point could not be created (System Protection disabled or requires Administrator).');
        onLog({ title: 'Safety Checkpoint Failed — Reset Aborted', type: 'error', message: `${errMsg} Network stack reset was aborted for safety.` });
        showToast?.({
          title: 'Checkpoint Failed — Reset Aborted',
          statusLabel: 'ABORTED',
          type: 'error',
          message: `${errMsg} Please enable System Protection or use Proceed Without Checkpoint.`,
          requiresAdmin: !isAdmin
        });
      }
    } catch (e) {
      console.error(e);
      errMsg = safeText(e?.message, 'Unexpected error creating restore point.');
      onLog({ title: 'Safety Checkpoint Error — Reset Aborted', type: 'error', message: `${errMsg} Network stack reset was aborted.` });
      showToast?.({
        title: 'Checkpoint Error — Reset Aborted',
        statusLabel: 'ABORTED',
        type: 'error',
        message: `${errMsg} Network stack reset was aborted.`
      });
    } finally {
      setIsCreatingCheckpoint(false);
      setSafetyTarget(null);
    }
    if (checkpointSucceeded && toRun) {
      toRun();
    }
  };

  const enrichedConnections = useMemo(() => {
    return connections.map(conn => ({
      ...conn,
      _cls: normalizeConnClassification(conn, securityPolicy)
    }));
  }, [connections, securityPolicy]);

  const categoryCounts = useMemo(() => {
    const counts = { all: enrichedConnections.length, mandatory: 0, needed: 0, useless: 0, malicious: 0 };
    for (const c of enrichedConnections) {
      if (counts[c._cls.riskCategory] !== undefined) {
        counts[c._cls.riskCategory]++;
      }
    }
    return counts;
  }, [enrichedConnections]);

  const filteredConnections = useMemo(() => {
    return enrichedConnections.filter(c => {
      if (categoryFilter !== 'all' && c._cls.riskCategory !== categoryFilter) {
        return false;
      }
      if (!connFilter) return true;
      const q = connFilter.toLowerCase();
      const pName = safeText(c.processName || c.ProcessName, '').toLowerCase();
      const rAddr = safeText(c.remoteAddress || c.RemoteAddress, '').toLowerCase();
      const lAddr = safeText(c.localAddress || c.LocalAddress, '').toLowerCase();
      const lPort = String(c.localPort || c.LocalPort || '');
      const rPort = String(c.remotePort || c.RemotePort || '');
      const pidStr = String(c.pid ?? c.PID ?? c.OwningProcess ?? '');
      const stateStr = safeText(c.state || c.State, '').toLowerCase();
      const reasonStr = (c._cls.classificationReason || '').toLowerCase();
      const signerStr = (c._cls.signerName || '').toLowerCase();
      return (
        pName.includes(q) ||
        rAddr.includes(q) ||
        lAddr.includes(q) ||
        lPort.includes(q) ||
        rPort.includes(q) ||
        pidStr.includes(q) ||
        stateStr.includes(q) ||
        reasonStr.includes(q) ||
        signerStr.includes(q)
      );
    });
  }, [enrichedConnections, categoryFilter, connFilter]);

  const connPathByPid = useMemo(() => {
    const map = new Map();
    for (const c of connections) {
      const p = Number(c.pid ?? c.PID ?? c.OwningProcess);
      const pathVal = safeText(c.processPath || c.ProcessPath, '');
      if (p > 0 && pathVal && !map.has(p)) {
        map.set(p, pathVal);
      }
    }
    return map;
  }, [connections]);

  const sortedAppBandwidth = useMemo(() => {
    const list = Array.isArray(appBandwidth?.processes) ? [...appBandwidth.processes] : [];
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const factor = appBwSort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (appBwSort.key === 'name') {
        return factor * collator.compare(safeText(a.name, ''), safeText(b.name, ''));
      }
      const va = Number(a[appBwSort.key]) || 0;
      const vb = Number(b[appBwSort.key]) || 0;
      return factor * (va - vb);
    });
    return list;
  }, [appBandwidth, appBwSort]);

  const handleTogglePerAppBandwidth = async (e) => {
    const checked = Boolean(e.target.checked);
    setEnablePerAppBandwidth(checked);
    if (!checked) {
      setAppBandwidth({ etwStatus: -1, processes: [], updatedAt: 0 });
    }
    try {
      await window.electronAPI?.updateTraySettings?.({ enablePerAppBandwidth: checked });
    } catch {}
  };

  const handleSortAppBw = (colKey, colLabel) => {
    const nextDir = appBwSort.key === colKey && appBwSort.dir === 'asc' ? 'desc' : (appBwSort.key === colKey ? 'asc' : (colKey === 'name' ? 'asc' : 'desc'));
    setAppBwSort({ key: colKey, dir: nextDir });
    const dirWord = nextDir === 'asc' ? 'ascending' : 'descending';
    setAppBwSortStatus(`Sorted by ${colLabel}, ${dirWord}, ${sortedAppBandwidth.length} rows`);
  };

  const handleEnableStandaloneEtw = async () => {
    try {
      if (!isAdmin && window.electronAPI?.restartAsAdmin) {
        onLog?.({
          title: 'Restarting as Administrator',
          type: 'info',
          message: 'Elevating via UAC to enable Microsoft-Windows-Kernel-Network ETW per-app bandwidth tracing...'
        });
        window.electronAPI.restartAsAdmin();
        return;
      }
      const res = await window.electronAPI?.enableStandaloneTelemetry?.();
      if (res?.requiresRelogon) {
        onLog?.({
          title: 'ETW Performance Log Users Configured',
          type: 'info',
          message: 'Added your user to Performance Log Users (S-1-5-32-559). Sign out and sign back into Windows for non-elevated ETW tracing.'
        });
      } else if (res?.addedToPerfLogUsers === false && res?.error) {
        onLog?.({ title: 'ETW Setup Failed', type: 'error', message: res.error });
      }
    } catch {}
  };

  return {
    subTab,
    setSubTab,
    adapters,
    selectedAdapter,
    setSelectedAdapter,
    publicIp,
    isLoadingAdapters,
    runningAction,
    actionStatuses,
    safetyTarget,
    setSafetyTarget,
    isCreatingCheckpoint,
    isLoadingConns,
    connFilter,
    setConnFilter,
    categoryFilter,
    setCategoryFilter,
    includeListening,
    setIncludeListening,
    killingPid,
    securityPolicy,
    guardAlerts,
    setGuardAlerts,
    enablePerAppBandwidth,
    appBandwidth,
    appBwSort,
    appBwSortStatus,
    currentAdapterData,
    troubleshooterActions,
    categoryCounts,
    filteredConnections,
    connPathByPid,
    sortedAppBandwidth,
    hasLastReport,
    reopenLastReport,
    refreshNetworkInfo,
    loadActiveConnections,
    loadSecurityPolicy,
    handleKillConnection,
    handleBlockAndPrevent,
    handleReenableFalsePositive,
    handleMarkFalsePositive,
    handleRevokeTrust,
    triggerActionWithSafety,
    triggerRunAllWithSafety,
    handleConfirmCheckpointAndProceed,
    handleTogglePerAppBandwidth,
    handleSortAppBw,
    handleEnableStandaloneEtw
  };
}
