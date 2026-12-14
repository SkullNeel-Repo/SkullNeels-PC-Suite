import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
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

const ThemeContext = createContext(null);

function readInitialReducedMotion() {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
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
          setThemeId(storedTheme);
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
        setThemeId(next.theme);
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

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme.id);
    root.style.setProperty('--th-accent', theme.accentHex);
    root.style.setProperty('--th-accent-soft', theme.accentSoft);
    root.style.setProperty('--th-accent-rgb', theme.accentRgb);
    root.style.setProperty('--th-secondary', theme.secondaryHex);
    root.style.setProperty('--th-btn-text', theme.btnText);
    try {
      localStorage.setItem('skullneel_theme', theme.id);
    } catch {}
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-visual-mode', effectiveVisualMode);
    root.setAttribute('data-visual-sleep', visualSleep ? 'true' : 'false');
    root.setAttribute('data-theme-motion', effectiveThemeMotion);
    root.setAttribute('data-theme-motion-pref', themeMotionMode);
    try {
      localStorage.setItem('skullneel_visual_mode', visualMode);
      localStorage.setItem('skullneel_theme_motion', themeMotionMode);
    } catch {}
  }, [visualMode, effectiveVisualMode, visualSleep, themeMotionMode, effectiveThemeMotion]);

  const selectTheme = useCallback(async (nextId) => {
    const resolved = getThemeById(nextId).id;
    setThemeId(resolved);
    try {
      await window.electronAPI?.setAppTheme?.(resolved);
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
    setThemeMotionMode(resolved);
    try {
      await window.electronAPI?.updateTraySettings?.({ themeMotionMode: resolved });
    } catch {}
  }, []);

  const contextValue = useMemo(() => ({
    themeId: theme.id,
    theme,
    themes: APP_THEMES,
    selectTheme,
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
