import React, { useState } from 'react';
import {
  ShieldCheck,
  Info,
  AlertTriangle,
  ShieldAlert,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ShieldPlus,
  Loader2,
  CheckCircle2,
  RotateCw,
  LogOut,
  BatteryWarning,
  HardDrive,
  Flame,
  PowerOff,
  Sliders
} from 'lucide-react';
import { useActionModal } from '../context/ActionModalContext';
import { TIER_DEFINITIONS } from '../hooks/useSafetyAndRig';

const TIER_META = {
  safe_recommended: {
    label: TIER_DEFINITIONS.safe_recommended.label,
    shortLabel: TIER_DEFINITIONS.safe_recommended.shortLabel,
    Icon: ShieldCheck
  },
  optional: {
    label: TIER_DEFINITIONS.optional.label,
    shortLabel: TIER_DEFINITIONS.optional.shortLabel,
    Icon: Info
  },
  caution: {
    label: TIER_DEFINITIONS.caution.label,
    shortLabel: TIER_DEFINITIONS.caution.shortLabel,
    Icon: AlertTriangle
  },
  advanced: {
    label: TIER_DEFINITIONS.advanced.label,
    shortLabel: TIER_DEFINITIONS.advanced.shortLabel,
    Icon: ShieldAlert
  }
};

function getChipMeta(chip) {
  const text = String(chip || '').trim();
  switch (text) {
    case 'Irreversible':
      return { tone: 'danger', Icon: Flame };
    case 'Make Restore Point First':
      return { tone: 'warning', Icon: ShieldPlus };
    case 'Close App First':
      return { tone: 'warning', Icon: PowerOff };
    case 'Reboot Required':
      return { tone: 'warning', Icon: RotateCw };
    case 'Reboot May Be Required':
      return { tone: 'info', Icon: RotateCw };
    case 'Signs You Out':
      return { tone: 'danger', Icon: LogOut };
    case 'Laptop / Battery Impact':
      return { tone: 'warning', Icon: BatteryWarning };
    case 'HDD Detected — Keep Enabled':
      return { tone: 'keep', Icon: HardDrive };
    case 'Interactive Installer':
      return { tone: 'info', Icon: Sliders };
    default:
      return { tone: 'info', Icon: Info };
  }
}

