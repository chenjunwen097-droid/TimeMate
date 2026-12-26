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
  FadeInRight,
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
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
  Rect,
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
  type CirclePoint,
  type DarkroomFlowStep,
  type DarkroomSourceKind,
} from '../room/darkroomFlow';
import {
  DEFAULT_DARKROOM_PREFS,
  RITUAL_DURATIONS_MS,
  RITUAL_LIGHT_OFF,
  commitStatusMessage,
  createSerializedDarkroomPrefsSaver,
  curtainNeededForAtmosphere,
  developProgressAfterDrag,
  loadDarkroomPrefs,
  resolveLoadedDarkroomPrefs,
  ritualLightForStep,
  safelightHint,
  skipAccelerationMs,
  type DarkroomPrefs,
  type RitualLightState,
} from '../room/darkroomRitual';
import { DIM_TRANSITION_MS, SAFELIGHT_COLOR, WARMTH_TRANSITION_MS, WARM_LIGHT_COLOR, previewDimTarget, cinematicEnterMs, cinematicStageForStep, crossfadeExitTransform, transitionWashOpacity, developExposure, focusCamera, stageEnterTransform, grainDots, VIGNETTE_STOPS, crossfadeExitMs, filmstripDelayMs, developGrainOpacity, developVignetteOpacity, dustDrift, dustMotes, dustOpacity, HANG_PIVOT_ORIGIN, hangShadow, hangSway, noteFlipFaces, noteFlipShadow, roomDimForStep, safelightDecayOpacity, safelightWarmthForStep, sharedPhotoRelay } from '../room/darkroomCinematic';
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
  entering?: unknown;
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

