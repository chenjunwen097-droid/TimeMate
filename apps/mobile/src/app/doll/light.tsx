import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader, Screen, SectionTitle } from '@/components/AppChrome';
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

const BRIGHTNESS_PRESETS = [30, 68, 100] as const;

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

export default function DollLightScreen() {
  const { isDark, colors, theme } = useTheme();
  const { snapshot, partnerMeta, syncing, setMyPresence, setBrightness, sendPatWarmth } =
    useDoll();
  const [selectedState, setSelectedState] = useState<DollPresenceState>(
    snapshot.myPresence,
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedMeta = DOLL_PRESENCE_META[selectedState];
  const activeBrightness = snapshot.device.brightnessPercent;

  const handleSync = async () => {
    await setMyPresence(selectedState);
    setFeedback(`已将「${selectedMeta.label}」灯语同步到玩偶`);
  };

  const handlePatWarmth = async () => {
    await sendPatWarmth();
    setFeedback('已轻拍传暖，TA 的玩偶正在呼吸微光');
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

        <View
          accessibilityLabel={`5×5 玩偶点阵预览：${selectedMeta.label}`}
          style={[
            styles.matrixFrame,
            {
              // 深浅双模式都用深咖盘（绝不做纯白盘），暖黄灯珠才看得清。
              backgroundColor: theme.surface.matrixBoard,
              borderColor: theme.border.subtle,
            },
          ]}
        >
          <View style={styles.matrixGrid}>
            {selectedMeta.matrix.map((lit, index) => (
              <View key={index} style={styles.matrixCell}>
                <View
                  style={[
                    styles.matrixLed,
                    lit
                      ? {
                          backgroundColor: theme.dollLights[selectedState],
                          shadowColor: theme.dollLights[selectedState],
                          shadowOpacity: 0.85,
                          shadowRadius: 6,
                          shadowOffset: { width: 0, height: 0 },
                        }
                      : {
                          backgroundColor: theme.surface.matrixLedOff,
                        },
                  ]}
                />
              </View>
            ))}
          </View>
        </View>

        <View style={styles.stageFooter}>
          <View style={styles.stageCopy}>
            <Text style={[styles.stageTitle, { color: theme.text.primary }]}>
              {partnerMeta.shortLabel}
            </Text>
            <Text style={[styles.stageSubtitle, { color: theme.text.secondary }]}>
              {selectedMeta.breathingCurve} 慢呼吸 · {selectedMeta.description}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="轻拍传暖"
            onPress={() => void handlePatWarmth()}
            style={({ pressed }) => [
              styles.patPill,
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
        </View>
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
            {activeBrightness}%
          </Text>
        </View>
        <View style={styles.brightnessRow}>
          {BRIGHTNESS_PRESETS.map((preset) => {
            const active = Math.abs(activeBrightness - preset) <= 8;
            return (
              <Pressable
                key={preset}
                accessibilityRole="button"
                accessibilityLabel={`亮度 ${preset}%`}
                onPress={() => void setBrightness(preset)}
                style={({ pressed }) => [
                  styles.brightnessChip,
                  {
                    backgroundColor: active
                      ? SELECTED_LIFTED_BG(isDark)
                      : theme.surface.nested,
                    borderColor: active ? theme.border.selected : theme.border.subtle,
                    borderWidth: active ? 1.5 : 1,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.brightnessChipText,
                    { color: active ? theme.text.accent : theme.text.secondary },
                  ]}
                >
                  {preset}%
                </Text>
              </Pressable>
            );
          })}
        </View>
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
  matrixFrame: {
    width: 140,
    height: 140,
    borderRadius: 22,
    borderWidth: 1,
    padding: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  matrixGrid: {
    width: 110,
    height: 110,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  matrixCell: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matrixLed: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  stageFooter: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x3,
  },
  stageCopy: {
    flex: 1,
    gap: 2,
  },
  stageTitle: {
    fontFamily: fonts.display,
    fontSize: 14,
    fontWeight: '700',
  },
  stageSubtitle: {
    fontFamily: fonts.body,
    fontSize: 11,
  },
  patPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    minHeight: 32,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  patText: {
    fontFamily: fonts.body,
    fontSize: 11,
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
  brightnessRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  brightnessChip: {
    flex: 1,
    minHeight: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brightnessChipText: {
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
