import { useEffect, useMemo, useState } from 'react';
import {
  X,
  Sliders,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useVoiceStudio } from '../../context/VoiceStudioContext';
import {
  MIC_SETUP_PRESETS,
  getMicPresetById,
  detectRecommendedPresetId,
  computePresetDiffRows,
  buildPresetPatch
} from '../../utils/micSetupPresets.mjs';

export default function SmartPresetModal({ isOpen, onClose, activeMicLabel = '' }) {
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const {
    prefs,
    updatePrefs,
    humDetectedHz,
    digitalLeakRisks,
    setStatusNote
  } = useVoiceStudio();

  const hasDigitalLeakRisk = Array.isArray(digitalLeakRisks) && digitalLeakRisks.length > 0;

  const recommendation = useMemo(
    () => detectRecommendedPresetId(activeMicLabel, {
      humDetectedHz: Number(humDetectedHz) || 0,
      digitalLeakRisk: hasDigitalLeakRisk
    }),
    [activeMicLabel, humDetectedHz, hasDigitalLeakRisk]
  );

  const [selectedPresetId, setSelectedPresetId] = useState(recommendation.presetId);
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [appliedInfo, setAppliedInfo] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  const selectedPreset = useMemo(() => getMicPresetById(selectedPresetId), [selectedPresetId]);

  const diff = useMemo(
    () => computePresetDiffRows(prefs, selectedPreset.settings),
    [prefs, selectedPreset]
  );

  // When modal opens, default to the recommended preset and check all changed rows
  useEffect(() => {
    if (!isOpen) return;
    setSelectedPresetId(recommendation.presetId);
    setShowUnchanged(false);
    setAppliedInfo(null);
    const initialPreset = getMicPresetById(recommendation.presetId);
    const initialDiff = computePresetDiffRows(prefs, initialPreset.settings);
    setSelectedKeys(new Set(initialDiff.rows.filter((r) => r.changed).map((r) => r.key)));
    // Only reset on open transition so live toggling checkboxes isn't overwritten
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, recommendation.presetId]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleSelectPreset = (presetId) => {
    setSelectedPresetId(presetId);
    setAppliedInfo(null);
    const nextPreset = getMicPresetById(presetId);
    const nextDiff = computePresetDiffRows(prefs, nextPreset.settings);
    setSelectedKeys(new Set(nextDiff.rows.filter((r) => r.changed).map((r) => r.key)));
  };

  const toggleKey = (key) => {
    setAppliedInfo(null);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllChanged = () => {
    setAppliedInfo(null);
    setSelectedKeys(new Set(diff.rows.filter((r) => r.changed).map((r) => r.key)));
  };

  const selectNone = () => {
    setAppliedInfo(null);
    setSelectedKeys(new Set());
  };

  const handleApply = () => {
    const { patch, previous, appliedCount } = buildPresetPatch(diff.rows, selectedKeys);
    if (appliedCount === 0) return;
    setUndoSnapshot({ presetName: selectedPreset.name, previous, appliedCount });
    updatePrefs(patch);
    setAppliedInfo({ presetName: selectedPreset.name, count: appliedCount });
    setSelectedKeys(new Set());
    setStatusNote?.(`Applied ${appliedCount} setting${appliedCount === 1 ? '' : 's'} from ${selectedPreset.name}.`);
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    updatePrefs(undoSnapshot.previous);
    const restoredName = undoSnapshot.presetName;
    const restoredCount = undoSnapshot.appliedCount;
    setUndoSnapshot(null);
    setAppliedInfo(null);
    const nextDiff = computePresetDiffRows({ ...prefs, ...undoSnapshot.previous }, selectedPreset.settings);
    setSelectedKeys(new Set(nextDiff.rows.filter((r) => r.changed).map((r) => r.key)));
    setStatusNote?.(`Reverted ${restoredCount} setting${restoredCount === 1 ? '' : 's'} from ${restoredName}.`);
  };

  if (!isOpen) return null;

  const visibleRows = showUnchanged ? diff.rows : diff.rows.filter((r) => r.changed);
  const selectedChangedCount = diff.rows.filter((r) => r.changed && selectedKeys.has(r.key)).length;

  const surfaceCls = isLight
    ? 'bg-white border-slate-200 text-slate-900 shadow-2xl'
    : 'bg-[#101318] border-white/[0.12] text-slate-100 shadow-2xl';
  const wellCls = isLight
    ? 'bg-slate-50 border-slate-200'
    : 'bg-white/[0.03] border-white/[0.08]';
  const mutedStyle = { color: isLight ? '#475569' : 'var(--text-muted)' };
  const rowBorderCls = isLight ? 'border-slate-200' : 'border-white/[0.06]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-preset-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className={`w-full max-w-2xl rounded-xl border p-5 space-y-4 max-h-[88vh] overflow-y-auto ${surfaceCls}`}>
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h2 id="smart-preset-modal-title" className="text-[16px] font-semibold tracking-tight flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--th-accent)] shrink-0" aria-hidden="true" />
              Smart Mic Setup Presets
            </h2>
            <p className="text-[12.5px]" style={mutedStyle}>
              Choose a starting profile matched to your microphone and room. Review every change before applying.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Smart Mic Setup Presets"
            className="p-1.5 rounded-lg border border-transparent hover:border-white/15 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auto-detected hint banner */}
        <div className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] ${isLight ? 'bg-sky-50 border-sky-200 text-slate-800' : 'border-[var(--th-accent)]/35 bg-[var(--th-accent)]/10 text-slate-200'}`}>
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Sparkles className="w-4 h-4 text-[var(--th-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="font-semibold">
                {recommendation.confidence === 'high' ? 'Recommended for your mic: ' : (recommendation.confidence === 'medium' ? 'Suggested: ' : 'Default start: ')}
                {getMicPresetById(recommendation.presetId).name}
              </span>
              <span className="block text-[11.5px] opacity-85">
                {recommendation.reason}
                {activeMicLabel ? ` (${activeMicLabel})` : ''}
              </span>
            </div>
          </div>
          {selectedPresetId !== recommendation.presetId && (
            <button
              type="button"
              onClick={() => handleSelectPreset(recommendation.presetId)}
              className="px-2.5 py-1 rounded-md border border-[var(--th-accent)]/50 text-[11px] font-semibold text-[var(--th-accent)] cursor-pointer shrink-0 hover:opacity-85"
            >
              Use Recommended
            </button>
          )}
        </div>

        {/* Preset cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2" role="radiogroup" aria-label="Microphone setup presets">
          {MIC_SETUP_PRESETS.map((preset) => {
            const active = preset.id === selectedPresetId;
            const isRec = preset.id === recommendation.presetId;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectPreset(preset.id)}
                className={`text-left rounded-lg border p-2.5 space-y-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)] ${
                  active
                    ? 'border-[var(--th-accent)] bg-[var(--th-accent)]/12'
                    : `${wellCls} hover:border-[var(--th-accent)]/40`
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[12px] font-semibold truncate">{preset.name}</span>
                  <span className={`text-[10px] font-semibold whitespace-nowrap shrink-0 ${isRec ? 'text-[var(--th-accent)]' : ''}`} style={!isRec ? mutedStyle : undefined}>
                    {isRec ? 'Match' : preset.shortTag}
                  </span>
                </div>
                <p className="text-[11px] leading-snug line-clamp-2" style={mutedStyle}>
                  {preset.bestFor}
                </p>
              </button>
            );
          })}
        </div>

        {/* Applied confirmation banner */}
        {appliedInfo && (
          <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-emerald-300">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              Applied {appliedInfo.count} setting{appliedInfo.count === 1 ? '' : 's'} from <strong>{appliedInfo.presetName}</strong>.
            </span>
          </div>
        )}

        {/* Diff table toolbar */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-2">
              <span className="font-semibold">
                {diff.changedCount === 0
                  ? 'All settings already match'
                  : `${selectedChangedCount} of ${diff.changedCount} change${diff.changedCount === 1 ? '' : 's'} selected`}
              </span>
              {diff.changedCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={selectAllChanged}
                    className="underline underline-offset-2 cursor-pointer text-[var(--th-accent)] hover:opacity-80"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={selectNone}
                    className="underline underline-offset-2 cursor-pointer hover:opacity-80"
                    style={mutedStyle}
                  >
                    None
                  </button>
                </>
              )}
            </div>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none" style={mutedStyle}>
              <input
                type="checkbox"
                checked={showUnchanged}
                onChange={(e) => setShowUnchanged(e.target.checked)}
                className="accent-[var(--th-accent)] cursor-pointer"
              />
              Show unchanged ({diff.totalCount - diff.changedCount})
            </label>
          </div>

          {/* Diff Table */}
          <div className={`rounded-lg border overflow-hidden ${wellCls}`}>
            {visibleRows.length === 0 ? (
              <div className="px-4 py-5 text-center text-[12px] text-emerald-400 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                Your current settings already match {selectedPreset.name}.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead className={`sticky top-0 text-[10.5px] uppercase tracking-wider border-b ${isLight ? 'bg-slate-100 border-slate-200 text-slate-600' : 'bg-[#161a22] border-white/[0.08] text-slate-400'}`}>
                    <tr>
                      <th className="py-2 pl-3 pr-2 w-8"><span className="sr-only">Apply</span></th>
                      <th className="py-2 px-2 font-semibold">Setting</th>
                      <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Current</th>
                      <th className="py-2 px-1 w-6"><span className="sr-only">to</span></th>
                      <th className="py-2 pl-2 pr-3 font-semibold text-right whitespace-nowrap">Recommended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const checked = row.changed && selectedKeys.has(row.key);
                      return (
                        <tr
                          key={row.key}
                          onClick={row.changed ? () => toggleKey(row.key) : undefined}
                          className={`border-b last:border-b-0 ${rowBorderCls} ${
                            row.changed
                              ? (isLight ? 'cursor-pointer hover:bg-slate-100/80' : 'cursor-pointer hover:bg-white/[0.04]')
                              : 'opacity-55'
                          }`}
                        >
                          <td className="py-2 pl-3 pr-2 align-middle">
                            {row.changed ? (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleKey(row.key)}
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Apply ${row.label}`}
                                className="accent-[var(--th-accent)] cursor-pointer"
                              />
                            ) : (
                              <span className="inline-block w-3.5 text-center text-[10px]" style={mutedStyle}>—</span>
                            )}
                          </td>
                          <td className="py-2 px-2 align-middle">
                            <span className="font-medium block leading-tight">{row.label}</span>
                            <span className="text-[10px]" style={mutedStyle}>{row.group}</span>
                          </td>
                          <td className="py-2 px-2 align-middle text-right font-mono tabular-nums whitespace-nowrap" style={mutedStyle}>
                            {row.currentFormatted}
                          </td>
                          <td className="py-2 px-1 align-middle text-center">
                            {row.changed && <ArrowRight className="w-3 h-3 inline opacity-45" aria-hidden="true" />}
                          </td>
                          <td className={`py-2 pl-2 pr-3 align-middle text-right font-mono tabular-nums whitespace-nowrap ${row.changed ? 'font-semibold text-[var(--th-accent)]' : ''}`} style={!row.changed ? mutedStyle : undefined}>
                            {row.nextFormatted}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            {undoSnapshot && (
              <button
                type="button"
                onClick={handleUndo}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${wellCls}`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Undo Last Preset
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-3.5 py-2 rounded-lg border text-[12px] font-semibold cursor-pointer ${wellCls}`}
            >
              {appliedInfo ? 'Done' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={selectedChangedCount === 0}
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-semibold cursor-pointer disabled:opacity-45 bg-[var(--th-accent)] text-slate-950 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--th-accent)]"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Apply Selected{selectedChangedCount > 0 ? ` (${selectedChangedCount})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