function DustMote({ mote, clock, warmth }: { mote: ReturnType<typeof dustMotes>[number]; clock: SharedValue<number>; warmth: number }) {
  const style = useAnimatedStyle<ViewStyle>(() => {
    const drift = dustDrift(mote.phase, clock.value);
    return {
      opacity: dustOpacity(mote.phase + clock.value, warmth) * drift.opacity,
      transform: [{ translateX: drift.dx }, { translateY: drift.dy }],
    };
  });
  return (
    <AnimatedStageView
      pointerEvents="none"
      style={[styles.dustMote, { left: `${mote.x * 92}%`, top: `${mote.y * 88}%`, width: mote.r * 2, height: mote.r * 2 }, style]}
    />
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
  const reducedMotion = useReducedMotion();
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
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

  // Core print only (2026-12-25 rollback): source -> circle
  // (memories only) -> preview -> develop under the safelight/warm
  // light -> hang -> note. No canister/brightness/exposure/rinse.
  const [step, setStepRaw] = useState<DarkroomFlowStep>('source');
  const stageExit = useSharedValue(0);
  const transitionWash = useSharedValue(0);
  const stepTransitionRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepTransitionGenRef = useRef(0);
  // Round 11: never swap cards instantly. The old stage sinks under a
  // warm light wash, then the next physical stage enters (below).
  const setStep = useCallback((next: DarkroomFlowStep, immediate = false) => {
    if (immediate || next === stepRef.current) {
      stepTransitionGenRef.current += 1;
      if (stepTransitionRef.current) clearTimeout(stepTransitionRef.current);
      stageExit.value = 0;
      transitionWash.value = 0;
      setStepRaw(next);
      return;
    }
    const gen = ++stepTransitionGenRef.current;
    if (stepTransitionRef.current) clearTimeout(stepTransitionRef.current);
    stageExit.value = withTiming(1, { duration: crossfadeExitMs(reducedMotionRef.current), easing: Easing.inOut(Easing.quad) });
    transitionWash.value = withSequence(
      withTiming(1, { duration: crossfadeExitMs(reducedMotionRef.current), easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) }),
    );
    stepTransitionRef.current = setTimeout(() => {
      if (stepTransitionGenRef.current !== gen) return;
      stageExit.value = 0;
      setStepRaw(next);
    }, crossfadeExitMs(reducedMotionRef.current));
  }, [stageExit, transitionWash]);
  const stepRef = useRef(step);
  stepRef.current = step;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [prefsSaveError, setPrefsSaveError] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<DarkroomSourceKind>('upload');
  const [prefs, setPrefs] = useState<DarkroomPrefs>(DEFAULT_DARKROOM_PREFS);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const mode = prefs.mode;
  const [ritualProgress, setRitualProgress] = useState(0);
  const ritualProgressRef = useRef(0);
  const [commitFailed, setCommitFailed] = useState(false);
  const ritualTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ritualIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ritualGenerationRef = useRef(0);
  const developReveal = useSharedValue(0);
  const safelightGlow = useSharedValue(0);
  const dustClock = useSharedValue(0);

  // Remembered choices: safelight switch (stored mode is legacy and
  // no longer changes the flow). SecureStore may resolve after the
  // flow has started; applying it then would flip the light
  // mid-develop, so a started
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
    ritualTimerRef.current = null;
    ritualIntervalRef.current = null;
  }, []);
  const resetRitual = useCallback(() => {
    clearRitualTimers();
    ritualProgressRef.current = 0;
    setRitualProgress(0);
    setCommitFailed(false);
    developReveal.value = 0;
  }, [clearRitualTimers, developReveal]);

  // Back to source selection: stop every ritual timer/hold and
  // invalidate pending advances so nothing pulls the flow forward.
  const goToSource = useCallback(() => {
    clearRitualTimers();
    setCommitFailed(false);
    dispatch({ type: 'setError', message: null });
    dispatch({ type: 'setStatus', message: null });
    setStep('source');
  }, [clearRitualTimers]);

  const finishFlow = useCallback(
    (slotIndex: number) => {
      if (!completedRef.current) {
        completedRef.current = true;
        clearRitualTimers();
        onComplete(slotIndex, hungReplacedRef.current);
      }
      onClose();
    },
    [onComplete, onClose, clearRitualTimers],
  );

  const handleClose = () => {
    // Closing after the photo is hung still counts as done: the wall
    // already has it, only the note step is skipped.
    if (hungSlot !== null) {
      finishFlow(hungSlot);
      return;
    }
    clearRitualTimers();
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
        setPrefsSaveError(null);
      if (pendingLoadedPrefsRef.current && !prefsTouchedRef.current) {
        prefsRef.current = pendingLoadedPrefsRef.current;
        setPrefs(pendingLoadedPrefsRef.current);
      }
      pendingLoadedPrefsRef.current = null;
      setStep('source', true);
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
        dispatch({ type: 'close' });
      setFullWallChoice(null);
      setStep('source', true);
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
  }, [visible, initialIntent, aperture, developOpacity, hangProgress, flipProgress, sheetHeight, windowHeight, resetRitual]);

  // Develop light: safelight (or warm light when switched off) covers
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
  // Round 12: dim / warmth / preview ambient are shared values driven
  // withTiming, so step changes glide instead of snapping (research:
  // Reanimated interpolateColor on one progress value).
  const roomDimSv = useSharedValue(roomDimForStep('source'));
  const warmthSv = useSharedValue(0);
  const previewDimSv = useSharedValue(0);
  useEffect(() => {
    roomDimSv.value = withTiming(roomDimForStep(step), { duration: DIM_TRANSITION_MS, easing: Easing.inOut(Easing.quad) });
  }, [step, roomDimSv]);
  useEffect(() => {
    warmthSv.value = withTiming(ritualLight.safetyLightOn ? safelightWarmthForStep(step) : 0, { duration: WARMTH_TRANSITION_MS, easing: Easing.inOut(Easing.quad) });
  }, [step, ritualLight.safetyLightOn, warmthSv]);
  useEffect(() => {
    previewDimSv.value = withTiming(step === 'preview' ? previewDimTarget(lit) : 0, { duration: 460, easing: Easing.out(Easing.cubic) });
  }, [step, lit, previewDimSv]);
  const roomDimStyle = useAnimatedStyle<ViewStyle>(() => ({ opacity: roomDimSv.value + previewDimSv.value }));
  const panelLightStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: safelightDecayOpacity(1 - safelightGlow.value),
    backgroundColor: interpolateColor(warmthSv.value, [0, 1], [WARM_LIGHT_COLOR, SAFELIGHT_COLOR]),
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

  // Cinematic relay: each step enters as a camera move toward its
  // physical focus (countertop/filmstrip/tray/wall), never a card swap.
  const stageEnter = useSharedValue(1);
  useEffect(() => {
    if (!visible) return;
    stageEnter.value = 0;
    stageEnter.value = withTiming(1, {
      duration: cinematicEnterMs(step, reducedMotion),
      easing: Easing.out(Easing.cubic),
    });
  }, [visible, step, stageEnter, reducedMotion]);
  const stageEnterStyle = useAnimatedStyle<ViewStyle>(() => {
    const t = stageEnter.value;
    const enter = stageEnterTransform(t, step);
    const exit = crossfadeExitTransform(stageExit.value);
    return {
      opacity: enter.opacity * exit.opacity,
      transform: [
        { translateX: enter.translateX },
        { translateY: enter.translateY + exit.translateY },
        { scale: enter.scale * exit.scale },
      ],
    };
  });
  const transitionWashStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: transitionWashOpacity(transitionWash.value),
  }));
  const sharedPhotoStyle = useAnimatedStyle<ViewStyle>(() => {
    const relay = sharedPhotoRelay(transitionWash.value);
    return { opacity: relay.opacity, transform: [{ translateY: relay.translateY }, { scale: relay.scale }] };
  });
  useEffect(() => {
    if (!visible || step !== 'develop' || reducedMotion) return;
    dustClock.value = 0;
    dustClock.value = withRepeat(withTiming(1, { duration: 14000, easing: Easing.linear }), -1);
    return () => cancelAnimation(dustClock);
  }, [visible, step, reducedMotion, dustClock]);
  const grainStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: developGrainOpacity(developReveal.value),
  }));
  const vignetteStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: developVignetteOpacity(developReveal.value),
  }));
  const warmOverlayStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: developExposure(developReveal.value).warmOverlay,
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
  const hangCardStyle = useAnimatedStyle<ViewStyle>(() => {
    const sway = hangSway(hangProgress.value);
    return {
      opacity: interpolate(hangProgress.value, [0, 0.25, 1], [0, 1, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: sway.translateY },
        { rotate: `${sway.rotate}deg` },
        { scale: sway.scale },
      ],
    };
  });
  const hangShadowStyle = useAnimatedStyle<ViewStyle>(() => {
    const shadow = hangShadow(hangProgress.value);
    return { opacity: shadow.opacity, transform: [{ translateX: shadow.translateX }, { scaleX: shadow.scaleX }] };
  });
  const flipFrontStyle = useAnimatedStyle<ViewStyle>(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${noteFlipFaces(flipProgress.value).frontDeg}deg` }],
  }));
  const flipBackStyle = useAnimatedStyle<ViewStyle>(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${noteFlipFaces(flipProgress.value).backDeg}deg` }],
  }));
  const flipShadowStyle = useAnimatedStyle<ViewStyle>(() => {
    const shadow = noteFlipShadow(flipProgress.value);
    return { opacity: shadow.opacity, transform: [{ scaleX: shadow.scaleX }] };
  });

  // Develop step engine: the reveal advances on its own timer; skip
  // accelerates it to its end instead of cutting it. Either way the
  // commit goes through the real upload chain (commitRef below),
  // whose stages are time-bounded in the provider.
  const commitRef = useRef<(() => Promise<void>) | null>(null);
  const setProgress = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    ritualProgressRef.current = clamped;
    setRitualProgress(clamped);
    return clamped;
  }, []);

  // Develop: the image surfaces over <=6s under the safelight/warm
  // light; dragging the tray speeds it up, then it commits straight
  // to the wall.
  useEffect(() => {
    if (step !== 'develop' || !visible) return;
    setProgress(0);
    developReveal.value = 0;
    setCommitFailed(false);
    const duration = RITUAL_DURATIONS_MS.develop;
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
        void commitRef.current?.();
      }
    }, 50);
    return () => {
      if (ritualIntervalRef.current) clearInterval(ritualIntervalRef.current);
    };
  }, [step, visible, developReveal, setProgress]);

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
  // Skip: accelerate the develop reveal to its end (200ms), then
  // commit. Nothing is cut mid-flight and no upload is faked; while
  // a commit is in flight the button is disabled (see render), so
  // skip can never be a dead button again.
  const skipCurrentStep = useCallback(() => {
    if (step !== 'develop' || sessionRef.current.developing) return;
    const remaining = (1 - ritualProgressRef.current) * RITUAL_DURATIONS_MS.develop;
    const accelerateMs = skipAccelerationMs(remaining);
    clearRitualTimers();
    setProgress(1);
    developReveal.value = withTiming(1, { duration: Math.max(accelerateMs, 1) });
    const generation = ritualGenerationRef.current;
    ritualTimerRef.current = setTimeout(() => {
      if (ritualGenerationRef.current !== generation) return;
      void commitRef.current?.();
    }, accelerateMs + 30);
  }, [step, clearRitualTimers, setProgress, developReveal]);

  const developRevealStyle = useAnimatedStyle<ViewStyle>(() => ({
    opacity: interpolate(developReveal.value, [0, 1], [0.06, 1], Extrapolation.CLAMP),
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
      // Provider stages are time-bounded; a hang becomes a visible
      // failure with the draft kept, never an endless 正在冲印.
      const result = await onSubmit({
        sourceType,
        sourceId: selectedSourceId,
        photoUrl,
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
        // retry button whose label matches the re-commit action —
        // not a leftover 跳过.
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

  return (
    <Modal transparent animationType="slide" visible onRequestClose={handleClose}>
      <AnimatedStageView pointerEvents="none" style={[styles.roomDimOverlay, roomDimStyle]} />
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

            {step === 'develop' ? (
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

            <AnimatedStageView style={[{ transformOrigin: focusCamera(step).origin } as ViewStyle, stageEnterStyle]}>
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
                <Text style={[styles.modeHint, { color: tokens.textSecondary }]}>
                  选一张，安全灯下显影，就挂上墙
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
                    {memoryChoices.map((choice, index) => (
                      <AnimatedStageView key={choice.sourceId} entering={reducedMotion ? undefined : FadeInRight.delay(filmstripDelayMs(index, reducedMotion)).duration(440).easing(Easing.out(Easing.cubic))} style={styles.circleCellWrap}>
                      <Pressable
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
                      </AnimatedStageView>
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
                    label="开始冲印"
                    onPress={() => {
                      dispatch({ type: 'setError', message: null });
                      setStep('develop');
                    }}
                  />
                </View>
              </>
            ) : step === 'develop' ? (
              <>
                <Text style={[styles.stepHint, { color: tokens.textSecondary }]}>
                  相纸在显影盘里慢慢显出来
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
                              blurRadius={developExposure(ritualProgress).blur}
                            />
                          </AnimatedStageView>
                        ) : null}
                        <View pointerEvents="none" style={styles.trayLiquid} />
                        <AnimatedStageView pointerEvents="none" style={[styles.developWarm, warmOverlayStyle]} />
                        <AnimatedStageView pointerEvents="none" style={[styles.developGrain, grainStyle]}>
                          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
                            {grainDots().map((d, i) => (
                              <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill={i % 2 ? '#FFF3DF' : '#1C0E06'} opacity={d.a} />
                            ))}
                          </Svg>
                        </AnimatedStageView>
                        <AnimatedStageView pointerEvents="none" style={[styles.developVignette, vignetteStyle]}>
                          <Svg width="100%" height="100%">
                            <Defs>
                              <RadialGradient id="darkroomVignette" cx="50%" cy="46%" r="72%">
                                {VIGNETTE_STOPS.map((stop) => (
                                  <Stop key={stop.offset} offset={stop.offset} stopColor="#140804" stopOpacity={stop.opacity} />
                                ))}
                              </RadialGradient>
                            </Defs>
                            <Rect x="0" y="0" width="100%" height="100%" fill="url(#darkroomVignette)" />
                          </Svg>
                        </AnimatedStageView>
                        {dustMotes(14).map((mote, i) => (
                          <DustMote key={i} mote={mote} clock={dustClock} warmth={safelightWarmthForStep(step)} />
                        ))}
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
                    <PrimaryButton
                      flex
                      label={developing ? '正在冲印上墙…' : '跳过'}
                      disabled={developing}
                      onPress={skipCurrentStep}
                    />
                  )}
                </View>
              </>
            ) : step === 'hang' ? (
              <>
                <View style={styles.hangStage}>
                  <View style={styles.hangRope} />
                  <AnimatedStageView pointerEvents="none" style={[styles.hangShadow, hangShadowStyle]} />
                  <AnimatedStageView style={[styles.hangCard, { transformOrigin: HANG_PIVOT_ORIGIN } as ViewStyle, hangCardStyle]}>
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
                <View style={styles.flipStage}>
                  <AnimatedStageView pointerEvents="none" style={[styles.flipShadow, flipShadowStyle]} />
                  <AnimatedStageView pointerEvents="none" style={[styles.flipFront, flipFrontStyle]}>
                    {photoUrl ? <Image source={{ uri: photoUrl }} style={styles.flipFrontPhoto} resizeMode="cover" /> : null}
                    <View style={styles.hangCardFoot} />
                  </AnimatedStageView>
                  <AnimatedStageView style={[styles.noteCard, styles.flipBack, flipBackStyle]}>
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
                </View>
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
            </AnimatedStageView>
            </KeyboardAwareScrollView>
            <AnimatedStageView pointerEvents="none" style={[styles.transitionWash, transitionWashStyle]} />
            {photoUrl ? (
              <AnimatedStageView pointerEvents="none" style={[styles.sharedPhoto, sharedPhotoStyle]}>
                <Image source={{ uri: photoUrl }} style={styles.sharedPhotoImage} resizeMode="cover" />
              </AnimatedStageView>
            ) : null}
            {/* Safelight (warm amber-red) or plain warm light, panel
                only; the countertop nightlight mirrors it in the room. */}
            {ritualLight.safetyLightOn || ritualLight.warmLight ? (
              <AnimatedStageView
                pointerEvents="none"
                style={[styles.panelLightOverlay, panelLightStyle]}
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
  roomDimOverlay: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    backgroundColor: 'rgba(10, 6, 3, 1)',
  },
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
  circleCellWrap: { flex: 1 },
  circleCell: {
    flex: 1,
    width: '100%',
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
  hangShadow: {
    position: 'absolute', top: 196, width: 150, height: 18, borderRadius: 99,
    backgroundColor: 'rgba(0,0,0,1)',
  },
  hangClip: {
    width: 26,
    height: 13,
    shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 3,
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
  flipStage: { position: 'relative' },
  flipShadow: {
    position: 'absolute', left: '18%', right: '18%', bottom: -8, height: 16,
    borderRadius: 99, backgroundColor: 'rgba(0,0,0,1)',
  },
  flipFront: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 2,
    borderRadius: 12, backgroundColor: '#FFF9EE', padding: 10,
    backfaceVisibility: 'hidden', alignItems: 'center',
  },
  flipFrontPhoto: { width: '100%', flex: 1, borderRadius: 6 },
  flipBack: { backfaceVisibility: 'hidden' },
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
  transitionWash: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    borderRadius: 24, backgroundColor: 'rgba(255, 176, 102, 1)',
  },
  sharedPhoto: {
    position: 'absolute', alignSelf: 'center', top: '38%', width: 92, height: 92,
    borderRadius: 10, backgroundColor: '#FFF9EE', padding: 5,
    shadowColor: '#000000', shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  sharedPhotoImage: { width: '100%', height: '100%', borderRadius: 6 },
  panelLightOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 24,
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
  dustMote: { position: 'absolute', borderRadius: 99, backgroundColor: 'rgba(255,214,170,0.9)' },
  developGrain: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  developWarm: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(196, 90, 40, 1)' },
  developVignette: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  trayLiquid: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 34,
    backgroundColor: 'rgba(196, 120, 60, 0.28)',
  },
});
