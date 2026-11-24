import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import {
  KeyboardProvider,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import {
  Easing,
  type SharedValue,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';

export const K1_PANEL_TIMING_CONFIG = {
  duration: 260,
  easing: Easing.bezier(0.22, 1, 0.36, 1),
};

export function assignSharedValue<T>(shared: SharedValue<T>, next: T): void {
  shared.value = next;
}

export function scheduleAfterTransition(
  callback: () => void,
  delayMs = 260,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const frame = requestAnimationFrame(() => {
    timer = setTimeout(callback, delayMs);
  });
  return () => {
    cancelAnimationFrame(frame);
    if (timer) clearTimeout(timer);
  };
}

const useNativeKeyboardHeightSupported =
  Platform.OS !== 'web' && !process.env.JEST_WORKER_ID;

export function AppKeyboardProvider({ children }: { children: ReactNode }) {
  if (!useNativeKeyboardHeightSupported) {
    return <>{children}</>;
  }
  return <KeyboardProvider>{children}</KeyboardProvider>;
}

export function useRealtimeKeyboardHeight(): SharedValue<number> {
  const fallback = useSharedValue(0);
  if (!useNativeKeyboardHeightSupported) {
    return fallback;
  }
  // Native branch is static per platform/runtime environment.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { height } = useReanimatedKeyboardAnimation();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useDerivedValue(() => {
    'worklet';
    const raw = height.value;
    return raw < 0 ? -raw : raw;
  });
}
