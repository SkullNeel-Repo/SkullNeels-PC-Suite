import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { getThemeCollectorConfig } from '../themes/themeCollectorConfig.mjs';
import { getThemeCollectorArtUrl } from '../themes/themeCollectorArt';
import ThemeKineticHeroLayer, { ThemeStaticEmblemGlow } from './ThemeKineticHeroLayer';

/**
 * Pure 18-Theme Collector Backdrop Manifest.
 * Replaces all legacy flat wireframe SVG backdrops so every theme stands on its
 * own bespoke pre-rendered collector artwork plate with zero old-theme mixing.
 */
const COLLECTOR_BACKDROP_PROFILES = {
  'forged-carbon': { staticOpacity: 0.72, animatedOpacity: 0.80, focalX: '84%', focalY: '26%' },
  'white-ruby': { staticOpacity: 0.66, animatedOpacity: 0.74, focalX: '84%', focalY: '24%' },
  'gold-bronze': { staticOpacity: 0.76, animatedOpacity: 0.84, focalX: '84%', focalY: '28%' },
  'gold-sovereign': { staticOpacity: 0.74, animatedOpacity: 0.82, focalX: '84%', focalY: '26%' },
  'glass-clear-milk': { staticOpacity: 0.64, animatedOpacity: 0.72, focalX: '82%', focalY: '24%' },
  'glass-smoked-satin': { staticOpacity: 0.74, animatedOpacity: 0.82, focalX: '82%', focalY: '30%' },
  'glass-mica-milk': { staticOpacity: 0.66, animatedOpacity: 0.74, focalX: '82%', focalY: '26%' },
  'doomsday-latveria': { staticOpacity: 0.78, animatedOpacity: 0.86, focalX: '84%', focalY: '32%' },
  'doomsday-volcanic': { staticOpacity: 0.76, animatedOpacity: 0.84, focalX: '82%', focalY: '72%' },
  'doomsday-bunker': { staticOpacity: 0.76, animatedOpacity: 0.84, focalX: '84%', focalY: '34%' },
  'matrix': { staticOpacity: 0.74, animatedOpacity: 0.82, focalX: '50%', focalY: '48%' },
  'cyberpunk': { staticOpacity: 0.76, animatedOpacity: 0.84, focalX: '82%', focalY: '32%' },
  'spiderman-classic': { staticOpacity: 0.74, animatedOpacity: 0.82, focalX: '84%', focalY: '28%' },
  'spiderman-symbiote': { staticOpacity: 0.76, animatedOpacity: 0.84, focalX: '84%', focalY: '28%' },
  'spiderman-spiderverse': { staticOpacity: 0.78, animatedOpacity: 0.86, focalX: '84%', focalY: '28%' },
  'ironman-mark85': { staticOpacity: 0.80, animatedOpacity: 0.88, focalX: '86%', focalY: '24%' },
  'ironman-jarvis': { staticOpacity: 0.78, animatedOpacity: 0.86, focalX: '82%', focalY: '28%' },
  'ironman-stark': { staticOpacity: 0.76, animatedOpacity: 0.84, focalX: '82%', focalY: '30%' }
};

/**
 * Pure GPU-composited card preview used inside Themes Studio.
 * Displays the fresh bespoke collector artwork plate directly with zero legacy SVG clutter.
 */
export const ThemeBackdropPreview = React.memo(function ThemeBackdropPreview({
  themeId,
  animated = false
}) {
  const collectorCfg = getThemeCollectorConfig(themeId);
  const artUrl = getThemeCollectorArtUrl(themeId);
  const accent = collectorCfg.gaugeAccent || '#ff661a';
  const secondary = collectorCfg.gaugeSecondary || '#fb923c';

  return (
    <div
      className="absolute inset-0 pointer-events-none overflow-hidden"
      style={{ contain: 'strict', isolation: 'isolate' }}
    >
      {artUrl && (
        <img
          src={artUrl}
          alt=""
          decoding="async"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: collectorCfg.isLight
            ? 'linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(15,23,42,0.18) 100%)'
            : 'linear-gradient(180deg, rgba(4,6,12,0.08) 0%, rgba(4,6,12,0.48) 100%)'
        }}
      />
      {animated ? (
        <>
          <div
            aria-hidden="true"
            className="a1-breathe-strong absolute -top-4 -right-4 w-24 h-24 rounded-full pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${accent}77 0%, ${secondary}30 46%, transparent 72%)`
            }}
          />
          <div
            aria-hidden="true"
            className="a1-sweep-x absolute inset-y-0 left-0 w-16 pointer-events-none"
            style={{
              background: `linear-gradient(90deg, transparent, ${secondary}44, transparent)`
            }}
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="s1-emblem-breathe absolute -top-3 -right-3 w-20 h-20 rounded-full pointer-events-none"
          style={{
            background: `radial-gradient(circle, ${accent}70 0%, ${secondary}28 48%, transparent 72%)`
          }}
        />
      )}
    </div>
  );
});

