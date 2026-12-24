import { useEffect, useMemo, useReducer, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Flashlight, Sun } from 'lucide-react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, FeColorMatrix, Filter, Image as SvgImage } from 'react-native-svg';

import {
  DARKROOM_SNAP_LIFT_Y,
  DARKROOM_TOGGLE_LIFT_Y,
  clampDarkroomLiftY,
  darkroomRevealForLift,
  isHeldToWarmLight,
  shouldSnapToWarmLight,
} from '../room/darkroomReveal';
import { FILM_NEGATIVE_MATRIX } from '../room/filmNegative';
import {
  POLAROID_NOTE_MAX_CHARS,
  ROOM_PHOTO_WALL_LIMIT,
  type PlanPhotoWallAddInput,
  type RoomPrintDto,
} from '../state/room';
import {
  createDarkroomSession,
  darkroomMemoryChoices,
  reduceDarkroomSession,
} from '../state/darkroomSession';
import { useCommonMemories, useStatusCards } from '../providers';
import type { AddDarkroomPrintResult } from '../providers/RoomProvider';
import { useThemeTokens } from '../theme';
import { PrimaryButton, SecondaryButton } from './Buttons';
import { GlassSurface } from './GlassSurface';

// Reanimated Animated.View JSX types recurse infinitely against this RN
// version (same workaround as ConflictFloatingOverlay).
const AnimatedStageView = (Animated as unknown as {
  createAnimatedComponent: (component: unknown) => unknown;
}).createAnimatedComponent(View) as ComponentType<{
  style?: unknown;
  children?: ReactNode;
  pointerEvents?: 'none' | 'auto' | 'box-none' | 'box-only';
}>;

const SPROCKETS = [0, 1, 2, 3, 4, 5, 6];

/**
 * True film negative rendered on-device: one feColorMatrix inverts the
 * photo and applies the warm C-41 channel scaling. No upload, no server
 * round-trip, works for album and memory photos alike.
 */
function FilmNegativePhoto({ uri }: { uri: string }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 75" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <Filter id="filmNegative" x="0" y="0" width="100%" height="100%">
          <FeColorMatrix type="matrix" values={FILM_NEGATIVE_MATRIX} />
        </Filter>
      </Defs>
      <SvgImage
        href={{ uri }}
        x={0}
        y={0}
        width={100}
        height={75}
        preserveAspectRatio="xMidYMid slice"
        filter="url(#filmNegative)"
      />
    </Svg>
  );
}

/**
 * Common-memory thumbnail with three states. Signed photo URLs expire
 * in ~120s, so the first load error re-signs once through the status
 * card channel; a second failure (or a failed re-sign) shows the
 * broken state and disables the row instead of a silent blank.
 */
function MemoryChoiceThumb({
  uri,
  placeholderColor,
  brokenTextColor,
  onErrorOnce,
  onFailed,
  onLoaded,
}: {
  uri: string;
  placeholderColor: string;
  brokenTextColor: string;
  onErrorOnce: () => Promise<boolean>;
  onFailed: () => void;
  onLoaded: () => void;
}) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading');
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  return (
    <View style={[styles.choiceThumb, { backgroundColor: placeholderColor }]}>
      {state !== 'failed' ? (
        <Image
          source={{ uri }}
          style={styles.choiceThumbImage}
          resizeMode="cover"
          onLoad={() => {
            setState('ok');
            onLoaded();
          }}
          onError={() => {
            void onErrorOnce().then((resigned) => {
              // A stale error from an unmounted thumb (uri already
              // replaced by a refresh) must not poison the new image.
              if (!mountedRef.current) return;
              if (!resigned) {
                setState('failed');
                onFailed();
              }
              // Re-signed: parent re-renders with a fresh uri (key change
              // remounts this thumb back to the loading state).
            });
          }}
        />
      ) : (
        <Text style={[styles.choiceThumbBroken, { color: brokenTextColor }]}>照片暂时读不到</Text>
      )}
    </View>
  );
}

export interface DarkroomPrintSheetProps {
  visible: boolean;
  prints: readonly RoomPrintDto[];
  onClose: () => void;
  onSubmit: (
    input: Omit<PlanPhotoWallAddInput, 'authorId' | 'id'>,
  ) => Promise<AddDarkroomPrintResult>;
  onRemoveSlot: (slotIndex: number) => Promise<boolean>;
}

