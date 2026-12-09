import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  type GestureResponderEvent,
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
} from '@/components/keyboardSync';
import {
  type ComposerCapabilities,
  computeComposerPanelTargetHeight,
  type ComposerPanelMode,
  type ComposerState,
  getVisiblePanelSlot,
} from '@/messages/composerStateMachine';
import { emojiCategories } from '@/messages/emojiPalette';
import {
  type ComposerTrayState,
  ImeReleaseWatcher,
  useComposerController,
} from '@/messages/useComposerController';
import { fonts, radius, spacing, ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

export type { ComposerTrayState };

type VoiceZone = 'send' | 'cancel' | 'transcribe';
type VoiceGestureMode = 'three_zone' | 'two_zone';

export const COMPOSER_BAR_HEIGHT = 44;

interface MessageComposerProps {
  value: string;
  onChangeText: (value: string) => void;
  onSend: () => void;
  onVoiceStart?: () => Promise<boolean>;
  onVoiceRelease?: () => void;
  onVoiceCancel?: () => void;
  onVoiceTranscribe?: () => void;
  onAlbum?: () => void;
  onCamera?: () => void;
  onFile?: () => void;
  onStatus?: () => void;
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
  capabilities?: ComposerCapabilities;
  voiceGestureMode?: VoiceGestureMode;
  placeholder?: string;
  inputAccessibilityLabel?: string;
  sendAccessibilityLabel?: string;
  voiceHoldAccessibilityLabel?: string;
  voiceHoldPrompt?: string;
  voiceReleaseHint?: string;
  sendDisabled?: boolean;
  renderPrimaryAction?: (ctx: {
    hasContent: boolean;
    uploading: boolean;
    disabled: boolean;
    onSend: () => void;
  }) => ReactNode;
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

function eventPageY(event: GestureResponderEvent): number | undefined {
  const { pageY, touches } = event.nativeEvent;
  const touchY = touches?.[0]?.pageY;
  if (typeof touchY === 'number' && Number.isFinite(touchY)) return touchY;
  if (typeof pageY === 'number' && Number.isFinite(pageY)) {
    return pageY;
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

export function resolveTwoZoneVoice(dy: number): VoiceZone {
  return dy <= -60 ? 'cancel' : 'send';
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
  capabilities,
  voiceGestureMode = 'three_zone',
  placeholder = '发消息',
  inputAccessibilityLabel = '消息输入框',
  sendAccessibilityLabel = '发送消息',
  voiceHoldAccessibilityLabel = '按住说话',
  voiceHoldPrompt = '按住 说话',
  voiceReleaseHint,
  sendDisabled = false,
  renderPrimaryAction,
}: MessageComposerProps) {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  const voiceEnabled = capabilities?.voice ?? true;
  const emojiEnabled = capabilities?.emoji ?? true;
  const toolbarEnabled = capabilities?.toolbar ?? true;

  const {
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
    watcherProps,
  } = useComposerController({
    value,
    onChangeText,
    capabilities,
    panelHeight,
    externalImeHeight,
    externalImeProgress,
    externalPanelOffset,
    focusSignal,
    dismissSignal,
    onModeChange,
    onTrayStateChange,
    onEmojiInsertReady,
    onClosePanelReady,
  });

  const [voiceArmed, setVoiceArmed] = useState(false);
  const [voiceZone, setVoiceZone] = useState<VoiceZone>('send');

  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef(false);
  const voiceZoneRef = useRef<VoiceZone>('send');
  const startYRef = useRef<number | undefined>(undefined);
  const lastGestureRef = useRef<{ dx: number; dy: number; pageX?: number }>({
    dx: 0,
    dy: 0,
  });
  const voiceGestureModeRef = useRef<VoiceGestureMode>(voiceGestureMode);
  const onVoiceStartRef = useRef(onVoiceStart);
  const onVoiceReleaseRef = useRef(onVoiceRelease);
  const onVoiceCancelRef = useRef(onVoiceCancel);
  const onVoiceTranscribeRef = useRef(onVoiceTranscribe);

  useEffect(() => {
    voiceGestureModeRef.current = voiceGestureMode;
  }, [voiceGestureMode]);

  useEffect(() => {
    onVoiceStartRef.current = onVoiceStart;
    onVoiceReleaseRef.current = onVoiceRelease;
    onVoiceCancelRef.current = onVoiceCancel;
    onVoiceTranscribeRef.current = onVoiceTranscribe;
  }, [onVoiceCancel, onVoiceRelease, onVoiceStart, onVoiceTranscribe]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    [],
  );

  const inlineShellStyle = useAnimatedStyle(() => ({
    height: panelOffset.value,
  }));

  const resolveCurrentZone = useCallback(
    (dx: number, dy: number, pageX?: number): VoiceZone => {
      if (voiceGestureModeRef.current === 'two_zone') {
        return resolveTwoZoneVoice(dy);
      }
      const screenWidth = Dimensions.get('window').width;
      return resolveVoiceZone(dx, dy, pageX, screenWidth);
    },
    [],
  );

  const finishVoiceGesture = useCallback(
    (zone: VoiceZone) => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      setVoiceArmed(false);
      setVoiceZone('send');
      voiceZoneRef.current = 'send';
      if (zone === 'cancel') onVoiceCancelRef.current?.();
      else if (zone === 'transcribe') {
        dispatch({ type: 'DISMISS_ALL' });
        onVoiceTranscribeRef.current?.();
      } else onVoiceReleaseRef.current?.();
    },
    [dispatch],
  );

  const cancelVoiceGesture = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setVoiceArmed(false);
    setVoiceZone('send');
    if (recordingRef.current) {
      recordingRef.current = false;
      onVoiceCancelRef.current?.();
    }
    voiceZoneRef.current = 'send';
  }, []);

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
          startYRef.current = eventPageY(event);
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
              const nextZone = resolveCurrentZone(
                lastGestureRef.current.dx,
                lastGestureRef.current.dy,
                lastGestureRef.current.pageX,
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
          const pageY = eventPageY(event);
          const effectiveDy =
            gesture.dy !== 0
              ? gesture.dy
              : typeof pageY === 'number' && typeof startYRef.current === 'number'
                ? pageY - startYRef.current
                : gesture.dy;
          lastGestureRef.current = { dx: gesture.dx, dy: effectiveDy, pageX };
          if (!recordingRef.current) return;
          const nextZone = resolveCurrentZone(gesture.dx, effectiveDy, pageX);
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
    [cancelVoiceGesture, finishVoiceGesture, resolveCurrentZone],
  );

  const primaryDisabled = uploading || !hasContent || sendDisabled;
  const showRightPrimarySlot =
    !showVoiceBar && (hasContent || !toolbarEnabled || Boolean(renderPrimaryAction));

  return (
    <View style={styles.root}>
      {watcherProps ? <ImeReleaseWatcher {...watcherProps} /> : null}
      {recording || voiceArmed ? (
        <VoiceRecordingOverlay
          active={recording}
          durationMs={recordingDurationMs}
          metering={recordingMetering}
          zone={voiceZone}
          gestureMode={voiceGestureMode}
          releaseHint={voiceReleaseHint}
        />
      ) : null}

      <View style={styles.composerShell}>
        {voiceEnabled ? (
          uploading && !recording && !voiceArmed && !showVoiceBar ? (
            <View
              testID="composer-uploading-indicator"
              accessibilityLabel="正在处理"
              style={styles.iconButton}
            >
              <ActivityIndicator color={themeColors.ink} size="small" />
            </View>
          ) : showVoiceBar ? (
            <CircleIconButton
              label="展开键盘"
              icon="keypad-outline"
              tint={themeColors.ink}
              onPress={() => dispatch({ type: 'PRESS_VOICE_TOGGLE' })}
            />
          ) : (
            <CircleIconButton
              label="切换语音输入"
              icon="wifi"
              rotateWaves
              tint={themeColors.ink}
              onPress={() => dispatch({ type: 'PRESS_VOICE_TOGGLE' })}
            />
          )
        ) : null}

        <View style={[styles.inputWrap, showVoiceBar && styles.hiddenInputWrap]}>
          <TextInput
            ref={(node) => {
              inputRef.current = node as unknown as {
                focus: () => void;
                blur?: () => void;
                isFocused?: () => boolean;
              } | null;
            }}
            accessibilityLabel={inputAccessibilityLabel}
            editable={!showVoiceBar}
            showSoftInputOnFocus
            caretHidden={false}
            multiline
            value={value}
            selection={selection}
            onChangeText={handleTextChange}
            onPressIn={handleInputPressIn}
            onFocus={handleInputFocus}
            onSelectionChange={handleSelectionChange}
            placeholder={placeholder}
            placeholderTextColor={theme.text.muted}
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
              accessibilityLabel={voiceHoldAccessibilityLabel}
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
                  color={themeColors.amberAccentText}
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
                  color={voiceArmed || recording ? themeColors.amberOn : themeColors.amberAccentText}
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
                      : voiceReleaseHint ?? '松开 结束'
                  : voiceArmed
                    ? '准备录音…'
                    : uploading
                      ? '正在处理…'
                      : voiceHoldPrompt}
              </Text>
            </View>
          </Animated.View>
        ) : null}

        {emojiEnabled ? (
          composerState.mode === 'emoji' ? (
            <CircleIconButton
              label="关闭表情"
              icon="keypad-outline"
              tint={themeColors.ink}
              onPress={() => dispatch({ type: 'PRESS_EMOJI_TOGGLE' })}
            />
          ) : (
            <ComposerIcon
              label="打开表情"
              icon="happy-outline"
              tint={themeColors.ink}
              onPress={() => dispatch({ type: 'PRESS_EMOJI_TOGGLE' })}
            />
          )
        ) : null}

        {showRightPrimarySlot ? (
          renderPrimaryAction ? (
            renderPrimaryAction({
              hasContent,
              uploading,
              disabled: primaryDisabled,
              onSend,
            })
          ) : (
            <Pressable
              accessibilityLabel={sendAccessibilityLabel}
              accessibilityRole="button"
              hitSlop={4}
              disabled={primaryDisabled}
              onPress={onSend}
              style={({ pressed }) => [
                styles.sendButton,
                primaryDisabled && styles.sendButtonDisabled,
                pressed && !primaryDisabled && styles.pressed,
              ]}
            >
              {/* P5：主 CTA 琥珀金渐变，无外发光投影 */}
              <LinearGradient
                colors={theme.accent.cta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              {uploading ? (
                <ActivityIndicator color={theme.text.onCta} size="small" />
              ) : (
                <Ionicons name="paper-plane" size={20} color={theme.text.onCta} />
              )}
            </Pressable>
          )
        ) : toolbarEnabled ? (
          <ComposerIcon
            label="更多操作"
            icon="add-circle-outline"
            tint={themeColors.ink}
            onPress={() => dispatch({ type: 'PRESS_TOOLBAR_TOGGLE' })}
          />
        ) : null}
      </View>

      {!hideInlinePanel &&
      (emojiEnabled || toolbarEnabled) &&
      (visibleSlot !== null || emojiMounted) ? (
        <Reanimated.View
          style={[
            styles.animatedPanelShell,
            inlineShellStyle,
            visibleSlot === null && styles.hiddenPanel,
          ]}
        >
          <ComposerPanelTray
            composerState={composerState}
            emojiMounted={emojiMounted && emojiEnabled}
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
  onAlbum?: () => void;
  onCamera?: () => void;
  onFile?: () => void;
  onStatus?: () => void;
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

  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );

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
                    item.action?.();
                  }}
                  style={styles.addAction}
                >
                  <View style={styles.addIcon}>
                    <Ionicons
                      name={item.icon}
                      size={22}
                      color={themeColors.amberAccentText}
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
                  action: onBilateral,
                },
              ].map((item) => (
                <TouchableOpacity
                  key={item.label}
                  accessibilityLabel={item.label}
                  accessibilityRole="button"
                  activeOpacity={0.7}
                  onPress={() => {
                    onClosePanel();
                    item.action?.();
                  }}
                  style={styles.addAction}
                >
                  <View style={styles.addIcon}>
                    <Ionicons
                      name={item.icon}
                      size={22}
                      color={themeColors.amberAccentText}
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
      style={staticStyles.emojiChoice}
    >
      <Text style={staticStyles.emojiText}>{emoji}</Text>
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
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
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

function CircleIconButton({
  label,
  icon,
  rotateWaves = false,
  tint,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  rotateWaves?: boolean;
  tint?: string;
  onPress: () => void;
}) {
  const { colors: themeColors } = useTheme();
  const effectiveTint = tint ?? themeColors.ink;
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      activeOpacity={0.65}
      hitSlop={4}
      onPress={onPress}
      style={staticStyles.iconButton}
    >
      <View style={[staticStyles.circleIconFrame, { borderColor: effectiveTint }]}>
        <Ionicons
          name={icon}
          size={16}
          color={effectiveTint}
          style={rotateWaves ? staticStyles.speakerWaves : undefined}
        />
      </View>
    </TouchableOpacity>
  );
}

function ComposerIcon({
  label,
  icon,
  tint,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint?: string;
  onPress: () => void;
}) {
  const { colors: themeColors } = useTheme();
  const effectiveTint = tint ?? themeColors.ink;
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      activeOpacity={0.65}
      hitSlop={4}
      onPress={onPress}
      style={staticStyles.iconButton}
    >
      <Ionicons name={icon} size={30} color={effectiveTint} />
    </TouchableOpacity>
  );
}

