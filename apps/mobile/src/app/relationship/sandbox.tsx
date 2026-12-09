import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader, PrimaryButton, Screen } from '@/components/AppChrome';
import { SandboxTree } from '@/components/Illustrations';
import { GlassCard } from '@/components/ui/GlassCard';
import { fonts, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export default function SandboxScreen() {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const insets = useSafeAreaInsets();

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="关系沙盘" subtitle="和 TA 一起，探索更好的我们" />
      <SandboxTree />
      <View style={styles.copy}>
        <Text style={styles.title}>这里会慢慢长成你们的小世界</Text>
        <Text style={styles.body}>
          未来可以一起摆放心里的物件、留下共同的故事。当前原型先保留这个入口。
        </Text>
      </View>
      <View style={styles.featureRow}>
        {[
          ['leaf-outline', '共同场景'],
          ['sparkles-outline', '情绪摆件'],
          ['time-outline', '历史记录'],
        ].map(([icon, label]) => (
          <GlassCard key={label} variant="tile" style={styles.feature}>
            <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={themeColors.amberAccentText} />
            <Text style={styles.featureText}>{label}</Text>
          </GlassCard>
        ))}
      </View>
      <PrimaryButton label="进入原型入口" icon="arrow-forward" onPress={() => {}} />
      <Text style={styles.note}>场景编辑和双人同步暂未开放。</Text>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
    },
    copy: {
      gap: spacing.x2,
      alignItems: 'center',
    },
    title: {
      color: colors.ink,
      fontFamily: fonts.display,
      ...typeScale.title,
      textAlign: 'center',
    },
    body: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      ...typeScale.body,
      textAlign: 'center',
    },
    featureRow: {
      flexDirection: 'row',
      gap: spacing.x2,
    },
    feature: {
      flex: 1,
      minHeight: 82,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x2,
    },
    featureText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '600',
    },
    note: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 11,
      textAlign: 'center',
    },
  });
