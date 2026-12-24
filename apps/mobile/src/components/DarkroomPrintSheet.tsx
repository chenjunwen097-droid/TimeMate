import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Flashlight } from 'lucide-react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  FeColorMatrix,
  Filter,
  Image as SvgImage,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import {
  FLASHLIGHT_RADIUS,
  clampFlashlightCenter,
  filmNegativeBox,
  flashlightHaloColors,
  flashlightLayers,
  type FlashlightLayer,
} from '../room/darkroomFlashlight';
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
import { useThemeMode, useThemeTokens } from '../theme';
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
function FilmNegativePhoto({
  uri,
  frameWidth,
  frameHeight,
}: {
  uri: string;
  frameWidth: number;
  frameHeight: number;
}) {
  // Box aspect follows the measured frame so the negative crop is
  // the same cover crop as the positive layers (see filmNegativeBox).
  const box = filmNegativeBox(frameWidth, frameHeight);
  return (
    <Svg width="100%" height="100%" viewBox={box.viewBox} preserveAspectRatio="xMidYMid slice">
      <Defs>
        <Filter id="filmNegative" x="0" y="0" width="100%" height="100%">
          <FeColorMatrix type="matrix" values={FILM_NEGATIVE_MATRIX} />
        </Filter>
      </Defs>
      <SvgImage
        href={{ uri }}
        x={0}
        y={0}
        width={box.width}
        height={box.height}
        preserveAspectRatio="xMidYMid slice"
        filter="url(#filmNegative)"
      />
    </Svg>
  );
}

const FLASHLIGHT_LAYERS = flashlightLayers();

/**
 * One circular clip of the positive photo. The circle follows the
 * finger; the photo inside counter-translates so it stays registered
 * with the negative underneath (exact at full aperture). Stacking the
 * layers outermost-first feathers the edge with no hard circle line.
 */
function FlashlightLayerView({
  layer,
  uri,
  frameWidth,
  frameHeight,
  centerX,
  centerY,
  aperture,
  onError,
}: {
  layer: FlashlightLayer;
  uri: string;
  onError?: () => void;
  frameWidth: number;
  frameHeight: number;
  centerX: SharedValue<number>;
  centerY: SharedValue<number>;
  aperture: SharedValue<number>;
}) {
  const { radius, opacity } = layer;
  const circleStyle = useAnimatedStyle<ViewStyle>(() => ({
    // Clamp: the opening spring can overshoot past 1.
    opacity: Math.max(0, Math.min(1, aperture.value)) * opacity,
    transform: [
      { translateX: centerX.value },
      { translateY: centerY.value },
      { scale: interpolate(aperture.value, [0, 1], [0.55, 1], Extrapolation.CLAMP) },
    ],
  }));
  const photoStyle = useAnimatedStyle<ViewStyle>(() => ({
    transform: [
      { translateX: frameWidth / 2 - centerX.value },
      { translateY: frameHeight / 2 - centerY.value },
    ],
  }));
  return (
    <AnimatedStageView
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: -radius,
          top: -radius,
          width: radius * 2,
          height: radius * 2,
          borderRadius: radius,
          overflow: 'hidden',
        },
        circleStyle,
      ]}
    >
      <AnimatedStageView
        style={[
          {
            position: 'absolute',
            left: radius - frameWidth / 2,
            top: radius - frameHeight / 2,
            width: frameWidth,
            height: frameHeight,
          },
          photoStyle,
        ]}
      >
        <Image source={{ uri }} style={styles.frameImage} resizeMode="cover" onError={onError} />
      </AnimatedStageView>
    </AnimatedStageView>
  );
}

