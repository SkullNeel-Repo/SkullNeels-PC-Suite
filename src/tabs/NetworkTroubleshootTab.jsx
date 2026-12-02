import React, { useState, useEffect, useMemo } from 'react';
import { 
  Network, 
  Wifi, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Zap,
  ShieldAlert,
  ShieldCheck,
  ShieldBan,
  Radio,
  PowerOff,
  Search,
  Filter,
  Trash2,
  Lock,
  RotateCcw,
  Flame,
  AlertTriangle,
  Activity,
  ArrowUpDown
} from 'lucide-react';
import SafetyCheckpointModal from '../components/SafetyCheckpointModal';
import ForgedIcon from '../components/ForgedIcon';
import SubTabBar from '../components/SubTabBar';
import AdvancedToolsTab from './AdvancedToolsTab';
import { useActionModal } from '../context/ActionModalContext';
import { getTabCache, patchTabCache } from '../utils/tabDataCache';

function safeText(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return fallback;
  const s = String(val).trim();
  return s === '[object Object]' ? fallback : s;
}

function toArray(val) {
  if (!val) return [];
  const raw = Array.isArray(val) ? val : [val];
  return raw.map(v => safeText(v, '')).filter(Boolean);
}

const FALLBACK_MANDATORY = new Set([
  'system', 'idle', 'registry', 'memory compression', 'svchost', 'lsass',
  'csrss', 'services', 'wininit', 'smss', 'winlogon', 'dwm', 'explorer',
  'msmpeng', 'securityhealthservice', 'electron'
]);
const FALLBACK_USELESS = new Set([
  'diagtrack', 'compattelrunner', 'googleupdate', 'microsoftedgeupdate',
  'nvtelemetrycontainer', 'phoneexperiencehost', 'widgets', 'widgetservice',
  'adobegcclient', 'gamebar'
]);

function normalizeConnClassification(conn, policy) {
  if (!conn || typeof conn !== 'object') conn = {};
  const rawPid = conn.pid ?? conn.PID ?? conn.OwningProcess;
  const numericPid = Number(rawPid) || 0;
  const procName = safeText(conn.processName, '') || safeText(conn.ProcessName, 'System');
  const procKey = procName.toLowerCase().replace(/\.exe$/i, '');
  const procPath = safeText(conn.processPath, '') || safeText(conn.ProcessPath, '');
  const pathKey = procPath.toLowerCase();

  const rawCat = safeText(conn.riskCategory, '');
  const trustedMatch = (policy?.trustedFalsePositives || []).some(t =>
    (t.processPath && pathKey && t.processPath.toLowerCase() === pathKey) ||
    (!pathKey && t.processName && t.processName.toLowerCase().replace(/\.exe$/i, '') === procKey)
  );
  const blockedMatch = (policy?.blocked || []).some(b =>
    (b.processPath && pathKey && b.processPath.toLowerCase() === pathKey) ||
    (!pathKey && b.processName && b.processName.toLowerCase().replace(/\.exe$/i, '') === procKey)
  );

  let riskCategory = ['mandatory', 'needed', 'useless', 'malicious'].includes(rawCat) ? rawCat : '';
  if (!riskCategory) {
    if (blockedMatch) riskCategory = 'malicious';
    else if (trustedMatch) riskCategory = 'needed';
    else if (numericPid <= 4 || FALLBACK_MANDATORY.has(procKey)) riskCategory = 'mandatory';
    else if (FALLBACK_USELESS.has(procKey)) riskCategory = 'useless';
    else riskCategory = 'needed';
  }

  const labelMap = {
    mandatory: 'MANDATORILY REQUIRED',
    needed: 'NEEDED',
    useless: 'USELESS',
    malicious: blockedMatch || conn.isBlocked ? 'BLOCKED / HARMFUL' : 'HARMFUL / SUSPICIOUS'
  };
  const recMap = {
    mandatory: 'DO NOT TERMINATE',
    needed: 'KEEP RUNNING',
    useless: 'SAFE TO TERMINATE',
    malicious: blockedMatch || conn.isBlocked ? 'RE-ENABLE IF FALSE POSITIVE' : 'TERMINATE & BLOCK'
  };
  const defaultReasonMap = {
    mandatory: 'Core Windows kernel/network or essential security process.',
    needed: 'Active user application or verified software.',
    useless: 'Background telemetry, updater, or non-essential helper.',
    malicious: 'High-risk behavior, untrusted staging path, or dangerous outbound port detected.'
  };

  return {
    riskCategory,
    classificationLabel: safeText(conn.classificationLabel, labelMap[riskCategory]),
    recommendedAction: safeText(conn.recommendedAction, recMap[riskCategory]),
    classificationReason: safeText(conn.classificationReason, defaultReasonMap[riskCategory]),
    signerStatus: safeText(conn.signerStatus, ''),
    signerName: safeText(conn.signerName, '') || safeText(conn.company, ''),
    description: safeText(conn.description, ''),
    isCoreProtected: typeof conn.isCoreProtected === 'boolean' ? conn.isCoreProtected : (riskCategory === 'mandatory' || numericPid <= 4),
    isBlocked: Boolean(conn.isBlocked || blockedMatch),
    isFalsePositiveTrusted: Boolean(conn.isFalsePositiveTrusted || trustedMatch)
  };
}

const TIER_STYLES = {
  mandatory: {
    card: 'bg-[#09111b] border border-[#1b2e42] border-l-4 border-l-cyan-400',
    dot: 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]',
    badge: 'bg-cyan-950/80 text-cyan-300 border border-cyan-500/45',
    verdict: 'text-cyan-300 bg-cyan-950/40 border-cyan-500/30',
    icon: ShieldCheck
  },
  needed: {
    card: 'bg-[#091311] border border-[#173028] border-l-4 border-l-emerald-400',
    dot: 'bg-emerald-400 shadow-[0_0_8px_#10b981]',
    badge: 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/45',
    verdict: 'text-emerald-300 bg-emerald-950/40 border-emerald-500/30',
    icon: CheckCircle2
  },
  useless: {
    card: 'bg-[#14100a] border border-[#382914] border-l-4 border-l-amber-400',
    dot: 'bg-amber-400 shadow-[0_0_8px_#f59e0b]',
    badge: 'bg-amber-950/80 text-amber-300 border border-amber-500/45',
    verdict: 'text-amber-300 bg-amber-950/40 border-amber-500/30',
    icon: Flame
  },
  malicious: {
    card: 'bg-[#190a10] border border-rose-500/45 border-l-4 border-l-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.12)]',
    dot: 'bg-rose-500 shadow-[0_0_10px_#f43f5e] animate-pulse',
    badge: 'bg-rose-950/90 text-rose-200 border border-rose-500/70',
    verdict: 'text-rose-200 bg-rose-950/60 border-rose-500/50',
    icon: ShieldAlert
  }
};

