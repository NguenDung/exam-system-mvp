import { useState, useCallback, useMemo } from 'react';
import { FestiveContext, SEASONAL_THEMES, detectAutoSeason } from './useFestive';

const STORAGE_KEY = 'cuni_festive_mode_v2';
const LEGACY_KEY = 'cuni_festive_noel';
const VALID_MODES = new Set(['auto', 'off', ...SEASONAL_THEMES.map((t) => t.id)]);

function readInitialMode() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && VALID_MODES.has(saved)) return saved;
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy === '0' || legacy === 'false') return 'off';
  } catch {
    // Ignore restricted storage access
  }
  return 'auto';
}

export function FestiveProvider({ children }) {
  const [mode, setModeState] = useState(readInitialMode);

  const setThemeMode = useCallback((nextMode) => {
    const safeMode = VALID_MODES.has(nextMode) ? nextMode : 'auto';
    setModeState(safeMode);
    try {
      localStorage.setItem(STORAGE_KEY, safeMode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const cycleTheme = useCallback(() => {
    const order = [...SEASONAL_THEMES.map((t) => t.id), 'off'];
    setModeState((prev) => {
      const currentEffective = prev === 'auto' ? detectAutoSeason() : prev;
      const idx = order.indexOf(currentEffective);
      const next = order[(idx + 1) % order.length];
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const activeTheme = useMemo(() => {
    if (mode === 'off') return 'off';
    if (mode === 'auto') return detectAutoSeason();
    return mode;
  }, [mode]);

  const value = useMemo(
    () => ({
      mode,
      activeTheme,
      festive: activeTheme !== 'off',
      setThemeMode,
      cycleTheme,
    }),
    [mode, activeTheme, setThemeMode, cycleTheme]
  );

  return <FestiveContext.Provider value={value}>{children}</FestiveContext.Provider>;
}