/** Warm halo ring around the aperture, following the finger. */
function FlashlightHalo({
  colors,
  centerX,
  centerY,
  aperture,
}: {
  colors: ReturnType<typeof flashlightHaloColors>;
  centerX: SharedValue<number>;
  centerY: SharedValue<number>;
  aperture: SharedValue<number>;
}) {
  const haloStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: Math.max(0, Math.min(1, aperture.value)),
    transform: [
      { translateX: centerX.value },
      { translateY: centerY.value },
      { scale: interpolate(aperture.value, [0, 1], [0.55, 1], Extrapolation.CLAMP) },
    ],
  }));
  const size = FLASHLIGHT_RADIUS * 2;
  return (
    <AnimatedStageView
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: -FLASHLIGHT_RADIUS,
          top: -FLASHLIGHT_RADIUS,
          width: size,
          height: size,
        },
        haloStyle,
      ]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="flashlightHalo" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={colors[0].color} stopOpacity={colors[0].opacity} />
            <Stop offset="55%" stopColor={colors[1].color} stopOpacity={colors[1].opacity} />
            <Stop offset="100%" stopColor={colors[2].color} stopOpacity={colors[2].opacity} />
          </RadialGradient>
        </Defs>
        <Circle
          cx={FLASHLIGHT_RADIUS}
          cy={FLASHLIGHT_RADIUS}
          r={FLASHLIGHT_RADIUS}
          fill="url(#flashlightHalo)"
        />
      </Svg>
    </AnimatedStageView>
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
  const themeMode = useThemeMode();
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
  } = session;

  // Flashlight preview stage: aperture progress (0 = dark negative,
  // 1 = fully lit) plus the finger center inside the film frame.
  const aperture = useSharedValue(0);
  const centerX = useSharedValue(0);
  const centerY = useSharedValue(0);
  const frameWidthSv = useSharedValue(0);
  const frameHeightSv = useSharedValue(0);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const [lit, setLit] = useState(false);
  const [previewSkipped, setPreviewSkipped] = useState(false);
  const [previewImageFailed, setPreviewImageFailed] = useState(false);
  const haloColors = useMemo(() => flashlightHaloColors(themeMode), [themeMode]);
  const developOpacity = useSharedValue(0);

  // New photo / new tab / close: light out, preview offered again.
  const resetPreview = () => {
    aperture.value = 0;
    setLit(false);
    setPreviewSkipped(false);
    setPreviewImageFailed(false);
  };

  const handleClose = () => {
    dispatch({ type: 'close' });
    setFullWallChoice(null);
    resetPreview();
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
      aperture.value = 0;
      setLit(false);
      setPreviewSkipped(false);
      setPreviewImageFailed(false);
      developOpacity.value = 0;
    }
  }, [visible, aperture, developOpacity]);

  // Hold, then drag to light the negative; release shrinks the
  // aperture out and the frame is a negative again. The pan only
  // activates after a 180ms hold, so a quick drag scrolls the sheet
  // instead of lighting the frame. Lighting gives one light haptic
  // tick (the preview is silent by design).
  const handleFlashlightLit = useCallback(() => {
    Vibration.vibrate(10);
    setLit(true);
  }, []);
  const handleFlashlightOut = useCallback(() => setLit(false), []);
  const flashlightGesture = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(180)
        .onStart((e) => {
          const center = clampFlashlightCenter(
            e.x,
            e.y,
            frameWidthSv.value,
            frameHeightSv.value,
          );
          centerX.value = center.x;
          centerY.value = center.y;
          aperture.value = withSpring(1, { damping: 22, stiffness: 300 });
          runOnJS(handleFlashlightLit)();
        })
        .onUpdate((e) => {
          const center = clampFlashlightCenter(
            e.x,
            e.y,
            frameWidthSv.value,
            frameHeightSv.value,
          );
          centerX.value = center.x;
          centerY.value = center.y;
        })
        .onFinalize(() => {
          aperture.value = withTiming(0, {
            duration: 240,
            easing: Easing.out(Easing.cubic),
          });
          runOnJS(handleFlashlightOut)();
        }),
    [aperture, centerX, centerY, frameWidthSv, frameHeightSv, handleFlashlightLit, handleFlashlightOut],
  );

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
        resetPreview();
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
                          resetPreview();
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
                              resetPreview();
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

                {photoUrl && previewSkipped ? (
                  <View style={styles.skippedRow}>
                    {previewImageFailed ? (
                      <View style={[styles.skippedThumb, styles.skippedThumbFailed]}>
                        <Text style={styles.previewFailedText}>照片暂时读不到</Text>
                      </View>
                    ) : (
                      <Image
                        source={{ uri: photoUrl }}
                        style={styles.skippedThumb}
                        resizeMode="cover"
                        onError={() => setPreviewImageFailed(true)}
                      />
                    )}
                    <Text style={[styles.skippedText, { color: tokens.textSecondary }]}>
                      已跳过预览，写好手记就可以冲印了
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="再看一次负片"
                      onPress={() => setPreviewSkipped(false)}
                      style={[styles.holdBtn, { borderColor: tokens.l1Border }]}
                    >
                      <Flashlight size={15} color={tokens.textAccent} />
                      <Text style={[styles.holdBtnText, { color: tokens.textAccent }]}>
                        再看一次负片
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {photoUrl && !previewSkipped ? (
                  <View style={styles.lightStage}>
                    <View style={styles.filmFrameCard}>
                      <View style={styles.sprocketRow}>
                        {SPROCKETS.map((sp) => (
                          <View key={`top-${sp}`} style={styles.sprocketHole} />
                        ))}
                      </View>
                      <GestureDetector gesture={flashlightGesture}>
                        <View
                          accessibilityLabel="负片预览，按住拖动照亮看看"
                          style={styles.frameViewport}
                          onLayout={(e) => {
                            const { width, height } = e.nativeEvent.layout;
                            frameWidthSv.value = width;
                            frameHeightSv.value = height;
                            setFrameSize({ width, height });
                          }}
                        >
                          {/* Negative: inverted photo, warm film mask
                              folded into the color matrix. The room
                              around it stays dark in both themes. */}
                          <View style={StyleSheet.absoluteFill}>
                            <FilmNegativePhoto uri={photoUrl} frameWidth={frameSize.width} frameHeight={frameSize.height} />
                          </View>
                          <View pointerEvents="none" style={styles.frameDim} />

                          {/* Positive inside the flashlight aperture,
                              feathered by stacked circular clips. */}
                          {frameSize.width > 0
                            ? FLASHLIGHT_LAYERS.map((layer, index) => (
                                <FlashlightLayerView
                                  key={layer.radius}
                                  layer={layer}
                                  uri={photoUrl}
                                  onError={
                                    index === FLASHLIGHT_LAYERS.length - 1
                                      ? () => setPreviewImageFailed(true)
                                      : undefined
                                  }
                                  frameWidth={frameSize.width}
                                  frameHeight={frameSize.height}
                                  centerX={centerX}
                                  centerY={centerY}
                                  aperture={aperture}
                                />
                              ))
                            : null}
                          <FlashlightHalo
                            colors={haloColors}
                            centerX={centerX}
                            centerY={centerY}
                            aperture={aperture}
                          />

                          {/* Darkroom red safelight, developing only */}
                          <AnimatedStageView
                            pointerEvents="none"
                            style={[styles.safelightOverlay, safelightStyle]}
                          />
                          {previewImageFailed ? (
                            <View pointerEvents="none" style={styles.previewFailedOverlay}>
                              <Text style={styles.previewFailedText}>照片暂时读不到</Text>
                            </View>
                          ) : null}
                        </View>
                      </GestureDetector>
                      <View style={styles.sprocketRow}>
                        {SPROCKETS.map((sp) => (
                          <View key={`bot-${sp}`} style={styles.sprocketHole} />
                        ))}
                      </View>
                    </View>

                    <View style={styles.lampHintRow}>
                      <Flashlight size={14} color={tokens.textAccent} />
                      <Text style={[styles.lampHintText, { color: tokens.textAccent }]}>
                        {lit ? '光圈里就是冲出来的样子 · 松手就会熄灭' : '按住拖动，照亮看看'}
                      </Text>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="跳过预览"
                      onPress={() => {
                        aperture.value = 0;
                        setLit(false);
                        setPreviewSkipped(true);
                      }}
                      style={[styles.holdBtn, { borderColor: tokens.l1Border }]}
                    >
                      <Text style={[styles.holdBtnText, { color: tokens.textAccent }]}>
                        跳过预览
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
    paddingBottom: 4,
    width: '100%',
  },
  frameDim: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(12, 6, 2, 0.28)',
  },
  skippedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  skippedThumb: {
    width: 52,
    height: 52,
    borderRadius: 10,
  },
  skippedText: {
    flex: 1,
    fontSize: 12,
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
    width: '100%',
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
    height: 280,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#241610',
  },
  frameImage: {
    width: '100%',
    height: '100%',
  },
  previewFailedOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(23, 16, 11, 0.72)',
  },
  previewFailedText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(244, 220, 190, 0.9)',
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  skippedThumbFailed: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#241610',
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
