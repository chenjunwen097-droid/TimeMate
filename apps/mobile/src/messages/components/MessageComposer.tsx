import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  type GestureResponderEvent,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Reanimated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  assignSharedValue,
  K1_PANEL_TIMING_CONFIG,
  scheduleAfterTransition,
} from '@/components/keyboardSync';
import { emojiCategories } from '@/messages/emojiPalette';
import { colors, fonts, radius, spacing } from '@/theme';

export type ComposerPanel = 'emoji' | 'add' | null;
type VoiceZone = 'send' | 'cancel' | 'transcribe';

export interface ComposerTrayState {
  panel: ComposerPanel;
  emojiMounted: boolean;
  reservedPanelHeight: number;
  stationaryReveal: boolean;
  keepEmojiUnderKeyboard: boolean;
  keepAddUnderKeyboard?: boolean;
}

const COMPOSER_ANIMATION_MS = 240;
const COMPOSER_EASING = Easing.out(Easing.cubic);

export function computeComposerPanelTargetHeight(
  panel: ComposerPanel,
  panelHeight: number,
  reservePanelSpace: boolean | number = false,
): number {
  if (panel === 'emoji' || panel === 'add') return panelHeight;
  if (panel === null && reservePanelSpace) {
    return typeof reservePanelSpace === 'number'
      ? Math.max(0, Math.round(reservePanelSpace))
      : panelHeight;
  }
  return 0;
}

interface MessageComposerProps {
  value: string;
  onChangeText: (value: string) => void;
  onSend: () => void;
  onVoiceStart?: () => Promise<boolean>;
  onVoiceRelease?: () => void;
  onVoiceCancel?: () => void;
  onVoiceTranscribe?: () => void;
  onAlbum: () => void;
  onCamera: () => void;
  onFile: () => void;
  onStatus: () => void;
  onBilateral?: () => void;
  recording: boolean;
  recordingDurationMs?: number;
  recordingMetering?: number;
  recordingZone?: VoiceZone;
  uploading: boolean;
  panelHeight?: number;
  keyboardVisible?: boolean;
  focusSignal?: number;
  dismissSignal?: number;
  onPanelChange?: (panel: ComposerPanel) => void;
  onVoiceModeChange?: (active: boolean) => void;
  hideInlinePanel?: boolean;
  externalPanelOffset?: SharedValue<number>;
  onTrayStateChange?: (state: ComposerTrayState) => void;
  onEmojiInsertReady?: (fn: (emoji: string) => void) => void;
  onClosePanelReady?: (fn: () => void) => void;
}

interface TextSelection {
  start: number;
  end: number;
}

const RECORD_HOLD_MS = 60;

function eventPageX(event: GestureResponderEvent): number | undefined {
  const { pageX, touches } = event.nativeEvent;
  const touchX = touches?.[0]?.pageX;
  if (typeof touchX === 'number' && Number.isFinite(touchX)) return touchX;
  if (typeof pageX === 'number' && Number.isFinite(pageX)) {
    return pageX;
  }
  return undefined;
}

export function resolveVoiceZone(
  dx: number,
  dy: number,
  pageX?: number,
  screenWidth?: number,
): VoiceZone {
  if (dy >= -30) return 'send';
  if (
    typeof pageX === 'number' &&
    Number.isFinite(pageX) &&
    typeof screenWidth === 'number' &&
    screenWidth > 0
  ) {
    return pageX < screenWidth / 2 ? 'cancel' : 'transcribe';
  }
  if (dx <= -20) return 'cancel';
  if (dx >= 20) return 'transcribe';
  return 'send';
}

