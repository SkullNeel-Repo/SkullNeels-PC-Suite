import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Trash2, 
  Search, 
  CheckSquare, 
  Square, 
  Loader2,
  ShieldCheck,
  RefreshCw,
  Info,
  AlertTriangle
} from 'lucide-react';
import SafetyCheckpointModal from '../components/SafetyCheckpointModal';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import Icon3D from '../components/Icon3D';
import SafetyTierBadge from '../components/SafetyTierBadge';
import StickyActionBar from '../components/StickyActionBar';
import { useActionModal } from '../context/ActionModalContext';
import { useSafetyAndRig } from '../hooks/useSafetyAndRig';
import {
  ACTION_BADGE_MAP,
  analyzeTargetsConcurrently,
  executeCleanWithModal,
  formatBytes
} from '../utils/actionHelpers';
import { getTabCache, patchTabCache, setTabCache } from '../utils/tabDataCache';

export default function SystemCleanTab({ onLog, isAdmin, embedded = false }) {
  const { runActionModal, showToast, hasLastReport, reopenLastReport, backgroundTasks, runBackgroundTask } = useActionModal();
  const { resolveSafety } = useSafetyAndRig();
  const [targets, setTargets] = useState(() => getTabCache('clean:system')?.targets || []);
  const [selectedIds, setSelectedIds] = useState(() => new Set(getTabCache('clean:system')?.selectedIds || []));
  const [analyzedData, setAnalyzedData] = useState(() => getTabCache('clean:system')?.analyzedData || {});
  const dismTask = backgroundTasks?.['dism-analyze-winsxs'];
  const [dismStore, setDismStore] = useState(() => dismTask?.result || getTabCache('clean:system')?.dismStore || null);
  const isAnalyzingDism = Boolean(dismTask?.running);

  useEffect(() => {
    if (dismTask?.result && typeof dismTask.result === 'object') {
      setDismStore(dismTask.result);
    }
  }, [dismTask?.result]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ completed: 0, total: 0 });
  const [isCleaning, setIsCleaning] = useState(false);
  const [lastActionMap, setLastActionMap] = useState(() => getTabCache('clean:system')?.lastActionMap || {});
  const mountedRef = useRef(true);
  const isScanningRef = useRef(false);
  const scanSeqRef = useRef(0);

  // Safety Checkpoint Modal state
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState(false);
  const [isCreatingCheckpoint, setIsCreatingCheckpoint] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    loadTargets();
    return () => {
      mountedRef.current = false;
      isScanningRef.current = false;
      scanSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (targets.length > 0 || dismStore) {
      setTabCache('clean:system', {
        targets,
        selectedIds: Array.from(selectedIds),
        analyzedData,
        dismStore,
        lastActionMap
      });
    }
  }, [targets, selectedIds, analyzedData, dismStore, lastActionMap]);

  const isTargetSafeDefault = (target) => {
    const safety = resolveSafety(target.id, target);
    if (typeof target.defaultSelected === 'boolean') return target.defaultSelected;
    return safety.tier === 'safe_recommended';
  };

  const loadTargets = async () => {
    try {
      if (window.electronAPI) {
        const raw = await window.electronAPI.getTargets('system');
        const list = Array.isArray(raw) ? raw.filter(Boolean) : [];
        setTargets(list);
        if (!getTabCache('clean:system')?.selectedIds) {
          const defaults = new Set(list.filter(isTargetSafeDefault).map(t => t.id));
          setSelectedIds(defaults);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleAnalyzeDismStore = async () => {
    if (isAnalyzingDism) return;
    onLog?.({
      title: 'Analyzing WinSxS Component Store',
      type: 'info',
      message: 'Running DISM /Online /Cleanup-Image /AnalyzeComponentStore (continues in floating widget if you switch tabs)...'
    });
    const res = await runBackgroundTask({
      id: 'dism-analyze-winsxs',
      title: 'WinSxS DISM Analysis',
      currentName: 'Running /AnalyzeComponentStore...',
      run: async () => {
        const out = await window.electronAPI?.analyzeDismStore?.();
        if (out && typeof out === 'object') return out;
        return {
          success: false,
          requiresAdmin: !isAdmin,
          error: 'DISM Component Store analyzer returned an empty response. Try running as Administrator.'
        };
      },
      onSuccessToast: (r) => r?.success
        ? {
            title: 'WinSxS Store Analyzed',
            type: 'success',
            message: `Actual Size: ${r.actualSize || 'N/A'} • Reclaimable: ${formatBytes(r.estimatedReclaimableBytes || 0)}`
          }
        : {
            title: 'DISM Store Notice',
            type: 'warning',
            message: r?.error || 'Administrator rights required to run DISM /AnalyzeComponentStore.'
          }
    });
    if (res && typeof res === 'object' && mountedRef.current) {
      setDismStore(res);
      onLog?.({
        title: res.success ? 'WinSxS Store Analyzed' : 'DISM Store Notice',
        type: res.success ? 'success' : 'warning',
        message: res.success
          ? `Actual Size: ${res.actualSize || 'N/A'} • Shared (Not Reclaimable): ${res.sharedWithWindows || 'N/A'} • Reclaimable: ${formatBytes(res.estimatedReclaimableBytes || 0)}`
          : (res.error || 'Administrator rights required to run DISM /AnalyzeComponentStore.')
      });
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectSafeOnly = () => {
    const safeSet = new Set(
      targets
        .filter((t) => {
          const safety = resolveSafety(t.id, t);
          return safety.tier === 'safe_recommended' || t.defaultSelected === true;
        })
        .map(t => t.id)
    );
    setSelectedIds(safeSet);
  };
  const selectAll = () => setSelectedIds(new Set(targets.map(t => t.id)));
  const deselectAll = () => setSelectedIds(new Set());

  const handleAnalyze = async (options = {}) => {
    if (targets.length === 0 || selectedIds.size === 0 || isScanningRef.current) return;
    const seq = ++scanSeqRef.current;
    const targetIds = new Set(selectedIds);
    const totalToScan = targets.filter((t) => t && targetIds.has(t.id)).length;
    isScanningRef.current = true;
    setIsScanning(true);
    setScanProgress({ completed: 0, total: totalToScan });
    if (!options?.preserveSummary) {
      setLastActionMap({});
    }
    onLog?.({
      title: 'Windows System Scan',
      type: 'info',
      message: `Scanning ${totalToScan} Windows system target(s)...`
    });

    try {
      const results = await analyzeTargetsConcurrently({
        targets,
        selectedIds: targetIds,
        timeoutMs: 30000,
        dismTimeoutMs: 210000,
        isStale: () => scanSeqRef.current !== seq,
        onTargetDone: (target, res, meta) => {
          if (scanSeqRef.current !== seq) return;
          if (res) {
            patchTabCache('clean:system', (prev) => ({
              ...(prev || {}),
              targets,
              selectedIds: Array.from(targetIds),
              analyzedData: { ...(prev?.analyzedData || {}), [target.id]: res },
              ...(res.dismBreakdown ? { dismStore: res.dismBreakdown } : {})
            }));
          }
          if (!mountedRef.current) return;
          setScanProgress({ completed: meta.completed, total: meta.total });
          if (res) {
            setAnalyzedData((prev) => ({ ...prev, [target.id]: res }));
            if (res.dismBreakdown && typeof res.dismBreakdown === 'object') {
              setDismStore(res.dismBreakdown);
            }
          }
        },
        onTargetError: (target, e) => {
          onLog?.({
            title: `Scan Warning: ${target.name}`,
            type: 'error',
            message: e?.message || 'Failed to analyze target.'
          });
        }
      });

      if (scanSeqRef.current !== seq) return;
      const mergedFinal = { ...results };
      patchTabCache('clean:system', (prev) => ({
        ...(prev || {}),
        targets,
        selectedIds: Array.from(targetIds),
        analyzedData: { ...(prev?.analyzedData || {}), ...mergedFinal }
      }));
      if (mountedRef.current) {
        setAnalyzedData((prev) => ({ ...prev, ...mergedFinal }));
        const dismBreakdown = mergedFinal.dism_cleanup?.dismBreakdown || mergedFinal.dism_reset_base?.dismBreakdown;
        if (dismBreakdown && typeof dismBreakdown === 'object') {
          setDismStore(dismBreakdown);
        }
      }
      const totalBytes = Object.values(mergedFinal).reduce((acc, cur) => acc + (cur?.size || 0), 0);
      onLog?.({
        title: 'System Scan Finished',
        type: 'success',
        message: `Found ${formatBytes(totalBytes)} of recoverable Windows system data.`
      });
    } finally {
      if (scanSeqRef.current === seq) {
        isScanningRef.current = false;
        if (mountedRef.current) {
          setIsScanning(false);
          setScanProgress({ completed: 0, total: 0 });
        }
      }
    }
  };

  const handleInitiateClean = async () => {
    if (selectedIds.size === 0 || isCleaning || isScanning) return;

    // Check if high-impact OS components are selected (DISM, ResetBase, Windows Update, Delivery Optimization)
    const isSensitive =
      selectedIds.has('dism_cleanup') ||
      selectedIds.has('dism_reset_base') ||
      selectedIds.has('software_distribution') ||
      selectedIds.has('delivery_optimization');
    if (isSensitive) {
      setIsSafetyModalOpen(true);
      return;
    }

    executeClean();
  };

  const handleConfirmWithCheckpoint = async () => {
    setIsCreatingCheckpoint(true);
    onLog?.({
      title: 'Creating Pre-Clean System Restore Point',
      type: 'info',
      message: 'Creating Windows System Protection restore point before OS components cleanup...'
    });

    try {
      const desc = `PC Suite: Before Windows System Cleanup (${new Date().toLocaleTimeString()})`;
      const res = await window.electronAPI?.createRestorePoint?.(desc);
      if (res && res.success) {
        onLog?.({
          title: 'Safety Checkpoint Created',
          type: 'success',
          message: `Restore point "${desc}" was registered into Windows System Protection.`
        });
      } else {
        onLog?.({
          title: 'Safety Checkpoint Notice',
          type: 'info',
          message: res?.error || 'Proceeding with cleanup.'
        });
      }
    } catch (e) {
      onLog?.({
        title: 'Safety Checkpoint Warning',
        type: 'info',
        message: e?.message || 'Continuing without checkpoint.'
      });
    } finally {
      setIsCreatingCheckpoint(false);
      setIsSafetyModalOpen(false);
      executeClean();
    }
  };

  const executeClean = async () => {
    if (isCleaning) return;
    const selectedTargets = targets.filter(t => selectedIds.has(t.id));
    if (selectedTargets.length === 0) return;

    setIsCleaning(true);
    try {
      const actionMap = await executeCleanWithModal({
        runActionModal,
        title: 'Windows System Clean — Action Progress & Confirmation',
        subtitle: `Purging ${selectedTargets.length} Windows OS component store(s)`,
        iconName: 'system',
        category: 'system',
        selectedTargets,
        startTitle: 'System Cleaning Started',
        startMessage: `Processing ${selectedTargets.length} Windows system target(s): ${selectedTargets.map(t => t.name).join(', ')}...`,
        onLog
      });
      setLastActionMap(actionMap);
    } finally {
      setIsCleaning(false);
    }

    await handleAnalyze({ preserveSummary: true });
  };

  const totalCalculatedBytes = useMemo(
    () => Object.values(analyzedData).reduce((acc, cur) => acc + (cur?.size || 0), 0),
    [analyzedData]
  );

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">

      {/* Auto-Populated Safety Checkpoint Modal */}
      <SafetyCheckpointModal
        isOpen={isSafetyModalOpen}
        actionName="Windows System & DISM Store Cleanup"
        actionDescription="This operation purges Windows Component Store (WinSxS) packages and system update caches. A restore point ensures you can roll back your system state at any time."
        isCreating={isCreatingCheckpoint}
        onConfirmWithCheckpoint={handleConfirmWithCheckpoint}
        onProceedWithout={() => {
          setIsSafetyModalOpen(false);
          executeClean();
        }}
        onCancel={() => setIsSafetyModalOpen(false)}
      />

      {/* Header Bar */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${embedded ? '' : 'border-b border-[#1b2230] pb-4'}`}>
        {embedded ? (
          <div className="text-xs text-slate-400">
            Deep OS cleaning: Windows Update cache, Delivery Optimization, Prefetch, Event logs, and DISM store.
          </div>
        ) : (
        <div>
          <div className="flex items-center space-x-3">
            <Icon3D name="system" size={34} active />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                  Windows System Engine Clean
                </h2>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  KERNEL OS
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Deep OS cleaning: Windows Update cache, Delivery Optimization, Prefetch, Event logs, and DISM store.
              </p>
            </div>
          </div>
        </div>
        )}

        {/* Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasLastReport && (
            <button
              type="button"
              onClick={reopenLastReport}
              className="px-3 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer whitespace-nowrap"
            >
              LAST REPORT
            </button>
          )}
          <button
            onClick={() => handleAnalyze()}
            disabled={isScanning || isCleaning || selectedIds.size === 0}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <Search className="w-3.5 h-3.5" />}
            <span>{isScanning ? (scanProgress.total > 0 ? `SCANNING ${scanProgress.completed}/${scanProgress.total}...` : 'SCANNING...') : 'ANALYZE'}</span>
          </button>

          <button
            onClick={handleInitiateClean}
            disabled={isCleaning || isScanning || selectedIds.size === 0}
            className="flex items-center space-x-1.5 px-4 py-1.5 rounded-xl text-xs font-mono font-extrabold uppercase tracking-wider transition cursor-pointer disabled:opacity-50 chrono-btn whitespace-nowrap"
          >
            {isCleaning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            <span>{isCleaning ? 'CLEANING...' : 'CLEAN NOW'}</span>
          </button>
        </div>
      </div>

      {/* Tab Clarity Banner */}
      <SafetyTierBadge
        variant="banner"
        title="Windows System & WinSxS Safety Guide"
        safety={{
          tier: 'optional',
          plainSummary: 'Windows Update Cache and Delivery Optimization are Safe & Recommended (pending update locks are checked automatically). Prefetch (auto-managed on SSDs) and Event Logs (clears crash audit trail) remain unchecked by default. Default WinSxS runs /StartComponentCleanup only; /ResetBase is separated as opt-in Advanced.',
          expectedImpact: 'Reclaims gigabytes of superseded update installers while protecting rollback & troubleshooting history.',
          sideEffects: 'Always keep Prefetch & Event Logs unchecked unless you specifically intend to purge them.',
          nativeMethod: 'DISM /StartComponentCleanup, SoftwareDistribution lock inspection & user-mode OS target cleanup.',
          chips: []
        }}
        onLog={onLog}
        showToast={showToast}
      />

      {/* WinSxS Component Store Breakdown Card */}
      <div data-search-target="cleaner-system-dism" className="dism-store-card chrono-plate rounded-2xl p-4 border space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-start space-x-3">
            <Icon3D name="system" size={26} active className="shrink-0 mt-0.5" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider font-sans">
                  WinSxS Component Store Breakdown
                </h3>
                {dismStore?.success && (
                  <span
                    className="safety-tier-badge inline-flex items-center gap-1 rounded-full border font-mono font-bold uppercase"
                    data-tier={dismStore.cleanupRecommended ? 'caution' : 'safe_recommended'}
                  >
                    <span>
                      {dismStore.cleanupRecommended === true
                        ? 'Recommended: Yes'
                        : dismStore.cleanupRecommended === false
                        ? 'Recommended: No'
                        : 'Recommended: Check Below'}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Shared hardlinks with <code className="font-mono">Windows\System32</code> are <strong>NOT reclaimable</strong> (Explorer double-counts them). Default cleanup runs <code className="font-mono">/StartComponentCleanup</code> only; <code className="font-mono">/ResetBase</code> is opt-in Advanced.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAnalyzeDismStore}
            disabled={isAnalyzingDism}
            className="px-3.5 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-200 transition cursor-pointer flex items-center space-x-1.5 shrink-0 disabled:opacity-50"
          >
            {isAnalyzingDism ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{isAnalyzingDism ? 'ANALYZING WINSXS...' : dismStore ? 'REFRESH DISM STORE' : 'ANALYZE WINSXS STORE'}</span>
          </button>
        </div>

        {!dismStore ? (
          <div className="chrono-well rounded-xl p-4 text-xs text-slate-400 flex items-center gap-2.5">
            <Info className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>
              Click <strong>ANALYZE WINSXS STORE</strong> to inspect all 7 Microsoft DISM component store metrics before deciding whether WinSxS cleanup is actually recommended.
            </span>
          </div>
        ) : !dismStore.success ? (
          <div className="chrono-well rounded-xl p-3.5 border border-amber-500/40 flex items-start gap-2.5 text-xs text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {dismStore.requiresAdmin ? 'Administrator Privileges Required' : 'DISM Component Store Analysis Failed'}
              </div>
              <div className="text-slate-300 mt-0.5">{dismStore.error || 'Run SkullNeel’s PC Suite as Administrator to query DISM /AnalyzeComponentStore.'}</div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 font-mono text-xs">
              <div className="chrono-well p-2.5 rounded-xl space-y-0.5">
                <div className="text-[10px] text-slate-400 font-sans font-bold">Explorer Reported Size</div>
                <div className="text-sm font-extrabold text-white">{dismStore.explorerReportedSize || '—'}</div>
              </div>
              <div className="chrono-well p-2.5 rounded-xl space-y-0.5">
                <div className="text-[10px] text-slate-400 font-sans font-bold">Actual Size</div>
                <div className="text-sm font-extrabold text-cyan-300">{dismStore.actualSize || '—'}</div>
              </div>
              <div className="chrono-well p-2.5 rounded-xl space-y-0.5">
                <div className="text-[10px] text-slate-400 font-sans font-bold">Shared with Windows [Not Reclaimable]</div>
                <div className="text-sm font-extrabold text-slate-300">{dismStore.sharedWithWindows || '—'}</div>
              </div>
              <div className="chrono-well p-2.5 rounded-xl space-y-0.5">
                <div className="text-[10px] text-slate-400 font-sans font-bold">Backups &amp; Disabled Features</div>
                <div className="text-sm font-extrabold text-amber-300">{dismStore.backupsAndDisabledFeatures || '—'}</div>
              </div>
              <div className="chrono-well p-2.5 rounded-xl space-y-0.5">
                <div className="text-[10px] text-slate-400 font-sans font-bold">Cache &amp; Temp</div>
                <div className="text-sm font-extrabold text-amber-300">{dismStore.cacheAndTempData || '—'}</div>
              </div>
              <div className="chrono-well p-2.5 rounded-xl space-y-0.5">
                <div className="text-[10px] text-slate-400 font-sans font-bold">Last Cleanup Date</div>
                <div className="text-xs font-bold text-slate-200 truncate" title={String(dismStore.lastCleanupDate || 'Never')}>
                  {dismStore.lastCleanupDate || '—'}
                </div>
              </div>
              <div className="chrono-well p-2.5 rounded-xl space-y-0.5">
                <div className="text-[10px] text-slate-400 font-sans font-bold">Reclaimable Packages</div>
                <div className="text-sm font-extrabold text-emerald-300">
                  {dismStore.reclaimablePackages ?? '0'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 px-1">
              <span>
                Estimated genuinely reclaimable space: <strong className="text-emerald-300">{formatBytes(dismStore.estimatedReclaimableBytes || 0)}</strong> (Backups + Cache/Temp only)
              </span>
              <span>
                Default cleanup preserves update rollback (<code className="text-cyan-300">/StartComponentCleanup</code>)
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Stats Bar with Circular Selection Gauge */}
      <div className="chrono-plate rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs font-mono">
        <div className="flex items-center space-x-4">
          <ChronoGaugeCard
            size="sm"
            percent={Math.round((selectedIds.size / Math.max(1, targets.length)) * 100)}
            valueText={`${selectedIds.size}/${targets.length}`}
            label="KERNEL"
            accentColor="#ff661a"
          />
          <div className="space-y-0.5">
            <div className="text-slate-400">RECOVERABLE STORE: <strong className="text-[#ff661a] font-bold">{formatBytes(totalCalculatedBytes)}</strong></div>
            <div className="text-[11px] text-slate-400">DISM, Update Cache &amp; Prefetch</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] shrink-0">
          <button
            type="button"
            onClick={selectSafeOnly}
            className="px-3 py-1.5 rounded-lg safety-tier-badge border font-bold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            data-tier="safe_recommended"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Select Safe &amp; Recommended Only</span>
          </button>
          <button type="button" onClick={selectAll} className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-[#ff5500] hover:text-white font-bold cursor-pointer whitespace-nowrap">Select All</button>
          <button type="button" onClick={deselectAll} className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white font-bold cursor-pointer whitespace-nowrap">Deselect All</button>
        </div>
      </div>

      {/* Targets Grid */}
      <div data-search-target="cleaner-system-targets" className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {targets.map((target) => {
          const isSelected = selectedIds.has(target.id);
          const data = analyzedData[target.id];
          const actionResult = lastActionMap[target.id];
          const badgeClass = actionResult ? (ACTION_BADGE_MAP[actionResult.actionStatus] || ACTION_BADGE_MAP['ALREADY CLEAN']) : '';
          const targetSafety = resolveSafety(target.id, target);

          return (
            <div
              key={target.id}
              onClick={() => toggleSelect(target.id)}
              className={`chrono-list-row p-3.5 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                isSelected
                  ? 'chrono-plate border-t-[#ff5500]/60'
                  : 'chrono-well border-white/[0.07] opacity-80 hover:opacity-100'
              }`}
            >
              <div className="flex items-start space-x-3 min-w-0 flex-1">
                <button
                  type="button"
                  className="text-[#ff5500] shrink-0 mt-0.5"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSelect(target.id);
                  }}
                >
                  {isSelected ? (
                    <CheckSquare className="w-4 h-4 text-[#ff5500]" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-600" />
                  )}
                </button>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-xs text-white tracking-wide">{target.name}</span>
                    <span className="text-[9px] bg-black/60 text-slate-400 border border-white/10 px-1 rounded uppercase font-bold tracking-wider font-mono">
                      SYSTEM
                    </span>
                    {target.requiresAdmin && !isAdmin && (
                      <span className="text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.2 rounded font-mono">
                        ADMIN REQUIRED
                      </span>
                    )}
                    {actionResult && (
                      <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase ${badgeClass}`}>
                        {actionResult.actionStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-tight">
                    {actionResult ? actionResult.message : target.description}
                  </p>
                  <SafetyTierBadge
                    compact
                    safety={targetSafety}
                    onLog={onLog}
                    showToast={showToast}
                  />
                </div>
              </div>

              {/* Size Badge */}
              <div className="text-right shrink-0 pl-2 font-mono">
                {data ? (
                  <div>
                    <span className="text-xs font-bold text-emerald-400">{data.sizeFormatted}</span>
                    {data.count > 0 && (
                      <span className="text-[10px] text-slate-500 block">
                        {data.count.toLocaleString()} files
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-600 italic">Not scanned</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <StickyActionBar
        selectedCount={selectedIds.size}
        totalCount={targets.length}
        detailText={totalCalculatedBytes > 0 ? `Recoverable: ${formatBytes(totalCalculatedBytes)}` : ''}
        onSafeRecommended={selectSafeOnly}
        onSelectAll={selectAll}
        onClear={deselectAll}
        secondaryAction={{
          label: isScanning ? (scanProgress.total > 0 ? `SCANNING ${scanProgress.completed}/${scanProgress.total}...` : 'SCANNING...') : 'ANALYZE',
          onClick: () => handleAnalyze(),
          disabled: isScanning || isCleaning || selectedIds.size === 0,
          icon: isScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff5500]" /> : <Search className="w-3.5 h-3.5" />
        }}
        primaryAction={{
          label: isCleaning ? 'CLEANING...' : 'CLEAN SELECTED',
          onClick: handleInitiateClean,
          disabled: isCleaning || isScanning || selectedIds.size === 0,
          icon: isCleaning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />
        }}
      />
    </div>
  );
}
