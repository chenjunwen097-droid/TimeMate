import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme';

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
  return (
    <View style={styles.wrapper}>
      <View style={styles.topRow}>
        <Text style={styles.heading}>{heading}</Text>
        {onRefreshPrompts ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="换一组灵感"
            onPress={onRefreshPrompts}
            style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed]}
          >
            <Ionicons name="sparkles-outline" size={13} color={colors.amberBright} />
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
            style={({ pressed }) => [styles.shadowWrap, pressed && styles.pressed]}
          >
            <LinearGradient
              colors={['rgba(233, 185, 127, 0.72)', 'rgba(201, 130, 141, 0.45)', 'rgba(116, 92, 70, 0.38)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.gradientBorder}
            >
              <View style={styles.innerCard}>
                <View style={styles.leadDot} />
                <Text style={styles.promptText}>{prompt}</Text>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={colors.amberBright}
                />
              </View>
            </LinearGradient>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: spacing.x2,
    marginTop: spacing.x1,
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
    backgroundColor: 'rgba(221, 161, 94, 0.12)',
  },
  refreshText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  stack: {
    gap: spacing.x3,
  },
  shadowWrap: {
    borderRadius: 16,
    shadowColor: '#DDA15E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 4,
  },
  gradientBorder: {
    borderRadius: 16,
    padding: 1.5,
  },
  innerCard: {
    minHeight: 58,
    borderRadius: 14.5,
    backgroundColor: '#221D19',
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
