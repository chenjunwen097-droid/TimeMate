import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';

import { useRouter } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Check, ChevronRight, Moon, Sparkles, Sun } from 'lucide-react-native';
import {
  BackButton,
  DollBigHeart,
  DollGlowDot,
  GhostButton,
  GlassSurface,
  LocalDemoBanner,
  PrimaryButton,
  Screen,
} from '../../src/components';
import { useAuth, useDoll } from '../../src/providers';
import {
  DOLL_LIGHT_MATRIX_ORDER,
  DOLL_LIGHT_META,
  DOLL_MAX_BRIGHTNESS,
  DOLL_MIN_BRIGHTNESS,
  DOLL_MISS_PULSE_WINDOW_MS,
  clampBrightnessPercent,
  isDollLightCardSelected,
  isDollLightPressable,
  reduceDollLightSelection,
  shouldSuppressNonUrgentAlert,
  type DollLightSelectionState,
} from '../../src/state/dollLight';
import { useBreathingOpacity } from '../../src/theme/breathingClock';
import { pearl } from '../../src/theme/pearl';
import { PAT_SCATTER_DURATION_MS } from '../../src/state/dollHeart';
import {
  DOLL_LIGHT_COLORS,
  useThemeMode,
  useThemeTokens,
  type DollLightState,
} from '../../src/theme';

