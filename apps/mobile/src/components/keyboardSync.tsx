import type { ReactNode } from 'react';
import { useCallback } from 'react';
import { type LayoutChangeEvent, Platform } from 'react-native';
import {
  KeyboardProvider,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import {
  Easing,
  type SharedValue,
  useAnimatedStyle,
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
  delayMs = 340,
): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let frame2: number | null = null;
  const frame1 = requestAnimationFrame(() => {
    if (cancelled) return;
    frame2 = requestAnimationFrame(() => {
      if (cancelled) return;
      timer = setTimeout(() => {
        if (!cancelled) callback();
      }, delayMs);
    });
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame1);
    if (frame2 !== null) cancelAnimationFrame(frame2);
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

/**
 * Compute how far a chat list should shift upward when the keyboard or bottom panel opens.
 * - Sparse chat (contentHeight <= viewportHeight - activeOffset): returns 0 so top-anchored
 *   messages stay 100% visible below the header instead of being pushed off-screen.
 * - Partial overlap: shifts only by the exact covered overlap.
 * - Full chat (contentHeight >= viewportHeight): shifts 1:1 with activeOffset.
 */
export function computeSmartListOverlap(
  activeOffset: number,
  viewportHeight: number,
  contentHeight: number,
): number {
  'worklet';
  if (activeOffset <= 0) return 0;
  if (viewportHeight <= 0 || contentHeight <= 0) {
    return activeOffset;
  }
  const availableAboveKeyboard = viewportHeight - activeOffset;
  const remaining = availableAboveKeyboard > 0 ? availableAboveKeyboard : 0;
  const overlap = contentHeight - remaining;
  if (overlap <= 0) return 0;
  return overlap > activeOffset ? activeOffset : overlap;
}

export function useSmartKeyboardListShift(
  imeHeight: SharedValue<number>,
  panelOffset?: SharedValue<number>,
) {
  const zeroOffset = useSharedValue(0);
  const activePanelOffset = panelOffset ?? zeroOffset;
  const listViewportHeight = useSharedValue(0);
  const listContentHeight = useSharedValue(0);

  const onListLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout.height;
      if (Number.isFinite(next) && next > 0) {
        assignSharedValue(listViewportHeight, next);
      }
    },
    [listViewportHeight],
  );

  const onListContentSizeChange = useCallback(
    (_width: number, height: number) => {
      if (Number.isFinite(height) && height >= 0) {
        assignSharedValue(listContentHeight, height);
      }
    },
    [listContentHeight],
  );

  const composerShiftStyle = useAnimatedStyle(() => {
    const activeOffset =
      imeHeight.value > activePanelOffset.value
        ? imeHeight.value
        : activePanelOffset.value;
    return {
      transform: [{ translateY: -activeOffset }],
    };
  });

  const listShiftStyle = useAnimatedStyle(() => {
    const activeOffset =
      imeHeight.value > activePanelOffset.value
        ? imeHeight.value
        : activePanelOffset.value;
    const shift = computeSmartListOverlap(
      activeOffset,
      listViewportHeight.value,
      listContentHeight.value,
    );
    return {
      transform: [{ translateY: -shift }],
    };
  });

  return {
    composerShiftStyle,
    listShiftStyle,
    onListLayout,
    onListContentSizeChange,
  };
}
