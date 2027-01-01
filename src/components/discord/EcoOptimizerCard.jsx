import { useEffect, useMemo, useState } from 'react';
import {
  Leaf,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  ArrowRight,
  X
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  computeEcoOptimizationPlan,
  buildEcoPatch
} from '../../utils/ecoOptimizer.mjs';

export default function EcoOptimizerCard({ isOpen, onClose }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const {
    prefs,
    updatePrefs,
    resourceUsage,
    humDetectedHz,
    engine,
    setStatusNote
  } = useVoiceStudio();

  const plan = useMemo(
    () => computeEcoOptimizationPlan(prefs, {
      humDetectedHz: Number(humDetectedHz) || 0,
      gpuOffloadActive: Boolean(engine?.gpuOffloadActive)
    }),
    [prefs, humDetectedHz, engine?.gpuOffloadActive]
  );

  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [appliedCountNote, setAppliedCountNote] = useState(0);

  // Sync default selections whenever card opens
  useEffect(() => {
    if (!isOpen) return;
    setSelectedKeys(new Set(plan.recommendations.filter((r) => r.defaultSelected).map((r) => r.key)));
    // Only reset on open transition so user checkbox toggles remain intact
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const wellCls = isLight
    ? 'bg-slate-50 border-slate-200'
    : 'bg-white/[0.03] border-white/[0.08]';
  const rowBorderCls = isLight ? 'border-slate-200' : 'border-white/[0.06]';
  const mutedStyle = { color: isLight ? '#475569' : 'var(--text-muted)' };

  const activeRecs = plan.recommendations;
  const checkedCount = activeRecs.filter((r) => selectedKeys.has(r.key)).length;

  const toggleKey = (key) => {
    setAppliedCountNote(0);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAll = () => {
    setAppliedCountNote(0);
    setSelectedKeys(new Set(activeRecs.map((r) => r.key)));
  };

  const selectNone = () => {
    setAppliedCountNote(0);
    setSelectedKeys(new Set());
  };

  const handleApply = () => {
    const { patch, previous, appliedCount } = buildEcoPatch(prefs, activeRecs, selectedKeys);
    if (appliedCount === 0) return;
    setUndoSnapshot({ previous, appliedCount });
    updatePrefs(patch);
    setAppliedCountNote(appliedCount);
    setSelectedKeys(new Set());
    setStatusNote?.(`Applied ${appliedCount} Eco optimization${appliedCount === 1 ? '' : 's'} — Zero-Leak Shield & noise suppression untouched.`);
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    updatePrefs(undoSnapshot.previous);
    const restoredCount = undoSnapshot.appliedCount;
    setUndoSnapshot(null);
    setAppliedCountNote(0);
    setStatusNote?.(`Reverted ${restoredCount} Eco optimization${restoredCount === 1 ? '' : 's'}.`);
  };

  return (
    <div
      id="voice-eco-optimizer-card"
      role="region"
      aria-label="Eco Resource Optimizer preview"
      className={`rounded-xl border p-3.5 space-y-3 ${wellCls}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
            <Leaf className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Eco Resource Optimizer</span>
            {resourceUsage && (
              <span className="text-[11px] font-mono tabular-nums font-normal" style={mutedStyle}>
                Host {resourceUsage.audioHostCpuPct}% / {resourceUsage.audioHostRamMb} MB · UI {resourceUsage.uiCpuPct}% / {resourceUsage.uiRamMb} MB · 0 VRAM
              </span>
            )}
          </div>
          <p className="text-[11.5px] flex items-center gap-1.5" style={mutedStyle}>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            {plan.protectedNote}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Eco Resource Optimizer"
          className="p-1 rounded-md hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Inline Undo banner after applying */}
      {undoSnapshot && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'}`}
        >
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {appliedCountNote > 0
              ? `Applied ${appliedCountNote} Eco tweak${appliedCountNote === 1 ? '' : 's'}. Audio quality unchanged.`
              : `Last Eco apply (${undoSnapshot.appliedCount} tweak${undoSnapshot.appliedCount === 1 ? '' : 's'}) can be reverted.`}
          </span>
          <button
            type="button"
            id="voice-eco-undo-btn"
            onClick={handleUndo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-400/50 text-[11px] font-semibold cursor-pointer hover:opacity-85 shrink-0"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Undo Eco
          </button>
        </div>
      )}

      {/* Preview diff table */}
      {activeRecs.length === 0 ? (
        <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2.5 text-[12px] text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          Already tuned for ultra-low CPU, RAM &amp; 0 VRAM while keeping Zero-Leak Shield and RNNoise at full strength.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold">
              {checkedCount} of {activeRecs.length} tweak{activeRecs.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={selectAll} className="underline underline-offset-2 cursor-pointer text-emerald-400 hover:opacity-80">
                All
              </button>
              <button type="button" onClick={selectNone} className="underline underline-offset-2 cursor-pointer hover:opacity-80" style={mutedStyle}>
                None
              </button>
            </div>
          </div>

          <div className={`rounded-lg border overflow-hidden ${isLight ? 'bg-white border-slate-200' : 'bg-[#0f1319] border-white/[0.08]'}`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11.5px]">
                <thead className={`text-[10px] uppercase tracking-wider border-b ${isLight ? 'bg-slate-100 border-slate-200 text-slate-600' : 'bg-white/[0.03] border-white/[0.08] text-slate-400'}`}>
                  <tr>
                    <th className="py-1.5 pl-3 pr-2 w-8"><span className="sr-only">Select</span></th>
                    <th className="py-1.5 px-2 font-semibold">Setting</th>
                    <th className="py-1.5 px-2 font-semibold text-right whitespace-nowrap">Current</th>
                    <th className="py-1.5 px-1 w-5"><span className="sr-only">to</span></th>
                    <th className="py-1.5 px-2 font-semibold text-right whitespace-nowrap">Eco Target</th>
                    <th className="py-1.5 pl-2 pr-3 font-semibold text-right whitespace-nowrap">Impact</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRecs.map((item) => {
                    const checked = selectedKeys.has(item.key);
                    return (
                      <tr
                        key={item.key}
                        onClick={() => toggleKey(item.key)}
                        className={`border-b last:border-b-0 cursor-pointer ${rowBorderCls} ${isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.04]'}`}
                        title={item.reason}
                      >
                        <td className="py-2 pl-3 pr-2 align-middle">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleKey(item.key)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Apply Eco tweak: ${item.label}`}
                            className="accent-emerald-400 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2 align-middle">
                          <span className="font-medium block leading-tight">{item.label}</span>
                          <span className="text-[10px]" style={mutedStyle}>{item.category}</span>
                        </td>
                        <td className="py-2 px-2 align-middle text-right font-mono tabular-nums whitespace-nowrap" style={mutedStyle}>
                          {item.currentFormatted}
                        </td>
                        <td className="py-2 px-1 align-middle text-center">
                          <ArrowRight className="w-3 h-3 inline opacity-45" aria-hidden="true" />
                        </td>
                        <td className="py-2 px-2 align-middle text-right font-mono tabular-nums whitespace-nowrap font-semibold text-emerald-400">
                          {item.recommendedFormatted}
                        </td>
                        <td className="py-2 pl-2 pr-3 align-middle text-right whitespace-nowrap text-[10.5px]" style={mutedStyle}>
                          {item.impact}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={onClose}
              className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${wellCls}`}
            >
              Close
            </button>
            <button
              type="button"
              id="voice-eco-apply-btn"
              disabled={checkedCount === 0}
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer disabled:opacity-45 bg-emerald-400 text-slate-950 hover:opacity-90 transition-opacity"
            >
              <Leaf className="w-3.5 h-3.5" aria-hidden="true" />
              Apply Selected{checkedCount > 0 ? ` (${checkedCount})` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
