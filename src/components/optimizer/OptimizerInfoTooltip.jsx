import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { Info, ShieldCheck, AlertTriangle, Gauge, Cpu, RotateCcw } from 'lucide-react';

const TIER_STYLES = {
  safe_recommended: {
    label: 'Safe & Recommended',
    chipClass: 'bg-emerald-950/85 border-emerald-400/55 text-emerald-300',
    icon: ShieldCheck
  },
  optional: {
    label: 'Optional',
    chipClass: 'bg-cyan-950/85 border-cyan-400/55 text-cyan-200',
    icon: Info
  },
  caution: {
    label: 'Caution — Hardware Dependent',
    chipClass: 'bg-amber-950/85 border-amber-400/60 text-amber-200',
    icon: AlertTriangle
  },
  advanced: {
    label: 'Advanced System Change',
    chipClass: 'bg-rose-950/85 border-rose-400/60 text-rose-200',
    icon: AlertTriangle
  }
};

function computePopoverCoords(triggerEl, measuredHeight) {
  if (!triggerEl || typeof window === 'undefined') {
    return { top: 72, left: 24, placement: 'bottom', width: 376 };
  }
  const rect = triggerEl.getBoundingClientRect();
  const vw = window.innerWidth || 1440;
  const vh = window.innerHeight || 900;
  const popW = Math.min(384, vw - 24);
  const popH = Math.min(measuredHeight || 265, vh - 24);
  const margin = 12;
  const gap = 10;

  let left = rect.left + rect.width / 2 - popW / 2;
  left = Math.max(margin, Math.min(left, vw - popW - margin));

  let placement = 'top';
  let top = rect.top - popH - gap;
  if (top < margin) {
    placement = 'bottom';
    top = rect.bottom + gap;
  }
  if (top + popH > vh - margin) {
    top = Math.max(margin, vh - popH - margin);
  }

  return {
    top: Math.round(top),
    left: Math.round(left),
    placement,
    width: Math.round(popW)
  };
}

/**
 * Interactive, viewport-clamped portal tooltip showing safety recommendations
 * and concrete OS impact estimates for every optimizer toggle in the suite.
 *
 * Works via hover, keyboard focus, or click-to-pin, and renders into document.body
 * with synchronous on-screen placement so it is never clipped or stuck off-screen.
 */
