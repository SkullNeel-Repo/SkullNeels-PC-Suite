import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Trash2, 
  Search, 
  CheckSquare, 
  Square, 
  Loader2,
  ShieldCheck
} from 'lucide-react';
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

export default function GeneralCleanTab({ onLog, isAdmin, embedded = false }) {
  const { runActionModal, showToast, hasLastReport, reopenLastReport } = useActionModal();
  const { resolveSafety } = useSafetyAndRig();
  const [targets, setTargets] = useState(() => getTabCache('clean:general')?.targets || []);
  const [selectedIds, setSelectedIds] = useState(() => new Set(getTabCache('clean:general')?.selectedIds || []));
  const [analyzedData, setAnalyzedData] = useState(() => getTabCache('clean:general')?.analyzedData || {});
  const [isScanning, setIsScanning] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [lastActionMap, setLastActionMap] = useState(() => getTabCache('clean:general')?.lastActionMap || {});
  const mountedRef = useRef(true);
  const isScanningRef = useRef(false);
  const scanSeqRef = useRef(0);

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
    if (targets.length > 0) {
      setTabCache('clean:general', {
        targets,
        selectedIds: Array.from(selectedIds),
        analyzedData,
        lastActionMap
      });
    }
  }, [targets, selectedIds, analyzedData, lastActionMap]);

  const isTargetSafeDefault = (target) => {
    const safety = resolveSafety(target.id, target);
    if (typeof target.defaultSelected === 'boolean') return target.defaultSelected;
    if (safety.tier === 'safe_recommended') return true;
    return false;
  };

  const loadTargets = async () => {
    try {
      if (window.electronAPI) {
        const raw = await window.electronAPI.getTargets('general');
        const list = Array.isArray(raw) ? raw.filter(Boolean) : [];
        setTargets(list);
        if (!getTabCache('clean:general')?.selectedIds) {
          const defaults = new Set(list.filter(isTargetSafeDefault).map(t => t.id));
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
    isScanningRef.current = true;
    setIsScanning(true);
    if (!options?.preserveSummary) {
      setLastActionMap({});
    }
    onLog?.({
      title: 'General Clean Scan',
      type: 'info',
      message: 'Scanning temporary directories, logs, and dumps...'
    });

    try {
      const results = await analyzeTargetsConcurrently({
        targets,
        selectedIds: targetIds,
        timeoutMs: 30000,
        isStale: () => scanSeqRef.current !== seq,
        onTargetDone: (target, res) => {
          if (scanSeqRef.current !== seq || !res) return;
          patchTabCache('clean:general', (prev) => ({
            ...(prev || {}),
            targets,
            selectedIds: Array.from(targetIds),
            analyzedData: { ...(prev?.analyzedData || {}), [target.id]: res }
          }));
          if (mountedRef.current) {
            setAnalyzedData((prev) => ({ ...prev, [target.id]: res }));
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
      if (mountedRef.current) {
        setAnalyzedData((prev) => ({ ...prev, ...results }));
      }
      const totalBytes = Object.values(results).reduce((acc, cur) => acc + (cur?.size || 0), 0);
      const totalCount = Object.values(results).reduce((acc, cur) => acc + (cur?.count || 0), 0);

      onLog?.({
        title: 'Scan Complete',
        type: 'success',
        message: `Identified ${formatBytes(totalBytes)} across ${totalCount.toLocaleString()} temporary files.`
      });
    } finally {
      if (scanSeqRef.current === seq) {
        isScanningRef.current = false;
        if (mountedRef.current) {
          setIsScanning(false);
        }
      }
    }
  };

  const handleInitiateClean = async () => {
    if (selectedIds.size === 0 || isCleaning || isScanning) return;
    executeClean();
  };

  const executeClean = async () => {
    const selectedTargets = targets.filter(t => selectedIds.has(t.id));
    if (selectedTargets.length === 0) return;

    setIsCleaning(true);
    try {
      const actionMap = await executeCleanWithModal({
        runActionModal,
        title: 'General Clean — Action Progress & Confirmation',
        subtitle: `Sweeping ${selectedTargets.length} selected storage location(s)`,
        iconName: 'general',
        category: 'general',
        selectedTargets,
        startTitle: 'General Cleaning Started',
        startMessage: `Processing ${selectedTargets.length} selected target(s): ${selectedTargets.map(t => t.name).join(', ')}...`,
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
    <div className="w-full max-w-[104rem] mx-auto space-y-4 font-sans">

      {/* Header Bar */}
      <div data-search-target="cleaner-general-header" className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${embedded ? '' : 'border-b border-[#1b2230] pb-3'}`}>
        {embedded ? (
          <div className="text-xs text-slate-400">
            Temporary files, Recycle Bin, minidumps, thumbnail cache, and prefetch junk cleaner.
          </div>
        ) : (
        <div>
          <div className="flex items-center space-x-3">
            <Icon3D name="general" size={34} active />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                  General PC Cleaning Engine
                </h2>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  PRECISION PURGE
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Purge junk files, temporary folders, thumbnail databases, recycle bin, and minidumps.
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

      {/* Tab Clarity Banner */}
      <SafetyTierBadge
        variant="banner"
        title="General Clean Safety Guide"
        safety={{
          tier: 'safe_recommended',
          plainSummary: 'Temp directories, thumbnail caches, Windows logs, and WER queues are Safe & Recommended. Recycle Bin and Crash Dumps are Caution items (unchecked by default) because emptying them is permanent.',
          expectedImpact: 'Reclaims temporary disk bloat safely without affecting installed apps or documents.',
          sideEffects: 'Files actively locked by open programs are safely skipped and never counted as freed.',
          nativeMethod: 'User-mode file enumeration with active-lock & symlink/junction guards.',
          chips: []
        }}
        onLog={onLog}
        showToast={showToast}
      />

      {/* Stats Bar with Circular Selection Gauge */}
      <div className="chrono-plate rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs font-mono">
        <div className="flex items-center space-x-4">
          <ChronoGaugeCard
            size="sm"
            percent={Math.round((selectedIds.size / Math.max(1, targets.length)) * 100)}
            valueText={`${selectedIds.size}/${targets.length}`}
            label="QUEUED"
            accentColor="#ff661a"
          />
          <div className="space-y-0.5">
            <div className="text-slate-400">RECOVERABLE SPACE: <strong className="text-[#ff661a] font-bold">{formatBytes(totalCalculatedBytes)}</strong></div>
            <div className="text-[11px] text-slate-400">Safe lock-protected temp &amp; recycle cleaner</div>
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
      <div data-search-target="cleaner-general-targets" className="grid grid-cols-1 xl:grid-cols-2 gap-3">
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
          label: isScanning ? 'SCANNING...' : 'ANALYZE',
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
