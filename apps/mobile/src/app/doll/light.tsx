import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { PageHeader, Screen, SectionTitle } from '@/components/AppChrome';
import { BrightnessSlider } from '@/components/doll/BrightnessSlider';
import { CtaTopHighlight } from '@/components/ui/CtaTopHighlight';
import { GlassCard } from '@/components/ui/GlassCard';
import { useDollBreathClock } from '@/doll/breathClock';
import {
  DollBigHeart,
  PAT_SCATTER_DURATION_MS,
  breathGainAt,
  missPulseGainAt,
} from '@/doll/DollBigHeart';
import { useDoll } from '@/doll/DollProvider';
import {
  DOLL_MISS_EVENT_DURATION_MS,
  DOLL_PRESENCE_LIST,
  DOLL_PRESENCE_META,
  isDollPresencePressable,
  type DollPresenceState,
} from '@/doll/protocol';
import { fonts, radius, spacing } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

/** 选中态提亮一档的背景（ui.md §7，tokens 里没有对应项，取文档原值）。 */
const SELECTED_LIFTED_BG = (isDark: boolean): string =>
  isDark ? 'rgba(88, 62, 34, 0.65)' : '#FCEAD4';

/** 轻拍散光总时长（ms）：散光未走完时忽略重复轻拍，避免重复发硬件事件。 */
const PAT_GUARD_MS = PAT_SCATTER_DURATION_MS;

/**
 * 给 shared value 赋值（同 keyboardSync.assignSharedValue 先例）：
 * handler 里直接改 .value 会触发 react-hooks/immutability 报错。
 */
function setSharedValue(shared: SharedValue<number>, next: number): void {
  shared.value = next;
}

/** 事件处理里取当前时间（组件外 helper，避开 render purity 误报）。 */
function nowMs(): number {
  return Date.now();
}

/**
 * 单个灯点增益：守夜无光（0）；想念未触发时静态预览、触发后走
 * 双脉事件波形；其余（含待配对/失联）共用同一呼吸时钟同步闪烁。
 * missProgress01 < 0 表示想念事件未在进行。
 */
function dollDotGainAt(
  state: DollPresenceState,
  breath01: number,
  missProgress01: number,
): number {
  'worklet';
  if (state === 'dnd') return 0;
  if (state === 'miss') {
    if (missProgress01 < 0) return 0.55;
    return missPulseGainAt(missProgress01 * DOLL_MISS_EVENT_DURATION_MS);
  }
  return breathGainAt(breath01);
}

interface DollStateDotProps {
  state: DollPresenceState;
  color: string;
  /** 全页共用的呼吸时钟（同周期、同相位）。 */
  breath: SharedValue<number>;
  /** 想念事件进度 0–1，-1 表示未进行。 */
  missProgress: SharedValue<number>;
  /** 亮度 0.1–1，只由滑条控制。 */
  brightness: SharedValue<number>;
  /** 守夜黑芯在深色卡面上的描边色，保证芯可见但无光。 */
  coreBorderColor: string;
}

/**
 * 状态卡灯点：散光层（外晕+内晕）+ 芯，同首页胶囊灯点质感。
 * 增益 = 波形（同步呼吸/想念双脉/守夜 0）× 滑条亮度。
 */