export const MessageComposer = memo(function MessageComposer({
  value,
  onChangeText,
  onSend,
  onVoiceStart,
  onVoiceRelease,
  onVoiceCancel,
  onVoiceTranscribe,
  onAlbum,
  onCamera,
  onFile,
  onStatus,
  onBilateral,
  recording,
  recordingDurationMs = 0,
  recordingMetering = -45,
  uploading,
  panelHeight = 300,
  keyboardVisible = false,
  focusSignal = 0,
  dismissSignal = 0,
  onPanelChange,
  onVoiceModeChange,
  hideInlinePanel = false,
  externalPanelOffset,
  onTrayStateChange,
  onEmojiInsertReady,
  onClosePanelReady,
}: MessageComposerProps) {
  const hasContent = value.trim().length > 0;
  const [panel, setPanel] = useState<ComposerPanel>(null);
  const [emojiMounted, setEmojiMounted] = useState(false);
  const [reservedPanelHeight, setReservedPanelHeight] = useState(0);
  const [stationaryReveal, setStationaryReveal] = useState(false);
  const [keepEmojiUnderKeyboard, setKeepEmojiUnderKeyboard] = useState(false);
  const [keepAddUnderKeyboard, setKeepAddUnderKeyboard] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [trackedDismissSignal, setTrackedDismissSignal] = useState(dismissSignal);
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [voiceZone, setVoiceZone] = useState<VoiceZone>('send');
  const [emojiSelection, setEmojiSelection] = useState<{
    value: string;
    range: TextSelection;
  } | null>(null);

  if (dismissSignal !== trackedDismissSignal) {
    setTrackedDismissSignal(dismissSignal);
    if (dismissSignal > 0) {
      setPanel(null);
      setReservedPanelHeight(0);
      setStationaryReveal(false);
      setKeepEmojiUnderKeyboard(false);
      setKeepAddUnderKeyboard(false);
      setVoiceMode(false);
      setEmojiSelection(null);
    }
  }
  const selection =
    emojiSelection && emojiSelection.value === value
      ? emojiSelection.range
      : undefined;
  const inputRef = useRef<{
    focus: () => void;
    blur?: () => void;
    isFocused?: () => boolean;
  } | null>(null);
  const selectionRef = useRef<TextSelection>({
    start: value.length,
    end: value.length,
  });
  const valueRef = useRef(value);
  const lastInternalValueRef = useRef(value);
  const panelRef = useRef<ComposerPanel>(null);
  const keyboardVisibleRef = useRef(keyboardVisible);
  const pendingKeyboardFocusRef = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusBackupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spaceFallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef(false);
  const voiceZoneRef = useRef<VoiceZone>('send');
  const lastGestureRef = useRef<{ dx: number; dy: number; pageX?: number }>({
    dx: 0,
    dy: 0,
  });
  const [voiceRevealAnim] = useState(() => new Animated.Value(0));
  const internalPanelOffset = useSharedValue(0);
  const panelOffset = externalPanelOffset ?? internalPanelOffset;
  const currentPanelHeightRef = useRef(0);
  const skipNextPanelAnimRef = useRef(false);
  const onChangeTextRef = useRef(onChangeText);
  const onVoiceStartRef = useRef(onVoiceStart);
  const onVoiceReleaseRef = useRef(onVoiceRelease);
  const onVoiceCancelRef = useRef(onVoiceCancel);
  const onVoiceTranscribeRef = useRef(onVoiceTranscribe);
  const onPanelChangeRef = useRef(onPanelChange);
  const onVoiceModeChangeRef = useRef(onVoiceModeChange);

  const clearAllPendingTimers = useCallback(() => {
    if (focusTimer.current) {
      clearTimeout(focusTimer.current);
      focusTimer.current = null;
    }
    if (focusBackupTimer.current) {
      clearTimeout(focusBackupTimer.current);
      focusBackupTimer.current = null;
    }
    if (spaceFallbackTimer.current) {
      clearTimeout(spaceFallbackTimer.current);
      spaceFallbackTimer.current = null;
    }
  }, []);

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
    panelRef.current = panel;
    onPanelChangeRef.current?.(panel);
  }, [panel]);

  useEffect(() => {
    onVoiceModeChangeRef.current?.(voiceMode);
  }, [voiceMode]);

  useEffect(() => {
    keyboardVisibleRef.current = keyboardVisible;
  }, [keyboardVisible]);

  useEffect(() => {
    onChangeTextRef.current = onChangeText;
    onVoiceStartRef.current = onVoiceStart;
    onVoiceReleaseRef.current = onVoiceRelease;
    onVoiceCancelRef.current = onVoiceCancel;
    onVoiceTranscribeRef.current = onVoiceTranscribe;
    onPanelChangeRef.current = onPanelChange;
    onVoiceModeChangeRef.current = onVoiceModeChange;
  }, [
    onChangeText,
    onPanelChange,
    onVoiceCancel,
    onVoiceModeChange,
    onVoiceRelease,
    onVoiceStart,
    onVoiceTranscribe,
  ]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(() => {
    const showEvent = 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => {
      if (spaceFallbackTimer.current) {
        clearTimeout(spaceFallbackTimer.current);
        spaceFallbackTimer.current = null;
      }
      if (focusTimer.current) {
        clearTimeout(focusTimer.current);
        focusTimer.current = null;
      }
      if (focusBackupTimer.current) {
        clearTimeout(focusBackupTimer.current);
        focusBackupTimer.current = null;
      }
      skipNextPanelAnimRef.current = true;
      setKeepEmojiUnderKeyboard(false);
      setKeepAddUnderKeyboard(false);
      setReservedPanelHeight(0);
      if (panelRef.current !== null) {
        panelRef.current = null;
        setPanel(null);
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      if (panelRef.current === null && !spaceFallbackTimer.current) {
        setKeepEmojiUnderKeyboard(false);
        setKeepAddUnderKeyboard(false);
        setReservedPanelHeight(0);
      }
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (dismissSignal <= 0) return;
    clearAllPendingTimers();
    pendingKeyboardFocusRef.current = false;
    panelRef.current = null;
    inputRef.current?.blur?.();
    Keyboard.dismiss();
  }, [clearAllPendingTimers, dismissSignal]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      clearAllPendingTimers();
    },
    [clearAllPendingTimers],
  );

  const targetPanelHeight = computeComposerPanelTargetHeight(
    panel,
    panelHeight,
    reservedPanelHeight,
  );

  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    // Wait until after the ~350ms screen slide transition finishes before pre-mounting emoji grid.
    return scheduleAfterTransition(() => {
      setEmojiMounted(true);
    }, 650);
  }, []);

  useEffect(() => {
    onTrayStateChange?.({
      panel,
      emojiMounted,
      reservedPanelHeight,
      stationaryReveal,
      keepEmojiUnderKeyboard,
      keepAddUnderKeyboard,
    });
  }, [
    emojiMounted,
    keepAddUnderKeyboard,
    keepEmojiUnderKeyboard,
    onTrayStateChange,
    panel,
    reservedPanelHeight,
    stationaryReveal,
  ]);

  useEffect(() => {
    currentPanelHeightRef.current = targetPanelHeight;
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
    assignSharedValue(panelOffset, withTiming(targetPanelHeight, K1_PANEL_TIMING_CONFIG));
  }, [panelOffset, targetPanelHeight]);

  const requestKeyboardFocus = useCallback(() => {
    clearAllPendingTimers();
    const triggerFocus = () => {
      inputRef.current?.focus();
    };
    requestAnimationFrame(triggerFocus);
    focusTimer.current = setTimeout(() => {
      focusTimer.current = null;
      if (!keyboardVisibleRef.current) {
        triggerFocus();
      }
    }, 80);
    focusBackupTimer.current = setTimeout(() => {
      focusBackupTimer.current = null;
      if (!keyboardVisibleRef.current) {
        triggerFocus();
      }
    }, 200);
  }, [clearAllPendingTimers]);

  const switchPanelToKeyboard = useCallback(() => {
    const previousPanel = panelRef.current;
    if (previousPanel === null) {
      requestKeyboardFocus();
      return;
    }
    clearAllPendingTimers();
    panelRef.current = null;
    setStationaryReveal(false);
    setEmojiSelection(null);
    const shouldReserveSpacer = !keyboardVisibleRef.current;
    if (shouldReserveSpacer) {
      const spacerHeight = computeComposerPanelTargetHeight(
        previousPanel,
        panelHeight,
      );
      skipNextPanelAnimRef.current = true;
      assignSharedValue(panelOffset, spacerHeight);
      setKeepEmojiUnderKeyboard(previousPanel === 'emoji');
      setKeepAddUnderKeyboard(previousPanel === 'add');
      setReservedPanelHeight(spacerHeight);
      spaceFallbackTimer.current = setTimeout(() => {
        spaceFallbackTimer.current = null;
        setKeepEmojiUnderKeyboard(false);
        setKeepAddUnderKeyboard(false);
        setReservedPanelHeight(0);
      }, 650);
    } else {
      setKeepEmojiUnderKeyboard(false);
      setKeepAddUnderKeyboard(false);
      setReservedPanelHeight(0);
    }
    setPanel(null);
    requestKeyboardFocus();
  }, [clearAllPendingTimers, panelHeight, panelOffset, requestKeyboardFocus]);

  const openPanel = useCallback(
    (next: Exclude<ComposerPanel, null>) => {
      pendingKeyboardFocusRef.current = false;
      setVoiceMode(false);
      setKeepEmojiUnderKeyboard(false);
      setKeepAddUnderKeyboard(false);
      setReservedPanelHeight(0);
      clearAllPendingTimers();
      const isClosingCurrent = panelRef.current === next;
      if (isClosingCurrent) {
        switchPanelToKeyboard();
        return;
      }
      const isSwitchingBetweenPanels =
        panelRef.current !== null && panelRef.current !== next;
      const unveilBehindKeyboard =
        keyboardVisibleRef.current && currentPanelHeightRef.current === 0;
      if (unveilBehindKeyboard || isSwitchingBetweenPanels) {
        // Keep outer tray height and composer stationary (0px jump) during keyboard<->panel or emoji<->add switch.
        skipNextPanelAnimRef.current = true;
        assignSharedValue(panelOffset, panelHeight);
        setStationaryReveal(true);
      } else {
        setStationaryReveal(false);
      }
      if (next === 'emoji') {
        setEmojiMounted(true);
      }
      panelRef.current = next;
      setPanel(next);
      if (next === 'emoji') {
        Keyboard.dismiss();
      } else {
        setEmojiSelection(null);
        Keyboard.dismiss();
      }
    },
    [
      clearAllPendingTimers,
      panelHeight,
      panelOffset,
      switchPanelToKeyboard,
    ],
  );

  const enterVoiceMode = useCallback(() => {
    pendingKeyboardFocusRef.current = false;
    clearAllPendingTimers();
    panelRef.current = null;
    setPanel(null);
    setReservedPanelHeight(0);
    inputRef.current?.blur?.();
    Keyboard.dismiss();
    setVoiceMode(true);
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
  }, [clearAllPendingTimers, voiceRevealAnim]);

  const exitVoiceMode = useCallback(() => {
    clearAllPendingTimers();
    panelRef.current = null;
    setPanel(null);
    setReservedPanelHeight(0);
    setEmojiSelection(null);
    pendingKeyboardFocusRef.current = true;
    setVoiceMode(false);
  }, [clearAllPendingTimers]);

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
    panelRef.current = null;
    setStationaryReveal(false);
    setPanel(null);
  }, []);

  useEffect(() => {
    onEmojiInsertReady?.(insertEmoji);
  }, [insertEmoji, onEmojiInsertReady]);

  useEffect(() => {
    onClosePanelReady?.(closeActivePanel);
  }, [closeActivePanel, onClosePanelReady]);

  const inlineShellStyle = useAnimatedStyle(() => ({
    height: panelOffset.value,
  }));

  const finishVoiceGesture = (zone: VoiceZone) => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setVoiceArmed(false);
    setVoiceZone('send');
    voiceZoneRef.current = 'send';
    if (zone === 'cancel') onVoiceCancelRef.current?.();
    else if (zone === 'transcribe') {
      setVoiceMode(false);
      onVoiceTranscribeRef.current?.();
    } else onVoiceReleaseRef.current?.();
  };

  const cancelVoiceGesture = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setVoiceArmed(false);
    setVoiceZone('send');
    if (recordingRef.current) {
      recordingRef.current = false;
      onVoiceCancelRef.current?.();
    }
    voiceZoneRef.current = 'send';
  };

  const voiceResponder = useMemo(
    () =>
      // PanResponder only invokes these callbacks after mount, never during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          setVoiceArmed(true);
          setVoiceZone('send');
          voiceZoneRef.current = 'send';
          lastGestureRef.current = {
            dx: 0,
            dy: 0,
            pageX: eventPageX(event),
          };
          holdTimer.current = setTimeout(async () => {
            holdTimer.current = null;
            const started = await onVoiceStartRef.current?.();
            if (started !== false) {
              recordingRef.current = true;
              const screenWidth = Dimensions.get('window').width;
              const nextZone = resolveVoiceZone(
                lastGestureRef.current.dx,
                lastGestureRef.current.dy,
                lastGestureRef.current.pageX,
                screenWidth,
              );
              voiceZoneRef.current = nextZone;
              setVoiceZone(nextZone);
            } else {
              setVoiceArmed(false);
            }
          }, RECORD_HOLD_MS);
        },
        onPanResponderMove: (event, gesture) => {
          const pageX =
            eventPageX(event) ??
            (Number.isFinite(gesture.moveX) && gesture.moveX > 0
              ? gesture.moveX
              : undefined);
          lastGestureRef.current = { dx: gesture.dx, dy: gesture.dy, pageX };
          if (!recordingRef.current) return;
          const screenWidth = Dimensions.get('window').width;
          const nextZone = resolveVoiceZone(
            gesture.dx,
            gesture.dy,
            pageX,
            screenWidth,
          );
          if (voiceZoneRef.current !== nextZone) {
            voiceZoneRef.current = nextZone;
            setVoiceZone(nextZone);
          }
        },
        onPanResponderRelease: () => {
          if (holdTimer.current) clearTimeout(holdTimer.current);
          holdTimer.current = null;
          setVoiceArmed(false);
          finishVoiceGesture(voiceZoneRef.current);
        },
        onPanResponderTerminate: cancelVoiceGesture,
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

  const showVoiceBar = voiceMode && !hasContent;

  useEffect(() => {
    if (!showVoiceBar && pendingKeyboardFocusRef.current) {
      pendingKeyboardFocusRef.current = false;
      requestKeyboardFocus();
    }
  }, [requestKeyboardFocus, showVoiceBar]);

  useEffect(() => {
    if (focusSignal <= 0) return undefined;
    const frame = requestAnimationFrame(() => {
      clearAllPendingTimers();
      setPanel(null);
      setReservedPanelHeight(0);
      setVoiceMode(false);
      requestKeyboardFocus();
    });
    return () => cancelAnimationFrame(frame);
  }, [clearAllPendingTimers, focusSignal, requestKeyboardFocus]);

  return (
    <View style={styles.root}>
      {recording || voiceArmed ? (
        <VoiceRecordingOverlay
          active={recording}
          durationMs={recordingDurationMs}
          metering={recordingMetering}
          zone={voiceZone}
        />
      ) : null}

      <View style={styles.composerShell}>
        <View style={[styles.inputWrap, showVoiceBar && styles.hiddenInputWrap]}>
          <TextInput
            ref={(node) => {
              inputRef.current = node as unknown as {
                focus: () => void;
                blur?: () => void;
                isFocused?: () => boolean;
              } | null;
            }}
            accessibilityLabel="消息输入框"
            editable={!showVoiceBar}
            showSoftInputOnFocus={panel !== 'emoji'}
            caretHidden={false}
            multiline
            value={value}
            selection={selection}
            onChangeText={(next) => {
              if (emojiSelection !== null) setEmojiSelection(null);
              lastInternalValueRef.current = next;
              selectionRef.current = { start: next.length, end: next.length };
              onChangeText(next);
            }}
            onPressIn={() => {
              if (panelRef.current !== null) {
                switchPanelToKeyboard();
              }
            }}
            onFocus={() => {
              if (panelRef.current !== null && panelRef.current !== 'emoji') {
                switchPanelToKeyboard();
              }
            }}
            onSelectionChange={(event) => {
              selectionRef.current = event.nativeEvent.selection;
            }}
            placeholder="发消息"
            placeholderTextColor={colors.inkSoft}
            style={styles.input}
          />
        </View>

        {showVoiceBar ? (
          <>
            <Animated.View
              style={[
                styles.voiceHoldAnimatedWrap,
                {
                  opacity: voiceRevealAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.4, 1],
                  }),
                  transform: [
                    {
                      translateX: voiceRevealAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-40, 0],
                      }),
                    },
                    {
                      scaleX: voiceRevealAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.9, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              <View
                accessibilityLabel="按住说话"
                accessibilityRole="button"
                {...voiceResponder.panHandlers}
                style={[
                  styles.voiceHoldBar,
                  (voiceArmed || recording) && styles.voiceHoldBarActive,
                  recording && voiceZone === 'cancel' && styles.voiceHoldBarCancel,
                  recording && voiceZone === 'transcribe' && styles.voiceHoldBarTranscribe,
                ]}
              >
                {uploading && !recording && !voiceArmed ? (
                  <ActivityIndicator
                    testID="composer-uploading-indicator"
                    accessibilityLabel="正在处理"
                    color={colors.amberBright}
                    size="small"
                  />
                ) : (
                  <Ionicons
                    name={
                      recording && voiceZone === 'cancel'
                        ? 'close-circle'
                        : recording && voiceZone === 'transcribe'
                          ? 'text-outline'
                          : 'mic'
                    }
                    size={18}
                    color={voiceArmed || recording ? colors.amberOn : colors.amberBright}
                  />
                )}
                <Text
                  style={[
                    styles.voiceHoldText,
                    (voiceArmed || recording) && styles.voiceHoldTextActive,
                  ]}
                >
                  {recording
                    ? voiceZone === 'cancel'
                      ? '松开 取消'
                      : voiceZone === 'transcribe'
                        ? '松开 转文字'
                        : '松开 结束'
                    : voiceArmed
                      ? '准备录音…'
                      : uploading
                        ? '正在处理…'
                        : '按住 说话'}
                </Text>
              </View>
            </Animated.View>
            <ComposerIcon
              label="展开键盘"
              icon="keypad-outline"
              onPress={exitVoiceMode}
            />
          </>
        ) : hasContent ? (
          <>
            <ComposerIcon
              label={panel === 'emoji' ? '关闭表情' : '打开表情'}
              icon="happy-outline"
              onPress={() => openPanel('emoji')}
            />
            <Pressable
              accessibilityLabel="发送消息"
              accessibilityRole="button"
              hitSlop={6}
              disabled={uploading || !hasContent}
              onPress={onSend}
              style={({ pressed }) => [
                styles.sendButton,
                pressed && styles.pressed,
              ]}
            >
              {uploading ? (
                <ActivityIndicator color={colors.amberOn} size="small" />
              ) : (
                <Ionicons name="paper-plane" size={19} color={colors.amberOn} />
              )}
            </Pressable>
          </>
        ) : (
          <>
            {uploading ? (
              <View
                testID="composer-uploading-indicator"
                accessibilityLabel="正在处理"
                style={styles.iconButton}
              >
                <ActivityIndicator color={colors.ink} size="small" />
              </View>
            ) : (
              <VoiceSpeakerButton
                label="切换语音输入"
                tint={colors.ink}
                onPress={enterVoiceMode}
              />
            )}
            <ComposerIcon
              label={panel === 'emoji' ? '关闭表情' : '打开表情'}
              icon="happy-outline"
              tint={colors.ink}
              onPress={() => openPanel('emoji')}
            />
            <ComposerIcon
              label="更多操作"
              icon={panel === 'add' ? 'close' : 'add'}
              tint={colors.ink}
              onPress={() => openPanel('add')}
            />
          </>
        )}
      </View>

      {!hideInlinePanel &&
      (panel !== null || reservedPanelHeight > 0 || emojiMounted) ? (
        <Reanimated.View
          style={[
            styles.animatedPanelShell,
            inlineShellStyle,
            panel === null && reservedPanelHeight === 0 && styles.hiddenPanel,
          ]}
        >
          <ComposerPanelTray
            panel={panel}
            emojiMounted={emojiMounted}
            reservedPanelHeight={reservedPanelHeight}
            stationaryReveal={stationaryReveal}
            keepEmojiUnderKeyboard={keepEmojiUnderKeyboard}
            keepAddUnderKeyboard={keepAddUnderKeyboard}
            panelHeight={panelHeight}
            panelOffset={panelOffset}
            onSelectEmoji={insertEmoji}
            onClosePanel={closeActivePanel}
            onAlbum={onAlbum}
            onCamera={onCamera}
            onFile={onFile}
            onStatus={onStatus}
            onBilateral={onBilateral}
          />
        </Reanimated.View>
      ) : null}
    </View>
  );
});

