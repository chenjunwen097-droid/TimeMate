import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { GlassCard } from '@/components/ui/GlassCard';
import { fonts, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

interface MaMaiPromptCardsProps {
  prompts: string[];
  onSelectPrompt: (prompt: string) => void;
  onRefreshPrompts?: () => void;
  heading?: string;
}

export function MaMaiPromptCards({
  prompts,
  onSelectPrompt,
  onRefreshPrompts,
  heading = '可以从这里挑一句聊聊',
}: MaMaiPromptCardsProps) {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);

  return (
    <View style={styles.wrapper}>
      <Image
        accessibilityLabel="麦麦 3D 双只形象"
        source={require('../../assets/images/mamai-pair.png')}
        style={styles.pairArt}
        resizeMode="contain"
      />
      <View style={styles.topRow}>
        <Text style={styles.heading}>{heading}</Text>
        {onRefreshPrompts ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="换一组灵感"
            onPress={onRefreshPrompts}
            style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed]}
          >
            <Ionicons name="sparkles-outline" size={13} color={themeColors.amberAccentText} />
            <Text style={styles.refreshText}>换一组</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.stack}>
        {prompts.map((prompt) => (
          <Pressable
            key={prompt}
            accessibilityRole="button"
            onPress={() => onSelectPrompt(prompt)}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <GlassCard variant="tile" style={styles.innerCard}>
              <View style={styles.leadDot} />
              <Text style={styles.promptText}>{prompt}</Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={themeColors.amberAccentText}
              />
            </GlassCard>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      gap: spacing.x2,
      marginTop: spacing.x1,
    },
    pairArt: {
      width: 190,
      height: 94,
      alignSelf: 'center',
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
    },
    heading: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '600',
    },
    refreshButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.x2,
      paddingVertical: 4,
      borderRadius: 10,
      backgroundColor: colors.amberSoft,
    },
    refreshText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '600',
    },
    stack: {
      gap: spacing.x3,
    },
    innerCard: {
      minHeight: 58,
      paddingHorizontal: spacing.x4,
      paddingVertical: spacing.x3,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
    },
    leadDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: colors.amber,
    },
    promptText: {
      flex: 1,
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '500',
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.99 }],
    },
  });
