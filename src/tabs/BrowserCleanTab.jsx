import React, { useState, useEffect, useRef } from 'react';
import { 
  Trash2, 
  Search, 
  CheckSquare, 
  Square, 
  CheckCircle2, 
  AlertTriangle, 
  Loader2, 
  ShieldCheck
} from 'lucide-react';
import ConflictModal from '../components/ConflictModal';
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

export default function BrowserCleanTab({ onLog, embedded = false }) {
  const { runActionModal, showToast, hasLastReport, reopenLastReport } = useActionModal();
  const { resolveSafety } = useSafetyAndRig();
  const [targets, setTargets] = useState(() => getTabCache('clean:browser')?.targets || []);
  const [selectedIds, setSelectedIds] = useState(() => new Set(getTabCache('clean:browser')?.selectedIds || []));
  const [analyzedData, setAnalyzedData] = useState(() => getTabCache('clean:browser')?.analyzedData || {});
  const [isScanning, setIsScanning] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [runningBrowsers, setRunningBrowsers] = useState(() => getTabCache('clean:browser')?.runningBrowsers || {});
  const [lastActionMap, setLastActionMap] = useState(() => getTabCache('clean:browser')?.lastActionMap || {});

  // Conflict modal state
  const [conflictingApps, setConflictingApps] = useState([]);
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const mountedRef = useRef(true);
  const isScanningRef = useRef(false);
  const scanSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    loadTargets();
    checkRunningProcesses();
    return () => {
      mountedRef.current = false;
      isScanningRef.current = false;
      scanSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (targets.length > 0) {
      setTabCache('clean:browser', {
        targets,
        selectedIds: Array.from(selectedIds),
        analyzedData,
        runningBrowsers,
        lastActionMap
      });
    }
  }, [targets, selectedIds, analyzedData, runningBrowsers, lastActionMap]);

  const getBrowserSafetyKey = (item) => {
    if (item?.itemType === 'cache' || String(item?.id || '').endsWith('_cache')) return 'browser_cache';
    if (item?.itemType === 'history' || String(item?.id || '').endsWith('_history')) return 'browser_history';
    if (item?.itemType === 'cookies' || String(item?.id || '').endsWith('_cookies')) return 'browser_cookies';
    return item?.id || 'browser_cache';
  };

  const isSafeCacheItem = (item) => {
    const key = getBrowserSafetyKey(item);
    const safety = resolveSafety(key, item);
    return key === 'browser_cache' && safety.tier === 'safe_recommended';
  };

  const loadTargets = async () => {
    try {
      if (window.electronAPI) {
        const raw = await window.electronAPI.getTargets('browser');
        const list = Array.isArray(raw) ? raw.filter(Boolean) : [];
        setTargets(list);
        if (!getTabCache('clean:browser')?.selectedIds) {
          // Start with clean selection - only user explicitly checked targets will be cleaned
          setSelectedIds(new Set());
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const checkRunningProcesses = async () => {
    if (!window.electronAPI) return;
    try {
      if (window.electronAPI.getConflictingApps) {
        const running = await window.electronAPI.getConflictingApps();
        const active = {};
        for (const item of (Array.isArray(running) ? running : [])) {
          if (item?.processName) active[item.processName.toLowerCase()] = true;
        }
        setRunningBrowsers(active);
        return;
      }
      const procs = ['chrome.exe', 'msedge.exe', 'brave.exe', 'firefox.exe', 'opera.exe'];
      const entries = await Promise.all(procs.map(async (p) => [p, await window.electronAPI.isProcessRunning(p).catch(() => false)]));
      setRunningBrowsers(Object.fromEntries(entries));
    } catch {}
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectSafeCachesOnly = () => {
    setSelectedIds(new Set(targets.filter(isSafeCacheItem).map(t => t.id)));
  };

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
    checkRunningProcesses();
    onLog({
      title: 'Browser Clean Analysis',
      type: 'info',
      message: 'Scanning installed browser caches and profiles...'
    });

    try {
      const results = await analyzeTargetsConcurrently({
        targets,
        selectedIds: targetIds,
        timeoutMs: 30000,
        isStale: () => scanSeqRef.current !== seq,
        onTargetDone: (target, res) => {
          if (scanSeqRef.current !== seq || !res) return;
          patchTabCache('clean:browser', (prev) => ({
            ...(prev || {}),
            targets,
            selectedIds: Array.from(targetIds),
            analyzedData: { ...(prev?.analyzedData || {}), [target.id]: res }
          }));
          if (mountedRef.current) {
            setAnalyzedData((prev) => ({ ...prev, [target.id]: res }));
          }
        },
        onTargetError: (_target, e) => console.error(e)
      });

      if (scanSeqRef.current !== seq) return;
      if (mountedRef.current) {
        setAnalyzedData((prev) => ({ ...prev, ...results }));
      }
      const totalBytes = Object.values(results).reduce((acc, cur) => acc + (cur?.size || 0), 0);
      onLog({
        title: 'Browser Analysis Finished',
        type: 'success',
        message: `Found ${formatBytes(totalBytes)} of temporary browser data across installed browsers.`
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
    if (selectedIds.size === 0) return;

    try {
      if (window.electronAPI?.getConflictingApps) {
        // Only inspect running apps for browsers the user has ACTUALLY checked/ticked
        const selectedTargets = targets.filter(t => selectedIds.has(t.id));
        const selectedProcessNames = new Set(
          selectedTargets.map(t => t.browserMeta?.processName?.toLowerCase()).filter(Boolean)
        );

        if (selectedProcessNames.size > 0) {
          const apps = await window.electronAPI.getConflictingApps();
          const appList = Array.isArray(apps) ? apps : [];
          const relevantRunningBrowsers = appList.filter(a =>
            a && selectedProcessNames.has(a.processName?.toLowerCase())
          );

          if (relevantRunningBrowsers.length > 0) {
            setConflictingApps(relevantRunningBrowsers);
            setIsConflictModalOpen(true);
            return;
          }
        }
      }
    } catch (e) {
      console.error('Error checking conflicting apps:', e);
    }

    executeClean();
  };

  const handleProceedConflictCleaning = async (appsToClose = []) => {
    setIsConflictModalOpen(false);
    if (appsToClose && appsToClose.length > 0) {
      onLog({
        title: 'Closing Selected Browsers',
        type: 'info',
        message: `Closing: ${appsToClose.join(', ')} to release browser files...`
      });

      try {
        if (window.electronAPI?.closeConflictingApps) {
          await window.electronAPI.closeConflictingApps(appsToClose);
          onLog({
            title: 'Browsers Closed',
            type: 'success',
            message: `Closed ${appsToClose.length} browser(s). Files unlocked.`
          });
        }
      } catch (e) {
        console.error('Error closing browsers:', e);
      }
    } else {
      onLog({
        title: 'Proceeding with Browser Cleaning',
        type: 'info',
        message: 'Keeping browsers open. In-use databases will be safely skipped.'
      });
    }

    executeClean();
  };

  const executeClean = async () => {
    if (isCleaning) return;
    const selectedTargets = targets.filter(t => selectedIds.has(t.id));
    if (selectedTargets.length === 0) return;

    setIsCleaning(true);
    checkRunningProcesses();
    try {
      const actionMap = await executeCleanWithModal({
        runActionModal,
        title: 'Browser Purge — Action Progress & Confirmation',
        subtitle: `Sweeping ${selectedTargets.length} browser cache/storage target(s)`,
        iconName: 'browser',
        category: 'browser',
        selectedTargets,
        startTitle: 'Browser Cleaning Started',
        startMessage: `Processing ${selectedTargets.length} selected browser target(s)...`,
        onLog
      });
      setLastActionMap(actionMap);
    } finally {
      setIsCleaning(false);
    }

    await handleAnalyze({ preserveSummary: true });
  };

  // Group targets by browser
  const groupedBrowsers = targets.reduce((acc, target) => {
    const key = target.browserMeta ? target.browserMeta.id : 'browser';
    const name = target.browserMeta ? target.browserMeta.name : 'Browser';
    const processName = target.browserMeta ? target.browserMeta.processName : '';
    if (!acc[key]) {
      acc[key] = {
        name,
        processName,
        items: []
      };
    }
    acc[key].items.push(target);
    return acc;
  }, {});

  const totalCalculatedBytes = Object.values(analyzedData).reduce((acc, cur) => acc + (cur.size || 0), 0);

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 lg:space-y-6 font-sans">
      {/* Conflicting Application Warning Modal */}
      <ConflictModal
        isOpen={isConflictModalOpen}
        conflictingApps={conflictingApps}
        onProceed={handleProceedConflictCleaning}
        onCancel={() => setIsConflictModalOpen(false)}
      />

      {/* Header Bar */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${embedded ? '' : 'border-b border-[#1b2230] pb-4'}`}>
        {embedded ? (
          <div className="text-xs text-slate-400">
            Only installed browsers are shown. Purge web caches, GPU memory, cookies, and history.
          </div>
        ) : (
        <div>
          <div className="flex items-center space-x-3">
            <Icon3D name="browser" size={34} active />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-extrabold text-white tracking-wider uppercase font-sans">
                  Browser Cache & Storage Purge
                </h2>
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40">
                  {Object.keys(groupedBrowsers).length} DETECTED
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Only installed browsers are shown. Purge web caches, GPU memory, cookies, and history.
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
        title="Browser Cleanup Safety Guide"
        safety={{
          tier: 'safe_recommended',
          plainSummary: 'Web & GPU Caches are Safe & Recommended (reclaim disk bloat without logging you out). Browsing History and Cookies/Sessions are Caution items and remain unchecked unless you explicitly tick them.',
          expectedImpact: 'Clears cached web assets while keeping bookmarks, passwords, and active logins intact when selecting Cache only.',
          sideEffects: 'Cookies log you out of websites; close running browsers before cleaning so SQLite/cache locks release cleanly.',
          nativeMethod: 'Detected browser profile Cache, GPUCache, History & Cookies paths with live process-lock detection.',
          chips: ['Close App First']
        }}
        onLog={onLog}
        showToast={showToast}
      />

      {/* Stats Bar with Circular Target Gauge */}
      <div className="chrono-plate rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono">
        <div className="flex items-center space-x-4">
          <ChronoGaugeCard
            size="sm"
            percent={Math.round((selectedIds.size / Math.max(1, targets.length)) * 100)}
            valueText={`${selectedIds.size}/${targets.length}`}
            label="PURGE"
            accentColor="#ff661a"
          />
          <div className="space-y-0.5">
            <div className="text-slate-400">SCANNED JUNK: <strong className="text-[#ff661a] font-bold">{formatBytes(totalCalculatedBytes)}</strong></div>
            <div className="text-[11px] text-slate-400">
              DETECTED BROWSERS: <strong className="text-white">{Object.keys(groupedBrowsers).length}</strong> • Only ticked browsers trigger lock checks
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] shrink-0">
          <button
            type="button"
            onClick={selectSafeCachesOnly}
            className="px-3 py-1.5 rounded-lg safety-tier-badge border font-bold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            data-tier="safe_recommended"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Select Safe &amp; Recommended Only</span>
          </button>
          <button
            type="button"
            onClick={deselectAll}
            className="px-2.5 py-1 rounded-lg chrono-btn-subtle text-slate-300 hover:text-white font-bold cursor-pointer whitespace-nowrap"
          >
            Deselect All
          </button>
        </div>
      </div>

      {/* Browser Cards */}
      {Object.keys(groupedBrowsers).length === 0 ? (
        <div className="chrono-well p-8 text-center text-xs text-slate-500 rounded-xl font-mono">
          No supported browsers detected on this Windows environment.
        </div>
      ) : (
        <div data-search-target="cleaner-browser-targets" className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {Object.entries(groupedBrowsers).map(([bId, browser]) => {
            const isRunning = runningBrowsers[browser.processName];

            return (
              <div key={bId} className="chrono-plate rounded-2xl p-5 shadow-2xl space-y-3.5">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <div className="flex items-center space-x-2">
                    <span className="font-extrabold text-sm text-white tracking-wide uppercase font-sans">{browser.name}</span>
                    <span className="text-[10px] bg-black/60 text-[#ff5500] border border-[#ff5500]/30 px-2 py-0.5 rounded font-mono font-bold">
                      INSTALLED
                    </span>
                  </div>

                  {isRunning ? (
                    <span className="text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded-lg font-mono font-bold flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>RUNNING (CLOSE TO RELEASE LOCKS)</span>
                    </span>
                  ) : (
                    <span className="text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 rounded-lg font-mono font-bold flex items-center space-x-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>OFFLINE (READY TO CLEAN)</span>
                    </span>
                  )}
                </div>

                {/* Items in this browser */}
                <div className="space-y-2">
                  {browser.items.map((item) => {
                    const isSelected = selectedIds.has(item.id);
                    const data = analyzedData[item.id];
                    const actionResult = lastActionMap[item.id];
                    const badgeClass = actionResult ? (ACTION_BADGE_MAP[actionResult.actionStatus] || ACTION_BADGE_MAP['ALREADY CLEAN']) : '';
                    const itemSafety = resolveSafety(getBrowserSafetyKey(item), item);

                    return (
                      <div
                        key={item.id}
                        onClick={() => toggleSelect(item.id)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'chrono-plate border-t-[#ff5500]/50'
                            : 'chrono-well border-white/[0.07] opacity-80 hover:opacity-100'
                        }`}
                      >
                        <div className="flex items-start space-x-3 min-w-0 flex-1">
                          <button
                            type="button"
                            className="text-[#ff5500] shrink-0 mt-0.5"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelect(item.id);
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
                              <span className="font-bold text-xs text-white tracking-wide">{item.name}</span>
                              {item.warning && (
                                <span className="text-[9px] text-amber-400 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.2 rounded font-mono">
                                  SESSION LOGOUT
                                </span>
                              )}
                              {actionResult && (
                                <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase ${badgeClass}`}>
                                  {actionResult.actionStatus}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 leading-tight">
                              {actionResult ? actionResult.message : item.description}
                            </p>
                            <SafetyTierBadge
                              compact
                              safety={itemSafety}
                              onLog={onLog}
                              showToast={showToast}
                            />
                          </div>
                        </div>

                        {/* Size */}
                        <div className="text-right shrink-0 pl-2 font-mono">
                          {data ? (
                            <div>
                              <span className="text-xs font-bold text-emerald-400">{data.sizeFormatted}</span>
                              {data.count > 0 && (
                                <span className="text-[10px] text-slate-500 block">
                                  {data.count.toLocaleString()} items
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-600 italic">Ready</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <StickyActionBar
        selectedCount={selectedIds.size}
        totalCount={targets.length}
        detailText={totalCalculatedBytes > 0 ? `Scanned: ${formatBytes(totalCalculatedBytes)}` : ''}
        onSafeRecommended={selectSafeCachesOnly}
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
