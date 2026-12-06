import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Platform,
  type TextInputProps,
} from 'react-native';
import {
  type SharedValue,
  useAnimatedReaction,
  useSharedValue,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';

import {
  assignSharedValue,
  K1_PANEL_TIMING_CONFIG,
  scheduleAfterTransition,
} from '@/components/keyboardSync';
import {
  type ComposerCapabilities,
  computeComposerPanelTargetHeight,
  type ComposerEvent,
  type ComposerPanelMode,
  type ComposerState,
  getVisiblePanelSlot,
  INITIAL_COMPOSER_STATE,
  reduceComposerState,
} from '@/messages/composerStateMachine';

export interface ComposerTrayState {
  state: ComposerState;
  emojiMounted: boolean;
}

export interface TextSelection {
  start: number;
  end: number;
}

export interface ComposerInputHandle {
  focus: () => void;
  blur?: () => void;
  isFocused?: () => boolean;
}

export interface UseComposerControllerOptions {
  value: string;
  onChangeText: (value: string) => void;
  capabilities?: ComposerCapabilities;
  panelHeight?: number;
  externalImeHeight?: SharedValue<number>;
  externalImeProgress?: SharedValue<number>;
  externalPanelOffset?: SharedValue<number>;
  focusSignal?: number;
  dismissSignal?: number;
  onModeChange?: (mode: ComposerPanelMode) => void;
  onTrayStateChange?: (tray: ComposerTrayState) => void;
  onEmojiInsertReady?: (fn: (emoji: string) => void) => void;
  onClosePanelReady?: (fn: () => void) => void;
}

const COMPOSER_ANIMATION_MS = 250;
const COMPOSER_EASING = Easing.out(Easing.cubic);

export function ImeReleaseWatcher({
  imeHeight,
  imeProgress,
  panelOffset,
  awaitingImeRelease,
  releaseTargetHeight,
  onRelease,
}: {
  imeHeight: SharedValue<number>;
  imeProgress: SharedValue<number>;
  panelOffset: SharedValue<number>;
  awaitingImeRelease: SharedValue<number>;
  releaseTargetHeight: SharedValue<number>;
  onRelease: () => void;
}) {
  useAnimatedReaction(
    () => ({
      ime: Math.round(imeHeight.value),
      progress: imeProgress.value,
      waiting: awaitingImeRelease.value,
      target: releaseTargetHeight.value,
    }),
    (curr) => {
      if (
        curr.waiting === 1 &&
        curr.ime > 120 &&
        (curr.progress >= 0.99 || curr.ime >= curr.target)
      ) {
        assignSharedValue(panelOffset, 0);
        assignSharedValue(awaitingImeRelease, 0);
        runOnJS(onRelease)();
      }
    },
  );
  return null;
}

/**
 * Deep controller encapsulating the single composer state machine, UI-thread IME
 * handoff, post-commit input focus, and panel animations across all chat surfaces.
 */
export function useComposerController({
  value,
  onChangeText,
  capabilities,
  panelHeight = 300,
  externalImeHeight,
  externalImeProgress,
  externalPanelOffset,
  focusSignal = 0,
  dismissSignal = 0,
  onModeChange,
  onTrayStateChange,
  onEmojiInsertReady,
  onClosePanelReady,
}: UseComposerControllerOptions) {
  const voiceEnabled = capabilities?.voice ?? true;
  const emojiEnabled = capabilities?.emoji ?? true;
  const toolbarEnabled = capabilities?.toolbar ?? true;

  const hasContent = value.trim().length > 0;
  const [composerState, setComposerState] = useState<ComposerState>(
    INITIAL_COMPOSER_STATE,
  );
  const [emojiMounted, setEmojiMounted] = useState(false);
  const [emojiSelection, setEmojiSelection] = useState<{
    value: string;
    range: TextSelection;
  } | null>(null);

  const selection =
    emojiSelection && emojiSelection.value === value
      ? emojiSelection.range
      : undefined;

  const inputRef = useRef<ComposerInputHandle | null>(null);
  const selectionRef = useRef<TextSelection>({
    start: value.length,
    end: value.length,
  });
  const valueRef = useRef(value);
  const lastInternalValueRef = useRef(value);
  const composerStateRef = useRef<ComposerState>(INITIAL_COMPOSER_STATE);
  const panelHeightRef = useRef(panelHeight);
  const pendingFocusRef = useRef(false);
  const prevDismissSignalRef = useRef(dismissSignal);
  const [voiceRevealAnim] = useState(() => new Animated.Value(0));
  const internalPanelOffset = useSharedValue(0);
  const panelOffset = externalPanelOffset ?? internalPanelOffset;
  const fallbackImeHeight = useSharedValue(0);
  const imeHeight = externalImeHeight ?? fallbackImeHeight;
  const fallbackImeProgress = useSharedValue(0);
  const imeProgress = externalImeProgress ?? fallbackImeProgress;
  const awaitingImeRelease = useSharedValue(0);
  const releaseTargetHeight = useSharedValue(0);
  const skipNextPanelAnimRef = useRef(false);
  const onChangeTextRef = useRef(onChangeText);
  const onModeChangeRef = useRef(onModeChange);
  const capabilitiesRef = useRef<ComposerCapabilities>({
    voice: voiceEnabled,
    emoji: emojiEnabled,
    toolbar: toolbarEnabled,
  });

  useEffect(() => {
    capabilitiesRef.current = {
      voice: voiceEnabled,
      emoji: emojiEnabled,
      toolbar: toolbarEnabled,
    };
  }, [emojiEnabled, toolbarEnabled, voiceEnabled]);

  useEffect(() => {
    panelHeightRef.current = panelHeight;
  }, [panelHeight]);

  useEffect(() => {
    valueRef.current = value;
    if (value === '') {
      selectionRef.current = { start: 0, end: 0 };
    } else if (value !== lastInternalValueRef.current) {
      selectionRef.current = { start: value.length, end: value.length };
    } else if (
      selectionRef.current.start > value.length ||
      selectionRef.current.end > value.length
    ) {
      selectionRef.current = {
        start: Math.min(selectionRef.current.start, value.length),
        end: Math.min(selectionRef.current.end, value.length),
      };
    }
    lastInternalValueRef.current = value;
  }, [value]);

  useEffect(() => {
    composerStateRef.current = composerState;
    onModeChangeRef.current?.(composerState.mode);
  }, [composerState]);

  useEffect(() => {
    onChangeTextRef.current = onChangeText;
    onModeChangeRef.current = onModeChange;
  }, [onChangeText, onModeChange]);

  const requestInputFocus = useCallback(() => {
    if (process.env.JEST_WORKER_ID) {
      inputRef.current?.focus();
      return;
    }
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  const dispatch = useCallback(
    (event: ComposerEvent) => {
      const prev = composerStateRef.current;
      const { state: next, effect } = reduceComposerState(
        prev,
        event,
        capabilitiesRef.current,
      );
      const nextHeight = computeComposerPanelTargetHeight(
        next,
        panelHeightRef.current,
      );

      if (next.mode !== 'keyboard' || event.type === 'DISMISS_ALL') {
        assignSharedValue(awaitingImeRelease, 0);
      } else if (
        Platform.OS !== 'web' &&
        !process.env.JEST_WORKER_ID &&
        externalImeHeight &&
        next.holdSlot !== null
      ) {
        assignSharedValue(
          releaseTargetHeight,
          Math.max(120, panelHeightRef.current - 1),
        );
        assignSharedValue(awaitingImeRelease, 1);
      }

      if (next.instantSwap) {
        skipNextPanelAnimRef.current = true;
        assignSharedValue(panelOffset, nextHeight);
      }

      if (next.mode === 'emoji') {
        setEmojiMounted(true);
      }
      if (next.mode !== 'emoji' && prev.mode === 'emoji') {
        setEmojiSelection(null);
      }

      composerStateRef.current = next;
      setComposerState(next);

      if (next.mode === 'voice' && prev.mode !== 'voice') {
        if (process.env.JEST_WORKER_ID) {
          voiceRevealAnim.setValue(1);
        } else {
          voiceRevealAnim.setValue(0);
          Animated.timing(voiceRevealAnim, {
            toValue: 1,
            duration: COMPOSER_ANIMATION_MS,
            easing: COMPOSER_EASING,
            useNativeDriver: true,
          }).start();
        }
      }

      if (effect === 'dismiss_keyboard') {
        pendingFocusRef.current = false;
        inputRef.current?.blur?.();
        Keyboard.dismiss();
      } else if (effect === 'focus_input') {
        if (prev.mode === 'keyboard') {
          requestInputFocus();
        } else {
          pendingFocusRef.current = true;
        }
      }
    },
    [
      awaitingImeRelease,
      externalImeHeight,
      panelOffset,
      releaseTargetHeight,
      requestInputFocus,
      voiceRevealAnim,
    ],
  );

  const dispatchRef = useRef(dispatch);
  useEffect(() => {
    dispatchRef.current = dispatch;
  }, [dispatch]);

  const handleDeferredKeyboardShow = useCallback(() => {
    dispatchRef.current({ type: 'KEYBOARD_SHOW' });
  }, []);

  useEffect(() => {
    const showEvent = 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      const current = composerStateRef.current;
      if (
        Platform.OS !== 'web' &&
        !process.env.JEST_WORKER_ID &&
        externalImeHeight &&
        current.holdSlot !== null
      ) {
        const measured = event?.endCoordinates?.height ?? 0;
        const target = Math.max(
          120,
          Math.min(
            panelHeightRef.current,
            measured > 120 ? measured : panelHeightRef.current,
          ) - 1,
        );
        if (imeProgress.value >= 0.99 || imeHeight.value >= target) {
          assignSharedValue(awaitingImeRelease, 0);
          dispatch({ type: 'KEYBOARD_SHOW' });
        } else {
          assignSharedValue(releaseTargetHeight, target);
          assignSharedValue(awaitingImeRelease, 1);
        }
        return;
      }
      dispatch({ type: 'KEYBOARD_SHOW' });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      dispatch({ type: 'KEYBOARD_HIDE' });
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [
    awaitingImeRelease,
    dispatch,
    externalImeHeight,
    imeHeight,
    imeProgress,
    releaseTargetHeight,
  ]);

  useEffect(() => {
    if (dismissSignal !== prevDismissSignalRef.current) {
      prevDismissSignalRef.current = dismissSignal;
      if (dismissSignal > 0) {
        dispatch({ type: 'DISMISS_ALL' });
      }
    }
  }, [dispatch, dismissSignal]);

  const targetPanelHeight = computeComposerPanelTargetHeight(
    composerState,
    panelHeight,
  );

  useEffect(() => {
    if (!emojiEnabled || process.env.JEST_WORKER_ID) return undefined;
    return scheduleAfterTransition(() => {
      setEmojiMounted(true);
    }, 650);
  }, [emojiEnabled]);

  useEffect(() => {
    onTrayStateChange?.({
      state: composerState,
      emojiMounted,
    });
  }, [composerState, emojiMounted, onTrayStateChange]);

  useEffect(() => {
    if (process.env.JEST_WORKER_ID) {
      assignSharedValue(panelOffset, targetPanelHeight);
      skipNextPanelAnimRef.current = false;
      return;
    }
    if (skipNextPanelAnimRef.current) {
      skipNextPanelAnimRef.current = false;
      assignSharedValue(panelOffset, targetPanelHeight);
      return;
    }
    assignSharedValue(
      panelOffset,
      withTiming(targetPanelHeight, K1_PANEL_TIMING_CONFIG),
    );
  }, [composerState, panelOffset, targetPanelHeight]);

  const insertEmoji = useCallback((emoji: string) => {
    const current = valueRef.current;
    const start = Math.min(selectionRef.current.start, current.length);
    const end = Math.min(selectionRef.current.end, current.length);
    const next = current.slice(0, start) + emoji + current.slice(end);
    const cursor = start + emoji.length;
    const nextSelection = { start: cursor, end: cursor };
    selectionRef.current = nextSelection;
    lastInternalValueRef.current = next;
    setEmojiSelection({ value: next, range: nextSelection });
    onChangeTextRef.current(next);
  }, []);

  const closeActivePanel = useCallback(() => {
    dispatch({ type: 'CLOSE_PANEL_ONLY' });
  }, [dispatch]);

  useEffect(() => {
    onEmojiInsertReady?.(insertEmoji);
  }, [insertEmoji, onEmojiInsertReady]);

  useEffect(() => {
    onClosePanelReady?.(closeActivePanel);
  }, [closeActivePanel, onClosePanelReady]);

  const showVoiceBar = voiceEnabled && composerState.mode === 'voice' && !hasContent;
  const visibleSlot = getVisiblePanelSlot(composerState);

  useEffect(() => {
    if (composerState.mode === 'keyboard' && !showVoiceBar && pendingFocusRef.current) {
      pendingFocusRef.current = false;
      requestInputFocus();
    }
  }, [composerState.mode, requestInputFocus, showVoiceBar]);

  useEffect(() => {
    if (focusSignal <= 0) return undefined;
    const frame = requestAnimationFrame(() => {
      dispatch({ type: 'REQUEST_FOCUS' });
    });
    return () => cancelAnimationFrame(frame);
  }, [dispatch, focusSignal]);

  const handleTextChange = useCallback(
    (next: string) => {
      if (emojiSelection !== null) setEmojiSelection(null);
      lastInternalValueRef.current = next;
      selectionRef.current = { start: next.length, end: next.length };
      onChangeText(next);
    },
    [emojiSelection, onChangeText],
  );

  const handleSelectionChange = useCallback<
    NonNullable<TextInputProps['onSelectionChange']>
  >((event) => {
    selectionRef.current = event.nativeEvent.selection;
  }, []);

  const handleInputPressIn = useCallback(() => {
    if (composerStateRef.current.mode !== 'keyboard') {
      dispatch({ type: 'PRESS_INPUT' });
    }
  }, [dispatch]);

  const handleInputFocus = useCallback(() => {
    if (composerStateRef.current.mode !== 'keyboard') {
      dispatch({ type: 'PRESS_INPUT' });
    }
  }, [dispatch]);

  return {
    hasContent,
    composerState,
    emojiMounted,
    selection,
    inputRef,
    panelOffset,
    voiceRevealAnim,
    showVoiceBar,
    visibleSlot,
    dispatch,
    insertEmoji,
    closeActivePanel,
    handleTextChange,
    handleSelectionChange,
    handleInputPressIn,
    handleInputFocus,
    watcherProps:
      Platform.OS !== 'web' && !process.env.JEST_WORKER_ID && externalImeHeight
        ? {
            imeHeight: externalImeHeight,
            imeProgress,
            panelOffset,
            awaitingImeRelease,
            releaseTargetHeight,
            onRelease: handleDeferredKeyboardShow,
          }
        : null,
  };
}
