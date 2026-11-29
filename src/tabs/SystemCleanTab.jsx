import React, { useState, useEffect } from 'react';
import { 
  Server, 
  Trash2, 
  Search, 
  CheckSquare, 
  Square, 
  CheckCircle2, 
  ShieldAlert, 
  Loader2
} from 'lucide-react';
import SafetyCheckpointModal from '../components/SafetyCheckpointModal';
import ChronoGaugeCard from '../components/ChronoGaugeCard';
import ForgedIcon from '../components/ForgedIcon';
import { useActionModal } from '../context/ActionModalContext';
import {
  ACTION_BADGE_MAP,
  analyzeTargetsConcurrently,
  executeCleanWithModal,
  formatBytes
} from '../utils/actionHelpers';
import { getTabCache, setTabCache } from '../utils/tabDataCache';

export default function SystemCleanTab({ onLog, isAdmin, embedded = false }) {
  const { runActionModal, hasLastReport, reopenLastReport } = useActionModal();
  const [targets, setTargets] = useState(() => getTabCache('clean:system')?.targets || []);
  const [selectedIds, setSelectedIds] = useState(() => new Set(getTabCache('clean:system')?.selectedIds || []));
  const [analyzedData, setAnalyzedData] = useState(() => getTabCache('clean:system')?.analyzedData || {});
  const [isScanning, setIsScanning] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [lastActionMap, setLastActionMap] = useState(() => getTabCache('clean:system')?.lastActionMap || {});

  // Safety Checkpoint Modal state
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState(false);
  const [isCreatingCheckpoint, setIsCreatingCheckpoint] = useState(false);

  useEffect(() => {
    loadTargets();
  }, []);

  useEffect(() => {
    if (targets.length > 0) {
      setTabCache('clean:system', {
        targets,
        selectedIds: Array.from(selectedIds),
        analyzedData,
        lastActionMap
      });
    }
  }, [targets, selectedIds, analyzedData, lastActionMap]);

  const loadTargets = async () => {
    try {
      if (window.electronAPI) {
        const raw = await window.electronAPI.getTargets('system');
        const list = Array.isArray(raw) ? raw.filter(Boolean) : [];
        setTargets(list);
        if (!getTabCache('clean:system')?.selectedIds) {
          const defaults = new Set(list.filter(t => t.enabledDefault).map(t => t.id));
          setSelectedIds(defaults);
        }
      }
    } catch (e) {
      console.error(e);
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

  const selectAll = () => setSelectedIds(new Set(targets.map(t => t.id)));
  const deselectAll = () => setSelectedIds(new Set());

  const handleAnalyze = async (options = {}) => {
    if (targets.length === 0 || selectedIds.size === 0) return;
    setIsScanning(true);
    if (!options?.preserveSummary) {
      setLastActionMap({});
    }
    onLog?.({
      title: 'Windows System Scan',
      type: 'info',
      message: 'Scanning Windows update cache, Event logs, Prefetch, and DISM store...'
    });

    try {
      const results = await analyzeTargetsConcurrently({
        targets,
        selectedIds,
        onTargetError: (target, e) => {
          onLog?.({
            title: `Scan Warning: ${target.name}`,
            type: 'error',
            message: e?.message || 'Failed to analyze target.'
          });
        }
      });

      setAnalyzedData(results);
      const totalBytes = Object.values(results).reduce((acc, cur) => acc + (cur?.size || 0), 0);
      onLog?.({
        title: 'System Scan Finished',
        type: 'success',
        message: `Found ${formatBytes(totalBytes)} of recoverable Windows system data.`
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleInitiateClean = async () => {
    if (selectedIds.size === 0 || isCleaning || isScanning) return;

    // Check if high-impact OS components are selected (DISM, Windows Update, Delivery Optimization)
    const isSensitive = selectedIds.has('dism_cleanup') || selectedIds.has('software_distribution') || selectedIds.has('delivery_optimization');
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

  const totalCalculatedBytes = Object.values(analyzedData).reduce((acc, cur) => acc + (cur.size || 0), 0);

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
            <ForgedIcon name="system" size={34} active />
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
            <span>{isScanning ? 'SCANNING...' : 'ANALYZE'}</span>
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

      {/* Stats Bar with Circular Selection Gauge */}
      <div className="chrono-plate rounded-2xl px-4 py-3 flex items-center justify-between gap-4 text-xs font-mono">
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
            <div className="text-[11px] text-slate-400">DISM, Update Cache & Prefetch</div>
          </div>
        </div>

        <div className="flex items-center space-x-2 text-[11px] shrink-0">
          <button onClick={selectAll} className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-[#ff5500] hover:text-white font-bold cursor-pointer whitespace-nowrap">Select All</button>
          <button onClick={deselectAll} className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white font-bold cursor-pointer whitespace-nowrap">Deselect All</button>
        </div>
      </div>

      {/* Targets Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {targets.map((target) => {
          const isSelected = selectedIds.has(target.id);
          const data = analyzedData[target.id];
          const actionResult = lastActionMap[target.id];
          const badgeClass = actionResult ? (ACTION_BADGE_MAP[actionResult.actionStatus] || ACTION_BADGE_MAP['ALREADY CLEAN']) : '';

          return (
            <div
              key={target.id}
              onClick={() => toggleSelect(target.id)}
              className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                isSelected
                  ? 'chrono-plate border-t-[#ff5500]/60'
                  : 'chrono-well border-white/[0.07] opacity-70 hover:opacity-100'
              }`}
            >
              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  className="text-[#ff5500] shrink-0"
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

                <div>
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
                  <p className="text-[11px] text-slate-400 leading-tight mt-0.5">
                    {actionResult ? actionResult.message : target.description}
                  </p>
                </div>
              </div>

              {/* Size Badge */}
              <div className="text-right shrink-0 pl-4 font-mono">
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
    </div>
  );
}