export default function DollLightScreen() {
  const mode = useThemeMode();
  const light = mode === 'light';
  const { fontScale, width } = useWindowDimensions();
  const tokens = useThemeTokens();
  const router = useRouter();
  const { tier } = useAuth();
  const {
    myState,
    dndEnabled,
    missPending,
    brightnessPercent,
    setMyState,
    setDndEnabled,
    setMissPending,
    setBrightnessPercent,
    commitBrightnessPercent,
    sendMiss,
  } = useDoll();

  const breathingOpacity = useBreathingOpacity();
  const [missStartMs, setMissStartMs] = useState<number | null>(null);
  const [missElapsedMs, setMissElapsedMs] = useState(0);
  const [patStartMs, setPatStartMs] = useState<number | null>(null);
  const [patElapsedMs, setPatElapsedMs] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (missStartMs === null) {
      return;
    }
    const timer = setInterval(() => {
      const elapsed = Date.now() - missStartMs;
      if (elapsed >= DOLL_MISS_PULSE_WINDOW_MS) {
        setMissStartMs(null);
        setMissElapsedMs(0);
        return;
      }
      setMissElapsedMs(elapsed);
    }, 50);
    return () => clearInterval(timer);
  }, [missStartMs]);

  useEffect(() => {
    if (patStartMs === null) {
      return;
    }
    const timer = setInterval(() => {
      const elapsed = Date.now() - patStartMs;
      if (elapsed >= PAT_SCATTER_DURATION_MS) {
        setPatStartMs(null);
        setPatElapsedMs(null);
        return;
      }
      setPatElapsedMs(elapsed);
    }, 50);
    return () => clearInterval(timer);
  }, [patStartMs]);

  const effectiveDnd = shouldSuppressNonUrgentAlert(dndEnabled, myState);
  const selection: DollLightSelectionState = {
    myState,
    dndEnabled: effectiveDnd,
    missPulseActive: missStartMs !== null,
    missPending,
  };
  // 显示态：守夜覆盖 > 想念事件（藕粉双脉，融回底层真状态）> 真状态。
  // 想念不写 myState、不保持选中（#63 语义）；呼吸增益与 8 灯点同源同相位。
  const displayState: DollLightState = effectiveDnd
    ? 'dnd'
    : selection.missPulseActive
      ? 'miss'
      : myState;
  const activeColor = DOLL_LIGHT_COLORS[displayState];
  const isDark = mode === 'dark';
  const sliderColor = effectiveDnd
    ? light ? '#786F68' : DOLL_LIGHT_COLORS.lost
    : light ? '#DEA04B' : tokens.textAccent;

  // 轻拍传暖：爱心内部三层径向散光错峰散出带拖尾，无光环、不发想念。
  const triggerWarmScatter = () => {
    setPatStartMs(Date.now());
    setPatElapsedMs(0);
  };

  const handleTapHeart = () => {
    if (effectiveDnd) {
      setNotice('当前处于守夜模式，已屏蔽灯效扰动与非紧急提醒');
      return;
    }
    triggerWarmScatter();
    setNotice('已轻拍传暖（本地暖光散出，不发想念）');
  };

  const applySelection = async (next: DollLightSelectionState) => {
    let outcome: Awaited<ReturnType<typeof setMyState>> | null = null;
    if (next.myState !== myState) {
      outcome = await setMyState(next.myState);
    }
    if (next.dndEnabled !== effectiveDnd) {
      outcome = await setDndEnabled(next.dndEnabled);
    }
    if (next.missPending !== missPending) {
      setMissPending(next.missPending);
    }
    if (next.missPulseActive && missStartMs === null) {
      setMissStartMs(Date.now());
      setMissElapsedMs(0);
    } else if (!next.missPulseActive && missStartMs !== null) {
      setMissStartMs(null);
      setMissElapsedMs(0);
    }
    return outcome;
  };

  const handleSelectState = async (state: DollLightState) => {
    const next = reduceDollLightSelection(selection, { type: 'press', state });
    const outcome = await applySelection(next);
    if (outcome?.status === 'failed') {
      setNotice(outcome.message);
      return;
    }
    if (state === 'dnd') {
      if (!next.dndEnabled && next.missPulseActive) {
        // 关守夜补呈现寄存想念（多次寄存合并为一次双脉）。
        triggerWarmScatter();
        setNotice('已关闭守夜模式，补呈现寄存的想念双脉');
      } else {
        setNotice(
          next.dndEnabled
            ? '已开启守夜模式，屏蔽灯效扰动与非紧急提醒'
            : '已关闭守夜模式，灯语恢复',
        );
      }
      return;
    }
    if (state === 'miss') {
      if (next.missPulseActive) {
        triggerWarmScatter();
        if (isLivePaired) {
          const missOutcome = await sendMiss();
          setNotice(
            missOutcome.status === 'synced'
              ? '已向 TA 发送想念双脉灯语'
              : missOutcome.status === 'failed'
                ? '想念发送失败，请检查网络后重试'
                : '已触发 8 秒双脉想念灯语（本机演示）',
          );
          return;
        }
        setNotice('已触发 8 秒双脉想念灯语（本机演示）');
      } else {
        // 守夜中想念寄存，关守夜后补呈现，不当场丢弃。
        setNotice('守夜中：想念已寄存，关闭守夜后补呈现双脉');
      }
      return;
    }
    setNotice(
      outcome?.status === 'synced'
        ? `已切换至「${DOLL_LIGHT_META[state].label}」，已同步给 TA`
        : `已切换至「${DOLL_LIGHT_META[state].label}」（本机演示，未同步）`,
    );
  };

  const brightnessSpan = DOLL_MAX_BRIGHTNESS - DOLL_MIN_BRIGHTNESS;
  const brightnessRatio = Math.max(
    0,
    Math.min(1, (brightnessPercent - DOLL_MIN_BRIGHTNESS) / brightnessSpan),
  );
  const trackWidthRef = useRef(0);
  trackWidthRef.current = trackWidth;

  const brightnessStartRef = useRef<number | null>(null);
  const updateBrightnessFromX = (x: number) => {
    const width = trackWidthRef.current;
    if (width <= 0) return;
    const ratio = Math.max(0, Math.min(1, x / width));
    setBrightnessPercent(clampBrightnessPercent(DOLL_MIN_BRIGHTNESS + ratio * brightnessSpan));
  };

  const sliderGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .hitSlop({ top: 14, bottom: 14, left: 10, right: 10 })
        .runOnJS(true)
        .onBegin((event) => {
          brightnessStartRef.current = brightnessPercent;
          updateBrightnessFromX(event.x);
        })
        .onUpdate((event) => {
          updateBrightnessFromX(event.x);
        })
        .onEnd(() => {
          const previous = brightnessStartRef.current ?? undefined;
          brightnessStartRef.current = null;
          void commitBrightnessPercent(brightnessPercent, previous).then((outcome) => {
            if (outcome.status === 'failed') setNotice(outcome.message);
          });
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [brightnessSpan, brightnessPercent, commitBrightnessPercent],
  );

  const isLivePaired = Boolean(
    tier === 'paired' && process.env.EXPO_PUBLIC_API_BASE_URL?.trim(),
  );

  const handleSync = async () => {
    if (!isLivePaired) {
      setNotice(
        tier === 'paired'
          ? '本机演示：灯语只保存在这台设备，不会同步给 TA'
          : tier === 'unpaired'
            ? '本机演示：未配对，灯语不会同步给对方'
            : '访客本机演示：灯语不会同步给对方，登录后也不会迁移',
      );
      return;
    }
    const outcome = await commitBrightnessPercent(brightnessPercent);
    setNotice(
      outcome.status === 'synced' ? '灯语状态已同步给 TA' : '同步失败，请检查网络后重试',
    );
  };

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={[styles.scroll, light && styles.lightScroll]} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <BackButton accessibilityLabel="返回" onPress={() => router.back()} />
          <GhostButton
            label="连接玩偶"
            accessibilityLabel="连接玩偶"
            trailingIcon={ChevronRight}
            color={light ? tokens.textAccent : tokens.textSecondary}
            onPress={() => router.push('/doll/connect' as never)}
          />
        </View>

        <Text accessibilityRole="header" style={light ? pearl.pageTitle : [styles.heading, { color: tokens.textPrimary }]}>玩偶灯语</Text>
        <Text style={[styles.subheading, { color: tokens.textSecondary }, light && pearl.description]}>
          {effectiveDnd
            ? '守夜模式已开启 · 屏蔽非紧急打扰'
            : `当前：${DOLL_LIGHT_META[myState].label} · ${DOLL_LIGHT_META[myState].hint}`}
        </Text>

        <LocalDemoBanner subject="灯语" />

        {/* Framed Hero Card: Layered Breathing Heart + Warm Tap Pill */}
        <GlassSurface
          level="L2"
          borderRadius={28}
          fillGradient={light ? effectiveDnd ? pearl.reading : pearl.blush : undefined}
          contentStyle={[styles.heroCard, light && styles.lightHero]}
        >
          <View style={[styles.heartStageWrap, light && styles.lightHeart]}>
            <DollBigHeart
              state={displayState}
              isDark={isDark}
              breathingGain={breathingOpacity}
              missElapsedMs={missStartMs !== null ? missElapsedMs : null}
              brightness={brightnessPercent / 100}
              patElapsedMs={patElapsedMs}
              onPress={handleTapHeart}
              accessibilityLabel={effectiveDnd ? '守夜静默中' : '轻拍大爱心传暖'}
            />
          </View>

          <Pressable
            onPress={handleTapHeart}
            accessibilityRole="button"
            accessibilityLabel={effectiveDnd ? '守夜静默中' : '轻拍传暖'}
            style={({ pressed }) => [
              styles.warmPill,
              isDark ? styles.warmPillDark : styles.warmPillLight,
              !effectiveDnd && {
                borderColor: isDark ? 'rgba(244,196,130,0.52)' : '#FFFFFF',
                shadowColor: activeColor,
              },
              effectiveDnd && styles.warmPillDnd,
              light && effectiveDnd && styles.quietPill,
              pressed && styles.warmPillPressed,
            ]}
          >
            {light ? (
              effectiveDnd
                ? <Moon size={16} color={tokens.textSecondary} />
                : <Sparkles size={16} color={tokens.textAccent} />
            ) : !effectiveDnd ? (
              <Text style={[styles.warmPillIcon, { color: tokens.textAccent }]}>✦</Text>
            ) : null}
            <Text
              style={[
                styles.warmPillText,
                { color: effectiveDnd ? tokens.textSecondary : tokens.textAccent },
              ]}
            >
              {effectiveDnd ? light ? '守夜静默中' : '守夜静默中（全黑轮廓）' : '轻拍传暖'}
            </Text>
          </Pressable>
        </GlassSurface>

        {/* 2x4 Eight-State Matrix */}
        <GlassSurface
          level="L2"
          fillGradient={light ? pearl.warm : undefined}
          contentStyle={[styles.matrixCard, light && styles.lightMatrix]}
        >
          <Text style={light ? pearl.sectionTitle : [styles.sectionTitle, { color: tokens.textSecondary }]}>八态灯语</Text>
          <View style={[styles.matrixGrid, light && styles.lightGrid]}>
            {DOLL_LIGHT_MATRIX_ORDER.map((state) => {
              const selected = isDollLightCardSelected(state, selection);
              const pressable = isDollLightPressable(state);
              const meta = DOLL_LIGHT_META[state];
              return (
                <Pressable
                  key={state}
                  disabled={!pressable}
                  accessibilityRole={state === 'dnd' ? 'switch' : 'button'}
                  accessibilityLabel={meta.label}
                  accessibilityState={
                    state === 'dnd'
                      ? { checked: effectiveDnd }
                      : { selected, disabled: !pressable }
                  }
                  onPress={() => handleSelectState(state)}
                  style={({ pressed }) => [
                    styles.stateCell,
                    { borderColor: tokens.l1Border },
                    isDark && !pressable && !selected && { opacity: 0.55 },
                    isDark && selected && {
                      borderColor: tokens.textAccent,
                      backgroundColor: tokens.tabBarActiveBg,
                    },
                    light && styles.lightCell,
                    light && (width < 340 || fontScale > 1.3) && styles.wideCell,
                    light && !pressable && styles.systemCell,
                    light && selected && styles.selectedCell,
                    light && pressed && styles.pressedCell,
                  ]}
                >
                  {light && selected && (
                    <View pointerEvents="none" style={styles.check}>
                      <Check size={13} color={tokens.textAccent} strokeWidth={2.5} />
                    </View>
                  )}
                  <View style={light && styles.dotSlot}>
                    <DollGlowDot state={state} size={9} brightness={brightnessPercent / 100} />
                  </View>
                  <Text
                    style={[
                      styles.stateLabel,
                      light && styles.lightStateLabel,
                      { color: selected ? tokens.textAccent : light && !pressable ? tokens.textSecondary : tokens.textPrimary },
                    ]}
                  >
                    {meta.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GlassSurface>

        {/* DND (守夜模式) & Brightness Slider (10% - 100%) */}
        <GlassSurface level={light ? 'L2' : 'L1'} fillGradient={light ? pearl.reading : undefined} contentStyle={styles.controlCard}>
          <View style={[styles.controlRow, { borderBottomColor: tokens.l1Border }]}>
            {light && <Moon size={19} color={tokens.textAccent} />}
            <View style={styles.controlText}>
              <Text style={[styles.controlLabel, { color: tokens.textPrimary }]}>守夜模式</Text>
              <Text style={[styles.controlSub, { color: tokens.textSecondary }, light && styles.lightControlSub]}>
                开启后屏蔽灯效扰动与非紧急离线提醒
              </Text>
            </View>
            <Switch
              accessibilityLabel="守夜模式开关"
              value={effectiveDnd}
              onValueChange={(next) => {
                // 守夜纯覆盖：只切开关，不改底层真状态；关闭时补呈现寄存想念。
                const reduced = reduceDollLightSelection(selection, {
                  type: 'setDnd',
                  enabled: next,
                });
                applySelection(reduced);
                if (!next && reduced.missPulseActive && missStartMs === null) {
                  triggerWarmScatter();
                  setNotice('已关闭守夜模式，补呈现寄存的想念双脉');
                }
              }}
              trackColor={light ? { false: '#DED4CB', true: '#D89439' } : { false: tokens.l1Border, true: tokens.textAccent }}
              {...(light && Platform.OS === 'web' ? { activeThumbColor: '#FFFCF6' } : {})}
              thumbColor="#FFF9EE"
            />
          </View>

          <View style={styles.brightnessBlock}>
            <View style={[styles.brightnessHeader, light && styles.lightBrightnessHeader]}>
              {light && <Sun size={19} color={tokens.textAccent} />}
              <Text style={[styles.controlLabel, light && styles.lightBrightnessLabel, { color: tokens.textPrimary }]}>灯语亮度</Text>
              <Text style={[styles.brightnessValue, { color: tokens.textAccent }]}>
                {brightnessPercent}%
              </Text>
            </View>
            <View
              accessibilityRole="adjustable"
              accessibilityLabel="灯语亮度滑条"
              accessibilityValue={{
                min: DOLL_MIN_BRIGHTNESS,
                max: DOLL_MAX_BRIGHTNESS,
                now: brightnessPercent,
              }}
              style={[styles.sliderWrap, light && styles.lightSlider]}
            >
              <GestureDetector gesture={sliderGesture}>
                <View
                  onLayout={(e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width)}
                  style={[styles.sliderTouchArea, light && styles.lightTouch]}
                >
                  <View style={[styles.track, { backgroundColor: tokens.l1Border }]}>
                    <View
                      style={[
                        styles.trackFill,
                        {
                          width: `${brightnessRatio * 100}%`,
                          backgroundColor: sliderColor,
                        },
                      ]}
                    />
                  </View>
                  <View
                    pointerEvents="none"
                    style={[
                      styles.thumb,
                      light && styles.lightThumb,
                      {
                        left: Math.max(0, Math.min(trackWidth, brightnessRatio * trackWidth)) - 11,
                        backgroundColor: '#FFF9EE',
                        borderColor: sliderColor,
                      },
                    ]}
                  />
                </View>
              </GestureDetector>
              <View style={styles.sliderScaleRow}>
                <Text style={[styles.sliderScaleText, { color: tokens.textSecondary }]}>
                  {DOLL_MIN_BRIGHTNESS}%
                </Text>
                <Text style={[styles.sliderScaleText, { color: tokens.textSecondary }]}>
                  {DOLL_MAX_BRIGHTNESS}%
                </Text>
              </View>
            </View>
          </View>
        </GlassSurface>

        {notice ? (
          <Text accessibilityLiveRegion="polite" style={[styles.notice, light && styles.lightNotice, { color: tokens.textAccent }]}>{notice}</Text>
        ) : null}

        <PrimaryButton
          label={isLivePaired ? '同步灯语' : '本机演示状态'}
          accessibilityLabel={isLivePaired ? '同步灯语到对方' : '本机演示状态，不会同步给 TA'}
          onPress={handleSync}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lightScroll: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 16, gap: 12 },
  lightHero: { paddingVertical: 12, gap: 2 },
  lightHeart: { height: 138, transform: [{ scale: 0.64 }] },
  lightMatrix: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  lightGrid: { gap: 8 },
  lightCell: {
    width: '22%', flexGrow: 1, minHeight: 54, justifyContent: 'center', gap: 1, paddingVertical: 5,
    borderRadius: 16, borderColor: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.66)',
  },
  wideCell: { width: '46%' },
  systemCell: { backgroundColor: 'rgba(244,235,225,0.66)' },
  selectedCell: { backgroundColor: '#FFE5B4', borderColor: '#D89439' },
  pressedCell: { backgroundColor: '#FFDB98' },
  check: { position: 'absolute', top: 5, right: 6 },
  dotSlot: { height: 22, alignItems: 'center', justifyContent: 'center' },
  lightStateLabel: { fontSize: 13, lineHeight: 18 },
  lightControlSub: { lineHeight: 18 },
  lightBrightnessHeader: { gap: 10 },
  lightBrightnessLabel: { flexGrow: 1, flexShrink: 1 },
  lightSlider: { paddingHorizontal: 8, gap: 0 },
  lightTouch: { height: 44 },
  lightThumb: { shadowColor: '#A77A63', shadowOpacity: 0.18 },
  lightNotice: { lineHeight: 19, padding: 10, backgroundColor: '#FFF3E1', borderRadius: 16 },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: { fontSize: 26, fontWeight: '700' },
  subheading: { fontSize: 13, marginTop: -6 },
  heroCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 6,
  },
  heartStageWrap: {
    height: 162,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ scale: 0.72 }],
  },
  warmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  warmPillDark: {
    backgroundColor: 'rgba(92,68,46,0.58)',
  },
  warmPillLight: {
    minHeight: 44, backgroundColor: '#FFE7B6', shadowOpacity: 0.17,
  },
  quietPill: { backgroundColor: '#F3ECE6', borderColor: '#FFFFFF' },
  warmPillDnd: {
    borderColor: 'rgba(255,255,255,0.18)',
    shadowOpacity: 0,
  },
  warmPillPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
  warmPillIcon: {
    fontSize: 14,
    lineHeight: 16,
  },
  warmPillText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  matrixCard: { padding: 12, gap: 8 },
  sectionTitle: { fontSize: 12, fontWeight: '600' },
  matrixGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  stateCell: {
    width: '23%',
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    gap: 3,
  },
  stateLabel: { fontSize: 12, fontWeight: '600' },
  controlCard: { paddingHorizontal: 16, paddingVertical: 8 },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  controlText: { flex: 1, gap: 3 },
  controlLabel: { fontSize: 14, fontWeight: '600' },
  controlSub: { fontSize: 12 },
  brightnessBlock: { paddingVertical: 8, gap: 6 },
  brightnessHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brightnessValue: { fontSize: 13, fontWeight: '700' },
  sliderWrap: { gap: 4 },
  sliderTouchArea: {
    height: 36,
    justifyContent: 'center',
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  trackFill: {
    height: '100%',
    borderRadius: 4,
  },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  sliderScaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sliderScaleText: {
    fontSize: 11,
  },
  notice: { fontSize: 12, textAlign: 'center' },
});