export interface ComposerPanelTrayProps {
  panel: ComposerPanel;
  emojiMounted: boolean;
  reservedPanelHeight: number;
  stationaryReveal: boolean;
  keepEmojiUnderKeyboard?: boolean;
  keepAddUnderKeyboard?: boolean;
  panelHeight: number;
  panelOffset: SharedValue<number>;
  floating?: boolean;
  onSelectEmoji: (emoji: string) => void;
  onClosePanel: () => void;
  onAlbum: () => void;
  onCamera: () => void;
  onFile: () => void;
  onStatus: () => void;
  onBilateral?: () => void;
}

export const ComposerPanelTray = memo(function ComposerPanelTray({
  panel,
  emojiMounted,
  reservedPanelHeight,
  stationaryReveal,
  keepEmojiUnderKeyboard = false,
  keepAddUnderKeyboard = false,
  panelHeight,
  panelOffset,
  floating = false,
  onSelectEmoji,
  onClosePanel,
  onAlbum,
  onCamera,
  onFile,
  onStatus,
  onBilateral,
}: ComposerPanelTrayProps) {
  const trayHeight = computeComposerPanelTargetHeight(
    panel,
    panelHeight,
    reservedPanelHeight,
  );
  const contentOpacity = useSharedValue(1);
  const contentTranslateY = useSharedValue(0);
  const prevPanelRef = useRef<ComposerPanel>(panel);

  useEffect(() => {
    const prev = prevPanelRef.current;
    prevPanelRef.current = panel;
    if (
      !process.env.JEST_WORKER_ID &&
      prev !== null &&
      panel !== null &&
      prev !== panel
    ) {
      // Smooth subtle cross-fade when switching between Emoji and "+" while outer tray stays stationary.
      assignSharedValue(contentOpacity, 0.35);
      assignSharedValue(contentTranslateY, 8);
      assignSharedValue(
        contentOpacity,
        withTiming(1, { duration: 170 }),
      );
      assignSharedValue(
        contentTranslateY,
        withTiming(0, { duration: 170 }),
      );
    }
  }, [contentOpacity, contentTranslateY, panel]);

  const contentCrossfadeStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [{ translateY: contentTranslateY.value }],
  }));

  const floatingAnimatedStyle = useAnimatedStyle(() => {
    if (!floating) return {};
    if (
      (stationaryReveal && (panel === 'emoji' || panel === 'add')) ||
      keepEmojiUnderKeyboard ||
      keepAddUnderKeyboard
    ) {
      return { transform: [{ translateY: 0 }] };
    }
    const baseHeight = trayHeight > 0 ? trayHeight : panelHeight;
    const delta = baseHeight - panelOffset.value;
    return {
      transform: [{ translateY: delta > 0 ? delta : 0 }],
    };
  }, [
    floating,
    keepAddUnderKeyboard,
    keepEmojiUnderKeyboard,
    panel,
    panelHeight,
    stationaryReveal,
    trayHeight,
  ]);

  if (panel === null && reservedPanelHeight === 0 && !emojiMounted) {
    return null;
  }

  const isVisible = panel !== null || reservedPanelHeight > 0;

  return (
    <Reanimated.View
      pointerEvents={isVisible ? 'auto' : 'none'}
      style={[
        floating ? styles.floatingTray : styles.animatedPanelSlide,
        floating && { height: trayHeight > 0 ? trayHeight : panelHeight },
        floating && floatingAnimatedStyle,
        !isVisible && styles.hiddenPanel,
      ]}
    >
      <Reanimated.View style={contentCrossfadeStyle}>
      {emojiMounted ? (
        <EmojiPanelGrid
          visible={panel === 'emoji' || keepEmojiUnderKeyboard}
          panelHeight={panelHeight}
          onSelect={onSelectEmoji}
        />
      ) : null}

      {panel === 'add' || keepAddUnderKeyboard ? (
        <View
          accessibilityLabel="更多操作面板"
          style={[
            styles.panel,
            styles.addPanel,
            { height: computeComposerPanelTargetHeight('add', panelHeight) },
          ]}
        >
          <View style={styles.addRow}>
            {[
              { label: '相册', icon: 'images-outline' as const, action: onAlbum },
              { label: '拍照', icon: 'camera-outline' as const, action: onCamera },
              {
                label: '文件',
                icon: 'document-attach-outline' as const,
                action: onFile,
              },
            ].map((item) => (
              <TouchableOpacity
                key={item.label}
                accessibilityLabel={item.label}
                accessibilityRole="button"
                activeOpacity={0.7}
                onPress={() => {
                  onClosePanel();
                  item.action();
                }}
                style={styles.addAction}
              >
                <View style={styles.addIcon}>
                  <Ionicons
                    name={item.icon}
                    size={22}
                    color={colors.amberBright}
                  />
                </View>
                <Text style={styles.addLabel}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.addRowSecondary}>
            {[
              { label: '沟通状态', icon: 'alarm-outline' as const, action: onStatus },
              {
                label: '双边沟通',
                icon: 'git-compare-outline' as const,
                action: () => onBilateral?.(),
              },
            ].map((item) => (
              <TouchableOpacity
                key={item.label}
                accessibilityLabel={item.label}
                accessibilityRole="button"
                activeOpacity={0.7}
                onPress={() => {
                  onClosePanel();
                  item.action();
                }}
                style={styles.addAction}
              >
                <View style={styles.addIcon}>
                  <Ionicons
                    name={item.icon}
                    size={22}
                    color={colors.amberBright}
                  />
                </View>
                <Text style={styles.addLabel}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}
      </Reanimated.View>

      {panel === null && reservedPanelHeight > 0 && !keepEmojiUnderKeyboard && !keepAddUnderKeyboard ? (
        <View style={[styles.panel, { height: reservedPanelHeight }]} />
      ) : null}
    </Reanimated.View>
  );
});

const EmojiCell = memo(function EmojiCell({
  emoji,
  onSelect,
}: {
  emoji: string;
  onSelect: (emoji: string) => void;
}) {
  return (
    <TouchableOpacity
      accessibilityLabel={`插入表情 ${emoji}`}
      accessibilityRole="button"
      activeOpacity={0.6}
      onPress={() => onSelect(emoji)}
      style={styles.emojiChoice}
    >
      <Text style={styles.emojiText}>{emoji}</Text>
    </TouchableOpacity>
  );
});

const EmojiPanelGrid = memo(function EmojiPanelGrid({
  visible,
  panelHeight,
  onSelect,
}: {
  visible: boolean;
  panelHeight: number;
  onSelect: (emoji: string) => void;
}) {
  return (
    <View
      accessibilityLabel="Unicode 表情面板"
      style={[
        styles.panel,
        { height: panelHeight },
        !visible && styles.hiddenPanel,
      ]}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.emojiContent}
      >
        {emojiCategories.map((category, index) => (
          <View key={category.title} style={styles.emojiSection}>
            <Text style={styles.emojiSectionTitle}>
              {index === 0 ? `最近使用 · ${category.title}` : category.title}
            </Text>
            <View style={styles.emojiGrid}>
              {category.emojis.map((emoji, emojiIndex) => (
                <EmojiCell
                  key={`${category.title}-${emoji}-${emojiIndex}`}
                  emoji={emoji}
                  onSelect={onSelect}
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
});

function VoiceSpeakerButton({
  label,
  tint = colors.ink,
  onPress,
}: {
  label: string;
  tint?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      activeOpacity={0.65}
      hitSlop={6}
      onPress={onPress}
      style={styles.iconButton}
    >
      <View style={[styles.speakerCircle, { borderColor: tint }]}>
        <Ionicons
          name="wifi"
          size={13}
          color={tint}
          style={styles.speakerWaves}
        />
      </View>
    </TouchableOpacity>
  );
}

function ComposerIcon({
  label,
  icon,
  tint = colors.ink,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      activeOpacity={0.65}
      hitSlop={6}
      onPress={onPress}
      style={styles.iconButton}
    >
      <Ionicons name={icon} size={22} color={tint} />
    </TouchableOpacity>
  );
}

const VoiceRecordingOverlay = memo(function VoiceRecordingOverlay({
  active,
  durationMs,
  metering,
  zone,
}: {
  active: boolean;
  durationMs: number;
  metering: number;
  zone: VoiceZone;
}) {
  const durationSeconds = Math.max(0, Math.round(durationMs / 1000));
  const normalizedLevel = Math.max(0.08, Math.min(1, (metering + 60) / 60));
  const gradientColors: readonly [string, string, string] =
    zone === 'cancel'
      ? ['rgba(224,122,122,0)', 'rgba(224,122,122,0.24)', 'rgba(163,66,85,0.92)']
      : zone === 'transcribe'
        ? ['rgba(124,147,176,0)', 'rgba(124,147,176,0.24)', 'rgba(72,96,128,0.92)']
        : ['rgba(221,161,94,0)', 'rgba(221,161,94,0.22)', 'rgba(148,96,46,0.92)'];

  return (
    <View accessibilityLabel="正在录音" style={styles.recordingArea}>
      <LinearGradient
        colors={gradientColors}
        locations={[0, 0.54, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.recordingBubble,
          zone === 'cancel' && styles.recordingBubbleCancel,
          zone === 'transcribe' && styles.recordingBubbleTranscribe,
        ]}
      >
        <View style={styles.waveform}>
          {[0.58, 0.82, 1, 0.7, 0.9, 0.64, 0.84, 0.52, 0.76, 0.95, 0.62, 0.8].map(
            (height, index) => (
              <View
                key={index}
                style={[
                  styles.waveBar,
                  { height: 8 + 28 * height * normalizedLevel },
                ]}
              />
            ),
          )}
        </View>
        <Text style={styles.recordingDuration}>{durationSeconds}″</Text>
      </View>
      <Text style={styles.recordingHint}>
        {active
          ? zone === 'cancel'
            ? '松开取消'
            : zone === 'transcribe'
              ? '松开转文字'
              : '松手发送'
          : '继续按住录音'}
      </Text>
      <View style={styles.recordingTargets}>
        <View
          accessibilityLabel="左半屏取消区"
          style={[styles.recordingTarget, zone === 'cancel' && styles.targetCancelActive]}
        >
          <Ionicons
            name="close"
            size={18}
            color={zone === 'cancel' ? colors.white : colors.ink}
          />
          <Text
            style={[
              styles.targetText,
              zone === 'cancel' && styles.targetTextActive,
            ]}
          >
            左半屏上滑取消
          </Text>
        </View>
        <View
          accessibilityLabel="右半屏转文字区"
          style={[
            styles.recordingTarget,
            zone === 'transcribe' && styles.targetTranscribeActive,
          ]}
        >
          <Ionicons
            name="text-outline"
            size={18}
            color={zone === 'transcribe' ? colors.white : colors.ink}
          />
          <Text
            style={[
              styles.targetText,
              zone === 'transcribe' && styles.targetTextActive,
            ]}
          >
            右半屏上滑转文字
          </Text>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    backgroundColor: colors.glassSurfaceStrong,
  },
  composerShell: {
    minHeight: 58,
    marginHorizontal: spacing.x3,
    marginVertical: spacing.x2,
    paddingHorizontal: spacing.x2,
    paddingVertical: 6,
    borderRadius: 22,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  inputWrap: {
    flex: 1,
  },
  hiddenInputWrap: {
    display: 'none',
  },
  input: {
    width: '100%',
    minHeight: 44,
    maxHeight: 108,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    paddingVertical: Platform.OS === 'ios' ? 11 : 9,
    backgroundColor: 'transparent',
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
  },
  iconButton: {
    width: 38,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerWaves: {
    transform: [{ rotate: '90deg' }],
    marginLeft: 1,
  },
  voiceButton: {
    width: 38,
    height: 44,
    borderRadius: radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceButtonArmed: {
    backgroundColor: colors.amberSoft,
  },
  voiceHoldAnimatedWrap: {
    flex: 1,
  },
  voiceHoldBar: {
    width: '100%',
    minHeight: 44,
    borderRadius: 18,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  voiceHoldBarActive: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  voiceHoldBarCancel: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  voiceHoldBarTranscribe: {
    backgroundColor: colors.sky,
    borderColor: colors.sky,
  },
  voiceHoldText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  voiceHoldTextActive: {
    color: colors.amberOn,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amber,
  },
  pressed: {
    opacity: 0.68,
  },
  animatedPanelShell: {
    overflow: 'hidden',
  },
  animatedPanelSlide: {
    flex: 1,
  },
  floatingTray: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 4,
    backgroundColor: colors.glassSurfaceStrong,
  },
  panel: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.glassBorder,
    backgroundColor: colors.glassSurfaceStrong,
  },
  hiddenPanel: {
    display: 'none',
  },
  emojiContent: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x3,
    paddingBottom: spacing.x6,
    gap: spacing.x4,
  },
  emojiSection: {
    gap: spacing.x2,
  },
  emojiSectionTitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  emojiChoice: {
    width: '12.5%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.small,
  },
  emojiText: {
    fontSize: 25,
    lineHeight: 31,
  },
  addPanel: {
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x4,
    justifyContent: 'space-evenly',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x3,
  },
  addRowSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    gap: spacing.x3,
    paddingHorizontal: spacing.x4,
  },
  addAction: {
    width: '30%',
    minHeight: 82,
    borderRadius: 20,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: spacing.x2,
  },
  addIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amberSoft,
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.24)',
  },
  addLabel: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  recordingArea: {
    minHeight: 228,
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x5,
    paddingBottom: spacing.x4,
    justifyContent: 'flex-end',
    gap: spacing.x3,
    overflow: 'hidden',
  },
  recordingBubble: {
    alignSelf: 'center',
    minWidth: 250,
    minHeight: 74,
    borderRadius: 24,
    paddingHorizontal: spacing.x5,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.amber,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x4,
  },
  recordingBubbleCancel: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  recordingBubbleTranscribe: {
    backgroundColor: colors.sky,
    borderColor: colors.sky,
  },
  waveform: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
    backgroundColor: colors.amberBright,
  },
  recordingDuration: {
    minWidth: 42,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'right',
  },
  recordingHint: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  recordingTargets: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.x3,
  },
  recordingTarget: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.large,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
  },
  targetCancelActive: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  targetTranscribeActive: {
    backgroundColor: colors.sky,
    borderColor: colors.sky,
  },
  targetText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  targetTextActive: {
    color: colors.white,
  },
});