export default React.memo(function ThemeSignatureBackdrop() {
  const {
    themeId,
    effectiveVisualMode,
    effectiveThemeMotion,
    prefersReducedMotion,
    visualSleep
  } = useTheme();
  const containerRef = useRef(null);
  const prevThemeRef = useRef(themeId);
  const [themePulse, setThemePulse] = useState(false);

  const isKineticAnimated =
    effectiveThemeMotion === 'animated' &&
    effectiveVisualMode !== 'reduced_motion' &&
    !prefersReducedMotion &&
    !visualSleep;

  useEffect(() => {
    if (prevThemeRef.current === themeId) return undefined;
    prevThemeRef.current = themeId;
    if (!isKineticAnimated) return undefined;
    setThemePulse(true);
    const timer = window.setTimeout(() => setThemePulse(false), 580);
    return () => window.clearTimeout(timer);
  }, [themeId, isKineticAnimated]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    if (!isKineticAnimated) {
      el.style.setProperty('--theme-px', '0');
      el.style.setProperty('--theme-py', '0');
      el.style.setProperty('--theme-mx', '78%');
      el.style.setProperty('--theme-my', '26%');
      return undefined;
    }

    let rafId = 0;
    let nextX = 0.78;
    let nextY = 0.26;
    let lastCommittedX = 0.78;
    let lastCommittedY = 0.26;
    let lastCommitTs = 0;

    const commitPointer = (ts) => {
      rafId = 0;
      const node = containerRef.current;
      if (!node || document.hidden) return;
      if (ts && lastCommitTs && (ts - lastCommitTs) < 32) {
        return;
      }
      if (
        Math.abs(nextX - lastCommittedX) < 0.008 &&
        Math.abs(nextY - lastCommittedY) < 0.008
      ) {
        return;
      }
      lastCommitTs = ts || performance.now();
      lastCommittedX = nextX;
      lastCommittedY = nextY;
      const px = ((nextX - 0.5) * 2).toFixed(3);
      const py = ((nextY - 0.5) * 2).toFixed(3);
      node.style.setProperty('--theme-px', px);
      node.style.setProperty('--theme-py', py);
      node.style.setProperty('--theme-mx', `${(nextX * 100).toFixed(1)}%`);
      node.style.setProperty('--theme-my', `${(nextY * 100).toFixed(1)}%`);
    };

    const handlePointerMove = (event) => {
      if (document.hidden || (typeof document.hasFocus === 'function' && !document.hasFocus())) {
        return;
      }
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      nextX = Math.max(0, Math.min(1, event.clientX / vw));
      nextY = Math.max(0, Math.min(1, event.clientY / vh));
      if (!rafId) {
        rafId = window.requestAnimationFrame(commitPointer);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isKineticAnimated]);

  const collectorCfg = getThemeCollectorConfig(themeId);
  const profile = COLLECTOR_BACKDROP_PROFILES[themeId] || COLLECTOR_BACKDROP_PROFILES['forged-carbon'];
  const artUrl = getThemeCollectorArtUrl(themeId);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-theme-backdrop={themeId}
      data-theme-motion-active={isKineticAnimated ? 'animated' : 'static'}
      data-theme-pulse={themePulse ? 'true' : 'false'}
      data-pure-collector="true"
      className="theme-signature-backdrop absolute inset-0 pointer-events-none overflow-hidden z-[1] select-none"
    >
      {/* Layer 1: Fresh Pre-Rendered Collector Artwork Plate (zero legacy SVG mixing, zero CSS filters) */}
      <div className={isKineticAnimated ? 'theme-parallax-layer absolute inset-0' : 'absolute inset-0'}>
        {artUrl && (
          <img
            src={artUrl}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className="theme-collector-art-plate absolute inset-0 w-full h-full object-cover"
            style={{
              opacity: isKineticAnimated ? profile.animatedOpacity : profile.staticOpacity
            }}
          />
        )}
      </div>

      {/* Layer 2: Edge-Preserving Readability Vignette Scrim (keeps collector border & emblems crisp) */}
      <div
        className="absolute inset-0"
        style={{ background: collectorCfg.scrimGradient }}
      />

      {/* Layer 3: Subtle Cursor Luminance Aura (Animated A1 only) */}
      {isKineticAnimated && <div className="theme-interactive-aura" />}

      {/* Layer 4: Animated A1 character/origin kinetic overhaul OR Static S1 emblem-only breathing glow */}
      {isKineticAnimated ? (
        <ThemeKineticHeroLayer themeId={themeId} />
      ) : (!visualSleep && !prefersReducedMotion && effectiveVisualMode !== 'reduced_motion' ? (
        <ThemeStaticEmblemGlow themeId={themeId} />
      ) : null)}

      <div className="theme-switch-wave" />
    </div>
  );
});
