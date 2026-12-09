import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader, PrimaryButton, Screen, SectionTitle } from '@/components/AppChrome';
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

export default function DollLightScreen() {
  const { isDark, colors, gradients } = useTheme();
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
                backgroundColor: colors.glassSurface,
                borderColor: colors.glassBorder,
                borderTopColor: colors.glassHighlight,
              },
            ]}
          >
            <View style={[styles.onlineDot, { backgroundColor: colors.mintDark }]} />
            <Text style={[styles.onlineText, { color: colors.mintDark }]}>
              {snapshot.device.online ? `在线 ${snapshot.device.batteryPercent}%` : '离线'}
            </Text>
          </View>
        }
      />

      <GlassCard variant="primary" style={styles.stageCard}>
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
              backgroundColor: isDark ? 'rgba(20, 16, 13, 0.90)' : 'rgba(42, 32, 24, 0.92)',
              borderColor: 'rgba(243, 204, 142, 0.42)',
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
                          backgroundColor: selectedMeta.ledColor,
                          shadowColor: selectedMeta.ledColor,
                          shadowOpacity: 0.85,
                          shadowRadius: 6,
                          shadowOffset: { width: 0, height: 0 },
                        }
                      : {
                          backgroundColor: 'rgba(164, 153, 141, 0.20)',
                        },
                  ]}
                />
              </View>
            ))}
          </View>
        </View>

        <View style={styles.stageFooter}>
          <View style={styles.stageCopy}>
            <Text style={[styles.stageTitle, { color: colors.ink }]}>
              {partnerMeta.shortLabel}
            </Text>
            <Text style={[styles.stageSubtitle, { color: colors.inkSoft }]}>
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
                    backgroundColor: active ? colors.glassWarmSurface : colors.glassSurface,
                    borderColor: active ? colors.amber : colors.glassBorder,
                    borderTopColor: active ? colors.amberBright : colors.glassHighlight,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.stateDot, { backgroundColor: item.ledColor }]} />
                <View style={styles.stateCopy}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.stateLabel,
                      { color: active ? colors.amberAccentText : colors.ink },
                    ]}
                  >
                    {item.label}
                  </Text>
                  <Text numberOfLines={1} style={[styles.stateDesc, { color: colors.inkSoft }]}>
                    {item.description}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <GlassCard variant="secondary" style={styles.brightnessCard}>
        <View style={styles.brightnessHead}>
          <Text style={[styles.brightnessLabel, { color: colors.ink }]}>灯效亮度</Text>
          <Text style={[styles.brightnessValue, { color: colors.amberAccentText }]}>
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
                    backgroundColor: active ? colors.amberSoft : colors.surfaceRaised,
                    borderColor: active ? colors.amber : colors.line,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.brightnessChipText,
                    { color: active ? colors.amberAccentText : colors.inkSoft },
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
          style={[styles.feedback, { color: colors.amberAccentText }]}
        >
          {feedback}
        </Text>
      ) : null}

      <PrimaryButton
        label={syncing ? '正在同步…' : '同步灯语到我的玩偶'}
        icon="sunny-outline"
        disabled={syncing}
        onPress={() => void handleSync()}
      />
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
    minHeight: 28,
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
    overflow: 'hidden',
    borderWidth: 1,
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
    borderWidth: 1,
    paddingHorizontal: spacing.x3,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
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
    borderWidth: 1,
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
    borderWidth: 1,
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
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
});
