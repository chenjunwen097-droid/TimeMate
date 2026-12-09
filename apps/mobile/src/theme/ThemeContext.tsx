import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';

import {
  darkColors,
  darkGradients,
  getThemeTokens,
  type ThemeColors,
  type ThemeGradients,
  type ThemeMode,
} from '@/theme';

const THEME_STORAGE_KEY = 'timemate.theme_mode';

export interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  gradients: ThemeGradients;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

const defaultThemeValue: ThemeContextValue = {
  mode: 'dark',
  isDark: true,
  colors: darkColors,
  gradients: darkGradients,
  setMode: () => undefined,
  toggleMode: () => undefined,
};

const ThemeContext = createContext<ThemeContextValue>(defaultThemeValue);

async function loadSavedThemeMode(): Promise<ThemeMode | null> {
  if (process.env.JEST_WORKER_ID) return null;
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
      return raw === 'light' || raw === 'dark' ? raw : null;
    }
    const raw = await SecureStore.getItemAsync(THEME_STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : null;
  } catch {
    return null;
  }
}

async function saveThemeMode(mode: ThemeMode): Promise<void> {
  if (process.env.JEST_WORKER_ID) return;
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, mode);
      return;
    }
    await SecureStore.setItemAsync(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage failures cleanly
  }
}

export function ThemeProvider({
  children,
  initialMode = 'dark',
}: PropsWithChildren<{ initialMode?: ThemeMode }>) {
  const [mode, setModeState] = useState<ThemeMode>(initialMode);

  useEffect(() => {
    let active = true;
    void loadSavedThemeMode().then((saved) => {
      if (active && saved) {
        setModeState(saved);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dataset.theme = mode;
    }
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void saveThemeMode(next);
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      void saveThemeMode(next);
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(() => {
    const tokens = getThemeTokens(mode);
    return {
      mode,
      isDark: mode === 'dark',
      colors: tokens.colors,
      gradients: tokens.gradients,
      setMode,
      toggleMode,
    };
  }, [mode, setMode, toggleMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
