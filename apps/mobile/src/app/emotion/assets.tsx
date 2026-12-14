import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader, Pill, Screen } from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { assetTiles } from '@/prototype/fixtures';
import { fonts, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

const filters = ['全部', '照片', '语音', '文字', '视频'];

export default function AssetsScreen() {
  const { isDark, colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const [filter, setFilter] = useState('全部');
  const insets = useSafeAreaInsets();

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader
        title="情绪素材"
        subtitle="把陪你走过情绪的东西留在这里"
        right={
          <View style={styles.counter}>
            <Text style={styles.counterText}>18</Text>
          </View>
        }
      />
      <View style={styles.filters}>
        {filters.map((item) => (
          <Pill key={item} label={item} selected={filter === item} onPress={() => setFilter(item)} />
        ))}
      </View>

      <View style={styles.grid}>
        {assetTiles.map((tile) => (
          <Pressable key={tile.id} accessibilityRole="button" style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
            <LinearGradient colors={tile.colors as [string, string]} style={styles.tileGradient}>
              <Ionicons name={tile.icon as keyof typeof Ionicons.glyphMap} size={36} color="rgba(255,255,255,0.92)" />
              <Text style={styles.tileLabel}>{tile.label}</Text>
            </LinearGradient>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" style={styles.addTile}>
          <Ionicons name="add" size={30} color={themeColors.amberAccentText} />
          <Text style={styles.addText}>添加素材</Text>
        </Pressable>
      </View>

      <GlassCard variant="secondary" level={1} style={styles.privateNote}>
        <Ionicons name="lock-closed-outline" size={17} color={themeColors.amberAccentText} />
        <Text style={styles.privateText}>素材默认只对自己可见，只有你主动分享才会进入共同空间。</Text>
      </GlassCard>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
    },
    counter: {
      minWidth: 38,
      height: 32,
      borderRadius: 16,
      paddingHorizontal: spacing.x2,
      backgroundColor: colors.glassSurface,
      borderWidth: 1,
      borderColor: colors.glassBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    counterText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      ...typeScale.small,
    },
    filters: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.x2,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.x2,
    },
    tile: {
      width: '48.2%',
      height: 108,
      borderRadius: 22,
      overflow: 'hidden',
    },
    tileGradient: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x2,
    },
    tileLabel: {
      color: 'rgba(255,255,255,0.94)',
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '600',
    },
    addTile: {
      width: '48.2%',
      height: 108,
      borderRadius: 22,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: isDark ? 'rgba(231, 174, 100, 0.35)' : colors.warmBorder,
      backgroundColor: colors.glassSurface,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x2,
    },
    addText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '600',
    },
    privateNote: {
      flexDirection: 'row',
      gap: spacing.x2,
      alignItems: 'center',
      padding: spacing.x3,
    },
    privateText: {
      flex: 1,
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 18,
    },
    pressed: {
      opacity: 0.74,
    },
  });