const VoiceRecordingOverlay = memo(function VoiceRecordingOverlay({
  active,
  durationMs,
  metering,
  zone,
  gestureMode = 'three_zone',
  releaseHint,
}: {
  active: boolean;
  durationMs: number;
  metering: number;
  zone: VoiceZone;
  gestureMode?: VoiceGestureMode;
  releaseHint?: string;
}) {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  const durationSeconds = Math.max(0, Math.round(durationMs / 1000));
  const normalizedLevel = Math.max(0.08, Math.min(1, (metering + 60) / 60));
  const gradientColors: readonly [string, string, string] =
    zone === 'cancel'
      ? ['rgba(224,122,122,0)', 'rgba(224,122,122,0.24)', 'rgba(163,66,85,0.92)']
      : zone === 'transcribe'
        ? ['rgba(124,147,176,0)', 'rgba(124,147,176,0.24)', 'rgba(72,96,128,0.92)']
        : ['rgba(221,161,94,0)', 'rgba(221,161,94,0.22)', 'rgba(148,96,46,0.92)'];

  const activeHint =
    zone === 'cancel'
      ? '松开取消'
      : zone === 'transcribe'
        ? '松开转文字'
        : gestureMode === 'two_zone'
          ? releaseHint ?? '松手发送，上移取消'
          : releaseHint ?? '松手发送';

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
        {active ? activeHint : '继续按住录音'}
      </Text>
      {gestureMode === 'two_zone' ? (
        <View style={styles.recordingTargets}>
          <View
            accessibilityLabel="上滑取消区"
            style={[styles.recordingTarget, zone === 'cancel' && styles.targetCancelActive]}
          >
            <Ionicons
              name="close"
              size={18}
              color={zone === 'cancel' ? themeColors.white : themeColors.ink}
            />
            <Text
              style={[
                styles.targetText,
                zone === 'cancel' && styles.targetTextActive,
              ]}
            >
              上滑取消录音
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.recordingTargets}>
          <View
            accessibilityLabel="左半屏取消区"
            style={[styles.recordingTarget, zone === 'cancel' && styles.targetCancelActive]}
          >
            <Ionicons
              name="close"
              size={18}
              color={zone === 'cancel' ? themeColors.white : themeColors.ink}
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
              color={zone === 'transcribe' ? themeColors.white : themeColors.ink}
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
      )}
    </View>
  );
});

