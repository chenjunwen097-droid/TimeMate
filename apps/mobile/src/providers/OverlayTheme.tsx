import { useMemo, type ReactNode } from 'react';
import { usePathname } from 'expo-router';
import { ThemeContext, useTheme } from '../theme';

/** Isolate the room and its sheets without changing the saved app theme. */
export function RoomTheme({ children, active = true }: { children: ReactNode; active?: boolean }) {
  const theme = useTheme();
  const value = useMemo(
    () => active ? { ...theme, mode: 'dark' as const } : theme,
    [active, theme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Global prompts are siblings of the navigator, outside the room's screen. */
export function OverlayTheme({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return <RoomTheme active={pathname === '/room' || pathname === '/room/'}>{children}</RoomTheme>;
}
