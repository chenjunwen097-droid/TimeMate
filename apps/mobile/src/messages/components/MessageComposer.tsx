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
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  assignSharedValue,
  K1_PANEL_TIMING_CONFIG,
  scheduleAfterTransition,
} from '@/components/keyboardSync';
import {
  computeComposerPanelTargetHeight,
  type ComposerEvent,
  type ComposerPanelMode,
  type ComposerState,
  getVisiblePanelSlot,
  INITIAL_COMPOSER_STATE,
  reduceComposerState,
} from '@/messages/composerStateMachine';
import { emojiCategories } from '@/messages/emojiPalette';
import { colors, fonts, radius, spacing } from '@/theme';

type VoiceZone = 'send' | 'cancel' | 'transcribe';

export interface ComposerTrayState {
  state: ComposerState;
  emojiMounted: boolean;
}

const COMPOSER_ANIMATION_MS = 250;
const COMPOSER_EASING = Easing.out(Easing.cubic);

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
  externalImeHeight?: SharedValue<number>;
  externalImeProgress?: SharedValue<number>;
  focusSignal?: number;
  dismissSignal?: number;
  onModeChange?: (mode: ComposerPanelMode) => void;
  hideInlinePanel?: boolean;
  externalPanelOffset?: SharedValue<number>;
  onTrayStateChange?: (tray: ComposerTrayState) => void;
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
  externalImeHeight,
  externalImeProgress,
  focusSignal = 0,
  dismissSignal = 0,
  onModeChange,
  hideInlinePanel = false,
  externalPanelOffset,
  onTrayStateChange,
  onEmojiInsertReady,
  onClosePanelReady,
}: MessageComposerProps) {
  const hasContent = value.trim().length > 0;
  const [composerState, setComposerState] = useState<ComposerState>(
    INITIAL_COMPOSER_STATE,
  );
  const [emojiMounted, setEmojiMounted] = useState(false);
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [voiceZone, setVoiceZone] = useState<VoiceZone>('send');
  const [emojiSelection, setEmojiSelection] = useState<{
    value: string;
    range: TextSelection;
  } | null>(null);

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
  const composerStateRef = useRef<ComposerState>(INITIAL_COMPOSER_STATE);
  const panelHeightRef = useRef(panelHeight);
  const pendingFocusRef = useRef(false);
  const prevDismissSignalRef = useRef(dismissSignal);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef(false);
  const voiceZoneRef = useRef<VoiceZone>('send');
  const lastGestureRef = useRef<{ dx: number; dy: number; pageX?: number }>({
    dx: 0,
    dy: 0,
  });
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
  const onVoiceStartRef = useRef(onVoiceStart);
  const onVoiceReleaseRef = useRef(onVoiceRelease);
  const onVoiceCancelRef = useRef(onVoiceCancel);
  const onVoiceTranscribeRef = useRef(onVoiceTranscribe);
  const onModeChangeRef = useRef(onModeChange);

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
    onVoiceStartRef.current = onVoiceStart;
    onVoiceReleaseRef.current = onVoiceRelease;
    onVoiceCancelRef.current = onVoiceCancel;
    onVoiceTranscribeRef.current = onVoiceTranscribe;
    onModeChangeRef.current = onModeChange;
  }, [
    onChangeText,
    onModeChange,
    onVoiceCancel,
    onVoiceRelease,
    onVoiceStart,
    onVoiceTranscribe,
  ]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  const requestInputFocus = useCallback(() => {
    if (process.env.JEST_WORKER_ID) {
      inputRef.current?.focus();
      return;
    }
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  const dispatchComposer = useCallback(
    (event: ComposerEvent) => {
      const prev = composerStateRef.current;
      const { state: next, effect } = reduceComposerState(prev, event);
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

      // Lock bottom placeholder height synchronously before dismissing/focusing keyboard.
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

  const dispatchComposerRef = useRef(dispatchComposer);
  useEffect(() => {
    dispatchComposerRef.current = dispatchComposer;
  }, [dispatchComposer]);

  const handleDeferredKeyboardShow = useCallback(() => {
    dispatchComposerRef.current({ type: 'KEYBOARD_SHOW' });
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
          dispatchComposer({ type: 'KEYBOARD_SHOW' });
        } else {
          assignSharedValue(releaseTargetHeight, target);
          assignSharedValue(awaitingImeRelease, 1);
        }
        return;
      }
      dispatchComposer({ type: 'KEYBOARD_SHOW' });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      dispatchComposer({ type: 'KEYBOARD_HIDE' });
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [
    awaitingImeRelease,
    dispatchComposer,
    externalImeHeight,
    imeHeight,
    imeProgress,
    releaseTargetHeight,
  ]);

  useEffect(() => {
    if (dismissSignal !== prevDismissSignalRef.current) {
      prevDismissSignalRef.current = dismissSignal;
      if (dismissSignal > 0) {
        dispatchComposer({ type: 'DISMISS_ALL' });
      }
    }
  }, [dispatchComposer, dismissSignal]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    [],
  );

  const targetPanelHeight = computeComposerPanelTargetHeight(
    composerState,
    panelHeight,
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
    dispatchComposer({ type: 'CLOSE_PANEL_ONLY' });
  }, [dispatchComposer]);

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
      dispatchComposer({ type: 'DISMISS_ALL' });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const showVoiceBar = composerState.mode === 'voice' && !hasContent;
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
      dispatchComposer({ type: 'REQUEST_FOCUS' });
    });
    return () => cancelAnimationFrame(frame);
  }, [dispatchComposer, focusSignal]);

  return (
    <View style={styles.root}>
      {Platform.OS !== 'web' &&
      !process.env.JEST_WORKER_ID &&
      externalImeHeight ? (
        <ImeReleaseWatcher
          imeHeight={externalImeHeight}
          imeProgress={imeProgress}
          panelOffset={panelOffset}
          awaitingImeRelease={awaitingImeRelease}
          releaseTargetHeight={releaseTargetHeight}
          onRelease={handleDeferredKeyboardShow}
        />
      ) : null}
      {recording || voiceArmed ? (
        <VoiceRecordingOverlay
          active={recording}
          durationMs={recordingDurationMs}
          metering={recordingMetering}
          zone={voiceZone}
        />
      ) : null}

      <View style={styles.composerShell}>
        {uploading && !recording && !voiceArmed && !showVoiceBar ? (
          <View
            testID="composer-uploading-indicator"
            accessibilityLabel="正在处理"
            style={styles.iconButton}
          >
            <ActivityIndicator color={colors.ink} size="small" />
          </View>
        ) : showVoiceBar ? (
          <CircleIconButton
            label="展开键盘"
            icon="keypad-outline"
            tint={colors.ink}
            onPress={() => dispatchComposer({ type: 'PRESS_VOICE_TOGGLE' })}
          />
        ) : (
          <CircleIconButton
            label="切换语音输入"
            icon="wifi"
            rotateWaves
            tint={colors.ink}
            onPress={() => dispatchComposer({ type: 'PRESS_VOICE_TOGGLE' })}
          />
        )}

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
            showSoftInputOnFocus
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
              if (composerStateRef.current.mode !== 'keyboard') {
                dispatchComposer({ type: 'PRESS_INPUT' });
              }
            }}
            onFocus={() => {
              if (composerStateRef.current.mode !== 'keyboard') {
                dispatchComposer({ type: 'PRESS_INPUT' });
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
                      outputRange: [-24, 0],
                    }),
                  },
                  {
                    scaleX: voiceRevealAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.94, 1],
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
        ) : null}

        {composerState.mode === 'emoji' ? (
          <CircleIconButton
            label="关闭表情"
            icon="keypad-outline"
            tint={colors.ink}
            onPress={() => dispatchComposer({ type: 'PRESS_EMOJI_TOGGLE' })}
          />
        ) : (
          <ComposerIcon
            label="打开表情"
            icon="happy-outline"
            tint={colors.ink}
            onPress={() => dispatchComposer({ type: 'PRESS_EMOJI_TOGGLE' })}
          />
        )}

        {hasContent && !showVoiceBar ? (
          <Pressable
            accessibilityLabel="发送消息"
            accessibilityRole="button"
            hitSlop={4}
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
              <Ionicons name="paper-plane" size={20} color={colors.amberOn} />
            )}
          </Pressable>
        ) : (
          <ComposerIcon
            label="更多操作"
            icon="add-circle-outline"
            tint={colors.ink}
            onPress={() => dispatchComposer({ type: 'PRESS_TOOLBAR_TOGGLE' })}
          />
        )}
      </View>

      {!hideInlinePanel && (visibleSlot !== null || emojiMounted) ? (
        <Reanimated.View
          style={[
            styles.animatedPanelShell,
            inlineShellStyle,
            visibleSlot === null && styles.hiddenPanel,
          ]}
        >
          <ComposerPanelTray
            composerState={composerState}
            emojiMounted={emojiMounted}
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
  composerState: ComposerState;
  emojiMounted: boolean;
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
  composerState,
  emojiMounted,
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
  const visibleSlot = getVisiblePanelSlot(composerState);
  const trayHeight = computeComposerPanelTargetHeight(composerState, panelHeight);
  const contentOpacity = useSharedValue(1);
  const contentTranslateY = useSharedValue(0);
  const prevSlotRef = useRef(visibleSlot);

  useEffect(() => {
    const prev = prevSlotRef.current;
    prevSlotRef.current = visibleSlot;
    if (
      !process.env.JEST_WORKER_ID &&
      prev !== null &&
      visibleSlot !== null &&
      prev !== visibleSlot
    ) {
      assignSharedValue(contentOpacity, 0.35);
      assignSharedValue(contentTranslateY, 8);
      assignSharedValue(
        contentOpacity,
        withTiming(1, { duration: 180, easing: K1_PANEL_TIMING_CONFIG.easing }),
      );
      assignSharedValue(
        contentTranslateY,
        withTiming(0, { duration: 180, easing: K1_PANEL_TIMING_CONFIG.easing }),
      );
    }
  }, [contentOpacity, contentTranslateY, visibleSlot]);

  const contentCrossfadeStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [{ translateY: contentTranslateY.value }],
  }));

  const floatingAnimatedStyle = useAnimatedStyle(() => {
    if (!floating) return {};
    if (composerState.instantSwap && visibleSlot !== null) {
      return { transform: [{ translateY: 0 }] };
    }
    const baseHeight = trayHeight > 0 ? trayHeight : panelHeight;
    const delta = baseHeight - panelOffset.value;
    return {
      transform: [{ translateY: delta > 0 ? delta : 0 }],
    };
  }, [composerState.instantSwap, floating, panelHeight, trayHeight, visibleSlot]);

  if (visibleSlot === null && !emojiMounted) {
    return null;
  }

  const isVisible = visibleSlot !== null;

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
            visible={visibleSlot === 'emoji'}
            panelHeight={panelHeight}
            onSelect={onSelectEmoji}
          />
        ) : null}

        {visibleSlot === 'toolbar' ? (
          <View
            accessibilityLabel="更多操作面板"
            style={[
              styles.panel,
              styles.addPanel,
              { height: panelHeight },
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

function ImeReleaseWatcher({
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

function CircleIconButton({
  label,
  icon,
  rotateWaves = false,
  tint = colors.ink,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  rotateWaves?: boolean;
  tint?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      activeOpacity={0.65}
      hitSlop={4}
      onPress={onPress}
      style={styles.iconButton}
    >
      <View style={[styles.circleIconFrame, { borderColor: tint }]}>
        <Ionicons
          name={icon}
          size={16}
          color={tint}
          style={rotateWaves ? styles.speakerWaves : undefined}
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
      hitSlop={4}
      onPress={onPress}
      style={styles.iconButton}
    >
      <Ionicons name={icon} size={30} color={tint} />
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
    gap: 6,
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
    paddingHorizontal: spacing.x2,
    paddingVertical: Platform.OS === 'ios' ? 11 : 9,
    backgroundColor: 'transparent',
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleIconFrame: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerWaves: {
    transform: [{ rotate: '90deg' }],
    marginLeft: 1,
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
    width: 44,
    height: 42,
    marginBottom: 1,
    borderRadius: 15,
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
