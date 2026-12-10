import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader, Screen, SectionTitle } from '@/components/AppChrome';
import { BrightnessSlider } from '@/components/doll/BrightnessSlider';
import { HeartMatrix } from '@/components/doll/HeartMatrix';
import {
  resolveBreathSeconds,
  resolveDollLightColor,
} from '@/components/doll/heartMatrix';
import { BreathingAmberAura } from '@/components/LivingAmberGlow';
import { GlassCard } from '@/components/ui/GlassCard';
import { useDoll } from '@/doll/DollProvider';
import {
  DOLL_PRESENCE_LIST,
  DOLL_PRESENCE_META,
  type DollPresenceState,
} from '@/doll/protocol';
import { fonts, radius, spacing } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

/** 把 #RRGGBB 灯语色转成带透明度的同色，用于选中态圆点外环光晕。 */
function hexWithAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const value = match[1];
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 选中态提亮一档的背景（ui.md §7，tokens 里没有对应项，取文档原值）。 */
const SELECTED_LIFTED_BG = (isDark: boolean): string =>
  isDark ? 'rgba(88, 62, 34, 0.65)' : '#FCEAD4';

/** 轻拍脉冲总时长（ms）：脉冲未走完时忽略重复轻拍，避免重复发硬件事件。 */
const PAT_GUARD_MS = 2200;

export default function DollLightScreen() {
  const { isDark, colors, theme } = useTheme();
  const { snapshot, syncing, setMyPresence, setBrightness, sendPatWarmth } =
    useDoll();
  const [selectedState, setSelectedState] = useState<DollPresenceState>(
    snapshot.myPresence,
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  // 亮度本地 state：拖动时只更新这里（灯阵实时联动），松手/节流后才同步硬件。
  const [localBrightness, setLocalBrightness] = useState(
    snapshot.device.brightnessPercent,
  );
  const slidingRef = useRef(false);
  // 轻拍脉冲触发器：递增即触发 HeartMatrix 一次 2200ms 高亮脉冲。
  const [pulseKey, setPulseKey] = useState(0);
  const lastPatAtRef = useRef(0);

  const selectedMeta = DOLL_PRESENCE_META[selectedState];
  // 灯色与呼吸时长优先读 theme（A 路已按 §六更新），旧表时自动回退 §六常量。
  const lightColor = resolveDollLightColor(theme.dollLights, selectedState);
  const breathSeconds = resolveBreathSeconds(
    theme.dollBreathDurations,
    selectedState,
  );

  // 非拖动时跟随硬件快照（例如 setBrightness 返回后），拖动中不覆盖本地值。
  useEffect(() => {
    if (!slidingRef.current) {
      setLocalBrightness(snapshot.device.brightnessPercent);
    }
  }, [snapshot.device.brightnessPercent]);

  const handleSync = async () => {
    await setMyPresence(selectedState);
    setFeedback(`已将「${selectedMeta.label}」灯语同步到玩偶`);
  };

  const handlePatWarmth = async () => {
    const now = Date.now();
    if (now - lastPatAtRef.current < PAT_GUARD_MS) return;
    lastPatAtRef.current = now;
    setPulseKey((key) => key + 1);
    // 硬件事件只发一次：视觉脉冲与 sendPatWarmth 一一对应。
    await sendPatWarmth();
    setFeedback('已轻拍传暖，TA 的玩偶正在呼吸微光');
  };

  const handleBrightnessChange = (value: number) => {
    slidingRef.current = true;
    setLocalBrightness(value);
  };

  const handleBrightnessCommit = (value: number) => {
    slidingRef.current = false;
    void setBrightness(value);
  };

  return (
    <Screen scroll bottomInset={false} silkBackdrop style={styles.container}>
      <PageHeader
        title="玩偶灯语"
        subtitle="5×5 WS2812 点阵 · 双端联动"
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
            <View style={[styles.onlineDot, { backgroundColor: theme.semantic.activeText }]} />
            <Text style={[styles.onlineText, { color: theme.semantic.activeText }]}>
              {snapshot.device.online ? `在线 ${snapshot.device.batteryPercent}%` : '离线'}
            </Text>
          </View>
        }
      />

      <GlassCard variant="primary" level={3} style={styles.stageCard}>
        <BreathingAmberAura
          size={190}
          color={isDark ? 'rgba(221, 161, 94, 0.24)' : 'rgba(221, 161, 94, 0.22)'}
          style={styles.stageAura}
        />

        <HeartMatrix
          matrix={selectedMeta.matrix}
          color={lightColor}
          breathingSeconds={breathSeconds}
          brightnessPercent={localBrightness}
          pulseKey={pulseKey}
          boardColor={theme.surface.matrixBoard}
          borderColor={theme.border.subtle}
          offColor={theme.surface.matrixLedOff}
          onPress={() => void handlePatWarmth()}
          accessibilityLabel={`5×5 玩偶点阵预览：${selectedMeta.label}，轻拍传暖`}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="轻拍传暖"
          onPress={() => void handlePatWarmth()}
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
        <SectionTitle title="作息与情感灯语" hint="8 态切换" />
        <View style={styles.stateGrid}>
          {DOLL_PRESENCE_LIST.map((item) => {
            const active = item.state === selectedState;
            return (
              <Pressable
                key={item.state}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setSelectedState(item.state);
                  setFeedback(null);
                }}
                style={({ pressed }) => [
                  styles.stateCard,
                  {
                    backgroundColor: active
                      ? SELECTED_LIFTED_BG(isDark)
                      : theme.surface.l2,
                    borderColor: active ? theme.border.selected : theme.border.subtle,
                    borderWidth: active ? 1.5 : 1,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.stateDotWrap,
                    active && {
                      borderColor: hexWithAlpha(theme.dollLights[item.state], 0.45),
                      shadowColor: theme.dollLights[item.state],
                      shadowOpacity: 0.55,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 0 },
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.stateDot,
                      { backgroundColor: theme.dollLights[item.state] },
                    ]}
                  />
                </View>
                <View style={styles.stateCopy}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.stateLabel,
                      { color: active ? theme.text.accent : theme.text.primary },
                    ]}
                  >
                    {item.label}
                  </Text>
                  <Text numberOfLines={1} style={[styles.stateDesc, { color: theme.text.secondary }]}>
                    {item.description}
                  </Text>
                </View>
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

      {feedback ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.feedback, { color: theme.text.accent }]}
        >
          {feedback}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={syncing}
        onPress={() => void handleSync()}
        style={({ pressed }) => [
          styles.syncCta,
          { backgroundColor: syncing ? theme.accent.ctaDisabledBg : 'transparent' },
          !syncing && theme.shadow.ctaBloom,
          pressed && !syncing && styles.pressed,
        ]}
      >
        {!syncing ? (
          <LinearGradient
            colors={theme.accent.cta}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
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
    paddingBottom: 32,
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
  stageAura: {
    position: 'absolute',
    top: -12,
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
  stateCard: {
    width: '48.6%',
    borderRadius: 16,
    paddingHorizontal: spacing.x3,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  stateDotWrap: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  stateCopy: {
    flex: 1,
    gap: 1,
  },
  stateLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  stateDesc: {
    fontFamily: fonts.body,
    fontSize: 10,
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
    overflow: 'hidden',
    backgroundColor: 'transparent',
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
