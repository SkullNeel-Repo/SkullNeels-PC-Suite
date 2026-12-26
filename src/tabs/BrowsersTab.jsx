import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Zap,
  RotateCcw,
  Wrench,
  Search,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  CheckCircle2,
  Ban,
  Cpu,
  HardDrive,
  Loader2,
  X
} from 'lucide-react';
import AppBrandLogo from '../components/appstore/AppBrandLogo';
import Icon3D from '../components/Icon3D';
import SafetyTierBadge from '../components/SafetyTierBadge';
import BrowserInspectorDrawer from '../components/browsers/BrowserInspectorDrawer';
import BrowserGracefulRestartModal from '../components/browsers/BrowserGracefulRestartModal';
import BrowserProPreviewModal from '../components/browsers/BrowserProPreviewModal';
import BrowserExtensionsPanel from '../components/tools/BrowserExtensionsPanel';
import { useTheme } from '../context/ThemeContext';
import {
  formatBytes,
  formatRamMb,
  formatPolicySupportLabel,
  formatPresetLabel,
  computeFleetTotals,
  filterBrowsers,
  classifyPresetLocal,
  computePresetDeltaLocal
} from '../utils/browserViewModel.mjs';
import { buildBrowserPreviewSnapshot } from '../utils/browserPreviewData.mjs';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'chromium', label: 'Chromium' },
  { id: 'gecko', label: 'Gecko' },
  { id: 'running', label: 'Running' },
  { id: 'needs_fix', label: 'Needs Fix' },
  { id: 'policy', label: 'Policy-Capable' }
];

function hasElectronBrowserApi() {
  return typeof window !== 'undefined' && typeof window.electronAPI?.scanBrowsers === 'function';
}

