import { Ionicons } from '@expo/vector-icons';
import { useDoll } from '@/doll/DollProvider';
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import * as ExpoRouter from 'expo-router';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  BackHandler,
  findNodeHandle,
  type GestureResponderEvent,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useOptionalAuth } from '@/auth/AuthContext';
import { PageHeader, Screen, useSharedStyles } from '@/components/AppChrome';
import {
  CAPSULE_FOCUS_DURATION_MS,
  CapsuleBottleView,
} from '@/components/emotion/CapsuleBottleView';
import {
  CapsuleSeaBackground,
  useCapsuleSeaClock,
} from '@/components/emotion/CapsuleSeaBackground';
import { CapsuleUnsealSheet } from '@/components/emotion/CapsuleUnsealSheet';
import { CtaTopHighlight } from '@/components/ui/CtaTopHighlight';
import {
  bottleColorForState,
  bottleStateFor,
  capsuleBottleFromMemory,
  capsuleStateLabel,
  classifyCapsuleSea,
  createWelcomeCapsule,
  formatCapsuleDuration,
  splitSeabedForRender,
  type CapsuleBottle,
} from '@/components/emotion/capsuleSea';
import {
  layoutCapsuleSceneLayer,
  type SeaLayer,
} from '@/components/emotion/capsuleSeaLayout';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import { BreathingFeatheredAsset } from '@/components/ui/BreathingFeatheredAsset';
import { useVoicePlayback } from '@/messages/useVoicePlayback';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

const RECORD_HOLD_MS = 60;

// v4-08：弹窗居中用首页同款胶囊资产；v4 fixup B 资产已转透明底，normal 渲染。
const ARTIFACT_CAPSULE_LIGHT = require('../../../assets/home/artifact-capsule-light.png');
const ARTIFACT_CAPSULE_DARK = require('../../../assets/home/artifact-capsule-dark.png');

/**
 * 聚焦回调（同首页先例）：Jest 的 expo-router mock 没有 useFocusEffect
 * 时退回 mount effect，真机走聚焦回调——失焦暂停海景共享时钟。
 */
function useFallbackFocusEffect(effect: () => void) {
  useEffect(effect, [effect]);
}

const useOptionalFocusEffect: (effect: () => void) => void =
  (ExpoRouter as { useFocusEffect?: (effect: () => void) => void })
    .useFocusEffect ?? useFallbackFocusEffect;

export function resolveCapsuleVoiceCancel(dy: number): boolean {
  return dy <= -45;
}

function gesturePageY(event: GestureResponderEvent): number | null {
  const { pageY, touches } = event.nativeEvent;
  if (typeof pageY === 'number') return pageY;
  const touchY = touches?.[0]?.pageY;
  return typeof touchY === 'number' ? touchY : null;
}

