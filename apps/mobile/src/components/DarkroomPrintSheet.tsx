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
import { File, FileMode, Paths } from 'expo-file-system';
import { WebView } from 'react-native-webview';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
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
  Polyline,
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
  circlePickIndex,
  circleStripCenters,
  darkroomPanelRatio,
  darkroomStepAfterSource,
  nextDarkroomStep,
  type CirclePoint,
  type DarkroomFlowStep,
  type DarkroomSourceKind,
} from '../room/darkroomFlow';
import {
  BRIGHTNESS_CHOICES,
  DEFAULT_DARKROOM_PREFS,
  RITUAL_DURATIONS_MS,
  RITUAL_LIGHT_OFF,
  brightnessFactor,
  brightnessNeedsBake,
  commitStatusMessage,
  createSerializedDarkroomPrefsSaver,
  curtainNeededForAtmosphere,
  developProgressAfterDrag,
  loadDarkroomPrefs,
  resolveLoadedDarkroomPrefs,
  ritualLightForStep,
  safelightHint,
  skipAccelerationMs,
  type BrightnessChoice,
  type DarkroomMode,
  type DarkroomPrefs,
  type RitualLightState,
} from '../room/darkroomRitual';
import {
  brightnessBakeHtml,
  dataUrlBase64,
  decodeBase64ToBytes,
  parseBrightnessBakeMessage,
} from '../room/darkroomBrightness';
import type { RoomAtmosphere } from '../contracts/api';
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const BakeWebView = WebView as unknown as ComponentType<any>;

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
  /** Tapping the countertop camera opens straight at 现拍一张. */
  initialIntent?: 'camera' | null;
  /** Current room atmosphere: daytime pulls the curtain for the ritual. */
  atmosphere?: RoomAtmosphere;
  /**
   * Ritual light choreography for the room behind the sheet: safelight
   * drives the countertop nightlight, curtain dims the room. Always
   * reported off on close/complete so the room restores itself.
   */
  onRitualLightChange?: (light: RitualLightState) => void;
  onClose: () => void;
  onSubmit: (
    input: Omit<PlanPhotoWallAddInput, 'authorId' | 'id'>,
  ) => Promise<AddDarkroomPrintResult>;
  onRemoveSlot: (slotIndex: number) => Promise<boolean>;
  /** Save the back-of-photo note after hanging; false = honest failure. */
  onSaveNote: (slotIndex: number, note: string) => Promise<boolean>;
  /** Photo is on the wall and the flow finished (toast 挂好了). */
  onComplete: (slotIndex: number, replaced: boolean) => void;
}