export default function SafetyTierBadge({
  safety,
  tier: tierProp,
  chips: chipsProp,
  compact = false,
  variant = 'inline',
  title,
  summary,
  onLog,
  showToast: showToastProp,
  className = '',
  defaultExpanded = false,
  restoreLabel
}) {
  const modalCtx = useActionModal();
  const notifyToast = showToastProp || modalCtx?.showToast;
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
  const [restoreState, setRestoreState] = useState({ status: 'idle', message: '' });

  const resolvedTierKey = tierProp || safety?.tier || 'optional';
  const tierInfo = TIER_META[resolvedTierKey] || TIER_META.optional;
  const TierIcon = tierInfo.Icon;

  const chipList = Array.from(
    new Set([
      ...(Array.isArray(safety?.chips) ? safety.chips : []),
      ...(Array.isArray(chipsProp) ? chipsProp : [])
    ].filter(Boolean))
  );

  const hasRestoreChip = chipList.includes('Make Restore Point First');
  const plainSummary = summary || safety?.plainSummary || '';
  const expectedImpact = safety?.expectedImpact || '';
  const sideEffects = safety?.sideEffects || '';
  const nativeMethod = safety?.nativeMethod || '';
  const hasDetails = Boolean(plainSummary || expectedImpact || sideEffects || nativeMethod);

  const handleToggleExpand = (e) => {
    e.stopPropagation();
    setExpanded((prev) => !prev);
  };

  const handleCreateRestorePoint = async (e) => {
    e.stopPropagation();
    if (restoreState.status === 'creating') return;
    if (!window.electronAPI?.createRestorePoint) {
      setRestoreState({ status: 'error', message: 'Restore Point API unavailable.' });
      return;
    }

    setRestoreState({ status: 'creating', message: '' });
    const descTitle = restoreLabel || title || safety?.title || 'Suite Safety Checkpoint';
    const desc = `PC Suite: Before ${descTitle}`;

    onLog?.({
      title: 'Creating Safety Restore Point',
      type: 'info',
      message: `Creating Windows System Protection checkpoint "${desc}"...`
    });

    try {
      const res = await window.electronAPI.createRestorePoint(desc);
      if (res?.success) {
        setRestoreState({ status: 'done', message: 'Restore point created' });
        onLog?.({
          title: 'Restore Point Created',
          type: 'success',
          message: `Windows restore point "${desc}" created successfully.`
        });
        notifyToast?.({
          title: 'Restore Point Created',
          statusLabel: 'CHECKPOINT READY',
          type: 'success',
          message: `Snapshot "${desc}" registered in Windows System Protection.`
        });
      } else {
        const err = res?.error || 'Requires Administrator rights and System Protection enabled on C:.';
        setRestoreState({ status: 'error', message: err });
        onLog?.({ title: 'Restore Point Failed', type: 'error', message: err });
        notifyToast?.({
          title: 'Restore Point Failed',
          statusLabel: 'NOTICE',
          type: 'warning',
          message: err,
          requiresAdmin: /admin|elevat|privilege|access/i.test(err)
        });
      }
    } catch (err) {
      const msg = err?.message || 'Could not create restore point.';
      setRestoreState({ status: 'error', message: msg });
      onLog?.({ title: 'Restore Point Error', type: 'error', message: msg });
    }
  };

  const renderBadgeAndChips = () => (
    <div
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5"
      onClick={(e) => e.stopPropagation()}
    >
      <span
        className="safety-tier-badge inline-flex items-center gap-1 font-mono font-extrabold uppercase tracking-wider rounded-md border shrink-0"
        data-tier={resolvedTierKey}
        data-compact={compact ? 'true' : 'false'}
      >
        <TierIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>{tierInfo.label}</span>
      </span>

      {chipList.length > 0 && (
        <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] font-mono">
          {chipList.map((chip, idx) => {
            const meta = getChipMeta(chip);
            const ChipIcon = meta.Icon;
            return (
              <React.Fragment key={chip}>
                {idx > 0 && <span className="text-slate-500" aria-hidden="true">·</span>}
                <span
                  className="safety-chip-inline inline-flex items-center gap-1 font-medium shrink-0"
                  data-chip-tone={meta.tone}
                >
                  <ChipIcon className="w-2.5 h-2.5 shrink-0 opacity-85" aria-hidden="true" />
                  <span>{chip}</span>
                </span>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {(hasRestoreChip || hasDetails) && (
        <div className="inline-flex flex-wrap items-center gap-1.5">
          {hasRestoreChip && (
            <button
              type="button"
              onClick={handleCreateRestorePoint}
              disabled={restoreState.status === 'creating'}
              className="safety-restore-btn inline-flex items-center gap-1 font-mono font-bold rounded-lg border transition cursor-pointer shrink-0 disabled:opacity-60 whitespace-nowrap"
              data-status={restoreState.status}
              title="Create a Windows System Restore Point before applying this action"
            >
              {restoreState.status === 'creating' ? (
                <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" aria-hidden="true" />
              ) : restoreState.status === 'done' ? (
                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldPlus className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {restoreState.status === 'creating'
                  ? 'Creating Restore Point...'
                  : restoreState.status === 'done'
                  ? 'Restore Point Ready'
                  : 'Create Restore Point'}
              </span>
            </button>
          )}

          {hasDetails && (
            <button
              type="button"
              onClick={handleToggleExpand}
              aria-expanded={expanded}
              className="safety-help-toggle inline-flex items-center gap-1 font-sans font-semibold rounded-lg border transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <HelpCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>What does this do?</span>
              {expanded ? (
                <ChevronUp className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );

  const renderDisclosure = () => {
    if (!expanded || !hasDetails) return null;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="safety-disclosure-panel mt-2 rounded-xl border p-3 text-[11px] space-y-1.5 font-sans"
      >
        {plainSummary && (
          <div>
            <span className="safety-disclosure-label font-mono font-bold uppercase tracking-wider mr-1.5">
              Plain English:
            </span>
            <span className="safety-disclosure-text">{plainSummary}</span>
          </div>
        )}
        {expectedImpact && (
          <div>
            <span className="safety-disclosure-label font-mono font-bold uppercase tracking-wider mr-1.5">
              Expected Impact:
            </span>
            <span className="safety-disclosure-text">{expectedImpact}</span>
          </div>
        )}
        {sideEffects && (
          <div>
            <span className="safety-disclosure-label font-mono font-bold uppercase tracking-wider mr-1.5">
              Side Effects:
            </span>
            <span className="safety-disclosure-text">{sideEffects}</span>
          </div>
        )}
        {nativeMethod && (
          <div className="pt-0.5">
            <span className="safety-disclosure-label font-mono font-bold uppercase tracking-wider mr-1.5">
              Windows Method:
            </span>
            <code className="safety-disclosure-code font-mono text-[10px] px-1.5 py-0.5 rounded">
              {nativeMethod}
            </code>
          </div>
        )}
        {restoreState.status === 'error' && restoreState.message && (
          <div className="safety-chip inline-flex items-center gap-1 font-mono text-[10px] px-2 py-0.5 rounded border mt-1" data-chip-tone="danger">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span>{restoreState.message}</span>
          </div>
        )}
      </div>
    );
  };

  if (variant === 'banner') {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`safety-clarity-banner rounded-2xl border p-3.5 sm:p-4 space-y-2 ${className}`}
        data-tier={resolvedTierKey}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {title && (
                <span className="safety-clarity-title text-xs font-extrabold uppercase tracking-wider font-sans">
                  {title}
                </span>
              )}
              {renderBadgeAndChips()}
            </div>
            {plainSummary && (
              <p className="safety-clarity-summary text-xs leading-relaxed">
                {plainSummary}
              </p>
            )}
          </div>
        </div>
        {restoreState.status === 'error' && restoreState.message && !expanded && (
          <div className="text-[11px] font-mono safety-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border" data-chip-tone="danger">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{restoreState.message}</span>
          </div>
        )}
        {renderDisclosure()}
      </div>
    );
  }

  return (
    <div className={`space-y-1 ${className}`} onClick={(e) => e.stopPropagation()}>
      {renderBadgeAndChips()}
      {restoreState.status === 'error' && restoreState.message && !expanded && (
        <div className="text-[10px] font-mono safety-chip inline-flex items-center gap-1 px-2 py-0.5 rounded border" data-chip-tone="danger">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>{restoreState.message}</span>
        </div>
      )}
      {renderDisclosure()}
    </div>
  );
}