export default function CapsuleScreen() {
  const { colors: themeColors, theme, isDark } = useTheme();
  const dynamicShared = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors, theme), [themeColors, theme]);
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const {
    capsuleInput,
    setCapsuleInput,
    capsuleVoiceReady,
    capsuleVoiceAudio,
    setCapsuleVoiceTranscript,
    setCapsuleResult,
    commonMemories,
  } = usePrototype();
  const auth = useOptionalAuth();
  const audioRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const recorder = useMemo(
    () => createExpoVoiceRecorder(audioRecorder),
    [audioRecorder],
  );
  const { player: voicePlayer, status: voiceStatus } = useVoicePlayback();
  const { authorizeDollPlayback } = useDoll();
  const [voiceStage, setVoiceStage] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [cancelZone, setCancelZone] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // ---- 漂流瓶海状态 ----
  const [tab, setTab] = useState<'incoming' | 'mine'>('incoming');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selected, setSelected] = useState<CapsuleBottle | null>(null);
  const [openedIds, setOpenedIds] = useState<ReadonlySet<string>>(new Set());
  const [openedAtById, setOpenedAtById] = useState<ReadonlyMap<string, string>>(new Map());
  const [listenedIds, setListenedIds] = useState<ReadonlySet<string>>(new Set());
  const [yearbookOpen, setYearbookOpen] = useState(false);
  // 票05 点击两段状态机：panorama(null) → focused(id) → unseal(selected)；
  // returning 为拉回全景的反向动画期（信息条淡出、胶囊退回原位）。
  const [focus, setFocus] = useState<{ id: string; phase: 'focused' | 'returning' } | null>(
    null,
  );
  const [sceneSize, setSceneSize] = useState({ width: 0, height: 0 });
  const [reduceMotion, setReduceMotion] = useState(
    () =>
      Platform.OS === 'web' &&
      typeof globalThis.window !== 'undefined' &&
      typeof globalThis.window.matchMedia === 'function' &&
      globalThis.window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const focusProgress = useSharedValue(0);
  const infoSummaryRef = useRef<React.ElementRef<typeof View>>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dollBusy, setDollBusy] = useState(false);
  const [loadedBottleUri, setLoadedBottleUri] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast || process.env.JEST_WORKER_ID) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const bottles = useMemo<CapsuleBottle[]>(
    () =>
      commonMemories
        .filter((entry) => entry.kind === 'capsule')
        .map((entry) => {
          const bottle = capsuleBottleFromMemory(entry);
          return {
            ...bottle,
            opened: bottle.opened || openedIds.has(bottle.id),
            openedAt: openedAtById.get(bottle.id) ?? bottle.openedAt ?? null,
            listened: bottle.listened || listenedIds.has(bottle.id),
          };
        }),
    [commonMemories, openedIds, openedAtById, listenedIds],
  );
  const [nowMs] = useState(() => Date.now());
  const sea = useMemo(() => classifyCapsuleSea(bottles, nowMs), [bottles, nowMs]);
  const incomingTotal = sea.surface.length + sea.shallows.length + sea.seabed.length;
  const seabedRender = useMemo(() => splitSeabedForRender(sea.seabed), [sea.seabed]);
  // 空态（Gemini 采纳批）：访客且海里全空时漂 1 枚欢迎瓶，可完整体验拆封；
  // 登录全空只留无框轻文案。欢迎瓶拆封状态走同一 openedIds/openedAt 会话态。
  const isGuest = !auth || auth.guestMode || !auth.user;
  const welcomeBottle = useMemo<CapsuleBottle | null>(() => {
    if (incomingTotal !== 0 || !isGuest) return null;
    const welcome = createWelcomeCapsule(nowMs);
    return {
      ...welcome,
      opened: openedIds.has(welcome.id),
      openedAt: openedAtById.get(welcome.id) ?? null,
    };
  }, [incomingTotal, isGuest, nowMs, openedIds, openedAtById]);
  const surfaceItems = welcomeBottle ? [welcomeBottle] : sea.surface;

  // 海景共享时钟：失焦 / 弹窗打开 / 切到「我寄出的」时暂停，回焦恢复。
  const [seaFocused, setSeaFocused] = useState(true);
  useOptionalFocusEffect(
    useCallback(() => {
      setSeaFocused(true);
      return () => setSeaFocused(false);
    }, []),
  );
  const seaClock = useCapsuleSeaClock(
    seaFocused && tab === 'incoming' && !drawerOpen && !selected,
  );

  const clearFocusImmediate = useCallback(() => {
    setFocus(null);
  }, []);

  const returnToPanorama = useCallback(() => {
    if (!focus || focus.phase === 'returning') return;
    if (process.env.JEST_WORKER_ID) {
      clearFocusImmediate();
      return;
    }
    setFocus({ id: focus.id, phase: 'returning' });
  }, [focus, clearFocusImmediate]);

  // 推近进度由状态机 phase 驱动：focused 0→1、returning 1→0（450ms 缓出），
  // returning 完成才真正回 panorama；panorama 直接归零。
  useEffect(() => {
    if (!focus) {
      cancelAnimation(focusProgress);
      focusProgress.value = 0;
      return;
    }
    if (process.env.JEST_WORKER_ID) {
      focusProgress.value = focus.phase === 'focused' ? 1 : 0;
      return;
    }
    if (focus.phase === 'focused') {
      focusProgress.value = 0;
      focusProgress.value = withTiming(1, {
        duration: CAPSULE_FOCUS_DURATION_MS,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      focusProgress.value = withTiming(
        0,
        { duration: CAPSULE_FOCUS_DURATION_MS, easing: Easing.out(Easing.cubic) },
        (finished) => {
          if (finished) runOnJS(setFocus)(null);
        },
      );
    }
  }, [focus, focusProgress]);

  const openBottle = useCallback(
    (bottle: CapsuleBottle) => {
      // 第二段才拆封（首点只推近）：点开即视为已拆封、转余烬；
      // 浮力定律记拆开时刻，24h 内留海面余温后缓降。进浮层即回全景态。
      clearFocusImmediate();
      setOpenedIds((current) => new Set(current).add(bottle.id));
      setOpenedAtById((current) =>
        current.has(bottle.id) ? current : new Map(current).set(bottle.id, new Date().toISOString()),
      );
      setSelected(bottle);
    },
    [clearFocusImmediate],
  );

  const handleCapsulePress = useCallback(
    (bottle: CapsuleBottle) => {
      if (focus?.phase === 'returning') return;
      if (focus?.phase === 'focused') {
        // 再点同一枚：未拆拆封、已拆/归档打开查看（同一浮层）；
        // 点到其它胶囊等价点空白，拉回全景。
        if (focus.id === bottle.id) openBottle(bottle);
        else returnToPanorama();
        return;
      }
      // 首点只推近居中 + 信息条，不标记已拆封。
      setFocus({ id: bottle.id, phase: 'focused' });
    },
    [focus, openBottle, returnToPanorama],
  );

  // 减少动态效果：Web 媒体查询 / 原生 Reduce Motion，推近改淡入淡出。
  useEffect(() => {
    if (Platform.OS === 'web') {
      if (
        typeof globalThis.window === 'undefined' ||
        typeof globalThis.window.matchMedia !== 'function'
      ) {
        return undefined;
      }
      const query = globalThis.window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (event: MediaQueryListEvent) => setReduceMotion(event.matches);
      query.addEventListener?.('change', onChange);
      return () => query.removeEventListener?.('change', onChange);
    }
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!cancelled) setReduceMotion(enabled);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  // Android 返回键：推近态先拉回全景，全景态不拦截（照常返回上一页）。
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (focus?.phase === 'focused') {
        returnToPanorama();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [focus, returnToPanorama]);

  // 推近后无障碍焦点移到信息条汇总，返回钮与主钮紧随其后可达。
  useEffect(() => {
    if (focus?.phase !== 'focused' || Platform.OS === 'web') return;
    try {
      const node = findNodeHandle(infoSummaryRef.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    } catch {
      // 焦点转移失败不阻断推近本身。
    }
  }, [focus]);

  const vignetteStyle = useAnimatedStyle(() => ({ opacity: focusProgress.value }));
  const infoBarStyle = useAnimatedStyle(
    () => ({
      opacity: focusProgress.value,
      transform: [{ translateY: reduceMotion ? 0 : (1 - focusProgress.value) * 16 }],
    }),
    [reduceMotion],
  );
  const focusedBottle = focus
    ? (bottles.find((bottle) => bottle.id === focus.id) ??
      (welcomeBottle?.id === focus.id ? welcomeBottle : null))
    : null;
  const focusedState = focusedBottle ? bottleStateFor(focusedBottle) : null;
  const focusedStatusLabel = focusedState ? capsuleStateLabel(focusedState) : '';
  const focusedMainLabel = focusedState === 'unopened' ? '拆开这枚胶囊' : '打开查看';

  const handlePlayOnDoll = useCallback(async () => {
    if (!selected || dollBusy) return;
    setDollBusy(true);
    try {
      await authorizeDollPlayback(selected.sourceId);
      setListenedIds((current) => new Set(current).add(selected.id));
      setSelected(null);
      showToast('已授权玩偶播放，5 分钟内有效');
    } catch {
      showToast('玩偶播放授权失败，请稍后再试');
    } finally {
      setDollBusy(false);
    }
  }, [selected, dollBusy, authorizeDollPlayback, showToast]);

  const handlePlayOnPhone = useCallback(() => {
    if (!selected) return;
    if (!selected.audioUri) {
      // 演示数据与旧条目没有原声音频：不编造播放，只给轻量提示。
      showToast('这枚胶囊没有可直接播放的原声（演示数据仅含文字）');
      return;
    }
    if (voiceStatus.playing && loadedBottleUri === selected.audioUri) {
      voicePlayer.pause();
      return;
    }
    if (loadedBottleUri !== selected.audioUri || voiceStatus.didJustFinish) {
      voicePlayer.replace(selected.audioUri);
      setLoadedBottleUri(selected.audioUri);
    }
    voicePlayer.play();
    setListenedIds((current) => new Set(current).add(selected.id));
    setSelected(null);
    showToast('正在手机上播放');
  }, [selected, voiceStatus.playing, voiceStatus.didJustFinish, loadedBottleUri, voicePlayer, showToast]);

  const closeDrawer = useCallback(() => {
    if (voiceStage !== 'idle') return;
    setDrawerOpen(false);
  }, [voiceStage]);

  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef(false);
  const cancelZoneRef = useRef(false);
  const startYRef = useRef(0);
  const lastDyRef = useRef(0);

  const clearRecordingTimers = useCallback(() => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    holdTimerRef.current = null;
    timerRef.current = null;
  }, []);

  useEffect(
    () => () => {
      clearRecordingTimers();
      recordingRef.current = false;
      void recorder.cancel().catch(() => undefined);
    },
    [clearRecordingTimers, recorder],
  );

  const startInlineRecording = useCallback(async (): Promise<boolean> => {
    if (!auth) {
      router.push({
        pathname: '/private-vent/voice',
        params: { target: 'capsule' },
      });
      return false;
    }
    Keyboard.dismiss();
    voicePlayer.pause();
    setVoiceError(null);
    const granted = await recorder.requestPermission();
    if (!granted) {
      setVoiceError('没有麦克风权限，请在系统设置中允许录音。');
      return false;
    }
    await recorder.start();
    recordingRef.current = true;
    startedAtRef.current = Date.now();
    setRecordingSeconds(0);
    setVoiceStage('recording');
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      if (!recordingRef.current || !startedAtRef.current) return;
      const status = recorder.getStatus?.();
      const elapsed = status?.duration_ms ?? Date.now() - startedAtRef.current;
      setRecordingSeconds(Math.max(0, Math.floor(elapsed / 1000)));
    }, 200);
    return true;
  }, [auth, recorder, voicePlayer]);

  const finishRecording = useCallback(
    async (shouldCancel: boolean) => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      clearRecordingTimers();
      const elapsed = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
      startedAtRef.current = null;
      setCancelZone(false);
      cancelZoneRef.current = false;
      setRecordingSeconds(0);

      if (shouldCancel) {
        await recorder.cancel().catch(() => undefined);
        setVoiceStage('idle');
        return;
      }

      if (!auth) {
        setVoiceStage('idle');
        return;
      }

      let audio;
      try {
        audio = await recorder.stop();
      } catch {
        setVoiceStage('idle');
        setVoiceError('结束录音时出现问题，请再录一次。');
        return;
      }

      const effectiveDurationMs = Math.max(audio.duration_ms, elapsed);
      if (effectiveDurationMs < 1000) {
        await recorder.discard(audio).catch(() => undefined);
        setVoiceStage('idle');
        setVoiceError('说话时间太短，请按住至少说满 1 秒。');
        return;
      }

      setVoiceStage('transcribing');
      setVoiceError(null);
      let kept = false;
      try {
        const transport = createSpeechToTextTransport(auth.request);
        const result = await transport.transcribe(
          { ...audio, duration_ms: effectiveDurationMs },
          () => undefined,
        );
        const transcript = result.transcript.trim();
        if (!transcript) {
          setVoiceError('没有识别到清晰的语音内容，请再试一次。');
        } else {
          kept = true;
          const prevUri = capsuleVoiceAudio?.uri;
          setCapsuleVoiceTranscript(transcript, effectiveDurationMs, {
            uri: audio.uri,
            contentType: audio.content_type,
            sizeBytes: audio.size_bytes,
            fileName: `capsule-${Date.now()}.m4a`,
          });
          if (prevUri && prevUri !== audio.uri) {
            void recorder
              .discard({
                uri: prevUri,
                content_type: audio.content_type,
                size_bytes: 0,
                duration_ms: 0,
              })
              .catch(() => undefined);
          }
        }
      } catch {
        setVoiceError('这段语音没有成功转成文字，请重试。');
      } finally {
        if (!kept) {
          await recorder.discard(audio).catch(() => undefined);
        }
        setVoiceStage('idle');
      }
    },
    [auth, capsuleVoiceAudio, clearRecordingTimers, recorder, setCapsuleVoiceTranscript],
  );

  const handleVoiceGrant = (event: GestureResponderEvent) => {
    if (voiceStage === 'transcribing') return;
    if (!auth) {
      router.push({
        pathname: '/private-vent/voice',
        params: { target: 'capsule' },
      });
      return;
    }
    startYRef.current = gesturePageY(event) ?? 0;
    lastDyRef.current = 0;
    setVoiceArmed(true);
    setCancelZone(false);
    cancelZoneRef.current = false;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(async () => {
      holdTimerRef.current = null;
      const started = await startInlineRecording();
      if (started) {
        const nextCancel = resolveCapsuleVoiceCancel(lastDyRef.current);
        cancelZoneRef.current = nextCancel;
        setCancelZone(nextCancel);
      } else {
        setVoiceArmed(false);
      }
    }, RECORD_HOLD_MS);
  };

  const handleVoiceMove = (event: GestureResponderEvent) => {
    const pageY = gesturePageY(event);
    if (pageY === null) return;
    const dy = pageY - startYRef.current;
    lastDyRef.current = dy;
    if (!recordingRef.current) return;
    const nextCancel = resolveCapsuleVoiceCancel(dy);
    if (cancelZoneRef.current !== nextCancel) {
      cancelZoneRef.current = nextCancel;
      setCancelZone(nextCancel);
    }
  };

  const handleVoiceRelease = () => {
    const stillWaitingHold = holdTimerRef.current !== null;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
    setVoiceArmed(false);
    if (!recordingRef.current) {
      if (stillWaitingHold && auth) {
        setVoiceError('说话时间太短，请按住语音按钮说话。');
      }
      return;
    }
    void finishRecording(cancelZoneRef.current);
  };

  const handleVoiceTerminate = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
    setVoiceArmed(false);
    void finishRecording(true);
  };

  const confirmedText = capsuleVoiceReady ? capsuleInput.trim() : '';
  const canGenerate =
    capsuleVoiceReady && confirmedText.length > 0 && voiceStage === 'idle';

  // 按住录音时的脉冲扩散波纹（ui.md §8）：手指导通期间循环扩散。
  const [holdRipple] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    if (!(voiceArmed || voiceStage === 'recording')) return undefined;
    holdRipple.setValue(0);
    const loop = Animated.loop(
      Animated.timing(holdRipple, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [voiceArmed, voiceStage, holdRipple]);


  // 纵深海景一层：无分区标题/计数器，胶囊按百分比安全带锚定绝对定位。
  const renderSeaLayer = (layer: SeaLayer, items: CapsuleBottle[]) => {
    const spots = layoutCapsuleSceneLayer(layer, items.map((item) => item.id));
    const layerHasFocused = focus !== null && items.some((item) => item.id === focus.id);
    return (
      <View
        key={layer}
        pointerEvents="box-none"
        style={[styles.seaLayer, { zIndex: layerHasFocused ? 10 : 1 }]}
      >
        {items.map((bottle, index) => {
          const isFocused = focus?.id === bottle.id;
          const spotX = spots[index].x * sceneSize.width;
          const spotY = spots[index].y * sceneSize.height;
          return (
            <View
              key={bottle.id}
              pointerEvents="box-none"
              style={[
                styles.capsuleSpot,
                {
                  left: `${spots[index].x * 100}%`,
                  top: `${spots[index].y * 100}%`,
                  zIndex: isFocused ? 10 : 1,
                },
              ]}
            >
              <CapsuleBottleView
                bottle={bottle}
                isDark={isDark}
                layer={layer}
                phase={spots[index].phase}
                totalCount={incomingTotal}
                clock={seaClock}
                focus={!focus ? 'panorama' : isFocused ? 'focused' : 'receded'}
                focusProgress={focusProgress}
                focusTranslateX={sceneSize.width / 2 - spotX}
                focusTranslateY={sceneSize.height * 0.42 - spotY}
                reduceMotion={reduceMotion}
                nowMs={nowMs}
                onPress={handleCapsulePress}
              />
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <Screen scroll={false} padded={false} bottomInset={false}>
      <KeyboardAvoidingView
        style={[
          styles.flex,
          {
            paddingBottom: manualKeyboardPadding(
              Platform.OS,
              keyboardMetrics.visible,
              keyboardMetrics.height,
            ),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.flex}>
          <View style={styles.seaPage}>
          <View style={styles.chromeOverlay}>
          <PageHeader
            title="情感胶囊"
            subtitle={'漂流瓶海 · 每一枚心事都有深度'}
          />

          <View style={styles.tabRow}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'incoming' }}
              onPress={() => {
                clearFocusImmediate();
                setTab('incoming');
              }}
              style={[styles.tab, tab === 'incoming' && styles.tabActive]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: tab === 'incoming' ? theme.text.onCta : theme.text.primary },
                ]}
              >
                TA 寄来的海
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'mine' }}
              onPress={() => {
                clearFocusImmediate();
                setTab('mine');
              }}
              style={[styles.tab, tab === 'mine' && styles.tabActive]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: tab === 'mine' ? theme.text.onCta : theme.text.primary },
                ]}
              >
                我寄出的
              </Text>
            </Pressable>
          </View>

          </View>
              <View
                testID="capsule-sea-scene"
                style={styles.seaScene}
                onLayout={(event) => {
                  const { width, height } = event.nativeEvent.layout;
                  setSceneSize((current) =>
                    Math.abs(current.width - width) > 1 ||
                    Math.abs(current.height - height) > 1
                      ? { width, height }
                      : current,
                  );
                }}
              >
                <CapsuleSeaBackground isDark={isDark} clock={seaClock} dense={incomingTotal > 20} />
                {renderSeaLayer('surface', surfaceItems)}
                {renderSeaLayer('shallows', sea.shallows)}
                {renderSeaLayer('seabed', seabedRender.rendered)}
                {incomingTotal === 0 ? (
                  <View pointerEvents="none" style={styles.emptySeaOverlay}>
                    <Text
                      style={[
                        styles.emptySeaText,
                        { color: isDark ? 'rgba(240,222,198,0.62)' : 'rgba(110,82,56,0.62)' },
                      ]}
                    >
                      海面很静，风正吹向 TA 的方向
                    </Text>
                  </View>
                ) : null}
                {tab === 'incoming' && sea.seabed.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`年轮册，海底共 ${sea.seabed.length} 枚`}
                    onPress={() => {
                      clearFocusImmediate();
                      setYearbookOpen((prev) => !prev);
                    }}
                    style={[
                      styles.yearbookEntry,
                      {
                        backgroundColor: isDark
                          ? 'rgba(38,28,19,0.68)'
                          : 'rgba(255,250,244,0.82)',
                        borderColor: isDark
                          ? 'rgba(255,218,170,0.22)'
                          : 'rgba(255,255,255,0.92)',
                      },
                    ]}
                  >
                    <Ionicons name="book-outline" size={14} color={theme.text.accent} />
                    <Text style={[styles.yearbookText, { color: theme.text.accent }]}>
                      {`年轮册 ${yearbookOpen ? '▾' : '›'}`}
                    </Text>
                  </Pressable>
                ) : null}
                {yearbookOpen ? (
                  <View
                    style={[
                      styles.yearbookPanel,
                      {
                        backgroundColor: isDark ? 'rgba(24,16,9,0.92)' : 'rgba(255,251,244,0.94)',
                        borderColor: theme.border.subtle,
                      },
                    ]}
                  >
                    <ScrollView showsVerticalScrollIndicator={false}>
                      <View style={styles.yearbookList}>
                        {seabedRender.yearbook.map((bottle) => (
                          <View key={bottle.id} style={styles.yearbookRow}>
                            <View
                              style={[
                                styles.yearbookDot,
                                { backgroundColor: bottleColorForState(bottleStateFor(bottle), isDark) },
                              ]}
                            />
                            <Text style={[styles.yearbookRowText, { color: theme.text.primary }]}>
                              {bottle.dateLabel} · {bottle.senderName} ·{' '}
                              {formatCapsuleDuration(bottle.durationSeconds)} ·{' '}
                              {capsuleStateLabel(bottleStateFor(bottle))}
                            </Text>
                          </View>
                        ))}
                      </View>
                    </ScrollView>
                  </View>
                ) : null}
                {focus ? (
                  <>
                    {/* 暗角退后：其余胶囊与海景降透明微缩（无真 blur）。 */}
                    <Reanimated.View
                      pointerEvents="none"
                      testID="capsule-focus-vignette"
                      style={[styles.focusVignette, vignetteStyle]}
                    >
                      <LinearGradient
                        colors={[
                          'rgba(0,0,0,0)',
                          isDark ? 'rgba(4,8,16,0.5)' : 'rgba(96,64,32,0.3)',
                          isDark ? 'rgba(4,8,16,0.5)' : 'rgba(96,64,32,0.3)',
                        ]}
                        locations={[0, 0.16, 1]}
                        style={StyleSheet.absoluteFill}
                      />
                    </Reanimated.View>
                    <Pressable
                      testID="capsule-focus-blank"
                      accessible={false}
                      onPress={returnToPanorama}
                      style={styles.focusBlank}
                    />
                  </>
                ) : null}
                {focus && focusedBottle ? (
                  <Reanimated.View
                    testID="capsule-focus-info"
                    pointerEvents={focus.phase === 'returning' ? 'none' : 'auto'}
                    style={[
                      styles.focusInfo,
                      {
                        backgroundColor: isDark
                          ? 'rgba(30,20,11,0.92)'
                          : 'rgba(255,251,244,0.94)',
                        borderColor: theme.border.subtle,
                      },
                      infoBarStyle,
                    ]}
                  >
                    <View style={styles.focusInfoRow}>
                      <View
                        ref={infoSummaryRef}
                        accessible
                        accessibilityLabel={`胶囊信息：${focusedBottle.senderName}，${focusedBottle.durationSeconds}秒，${focusedBottle.dateLabel}，${focusedStatusLabel}${focusedBottle.demo ? '，演示胶囊' : ''}`}
                        style={styles.focusInfoCopy}
                      >
                        <Text style={[styles.focusMeta, { color: theme.text.primary }]}>
                          {`${focusedBottle.senderName} · ${formatCapsuleDuration(focusedBottle.durationSeconds)} · ${focusedBottle.dateLabel}`}
                        </Text>
                        <View style={styles.focusChipRow}>
                          <View
                            style={[
                              styles.focusChip,
                              { borderColor: theme.accent.outlineBtnBorder },
                            ]}
                          >
                            <Text
                              style={[styles.focusChipText, { color: theme.text.secondary }]}
                            >
                              {focusedStatusLabel}
                            </Text>
                          </View>
                          {focusedBottle.demo ? (
                            <View
                              style={[
                                styles.focusChip,
                                { borderColor: theme.accent.outlineBtnBorder },
                              ]}
                            >
                              <Text
                                style={[styles.focusChipText, { color: theme.text.secondary }]}
                              >
                                演示胶囊
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="返回全景"
                        onPress={returnToPanorama}
                        style={styles.focusClose}
                      >
                        <Ionicons name="close" size={18} color={theme.text.secondary} />
                      </Pressable>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={focusedMainLabel}
                      onPress={() => handleCapsulePress(focusedBottle)}
                      style={({ pressed }) => [
                        styles.focusMain,
                        { backgroundColor: theme.accent.cta[1] },
                        theme.shadow.ctaBloom,
                        pressed && styles.capsuleCtaPressed,
                      ]}
                    >
                      <LinearGradient
                        colors={theme.accent.cta}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
                      />
                      <CtaTopHighlight />
                      <Text style={[styles.focusMainText, { color: theme.text.onCta }]}>
                        {focusedMainLabel}
                      </Text>
                    </Pressable>
                  </Reanimated.View>
                ) : null}
              </View>
            {tab === 'mine' ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={[
                  styles.mineScroll,
                  {
                    backgroundColor: isDark
                      ? 'rgba(24,16,9,0.78)'
                      : 'rgba(255,251,244,0.82)',
                  },
                ]}
              >
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: isDark ? '#F4C482' : '#8A5A2B' }]}>
                  我寄出的胶囊
                </Text>
                <Text style={[styles.sectionCount, { color: theme.text.secondary }]}>
                  {sea.mine.length} 枚
                </Text>
              </View>
              {sea.mine.length === 0 ? (
                <Text style={[styles.emptyNote, { color: theme.text.secondary }]}>
                  你还没有寄出胶囊，封存第一枚吧
                </Text>
              ) : (
                sea.mine.map((bottle) => (
                  <View
                    key={bottle.id}
                    accessibilityLabel={`我寄出的胶囊，${bottle.durationSeconds}秒`}
                    style={[
                      styles.mineRow,
                      {
                        backgroundColor: isDark ? 'rgba(18,11,6,0.5)' : 'rgba(255,251,244,0.6)',
                        borderColor: theme.border.subtle,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.mineDot,
                        { backgroundColor: bottleColorForState(bottleStateFor(bottle), isDark) },
                      ]}
                    />
                    <View style={styles.mineCopy}>
                      <Text numberOfLines={2} style={[styles.mineBody, { color: theme.text.primary }]}>
                        {bottle.body}
                      </Text>
                      <Text style={[styles.mineMeta, { color: theme.text.secondary }]}>
                        {`${formatCapsuleDuration(bottle.durationSeconds)} · ${bottle.dateLabel} · 已寄出`}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
              </ScrollView>
            ) : null}
          </View>

          <View
            style={[
              styles.bottomBar,
              {
                backgroundColor: isDark ? 'rgba(30,20,11,0.72)' : 'rgba(255,251,244,0.78)',
                borderTopColor: theme.border.subtle,
                paddingBottom: composerBottomPadding(insets.bottom),
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                clearFocusImmediate();
                setDrawerOpen(true);
              }}
              style={({ pressed }) => [
                styles.sealButton,
                { backgroundColor: theme.accent.cta[1] },
                theme.shadow.ctaBloom,
                pressed && styles.capsuleCtaPressed,
              ]}
            >
              <LinearGradient
                colors={theme.accent.cta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
              />
              <CtaTopHighlight />
              <Ionicons name="mic-outline" size={18} color={theme.text.onCta} />
              <Text style={[styles.sealButtonText, { color: theme.text.onCta }]}>
                封存一枚新胶囊
              </Text>
            </Pressable>
            <Text style={[styles.bottomBarHint, { color: theme.text.secondary }]}>
              按住录音 · 转写后封存，飘入「我寄出的」
            </Text>
          </View>

          {drawerOpen ? (
            <View style={styles.modalOverlay}>
              <Pressable
                accessibilityLabel="关闭录音抽屉"
                onPress={closeDrawer}
                style={StyleSheet.absoluteFill}
              >
                <View testID="capsule-modal-backdrop" style={styles.modalBackdrop} />
              </Pressable>
              <View
                testID="capsule-modal"
                style={[
                  styles.modalSheet,
                  {
                    // 偏离规格 0.96 → 不透明同色：截图验收证实 0.96 仍透出
                    // 底层高对比标题鬼影，不透明才彻底不透字（遮罩仍 0.45）。
                    backgroundColor: isDark
                      ? 'rgb(34,24,16)'
                      : 'rgb(255,249,242)',
                    borderColor: theme.border.subtle,
                  },
                  keyboardMetrics.visible && styles.modalSheetKeyboard,
                ]}
              >
                <View style={styles.modalHeader}>
                  <Text style={[styles.modalTitle, { color: theme.text.primary }]}>
                    封存一枚新胶囊
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="关闭录音抽屉"
                    onPress={closeDrawer}
                    style={styles.modalClose}
                  >
                    <Ionicons name="close" size={18} color={theme.text.secondary} />
                  </Pressable>
                </View>

                {!keyboardMetrics.visible ? (
                  <View style={styles.modalIcon}>
                    <BreathingFeatheredAsset
                      accessibilityLabel="情感胶囊图标"
                      source={isDark ? ARTIFACT_CAPSULE_DARK : ARTIFACT_CAPSULE_LIGHT}
                      size={120}
                      resizeMode="contain"
                      blendMode="normal"
                      glowColor="#FFC270"
                      glowOpacity={
                        voiceArmed || voiceStage === 'recording'
                          ? 0.48
                          : voiceStage === 'transcribing'
                            ? 0.4
                            : capsuleVoiceReady
                              ? 0.58
                              : 0.22
                      }
                      breathing
                    />
                  </View>
                ) : null}

                {voiceError ? (
                  <Text accessibilityRole="alert" style={styles.voiceError}>
                    {voiceError}
                  </Text>
                ) : (
                  <Text style={[styles.modalStatus, { color: theme.text.secondary }]}>
                    {voiceStage === 'recording'
                      ? cancelZone
                        ? '松开取消本次录音'
                        : `正在录音 ${recordingSeconds} 秒，松开保存并转写`
                      : voiceStage === 'transcribing'
                        ? '正在整理声音与文字…'
                        : capsuleVoiceReady
                          ? '语音已转成文字'
                          : '先录一段语音给我'}
                  </Text>
                )}

                <View style={styles.inputWrap}>
                  <TextInput
                    accessibilityLabel="情感胶囊输入"
                    editable={capsuleVoiceReady && voiceStage === 'idle'}
                    multiline
                    value={capsuleVoiceReady ? capsuleInput : ''}
                    onChangeText={(next) => {
                      if (!capsuleVoiceReady) return;
                      setCapsuleInput(next);
                    }}
                    placeholder={capsuleVoiceReady ? '确认或微调想放进胶囊的话…' : undefined}
                    placeholderTextColor={themeColors.inkSoft}
                    style={[
                      dynamicShared.input,
                      styles.input,
                      !capsuleVoiceReady && styles.inputLocked,
                    ]}
                  />
                  {!capsuleVoiceReady ? (
                    <View pointerEvents="none" style={styles.inputPlaceholderOverlay}>
                      <Text
                        style={[styles.inputPlaceholderText, { color: themeColors.inkSoft }]}
                      >
                        {'按住下方语音按钮录音并转写后，\n文字会出现在这里'}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.modalActions}>
                  <View
                    accessibilityLabel="语音输入情感胶囊"
                    accessibilityRole="button"
                    onStartShouldSetResponder={() => voiceStage !== 'transcribing'}
                    onMoveShouldSetResponder={() => voiceStage !== 'transcribing'}
                    onResponderTerminationRequest={() => false}
                    onResponderGrant={handleVoiceGrant}
                    onResponderMove={handleVoiceMove}
                    onResponderRelease={handleVoiceRelease}
                    onResponderTerminate={handleVoiceTerminate}
                    style={[
                      styles.voiceHoldBar,
                      (voiceArmed || voiceStage === 'recording' || voiceStage === 'transcribing') &&
                        styles.voiceHoldBarActive,
                      cancelZone && styles.voiceHoldBarCancel,
                    ]}
                  >
                    {(voiceArmed || voiceStage === 'recording') && !cancelZone ? (
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          styles.voiceHoldRipple,
                          {
                            opacity: holdRipple.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.55, 0],
                            }),
                            transform: [
                              {
                                scale: holdRipple.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [1, 1.1],
                                }),
                              },
                            ],
                          },
                        ]}
                      />
                    ) : null}
                    {(voiceArmed || voiceStage === 'recording') && !cancelZone ? (
                      <LinearGradient
                        colors={theme.accent.cta}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[StyleSheet.absoluteFill, { borderRadius: radius.medium }]}
                      />
                    ) : null}
                    {voiceStage === 'transcribing' ? (
                      <ActivityIndicator size="small" color={theme.accent.outlineBtnText} />
                    ) : (
                      <Ionicons
                        name={cancelZone ? 'close-circle' : 'mic'}
                        size={18}
                        color={
                          voiceArmed || voiceStage === 'recording'
                            ? theme.text.onCta
                            : theme.accent.outlineBtnText
                        }
                      />
                    )}
                    <Text
                      style={[
                        styles.voiceHoldText,
                        (voiceArmed ||
                          voiceStage === 'recording' ||
                          voiceStage === 'transcribing') &&
                          styles.voiceHoldTextActive,
                      ]}
                    >
                      {voiceStage === 'transcribing'
                        ? '正在识别…'
                        : voiceStage === 'recording'
                          ? cancelZone
                            ? '松开 取消'
                            : '松开 确认'
                          : voiceArmed
                            ? '准备录音…'
                            : capsuleVoiceReady
                              ? '按住 重新录音'
                              : '按住 说话'}
                    </Text>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canGenerate }}
                    disabled={!canGenerate}
                    onPress={() => {
                      if (!canGenerate) return;
                      voicePlayer.pause();
                      setCapsuleResult(confirmedText);
                      setDrawerOpen(false);
                      router.push('/emotion/capsule-result');
                    }}
                    style={({ pressed }) => [
                      styles.capsuleCta,
                      {
                        backgroundColor: canGenerate ? theme.accent.cta[1] : theme.accent.ctaDisabledBg,
                      },
                      canGenerate && theme.shadow.ctaBloom,
                      pressed && canGenerate && styles.capsuleCtaPressed,
                    ]}
                  >
                    {canGenerate ? (
                      <LinearGradient
                        colors={theme.accent.cta}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
                      />
                    ) : null}
                    {canGenerate ? (
                      <CtaTopHighlight />
                    ) : null}
                    <Ionicons
                      name="sparkles-outline"
                      size={18}
                      color={canGenerate ? theme.text.onCta : theme.accent.ctaDisabledText}
                    />
                    <Text
                      style={[
                        styles.capsuleCtaText,
                        { color: canGenerate ? theme.text.onCta : theme.accent.ctaDisabledText },
                      ]}
                    >
                      封存胶囊
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : null}

          {selected ? (
            <CapsuleUnsealSheet
              bottle={selected}
              isDark={isDark}
              colors={themeColors}
              theme={theme}
              dollBusy={dollBusy}
              onPlayOnDoll={() => void handlePlayOnDoll()}
              onPlayOnPhone={handlePlayOnPhone}
              onClose={() => setSelected(null)}
            />
          ) : null}

          {toast ? (
            <View pointerEvents="none" style={styles.toastWrap}>
              <View style={[styles.toast, { backgroundColor: theme.surface.l1, borderColor: theme.border.subtle }]}>
                <Text style={[styles.toastText, { color: theme.text.primary }]}>{toast}</Text>
              </View>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
  flex: {
    flex: 1,
  },
  seaPage: {
    flex: 1,
    position: 'relative',
  },
  // 全屏连续海景（Gemini 采纳批）：底图铺满整页不用框，
  // 标题/双 tab/封存钮悬浮叠加。
  seaScene: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  chromeOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x3,
  },
  seaLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  capsuleSpot: {
    position: 'absolute',
    // 以触控区中心对齐布局点（近似半宽/半高）。
    marginLeft: -34,
    marginTop: -38,
  },
  focusVignette: {
    position: 'absolute',
    left: -spacing.x5,
    right: -spacing.x5,
    top: 0,
    bottom: 0,
    zIndex: 5,
  },
  focusBlank: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 6,
  },
  focusInfo: {
    position: 'absolute',
    left: spacing.x5,
    right: spacing.x5,
    bottom: 116,
    zIndex: 20,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
    gap: spacing.x3,
  },
  focusInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.x2,
  },
  focusInfoCopy: {
    flex: 1,
    gap: spacing.x2,
  },
  focusMeta: {
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  focusChipRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  focusChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.x2,
    paddingVertical: 2,
  },
  focusChipText: {
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
  },
  focusClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusMain: {
    minHeight: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusMainText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  emptySeaOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '20%',
    alignItems: 'center',
  },
  mineScroll: {
    position: 'absolute',
    top: 168,
    left: spacing.x5,
    right: spacing.x5,
    bottom: 116,
    zIndex: 25,
    borderRadius: 24,
    paddingHorizontal: spacing.x4,
  },
  tabRow: {
    flexDirection: 'row',
    gap: spacing.x2,
    backgroundColor: theme.surface.l1,
    opacity: 0.94,
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.border.subtle,
  },
  tab: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: theme.accent.cta[1],
  },
  tabText: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  section: {
    gap: spacing.x3,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: 15,
    fontWeight: '700',
  },
  sectionCount: {
    fontFamily: fonts.body,
    fontSize: 11,
  },
  emptySeaText: {
    fontFamily: fonts.body,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: spacing.x4,
  },
  emptyNote: {
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: spacing.x2,
  },
  yearbookEntry: {
    position: 'absolute',
    right: spacing.x5,
    bottom: 124,
    zIndex: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: spacing.x3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  yearbookPanel: {
    position: 'absolute',
    left: spacing.x5,
    right: spacing.x5,
    bottom: 116,
    zIndex: 18,
    maxHeight: '46%',
    borderRadius: radius.medium,
    borderWidth: 1,
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
  },
  yearbookText: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  yearbookList: {
    gap: spacing.x2,
    paddingTop: spacing.x1,
  },
  yearbookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  yearbookDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  yearbookRowText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  mineRow: {
    flexDirection: 'row',
    gap: spacing.x3,
    borderRadius: radius.medium,
    borderWidth: 1,
    padding: spacing.x3,
    alignItems: 'flex-start',
  },
  mineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
  },
  mineCopy: {
    flex: 1,
    gap: 4,
  },
  mineBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  mineMeta: {
    fontFamily: fonts.body,
    fontSize: 11,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x1,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sealButton: {
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    // v4 fixup（票03遗留）：投影载体不带 overflow:'hidden'（会裁 ctaBloom）。
  },
  sealButtonText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  bottomBarHint: {
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
    paddingBottom: spacing.x1,
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 118,
    alignItems: 'center',
    zIndex: 40,
  },
  toast: {
    maxWidth: '86%',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x2,
  },
  toastText: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  modalOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 20,
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  modalSheet: {
    // v4 fixup B：胶囊图标 88→120dp，高度同步放宽避免挤压。
    height: '52%',
    minHeight: 424,
    marginHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    padding: spacing.x4,
    gap: spacing.x2 + 2,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  modalSheetKeyboard: {
    height: undefined,
    minHeight: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface.nested,
  },
  modalIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalStatus: {
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
  },
  voiceError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
  },
  input: {
    height: 114,
    textAlignVertical: 'top',
    paddingTop: spacing.x3,
    backgroundColor: theme.surface.nested,
    borderColor: theme.border.subtle,
    borderRadius: 18,
  },
  inputLocked: {
    opacity: 0.65,
    backgroundColor: theme.surface.l1,
  },
  // v4 fixup B 续：未转写占位两行走覆盖层水平+垂直居中，不依赖
  // TextInput placeholder 渲染（RN Web 会吞 paddingTop，实测占位贴顶）；
  // 转写后覆盖层消失，正文恢复左对齐编辑。
  inputWrap: {
    position: 'relative',
  },
  inputPlaceholderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x4,
  },
  inputPlaceholderText: {
    opacity: 0.65,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.x2 + 2,
  },
  capsuleCta: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    // v4 fixup（票03遗留）：投影载体不带 overflow:'hidden'（会裁 ctaBloom）。
  },
  capsuleCtaText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  capsuleCtaPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  voiceHoldBar: {
    flex: 1.15,
    minHeight: 50,
    borderRadius: radius.medium,
    backgroundColor: theme.accent.outlineBtnBg,
    borderWidth: 1,
    borderColor: theme.accent.outlineBtnBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    position: 'relative',
    overflow: 'visible',
  },
  voiceHoldBarActive: {
    borderColor: theme.accent.cta[0],
    ...theme.shadow.ctaBloom,
  },
  voiceHoldRipple: {
    position: 'absolute',
    left: -6,
    right: -6,
    top: -6,
    bottom: -6,
    borderRadius: radius.medium + 6,
    borderWidth: 1.5,
    borderColor: theme.accent.cta[0],
  },
  voiceHoldBarCancel: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  voiceHoldText: {
    color: theme.accent.outlineBtnText,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  voiceHoldTextActive: {
    color: theme.text.onCta,
  },
});