function DollStateDot({
  state,
  color,
  breath,
  missProgress,
  brightness,
  coreBorderColor,
}: DollStateDotProps) {
  const glowStyle = useAnimatedStyle(() => {
    const gain = dollDotGainAt(state, breath.value, missProgress.value);
    return {
      opacity: 0.6 * gain * brightness.value,
      transform: [{ scale: 0.85 + 0.35 * gain }],
    };
  });
  const coreStyle = useAnimatedStyle(() => {
    const gain = dollDotGainAt(state, breath.value, missProgress.value);
    return {
      // 芯保留最低可见度；守夜芯全黑但不透明（无光 ≠ 不见）。
      opacity:
        state === 'dnd'
          ? 1
          : Math.min(1, 0.3 + 0.7 * gain * brightness.value),
      transform: [{ scale: 0.92 + 0.16 * gain }],
    };
  });

  const glowId = `dotGlow-${state}`;
  return (
    <View style={styles.stateDotWrap}>
      {/* 径向散光（同首页四组件羽化光晕）：渐变散开无圆环硬边，
          不再用实色圆+阴影（真机反馈圆环感）。 */}
      <Reanimated.View
        testID={`doll-dot-${state}-glow`}
        pointerEvents="none"
        style={[styles.stateDotScatter, glowStyle]}
      >
        <Svg width={34} height={34} viewBox="0 0 34 34">
          <Defs>
            <RadialGradient id={glowId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={color} stopOpacity={0.85} />
              <Stop offset="35%" stopColor={color} stopOpacity={0.42} />
              <Stop offset="65%" stopColor={color} stopOpacity={0.16} />
              <Stop offset="100%" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={17} cy={17} rx={17} ry={17} fill={`url(#${glowId})`} />
        </Svg>
      </Reanimated.View>
      <Reanimated.View
        testID={`doll-dot-${state}`}
        pointerEvents="none"
        style={[
          styles.stateDot,
          {
            backgroundColor: color,
            borderColor: state === 'dnd' ? coreBorderColor : 'transparent',
          },
          coreStyle,
        ]}
      />
    </View>
  );
}

export default function DollLightScreen() {
  const { isDark, colors, theme } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  // 适配各机型（真机反馈超屏）：按屏高弹性压缩爱心舞台与间距，
  // 小屏一屏装下同步按钮，大屏保持原尺寸不空旷；仍可滚动兜底。
  const heartStageSize =
    windowHeight >= 900 ? 248 : windowHeight >= 820 ? 216 : windowHeight >= 740 ? 184 : 156;
  const compact = windowHeight < 820;
  const {
    snapshot,
    syncing,
    setMyPresence,
    setDnd,
    setBrightness,
    sendMiss,
    refresh,
  } = useDoll();
  // 票05 真同步：真状态保持选中并写后端、守夜是覆盖开关写后端、
  // 想念是 8s 事件发后端；访客/降级时同一套 UI 走本地预览。
  // 选中态直接派生自 snapshot（回填/WS/乐观写都经 transport 回流），
  // 不再维护一份本地副本，避免两处状态漂移。
  // 无真状态（从未设置）不假装在家：无卡选中、待配对高亮、
  // 大爱心按 idle 呈现，同步按钮提示先选状态（不写 home）。
  const baseState = snapshot.myState;
  const dndOn = snapshot.myDnd;
  const [missActive, setMissActive] = useState(false);
  // 选其他状态时本地抑制对方想念呈现：transport 的 incomingMiss
  // 要 8s 后才清，不抑制则想念边框残留与新选中框双亮（真机反馈）。
  const [dismissedMissId, setDismissedMissId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  // 亮度本地 state：拖动时只更新这里（大爱心+灯点实时联动），松手/节流后才同步硬件。
  const [localBrightness, setLocalBrightness] = useState(
    snapshot.device.brightnessPercent,
  );
  const slidingRef = useRef(false);
  const lastIncomingMissIdRef = useRef<string | null>(null);
  const lastPatAtRef = useRef(0);
  const missTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 全局呼吸时钟单例：8 灯点、大爱心、首页胶囊字面同一 shared
  // value，同周期 4s 同相位同步闪烁（减动效在 breathClock 处理）。
  const breath = useDollBreathClock();
  const missProgress = useSharedValue(-1);
  // 轻拍散光进度 0–1，-1 表示未进行（大爱心三层散光拖尾）。
  const patProgress = useSharedValue(-1);
  const brightnessShared = useSharedValue(
    snapshot.device.brightnessPercent / 100,
  );

  // 卸载时清想念计时与事件动画，避免悬空 setState。空依赖：shared
  // value 身份在真实 Reanimated 中稳定；若以 missProgress 为依赖，
  // Jest mock 每渲染给新对象会误清刚建的计时器。
  useEffect(
    () => () => {
      if (missTimerRef.current) clearTimeout(missTimerRef.current);
      cancelAnimation(missProgress);
      cancelAnimation(patProgress);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // 非拖动时跟随硬件快照（例如 setBrightness 返回后），拖动中不覆盖本地值。
  useEffect(() => {
    if (!slidingRef.current) {
      setLocalBrightness(snapshot.device.brightnessPercent);
      setSharedValue(brightnessShared, snapshot.device.brightnessPercent / 100);
    }
  }, [snapshot.device.brightnessPercent, brightnessShared]);

  // 进灯语页拉一次 me+partner+pending（WS/轮询之外的主动刷新）。
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const incomingMissActive =
    Boolean(snapshot.incomingMiss) &&
    snapshot.incomingMiss?.id !== dismissedMissId &&
    !dndOn;
  const displayState: DollPresenceState = dndOn
    ? 'dnd'
    : missActive || incomingMissActive
      ? 'miss'
      : (baseState ?? 'idle');
  const displayMeta = DOLL_PRESENCE_META[displayState];
  const baseMeta = baseState ? DOLL_PRESENCE_META[baseState] : null;
  // 灯色直读 theme 说明书表；呼吸统一 4s 同一时钟，不再有各态周期。
  const lightColor = theme.dollLights[displayState];

  const clearMissEvent = () => {
    if (missTimerRef.current) {
      clearTimeout(missTimerRef.current);
      missTimerRef.current = null;
    }
    cancelAnimation(missProgress);
    setSharedValue(missProgress, -1);
    setMissActive(false);
    if (snapshot.incomingMiss) setDismissedMissId(snapshot.incomingMiss.id);
  };

  /**
   * 想念事件光效：双脉亮起、不保持选中，8s 后回原状态。
   * 想念卡、轻拍传暖、收到对方想念共用同一呈现。
   */
  const startMissProgress = () => {
    cancelAnimation(missProgress);
    if (process.env.JEST_WORKER_ID) {
      setSharedValue(missProgress, 0.1);
    } else {
      setSharedValue(missProgress, 0);
      setSharedValue(missProgress, withTiming(1, {
        duration: DOLL_MISS_EVENT_DURATION_MS,
        easing: Easing.linear,
      }));
    }
  };

  const startMissEvent = () => {
    if (missTimerRef.current) clearTimeout(missTimerRef.current);
    setMissActive(true);
    startMissProgress();
    missTimerRef.current = setTimeout(() => {
      missTimerRef.current = null;
      setSharedValue(missProgress, -1);
      setMissActive(false);
    }, DOLL_MISS_EVENT_DURATION_MS);
  };

  // 收到对方想念（live，或守夜寄存后 pending 呈现）：大爱心双脉 8s。
  // stored 且自己守夜中时 transport 不呈现，这里不会触发。
  useEffect(() => {
    const incoming = snapshot.incomingMiss;
    if (!incoming || incoming.id === lastIncomingMissIdRef.current) return;
    lastIncomingMissIdRef.current = incoming.id;
    // 只启动双脉进度动画；呈现态由 snapshot.incomingMiss 派生，
    // transport 8s 后清空 incomingMiss 即回状态色。
    if (!dndOn) startMissProgress();
    // startMissEvent/dndOn 以触发时刻为准，不入依赖避免重复呈现。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.incomingMiss]);

  const missReceiptFeedback = (
    receipt: { status: 'live' | 'stored' } | null,
    localText: string,
  ): string =>
    receipt?.status === 'live'
      ? '想念已送达，TA 收到了'
      : receipt?.status === 'stored'
        ? 'TA 守夜中，明早会看到'
        : localText;

  const handlePressState = (state: DollPresenceState) => {
    if (!isDollPresencePressable(state)) return;
    if (state === 'dnd') {
      // 守夜是覆盖开关：不改真状态，关掉后回原状态；登录态写后端。
      const next = !dndOn;
      void setDnd(next);
      setFeedback(next ? '守夜已开，玩偶灯光全黑' : '守夜已关，灯语恢复');
      return;
    }
    if (state === 'miss') {
      if (!dndOn) startMissEvent();
      setFeedback('想念已亮起，8 秒后回到原状态');
      void sendMiss().then((receipt) => {
        setFeedback(
          missReceiptFeedback(receipt, '想念已亮起，8 秒后回到原状态'),
        );
      });
      return;
    }
    clearMissEvent();
    // 选状态即写后端（访客/未配对降级时 transport 走本地）。
    void setMyPresence(state);
    setFeedback(null);
  };

  const handleSync = async () => {
    if (!baseState || !baseMeta) {
      setFeedback('先选一个状态，再同步到玩偶');
      return;
    }
    await setMyPresence(baseState);
    await refresh();
    setFeedback(
      snapshot.mode === 'remote' && !snapshot.degraded
        ? `已将「${baseMeta.label}」灯语同步到玩偶`
        : `已在本机预览「${baseMeta.label}」灯语`,
    );
  };

  const handlePatWarmth = () => {
    const now = nowMs();
    if (now - lastPatAtRef.current < PAT_GUARD_MS) return;
    lastPatAtRef.current = now;
    // 呼吸氛围散光从爱心内部散出带拖尾（无光环/膨胀）。
    cancelAnimation(patProgress);
    if (process.env.JEST_WORKER_ID) {
      setSharedValue(patProgress, 0.1);
    } else {
      setSharedValue(patProgress, 0);
      setSharedValue(patProgress, withTiming(1, {
        duration: PAT_SCATTER_DURATION_MS,
        easing: Easing.linear,
      }));
    }
    // 轻拍只播本地呼吸散光拖尾，颜色随当前状态（displayState
    // 灯色），不发想念事件、不显示送达回执（Williams 定）；
    // 想念卡是唯一发想念入口。守夜时散光层增益为 0，只留轮廓。
    setFeedback(dndOn ? '守夜中，灯光保持安静' : '暖意散开了');
  };

  const handleBrightnessChange = (value: number) => {
    slidingRef.current = true;
    setLocalBrightness(value);
    setSharedValue(brightnessShared, value / 100);
  };

  const handleBrightnessCommit = (value: number) => {
    slidingRef.current = false;
    void setBrightness(value);
  };

  return (
    <Screen scroll bottomInset={false} silkBackdrop style={[styles.container, compact && styles.containerCompact]}>
      <PageHeader
        title="玩偶灯语"
        right={
          <View
            style={[
              styles.onlinePill,
              {
                backgroundColor: theme.surface.l1,
                borderColor: theme.border.subtle,
              },
            ]}
          >
            <View
              style={[
                styles.onlineDot,
                {
                  backgroundColor:
                    snapshot.mode === 'remote' && snapshot.bound
                      ? theme.semantic.activeText
                      : theme.dollLights.lost,
                },
              ]}
            />
            <Text style={[styles.onlineText, { color: theme.semantic.activeText }]}>
              {snapshot.mode === 'local'
                ? '本地预览'
                : snapshot.degraded
                  ? '未配对 · 本地'
                  : snapshot.bound
                    ? '已绑定'
                    : '未绑定'}
            </Text>
          </View>
        }
      />

      {/* L2 而非 L3：L3 三段对角渐变中段深色在原生大方卡上
          形成黑色对角带（真机反馈），焦点靠爱心散光本身。 */}
      <GlassCard variant="primary" level={2} style={[styles.stageCard, compact && styles.stageCardCompact]}>
        <DollBigHeart
          state={displayState}
          color={lightColor}
          breath={breath}
          missProgress={missProgress}
          brightness={brightnessShared}
          patProgress={patProgress}
          onPress={handlePatWarmth}
          size={heartStageSize}
          accessibilityLabel={`发光大爱心预览：${displayMeta.label}，轻拍传暖`}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="轻拍传暖"
          onPress={handlePatWarmth}
          style={({ pressed }) => [
            styles.patButton,
            {
              backgroundColor: colors.amberSoft,
              borderColor: 'rgba(221, 161, 94, 0.48)',
            },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="sparkles" size={13} color={colors.amberAccentText} />
          <Text style={[styles.patText, { color: colors.amberAccentText }]}>轻拍传暖</Text>
        </Pressable>
      </GlassCard>

      <View style={styles.section}>
        <SectionTitle title="作息与情感灯语" hint="8 态灯语" />
        <View style={styles.stateGrid}>
          {DOLL_PRESENCE_LIST.map((item) => {
            const pressable = isDollPresencePressable(item.state);
            const selected =
              item.kind === 'state' && baseState !== null && item.state === baseState;
            // 高亮单选（真机反馈双框同亮）：想念事件期间只亮想念卡，
            // 选中态边框暂时让位，事件结束恢复；任意时刻至多一框。
            const missHighlight =
              item.state === 'miss' && (missActive || incomingMissActive);
            const highlighted =
              missHighlight ||
              (selected && !missActive && !incomingMissActive) ||
              (item.state === 'dnd' && dndOn && !missActive && !incomingMissActive) ||
              (item.kind === 'system' &&
                snapshot.myPresence === item.state &&
                !missActive &&
                !incomingMissActive) ||
              (item.state === 'idle' &&
                baseState === null &&
                !missActive &&
                !incomingMissActive);
            const stateColor = theme.dollLights[item.state];
            return (
              <Pressable
                key={item.state}
                accessibilityRole={item.state === 'dnd' ? 'switch' : 'button'}
                accessibilityLabel={item.label}
                accessibilityHint={
                  item.kind === 'system'
                    ? '系统状态，不可选'
                    : item.state === 'miss'
                      ? '发送想念事件，不保持选中'
                      : item.state === 'dnd'
                        ? '开关守夜'
                        : undefined
                }
                accessibilityState={
                  item.state === 'dnd'
                    ? { checked: dndOn, disabled: false }
                    : { selected, disabled: !pressable }
                }
                disabled={!pressable}
                onPress={() => handlePressState(item.state)}
                style={({ pressed }) => [
                  styles.stateCard,
                  {
                    backgroundColor: highlighted
                      ? SELECTED_LIFTED_BG(isDark)
                      : theme.surface.l2,
                    // 选中/高亮边框用该态色（守夜为全黑，另靠开关与文案表达）。
                    borderColor: highlighted ? stateColor : theme.border.subtle,
                    borderWidth: highlighted ? 1.5 : 1,
                    opacity: pressable || highlighted ? 1 : 0.72,
                  },
                  pressed && pressable && styles.pressed,
                ]}
              >
                <DollStateDot
                  state={item.state}
                  color={stateColor}
                  breath={breath}
                  missProgress={missProgress}
                  brightness={brightnessShared}
                  coreBorderColor={theme.border.subtle}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.stateLabel,
                    {
                      color: highlighted
                        ? theme.text.accent
                        : pressable
                          ? theme.text.primary
                          : theme.text.secondary,
                    },
                  ]}
                >
                  {item.label}
                </Text>
                {item.state === 'dnd' ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.dndTrack,
                      {
                        backgroundColor: dndOn
                          ? theme.text.accent
                          : theme.surface.nested,
                        borderColor: theme.border.subtle,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.dndKnob,
                        {
                          alignSelf: dndOn ? 'flex-end' : 'flex-start',
                          backgroundColor: dndOn
                            ? theme.text.onCta
                            : theme.text.secondary,
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <GlassCard variant="secondary" level={2} style={styles.brightnessCard}>
        <View style={styles.brightnessHead}>
          <Text style={[styles.brightnessLabel, { color: theme.text.primary }]}>灯效亮度</Text>
          <Text style={[styles.brightnessValue, { color: theme.text.accent }]}>
            {localBrightness}%
          </Text>
        </View>
        <BrightnessSlider
          value={localBrightness}
          onChange={handleBrightnessChange}
          onCommit={handleBrightnessCommit}
        />
      </GlassCard>

      {incomingMissActive || feedback ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.feedback, { color: theme.text.accent }]}
        >
          {incomingMissActive ? 'TA 想念你，灯语双脉亮起' : feedback}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={syncing}
        onPress={() => void handleSync()}
        style={({ pressed }) => [
          styles.syncCta,
          { backgroundColor: syncing ? theme.accent.ctaDisabledBg : theme.accent.cta[1] },
          !syncing && theme.shadow.ctaBloom,
          pressed && !syncing && styles.pressed,
        ]}
      >
        {!syncing ? (
          <LinearGradient
            colors={theme.accent.cta}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
          />
        ) : null}
        {!syncing ? <CtaTopHighlight /> : null}
        <Ionicons
          name="sunny-outline"
          size={18}
          color={syncing ? theme.accent.ctaDisabledText : theme.text.onCta}
        />
        <Text
          style={[
            styles.syncCtaText,
            { color: syncing ? theme.accent.ctaDisabledText : theme.text.onCta },
          ]}
        >
          {syncing ? '正在同步…' : '同步灯语到我的玩偶'}
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.x4,
    paddingBottom: 48,
  },
  containerCompact: {
    gap: spacing.x2,
  },
  stageCardCompact: {
    padding: spacing.x2,
    gap: spacing.x2,
  },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    // P5：右侧操作胶囊统一 30–32dp 高（原 28dp）。
    minHeight: 30,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  onlineText: {
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  stageCard: {
    borderRadius: 24,
    padding: spacing.x4,
    alignItems: 'center',
    gap: spacing.x4,
  },
  patButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 5,
    paddingHorizontal: 16,
    minHeight: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    shadowColor: '#DDA15E',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  patText: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  section: {
    gap: spacing.x2,
  },
  stateGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.x2,
  },
  // v5 票03：卡片收紧，两列仅灯点+名称（守夜另带开关轨）。
  stateCard: {
    width: '48.6%',
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stateDotWrap: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateDotScatter: {
    position: 'absolute',
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
  },
  stateLabel: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  dndTrack: {
    width: 30,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    padding: 2,
    justifyContent: 'center',
  },
  dndKnob: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  brightnessCard: {
    borderRadius: 16,
    padding: spacing.x3,
    gap: spacing.x2,
  },
  brightnessHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brightnessLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  brightnessValue: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  feedback: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  syncCta: {
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    // v4 fixup（票03遗留）：投影载体不带 overflow:'hidden'（会裁 ctaBloom），
    // 渐变自带 radius.pill 裁切。
  },
  syncCtaText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
});
