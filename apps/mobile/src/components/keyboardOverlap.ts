import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

const KEYBOARD_HEIGHT_STORAGE_KEY = 'timemate.measured_keyboard_height_v1';
const MIN_MEASURED_KEYBOARD_HEIGHT = 120;

let cachedKeyboardHeight: number | null = null;
let hydratedFromStorage = false;
let hydratingPromise: Promise<number | null> | null = null;
const subscribers = new Set<(height: number) => void>();

export function estimateDeviceKeyboardHeight(
  windowHeight = Dimensions.get('window').height,
): number {
  if (!Number.isFinite(windowHeight) || windowHeight <= 0) {
    return 300;
  }
  return Math.round(Math.min(380, Math.max(260, windowHeight * 0.36)));
}

export function resetCachedKeyboardHeightForTests() {
  cachedKeyboardHeight = null;
  hydratedFromStorage = false;
  hydratingPromise = null;
}

export async function hydratePersistedKeyboardHeight(): Promise<number | null> {
  if (cachedKeyboardHeight !== null) return cachedKeyboardHeight;
  if (hydratedFromStorage) return null;
  if (hydratingPromise) return hydratingPromise;
  hydratingPromise = (async () => {
    try {
      const raw = await SecureStore.getItemAsync(KEYBOARD_HEIGHT_STORAGE_KEY);
      hydratedFromStorage = true;
      const parsed = raw ? Number(raw) : NaN;
      if (Number.isFinite(parsed) && parsed > MIN_MEASURED_KEYBOARD_HEIGHT) {
        const rounded = Math.round(parsed);
        if (cachedKeyboardHeight === null) {
          cachedKeyboardHeight = rounded;
          subscribers.forEach((cb) => cb(rounded));
        }
        return cachedKeyboardHeight;
      }
    } catch {
      hydratedFromStorage = true;
    } finally {
      hydratingPromise = null;
    }
    return cachedKeyboardHeight;
  })();
  return hydratingPromise;
}

export async function persistMeasuredKeyboardHeight(
  height: number,
): Promise<void> {
  if (!Number.isFinite(height) || height <= MIN_MEASURED_KEYBOARD_HEIGHT) return;
  const rounded = Math.round(height);
  if (
    cachedKeyboardHeight !== null &&
    Math.abs(cachedKeyboardHeight - rounded) < 2
  ) {
    return;
  }
  cachedKeyboardHeight = rounded;
  subscribers.forEach((cb) => cb(rounded));
  try {
    await SecureStore.setItemAsync(KEYBOARD_HEIGHT_STORAGE_KEY, String(rounded));
  } catch {
    // Ignore storage write errors on unsupported platforms.
  }
}

export function panelHeightFromKeyboard(
  height: number | null,
  windowHeight = Dimensions.get('window').height,
): number {
  return height !== null && Number.isFinite(height) && height > 0
    ? Math.round(height)
    : estimateDeviceKeyboardHeight(windowHeight);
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
    const onHeightUpdate = (nextHeight: number) => {
      setLastHeight(nextHeight);
    };
    subscribers.add(onHeightUpdate);

    if (!process.env.JEST_WORKER_ID && cachedKeyboardHeight === null) {
      void hydratePersistedKeyboardHeight().then((stored) => {
        if (stored !== null) {
          setLastHeight((prev) => prev ?? stored);
        }
      });
    }

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const useNativeSync =
      Platform.OS !== 'web' && !process.env.JEST_WORKER_ID;
    const show = Keyboard.addListener(showEvent, (event) => {
      const nextHeight = event.endCoordinates.height;
      if (!useNativeSync && typeof Keyboard.scheduleLayoutAnimation === 'function') {
        Keyboard.scheduleLayoutAnimation(event);
      }
      setVisible(true);
      setHeight(nextHeight);
      if (!useNativeSync && nextHeight > MIN_MEASURED_KEYBOARD_HEIGHT) {
        const rounded = Math.round(nextHeight);
        setLastHeight(rounded);
        if (process.env.JEST_WORKER_ID) {
          cachedKeyboardHeight = rounded;
        } else {
          void persistMeasuredKeyboardHeight(rounded);
        }
      }
    });
    const hide = Keyboard.addListener(hideEvent, (event) => {
      if (!useNativeSync && typeof Keyboard.scheduleLayoutAnimation === 'function') {
        Keyboard.scheduleLayoutAnimation(event);
      }
      setVisible(false);
      setHeight(null);
    });
    return () => {
      subscribers.delete(onHeightUpdate);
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
