import type { ReactNode } from 'react';
import { useCallback, useRef } from 'react';
import { type LayoutChangeEvent, Platform } from 'react-native';
import {
  KeyboardProvider,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import {
  Easing,
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';

import {
  composerBottomPadding,
  persistMeasuredKeyboardHeight,
} from '@/components/keyboardOverlap';

export const K1_PANEL_TIMING_CONFIG = {
  duration: 250,
  easing: Easing.bezier(0.2, 0.9, 0.3, 1),
};

export function assignSharedValue<T>(shared: SharedValue<T>, next: T): void {
  'worklet';
  shared.value = next;
}

export function scheduleAfterTransition(
  callback: () => void,
  delayMs = 380,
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

export function useRealtimeKeyboardState(): {
  height: SharedValue<number>;
  progress: SharedValue<number>;
} {
  const fallbackHeight = useSharedValue(0);
  const fallbackProgress = useSharedValue(0);
  if (!useNativeKeyboardHeightSupported) {
    return { height: fallbackHeight, progress: fallbackProgress };
  }
  // Native branch is static per platform/runtime environment.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { height, progress } = useReanimatedKeyboardAnimation();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const positiveHeight = useDerivedValue(() => {
    'worklet';
    const raw = height.value;
    return raw < 0 ? -raw : raw;
  });

  // Persist the exact settled UI-thread IME height once keyboard animation finishes (progress >= 0.99)
  // so panelOffset and imeHeight share the exact same pixel coordinate system (0px jump).
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useAnimatedReaction(
    () => ({
      h: Math.round(positiveHeight.value),
      p: progress.value,
    }),
    (curr, prev) => {
      if (curr.p >= 0.99 && curr.h > 160 && (!prev || prev.p < 0.99 || curr.h !== prev.h)) {
        runOnJS(persistMeasuredKeyboardHeight)(curr.h);
      }
    },
  );

  return { height: positiveHeight, progress };
}

export function useRealtimeKeyboardHeight(): SharedValue<number> {
  return useRealtimeKeyboardState().height;
}

/**
 * Compute UI-thread translateY for the composer dock while keeping layout paddingBottom constant.
 * Smoothly absorbs the extra safe-area inset above 8px as activeOffset rises from 0 to 60px.
 */
export function computeComposerShiftY(
  activeOffset: number,
  safeAreaBottom: number,
): number {
  'worklet';
  if (activeOffset <= 0) return 0;
  const basePad = safeAreaBottom > 8 ? Math.round(safeAreaBottom) : 8;
  const extraPad = basePad - 8;
  const factor = activeOffset >= 60 ? 1 : activeOffset / 60;
  const shift = activeOffset - extraPad * factor;
  return shift > 0 ? -shift : 0;
}

/**
 * Resolve bottom padding of the composer dock without mid-transition jumps.
 * Whenever keyboard, panel, or a reserved switch placeholder is active, keep padding at 8.
 */
export function resolveComposerDockBottomPadding(
  safeAreaBottom: number,
  activeOrReserved: boolean,
): number {
  return activeOrReserved ? 8 : composerBottomPadding(safeAreaBottom);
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

const ITEM_GAP_ESTIMATE = 10;
const LIST_VERTICAL_CHROME_PADDING = 28;

export function useSmartKeyboardListShift(
  imeHeight: SharedValue<number>,
  panelOffset?: SharedValue<number>,
  safeAreaBottom = 0,
) {
  const zeroOffset = useSharedValue(0);
  const activePanelOffset = panelOffset ?? zeroOffset;
  const listViewportHeight = useSharedValue(0);
  const fallbackContentHeight = useSharedValue(0);
  const measuredItemsHeight = useSharedValue(0);
  const itemHeightsRef = useRef<Map<string, number>>(new Map());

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
        assignSharedValue(fallbackContentHeight, height);
      }
    },
    [fallbackContentHeight],
  );

  /**
   * Measure true rendered item heights so inverted FlatLists with `flexGrow: 1`
   * do not report an inflated viewport-sized contentHeight on sparse chats.
   */
  const reportItemHeight = useCallback(
    (itemKey: string, height: number) => {
      if (!Number.isFinite(height) || height <= 0) return;
      const map = itemHeightsRef.current;
      const prev = map.get(itemKey);
      if (prev !== undefined && Math.abs(prev - height) < 1) return;
      map.set(itemKey, height);
      let sum = LIST_VERTICAL_CHROME_PADDING;
      map.forEach((h) => {
        sum += h + ITEM_GAP_ESTIMATE;
      });
      assignSharedValue(measuredItemsHeight, Math.round(sum));
    },
    [measuredItemsHeight],
  );

  const pruneMeasuredItems = useCallback(
    (activeKeys: Set<string>) => {
      const map = itemHeightsRef.current;
      let changed = false;
      map.forEach((_v, k) => {
        if (!activeKeys.has(k)) {
          map.delete(k);
          changed = true;
        }
      });
      if (!changed) return;
      if (map.size === 0) {
        assignSharedValue(measuredItemsHeight, 0);
        return;
      }
      let sum = LIST_VERTICAL_CHROME_PADDING;
      map.forEach((h) => {
        sum += h + ITEM_GAP_ESTIMATE;
      });
      assignSharedValue(measuredItemsHeight, Math.round(sum));
    },
    [measuredItemsHeight],
  );

  const composerShiftStyle = useAnimatedStyle(() => {
    const activeOffset =
      imeHeight.value > activePanelOffset.value
        ? imeHeight.value
        : activePanelOffset.value;
    return {
      transform: [{ translateY: computeComposerShiftY(activeOffset, safeAreaBottom) }],
    };
  });

  const listShiftStyle = useAnimatedStyle(() => {
    const activeOffset =
      imeHeight.value > activePanelOffset.value
        ? imeHeight.value
        : activePanelOffset.value;
    const effectiveContentHeight =
      measuredItemsHeight.value > 0
        ? measuredItemsHeight.value
        : fallbackContentHeight.value;
    const shift = computeSmartListOverlap(
      activeOffset,
      listViewportHeight.value,
      effectiveContentHeight,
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
    reportItemHeight,
    pruneMeasuredItems,
  };
}
