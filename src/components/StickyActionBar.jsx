import React from 'react';
import { CheckSquare, Sparkles, XCircle } from 'lucide-react';

/**
 * Sticky bottom action bar for multi-select / checkbox-driven views.
 * Keeps selection count, quick selection helpers, and primary CTA always visible
 * without forcing users to scroll back up or down.
 */
export default function StickyActionBar({
  selectedCount = 0,
  totalCount = null,
  selectionLabel = 'selected',
  detailText = '',
  onSafeRecommended,
  safeRecommendedLabel = 'Safe & Recommended',
  onSelectAll,
  selectAllLabel = 'Select All',
  onClear,
  clearLabel = 'Clear',
  secondaryAction = null,
  primaryAction = null,
  className = ''
}) {
  const countNum = Number(selectedCount) || 0;

  return (
    <div
      role="region"
      aria-label="Selection actions"
      className={`sticky bottom-0 z-30 mt-3 rounded-2xl chrono-plate backdrop-blur-md border border-white/[0.14] border-t-2 border-t-[#ff5500]/55 px-4 py-2.5 shadow-[0_-10px_30px_rgba(0,0,0,0.45)] flex flex-wrap items-center justify-between gap-3 ${className}`}
    >
      {/* Left: Live selection summary */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ff5500]/15 border border-[#ff5500]/45 text-xs font-mono font-extrabold text-[#ff7029] whitespace-nowrap">
          <CheckSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            {countNum}
            {totalCount !== null && totalCount !== undefined ? `/${totalCount}` : ''} {selectionLabel}
          </span>
        </span>
        {detailText && (
          <span className="text-xs font-mono font-bold text-slate-200 truncate">
            {detailText}
          </span>
        )}
      </div>

      {/* Right: Quick helpers + Primary CTA */}
      <div className="flex flex-wrap items-center gap-2">
        {onSafeRecommended && (
          <button
            type="button"
            onClick={onSafeRecommended}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-emerald-300 hover:text-white transition cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>{safeRecommendedLabel}</span>
          </button>
        )}

        {onSelectAll && (
          <button
            type="button"
            onClick={onSelectAll}
            className="px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-200 hover:text-white transition cursor-pointer whitespace-nowrap"
          >
            {selectAllLabel}
          </button>
        )}

        {onClear && (
          <button
            type="button"
            onClick={onClear}
            disabled={countNum === 0}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl chrono-btn-subtle text-[11px] font-mono font-bold text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <XCircle className="w-3 h-3" aria-hidden="true" />
            <span>{clearLabel}</span>
          </button>
        )}

        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            disabled={secondaryAction.disabled}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-100 hover:text-white transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${secondaryAction.className || ''}`}
          >
            {secondaryAction.icon}
            <span>{secondaryAction.label}</span>
          </button>
        )}

        {primaryAction && (
          <button
            type="button"
            onClick={primaryAction.onClick}
            disabled={primaryAction.disabled}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-xl chrono-btn text-xs font-mono font-extrabold uppercase tracking-wider transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${primaryAction.className || ''}`}
          >
            {primaryAction.icon}
            <span>{primaryAction.label}</span>
          </button>
        )}
      </div>
    </div>
  );
}