export default function OptimizerInfoTooltip({
  title,
  safetyTier = 'safe_recommended',
  recommendation,
  osImpact,
  subsystem,
  reversibility = '100% reversible — tracked in Recovery Ledger',
  antiCheat = 'Zero anti-cheat impact (100% user-mode Windows API)',
  ariaLabel,
  compact = true,
  className = ''
}) {
  const tooltipId = useId();
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const closeTimerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState({ top: 72, left: 24, placement: 'bottom', width: 384 });

  const tierMeta = TIER_STYLES[safetyTier] || TIER_STYLES.safe_recommended;
  const TierIcon = tierMeta.icon;

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const measuredH = popoverRef.current ? popoverRef.current.offsetHeight : 0;
    const next = computePopoverCoords(triggerRef.current, measuredH);
    setCoords((prev) => (
      prev.top === next.top &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.placement === next.placement
        ? prev
        : next
    ));
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const handleScrollOrResize = () => updatePosition();
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setOpen(false);
      }
    };
    const handlePointerDown = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        popoverRef.current &&
        !popoverRef.current.contains(e.target)
      ) {
        setPinned(false);
        setOpen(false);
      }
    };
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, updatePosition]);

  useEffect(() => () => clearCloseTimer(), []);

  const scheduleClose = () => {
    if (pinned) return;
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
    }, 120);
  };

  const handleTriggerOpen = () => {
    clearCloseTimer();
    if (triggerRef.current) {
      setCoords(computePopoverCoords(triggerRef.current, popoverRef.current?.offsetHeight || 265));
    }
    setOpen(true);
  };

  const handleTogglePin = (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearCloseTimer();
    if (open && pinned) {
      setPinned(false);
      setOpen(false);
    } else {
      if (triggerRef.current) {
        setCoords(computePopoverCoords(triggerRef.current, popoverRef.current?.offsetHeight || 265));
      }
      setPinned(true);
      setOpen(true);
    }
  };

  const popoverNode = open && typeof document !== 'undefined'
    ? createPortal(
        <div
          ref={popoverRef}
          id={tooltipId}
          role="tooltip"
          data-optimizer-tooltip="true"
          onMouseEnter={handleTriggerOpen}
          onMouseLeave={scheduleClose}
          style={{
            position: 'fixed',
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            width: `${coords.width}px`,
            maxHeight: 'calc(100vh - 24px)',
            overflowY: 'auto',
            zIndex: 9999
          }}
          className="chrono-popover rounded-xl p-3 border border-white/20 shadow-[0_24px_64px_rgba(0,0,0,0.92)] font-sans text-left space-y-2"
        >
          {/* Header + Safety Tier */}
          <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-white/[0.1]">
            <div className="min-w-0">
              <div className="font-extrabold tracking-wide leading-snug text-white" style={{ fontSize: '12.5px' }}>
                {title}
              </div>
              <span className={`mt-1 inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded-full border ${tierMeta.chipClass}`} style={{ fontSize: '10px' }}>
                <TierIcon className="w-3 h-3 shrink-0" />
                <span>{tierMeta.label}</span>
              </span>
            </div>
          </div>

          {/* Safety Recommendation */}
          {recommendation && (
            <div className="space-y-0.5">
              <div className="font-mono font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1" style={{ fontSize: '10px' }}>
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>Safety Recommendation</span>
              </div>
              <p className="text-slate-200 leading-snug" style={{ fontSize: '11.5px' }}>
                {recommendation}
              </p>
            </div>
          )}

          {/* Concrete OS Impact Estimate */}
          {osImpact && (
            <div className="space-y-0.5 rounded-lg bg-black/30 border border-white/[0.08] px-2.5 py-1.5">
              <div className="font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1" style={{ fontSize: '10px' }}>
                <Gauge className="w-3 h-3 shrink-0" />
                <span>Estimated OS Impact</span>
              </div>
              <p className="text-slate-200 leading-snug" style={{ fontSize: '11.5px' }}>
                {osImpact}
              </p>
            </div>
          )}

          {/* Technical Footer */}
          <div className="space-y-1 pt-1 border-t border-white/[0.08] font-mono text-slate-400" style={{ fontSize: '10.5px' }}>
            {subsystem && (
              <div className="flex items-start gap-1.5 leading-snug">
                <Cpu className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                <span className="break-words">OS Target: <strong className="text-slate-200 font-semibold">{subsystem}</strong></span>
              </div>
            )}
            <div className="flex items-start gap-1.5 leading-snug">
              <RotateCcw className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />
              <span>{reversibility}</span>
            </div>
            <div className="text-cyan-300/90 leading-snug" style={{ fontSize: '10px' }}>
              {antiCheat}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={handleTriggerOpen}
        onMouseLeave={scheduleClose}
        onFocus={handleTriggerOpen}
        onBlur={scheduleClose}
        onClick={handleTogglePin}
        aria-label={ariaLabel || `Safety & OS impact info for ${title}`}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        className={`inline-flex items-center justify-center rounded-full border transition cursor-pointer shrink-0 ${
          open
            ? 'bg-cyan-500/25 border-cyan-400/75 text-cyan-200 shadow-[0_0_10px_rgba(34,243,196,0.3)]'
            : 'bg-white/[0.05] border-white/15 text-slate-400 hover:text-cyan-200 hover:border-cyan-400/50'
        } ${compact ? 'w-5 h-5' : 'px-2 py-0.5 gap-1 text-[10px] font-mono font-bold'} ${className}`}
      >
        <Info className={compact ? 'w-3 h-3' : 'w-3 h-3 shrink-0'} />
        {!compact && <span>IMPACT</span>}
      </button>
      {popoverNode}
    </>
  );
}