const staticStyles = StyleSheet.create({
  iconButton: {
    width: COMPOSER_BAR_HEIGHT,
    height: COMPOSER_BAR_HEIGHT,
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
});

function createStyles(themeColors: ThemeColors, theme: TimeMateTheme) {
  return StyleSheet.create({
  root: {
    // P5：根容器透明，不再自带 dock 底色。贴底融合底色 + 0.5px 分割线
    // 由各调用方的 dock 层提供：私聊页 composerLayer（P4 已做 88% 融合）、
    // 麦麦页 composerDock、MaMaiSheet 底部、双边沟通 composerDock。
    // 旧的 glassSurfaceStrong 会盖掉调用方的融合底色（P4 C 组已指出）。
    backgroundColor: 'transparent',
  },
  composerShell: {
    minHeight: 58,
    marginHorizontal: spacing.x3,
    marginVertical: spacing.x2,
    paddingHorizontal: spacing.x2,
    paddingVertical: 6,
    borderRadius: 22,
    // P5：输入框本体归 L1 静谧层，去掉顶部高光边。
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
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
    minHeight: COMPOSER_BAR_HEIGHT,
    maxHeight: 108,
    borderRadius: 18,
    paddingHorizontal: spacing.x2,
    paddingVertical: Platform.OS === 'ios' ? 11 : 9,
    backgroundColor: 'transparent',
    color: theme.text.primary,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
  },
  iconButton: staticStyles.iconButton,
  circleIconFrame: staticStyles.circleIconFrame,
  speakerWaves: staticStyles.speakerWaves,
  voiceHoldAnimatedWrap: {
    flex: 1,
  },
  voiceHoldBar: {
    width: '100%',
    minHeight: COMPOSER_BAR_HEIGHT,
    borderRadius: 18,
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.warmBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  voiceHoldBarActive: {
    backgroundColor: themeColors.amber,
    borderColor: themeColors.amber,
  },
  voiceHoldBarCancel: {
    backgroundColor: themeColors.danger,
    borderColor: themeColors.danger,
  },
  voiceHoldBarTranscribe: {
    backgroundColor: themeColors.sky,
    borderColor: themeColors.sky,
  },
  voiceHoldText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  voiceHoldTextActive: {
    color: themeColors.amberOn,
  },
  sendButton: {
    width: COMPOSER_BAR_HEIGHT,
    height: COMPOSER_BAR_HEIGHT,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // P5：底色由内层 LinearGradient（theme.accent.cta）提供，无外发光投影。
  },
  sendButtonDisabled: {
    opacity: 0.45,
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
    backgroundColor: themeColors.glassSurfaceStrong,
  },
  panel: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: themeColors.glassBorder,
    backgroundColor: themeColors.glassSurfaceStrong,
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
    color: themeColors.inkSoft,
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
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    borderTopColor: themeColors.glassHighlight,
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
    backgroundColor: themeColors.amberSoft,
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.24)',
  },
  addLabel: {
    color: themeColors.ink,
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
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.amber,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x4,
  },
  recordingBubbleCancel: {
    backgroundColor: themeColors.danger,
    borderColor: themeColors.danger,
  },
  recordingBubbleTranscribe: {
    backgroundColor: themeColors.sky,
    borderColor: themeColors.sky,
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
    backgroundColor: themeColors.amberAccentText,
  },
  recordingDuration: {
    minWidth: 42,
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'right',
  },
  recordingHint: {
    color: themeColors.ink,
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
    backgroundColor: themeColors.surfaceRaised,
    borderWidth: 1,
    borderColor: themeColors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
  },
  targetCancelActive: {
    backgroundColor: themeColors.danger,
    borderColor: themeColors.danger,
  },
  targetTranscribeActive: {
    backgroundColor: themeColors.sky,
    borderColor: themeColors.sky,
  },
  targetText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  targetTextActive: {
    color: themeColors.white,
  },
  });
}