export default function NetworkTroubleshootTab({ onLog, isAdmin, initialSubTab = 'sockets', subTabKey = 0 }) {
  const { runActionModal, showToast, hasLastReport, reopenLastReport } = useActionModal();
  const [subTab, setSubTab] = useState(
    ['sockets', 'repair', 'wifi'].includes(initialSubTab) ? initialSubTab : 'sockets'
  );

  useEffect(() => {
    if (['sockets', 'repair', 'wifi'].includes(initialSubTab)) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabKey]);
  const [adapters, setAdapters] = useState(() => getTabCache('network')?.adapters || []);
  const [selectedAdapter, setSelectedAdapter] = useState(() => getTabCache('network')?.selectedAdapter || '');
  const [publicIp, setPublicIp] = useState(() => getTabCache('network')?.publicIp || 'Fetching...');
  const [isLoadingAdapters, setIsLoadingAdapters] = useState(false);
  const [runningAction, setRunningAction] = useState(null);
  const [actionStatuses, setActionStatuses] = useState({});

  // Safety Checkpoint state
  const [safetyTarget, setSafetyTarget] = useState(null); // { name, desc, execute }
  const [isCreatingCheckpoint, setIsCreatingCheckpoint] = useState(false);

  // Active Network Connections & Security Guard state
  const [connections, setConnections] = useState(() => getTabCache('network')?.connections || []);
  const [isLoadingConns, setIsLoadingConns] = useState(false);
  const [connFilter, setConnFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all'); // all | mandatory | needed | useless | malicious
  const [includeListening, setIncludeListening] = useState(() => Boolean(getTabCache('network')?.includeListening));
  const [killingPid, setKillingPid] = useState(null);
  const [securityPolicy, setSecurityPolicy] = useState(() => getTabCache('network')?.securityPolicy || { blocked: [], trustedFalsePositives: [] });
  const [guardAlerts, setGuardAlerts] = useState([]);

  // Opt-in User-Mode ETW Per-App Live Bandwidth state
  const [enablePerAppBandwidth, setEnablePerAppBandwidth] = useState(false);
  const [appBandwidth, setAppBandwidth] = useState({ etwStatus: -1, processes: [], updatedAt: 0 });
  const [appBwSort, setAppBwSort] = useState({ key: 'rxBps', dir: 'desc' });
  const [appBwSortStatus, setAppBwSortStatus] = useState('');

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
      if (!Array.isArray(caught) || caught.length === 0) return;
      const names = caught.map(c => safeText(c.processName, `PID ${c.pid}`)).join(', ');
      setGuardAlerts(prev => [
        { id: Date.now(), text: `Active Guard auto-stopped blocked executable: ${names}`, items: caught },
        ...prev.slice(0, 4)
      ]);
      onLog({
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

  const refreshNetworkInfo = async (force = true) => {
    const cached = getTabCache('network');
    if (force || !cached?.adapters?.length) setIsLoadingAdapters(true);
    try {
      if (window.electronAPI) {
        const pAdapters = Promise.resolve(window.electronAPI.getAdapters?.()).then((rawList) => {
          const adpList = Array.isArray(rawList) ? rawList.filter(Boolean) : [];
          setAdapters(adpList);
          patchTabCache('network', { adapters: adpList });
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
          setPublicIp(ipStr);
          patchTabCache('network', { publicIp: ipStr });
        }).catch(() => {});

        await Promise.all([pAdapters, pIp]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingAdapters(false);
    }
  };

  const loadActiveConnections = async (force = true) => {
    const cached = getTabCache('network');
    const hasWarm = Boolean(cached?.connections?.length && cached.includeListening === includeListening);
    if (force || !hasWarm) setIsLoadingConns(true);
    try {
      if (window.electronAPI?.getActiveConnections) {
        const rawConns = await window.electronAPI.getActiveConnections({ includeListening });
        const list = Array.isArray(rawConns) ? rawConns.filter(Boolean) : [];
        setConnections(list);
        patchTabCache('network', { connections: list, includeListening });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingConns(false);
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
        setSecurityPolicy(safePol);
        patchTabCache('network', { securityPolicy: safePol });
      }
    } catch (err) {
      console.error(err);
    }
  };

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
        iconName: 'network',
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
      iconName: 'network',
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
          const res = await window.electronAPI?.blockProcess?.({
            pid,
            processName: procName,
            processPath: procPath,
            reason
          });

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
      iconName: 'network',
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
        showToast({
          title: `Could Not Trust ${procName}`,
          statusLabel: 'FAILED',
          type: 'error',
          message: errMsg
        });
      }
    } catch (e) {
      onLog({ title: 'False Positive Error', type: 'error', message: e.message });
      showToast({
        title: 'Allowlist Error',
        statusLabel: 'ERROR',
        type: 'error',
        message: e.message || 'Could not update False Positive allowlist.'
      });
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
      showToast({
        title: 'Revoke Failed',
        statusLabel: 'ERROR',
        type: 'error',
        message: e.message || `Could not revoke trust for ${labelName}.`
      });
    }
  };

  const currentAdapterData = adapters.find(a => a.Name === selectedAdapter) || adapters[0];

  // The 5 core actions matching reference image
  const troubleshooterActions = [
    {
      id: 'flushdns',
      number: '01',
      title: 'Flush DNS Resolver Cache',
      description: 'Purges outdated or corrupt DNS lookup records to resolve domain resolution failures.',
      command: 'ipconfig /flushdns',
      fn: () => window.electronAPI.flushDns()
    },
    {
      id: 'renewip',
      number: '02',
      title: 'Release & Renew IP Address',
      description: 'Releases current DHCP lease and negotiates a fresh local IP address from your router.',
      command: 'ipconfig /release && ipconfig /renew',
      fn: () => window.electronAPI.releaseRenewIp(),
      requiresAdmin: true
    },
    {
      id: 'resetwinsock',
      number: '03',
      title: 'Reset Winsock Catalog',
      description: 'Restores Windows network socket API to clean defaults, resolving socket drops.',
      command: 'netsh winsock reset',
      fn: () => window.electronAPI.resetWinsock(),
      requiresAdmin: true
    },
    {
      id: 'resettcpip',
      number: '04',
      title: 'Reset TCP/IP Protocol Stack',
      description: 'Re-writes core TCP/IP stack registry keys to resolve stubborn Internet failure.',
      command: 'netsh int ip reset',
      fn: () => window.electronAPI.resetTcpIp(),
      requiresAdmin: true
    },
    {
      id: 'cleararp',
      number: '05',
      title: 'Clear ARP Address Cache',
      description: 'Purges local ARP gateway table to eliminate subnet routing conflicts.',
      command: 'netsh interface ip delete arpcache',
      fn: () => window.electronAPI.clearArp(),
      requiresAdmin: true
    }
  ];

  const triggerActionWithSafety = (action) => {
    // If the action rewrites Windows TCP/IP registry or Winsock catalog, prompt safety checkpoint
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

  const runNetworkActions = async (actions) => {
    if (!Array.isArray(actions) || actions.length === 0) return;
    const isBatch = actions.length > 1;
    const isStackReset = !isBatch && (actions[0].id === 'resettcpip' || actions[0].id === 'resetwinsock');

    if (!isBatch && !isStackReset) {
      const action = actions[0];
      setRunningAction(action.id);
      setActionStatuses(prev => ({ ...prev, [action.id]: 'running' }));
      onLog({
        title: action.title,
        command: action.command,
        type: 'info',
        message: `Executing: ${action.command}...`
      });

      try {
        const res = await action.fn();
        const isSuccess = Boolean(res?.success || res?.code === 0);
        const detailMsg = safeText(res?.details, '') || safeText(res?.stdout, '') || safeText(res?.stderr, '') || (isSuccess ? 'Command completed.' : 'Command failed.');
        setActionStatuses(prev => ({
          ...prev,
          [action.id]: isSuccess ? 'success' : 'error'
        }));
        onLog({
          title: action.title,
          command: action.command,
          type: isSuccess ? 'success' : 'error',
          message: detailMsg,
          output: res?.stdout || res?.stderr
        });
        showToast({
          title: action.title,
          statusLabel: isSuccess ? 'COMPLETED' : 'FAILED',
          type: isSuccess ? 'success' : 'error',
          message: detailMsg,
          requiresAdmin: !isSuccess && Boolean(action.requiresAdmin)
        });
        if (isSuccess && action.id === 'renewip') {
          setTimeout(() => refreshNetworkInfo(), 2500);
        }
      } catch (err) {
        setActionStatuses(prev => ({ ...prev, [action.id]: 'error' }));
        onLog({
          title: action.title,
          command: action.command,
          type: 'error',
          message: err.message
        });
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
      title: isBatch
        ? 'Network Stack Recovery — Full 5-Step Suite'
        : `Network Recovery: ${actions[0].title}`,
      subtitle: `${actions.length} Windows network stack command(s)`,
      iconName: 'network',
      mode: 'actions',
      steps: actions.map(a => ({
        id: a.id,
        name: a.title,
        detailBadge: a.command,
        pendingMessage: `Queued: ${a.command}`
      })),
      executor: async ({ startStep, finishStep, setNote, signal }) => {
        let shouldRefreshNet = false;
        for (let i = 0; i < actions.length; i++) {
          if (signal?.aborted) break;
          const action = actions[i];
          setRunningAction(action.id);
          setActionStatuses(prev => ({ ...prev, [action.id]: 'running' }));
          startStep(i, `Executing (${i + 1}/${actions.length}): ${action.command}...`);
          onLog({
            title: action.title,
            command: action.command,
            type: 'info',
            message: `Executing: ${action.command}...`
          });

          try {
            const res = await action.fn();
            const isSuccess = Boolean(res?.success || res?.code === 0);
            const detailMsg = safeText(res?.details, '') || safeText(res?.stdout, '') || safeText(res?.stderr, '') || (isSuccess ? 'Command completed.' : 'Command failed.');

            setActionStatuses(prev => ({
              ...prev,
              [action.id]: isSuccess ? 'success' : 'error'
            }));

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

            onLog({
              title: action.title,
              command: action.command,
              type: isSuccess ? 'success' : 'error',
              message: detailMsg,
              output: res?.stdout || res?.stderr
            });

            if (action.id === 'renewip') {
              shouldRefreshNet = true;
            }
          } catch (err) {
            setActionStatuses(prev => ({ ...prev, [action.id]: 'error' }));
            finishStep(i, {
              category: 'network',
              name: action.title,
              success: false,
              error: err.message,
              detailBadge: action.command,
              requiresAdmin: Boolean(action.requiresAdmin)
            });
            onLog({
              title: action.title,
              command: action.command,
              type: 'error',
              message: err.message
            });
          } finally {
            setRunningAction(null);
          }
        }
        if (shouldRefreshNet) {
          setNote('Refreshing network adapter IP & DNS status...');
          setTimeout(() => refreshNetworkInfo(), 2500);
        }
      }
    });
  };

  const handleConfirmCheckpointAndProceed = async () => {
    if (!safetyTarget) return;
    setIsCreatingCheckpoint(true);
    onLog({
      title: 'Creating Pre-Network-Reset Checkpoint',
      type: 'info',
      message: 'Creating Windows System Protection restore point before network resets...'
    });

    try {
      const desc = `PC Suite: Before ${safetyTarget.name}`;
      await window.electronAPI?.createRestorePoint?.(desc);
      onLog({
        title: 'Safety Checkpoint Created',
        type: 'success',
        message: `Restore snapshot "${desc}" created successfully.`
      });
    } catch (e) {
      console.error(e);
    } finally {
      setIsCreatingCheckpoint(false);
      const toRun = safetyTarget.execute;
      setSafetyTarget(null);
      if (toRun) toRun();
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

  const filteredConnections = enrichedConnections.filter(c => {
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
        onLog?.({
          title: 'ETW Setup Failed',
          type: 'error',
          message: res.error
        });
      }
    } catch {}
  };

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">

      {/* Auto-Populated Safety Checkpoint Modal */}
      <SafetyCheckpointModal
        isOpen={Boolean(safetyTarget)}
        actionName={safetyTarget?.name || 'Network Operation'}
        actionDescription={safetyTarget?.desc || 'This operation resets low-level Windows networking registry keys.'}
        isCreating={isCreatingCheckpoint}
        onConfirmWithCheckpoint={handleConfirmCheckpointAndProceed}
        onProceedWithout={() => {
          const toRun = safetyTarget?.execute;
          setSafetyTarget(null);
          if (toRun) toRun();
        }}
        onCancel={() => setSafetyTarget(null)}
      />

      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="min-w-0">
          <div className="flex items-center space-x-3">
            <ForgedIcon name="network" size={34} active />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                  Network & Socket Defense
                </h2>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  KERNEL NET
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Low-level TCP/IP stack resets, active socket guard, and saved Wi-Fi profile security.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasLastReport && (
            <button
              type="button"
              onClick={reopenLastReport}
              className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
            >
              LAST REPORT
            </button>
          )}
          <button
            onClick={refreshNetworkInfo}
            disabled={isLoadingAdapters}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAdapters ? 'animate-spin text-[#ff5500]' : ''}`} />
            <span>REFRESH ADAPTER</span>
          </button>

          <button
            onClick={triggerRunAllWithSafety}
            disabled={runningAction !== null}
            className="flex items-center space-x-1.5 px-4 py-1.5 rounded-xl text-xs font-mono font-extrabold uppercase tracking-wider transition cursor-pointer chrono-btn whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>RUN ALL 5 FIXES</span>
          </button>
        </div>
      </div>

      <SubTabBar
        tabs={[
          { id: 'sockets', label: 'Socket Guard & Inspector', icon: 'network', badge: `${filteredConnections.length} ACTIVE` },
          { id: 'repair', label: 'Adapter & IP Repairs', icon: 'network', badge: '5 FIXES' },
          { id: 'wifi', label: 'Wi-Fi Key Viewer', icon: 'wifi' }
        ]}
        activeId={subTab}
        onChange={setSubTab}
        ariaLabel="Network security and repair views"
      />

      {subTab === 'repair' && (
      <>
      {/* Network Adapter & IP Inspector Plate */}
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#1b2230] pb-3">
          <div className="flex items-center space-x-2">
            <Wifi className="w-4 h-4 text-emerald-400" />
            <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">
              ACTIVE HARDWARE ADAPTER:
            </span>
            {adapters.length > 0 && (
              <select
                value={selectedAdapter}
                onChange={(e) => setSelectedAdapter(e.target.value)}
                className="bg-[#07090e] border border-[#1b2230] text-slate-200 text-xs font-mono font-bold rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#ff5500] cursor-pointer"
              >
                {adapters.map((adp, idx) => {
                  const adpName = safeText(adp?.Name, `Adapter ${idx + 1}`);
                  const adpDesc = safeText(adp?.InterfaceDescription, 'Ethernet');
                  return (
                    <option key={`${adpName}-${idx}`} value={adpName} className="bg-[#0c0f16]">
                      {adpName} ({adpDesc})
                    </option>
                  );
                })}
              </select>
            )}
            {safeText(currentAdapterData?.LinkSpeed) && (
              <span className="text-[10px] bg-black/60 text-emerald-400 font-mono px-2 py-0.5 rounded border border-white/5">
                {safeText(currentAdapterData.LinkSpeed)}
              </span>
            )}
          </div>

          <div className="flex items-center space-x-2 text-xs font-mono">
            <span className="text-slate-500 uppercase text-[10px] font-bold">Public IP:</span>
            <span className="font-bold text-white bg-black/80 border border-white/10 px-2 py-0.5 rounded-md">
              {safeText(publicIp, 'Unavailable')}
            </span>
          </div>
        </div>

        {currentAdapterData ? (
          <div className="space-y-3">
            {/* Top Row: Local IP, Gateway, MAC */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
              <div className="chrono-well p-3 rounded-xl space-y-1">
                <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">Local IPv4 Address</span>
                <span className="font-bold text-white text-sm block">
                  {toArray(currentAdapterData.IPv4).join(', ') || 'N/A'}
                </span>
              </div>
              <div className="chrono-well p-3 rounded-xl space-y-1">
                <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">Default Gateway (Router)</span>
                <span className="font-bold text-white text-sm block">
                  {toArray(currentAdapterData.DefaultGateway).join(', ') || 'None (DHCP)'}
                </span>
              </div>
              <div className="chrono-well p-3 rounded-xl space-y-1">
                <span className="text-slate-500 text-[10px] uppercase font-sans font-bold block">MAC Hardware Address</span>
                <span className="text-slate-300 block text-xs mt-0.5">
                  {safeText(currentAdapterData.MacAddress, 'N/A')}
                </span>
              </div>
            </div>

            {/* Bottom Row: Full Visible Active DNS Resolvers */}
            <div className="chrono-well p-3 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-xs font-mono font-bold uppercase tracking-wider">
                  Active Resolver Configuration
                </span>
                {(() => {
                  const dnsList = toArray(currentAdapterData.DnsIPv4 || currentAdapterData.DnsServers);
                  const isNextDns = dnsList.some(ip => ip.startsWith('45.90.'));
                  const isCloudflare = dnsList.includes('1.1.1.1');

                  if (isNextDns) {
                    return (
                      <span className="text-[10px] bg-emerald-950/80 text-emerald-300 border border-emerald-500/60 px-2 py-0.5 rounded font-mono font-bold">
                        NextDNS Private Profile
                      </span>
                    );
                  }
                  if (isCloudflare) {
                    return (
                      <span className="text-[10px] bg-blue-950/80 text-blue-300 border border-blue-500/60 px-2 py-0.5 rounded font-mono font-bold">
                        Cloudflare (1.1.1.1)
                      </span>
                    );
                  }
                  return (
                    <span className="text-[10px] bg-slate-900 text-slate-400 border border-slate-700 px-2 py-0.5 rounded font-mono">
                      Router DHCP Default
                    </span>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs font-mono">
                <div className="bg-black/60 p-2 rounded-lg border border-white/5">
                  <span className="text-slate-500 text-[10px] uppercase font-semibold block mb-1">IPv4 DNS Servers:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {toArray(currentAdapterData.DnsIPv4).length > 0 ? (
                      toArray(currentAdapterData.DnsIPv4).map((ip, idx) => (
                        <span key={idx} className="bg-[#0f1926] border border-emerald-500/30 text-emerald-300 px-2 py-0.5 rounded font-bold text-xs select-all">
                          {ip}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500 text-xs">Assigned via DHCP</span>
                    )}
                  </div>
                </div>

                <div className="bg-black/60 p-2 rounded-lg border border-white/5">
                  <span className="text-slate-500 text-[10px] uppercase font-semibold block mb-1">IPv6 DNS Servers:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {toArray(currentAdapterData.DnsIPv6).length > 0 ? (
                      toArray(currentAdapterData.DnsIPv6).map((ip, idx) => (
                        <span key={idx} className="bg-[#0f1926] border border-cyan-500/30 text-cyan-300 px-2 py-0.5 rounded font-bold text-xs select-all break-all">
                          {ip}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500 text-xs">None configured</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500 py-1">No active network adapters detected.</div>
        )}
      </div>

      {/* 5 Core Troubleshooter Cards as Hardware Rack-mount Switches */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest">
            WINDOWS NETWORK RECOVERY MATRIX
          </h3>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {troubleshooterActions.map((action) => {
            const status = actionStatuses[action.id];
            const isRunning = runningAction === action.id;

            return (
              <div
                key={action.id}
                className="chrono-plate rounded-xl p-4 transition-all flex items-center justify-between hover:border-slate-700"
              >
                <div className="space-y-1 pr-4">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-xs font-bold text-[#ff5500] bg-[#ff5500]/10 px-1.5 py-0.2 rounded border border-[#ff5500]/30">
                      {action.number}
                    </span>
                    <h3 className="text-xs font-bold text-white tracking-wide">
                      {action.title}
                    </h3>
                    {action.requiresAdmin && !isAdmin && (
                      <span className="text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.2 rounded font-mono">
                        ADMIN REQUIRED
                      </span>
                    )}
                    {status === 'success' && (
                      <span className="flex items-center space-x-1 text-[11px] text-emerald-400 font-mono font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>COMPLETED</span>
                      </span>
                    )}
                    {status === 'error' && (
                      <span className="flex items-center space-x-1 text-[11px] text-rose-400 font-mono font-bold">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>FAILED</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed max-w-xl">
                    {action.description}
                  </p>

                  <div className="pt-0.5">
                    <span className="font-mono text-[11px] text-slate-300 bg-black/60 px-2 py-0.5 rounded border border-white/5">
                      {action.command}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 pl-2">
                  <button
                    onClick={() => triggerActionWithSafety(action)}
                    disabled={isRunning || runningAction !== null}
                    className={`min-w-[84px] h-9 px-4 rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                      isRunning 
                        ? 'chrono-btn opacity-80 cursor-wait' 
                        : 'chrono-btn'
                    }`}
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>...</span>
                      </>
                    ) : (
                      <span>RUN</span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </>
      )}

      {/* ACTIVE NETWORK CONNECTIONS & ACTIVE SOCKET INSPECTOR */}
      {subTab === 'sockets' && (
      <div className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-4 border-t border-t-[#ff5500]/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#ff5500]/15 border border-[#ff5500]/40 flex items-center justify-center text-[#ff5500] shadow-[0_0_12px_rgba(255,85,0,0.25)] shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">
                  Active Connections & Socket Guard
                </h3>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  {filteredConnections.length} ACTIVE
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect outbound TCP sockets, correlate process PIDs, and terminate rogue network apps.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => setIncludeListening(!includeListening)}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
                includeListening
                  ? 'bg-[#15202d] border-cyan-500/60 text-cyan-300'
                  : 'chrono-btn-subtle text-slate-300 hover:text-white'
              }`}
            >
              {includeListening ? 'All Sockets + Listen' : 'Established Only'}
            </button>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={connFilter}
                onChange={(e) => setConnFilter(e.target.value)}
                placeholder="Filter process or port..."
                className="bg-[#07090e] border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-[#ff5500] w-44"
              />
            </div>

            <button
              onClick={() => {
                loadActiveConnections(true);
                loadSecurityPolicy();
              }}
              disabled={isLoadingConns}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingConns ? 'animate-spin text-[#ff5500]' : ''}`} />
              <span>SCAN</span>
            </button>
          </div>
        </div>

        {/* Distinguishability Filter Strip + Termination Judgment Guide */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
                  categoryFilter === 'all'
                    ? 'bg-[#ff5500]/15 border-[#ff5500]/60 text-[#ff8844]'
                    : 'chrono-btn-subtle text-slate-400 hover:text-white'
                }`}
              >
                ALL SOCKETS ({categoryCounts.all})
              </button>

              <button
                type="button"
                onClick={() => setCategoryFilter('mandatory')}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                  categoryFilter === 'mandatory'
                    ? 'bg-cyan-950/80 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                    : 'bg-cyan-950/25 border-cyan-500/25 text-cyan-300/80 hover:border-cyan-400/60'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                <span>OS REQUIRED ({categoryCounts.mandatory})</span>
              </button>

              <button
                type="button"
                onClick={() => setCategoryFilter('needed')}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                  categoryFilter === 'needed'
                    ? 'bg-emerald-950/80 border-emerald-400 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                    : 'bg-emerald-950/25 border-emerald-500/25 text-emerald-300/80 hover:border-emerald-400/60'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>NEEDED ({categoryCounts.needed})</span>
              </button>

              <button
                type="button"
                onClick={() => setCategoryFilter('useless')}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                  categoryFilter === 'useless'
                    ? 'bg-amber-950/80 border-amber-400 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                    : 'bg-amber-950/25 border-amber-500/25 text-amber-300/80 hover:border-amber-400/60'
                }`}
              >
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>BLOAT ({categoryCounts.useless})</span>
              </button>

              <button
                type="button"
                onClick={() => setCategoryFilter('malicious')}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition cursor-pointer border flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                  categoryFilter === 'malicious'
                    ? 'bg-rose-950/90 border-rose-400 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.28)]'
                    : categoryCounts.malicious > 0
                      ? 'bg-rose-950/45 border-rose-500/60 text-rose-200 animate-pulse'
                      : 'bg-rose-950/20 border-rose-500/25 text-rose-300/80 hover:border-rose-400/60'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                <span>HIGH RISK ({categoryCounts.malicious})</span>
              </button>
            </div>

            <div className="text-[10px] font-mono text-slate-400 flex items-center space-x-3">
              <span className="text-cyan-300">■ Keep (OS Core)</span>
              <span className="text-emerald-300">■ Keep (App)</span>
              <span className="text-amber-300">■ Safe to End (Bloat)</span>
              <span className="text-rose-300">■ Block & Prevent</span>
            </div>
          </div>

          {guardAlerts.length > 0 && (
            <div className="bg-rose-950/45 border border-rose-500/45 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs font-mono text-rose-200">
              <div className="flex items-center space-x-2">
                <ShieldBan className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{safeText(guardAlerts[0]?.text, 'Active Guard stopped a blocked process.')}</span>
              </div>
              <button
                type="button"
                onClick={() => setGuardAlerts([])}
                className="text-[10px] px-2 py-0.5 rounded bg-black/50 text-slate-300 hover:text-white cursor-pointer"
              >
                DISMISS
              </button>
            </div>
          )}
        </div>

        {/* Opt-In Live Per-App Bandwidth (User-Mode ETW) */}
        <div className="chrono-well rounded-xl p-3.5 border border-white/[0.08] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2.5 min-h-[36px] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(enablePerAppBandwidth)}
                onChange={handleTogglePerAppBandwidth}
                className="w-4 h-4 accent-[#ff5500] rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ff5500] focus-visible:outline-offset-2"
              />
              <Activity className={`w-4 h-4 ${enablePerAppBandwidth ? 'text-[#22f3c4]' : 'text-slate-500'}`} />
              <span className="text-xs font-extrabold text-white uppercase tracking-wider">
                Live Per-App Bandwidth (User-Mode ETW)
              </span>
            </label>
            <span className={`text-[10px] font-mono px-2.5 py-1 rounded-lg border ${
              enablePerAppBandwidth
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                : 'bg-black/45 border-white/10 text-slate-400'
            }`}>
              {enablePerAppBandwidth
                ? `ETW ACTIVE • ${sortedAppBandwidth.length} APP${sortedAppBandwidth.length === 1 ? '' : 'S'}`
                : 'OFF (0% CPU) — Opt-in Microsoft-Windows-Kernel-Network'}
            </span>
          </div>

          {enablePerAppBandwidth && appBandwidth?.etwStatus === 5 && (
            <div className="bg-amber-950/45 border border-amber-500/45 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-amber-200">
              <div>
                <div className="font-bold text-amber-300">
                  ETW Access Denied (etwStatus: 5) — Administrator Required
                </div>
                <div className="text-[11px] text-amber-200/80 mt-0.5">
                  Windows user-mode Microsoft-Windows-Kernel-Network ETW requires Administrator privileges to capture per-PID network byte counters.
                </div>
              </div>
              <button
                type="button"
                onClick={handleEnableStandaloneEtw}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-[11px] font-bold cursor-pointer shrink-0"
              >
                {isAdmin ? 'Retry ETW Session' : 'Restart as Administrator'}
              </button>
            </div>
          )}

          {enablePerAppBandwidth && appBandwidth?.etwStatus !== 5 && (
            <>
              <div role="status" className="sr-only">{appBwSortStatus}</div>
              <div
                role="region"
                aria-labelledby="app-bw-caption"
                tabIndex={0}
                className="overflow-x-auto max-h-64 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/35"
              >
                <table className="w-full min-w-[680px] text-left border-collapse font-mono text-xs">
                  <caption id="app-bw-caption" className="sr-only">
                    Live Per-App Bandwidth (User-Mode ETW)
                  </caption>
                  <thead className="sticky top-0 bg-[#0b1019] border-b border-white/10 text-[10px] uppercase text-slate-400 z-10">
                    <tr>
                      {[
                        { key: 'name', label: 'Process', align: 'left' },
                        { key: 'pid', label: 'PID', align: 'right' },
                        { key: 'rxBps', label: 'Download', align: 'right' },
                        { key: 'txBps', label: 'Upload', align: 'right' },
                        { key: 'sessionTotal', label: 'Session Total', align: 'right' }
                      ].map((col) => {
                        const isSorted = appBwSort.key === col.key;
                        return (
                          <th
                            key={col.key}
                            scope="col"
                            aria-sort={isSorted ? (appBwSort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                            className="p-0"
                          >
                            <button
                              type="button"
                              aria-description="Sortable"
                              onClick={() => handleSortAppBw(col.key, col.label)}
                              className={`w-full min-h-[32px] px-3 py-1.5 flex items-center gap-1.5 hover:text-white hover:bg-white/[0.04] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ff5500] focus-visible:outline-offset-[-2px] ${
                                col.align === 'right' ? 'justify-end' : 'justify-start'
                              } ${isSorted ? 'text-[#ff7029] font-extrabold' : 'text-slate-400 font-bold'}`}
                            >
                              <span>{col.label}</span>
                              <ArrowUpDown className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                            </button>
                          </th>
                        );
                      })}
                      <th scope="col" className="px-3 py-1.5 text-right font-bold text-slate-400">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {sortedAppBandwidth.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-4 text-center text-slate-500 text-[11px]">
                          Listening on Microsoft-Windows-Kernel-Network ETW — network activity will appear here as apps send or receive packets.
                        </td>
                      </tr>
                    ) : (
                      sortedAppBandwidth.map((row) => {
                        const isProtected = Boolean(row.protected || row.pid <= 4);
                        const resolvedPath = connPathByPid.get(row.pid) || '';
                        const syntheticConn = {
                          pid: row.pid,
                          processName: row.name,
                          processPath: resolvedPath,
                          classificationReason: 'Observed in Live Per-App Bandwidth (User-Mode ETW) monitor.'
                        };
                        return (
                          <tr key={row.pid} className="hover:bg-white/[0.03] transition">
                            <td className="px-3 py-2 text-white font-bold">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate max-w-[180px]" title={resolvedPath || row.name}>
                                  {row.name}
                                </span>
                                {isProtected && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-950/75 text-cyan-300 border border-cyan-500/40 uppercase shrink-0">
                                    PROTECTED
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right text-slate-400">{row.pid}</td>
                            <td className="px-3 py-2 text-right text-[#22f3c4] font-bold">{row.downFormattedText}</td>
                            <td className="px-3 py-2 text-right text-[#ff7029] font-bold">{row.upFormattedText}</td>
                            <td className="px-3 py-2 text-right text-slate-200">{row.sessionTotalText}</td>
                            <td className="px-3 py-2 text-right">
                              {isProtected ? (
                                <button
                                  type="button"
                                  disabled
                                  title="Protected OS, anti-cheat, or game launcher process — Kill & Block disabled"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-950/35 text-cyan-400/70 border border-cyan-500/25 text-[10px] font-bold uppercase cursor-not-allowed"
                                >
                                  <Lock className="w-3 h-3" />
                                  <span>PROTECTED</span>
                                </button>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={killingPid === row.pid}
                                    onClick={() => handleKillConnection(syntheticConn)}
                                    title={`Terminate PID ${row.pid} (${row.name})`}
                                    className="px-2 py-1 rounded bg-rose-950/50 hover:bg-rose-900/75 border border-rose-700/50 text-rose-300 hover:text-white text-[10px] font-bold uppercase cursor-pointer"
                                  >
                                    Kill
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleBlockAndPrevent(syntheticConn)}
                                    title={`Terminate & block ${row.name}`}
                                    className="px-2 py-1 rounded bg-black/50 hover:bg-rose-950/75 border border-white/10 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 text-[10px] font-bold uppercase cursor-pointer"
                                  >
                                    Block
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Socket Table */}
        <div className="grid grid-cols-1 2xl:grid-cols-2 gap-2.5 max-h-[54vh] overflow-y-auto pr-1">
          {isLoadingConns ? (
            <div className="chrono-well p-6 rounded-xl text-center text-xs text-slate-400 font-mono flex items-center justify-center space-x-2 2xl:col-span-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#ff5500]" />
              <span>Inspecting TCP Sockets, Digital Signatures & Threat Signals...</span>
            </div>
          ) : filteredConnections.length === 0 ? (
            <div className="chrono-well p-6 rounded-xl text-center text-xs text-slate-500 font-mono 2xl:col-span-2">
              No active TCP connections matching current category or filter.
            </div>
          ) : (
            filteredConnections.map((conn, idx) => {
              const rawPid = conn.pid ?? conn.PID ?? conn.OwningProcess;
              const pid = typeof rawPid === 'number' || (typeof rawPid === 'string' && rawPid.trim() !== '') ? rawPid : '-';
              const numericPid = Number(pid) || 0;
              const procName = safeText(conn.processName, '') || safeText(conn.ProcessName, 'System');
              const localAddr = safeText(conn.localAddress, '') || safeText(conn.LocalAddress, '0.0.0.0');
              const localPort = safeText(conn.localPort, '') || safeText(conn.LocalPort, '0');
              const remoteAddr = safeText(conn.remoteAddress, '') || safeText(conn.RemoteAddress, '0.0.0.0');
              const remotePort = safeText(conn.remotePort, '') || safeText(conn.RemotePort, '0');
              const state = safeText(conn.state, '') || safeText(conn.State, 'ESTABLISHED');
              const memory = Number(conn.memoryMB || conn.MemoryMB) || 0;
              const procPath = safeText(conn.processPath, '') || safeText(conn.ProcessPath, '');
              const isLoopback = Boolean(conn.isLoopback || conn.IsLoopback);
              const isKilling = killingPid === pid;

              const cls = conn._cls;
              const tier = TIER_STYLES[cls.riskCategory] || TIER_STYLES.needed;
              const TierIcon = tier.icon;
              const isEstablished = String(state).toLowerCase() === 'established';
              const isListen = String(state).toLowerCase() === 'listen';

              const formatEndpoint = (addr, port) => {
                const safeAddr = (addr && String(addr).trim() && addr !== '-') ? String(addr).trim() : '0.0.0.0';
                const safePort = (port !== undefined && port !== null && String(port).trim() !== '') ? String(port).trim() : '*';
                const bracketed = safeAddr.includes(':') && !safeAddr.startsWith('[') ? `[${safeAddr}]` : safeAddr;
                return `${bracketed}:${safePort}`;
              };

              return (
                <div
                  key={`${localAddr}-${localPort}-${remoteAddr}-${remotePort}-${pid}-${idx}`}
                  className={`chrono-list-row p-3.5 rounded-xl flex items-start justify-between gap-3 font-mono text-xs transition ${tier.card}`}
                >
                  <div className="flex items-start space-x-3 min-w-0 flex-1">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${tier.dot}`} />
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-white text-xs tracking-wide" title={procPath}>
                          {procName}
                        </span>
                        <span className="text-[10px] text-slate-400 bg-black/80 px-1.5 py-0.2 rounded border border-white/5 font-bold">
                          PID {pid}
                        </span>
                        <span className={`inline-flex items-center space-x-1 text-[9px] font-extrabold px-2 py-0.5 rounded uppercase ${tier.badge}`}>
                          <TierIcon className="w-2.5 h-2.5 shrink-0" />
                          <span>{cls.classificationLabel}</span>
                        </span>
                        {cls.isFalsePositiveTrusted && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-950/70 text-cyan-300 border border-cyan-500/40 uppercase">
                            TRUSTED FP
                          </span>
                        )}
                        <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                          isEstablished
                            ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/60'
                            : isListen
                            ? 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/60'
                            : 'bg-amber-950/60 text-amber-400 border border-amber-800/60'
                        }`}>
                          {state}
                        </span>
                        {memory > 0 && (
                          <span className="text-[10px] text-slate-500">
                            ({memory} MB)
                          </span>
                        )}
                        {isLoopback && (
                          <span className="text-[9px] text-slate-500 bg-white/5 px-1 rounded">
                            LOOPBACK
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-300 truncate">
                        Local: <strong className="text-slate-100 select-all">{formatEndpoint(localAddr, localPort)}</strong>
                        <span className="mx-2 text-[#ff5500]">→</span>
                        Remote: <strong className="text-[#ff5500] select-all">{formatEndpoint(remoteAddr, remotePort)}</strong>
                        {cls.signerName && (
                          <span className="ml-2 text-[10px] text-slate-400">
                            • {cls.signerName}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded border uppercase shrink-0 ${tier.verdict}`}>
                          {cls.recommendedAction}
                        </span>
                        <span className="text-[10px] font-sans text-slate-400 leading-snug line-clamp-2" title={procPath || cls.classificationReason}>
                          {cls.classificationReason}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-col items-end space-y-1.5">
                    {cls.isCoreProtected || numericPid <= 4 ? (
                      <button
                        type="button"
                        disabled
                        title="Mandatorily Required Windows/System process — termination and blocking disabled to prevent system crash."
                        className="px-3 py-1.5 rounded-lg text-[10px] font-bold font-mono uppercase bg-cyan-950/35 text-cyan-400/70 border border-cyan-500/25 cursor-not-allowed flex items-center space-x-1"
                      >
                        <Lock className="w-3 h-3" />
                        <span>OS PROTECTED</span>
                      </button>
                    ) : (
                      <>
                        {cls.riskCategory === 'malicious' && !cls.isBlocked && (
                          <button
                            type="button"
                            onClick={() => handleBlockAndPrevent(conn)}
                            title={`Terminate ${procName} and block its executable + network access`}
                            className="px-3 py-1.5 rounded-lg text-[10px] font-extrabold font-mono uppercase bg-rose-600 hover:bg-rose-500 text-white border border-rose-400/60 shadow-[0_0_12px_rgba(244,63,94,0.35)] transition cursor-pointer flex items-center space-x-1"
                          >
                            <ShieldBan className="w-3 h-3" />
                            <span>BLOCK & PREVENT</span>
                          </button>
                        )}

                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => handleKillConnection(conn)}
                            disabled={isKilling}
                            title={`Terminate PID ${pid} (${procName})`}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold font-mono uppercase transition cursor-pointer flex items-center space-x-1 ${
                              cls.riskCategory === 'useless'
                                ? 'bg-amber-950/60 hover:bg-amber-900/80 border border-amber-500/50 text-amber-200 hover:text-white'
                                : 'bg-rose-950/45 hover:bg-rose-900/70 border border-rose-800/50 text-rose-300 hover:text-white'
                            }`}
                          >
                            {isKilling ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                            <span>{isKilling ? 'KILLING...' : 'TERMINATE'}</span>
                          </button>

                          {cls.riskCategory !== 'malicious' && (
                            <button
                              type="button"
                              onClick={() => handleBlockAndPrevent(conn)}
                              title={`Terminate & prevent ${procName} from launching or connecting again`}
                              className="px-2 py-1 rounded-lg text-[10px] font-bold font-mono uppercase bg-black/50 hover:bg-rose-950/70 border border-white/10 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 transition cursor-pointer flex items-center space-x-1"
                            >
                              <ShieldBan className="w-3 h-3" />
                              <span>BLOCK</span>
                            </button>
                          )}
                        </div>

                        {cls.riskCategory === 'malicious' && !cls.isBlocked && (
                          <button
                            type="button"
                            onClick={() => handleMarkFalsePositive(conn)}
                            title="False Positive? Mark safe and reclassify as NEEDED"
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold font-mono uppercase bg-emerald-950/50 hover:bg-emerald-900/70 border border-emerald-500/40 text-emerald-300 hover:text-white transition cursor-pointer flex items-center space-x-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>FALSE POSITIVE</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Prevented / Quarantined Executables & False Positive Recovery */}
        <div className="pt-3 border-t border-[#1b2230] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <ShieldBan className={`w-4 h-4 ${securityPolicy.blocked.length > 0 ? 'text-rose-400' : 'text-slate-500'}`} />
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-white">
                Quarantine Prevention Policy & False Positive Recovery
              </span>
              <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                securityPolicy.blocked.length > 0
                  ? 'bg-rose-950/70 text-rose-200 border-rose-500/45'
                  : 'bg-black/50 text-slate-400 border-white/10'
              }`}>
                {securityPolicy.blocked.length} PREVENTED
              </span>
              {securityPolicy.trustedFalsePositives.length > 0 && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded border bg-cyan-950/70 text-cyan-200 border-cyan-500/40">
                  {securityPolicy.trustedFalsePositives.length} TRUSTED FP
                </span>
              )}
            </div>
            <span className="text-[10px] font-mono text-slate-400">
              {securityPolicy.blocked.length > 0
                ? 'Active Guard armed — blocked executables cannot run. Proved safe? Click RE-ENABLE.'
                : 'No executables currently prevented. Click BLOCK on harmful sockets to prevent relaunch.'}
            </span>
          </div>

          {securityPolicy.blocked.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
              {securityPolicy.blocked.map((blk) => (
                <div
                  key={blk.id}
                  className="bg-rose-950/20 border border-rose-500/35 rounded-xl p-3 flex items-center justify-between gap-3 font-mono text-xs"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-rose-100">{safeText(blk.fileName, blk.processName)}</span>
                      {blk.aclApplied && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-500/40">
                          DISK EXEC LOCKED
                        </span>
                      )}
                      {blk.firewallApplied && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-500/40">
                          FIREWALL BLOCKED
                        </span>
                      )}
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/60 text-slate-400 border border-white/10">
                        ACTIVE GUARD
                      </span>
                    </div>
                    {safeText(blk.processPath) && (
                      <div className="text-[10px] text-slate-400 truncate" title={blk.processPath}>
                        {blk.processPath}
                      </div>
                    )}
                    <div className="text-[10px] font-sans text-rose-200/80 truncate">
                      {safeText(blk.reason, 'Quarantined from Network Lab')}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleReenableFalsePositive(blk)}
                    className="shrink-0 px-3 py-1.5 rounded-lg text-[10px] font-extrabold font-mono uppercase bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/60 text-emerald-200 hover:text-white transition cursor-pointer flex items-center space-x-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>RE-ENABLE (FALSE POSITIVE)</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {securityPolicy.trustedFalsePositives.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {securityPolicy.trustedFalsePositives.map((fp) => (
                <div
                  key={fp.id}
                  className="bg-cyan-950/20 border border-cyan-500/30 rounded-lg px-2.5 py-1.5 flex items-center space-x-2 text-[10px] font-mono"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="text-cyan-100 font-bold">{safeText(fp.fileName, fp.processName)}</span>
                  <span className="text-cyan-400/70">(False Positive Trusted)</span>
                  <button
                    type="button"
                    onClick={() => handleRevokeTrust(fp)}
                    className="ml-1 px-1.5 py-0.5 rounded bg-black/50 hover:bg-rose-950/60 text-slate-300 hover:text-rose-200 border border-white/10 cursor-pointer"
                  >
                    REVOKE
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {subTab === 'wifi' && (
        <AdvancedToolsTab embedded sectionMode="wifi" onLog={onLog} isAdmin={isAdmin} />
      )}

    </div>
  );
}
