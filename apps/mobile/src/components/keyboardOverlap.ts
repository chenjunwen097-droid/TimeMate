import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

const DEFAULT_PANEL_HEIGHT = 300;
let cachedKeyboardHeight: number | null = null;

export function resetCachedKeyboardHeightForTests() {
  cachedKeyboardHeight = null;
}

export function panelHeightFromKeyboard(height: number | null): number {
  return height !== null && Number.isFinite(height) && height > 0
    ? Math.round(height)
    : DEFAULT_PANEL_HEIGHT;
}

export function composerBottomPadding(safeAreaBottom: number): number {
  return Math.max(8, Math.round(safeAreaBottom));
}

export function manualKeyboardPadding(
  platform: string,
  visible: boolean,
  height: number | null,
): number {
  if (
    platform !== 'android' ||
    !visible ||
    height === null ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    return 0;
  }
  return Math.round(height);
}

export interface KeyboardMetricsState {
  visible: boolean;
  height: number | null;
  lastHeight: number | null;
  panelHeight: number;
}

export function useKeyboardMetrics(): KeyboardMetricsState {
  const initialMetrics =
    typeof Keyboard.metrics === 'function' ? Keyboard.metrics() : undefined;
  const [visible, setVisible] = useState(() =>
    typeof Keyboard.isVisible === 'function' ? Keyboard.isVisible() : false,
  );
  const [height, setHeight] = useState<number | null>(
    initialMetrics?.height ?? null,
  );
  const [lastHeight, setLastHeight] = useState<number | null>(
    initialMetrics?.height ?? cachedKeyboardHeight,
  );

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      const nextHeight = event.endCoordinates.height;
      if (typeof Keyboard.scheduleLayoutAnimation === 'function') {
        Keyboard.scheduleLayoutAnimation(event);
      }
      setVisible(true);
      setHeight(nextHeight);
      if (nextHeight > 0) {
        cachedKeyboardHeight = nextHeight;
        setLastHeight(nextHeight);
      }
    });
    const hide = Keyboard.addListener(hideEvent, (event) => {
      if (typeof Keyboard.scheduleLayoutAnimation === 'function') {
        Keyboard.scheduleLayoutAnimation(event);
      }
      setVisible(false);
      setHeight(null);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return {
    visible,
    height,
    lastHeight,
    panelHeight: panelHeightFromKeyboard(lastHeight),
  };
}