export function DarkroomPrintSheet({
  visible,
  prints,
  onClose,
  onSubmit,
  onRemoveSlot,
}: DarkroomPrintSheetProps) {
  const tokens = useThemeTokens();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { items: memoryItems } = useCommonMemories();
  const { refreshCardPhotoUrl } = useStatusCards();
  const [thumbFailed, setThumbFailed] = useState<Record<string, boolean>>({});
  const resignAttemptedRef = useRef<Set<string>>(new Set());

  const [session, dispatch] = useReducer(reduceDarkroomSession, undefined, createDarkroomSession);
  const [fullWallChoice, setFullWallChoice] = useState<RoomPrintDto[] | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const {
    sourceType,
    selectedSourceId,
    photoUrl,
    rawDims,
    note,
    errorHint,
    statusMessage,
    developing,
    heldToLight,
  } = session;

  // Negative lift-to-warm-light stage: one reveal progress drives the
  // negative/positive crossfade, frame lift and lamp halo together.
  const reveal = useSharedValue(0);
  const liftY = useSharedValue(0);
  const developOpacity = useSharedValue(0);

  const resetFrameLight = () => {
    reveal.value = withTiming(0, { duration: 180 });
    liftY.value = withSpring(0, { damping: 18, stiffness: 180 });
  };

  // Closing is a true cancel: the whole draft resets and any in-flight
  // commit generation is invalidated, so a late callback can neither
  // submit nor close a freshly reopened sheet.
  const handleClose = () => {
    dispatch({ type: 'close' });
    setFullWallChoice(null);
    reveal.value = 0;
    liftY.value = 0;
    developOpacity.value = 0;
    onClose();
  };

  useEffect(() => {
    if (!visible) {
      dispatch({ type: 'close' });
      setFullWallChoice(null);
      // Thumbnail failure is per-open, never permanent: a transient
      // network/expiry failure must not disable the row forever.
      setThumbFailed({});
      resignAttemptedRef.current.clear();
      reveal.value = 0;
      liftY.value = 0;
      developOpacity.value = 0;
    }
  }, [visible, reveal, liftY, developOpacity]);

  const liftGesture = useMemo(
    () =>
      Gesture.Pan()
        .onUpdate((e) => {
          const clampedUp = clampDarkroomLiftY(e.translationY);
          liftY.value = clampedUp;
          const progress = darkroomRevealForLift(clampedUp);
          reveal.value = progress;
          runOnJS(dispatch)({ type: 'setHeldToLight', held: isHeldToWarmLight(progress) });
        })
        .onEnd(() => {
          if (shouldSnapToWarmLight(reveal.value)) {
            reveal.value = withTiming(1, { duration: 220 });
            liftY.value = withSpring(DARKROOM_SNAP_LIFT_Y, { damping: 16, stiffness: 160 });
            runOnJS(dispatch)({ type: 'setHeldToLight', held: true });
          } else {
            reveal.value = withTiming(0, { duration: 220 });
            liftY.value = withSpring(0, { damping: 16, stiffness: 180 });
            runOnJS(dispatch)({ type: 'setHeldToLight', held: false });
          }
        }),
    [liftY, reveal],
  );

  const toggleHoldToLight = () => {
    const next = !heldToLight;
    dispatch({ type: 'setHeldToLight', held: next });
    reveal.value = withTiming(next ? 1 : 0, {
      duration: 360,
      easing: Easing.out(Easing.cubic),
    });
    liftY.value = withSpring(next ? DARKROOM_TOGGLE_LIFT_Y : 0, {
      damping: 18,
      stiffness: 170,
    });
  };

  const liftedFrameStyle = useAnimatedStyle<ViewStyle>(() => ({
    transform: [
      { translateY: liftY.value },
      { scale: interpolate(reveal.value, [0, 1], [0.96, 1.03]) },
    ],
  }));
  const positiveLayerStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: reveal.value,
  }));
  const negativeLayerStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(reveal.value, [0, 1], [1, 0]),
  }));
  const lightHaloStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(reveal.value, [0, 1], [0.22, 0.88]),
    transform: [{ scale: interpolate(reveal.value, [0, 1], [0.85, 1.18]) }],
  }));
  // Safelight red only while developing; at rest the negative is clean.
  const safelightStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(developOpacity.value, [0, 0.5, 1], [0, 0.45, 0]),
  }));

  // Common memories currently carry the two live status cards (history
  // cards are a separate ticket); only entries with a photo can be
  // printed, and duplicates are marked.
  const memoryChoices = useMemo(
    () => darkroomMemoryChoices(memoryItems, prints),
    [memoryItems, prints],
  );

  if (!visible) return null;

  const handlePickPhoto = async () => {
    dispatch({ type: 'setError', message: null });
    try {
      // File uri only, like status cards/chat/avatar: a base64 data URL
      // round-trip through fetch().blob() is the prime suspect for the
      // device print failure and keeps a huge string in memory.
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.72,
      });
      if (!res.canceled && res.assets[0]) {
        const asset = res.assets[0];
        dispatch({
          type: 'selectUpload',
          photoUrl: asset.uri,
          width: asset.width || 1600,
          height: asset.height || 1200,
        });
        resetFrameLight();
      }
    } catch {
      dispatch({ type: 'setError', message: '暂时无法打开相册，请检查相册权限后重试' });
    }
  };

  const handleCommit = async (replaceSlotIndex?: number) => {
    if (sessionRef.current.developing) return;
    if (!photoUrl) {
      dispatch({
        type: 'setError',
        message:
          sourceType === 'upload'
            ? '请先从手机相册选择一张照片'
            : '请先选择一条带照片的共同回忆',
      });
      return;
    }
    dispatch({ type: 'beginCommit' });
    const generation = sessionRef.current.commitGeneration + 1;
    developOpacity.value = 0;
    developOpacity.value = withTiming(1, {
      duration: 1200,
      easing: Easing.inOut(Easing.quad),
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 950));
      // Cancelled (or reopened) during developing: never submit.
      if (sessionRef.current.commitGeneration !== generation) return;
      const result = await onSubmit({
        sourceType,
        sourceId: selectedSourceId,
        photoUrl,
        width: rawDims.width,
        height: rawDims.height,
        note,
        replaceSlotIndex,
      });
      if (sessionRef.current.commitGeneration !== generation) return;
      if (result.status === 'failed') {
        dispatch({ type: 'setError', message: result.message });
        dispatch({ type: 'setStatus', message: null });
        return;
      }
      if (result.status === 'full_requires_choice') {
        setFullWallChoice(result.existingPrints);
        dispatch({ type: 'setStatus', message: null });
        return;
      }
      setFullWallChoice(null);
      handleClose();
    } catch (err) {
      if (sessionRef.current.commitGeneration !== generation) return;
      dispatch({
        type: 'setError',
        message: err instanceof Error ? err.message : '冲印失败，请稍后重试',
      });
      dispatch({ type: 'setStatus', message: null });
    } finally {
      dispatch({ type: 'endCommit', generation });
      developOpacity.value = 0;
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={handleClose}>
      <Pressable
        style={[styles.backdrop, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}
        onPress={handleClose}
      >
        <Pressable style={styles.sheetWrap} onPress={() => {}}>
          <GlassSurface
            level="L2"
            opaque
            borderRadius={24}
            style={{ maxHeight: Math.round(windowHeight * 0.92) }}
            contentStyle={styles.content}
          >
            <KeyboardAwareScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetScrollContent}
              keyboardShouldPersistTaps="handled"
            >
            <View style={styles.header}>
              <Text style={[styles.title, { color: tokens.textPrimary }]}>暗房冲印</Text>
              <View style={[styles.meter, { backgroundColor: tokens.tabBarActiveBg }]}>
                <Text style={[styles.meterText, { color: tokens.textAccent }]}>
                  照片墙 {prints.length}/{ROOM_PHOTO_WALL_LIMIT}
                </Text>
              </View>
            </View>

            {fullWallChoice ? (
              <View style={styles.fullBox}>
                <Text style={[styles.fullTitle, { color: tokens.textAccent }]}>
                  照片墙已满 30 张
                </Text>
                <Text style={[styles.fullDesc, { color: tokens.textSecondary }]}>
                  请选择一张旧拍立得进行替换，或先取下一张。原共同回忆、状态卡和聊天里的照片不会删除。
                </Text>
                <ScrollView style={styles.fullList} contentContainerStyle={styles.fullListInner}>
                  {fullWallChoice.map((item) => (
                    <View
                      key={item.slotIndex}
                      style={[styles.fullRow, { borderColor: tokens.l1Border }]}
                    >
                      <View style={styles.fullMeta}>
                        <Text
                          numberOfLines={1}
                          style={[styles.fullNote, { color: tokens.textSecondary }]}
                        >
                          {item.note || '未写手记的拍立得'}
                        </Text>
                      </View>
                      <View style={styles.fullBtns}>
                        <SecondaryButton
                          compact
                          label="先取下"
                          onPress={() => {
                            void (async () => {
                              const ok = await onRemoveSlot(item.slotIndex);
                              if (ok) {
                                setFullWallChoice(null);
                                dispatch({
                                  type: 'setStatus',
                                  message: '已取下一张，现在可以冲印上墙了',
                                });
                              } else {
                                dispatch({
                                  type: 'setError',
                                  message: '取下失败，请检查网络后重试',
                                });
                              }
                            })();
                          }}
                        />
                        <PrimaryButton
                          compact
                          label="替换"
                          onPress={() => void handleCommit(item.slotIndex)}
                        />
                      </View>
                    </View>
                  ))}
                </ScrollView>
                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}
                <SecondaryButton
                  label="返回编辑"
                  onPress={() => setFullWallChoice(null)}
                />
              </View>
            ) : (
              <>
                <View style={styles.tabRow}>
                  {(
                    [
                      ['upload', '手机相册'],
                      ['memory', '共同回忆'],
                    ] as const
                  ).map(([key, label]) => {
                    const active = sourceType === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => {
                          dispatch({ type: 'switchTab', sourceType: key });
                          resetFrameLight();
                          if (key === 'memory') {
                            // Signed URLs expire in ~120s; refresh before
                            // the list renders with stale links. Clear
                            // prior thumbnail failures so recovery is
                            // possible on every entry to this tab.
                            setThumbFailed({});
                            resignAttemptedRef.current.clear();
                            for (const choice of memoryChoices) {
                              void refreshCardPhotoUrl(choice.sourceId);
                            }
                          }
                        }}
                        style={[
                          styles.tabChip,
                          {
                            borderColor: active ? tokens.textAccent : tokens.l1Border,
                            backgroundColor: active ? tokens.tabBarActiveBg : 'transparent',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.tabChipText,
                            { color: active ? tokens.textAccent : tokens.textSecondary },
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {sourceType === 'upload' ? (
                  <Pressable
                    onPress={handlePickPhoto}
                    style={[styles.pickerBox, { borderColor: tokens.l1Border }]}
                  >
                    <Text style={[styles.pickerTitle, { color: tokens.textPrimary }]}>
                      {photoUrl ? '已选定照片 · 点此更换' : '从手机相册选择一张照片'}
                    </Text>
                    <Text style={[styles.pickerHint, { color: tokens.textSecondary }]}>
                      冲印后会挂到你们共享的照片墙上
                    </Text>
                  </Pressable>
                ) : null}

                {sourceType === 'memory' ? (
                  <ScrollView style={styles.sourceList} contentContainerStyle={styles.sourceInner}>
                    {memoryChoices.length === 0 ? (
                      <Text style={[styles.emptyText, { color: tokens.textSecondary }]}>
                        共同回忆里还没有带照片的条目，可切换「手机相册」导入
                      </Text>
                    ) : (
                      memoryChoices.map((choice) => {
                        const active = selectedSourceId === choice.sourceId;
                        const unreadable = Boolean(thumbFailed[choice.sourceId]);
                        return (
                          <Pressable
                            key={choice.sourceId}
                            disabled={choice.alreadyOnWall || unreadable}
                            onPress={() => {
                              dispatch({
                                type: 'selectMemory',
                                sourceId: choice.sourceId,
                                photoUrl: choice.photoUrl,
                                suggestedNote: choice.body,
                              });
                              resetFrameLight();
                            }}
                            style={[
                              styles.choiceRow,
                              {
                                borderColor: active ? tokens.textAccent : tokens.l1Border,
                                backgroundColor: active ? tokens.tabBarActiveBg : 'transparent',
                                opacity: choice.alreadyOnWall || unreadable ? 0.45 : 1,
                              },
                            ]}
                          >
                            <MemoryChoiceThumb
                              key={choice.photoUrl}
                              uri={choice.photoUrl}
                              placeholderColor={tokens.tabBarActiveBg}
                              brokenTextColor={tokens.textSecondary}
                              onErrorOnce={async () => {
                                if (resignAttemptedRef.current.has(choice.sourceId)) {
                                  return false;
                                }
                                resignAttemptedRef.current.add(choice.sourceId);
                                const signedUrl = await refreshCardPhotoUrl(choice.sourceId);
                                // Only a changed url remounts the thumb;
                                // same-url "success" would leave it blank.
                                return Boolean(signedUrl && signedUrl !== choice.photoUrl);
                              }}
                              onLoaded={() =>
                                setThumbFailed((prev) => {
                                  if (!prev[choice.sourceId]) return prev;
                                  const next = { ...prev };
                                  delete next[choice.sourceId];
                                  return next;
                                })
                              }
                              onFailed={() =>
                                setThumbFailed((prev) => ({
                                  ...prev,
                                  [choice.sourceId]: true,
                                }))
                              }
                            />
                            <View style={styles.choiceMeta}>
                              <Text
                                numberOfLines={1}
                                style={[styles.choiceText, { color: tokens.textPrimary }]}
                              >
                                {choice.body || '带照片的共同回忆'}
                                {choice.alreadyOnWall ? ' · 已在照片墙上' : ''}
                              </Text>
                              <Text
                                numberOfLines={1}
                                style={[styles.choiceSubtitle, { color: tokens.textSecondary }]}
                              >
                                {unreadable ? '照片暂时读不到' : choice.subtitle}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })
                    )}
                  </ScrollView>
                ) : null}

                {photoUrl ? (
                  <View style={styles.lightStage}>
                    <AnimatedStageView style={[styles.warmLampBeam, lightHaloStyle]}>
                      <LinearGradient
                        colors={['rgba(244, 184, 106, 0.55)', 'rgba(244, 184, 106, 0)']}
                        style={StyleSheet.absoluteFill}
                      />
                    </AnimatedStageView>

                    <GestureDetector gesture={liftGesture}>
                      <AnimatedStageView style={[styles.filmFrameCard, liftedFrameStyle]}>
                        <View style={styles.sprocketRow}>
                          {SPROCKETS.map((sp) => (
                            <View key={`top-${sp}`} style={styles.sprocketHole} />
                          ))}
                        </View>
                        <View style={styles.frameViewport}>
                          {/* True negative: inverted photo, warm film mask
                              folded into the color matrix. */}
                          <AnimatedStageView
                            style={[StyleSheet.absoluteFill, negativeLayerStyle]}
                          >
                            <FilmNegativePhoto uri={photoUrl} />
                          </AnimatedStageView>

                          {/* Positive layer revealed under the warm light */}
                          <AnimatedStageView
                            style={[StyleSheet.absoluteFill, positiveLayerStyle]}
                          >
                            <Image
                              source={{ uri: photoUrl }}
                              style={styles.frameImage}
                              resizeMode="cover"
                            />
                          </AnimatedStageView>

                          {/* Darkroom red safelight, developing only */}
                          <AnimatedStageView
                            pointerEvents="none"
                            style={[styles.safelightOverlay, safelightStyle]}
                          />
                        </View>
                        <View style={styles.sprocketRow}>
                          {SPROCKETS.map((sp) => (
                            <View key={`bot-${sp}`} style={styles.sprocketHole} />
                          ))}
                        </View>
                      </AnimatedStageView>
                    </GestureDetector>

                    <View style={styles.lampHintRow}>
                      <Sun size={14} color={tokens.textAccent} />
                      <Text style={[styles.lampHintText, { color: tokens.textAccent }]}>
                        {heldToLight
                          ? '暖灯显影中 · 已还原正片色彩'
                          : '向上拖起底片举向暖灯，查看负片转正片'}
                      </Text>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={heldToLight ? '放回底片' : '举到暖灯下'}
                      onPress={toggleHoldToLight}
                      style={[styles.holdBtn, { borderColor: tokens.l1Border }]}
                    >
                      <Flashlight size={15} color={tokens.textAccent} />
                      <Text style={[styles.holdBtnText, { color: tokens.textAccent }]}>
                        {heldToLight ? '放回底片' : '举到暖灯下'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                <View style={styles.noteWrap}>
                  <TextInput
                    value={note}
                    onChangeText={(text) => dispatch({ type: 'setNote', note: text })}
                    maxLength={POLAROID_NOTE_MAX_CHARS}
                    placeholder="拍立得背面手记（选填，最多 120 字）"
                    placeholderTextColor={tokens.textSecondary}
                    style={[
                      styles.noteInput,
                      { borderColor: tokens.l1Border, color: tokens.textPrimary },
                    ]}
                  />
                  <Text style={[styles.charCount, { color: tokens.textSecondary }]}>
                    {note.length}/{POLAROID_NOTE_MAX_CHARS}
                  </Text>
                </View>

                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}

                {statusMessage ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>
                    {statusMessage}
                  </Text>
                ) : null}

                <View style={styles.actions}>
                  <SecondaryButton flex label="取消" onPress={handleClose} />
                  <PrimaryButton
                    flex
                    label={developing ? '显影中…' : '冲印上墙'}
                    onPress={() => void handleCommit()}
                  />
                </View>
              </>
            )}
            </KeyboardAwareScrollView>
          </GlassSurface>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(10,6,3,0.62)',
    paddingHorizontal: 12,
  },
  sheetWrap: {
    width: '100%',
  },
  content: {
    padding: 18,
  },
  sheetScroll: {
    flexShrink: 1,
  },
  sheetScrollContent: {
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  meter: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  meterText: {
    fontSize: 12,
    fontWeight: '700',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabChip: {
    flex: 1,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pickerBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 4,
  },
  pickerTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  pickerHint: {
    fontSize: 11,
    textAlign: 'center',
  },
  sourceList: {
    maxHeight: 176,
  },
  sourceInner: {
    gap: 8,
  },
  choiceRow: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  choiceThumb: {
    width: 56,
    height: 56,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceThumbImage: {
    width: '100%',
    height: '100%',
  },
  choiceThumbBroken: {
    fontSize: 10,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  choiceMeta: {
    flex: 1,
    gap: 2,
  },
  choiceText: {
    fontSize: 13,
  },
  choiceSubtitle: {
    fontSize: 11,
  },
  emptyText: {
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 16,
  },
  lightStage: {
    alignItems: 'center',
    gap: 8,
    // Room for the lifted film frame inside the stage: the frame rises
    // into this padding instead of covering the hint or the picker above.
    paddingTop: 84,
    paddingBottom: 4,
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  warmLampBeam: {
    position: 'absolute',
    top: 0,
    width: 220,
    height: 150,
    borderRadius: 110,
    overflow: 'hidden',
  },
  lampHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lampHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
  filmFrameCard: {
    width: '82%',
    backgroundColor: '#17100B',
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    gap: 6,
  },
  sprocketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sprocketHole: {
    width: 14,
    height: 9,
    borderRadius: 2,
    backgroundColor: 'rgba(244, 220, 190, 0.85)',
  },
  frameViewport: {
    height: 168,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#241610',
  },
  frameImage: {
    width: '100%',
    height: '100%',
  },
  safelightOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(190, 40, 26, 0.55)',
  },
  holdBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  holdBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  noteWrap: {
    gap: 4,
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  charCount: {
    fontSize: 11,
    textAlign: 'right',
  },
  errorHint: {
    fontSize: 12,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  fullBox: {
    gap: 10,
  },
  fullTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  fullDesc: {
    fontSize: 12,
    lineHeight: 18,
  },
  fullList: {
    maxHeight: 220,
  },
  fullListInner: {
    gap: 6,
  },
  fullRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  fullMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  fullSlot: {
    fontSize: 12,
    fontWeight: '700',
  },
  fullNote: {
    fontSize: 12,
    flexShrink: 1,
  },
  fullBtns: {
    flexDirection: 'row',
    gap: 6,
  },
});
