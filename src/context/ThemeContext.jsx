import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { APP_THEMES, getThemeById } from '../themes/themes';
import {
  DEFAULT_VISUAL_MODE,
  normalizeVisualMode,
  resolveEffectiveVisualMode
} from '../utils/actionStageRegistry.mjs';
import {
  DEFAULT_THEME_MOTION_MODE,
  normalizeThemeMotionMode,
  resolveEffectiveThemeMotion
} from '../themes/themeCollectorConfig.mjs';
import {
  getThemeCollectorArtUrl,
  getThemeCollectorEmissionUrl,
  preloadThemeArtAssets
} from '../themes/themeCollectorArt';
import {
  applyThemeDomTokens,
  applyThemeMotionDomAttrs
} from '../themes/themeDomApplier.mjs';
import { ensureThemeCssLoaded } from '../themes/themeCssLoader.mjs';

const ThemeContext = createContext(null);

function readInitialReducedMotion() {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

function syncThemeToDomImmediate(themeObj) {
  if (typeof document === 'undefined' || !themeObj) return;
  const artUrl = getThemeCollectorArtUrl(themeObj.id);
  const emitUrl = getThemeCollectorEmissionUrl(themeObj.id);
  preloadThemeArtAssets(themeObj.id);
  ensureThemeCssLoaded(themeObj.id);
  applyThemeDomTokens(document.documentElement, themeObj, { artUrl, emitUrl });
}

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(() => {
    try {
      return localStorage.getItem('skullneel_theme') || 'forged-carbon';
    } catch {
      return 'forged-carbon';
    }
  });

  const [visualMode, setVisualMode] = useState(() => {
    try {
      return normalizeVisualMode(localStorage.getItem('skullneel_visual_mode'), DEFAULT_VISUAL_MODE);
    } catch {
      return DEFAULT_VISUAL_MODE;
    }
  });

  const [themeMotionMode, setThemeMotionMode] = useState(() => {
    try {
      return normalizeThemeMotionMode(localStorage.getItem('skullneel_theme_motion'), DEFAULT_THEME_MOTION_MODE);
    } catch {
      return DEFAULT_THEME_MOTION_MODE;
    }
  });

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(readInitialReducedMotion);
  const [visualSleep, setVisualSleep] = useState(() => {
    try {
      return Boolean(document.hidden);
    } catch {
      return false;
    }
  });

  const theme = getThemeById(themeId);
  const effectiveVisualMode = resolveEffectiveVisualMode(visualMode, {
    prefersReducedMotion,
    visualSleep
  });
  const effectiveThemeMotion = resolveEffectiveThemeMotion(themeMotionMode, {
    prefersReducedMotion,
    visualSleep: visualSleep || effectiveVisualMode === 'reduced_motion'
  });

  // Synchronous pre-paint DOM CSS variable sync (zero post-paint flash, zero layout recalculation)
  useLayoutEffect(() => {
    syncThemeToDomImmediate(theme);
    try {
      localStorage.setItem('skullneel_theme', theme.id);
    } catch {}
  }, [theme]);

  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      applyThemeMotionDomAttrs(document.documentElement, {
        effectiveVisualMode,
        visualSleep,
        effectiveThemeMotion,
        themeMotionMode
      });
    }
    try {
      localStorage.setItem('skullneel_visual_mode', visualMode);
      localStorage.setItem('skullneel_theme_motion', themeMotionMode);
    } catch {}
  }, [visualMode, effectiveVisualMode, visualSleep, themeMotionMode, effectiveThemeMotion]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [storedTheme, storedTray, sleepState] = await Promise.all([
          window.electronAPI?.getAppTheme?.().catch(() => null),
          window.electronAPI?.getTraySettings?.().catch(() => null),
          window.electronAPI?.getVisualSleepState?.().catch(() => null)
        ]);
        if (!mounted) return;
        if (storedTheme) {
          const resolved = getThemeById(storedTheme);
          syncThemeToDomImmediate(resolved);
          setThemeId(resolved.id);
        }
        if (storedTray?.visualMode) {
          setVisualMode(normalizeVisualMode(storedTray.visualMode, DEFAULT_VISUAL_MODE));
        }
        if (storedTray?.themeMotionMode) {
          setThemeMotionMode(normalizeThemeMotionMode(storedTray.themeMotionMode, DEFAULT_THEME_MOTION_MODE));
        }
        if (sleepState && typeof sleepState.sleeping === 'boolean') {
          setVisualSleep(sleepState.sleeping || Boolean(document.hidden));
        }
      } catch {}
    })();

    const unsubTray = window.electronAPI?.onTraySettingsChanged?.((next) => {
      if (!mounted || !next) return;
      if (next.theme) {
        const resolved = getThemeById(next.theme);
        syncThemeToDomImmediate(resolved);
        setThemeId(resolved.id);
      }
      if (next.visualMode) {
        setVisualMode(normalizeVisualMode(next.visualMode, DEFAULT_VISUAL_MODE));
      }
      if (next.themeMotionMode) {
        setThemeMotionMode(normalizeThemeMotionMode(next.themeMotionMode, DEFAULT_THEME_MOTION_MODE));
      }
    });

    const unsubSleep = window.electronAPI?.onVisualSleep?.((state) => {
      if (!mounted) return;
      setVisualSleep(Boolean(state?.sleeping) || Boolean(document.hidden));
    });

    const handleVisibility = () => {
      if (!mounted) return;
      if (document.hidden) {
        setVisualSleep(true);
      } else {
        window.electronAPI?.getVisualSleepState?.()
          .then((s) => {
            if (mounted) setVisualSleep(Boolean(s?.sleeping));
          })
          .catch(() => {
            if (mounted) setVisualSleep(false);
          });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let mql = null;
    const handleMotionChange = (e) => {
      if (mounted) setPrefersReducedMotion(Boolean(e?.matches));
    };
    try {
      mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      if (mql) {
        setPrefersReducedMotion(Boolean(mql.matches));
        mql.addEventListener?.('change', handleMotionChange);
      }
    } catch {}

    return () => {
      mounted = false;
      if (typeof unsubTray === 'function') unsubTray();
      if (typeof unsubSleep === 'function') unsubSleep();
      document.removeEventListener('visibilitychange', handleVisibility);
      mql?.removeEventListener?.('change', handleMotionChange);
    };
  }, []);

  // Apply CSS variables & data-theme synchronously inside click handler before React reconciles
  const selectTheme = useCallback(async (nextId) => {
    const resolvedTheme = getThemeById(nextId);
    syncThemeToDomImmediate(resolvedTheme);
    try {
      localStorage.setItem('skullneel_theme', resolvedTheme.id);
    } catch {}
    setThemeId(resolvedTheme.id);
    try {
      await window.electronAPI?.setAppTheme?.(resolvedTheme.id);
    } catch {}
  }, []);

  const selectVisualMode = useCallback(async (nextMode) => {
    const resolved = normalizeVisualMode(nextMode, DEFAULT_VISUAL_MODE);
    setVisualMode(resolved);
    try {
      await window.electronAPI?.updateTraySettings?.({ visualMode: resolved });
    } catch {}
  }, []);

  const selectThemeMotionMode = useCallback(async (nextMode) => {
    const resolved = normalizeThemeMotionMode(nextMode, DEFAULT_THEME_MOTION_MODE);
    const nextEffective = resolveEffectiveThemeMotion(resolved, {
      prefersReducedMotion,
      visualSleep: visualSleep || effectiveVisualMode === 'reduced_motion'
    });
    if (typeof document !== 'undefined') {
      applyThemeMotionDomAttrs(document.documentElement, {
        effectiveVisualMode,
        visualSleep,
        effectiveThemeMotion: nextEffective,
        themeMotionMode: resolved
      });
    }
    setThemeMotionMode(resolved);
    try {
      await window.electronAPI?.updateTraySettings?.({ themeMotionMode: resolved });
    } catch {}
  }, [prefersReducedMotion, visualSleep, effectiveVisualMode]);

  const contextValue = useMemo(() => ({
    themeId: theme.id,
    theme,
    themes: APP_THEMES,
    selectTheme,
    preloadTheme: preloadThemeArtAssets,
    visualMode,
    effectiveVisualMode,
    themeMotionMode,
    effectiveThemeMotion,
    prefersReducedMotion,
    visualSleep,
    selectVisualMode,
    selectThemeMotionMode
  }), [
    theme,
    selectTheme,
    visualMode,
    effectiveVisualMode,
    themeMotionMode,
    effectiveThemeMotion,
    prefersReducedMotion,
    visualSleep,
    selectVisualMode,
    selectThemeMotionMode
  ]);

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext) || {
    themeId: 'forged-carbon',
    theme: APP_THEMES[0],
    themes: APP_THEMES,
    selectTheme: () => {},
    preloadTheme: () => {},
    visualMode: DEFAULT_VISUAL_MODE,
    effectiveVisualMode: DEFAULT_VISUAL_MODE,
    themeMotionMode: DEFAULT_THEME_MOTION_MODE,
    effectiveThemeMotion: DEFAULT_THEME_MOTION_MODE,
    prefersReducedMotion: false,
    visualSleep: false,
    selectVisualMode: () => {},
    selectThemeMotionMode: () => {}
  };
}