export function DarkroomPrintSheet({
  visible,
  prints,
  initialIntent,
  atmosphere,
  onRitualLightChange,
  onClose,
  onSubmit,
  onRemoveSlot,
  onSaveNote,
  onComplete,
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

  // Flow (#24 T3 skeleton + #25 T4 ritual): ritual runs source ->
  // circle (memories only) -> preview -> canister -> brightness ->
  // exposure -> develop -> rinse -> hang -> note; quick print is
  // source -> develop -> hang -> note.
  const [step, setStep] = useState<DarkroomFlowStep>('source');
  const stepRef = useRef(step);
  stepRef.current = step;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  // Brightness is per-ritual: every open / new photo starts at 正好.
  const [brightnessChoice, setBrightnessChoice] = useState<BrightnessChoice>('normal');
  const brightnessChoiceRef = useRef(brightnessChoice);
  brightnessChoiceRef.current = brightnessChoice;
  const [prefsSaveError, setPrefsSaveError] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<DarkroomSourceKind>('upload');
  const [prefs, setPrefs] = useState<DarkroomPrefs>(DEFAULT_DARKROOM_PREFS);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const mode = prefs.mode;
  const [ritualProgress, setRitualProgress] = useState(0);
  const ritualProgressRef = useRef(0);
  const [rinseStarted, setRinseStarted] = useState(false);
  const [commitFailed, setCommitFailed] = useState(false);
  const ritualTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canisterHoldRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ritualIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ritualGenerationRef = useRef(0);
  const canisterWobble = useSharedValue(0);
  const filmStripOut = useSharedValue(0);
  const exposureBeam = useSharedValue(0);
  const developReveal = useSharedValue(0);
  const rinseSheen = useSharedValue(0);
  const safelightGlow = useSharedValue(0);
  const brightnessFade = useSharedValue(1);
  const bakeWebViewRef = useRef<WebView | null>(null);
  const bakePendingRef = useRef<{
    resolve: (dataUrl: string | null) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const [bakeChoice, setBakeChoice] = useState<BrightnessChoice | null>(null);
  const bakedCopyRef = useRef<{ key: string; uri: string } | null>(null);
  const bakeDataUrlRef = useRef<string | null>(null);
  const bakeGenerationRef = useRef(0);

  // Remembered choices: mode + safelight switch (brightness is not
  // persisted). SecureStore may resolve after the flow has started;
  // applying it then would flip mode/light mid-ritual, so a started
  // flow defers it to the next open (pendingLoadedPrefsRef).
  const prefsTouchedRef = useRef(false);
  const pendingLoadedPrefsRef = useRef<DarkroomPrefs | null>(null);
  useEffect(() => {
    let active = true;
    void loadDarkroomPrefs().then((loaded) => {
      if (!active) return;
      const flowStarted = visibleRef.current && stepRef.current !== 'source';
      const { apply, defer } = resolveLoadedDarkroomPrefs(
        loaded,
        flowStarted,
        prefsTouchedRef.current,
      );
      if (apply) {
        prefsRef.current = apply;
        setPrefs(apply);
      }
      if (defer) pendingLoadedPrefsRef.current = defer;
    });
    return () => {
      active = false;
    };
  }, []);
  const prefsSaverRef = useRef<ReturnType<typeof createSerializedDarkroomPrefsSaver> | null>(null);
  if (!prefsSaverRef.current) prefsSaverRef.current = createSerializedDarkroomPrefsSaver();
  const updatePrefs = useCallback((patch: Partial<DarkroomPrefs>) => {
    prefsTouchedRef.current = true;
    pendingLoadedPrefsRef.current = null;
    const previous = prefsRef.current;
    const next = { ...previous, ...patch };
    prefsRef.current = next;
    setPrefs(next);
    // Serialized so rapid toggles cannot land out of order; a failed
    // latest save reverts the UI and says so instead of silently
    // pretending the choice was remembered.
    void prefsSaverRef.current?.save(next).then(({ ok, latest }) => {
      if (ok) {
        if (latest) setPrefsSaveError(null);
        return;
      }
      if (!latest) return;
      prefsRef.current = previous;
      setPrefs(previous);
      setPrefsSaveError('这次选择没能记住，下次打开可能要重新选');
    });
  }, []);
  const [hungSlot, setHungSlot] = useState<number | null>(null);
  const [hungReplaced, setHungReplaced] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [circlePoints, setCirclePoints] = useState<CirclePoint[]>([]);
  const [circleStripWidth, setCircleStripWidth] = useState(0);
  const hangProgress = useSharedValue(0);
  const flipProgress = useSharedValue(0);
  const sheetHeight = useSharedValue(windowHeight * 0.58);
  const wasVisibleRef = useRef(false);
  const completedRef = useRef(false);
  const hungReplacedRef = useRef(false);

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

  // Ritual timers are generation-guarded: closing, reopening or
  // skipping invalidates any pending advance so a stale timer can
  // never move a new session forward.
  const clearRitualTimers = useCallback(() => {
    ritualGenerationRef.current += 1;
    if (ritualTimerRef.current) clearTimeout(ritualTimerRef.current);
    if (ritualIntervalRef.current) clearInterval(ritualIntervalRef.current);
    // The canister hold interval too: leaving the step (换一张/close/
    // finish) must never let a lingering hold drag the flow back.
    if (canisterHoldRef.current) clearInterval(canisterHoldRef.current);
    ritualTimerRef.current = null;
    ritualIntervalRef.current = null;
    canisterHoldRef.current = null;
  }, []);
  const resetRitual = useCallback(() => {
    clearRitualTimers();
    ritualProgressRef.current = 0;
    setRitualProgress(0);
    setRinseStarted(false);
    setCommitFailed(false);
    canisterWobble.value = 0;
    filmStripOut.value = 0;
    exposureBeam.value = 0;
    developReveal.value = 0;
    rinseSheen.value = 0;
  }, [clearRitualTimers, canisterWobble, filmStripOut, exposureBeam, developReveal, rinseSheen]);

  // Cancel any in-flight brightness bake and drop its cache copy.
  // Closing mid-bake must leave nothing pending: reopening the same
  // photo/brightness bakes fresh instead of waiting out a dead timer.
  const cancelBake = useCallback(() => {
    bakeGenerationRef.current += 1;
    const pending = bakePendingRef.current;
    if (pending) {
      clearTimeout(pending.timer);
      bakePendingRef.current = null;
      pending.resolve(null);
    }
    bakeDataUrlRef.current = null;
    setBakeChoice(null);
    const baked = bakedCopyRef.current;
    bakedCopyRef.current = null;
    if (baked) {
      try {
        new File(baked.uri).delete();
      } catch {
        // Cache file already gone; nothing honest to report.
      }
    }
  }, []);

  // Back to source selection: stop every ritual timer/hold and
  // invalidate pending advances so nothing pulls the flow forward.
  const goToSource = useCallback(() => {
    clearRitualTimers();
    setCommitFailed(false);
    setRinseStarted(false);
    setBrightnessChoice('normal');
    dispatch({ type: 'setError', message: null });
    dispatch({ type: 'setStatus', message: null });
    setStep('source');
  }, [clearRitualTimers]);

  const finishFlow = useCallback(
    (slotIndex: number) => {
      if (!completedRef.current) {
        completedRef.current = true;
        clearRitualTimers();
        cancelBake();
        onComplete(slotIndex, hungReplacedRef.current);
      }
      onClose();
    },
    [onComplete, onClose, cancelBake, clearRitualTimers],
  );

  const handleClose = () => {
    // Closing after the photo is hung still counts as done: the wall
    // already has it, only the note step is skipped.
    if (hungSlot !== null) {
      finishFlow(hungSlot);
      return;
    }
    clearRitualTimers();
    cancelBake();
    dispatch({ type: 'close' });
    setFullWallChoice(null);
    resetPreview();
    developOpacity.value = 0;
    onClose();
  };

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      completedRef.current = false;
      resetRitual();
      cancelBake();
      setBrightnessChoice('normal');
      setPrefsSaveError(null);
      if (pendingLoadedPrefsRef.current && !prefsTouchedRef.current) {
        prefsRef.current = pendingLoadedPrefsRef.current;
        setPrefs(pendingLoadedPrefsRef.current);
      }
      pendingLoadedPrefsRef.current = null;
      setStep('source');
      setHungSlot(null);
      circlePointsRef.current = [];
      setCirclePoints([]);
      if (initialIntent === 'camera') {
        setSourceKind('camera');
        dispatch({ type: 'switchTab', sourceType: 'upload' });
      } else {
        setSourceKind('upload');
      }
    }
    wasVisibleRef.current = visible;
    if (!visible) {
      resetRitual();
      cancelBake();
      setBrightnessChoice('normal');
      dispatch({ type: 'close' });
      setFullWallChoice(null);
      setStep('source');
      setHungSlot(null);
      circlePointsRef.current = [];
      setCirclePoints([]);
      // Thumbnail failure is per-open, never permanent: a transient
      // network/expiry failure must not disable the row forever.
      setThumbFailed({});
      resignAttemptedRef.current.clear();
      aperture.value = 0;
      setLit(false);
      setPreviewSkipped(false);
      setPreviewImageFailed(false);
      developOpacity.value = 0;
      hangProgress.value = 0;
      flipProgress.value = 0;
      sheetHeight.value = windowHeight * 0.58;
    }
  }, [visible, initialIntent, aperture, developOpacity, hangProgress, flipProgress, sheetHeight, windowHeight, resetRitual, cancelBake]);

  // Ritual light: safelight (or warm light when switched off) covers
  // the panel here and the countertop nightlight in the room; daytime
  // atmospheres also pull the curtain. Hang/close restores the room.
  const ritualLight = visible
    ? ritualLightForStep(step, mode, prefs.safetyLightOn)
    : RITUAL_LIGHT_OFF;
  const curtainClosed =
    ritualLight.curtainClosed &&
    (atmosphere ? curtainNeededForAtmosphere(atmosphere) : false);
  const onRitualLightChangeRef = useRef(onRitualLightChange);
  onRitualLightChangeRef.current = onRitualLightChange;
  useEffect(() => {
    onRitualLightChangeRef.current?.({ ...ritualLight, curtainClosed });
  }, [ritualLight.safetyLightOn, ritualLight.warmLight, curtainClosed]);
  useEffect(() => {
    if (ritualLight.safetyLightOn || ritualLight.warmLight) {
      safelightGlow.value = 0;
      safelightGlow.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
      );
    } else {
      cancelAnimation(safelightGlow);
      safelightGlow.value = withTiming(0, { duration: 400 });
    }
  }, [ritualLight.safetyLightOn, ritualLight.warmLight, safelightGlow]);
  const safelightGlowStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(safelightGlow.value, [0, 1], [0.1, 0.2]),
  }));

  // Panel height follows the step with a spring: half height, rising
  // to 80% for circle/preview, dropping back for hang/note so the rope
  // stays in frame. The Modal itself blocks 3D drags while open.
  useEffect(() => {
    if (!visible) return;
    sheetHeight.value = withSpring(windowHeight * darkroomPanelRatio(step), {
      damping: 26,
      stiffness: 220,
    });
  }, [visible, step, windowHeight, sheetHeight]);
  const sheetHeightStyle = useAnimatedStyle<ViewStyle>(() => ({
    height: sheetHeight.value,
  }));

  // Hang step: photo flies up and settles with a spring, then the note
  // step flips it over. Tapping 继续 skips the wait, never the landing.
  useEffect(() => {
    if (step !== 'hang' || !visible) return;
    hangProgress.value = 0;
    hangProgress.value = withSpring(1, { damping: 13, stiffness: 160 });
    const timer = setTimeout(() => setStep('note'), 1600);
    return () => clearTimeout(timer);
  }, [step, visible, hangProgress]);
  useEffect(() => {
    if (step !== 'note') return;
    flipProgress.value = 0;
    flipProgress.value = withSpring(1, { damping: 18, stiffness: 180 });
  }, [step, flipProgress]);
  const hangCardStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(hangProgress.value, [0, 0.25, 1], [0, 1, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(hangProgress.value, [0, 1], [90, 0], Extrapolation.CLAMP) },
      { rotate: `${interpolate(hangProgress.value, [0, 1], [-5, 1.5], Extrapolation.CLAMP)}deg` },
    ],
  }));
  const flipCardStyle = useAnimatedStyle<ViewStyle>(() => ({
    transform: [
      { perspective: 800 },
      { rotateY: `${interpolate(flipProgress.value, [0, 1], [88, 0], Extrapolation.CLAMP)}deg` },
    ],
  }));

  // Ritual step engine. Timed steps (exposure, develop) advance on
  // their own; skip accelerates the running animation to its end
  // instead of cutting it. The commit itself always goes through the
  // existing upload chain (commitRef, assigned below).
  const commitRef = useRef<(() => Promise<void>) | null>(null);
  const advanceStep = useCallback(() => {
    clearRitualTimers();
    setStep((current) => nextDarkroomStep(current, prefsRef.current.mode) ?? current);
  }, [clearRitualTimers]);
  const setProgress = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    ritualProgressRef.current = clamped;
    setRitualProgress(clamped);
    return clamped;
  }, []);

  useEffect(() => {
    if (step === 'canister') {
      setProgress(0);
      filmStripOut.value = 0;
      canisterWobble.value = 0;
    }
    if (step === 'brightness') {
      brightnessFade.value = 1;
    }
    if (step === 'rinse') {
      setRinseStarted(false);
      rinseSheen.value = 0;
    }
  }, [step, setProgress, filmStripOut, canisterWobble, rinseSheen, brightnessFade]);

  // Exposure: one beam of light for about a second, then develop.
  useEffect(() => {
    if (step !== 'exposure' || !visible) return;
    setProgress(0);
    exposureBeam.value = 0;
    exposureBeam.value = withSequence(
      withTiming(1, { duration: 350, easing: Easing.out(Easing.cubic) }),
      withTiming(0.25, { duration: RITUAL_DURATIONS_MS.exposure - 350 }),
    );
    const generation = ritualGenerationRef.current;
    ritualTimerRef.current = setTimeout(() => {
      if (ritualGenerationRef.current !== generation) return;
      Vibration.vibrate(10);
      advanceStep();
    }, RITUAL_DURATIONS_MS.exposure);
    return () => {
      if (ritualTimerRef.current) clearTimeout(ritualTimerRef.current);
    };
  }, [step, visible, exposureBeam, setProgress, advanceStep]);

  // Develop: the image surfaces over <=6s (a moment in quick mode);
  // dragging the tray speeds it up. Ritual goes to rinse, quick
  // commits straight to the wall.
  useEffect(() => {
    if (step !== 'develop' || !visible) return;
    setProgress(0);
    developReveal.value = 0;
    setCommitFailed(false);
    const duration =
      prefsRef.current.mode === 'quick'
        ? RITUAL_DURATIONS_MS.quickDevelop
        : RITUAL_DURATIONS_MS.develop;
    const generation = ritualGenerationRef.current;
    let halfwayTicked = false;
    ritualIntervalRef.current = setInterval(() => {
      if (ritualGenerationRef.current !== generation) return;
      const next = setProgress(ritualProgressRef.current + 50 / duration);
      developReveal.value = withSpring(next, { damping: 26, stiffness: 220 });
      if (next >= 0.5 && !halfwayTicked) {
        halfwayTicked = true;
        Vibration.vibrate(10);
      }
      if (next >= 1) {
        if (ritualIntervalRef.current) clearInterval(ritualIntervalRef.current);
        ritualIntervalRef.current = null;
        Vibration.vibrate(10);
        if (prefsRef.current.mode === 'quick') {
          void commitRef.current?.();
        } else {
          advanceStep();
        }
      }
    }, 50);
    return () => {
      if (ritualIntervalRef.current) clearInterval(ritualIntervalRef.current);
    };
  }, [step, visible, developReveal, setProgress, advanceStep]);

  // Canister: hold or gently shake for about three seconds; the film
  // strip then springs out and the flow moves on. Progress is kept
  // when the finger lifts, never reset as punishment.
  const finishCanister = useCallback(() => {
    clearRitualTimers();
    Vibration.vibrate(10);
    filmStripOut.value = withSpring(1, { damping: 13, stiffness: 160 });
    const generation = ritualGenerationRef.current;
    ritualTimerRef.current = setTimeout(() => {
      if (ritualGenerationRef.current !== generation) return;
      advanceStep();
    }, 650);
  }, [clearRitualTimers, filmStripOut, advanceStep]);
  const addCanisterProgress = useCallback(
    (delta: number) => {
      // Step guard: a hold/gesture outliving the canister step
      // (换一张, close, finish) must not advance the new step.
      if (stepRef.current !== 'canister' || !visibleRef.current) return;
      if (ritualProgressRef.current >= 1) return;
      const next = setProgress(ritualProgressRef.current + delta);
      canisterWobble.value = withSpring(next, { damping: 9, stiffness: 200 });
      if (next >= 1) finishCanister();
    },
    [setProgress, canisterWobble, finishCanister],
  );
  const startCanisterHold = useCallback(() => {
    if (canisterHoldRef.current || stepRef.current !== 'canister') return;
    const generation = ritualGenerationRef.current;
    canisterHoldRef.current = setInterval(() => {
      if (ritualGenerationRef.current !== generation) return;
      addCanisterProgress(50 / RITUAL_DURATIONS_MS.canister);
    }, 50);
  }, [addCanisterProgress]);
  const stopCanisterHold = useCallback(() => {
    if (canisterHoldRef.current) clearInterval(canisterHoldRef.current);
    canisterHoldRef.current = null;
  }, []);
  useEffect(() => stopCanisterHold, [stopCanisterHold]);

  const trayGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(2)
        .onUpdate((e) => {
          const travel = (Math.abs(e.velocityX) + Math.abs(e.velocityY)) / 60;
          runOnJS((px: number) => {
            const next = developProgressAfterDrag(ritualProgressRef.current, px);
            setProgress(next);
            developReveal.value = withSpring(next, { damping: 26, stiffness: 220 });
          })(travel);
        }),
    [setProgress, developReveal],
  );
  const canisterGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(2)
        .onUpdate((e) => {
          const travel = (Math.abs(e.velocityX) + Math.abs(e.velocityY)) / 60;
          runOnJS((px: number) => addCanisterProgress(px / 900))(travel);
        }),
    [addCanisterProgress],
  );

  // Skip: accelerate the current animation to its end (200ms), then
  // move on. Nothing is cut mid-flight and no upload is faked.
  const skipCurrentStep = useCallback(() => {
    const remaining =
      step === 'canister'
        ? (1 - ritualProgressRef.current) * RITUAL_DURATIONS_MS.canister
        : step === 'exposure'
          ? RITUAL_DURATIONS_MS.exposure
          : step === 'develop'
            ? (1 - ritualProgressRef.current) *
              (prefsRef.current.mode === 'quick'
                ? RITUAL_DURATIONS_MS.quickDevelop
                : RITUAL_DURATIONS_MS.develop)
            : 0;
    const accelerateMs = skipAccelerationMs(remaining);
    clearRitualTimers();
    stopCanisterHold();
    setProgress(1);
    developReveal.value = withTiming(1, { duration: Math.max(accelerateMs, 1) });
    filmStripOut.value = withSpring(1, { damping: 13, stiffness: 160 });
    const generation = ritualGenerationRef.current;
    ritualTimerRef.current = setTimeout(() => {
      if (ritualGenerationRef.current !== generation) return;
      if (step === 'develop' && prefsRef.current.mode === 'quick') {
        void commitRef.current?.();
        return;
      }
      advanceStep();
    }, accelerateMs + 30);
  }, [step, clearRitualTimers, stopCanisterHold, setProgress, developReveal, filmStripOut, advanceStep]);

  // Brightness skip: keep the spec default 正好 for this photo only
  // (nothing persisted) and accelerate the step's transition to its
  // end instead of hard-cutting to exposure.
  const skipBrightness = useCallback(() => {
    setBrightnessChoice('normal');
    brightnessChoiceRef.current = 'normal';
    clearRitualTimers();
    const accelerateMs = skipAccelerationMs(RITUAL_DURATIONS_MS.brightness);
    brightnessFade.value = withTiming(0.25, { duration: Math.max(accelerateMs, 1) });
    const generation = ritualGenerationRef.current;
    ritualTimerRef.current = setTimeout(() => {
      if (ritualGenerationRef.current !== generation) return;
      brightnessFade.value = 1;
      if (stepRef.current === 'brightness') setStep('exposure');
    }, accelerateMs + 30);
  }, [clearRitualTimers, brightnessFade]);
  const brightnessFadeStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: brightnessFade.value,
  }));

  const canisterStyle = useAnimatedStyle<ViewStyle>(() => ({
    transform: [
      {
        rotate: `${interpolate(canisterWobble.value, [0, 0.5, 1], [0, -3, 2], Extrapolation.CLAMP)}deg`,
      },
    ],
  }));
  const filmStripStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(filmStripOut.value, [0, 0.3, 1], [0, 1, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(filmStripOut.value, [0, 1], [26, 0], Extrapolation.CLAMP) },
    ],
  }));
  const exposureBeamStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: exposureBeam.value * 0.85,
  }));
  const developRevealStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(developReveal.value, [0, 1], [0.06, 1], Extrapolation.CLAMP),
  }));
  const rinseSheenStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(rinseSheen.value, [0, 0.5, 1], [0, 0.5, 0], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(rinseSheen.value, [0, 1], [-160, 160], Extrapolation.CLAMP) },
    ],
  }));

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
  const memoryChoicesRef = useRef(memoryChoices);
  memoryChoicesRef.current = memoryChoices;
  const circleStripWidthRef = useRef(0);
  circleStripWidthRef.current = circleStripWidth;
  const resetPreviewRef = useRef(resetPreview);
  resetPreviewRef.current = resetPreview;
  const thumbFailedRef = useRef(thumbFailed);
  thumbFailedRef.current = thumbFailed;

  // Red-pen circle over the memory strip: draw a loop, release picks
  // the circled memory and moves on. Tapping a thumb also picks it.
  const circlePointsRef = useRef<CirclePoint[]>([]);
  const handleCirclePoint = useCallback((x: number, y: number, done: boolean) => {
    if (!done) {
      circlePointsRef.current = [...circlePointsRef.current, { x, y }];
      setCirclePoints(circlePointsRef.current);
      return;
    }
    const loop = circlePointsRef.current;
    circlePointsRef.current = [];
    setCirclePoints([]);
    const choices = memoryChoicesRef.current;
    const picked = circlePickIndex(
      loop,
      circleStripCenters(circleStripWidthRef.current, choices.length),
    );
    const choice = picked !== null ? choices[picked] : undefined;
    if (choice && !choice.alreadyOnWall && !thumbFailedRef.current[choice.sourceId]) {
      dispatch({
        type: 'selectMemory',
        sourceId: choice.sourceId,
        photoUrl: choice.photoUrl,
        suggestedNote: choice.body,
      });
      resetPreviewRef.current();
      setStep('preview');
      return;
    }
    dispatch({
      type: 'setError',
      message: choice?.alreadyOnWall
        ? '这张已经在照片墙上了，圈一张别的吧'
        : '没圈中，再画一次，或者跳过圈选',
    });
  }, []);
  const circleGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(4)
        .onStart((e) => runOnJS(handleCirclePoint)(e.x, e.y, false))
        .onUpdate((e) => runOnJS(handleCirclePoint)(e.x, e.y, false))
        .onFinalize((e, success) => {
          if (success) runOnJS(handleCirclePoint)(e.x, e.y, true);
        }),
    [handleCirclePoint],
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
        setStep(darkroomStepAfterSource('upload', prefsRef.current.mode));
      }
    } catch {
      dispatch({ type: 'setError', message: '暂时无法打开相册，请检查相册权限后重试' });
    }
  };

  const handleTakePhoto = async () => {
    dispatch({ type: 'setError', message: null });
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        dispatch({ type: 'setError', message: '需要相机权限才能现拍一张，可以在系统设置里打开' });
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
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
        setStep(darkroomStepAfterSource('camera', prefsRef.current.mode));
      }
    } catch {
      dispatch({ type: 'setError', message: '相机暂时打不开，请稍后再试' });
    }
  };

  const handleSaveNote = async () => {
    if (hungSlot === null || savingNote) return;
    const generation = sessionRef.current.commitGeneration;
    setSavingNote(true);
    try {
      const ok = await onSaveNote(hungSlot, note);
      // Closed/reopened while saving: never finish the new session.
      if (sessionRef.current.commitGeneration !== generation) return;
      if (ok) {
        finishFlow(hungSlot);
      } else {
        dispatch({ type: 'setError', message: '手记没保存成功，照片已经挂好了，可以再试一次' });
      }
    } finally {
      setSavingNote(false);
    }
  };

  // Bake the brightness choice into a copy before uploading. Normal
  // prints the untouched original through the existing chain; off-
  // normal uploads the baked copy (sourceId kept for the duplicate
  // guard and provenance). Failure is honest: draft stays, no submit.
  const bakeBrightnessCopy = async (): Promise<string | null> => {
    const choice = brightnessChoiceRef.current;
    const bakeGeneration = bakeGenerationRef.current;
    // Quick print has no brightness step, so it never applies a stale one.
    if (!photoUrl || prefsRef.current.mode === 'quick' || !brightnessNeedsBake(choice)) {
      return photoUrl;
    }
    const key = `${photoUrl}|${choice}`;
    if (bakedCopyRef.current?.key === key) return bakedCopyRef.current.uri;
    dispatch({ type: 'setStatus', message: '正在按你选的明暗冲印…' });
    try {
      // Bounded fetch: a hung signed-URL download must fail honestly,
      // not spin forever. (HEIC and other canvas-undecodable formats
      // fail at the bake step below, also honestly.)
      const controller = new AbortController();
      const fetchTimer = setTimeout(() => controller.abort(), 15000);
      let blob: Blob;
      try {
        blob = await (await fetch(photoUrl, { signal: controller.signal })).blob();
      } finally {
        clearTimeout(fetchTimer);
      }
      if (bakeGenerationRef.current !== bakeGeneration) return null;
      if (blob.size > 8 * 1024 * 1024) {
        dispatch({
          type: 'setError',
          message: '这张照片太大了，明暗调整不了；选「正好」可以直接冲印',
        });
        return null;
      }
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (!dataUrl) throw new Error('read failed');
      if (bakeGenerationRef.current !== bakeGeneration) return null;
      const bakedDataUrl = await new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => {
          bakePendingRef.current = null;
          bakeDataUrlRef.current = null;
          setBakeChoice(null);
          resolve(null);
        }, 15000);
        bakePendingRef.current = { resolve, timer };
        bakeDataUrlRef.current = dataUrl;
        setBakeChoice(choice);
      });
      // Cancelled (closed) while baking: stay silent, submit nothing.
      if (bakeGenerationRef.current !== bakeGeneration) return null;
      const base64 = bakedDataUrl ? dataUrlBase64(bakedDataUrl) : null;
      if (!base64) throw new Error('bake failed');
      const file = new File(Paths.cache, `darkroom-${choice}-${Date.now()}.jpg`);
      const handle = file.open(FileMode.Truncate);
      try {
        await handle.writeBytes(decodeBase64ToBytes(base64));
      } finally {
        handle.close();
      }
      bakedCopyRef.current = { key, uri: file.uri };
      return file.uri;
    } catch {
      if (bakeGenerationRef.current !== bakeGeneration) return null;
      dispatch({
        type: 'setError',
        message: '明暗没调整成功，照片还在；可以再试一次，或选「正好」直接冲印',
      });
      return null;
    }
  };

  const handleCommit = async (replaceSlotIndex?: number) => {
    if (sessionRef.current.developing) return;
    if (!photoUrl) {
      dispatch({
        type: 'setError',
        message:
          sourceType === 'memory'
            ? '请先选择一条带照片的共同回忆'
            : '请先选一张照片',
      });
      return;
    }
    setCommitFailed(false);
    dispatch({
      type: 'beginCommit',
      message: commitStatusMessage(prefsRef.current.mode, prefsRef.current.safetyLightOn),
    });
    const generation = sessionRef.current.commitGeneration + 1;
    try {
      const printUrl = await bakeBrightnessCopy();
      // Cancelled (or reopened) while baking: never submit.
      if (sessionRef.current.commitGeneration !== generation) return;
      if (!printUrl) {
        setCommitFailed(true);
        dispatch({ type: 'setStatus', message: null });
        return;
      }
      const baked = printUrl !== photoUrl;
      const result = await onSubmit({
        // A baked copy uploads as a fresh photo; the original source
        // id rides along so the same memory cannot hang twice.
        sourceType: baked ? 'upload' : sourceType,
        sourceId: selectedSourceId,
        photoUrl: printUrl,
        width: rawDims.width,
        height: rawDims.height,
        // Note is written after hanging (note step); a memory's body
        // is only a suggestion there, never submitted unseen.
        note: '',
        replaceSlotIndex,
      });
      if (sessionRef.current.commitGeneration !== generation) return;
      if (result.status === 'failed') {
        setCommitFailed(true);
        dispatch({ type: 'setError', message: result.message });
        dispatch({ type: 'setStatus', message: null });
        return;
      }
      if (result.status === 'full_requires_choice') {
        // Leaving the full-wall choice (取下/返回) must land on a real
        // retry button whose label matches the re-commit action, in
        // quick mode too — not a leftover 跳过.
        setCommitFailed(true);
        setFullWallChoice(result.existingPrints);
        dispatch({ type: 'setStatus', message: null });
        return;
      }
      setFullWallChoice(null);
      setHungSlot(result.print.slotIndex);
      setHungReplaced(result.status === 'replaced');
      hungReplacedRef.current = result.status === 'replaced';
      Vibration.vibrate(10);
      setStep('hang');
    } catch (err) {
      if (sessionRef.current.commitGeneration !== generation) return;
      setCommitFailed(true);
      dispatch({
        type: 'setError',
        message: err instanceof Error ? err.message : '冲印失败，请稍后重试',
      });
      dispatch({ type: 'setStatus', message: null });
    } finally {
      dispatch({ type: 'endCommit', generation });
    }
  };
  commitRef.current = () => handleCommit();

  // Rinse: one tap runs the water pass, then the real upload. Skip
  // during the pass accelerates it to the same upload, never past it.
  const startRinse = () => {
    if (rinseStarted || developing) return;
    setRinseStarted(true);
    dispatch({ type: 'setError', message: null });
    rinseSheen.value = 0;
    rinseSheen.value = withTiming(1, {
      duration: RITUAL_DURATIONS_MS.rinse,
      easing: Easing.inOut(Easing.quad),
    });
    const generation = ritualGenerationRef.current;
    ritualTimerRef.current = setTimeout(() => {
      if (ritualGenerationRef.current !== generation) return;
      void handleCommit();
    }, RITUAL_DURATIONS_MS.rinse);
  };
  const skipRinse = () => {
    if (developing) return;
    clearRitualTimers();
    rinseSheen.value = withTiming(1, { duration: skipAccelerationMs(RITUAL_DURATIONS_MS.rinse) });
    const generation = ritualGenerationRef.current;
    ritualTimerRef.current = setTimeout(() => {
      if (ritualGenerationRef.current !== generation) return;
      void handleCommit();
    }, skipAccelerationMs(RITUAL_DURATIONS_MS.rinse) + 30);
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={handleClose}>
      <Pressable
        style={[styles.backdrop, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}
        onPress={handleClose}
      >
        <Pressable style={styles.sheetWrap} onPress={() => {}}>
          <AnimatedStageView style={sheetHeightStyle}>
          <GlassSurface
            level="L2"
            opaque
            hasExplicitHeight
            borderRadius={24}
            style={styles.sheetSurface}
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

            {mode === 'ritual' &&
            (step === 'canister' ||
              step === 'brightness' ||
              step === 'exposure' ||
              step === 'develop' ||
              step === 'rinse') ? (
              <View style={styles.safelightRow}>
                <Text style={[styles.safelightLabel, { color: tokens.textSecondary }]}>
                  安全灯
                </Text>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityLabel="安全灯"
                  accessibilityState={{ checked: prefs.safetyLightOn }}
                  onPress={() => updatePrefs({ safetyLightOn: !prefs.safetyLightOn })}
                  style={[
                    styles.safelightSwitch,
                    {
                      backgroundColor: prefs.safetyLightOn
                        ? 'rgba(196, 74, 42, 0.85)'
                        : tokens.tabBarActiveBg,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.safelightKnob,
                      { alignSelf: prefs.safetyLightOn ? 'flex-end' : 'flex-start' },
                    ]}
                  />
                </Pressable>
                <Text style={[styles.safelightHint, { color: tokens.textSecondary }]}>
                  {safelightHint(step, prefs.safetyLightOn)}
                </Text>
              </View>
            ) : null}

            {prefsSaveError ? (
              <Text style={[styles.errorHint, { color: tokens.textAccent }]}>
                {prefsSaveError}
              </Text>
            ) : null}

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
            ) : step === 'source' ? (
              <>
                <View style={styles.tabRow}>
                  {(
                    [
                      ['ritual', '慢慢冲印'],
                      ['quick', '快速冲印'],
                    ] as const
                  ).map(([key, label]) => {
                    const active = mode === key;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ selected: active }}
                        onPress={() => updatePrefs({ mode: key })}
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
                <Text style={[styles.modeHint, { color: tokens.textSecondary }]}>
                  {mode === 'quick'
                    ? '选一张，显影一瞬就挂上墙'
                    : '入罐、选明暗、安全灯，一步步慢慢来'}
                </Text>
                <View style={styles.tabRow}>
                  {(
                    [
                      ['camera', '现拍一张'],
                      ['upload', '手机相册'],
                      ['memory', '共同回忆'],
                    ] as const
                  ).map(([key, label]) => {
                    const active = sourceKind === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => {
                          setSourceKind(key);
                          dispatch({
                            type: 'switchTab',
                            sourceType: key === 'memory' ? 'memory' : 'upload',
                          });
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

                {sourceKind === 'camera' ? (
                  <Pressable
                    onPress={handleTakePhoto}
                    style={[styles.pickerBox, { borderColor: tokens.l1Border }]}
                  >
                    <Text style={[styles.pickerTitle, { color: tokens.textPrimary }]}>
                      现拍一张
                    </Text>
                    <Text style={[styles.pickerHint, { color: tokens.textSecondary }]}>
                      拍完直接进暗房冲印，挂到你们共享的照片墙上
                    </Text>
                  </Pressable>
                ) : null}

                {sourceKind === 'upload' ? (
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

                {sourceKind === 'memory' ? (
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
                              circlePointsRef.current = [];
      setCirclePoints([]);
                              setStep(darkroomStepAfterSource('memory', prefsRef.current.mode));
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

                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}
                <View style={styles.actions}>
                  <SecondaryButton flex label="取消" onPress={handleClose} />
                </View>
              </>
            ) : step === 'circle' ? (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  照片排成一排，圈出想冲的
                </Text>
                <GestureDetector gesture={circleGesture}>
                  <View
                    accessibilityLabel="红笔圈选，用手指画圈圈出一张回忆"
                    style={styles.circleStrip}
                    onLayout={(e) => setCircleStripWidth(e.nativeEvent.layout.width)}
                  >
                    {memoryChoices.map((choice) => (
                      <Pressable
                        key={choice.sourceId}
                        disabled={choice.alreadyOnWall || Boolean(thumbFailed[choice.sourceId])}
                        accessibilityRole="button"
                        accessibilityLabel={`冲这张：${choice.body || '带照片的共同回忆'}`}
                        onPress={() => {
                          dispatch({
                            type: 'selectMemory',
                            sourceId: choice.sourceId,
                            photoUrl: choice.photoUrl,
                            suggestedNote: choice.body,
                          });
                          resetPreview();
                          circlePointsRef.current = [];
      setCirclePoints([]);
                          setStep('preview');
                        }}
                        style={[
                          styles.circleCell,
                          {
                            opacity:
                              choice.alreadyOnWall || thumbFailed[choice.sourceId] ? 0.4 : 1,
                          },
                        ]}
                      >
                        <Image
                          source={{ uri: choice.photoUrl }}
                          style={styles.circleThumb}
                          resizeMode="cover"
                        />
                        <Text
                          numberOfLines={1}
                          style={[styles.circleCaption, { color: tokens.textSecondary }]}
                        >
                          {choice.alreadyOnWall
                            ? '已在墙上'
                            : thumbFailed[choice.sourceId]
                              ? '照片暂时读不到'
                              : choice.body || '共同回忆'}
                        </Text>
                      </Pressable>
                    ))}
                    {circlePoints.length > 1 ? (
                      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                        <Polyline
                          points={circlePoints.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                          fill="none"
                          stroke="#E5484D"
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    ) : null}
                  </View>
                </GestureDetector>
                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}
                <View style={styles.actions}>
                  <SecondaryButton flex label="换一张" onPress={goToSource} />
                  <PrimaryButton
                    flex
                    label="跳过圈选"
                    onPress={() => {
                      circlePointsRef.current = [];
      setCirclePoints([]);
                      dispatch({ type: 'setError', message: null });
                      setStep('preview');
                    }}
                  />
                </View>
              </>
            ) : step === 'preview' ? (
              <>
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
                      已跳过预览，可以冲印了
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

                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}

                {statusMessage ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>
                    {statusMessage}
                  </Text>
                ) : null}

                <View style={styles.actions}>
                  <SecondaryButton flex label="换一张" onPress={goToSource} />
                  <PrimaryButton
                    flex
                    label="把胶片放进显影罐"
                    onPress={() => {
                      dispatch({ type: 'setError', message: null });
                      setStep('canister');
                    }}
                  />
                </View>
              </>
            ) : step === 'canister' ? (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  把胶片放进显影罐
                </Text>
                <GestureDetector gesture={canisterGesture}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="长按或轻摇显影罐"
                    onPressIn={startCanisterHold}
                    onPressOut={stopCanisterHold}
                    style={styles.ritualStage}
                  >
                    <AnimatedStageView style={[styles.canisterBody, canisterStyle]}>
                      <View style={styles.canisterLid} />
                      <View style={styles.canisterBand} />
                    </AnimatedStageView>
                    <AnimatedStageView style={[styles.filmStrip, filmStripStyle]}>
                      {photoUrl ? (
                        <Image source={{ uri: photoUrl }} style={styles.filmStripPhoto} resizeMode="cover" />
                      ) : null}
                    </AnimatedStageView>
                  </Pressable>
                </GestureDetector>
                <Text style={[styles.lampHintText, { color: tokens.textAccent }]}>
                  {ritualProgress > 0 ? '显影中…' : '长按罐子，或者轻轻摇一摇'}
                </Text>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.round(ritualProgress * 100)}%` },
                    ]}
                  />
                </View>
                <View style={styles.actions}>
                  <SecondaryButton flex label="换一张" onPress={goToSource} />
                  <PrimaryButton flex label="跳过" onPress={skipCurrentStep} />
                </View>
              </>
            ) : step === 'brightness' ? (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>选明暗</Text>
                <AnimatedStageView style={[styles.brightnessRow, brightnessFadeStyle]}>
                  {BRIGHTNESS_CHOICES.map((choice) => {
                    const active = brightnessChoice === choice.id;
                    const factor = brightnessFactor(choice.id);
                    return (
                      <Pressable
                        key={choice.id}
                        accessibilityRole="button"
                        accessibilityLabel={choice.label}
                        accessibilityState={{ selected: active }}
                        onPress={() => setBrightnessChoice(choice.id)}
                        style={[
                          styles.brightnessCard,
                          {
                            borderColor: active ? tokens.textAccent : tokens.l1Border,
                            transform: [{ scale: active ? 1.04 : 1 }],
                          },
                        ]}
                      >
                        {photoUrl ? (
                          <Image source={{ uri: photoUrl }} style={styles.brightnessPhoto} resizeMode="cover" />
                        ) : null}
                        {factor !== 1 ? (
                          <View
                            pointerEvents="none"
                            style={[
                              styles.brightnessOverlay,
                              {
                                backgroundColor:
                                  factor > 1
                                    ? `rgba(255, 246, 230, ${(factor - 1).toFixed(2)})`
                                    : `rgba(10, 6, 3, ${(1 - factor).toFixed(2)})`,
                              },
                            ]}
                          />
                        ) : null}
                        <Text
                          style={[
                            styles.brightnessLabel,
                            { color: active ? tokens.textAccent : tokens.textSecondary },
                          ]}
                        >
                          {choice.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </AnimatedStageView>
                <Text style={[styles.modeHint, { color: tokens.textSecondary }]}>
                  挂上墙的照片就是这个明暗
                </Text>
                <View style={styles.actions}>
                  <SecondaryButton flex label="跳过" onPress={skipBrightness} />
                  <PrimaryButton flex label="就这样" onPress={() => setStep('exposure')} />
                </View>
              </>
            ) : step === 'exposure' ? (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  {prefs.safetyLightOn ? '安全灯下，影像印到相纸上' : '暖光下，影像印到相纸上'}
                </Text>
                <View style={styles.ritualStage}>
                  <AnimatedStageView
                    pointerEvents="none"
                    style={[styles.exposureBeam, exposureBeamStyle]}
                  />
                  <View style={styles.paperCard}>
                    <View style={styles.paperCardInner}>
                      {photoUrl ? (
                        <Image
                          source={{ uri: photoUrl }}
                          style={[styles.paperPhoto, { opacity: 0.35 }]}
                          resizeMode="cover"
                        />
                      ) : null}
                    </View>
                  </View>
                </View>
                <View style={styles.actions}>
                  <PrimaryButton flex label="跳过" onPress={skipCurrentStep} />
                </View>
              </>
            ) : step === 'develop' ? (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  {mode === 'quick' ? '显影一瞬' : '相纸在显影盘里慢慢显出来'}
                </Text>
                <GestureDetector gesture={trayGesture}>
                  <View
                    accessibilityLabel="显影盘，拖动晃一晃可以快一点"
                    style={styles.trayStage}
                  >
                    <View style={styles.paperCard}>
                      <View style={styles.paperCardInner}>
                        {photoUrl ? (
                          <AnimatedStageView style={[styles.paperPhotoWrap, developRevealStyle]}>
                            <Image
                              source={{ uri: photoUrl }}
                              style={styles.paperPhoto}
                              resizeMode="cover"
                              blurRadius={Math.max(0, Math.round((1 - ritualProgress) * 12))}
                            />
                          </AnimatedStageView>
                        ) : null}
                        <View pointerEvents="none" style={styles.trayLiquid} />
                      </View>
                    </View>
                  </View>
                </GestureDetector>
                <Text style={[styles.lampHintText, { color: tokens.textAccent }]}>
                  {commitFailed
                    ? '这张还没挂上，照片还在'
                    : developing
                      ? '正在挂上墙…'
                      : '拖动晃一晃盘子，会快一点'}
                </Text>
                {statusMessage ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>
                    {statusMessage}
                  </Text>
                ) : null}
                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}
                <View style={styles.actions}>
                  {commitFailed ? (
                    <>
                      <SecondaryButton flex label="换一张" onPress={goToSource} />
                      <PrimaryButton
                        flex
                        label={developing ? '正在挂上墙…' : '再试一次'}
                        onPress={() => void handleCommit()}
                      />
                    </>
                  ) : (
                    <PrimaryButton flex label="跳过" onPress={skipCurrentStep} />
                  )}
                </View>
              </>
            ) : step === 'rinse' ? (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  过一遍药水，再冲洗干净
                </Text>
                <View style={styles.ritualStage}>
                  <View style={styles.paperCard}>
                    <View style={styles.paperCardInner}>
                      {photoUrl ? (
                        <Image source={{ uri: photoUrl }} style={styles.paperPhoto} resizeMode="cover" />
                      ) : null}
                      <AnimatedStageView
                        pointerEvents="none"
                        style={[styles.rinseSheen, rinseSheenStyle]}
                      />
                    </View>
                  </View>
                  <View style={styles.rinseTrays}>
                    <View style={styles.rinseTray} />
                    <View style={styles.rinseTray} />
                  </View>
                </View>
                {statusMessage ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>
                    {statusMessage}
                  </Text>
                ) : null}
                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}
                <View style={styles.actions}>
                  {commitFailed ? (
                    <>
                      <SecondaryButton
                        flex
                        label="回去选明暗"
                        onPress={() => {
                          setCommitFailed(false);
                          dispatch({ type: 'setError', message: null });
                          setStep('brightness');
                        }}
                      />
                      <PrimaryButton
                        flex
                        label={developing ? '正在挂上墙…' : '再试一次'}
                        onPress={() => void handleCommit()}
                      />
                    </>
                  ) : rinseStarted ? (
                    <PrimaryButton flex label="跳过" onPress={skipRinse} />
                  ) : (
                    <PrimaryButton
                      flex
                      label="过一遍药水，再冲洗干净"
                      onPress={startRinse}
                    />
                  )}
                </View>
              </>
            ) : step === 'hang' ? (
              <>
                <View style={styles.hangStage}>
                  <View style={styles.hangRope} />
                  <AnimatedStageView style={[styles.hangCard, hangCardStyle]}>
                    <View style={styles.hangClip} />
                    {photoUrl ? (
                      <Image
                        source={{ uri: photoUrl }}
                        style={styles.hangPhoto}
                        resizeMode="cover"
                      />
                    ) : null}
                    <View style={styles.hangCardFoot} />
                  </AnimatedStageView>
                </View>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  {hungSlot !== null
                    ? `夹挂到第 ${hungSlot} 个位置 · 照片墙 ${prints.length}/${ROOM_PHOTO_WALL_LIMIT}`
                    : '正在夹挂…'}
                </Text>
                <View style={styles.actions}>
                  <PrimaryButton flex label="继续" onPress={() => setStep('note')} />
                </View>
              </>
            ) : (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  翻背面写手记
                </Text>
                <AnimatedStageView style={[styles.noteCard, flipCardStyle]}>
                  <View style={styles.noteWrap}>
                    <TextInput
                      value={note}
                      onChangeText={(text) => dispatch({ type: 'setNote', note: text })}
                      maxLength={POLAROID_NOTE_MAX_CHARS}
                      multiline
                      placeholder="在照片背面写点什么（选填，最多 120 字）"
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
                </AnimatedStageView>
                {errorHint ? (
                  <Text style={[styles.errorHint, { color: tokens.textAccent }]}>{errorHint}</Text>
                ) : null}
                <View style={styles.actions}>
                  <SecondaryButton
                    flex
                    label="跳过"
                    onPress={() => hungSlot !== null && finishFlow(hungSlot)}
                  />
                  <PrimaryButton
                    flex
                    label={savingNote ? '保存中…' : '保存手记'}
                    onPress={() => void handleSaveNote()}
                  />
                </View>
              </>
            )}
            </KeyboardAwareScrollView>
            {/* Safelight (warm amber-red) or plain warm light, panel
                only; the countertop nightlight mirrors it in the room. */}
            {ritualLight.safetyLightOn || ritualLight.warmLight ? (
              <AnimatedStageView
                pointerEvents="none"
                style={[
                  styles.panelLightOverlay,
                  {
                    backgroundColor: ritualLight.safetyLightOn
                      ? 'rgba(196, 74, 42, 1)'
                      : 'rgba(255, 190, 110, 1)',
                  },
                  safelightGlowStyle,
                ]}
              />
            ) : null}
            {bakeChoice ? (
              <BakeWebView
                ref={bakeWebViewRef}
                source={{ html: brightnessBakeHtml(bakeChoice) }}
                style={styles.bakeWebView}
                onLoadEnd={() => {
                  if (bakeDataUrlRef.current) {
                    bakeWebViewRef.current?.injectJavaScript(
                      `window.__bake(${JSON.stringify(bakeDataUrlRef.current)}); true;`,
                    );
                  }
                }}
                onError={() => {
                  const pending = bakePendingRef.current;
                  if (!pending) return;
                  bakePendingRef.current = null;
                  bakeDataUrlRef.current = null;
                  clearTimeout(pending.timer);
                  setBakeChoice(null);
                  pending.resolve(null);
                }}
                onMessage={(event: { nativeEvent: { data: string } }) => {
                  const pending = bakePendingRef.current;
                  if (!pending) return;
                  bakePendingRef.current = null;
                  bakeDataUrlRef.current = null;
                  clearTimeout(pending.timer);
                  setBakeChoice(null);
                  const result = parseBrightnessBakeMessage(event.nativeEvent.data);
                  pending.resolve(result.ok ? result.dataUrl : null);
                }}
              />
            ) : null}
          </GlassSurface>
          </AnimatedStageView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(10,6,3,0.30)',
    paddingHorizontal: 12,
  },
  sheetWrap: {
    width: '100%',
  },
  sheetSurface: {
    height: '100%',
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
  stepHint: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  circleStrip: {
    height: 132,
    flexDirection: 'row',
    gap: 10,
    borderRadius: 14,
    padding: 10,
    backgroundColor: 'rgba(23, 16, 11, 0.55)',
  },
  circleCell: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  circleThumb: {
    width: '100%',
    height: 84,
    borderRadius: 8,
  },
  circleCaption: {
    fontSize: 11,
    maxWidth: '100%',
  },
  hangStage: {
    alignItems: 'center',
    paddingTop: 6,
    minHeight: 230,
  },
  hangRope: {
    width: '86%',
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(243, 211, 156, 0.55)',
  },
  hangCard: {
    marginTop: -4,
    width: 168,
    borderRadius: 8,
    backgroundColor: '#FFF9EE',
    padding: 8,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  hangClip: {
    width: 22,
    height: 12,
    borderRadius: 3,
    backgroundColor: '#C89B5A',
    marginBottom: 6,
  },
  hangPhoto: {
    width: '100%',
    height: 150,
    borderRadius: 4,
  },
  hangCardFoot: {
    height: 22,
  },
  noteCard: {
    borderRadius: 12,
    backgroundColor: 'rgba(255, 249, 238, 0.06)',
    padding: 12,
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
  modeHint: {
    fontSize: 11,
    textAlign: 'center',
  },
  safelightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  safelightLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  safelightSwitch: {
    width: 46,
    height: 26,
    borderRadius: 13,
    padding: 3,
    justifyContent: 'center',
  },
  safelightKnob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFF9EE',
  },
  safelightHint: {
    fontSize: 11,
  },
  panelLightOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 24,
  },
  bakeWebView: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
  ritualStage: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 190,
    gap: 10,
  },
  canisterBody: {
    width: 104,
    height: 124,
    borderRadius: 14,
    backgroundColor: '#2A1D12',
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.45)',
    alignItems: 'center',
    paddingTop: 10,
    gap: 14,
  },
  canisterLid: {
    width: 72,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#C89B5A',
  },
  canisterBand: {
    width: '100%',
    height: 26,
    backgroundColor: 'rgba(243, 211, 156, 0.28)',
  },
  filmStrip: {
    width: 150,
    height: 54,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#17100B',
    padding: 5,
  },
  filmStripPhoto: {
    width: '100%',
    height: '100%',
    borderRadius: 3,
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(243, 211, 156, 0.25)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#E8A15C',
  },
  brightnessRow: {
    flexDirection: 'row',
    gap: 10,
  },
  brightnessCard: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    paddingBottom: 8,
    gap: 6,
  },
  brightnessPhoto: {
    width: '100%',
    height: 104,
  },
  brightnessOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 104,
  },
  brightnessLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  exposureBeam: {
    position: 'absolute',
    top: 0,
    width: 150,
    height: 150,
    backgroundColor: 'rgba(255, 240, 205, 0.55)',
    borderBottomLeftRadius: 75,
    borderBottomRightRadius: 75,
    transform: [{ scaleX: 1.35 }],
  },
  // Outer carries the shadow only; the inner clips (AGENTS redline #1:
  // never overflow:'hidden' on the shadow View, it eats the shadow).
  paperCard: {
    width: 168,
    height: 168,
    borderRadius: 8,
    backgroundColor: '#FFF9EE',
    padding: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  paperCardInner: {
    flex: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  paperPhotoWrap: {
    flex: 1,
  },
  paperPhoto: {
    width: '100%',
    height: '100%',
    borderRadius: 4,
  },
  trayStage: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 190,
    borderRadius: 16,
    backgroundColor: 'rgba(23, 16, 11, 0.45)',
    paddingVertical: 14,
  },
  trayLiquid: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 34,
    backgroundColor: 'rgba(196, 120, 60, 0.28)',
  },
  rinseSheen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 70,
    backgroundColor: 'rgba(190, 225, 255, 0.65)',
  },
  rinseTrays: {
    flexDirection: 'row',
    gap: 14,
  },
  rinseTray: {
    width: 96,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(150, 190, 215, 0.4)',
    borderWidth: 1,
    borderColor: 'rgba(190, 225, 255, 0.55)',
  },
});
