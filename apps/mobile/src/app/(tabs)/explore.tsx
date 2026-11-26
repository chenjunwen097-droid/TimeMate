import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Screen } from '@/components/AppChrome';
import { SandboxTree } from '@/components/Illustrations';
import { usePrototype } from '@/prototype/PrototypeContext';
import { ROOM_BACKDROPS } from '@/room/roomConfig';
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
        accessibilityLabel="进入沉浸房间"
        onPress={() => router.push('/room' as Href)}
        style={({ pressed }) => [
          styles.roomEntry,
          compact && styles.roomEntryCompact,
          pressed && styles.pressed,
        ]}
      >
        <Image
          source={ROOM_BACKDROPS.warm_lamp}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
        <LinearGradient
          colors={['rgba(18,14,11,0.16)', 'rgba(18,14,11,0.86)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.roomBadge}>
          <Ionicons name="sparkles" size={12} color={colors.amberBright} />
          <Text style={styles.roomBadgeText}>暖灯书房 · 暗房胶片</Text>
        </View>
        <View style={styles.roomOverlay}>
          <Text style={styles.entryTitle}>沉浸房间</Text>
          <Text numberOfLines={2} style={styles.entryBody}>
            听光影流转晨昏，轻触暖灯传暖，把共同影像冲印挂上墙。
          </Text>
          <View style={styles.inlineAction}>
            <Text style={styles.inlineActionText}>推门进入</Text>
            <Ionicons name="arrow-forward" size={15} color={colors.amberBright} />
          </View>
        </View>
      </Pressable>

      <View style={styles.pairRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/relationship/story-game')}
          style={({ pressed }) => [
            styles.halfEntry,
            compact && styles.halfEntryCompact,
            pressed && styles.pressed,
          ]}
        >
          <LinearGradient colors={['#2A231D', '#211B16']} style={StyleSheet.absoluteFill} />
          <View style={[styles.entryIcon, { backgroundColor: colors.amberSoft }]}>
            <Ionicons name="book-outline" size={20} color={colors.amberBright} />
          </View>
          <View style={styles.halfCopy}>
            <Text style={styles.halfTitle}>剧情游戏</Text>
            <Text numberOfLines={2} style={styles.entryBody}>
              在选择里看见彼此
            </Text>
          </View>
          <View style={styles.comingSoonInline}>
            <Text style={styles.comingSoonText}>即将开放</Text>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/relationship/sandbox')}
          style={({ pressed }) => [
            styles.halfEntry,
            compact && styles.halfEntryCompact,
            pressed && styles.pressed,
          ]}
        >
          <SandboxTree />
          <LinearGradient
            colors={['rgba(26,22,19,0.25)', 'rgba(26,22,19,0.92)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.halfCopy}>
            <Text style={styles.halfTitle}>关系沙盘</Text>
            <Text numberOfLines={2} style={styles.entryBody}>
              放进一个共同空间
            </Text>
          </View>
          <View style={styles.inlineAction}>
            <Text style={styles.inlineActionText}>看看入口</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.amberBright} />
          </View>
        </Pressable>
      </View>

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
          <LinearGradient colors={['#332820', '#231D19']} style={styles.memoryTileFront}>
            <Ionicons name="images-outline" size={28} color={colors.amberBright} />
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
  roomEntry: {
    minHeight: 162,
    borderRadius: 22,
    overflow: 'hidden',
    justifyContent: 'space-between',
    padding: spacing.x4,
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.42)',
    backgroundColor: colors.surface,
  },
  roomEntryCompact: {
    minHeight: 146,
  },
  roomBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(22, 18, 15, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.35)',
  },
  roomBadgeText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  roomOverlay: {
    gap: 2,
  },
  pairRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfEntry: {
    flex: 1,
    minHeight: 144,
    borderRadius: 20,
    overflow: 'hidden',
    padding: spacing.x3,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.warmBorder,
    backgroundColor: colors.surface,
  },
  halfEntryCompact: {
    minHeight: 130,
  },
  halfCopy: {
    gap: 2,
    marginTop: 'auto',
  },
  halfTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '700',
  },
  comingSoonInline: {
    alignSelf: 'flex-start',
    marginTop: 6,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
    backgroundColor: colors.amberSoft,
  },
  largeEntry: {
    minHeight: 136,
    borderRadius: 22,
    overflow: 'hidden',
    padding: spacing.x4,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.warmBorder,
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
    backgroundColor: colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  comingSoonText: {
    color: colors.amberBright,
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
    borderRadius: 16,
    backgroundColor: 'rgba(244,236,224,0.14)',
    left: 14,
    transform: [{ rotate: '-8deg' }],
  },
  storyPageRight: {
    position: 'absolute',
    width: 58,
    height: 76,
    borderRadius: 16,
    backgroundColor: 'rgba(244,236,224,0.10)',
    right: 14,
    transform: [{ rotate: '8deg' }],
  },
  sandboxEntry: {
    minHeight: 154,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.warmBorder,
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
    borderRadius: 16,
    backgroundColor: 'rgba(26,22,19,0.88)',
    borderWidth: 1,
    borderColor: colors.warmBorder,
    gap: spacing.x1,
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
    marginTop: spacing.x2,
  },
  inlineActionText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  memoryEntry: {
    minHeight: 98,
    borderRadius: 22,
    padding: spacing.x3,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.warmBorder,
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
    borderColor: colors.warmBorder,
  },
  memoryTileBack: {
    backgroundColor: '#3B2D28',
    transform: [{ rotate: '-14deg' }, { translateX: -8 }],
  },
  memoryTileMiddle: {
    backgroundColor: '#2D343E',
    transform: [{ rotate: '12deg' }, { translateX: 8 }],
  },
  memoryTileFront: {
    width: 54,
    height: 64,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.warmBorder,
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
