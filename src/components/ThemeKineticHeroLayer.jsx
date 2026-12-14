import React from 'react';
import { getThemeCollectorConfig } from '../themes/themeCollectorConfig.mjs';
import { getThemeCollectorEmissionUrl } from '../themes/themeCollectorArt';
import ThemeKineticCanvas from './ThemeKineticCanvas';

/**
 * Animated Option A1 — Pixel-Exact Living Emission Surge + Bespoke Kinetic Canvas.
 *
 * Uses each theme's 1:1 pre-baked emission map (so ONLY real lava cracks, carved Latverian
 * scriptures & LED strips, Matrix green neon everywhere, Arc Reactor rings, Cyberpunk neon
 * tubes, etc. emit light) combined with directional energy-surge waves AND our 18-theme
 * real-time kinetic canvas engine (movie-accurate Matrix falling rain + animated CRT radar/
 * oscilloscope, surging volcanic ember storms, orbiting Latverian runes, Spider-Verse 12fps
 * speed lines, Spider-Sense lightning, Arc Reactor plasma, etc.).
 * Auto-freezes cleanly to 0% GPU/CPU during fullscreen games (visualSleep).
 */
export default React.memo(function ThemeKineticHeroLayer({ themeId = 'forged-carbon' }) {
  const cfg = getThemeCollectorConfig(themeId);
  const emitUrl = getThemeCollectorEmissionUrl(themeId);
  const surgeMode = cfg.emitSurgeMode || 'orbital-sweep';

  return (
    <div
      data-kinetic-hero={themeId}
      data-emit-surge-mode={surgeMode}
      aria-hidden="true"
      className="theme-kinetic-hero-layer absolute inset-0 pointer-events-none overflow-hidden"
    >
      {/* Layer A: Pixel-exact base breathing emission (aligned 1:1 with underlying collector plate) */}
      {emitUrl && (
        <img
          src={emitUrl}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          data-emission-map={themeId}
          className={`theme-emission-plate a1-emit-base absolute inset-0 w-full h-full object-cover ${
            cfg.isLight ? 'theme-emission-light' : 'theme-emission-screen'
          }`}
        />
      )}

      {/* Layer B: Directional traveling surge over ONLY the exact emissive pixels */}
      {emitUrl && (
        <img
          src={emitUrl}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          data-emission-surge={surgeMode}
          className={`theme-emission-plate theme-emit-surge theme-emit-surge-${surgeMode} absolute inset-0 w-full h-full object-cover ${
            cfg.isLight ? 'theme-emission-light' : 'theme-emission-screen'
          }`}
        />
      )}

      {/* Layer C: Bespoke 18-Theme Real-Time Kinetic Canvas (locked via exact object-cover coordinates) */}
      <ThemeKineticCanvas themeId={themeId} active />
    </div>
  );
});

/**
 * Static Option S1 — Pixel-Exact Emissive Breathing Glow ONLY.
 * Zero random corner spotlights, zero arbitrary circles, zero particles, zero sweeping.
 * ONLY the real glowing features painted in each collector artwork (actual lava cracks,
 * Latverian scriptures & emerald LED strips, all Matrix green neon elements, Arc Reactor &
 * gold armor seams, Ruby gem facets, etc.) breathe calmly on a GPU opacity-only loop.
 */
export const ThemeStaticEmblemGlow = React.memo(function ThemeStaticEmblemGlow({ themeId = 'forged-carbon' }) {
  const cfg = getThemeCollectorConfig(themeId);
  const emitUrl = getThemeCollectorEmissionUrl(themeId);

  return (
    <div
      data-static-emblem-glow={themeId}
      aria-hidden="true"
      className="theme-static-emblem-glow absolute inset-0 pointer-events-none overflow-hidden"
    >
      {emitUrl && (
        <img
          src={emitUrl}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          data-emission-map={themeId}
          className={`theme-emission-plate s1-emblem-breathe absolute inset-0 w-full h-full object-cover ${
            cfg.isLight ? 'theme-emission-light' : 'theme-emission-screen'
          }`}
        />
      )}
    </div>
  );
});
