import React, { createContext, useContext, useState, useEffect } from 'react';
import { APP_THEMES, getThemeById } from '../themes/themes';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(() => {
    try {
      return localStorage.getItem('skullneel_theme') || 'forged-carbon';
    } catch {
      return 'forged-carbon';
    }
  });

  const theme = getThemeById(themeId);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const stored = await window.electronAPI?.getAppTheme?.();
        if (mounted && stored) {
          setThemeId(stored);
        }
      } catch {}
    })();
    const unsub = window.electronAPI?.onTraySettingsChanged?.((next) => {
      if (mounted && next?.theme) {
        setThemeId(next.theme);
      }
    });
    return () => {
      mounted = false;
      if (typeof unsub === 'function') unsub();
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

  const selectTheme = async (nextId) => {
    const resolved = getThemeById(nextId).id;
    setThemeId(resolved);
    try {
      await window.electronAPI?.setAppTheme?.(resolved);
    } catch {}
  };

  return (
    <ThemeContext.Provider value={{ themeId: theme.id, theme, themes: APP_THEMES, selectTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext) || {
    themeId: 'forged-carbon',
    theme: APP_THEMES[0],
    themes: APP_THEMES,
    selectTheme: () => {}
  };
}