export default function BrowsersTab({ onLog, initialSubTab = 'optimizer', subTabKey = 0 }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const resolveSubTab = (val) => (val === 'extensions' ? 'extensions' : 'optimizer');
  const [activeSubTab, setActiveSubTab] = useState(() => resolveSubTab(initialSubTab));

  useEffect(() => {
    setActiveSubTab(resolveSubTab(initialSubTab));
  }, [initialSubTab, subTabKey]);

  const [browsers, setBrowsers] = useState([]);
  const [rejectedTweaks, setRejectedTweaks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isPreview, setIsPreview] = useState(false);
  const [scannedAt, setScannedAt] = useState(null);

  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrowserId, setSelectedBrowserId] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [statusNotice, setStatusNotice] = useState(null);
  const [showRejected, setShowRejected] = useState(false);

  const [proPreview, setProPreview] = useState(null);
  const [restartPrompt, setRestartPrompt] = useState(null);
  const gracefulRunIdRef = useRef(0);

  const pushLog = useCallback((msg, type = 'info') => {
    try {
      onLog?.({ title: 'Browser Optimizer', type, message: msg });
    } catch {}
  }, [onLog]);

  const runScan = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      if (hasElectronBrowserApi()) {
        const res = await window.electronAPI.scanBrowsers();
        if (!res?.ok) throw new Error(res?.error || 'Failed to scan installed browsers.');
        setBrowsers(Array.isArray(res.browsers) ? res.browsers : []);
        setRejectedTweaks(Array.isArray(res.rejectedTweaks) ? res.rejectedTweaks : []);
        setIsPreview(false);
        setScannedAt(res.scannedAt || new Date().toISOString());
      } else {
        const snap = buildBrowserPreviewSnapshot();
        setBrowsers(snap.browsers);
        setRejectedTweaks(snap.rejectedTweaks);
        setIsPreview(true);
        setScannedAt(snap.scannedAt);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to inspect browsers right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    runScan();
  }, [runScan]);

  const selectedBrowser = useMemo(
    () => browsers.find((b) => b.id === selectedBrowserId) || null,
    [browsers, selectedBrowserId]
  );

  const totals = useMemo(() => computeFleetTotals(browsers), [browsers]);
  const filteredBrowsers = useMemo(
    () => filterBrowsers(browsers, filter, searchQuery),
    [browsers, filter, searchQuery]
  );

  // Local state mutation helper for preview mode
  const applyLocalPresetState = useCallback((browserId, preset, includeMaintenance = false) => {
    setBrowsers((prev) => prev.map((b) => {
      if (b.id !== browserId) return b;
      const nextValues = { ...(b.currentValues || {}) };
      const nextEntries = [];
      for (const def of b.optimizations || []) {
        if (def.kind === 'maintenance') continue;
        const tv = def.presetDefaults?.[preset] ?? null;
        nextValues[def.id] = tv;
        if (tv !== null) {
          nextEntries.push({ id: `browser:${b.id}:${def.id}`, label: `${b.name} — ${def.label}` });
        }
      }
      const nextCache = includeMaintenance
        ? { http: 0, codeCache: 0, gpuShader: 0, serviceWorker: 0, crashReports: 0 }
        : b.cacheSizes;
      const nextFindings = includeMaintenance
        ? (b.findings || []).filter((f) => !f.safeAutoFix)
        : b.findings;
      const nextTotalCache = Object.values(nextCache).reduce((a, v) => a + v, 0);
      const updated = {
        ...b,
        currentValues: nextValues,
        cacheSizes: nextCache,
        totalCacheBytes: nextTotalCache,
        findings: nextFindings,
        health: includeMaintenance
          ? {
            totalFaults: nextFindings.filter((f) => f.severity === 'warning' || f.severity === 'critical').length,
            criticalCount: nextFindings.filter((f) => f.severity === 'critical').length,
            warningCount: nextFindings.filter((f) => f.severity === 'warning').length,
            infoCount: nextFindings.filter((f) => f.severity === 'info').length,
            reclaimableBytes: 0,
            autoFixableCount: 0,
            status: nextFindings.some((f) => f.severity === 'warning' || f.severity === 'critical') ? 'warning' : 'healthy'
          }
          : b.health,
        managedEntries: preset === 'default' ? [] : nextEntries
      };
      return {
        ...updated,
        activePreset: classifyPresetLocal(updated)
      };
    }));
  }, []);

  const executePreset = useCallback(async (browser, preset, liveSafeOnly = true, { skipScan = false } = {}) => {
    setBusyKey(`${browser.id}:preset:${preset}`);
    setStatusNotice(null);
    try {
      if (hasElectronBrowserApi()) {
        const res = await window.electronAPI.applyBrowserPreset(browser.id, preset, { liveSafeOnly });
        if (!res?.ok) {
          const errText = res?.errors?.[0]?.error || res?.error || 'Could not apply preset.';
          setStatusNotice({ type: 'error', text: `${browser.name}: ${errText}` });
          pushLog(`[Browsers] Failed applying ${formatPresetLabel(preset)} to ${browser.name}: ${errText}`, 'error');
          if (!skipScan) await runScan();
          return { ok: false, error: errText, freedBytes: 0, appliedCount: 0, deferredCount: 0 };
        }
        const freed = res?.freedBytes ? ` · ${formatBytes(res.freedBytes)} freed` : '';
        const deferred = res?.deferred?.length ? ` · ${res.deferred.length} deferred until closed` : '';
        const appliedCount = res?.applied?.length || 0;
        if (!skipScan) {
          setStatusNotice({
            type: 'success',
            text: `Applied ${formatPresetLabel(preset)} to ${browser.name} (${appliedCount} change(s))${freed}${deferred}.`
          });
        }
        pushLog(`[Browsers] Applied ${formatPresetLabel(preset)} to ${browser.name} (${appliedCount} change(s))${freed}${deferred}`, 'success');
        if (!skipScan) await runScan();
        return {
          ok: true,
          freedBytes: Number(res?.freedBytes || 0),
          appliedCount,
          deferredCount: res?.deferred?.length || 0
        };
      }
      applyLocalPresetState(browser.id, preset, !liveSafeOnly || !browser.isRunning);
      if (!skipScan) {
        setStatusNotice({
          type: 'success',
          text: `Applied ${formatPresetLabel(preset)} to ${browser.name}.`
        });
      }
      return { ok: true, freedBytes: 0, appliedCount: 1, deferredCount: 0 };
    } catch (err) {
      const msg = err?.message || 'Unexpected error applying browser preset.';
      setStatusNotice({ type: 'error', text: `${browser.name}: ${msg}` });
      pushLog(`[Browsers] Error applying ${formatPresetLabel(preset)} to ${browser.name}: ${msg}`, 'error');
      return { ok: false, error: msg, freedBytes: 0, appliedCount: 0, deferredCount: 0 };
    } finally {
      setBusyKey(null);
    }
  }, [applyLocalPresetState, pushLog, runScan]);

  const handleRequestApplyPreset = useCallback((browser, preset) => {
    if (preset === 'pro') {
      const delta = computePresetDeltaLocal(browser, 'pro');
      setProPreview({
        mode: 'single',
        browser,
        deltas: [delta]
      });
      return;
    }
    if (browser.isRunning) {
      setRestartPrompt({
        browser,
        kind: 'preset',
        preset,
        actionLabel: `Apply ${formatPresetLabel(preset)}`,
        step: 'confirm'
      });
      return;
    }
    executePreset(browser, preset, false);
  }, [executePreset]);

  const runPresetBatch = useCallback(async (targets, preset) => {
    if (!targets || targets.length === 0) return;
    let totalApplied = 0;
    let totalDeferred = 0;
    let totalFreed = 0;
    const failed = [];
    for (const b of targets) {
      const r = await executePreset(b, preset, b.isRunning, { skipScan: true });
      if (r?.ok) {
        totalApplied += r.appliedCount || 0;
        totalDeferred += r.deferredCount || 0;
        totalFreed += r.freedBytes || 0;
      } else {
        failed.push(`${b.name}: ${r?.error || 'failed'}`);
      }
    }
    if (hasElectronBrowserApi()) await runScan();
    if (failed.length > 0) {
      setStatusNotice({ type: 'error', text: `Failed on ${failed.join(' · ')}` });
    } else {
      const freed = totalFreed ? ` · ${formatBytes(totalFreed)} freed` : '';
      const deferred = totalDeferred ? ` · ${totalDeferred} deferred until closed` : '';
      setStatusNotice({
        type: 'success',
        text: `Applied ${formatPresetLabel(preset)} across ${targets.length} browser(s) (${totalApplied} change(s))${freed}${deferred}.`
      });
    }
  }, [executePreset, runScan]);

  const handleRequestApplyAllPreset = useCallback((preset) => {
    const targets = browsers.filter((b) => b.policySupport !== 'maintenance_only' || preset === 'pro');
    if (preset === 'pro') {
      setProPreview({
        mode: 'all',
        deltas: targets.map((b) => computePresetDeltaLocal(b, 'pro'))
      });
      return;
    }
    runPresetBatch(targets, preset);
  }, [browsers, runPresetBatch]);

  const handleConfirmProPreview = useCallback(async () => {
    const snap = proPreview;
    setProPreview(null);
    if (!snap) return;

    if (snap.mode === 'single' && snap.browser) {
      if (snap.browser.isRunning) {
        setRestartPrompt({
          browser: snap.browser,
          kind: 'preset',
          preset: 'pro',
          actionLabel: 'Apply Pro Mode (Aggressive & Stable)',
          step: 'confirm'
        });
      } else {
        await executePreset(snap.browser, 'pro', false);
      }
      return;
    }

    const targets = browsers.filter((b) => snap.deltas.some((d) => d.browserId === b.id));
    await runPresetBatch(targets, 'pro');
  }, [proPreview, browsers, executePreset, runPresetBatch]);

  const handleToggleItem = useCallback(async (browser, item, value) => {
    if (item.requiresClosed && browser.isRunning) {
      setRestartPrompt({
        browser,
        kind: 'toggle',
        item,
        value,
        actionLabel: item.label,
        step: 'confirm'
      });
      return;
    }
    setBusyKey(`${browser.id}:${item.id}`);
    setStatusNotice(null);
    try {
      if (hasElectronBrowserApi()) {
        const res = await window.electronAPI.setBrowserToggle(browser.id, item.id, value);
        if (!res?.ok) {
          setStatusNotice({ type: 'error', text: res?.error || `Failed updating ${item.label}.` });
        } else {
          setStatusNotice({
            type: 'success',
            text: `${browser.name}: ${item.label} updated${res.freedBytes ? ` (${formatBytes(res.freedBytes)} freed)` : ''}.`
          });
        }
        await runScan();
      } else {
        if (item.kind === 'maintenance') {
          applyLocalPresetState(browser.id, browser.activePreset === 'maintenance_only' ? 'default' : browser.activePreset, true);
          setStatusNotice({ type: 'success', text: `${browser.name}: ${item.label} completed.` });
        } else {
          setBrowsers((prev) => prev.map((b) => {
            if (b.id !== browser.id) return b;
            const nextValues = { ...(b.currentValues || {}), [item.id]: value };
            const updated = {
              ...b,
              currentValues: nextValues,
              managedEntries: Object.entries(nextValues)
                .filter(([, v]) => v !== null && v !== undefined)
                .map(([id]) => {
                  const def = (b.optimizations || []).find((d) => d.id === id);
                  return { id: `browser:${b.id}:${id}`, label: `${b.name} — ${def?.label || id}` };
                })
            };
            return { ...updated, activePreset: classifyPresetLocal(updated) };
          }));
          setStatusNotice({ type: 'success', text: `${browser.name}: ${item.label} updated.` });
        }
      }
    } catch (err) {
      setStatusNotice({ type: 'error', text: `${browser.name}: ${err?.message || `Failed updating ${item.label}.`}` });
    } finally {
      setBusyKey(null);
    }
  }, [applyLocalPresetState, runScan]);

  const handleFixFaults = useCallback(async (browser, faultIds) => {
    if (!faultIds || faultIds.length === 0) return;
    const allLiveSafe = faultIds.every((fid) => {
      const match = (browser.findings || []).find((f) => f.id === fid);
      return match ? !match.requiresClosed : false;
    });
    if (browser.isRunning && !allLiveSafe) {
      setRestartPrompt({
        browser,
        kind: 'faults',
        faultIds,
        actionLabel: `Repair ${faultIds.length} detected fault(s)`,
        step: 'confirm'
      });
      return;
    }
    setBusyKey(`${browser.id}:faults`);
    try {
      if (hasElectronBrowserApi()) {
        const res = await window.electronAPI.fixBrowserFaults(browser.id, faultIds);
        if (!res?.ok) {
          setStatusNotice({ type: 'error', text: res?.error || 'Could not complete selected repairs.' });
        } else {
          setStatusNotice({
            type: 'success',
            text: `Repaired ${res.fixed.length} issue(s) in ${browser.name}${res.freedBytes ? ` · ${formatBytes(res.freedBytes)} freed` : ''}.`
          });
        }
        await runScan();
      } else {
        setBrowsers((prev) => prev.map((b) => {
          if (b.id !== browser.id) return b;
          const remaining = (b.findings || []).filter((f) => !faultIds.includes(f.id));
          return {
            ...b,
            findings: remaining,
            health: {
              totalFaults: remaining.filter((f) => f.severity === 'warning' || f.severity === 'critical').length,
              criticalCount: remaining.filter((f) => f.severity === 'critical').length,
              warningCount: remaining.filter((f) => f.severity === 'warning').length,
              infoCount: remaining.filter((f) => f.severity === 'info').length,
              reclaimableBytes: remaining.reduce((a, f) => a + (f.reclaimableBytes || 0), 0),
              autoFixableCount: remaining.filter((f) => f.safeAutoFix).length,
              status: remaining.some((f) => f.severity === 'warning' || f.severity === 'critical') ? 'warning' : 'healthy'
            }
          };
        }));
        setStatusNotice({ type: 'success', text: `Repaired ${faultIds.length} issue(s) in ${browser.name}.` });
      }
    } catch (err) {
      setStatusNotice({ type: 'error', text: `${browser.name}: ${err?.message || 'Could not complete selected repairs.'}` });
    } finally {
      setBusyKey(null);
    }
  }, [runScan]);

  const totalAutoFixable = useMemo(
    () => browsers.reduce((acc, b) => acc + Number(b.health?.autoFixableCount || 0), 0),
    [browsers]
  );

  const handleAutoFixAll = useCallback(async () => {
    const withFixes = browsers.filter((b) => (b.findings || []).some((f) => f.safeAutoFix));
    if (withFixes.length === 0) return;
    let totalFixed = 0;
    let totalFreed = 0;
    const errors = [];
    const deferredRunning = [];

    setBusyKey('global:autofix');
    try {
      for (const b of withFixes) {
        const fixable = (b.findings || []).filter((f) => f.safeAutoFix);
        const liveIds = fixable.filter((f) => !f.requiresClosed).map((f) => f.id);
        const closedIds = fixable.filter((f) => f.requiresClosed).map((f) => f.id);
        const runIds = b.isRunning ? liveIds : [...liveIds, ...closedIds];

        if (runIds.length > 0) {
          if (hasElectronBrowserApi()) {
            const res = await window.electronAPI.fixBrowserFaults(b.id, runIds);
            if (res?.ok) {
              totalFixed += res.fixed?.length || 0;
              totalFreed += Number(res.freedBytes || 0);
            } else {
              errors.push(`${b.name}: ${res?.error || 'repair failed'}`);
            }
          } else {
            totalFixed += runIds.length;
          }
        }
        if (b.isRunning && closedIds.length > 0) {
          deferredRunning.push({ browser: b, faultIds: closedIds });
        }
      }

      if (hasElectronBrowserApi()) await runScan();
      if (errors.length > 0) {
        setStatusNotice({ type: 'error', text: `Auto-fix errors: ${errors.join(' · ')}` });
      } else {
        const freed = totalFreed ? ` · ${formatBytes(totalFreed)} freed` : '';
        const pending = deferredRunning.length
          ? ` · ${deferredRunning.length} running browser(s) need close & restart`
          : '';
        setStatusNotice({
          type: 'success',
          text: `Auto-fixed ${totalFixed} issue(s)${freed}${pending}.`
        });
      }
      if (deferredRunning.length > 0) {
        const first = deferredRunning[0];
        setRestartPrompt({
          browser: first.browser,
          kind: 'faults',
          faultIds: first.faultIds,
          actionLabel: `Repair ${first.faultIds.length} detected fault(s)`,
          step: 'confirm'
        });
      }
    } catch (err) {
      setStatusNotice({ type: 'error', text: err?.message || 'Unexpected error during auto-fix.' });
    } finally {
      setBusyKey(null);
    }
  }, [browsers, runScan]);

  const handleRevertBrowser = useCallback(async (browser) => {
    setBusyKey(`${browser.id}:revert`);
    try {
      if (hasElectronBrowserApi()) {
        const res = await window.electronAPI.revertBrowserChanges(browser.id);
        setStatusNotice({
          type: res?.ok ? 'success' : 'error',
          text: res?.ok
            ? `Reverted ${res.reverted.length} managed change(s) for ${browser.name}.`
            : `Some changes could not be reverted for ${browser.name}.`
        });
        await runScan();
      } else {
        applyLocalPresetState(browser.id, 'default', false);
        setStatusNotice({ type: 'success', text: `Reverted managed changes for ${browser.name}.` });
      }
    } catch (err) {
      setStatusNotice({ type: 'error', text: `${browser.name}: ${err?.message || 'Could not revert changes.'}` });
    } finally {
      setBusyKey(null);
    }
  }, [applyLocalPresetState, runScan]);

  const handleRevertAll = useCallback(async () => {
    setBusyKey('global:revert');
    try {
      if (hasElectronBrowserApi()) {
        const res = await window.electronAPI.revertAllBrowserChanges();
        setStatusNotice({
          type: res?.ok ? 'success' : 'error',
          text: res?.ok
            ? `Reverted ${res.reverted.length} browser change(s) via Config Ledger.`
            : 'Some browser changes could not be reverted.'
        });
        await runScan();
      } else {
        browsers.forEach((b) => applyLocalPresetState(b.id, 'default', false));
        setStatusNotice({ type: 'success', text: 'Reverted all managed browser changes.' });
      }
    } catch (err) {
      setStatusNotice({ type: 'error', text: err?.message || 'Could not revert browser changes.' });
    } finally {
      setBusyKey(null);
    }
  }, [applyLocalPresetState, browsers, runScan]);

  // Fail-safe abort/close: immediately dismisses the modal and invalidates any in-flight step callbacks
  const handleCancelRestartPrompt = useCallback(() => {
    gracefulRunIdRef.current += 1;
    setRestartPrompt(null);
    setBusyKey(null);
  }, []);

  // Graceful Close → Optimize → Relaunch lifecycle handler
  const runGracefulSequence = useCallback(async (confirmForce = false) => {
    const p = restartPrompt;
    if (!p) return;
    const browser = p.browser;
    const runId = ++gracefulRunIdRef.current;
    const isStale = () => gracefulRunIdRef.current !== runId;

    setRestartPrompt((cur) => cur ? { ...cur, step: 'closing', errorMessage: '' } : null);

    try {
      if (hasElectronBrowserApi()) {
        const closeRes = await window.electronAPI.closeBrowserGracefully(browser.id, { timeoutMs: 8000, confirmForce });
        if (isStale()) return;
        if (!closeRes?.closed) {
          setRestartPrompt((cur) => cur ? {
            ...cur,
            step: 'stuck',
            remainingCount: closeRes?.remainingPids?.length || 1,
            errorMessage: closeRes?.error || 'Browser is still open.'
          } : null);
          return;
        }
      } else {
        await new Promise((r) => setTimeout(r, 350));
        if (isStale()) return;
      }

      setRestartPrompt((cur) => cur ? { ...cur, step: 'optimizing' } : null);
      let summaryText = '';

      if (p.kind === 'preset') {
        if (hasElectronBrowserApi()) {
          const res = await window.electronAPI.applyBrowserPreset(browser.id, p.preset, { liveSafeOnly: false });
          if (isStale()) return;
          if (res && res.ok === false && Array.isArray(res.errors) && res.errors.length > 0) {
            const firstErr = res.errors[0]?.error || 'One or more maintenance steps failed.';
            setRestartPrompt((cur) => cur ? { ...cur, step: 'error', errorMessage: firstErr } : null);
            return;
          }
          summaryText = `Applied ${formatPresetLabel(p.preset)}${res?.freedBytes ? ` and freed ${formatBytes(res.freedBytes)}` : ''}.`;
        } else {
          await new Promise((r) => setTimeout(r, 350));
          if (isStale()) return;
          applyLocalPresetState(browser.id, p.preset, true);
          summaryText = `Applied ${formatPresetLabel(p.preset)} and cleared disposable caches safely.`;
        }
      } else if (p.kind === 'faults') {
        if (hasElectronBrowserApi()) {
          const res = await window.electronAPI.fixBrowserFaults(browser.id, p.faultIds);
          if (isStale()) return;
          if (res && res.ok === false && Array.isArray(res.errors) && res.errors.length > 0) {
            const firstErr = res.errors[0]?.error || 'One or more repairs failed.';
            setRestartPrompt((cur) => cur ? { ...cur, step: 'error', errorMessage: firstErr } : null);
            return;
          }
          summaryText = `Repaired ${res?.fixed?.length || 0} fault(s)${res?.freedBytes ? ` and freed ${formatBytes(res.freedBytes)}` : ''}.`;
        } else {
          await new Promise((r) => setTimeout(r, 350));
          if (isStale()) return;
          summaryText = `Repaired ${p.faultIds.length} fault(s) cleanly.`;
        }
      } else if (p.kind === 'toggle' && p.item) {
        if (hasElectronBrowserApi()) {
          const res = await window.electronAPI.setBrowserToggle(browser.id, p.item.id, p.value);
          if (isStale()) return;
          if (res && res.ok === false) {
            setRestartPrompt((cur) => cur ? { ...cur, step: 'error', errorMessage: res.error || 'Could not apply browser setting.' } : null);
            return;
          }
        } else {
          await new Promise((r) => setTimeout(r, 300));
          if (isStale()) return;
        }
        summaryText = `Updated "${p.item.label}".`;
      }

      setRestartPrompt((cur) => cur ? { ...cur, step: 'relaunching' } : null);
      if (hasElectronBrowserApi()) {
        await window.electronAPI.relaunchBrowser(browser.id);
        if (isStale()) return;
        await runScan();
        if (isStale()) return;
      } else {
        await new Promise((r) => setTimeout(r, 250));
        if (isStale()) return;
      }

      setRestartPrompt((cur) => cur ? { ...cur, step: 'done', summaryText } : null);
    } catch (err) {
      if (isStale()) return;
      setRestartPrompt((cur) => cur ? {
        ...cur,
        step: 'error',
        errorMessage: err?.message || 'Unexpected error while optimizing browser.'
      } : null);
    }
  }, [applyLocalPresetState, restartPrompt, runScan]);

  return (
    <div className="w-full max-w-[104rem] mx-auto space-y-5 pb-10 font-sans">
      {/* Page Title Row (matches Recovery, Cleaner & Optimizer tabs — transparent, no <header> bar) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center space-x-3 min-w-0">
          <Icon3D name="browser" size={34} active className="shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <h2 className="text-base font-extrabold uppercase tracking-wider text-white font-sans whitespace-nowrap">
                Browser Optimizer &amp; Fault Doctor
              </h2>
              {scannedAt && (
                <span className="chrono-badge bg-[#ff5500]/15 text-[#ff5500] border border-[#ff5500]/40 font-mono whitespace-nowrap shrink-0">
                  {totals.browserCount} DETECTED{isPreview ? ' · PREVIEW' : ''}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Credibility-verified RAM, CPU, and GPU optimization with safe rollback across all installed Chromium and Gecko browsers.
            </p>
          </div>
        </div>
      </div>

      {/* Sub-tab bar: Browser Optimizer | Browser Extensions */}
      <div role="tablist" aria-label="Browser views" className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'optimizer'}
          onClick={() => setActiveSubTab('optimizer')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-all border ${
            activeSubTab === 'optimizer'
              ? 'bg-[#ff5500] text-white border-[#ff7733] shadow-[0_0_16px_rgba(255,85,0,0.3)]'
              : 'chrono-plate text-slate-300 border-white/[0.08] hover:border-white/20 hover:text-white'
          }`}
        >
          <Icon3D name="browser" size={16} active={activeSubTab === 'optimizer'} />
          <span>Browser Optimizer</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'extensions'}
          onClick={() => setActiveSubTab('extensions')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-all border ${
            activeSubTab === 'extensions'
              ? 'bg-[#ff5500] text-white border-[#ff7733] shadow-[0_0_16px_rgba(255,85,0,0.3)]'
              : 'chrono-plate text-slate-300 border-white/[0.08] hover:border-white/20 hover:text-white'
          }`}
        >
          <Icon3D name="extensions" size={16} active={activeSubTab === 'extensions'} />
          <span>Browser Extensions</span>
          <span className={`font-mono text-[9px] px-1.5 py-0.5 rounded ${activeSubTab === 'extensions' ? 'bg-black/25 text-white' : 'bg-white/[0.06] text-slate-300'}`}>
            AUDIT
          </span>
        </button>
      </div>

      {activeSubTab === 'extensions' && (
        <BrowserExtensionsPanel onLog={onLog} />
      )}

      {activeSubTab === 'optimizer' && (
      <>
      {/* Action Toolbar Row (matches Recovery & Cleaner tabs) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SafetyTierBadge
          compact
          tier="safe_recommended"
          plainSummary="Uses official per-user browser policies with Config Ledger rollback. Never force-closes running browsers silently."
        />

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || Boolean(busyKey)}
            onClick={runScan}
            className="inline-flex items-center gap-1.5 rounded-xl chrono-btn-subtle px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider whitespace-nowrap cursor-pointer disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[#ff5500]' : ''}`} />
            <span>Scan All</span>
          </button>

          <button
            type="button"
            disabled={loading || Boolean(busyKey) || browsers.length === 0}
            onClick={() => handleRequestApplyAllPreset('safe_balanced')}
            className="inline-flex items-center gap-1.5 rounded-xl border sn-tone-success px-3.5 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider whitespace-nowrap transition hover:brightness-110 cursor-pointer disabled:opacity-45"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>1-Click Safe Balanced</span>
          </button>

          <button
            type="button"
            disabled={loading || Boolean(busyKey) || browsers.length === 0}
            onClick={() => handleRequestApplyAllPreset('pro')}
            className="inline-flex items-center gap-1.5 rounded-xl border sn-tone-warn px-3.5 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider whitespace-nowrap transition hover:brightness-110 cursor-pointer disabled:opacity-45"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Pro Mode</span>
          </button>

          {totalAutoFixable > 0 && (
            <button
              type="button"
              disabled={loading || Boolean(busyKey)}
              onClick={handleAutoFixAll}
              className="inline-flex items-center gap-1.5 rounded-xl border sn-tone-info px-3.5 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider whitespace-nowrap transition hover:brightness-110 cursor-pointer disabled:opacity-45"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Auto-Fix All ({totalAutoFixable})</span>
            </button>
          )}

          {totals.managedChanges > 0 && (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={handleRevertAll}
              className="inline-flex items-center gap-1.5 rounded-xl chrono-btn-subtle px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Revert All ({totals.managedChanges})</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {statusNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-mono ${
            statusNotice.type === 'error' ? 'sn-tone-danger' : 'sn-tone-success'
          }`}
        >
          <span>{statusNotice.text}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-[11px] font-mono font-bold uppercase opacity-80 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border sn-tone-danger p-4 text-xs font-mono">
          {errorMsg}
        </div>
      )}

      {/* Summary KPI Strip (single outer plate with 4 subtle inner wells) */}
      <section
        aria-label="Browser resource summary"
        className="chrono-plate rounded-2xl p-4 grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="chrono-well rounded-xl p-3.5 border border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">Active Browser RAM</p>
            <Cpu className="h-3.5 w-3.5 text-[#ff5500] shrink-0" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-white">{formatRamMb(totals.totalRamMb)}</p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
            {totals.runningCount} running · {totals.totalProcesses} processes
          </p>
        </div>

        <div className="chrono-well rounded-xl p-3.5 border border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">Reclaimable Cache</p>
            <HardDrive className="h-3.5 w-3.5 text-sky-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-white">{formatBytes(totals.reclaimableBytes)}</p>
          <p className="mt-0.5 text-[11px] font-mono text-slate-400">HTTP, Code, GPU/Dawn &amp; SW caches</p>
        </div>

        <div className="chrono-well rounded-xl p-3.5 border border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">Detected Faults</p>
            {totals.totalFaults > 0 ? (
              <AlertTriangle className={`h-3.5 w-3.5 shrink-0 ${totals.criticalFaults > 0 ? 'text-rose-400' : 'text-amber-400'}`} />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            )}
          </div>
          <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-white">
            {totals.totalFaults}
          </p>
          <p className="mt-0.5 text-[11px] font-mono text-slate-400">
            {totals.totalFaults === 0 ? 'All inspected configs healthy' : 'Open a browser to Scan & Fix'}
          </p>
        </div>

        <div className="chrono-well rounded-xl p-3.5 border border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">Rollback Entries</p>
            <RotateCcw className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold tracking-tight tabular-nums text-white">{totals.managedChanges}</p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
            {totals.safeCount} Safe Balanced · {totals.proCount} Pro Mode
          </p>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1 rounded-xl chrono-well border border-white/[0.08] p-1"
          role="tablist"
          aria-label="Filter detected browsers"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'chrono-btn border-transparent shadow-[0_6px_16px_rgba(var(--th-accent-rgb),0.28)]'
                    : 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.07] hover:border-white/[0.14]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="relative flex items-center sm:w-64">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter browsers..."
            aria-label="Filter browsers by name or family"
            className="h-9 w-full rounded-xl sn-input pl-8 pr-8 text-xs font-mono"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear browser search"
              className="absolute right-2.5 p-0.5 rounded text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Browser List (Suite Chrono Cards) */}
      {loading ? (
        <div className="chrono-plate rounded-2xl border border-white/[0.08] p-10 flex flex-col items-center justify-center gap-3 text-slate-400" aria-busy="true" aria-label="Scanning installed browsers">
          <Loader2 className="h-6 w-6 animate-spin text-[#ff5500]" />
          <p className="text-xs font-mono uppercase tracking-wider">Scanning installed Chromium &amp; Gecko browsers...</p>
        </div>
      ) : filteredBrowsers.length === 0 ? (
        <div className="chrono-plate rounded-2xl border border-white/[0.08] p-12 text-center">
          <p className="text-sm font-bold text-white">No matching installed browsers found</p>
          <p className="mt-1 text-xs text-slate-400">
            Try clearing your search filter or run Scan All to check standard install locations.
          </p>
          <button
            type="button"
            onClick={() => { setFilter('all'); setSearchQuery(''); runScan(); }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border sn-tone-info px-4 py-2 text-[11px] font-mono font-bold uppercase tracking-wider hover:brightness-110 transition cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-Scan Browsers
          </button>
        </div>
      ) : (
        <div className="chrono-plate rounded-2xl p-4 space-y-2.5">
          {filteredBrowsers.map((b) => {
            const faults = b.health?.totalFaults || 0;
            const faultToneCls = b.health?.criticalCount > 0
              ? 'sn-tone-danger'
              : faults > 0
                ? 'sn-tone-warn'
                : 'sn-tone-success';

            return (
              <div
                key={b.id}
                className="chrono-well rounded-xl border border-white/[0.06] p-3.5 flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between transition-colors hover:border-white/[0.14]"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl chrono-well border border-white/[0.08]">
                    <AppBrandLogo name={b.name} size={28} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold tracking-tight text-white">{b.name}</h3>
                      <span className="chrono-badge chrono-well border border-white/[0.08] text-slate-300 font-mono">
                        {b.family === 'gecko' ? 'GECKO' : 'CHROMIUM'}
                      </span>
                      <span className="chrono-badge chrono-well border border-white/[0.08] text-slate-400 font-mono">
                        {formatPolicySupportLabel(b.policySupport)}
                      </span>
                      <span className={`chrono-badge border font-mono ${faultToneCls}`}>
                        {faults > 0 ? `${faults} FAULT${faults === 1 ? '' : 'S'}` : 'HEALTHY'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400">
                      <span className={b.isRunning ? 'text-emerald-400 font-semibold' : ''}>
                        {b.isRunning ? `Running · ${b.metrics.processCount} procs · ${formatRamMb(b.metrics.ramMb)}` : 'Closed'}
                      </span>
                      <span>Cache: <strong className="text-slate-200">{formatBytes(b.totalCacheBytes)}</strong></span>
                      <span>Profile: <strong className="text-slate-200">{formatPresetLabel(b.activePreset)}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {b.policySupport !== 'maintenance_only' && (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleRequestApplyPreset(b, 'safe_balanced')}
                        className={`px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider rounded-xl border transition cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                          b.activePreset === 'safe_balanced'
                            ? 'sn-tone-success'
                            : 'chrono-btn-subtle text-slate-300 hover:text-white'
                        }`}
                      >
                        Safe Balanced
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleRequestApplyPreset(b, 'pro')}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider rounded-xl border transition cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                          b.activePreset === 'pro'
                            ? 'sn-tone-warn'
                            : 'sn-tone-info hover:brightness-110'
                        }`}
                      >
                        <Zap className="h-3 w-3" />
                        <span>Pro</span>
                      </button>
                    </>
                  )}

                  {(b.health?.autoFixableCount || 0) > 0 && (
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => handleFixFaults(b, (b.findings || []).filter((f) => f.safeAutoFix).map((f) => f.id))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider rounded-xl border sn-tone-warn hover:brightness-110 transition cursor-pointer whitespace-nowrap disabled:opacity-45"
                    >
                      <Wrench className="h-3 w-3" />
                      <span>Fix ({b.health.autoFixableCount})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedBrowserId(b.id)}
                    aria-label={`Inspect and configure ${b.name}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider rounded-xl chrono-btn-subtle text-slate-200 hover:text-white transition cursor-pointer whitespace-nowrap"
                  >
                    <span>Configure</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Transparency Drawer: Rejected Unsafe / Deprecated Tweaks */}
      {rejectedTweaks.length > 0 && (
        <section className="chrono-plate rounded-2xl border border-white/[0.08] overflow-hidden">
          <button
            type="button"
            aria-expanded={showRejected}
            onClick={() => setShowRejected((v) => !v)}
            className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-slate-200">
              <Ban className="h-4 w-4 text-slate-400 shrink-0" />
              <span>Intentionally Rejected Unsafe / Deprecated Tweaks</span>
              <span className="chrono-badge chrono-well border border-white/[0.08] text-slate-400 font-mono">
                {rejectedTweaks.length}
              </span>
            </div>
            <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${showRejected ? 'rotate-180' : ''}`} />
          </button>
          {showRejected && (
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.08] px-5">
              {rejectedTweaks.map((item) => (
                <div key={item.name} className="py-3 text-xs">
                  <p className="font-semibold text-white">{item.name}</p>
                  <p className="mt-0.5 leading-relaxed text-slate-400">{item.reason}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      </>
      )}

      {/* Inspector Drawer */}
      <BrowserInspectorDrawer
        browser={selectedBrowser}
        isLight={isLight}
        busyKey={busyKey}
        onClose={() => setSelectedBrowserId(null)}
        onApplyPreset={handleRequestApplyPreset}
        onToggleItem={handleToggleItem}
        onFixFaults={handleFixFaults}
        onRevertBrowser={handleRevertBrowser}
      />

      {/* Pro Mode Delta Preview Modal */}
      <BrowserProPreviewModal
        preview={proPreview}
        isLight={isLight}
        onCancel={() => setProPreview(null)}
        onConfirm={handleConfirmProPreview}
      />

      {/* Graceful Close, Optimize & Relaunch Modal */}
      <BrowserGracefulRestartModal
        promptState={restartPrompt}
        isLight={isLight}
        onCancel={handleCancelRestartPrompt}
        onApplyLiveSafeOnly={async () => {
          const p = restartPrompt;
          setRestartPrompt(null);
          if (!p) return;
          if (p.kind === 'preset') await executePreset(p.browser, p.preset, true);
        }}
        onGracefulOptimizeRelaunch={() => runGracefulSequence(false)}
        onForceCloseRemaining={() => runGracefulSequence(true)}
      />
    </div>
  );
}
