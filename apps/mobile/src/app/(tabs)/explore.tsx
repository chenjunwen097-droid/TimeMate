import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Screen } from '@/components/AppChrome';
import { SandboxTree } from '@/components/Illustrations';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function ExploreScreen() {
  const { commonMemories } = usePrototype();
  const { height } = useWindowDimensions();
  const compact = height < 760;

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.exploreLayout, compact && styles.exploreLayoutCompact]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>一起探索</Text>
        <Text style={styles.subtitle}>只放你们可以一起进入的空间和共同记忆。</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/relationship/story-game')}
        style={({ pressed }) => [
          styles.largeEntry,
          compact && styles.largeEntryCompact,
          pressed && styles.pressed,
        ]}
      >
        <LinearGradient colors={['#F1E9FF', '#FFECE6']} style={StyleSheet.absoluteFill} />
        <View style={styles.entryCopy}>
          <View style={[styles.entryIcon, { backgroundColor: '#E5DAFF' }]}>
            <Ionicons name="book-outline" size={24} color={colors.lavenderDark} />
          </View>
          <View>
            <Text style={styles.entryTitle}>剧情游戏</Text>
            <Text style={styles.entryBody}>一起走进不同故事，在选择里看见彼此。</Text>
          </View>
          <View style={styles.comingSoon}>
            <Text style={styles.comingSoonText}>即将开放</Text>
          </View>
        </View>
        <View style={styles.storyArt}>
          <View style={styles.storyPageLeft} />
          <View style={styles.storyPageRight} />
          <Ionicons name="sparkles" size={24} color="#A678C8" />
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/relationship/sandbox')}
        style={({ pressed }) => [
          styles.sandboxEntry,
          compact && styles.sandboxEntryCompact,
          pressed && styles.pressed,
        ]}
      >
        <SandboxTree />
        <View style={styles.sandboxOverlay}>
          <Text style={styles.entryTitle}>关系沙盘</Text>
          <Text style={styles.entryBody}>把难以说出口的感受，放进一个共同空间。</Text>
          <View style={styles.inlineAction}>
            <Text style={styles.inlineActionText}>看看入口</Text>
            <Ionicons name="arrow-forward" size={16} color={colors.lavenderDark} />
          </View>
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/memories')}
        style={({ pressed }) => [
          styles.memoryEntry,
          compact && styles.memoryEntryCompact,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.memoryStack}>
          <View style={[styles.memoryTile, styles.memoryTileBack]} />
          <View style={[styles.memoryTile, styles.memoryTileMiddle]} />
          <LinearGradient colors={['#E7E4FF', '#FFF0E8']} style={styles.memoryTileFront}>
            <Ionicons name="images-outline" size={28} color={colors.lavenderDark} />
          </LinearGradient>
        </View>
        <View style={styles.memoryCopy}>
          <View style={styles.memoryTitleRow}>
            <Text style={styles.entryTitle}>共同回忆</Text>
            <Text style={styles.memoryCount}>{commonMemories.length} 条</Text>
          </View>
          <Text style={styles.entryBody}>状态卡片、情感胶囊和你们收藏的话，都在这里。</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.inkSoft} />
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  exploreLayout: {
    flex: 1,
    gap: 12,
    paddingBottom: 100,
  },
  exploreLayoutCompact: {
    gap: 8,
    paddingBottom: 92,
  },
  header: {
    paddingTop: spacing.x3,
    gap: 4,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.display,
  },
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
  },
  largeEntry: {
    minHeight: 136,
    borderRadius: 26,
    overflow: 'hidden',
    padding: spacing.x4,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.78)',
  },
  largeEntryCompact: {
    minHeight: 124,
  },
  entryCopy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    paddingRight: 120,
    zIndex: 2,
  },
  entryIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '700',
  },
  entryBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
  },
  comingSoon: {
    position: 'absolute',
    right: spacing.x4,
    bottom: spacing.x4,
    minHeight: 30,
    borderRadius: 15,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  comingSoonText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
  },
  storyArt: {
    position: 'absolute',
    right: 18,
    top: 24,
    width: 102,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyPageLeft: {
    position: 'absolute',
    width: 58,
    height: 76,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.72)',
    left: 14,
    transform: [{ rotate: '-8deg' }],
  },
  storyPageRight: {
    position: 'absolute',
    width: 58,
    height: 76,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.56)',
    right: 14,
    transform: [{ rotate: '8deg' }],
  },
  sandboxEntry: {
    minHeight: 154,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.8)',
  },
  sandboxEntryCompact: {
    minHeight: 144,
  },
  sandboxOverlay: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 12,
    padding: spacing.x3,
    borderRadius: 18,
    backgroundColor: 'rgba(251,250,255,0.9)',
    gap: spacing.x1,
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
    marginTop: spacing.x2,
  },
  inlineActionText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  memoryEntry: {
    minHeight: 98,
    borderRadius: 24,
    padding: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.84)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x4,
  },
  memoryEntryCompact: {
    minHeight: 90,
  },
  memoryStack: {
    width: 68,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memoryTile: {
    position: 'absolute',
    width: 48,
    height: 58,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  memoryTileBack: {
    backgroundColor: '#F1D9E5',
    transform: [{ rotate: '-14deg' }, { translateX: -8 }],
  },
  memoryTileMiddle: {
    backgroundColor: '#DCE7FF',
    transform: [{ rotate: '12deg' }, { translateX: 8 }],
  },
  memoryTileFront: {
    width: 54,
    height: 64,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  memoryCopy: {
    flex: 1,
    gap: spacing.x1,
  },
  memoryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  memoryCount: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
});
