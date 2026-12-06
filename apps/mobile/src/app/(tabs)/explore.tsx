import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Screen } from '@/components/AppChrome';
import { CommonMemoriesArt } from '@/components/Illustrations';
import { usePrototype } from '@/prototype/PrototypeContext';
import { ROOM_OVERVIEW_COVER } from '@/room/roomConfig';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function ExploreScreen() {
  const { commonMemories } = usePrototype();
  const { height } = useWindowDimensions();
  const compact = height < 760;

  const statusCount = commonMemories.filter((m) => m.kind === 'status').length;
  const capsuleCount = commonMemories.filter((m) => m.kind === 'capsule').length;
  const messageCount = commonMemories.filter((m) => m.kind === 'message').length;
  const latestMemory = commonMemories[0] ?? null;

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

      <View style={styles.cardsColumn}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="进入沉浸房间"
          onPress={() => router.push('/room' as Href)}
          style={({ pressed }) => [
            styles.roomCardWrap,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.roomCoverWrap, !compact && styles.roomCoverWrapTall]}>
            <Image
              source={ROOM_OVERVIEW_COVER}
              style={styles.roomCoverImage}
              resizeMode="cover"
            />
            <LinearGradient
              colors={['rgba(18,14,11,0.06)', 'rgba(18,14,11,0.52)']}
              style={StyleSheet.absoluteFill}
            />
            <View style={[styles.badge, styles.roomCoverBadge]}>
              <Ionicons name="sparkles" size={12} color={colors.amberBright} />
              <Text style={styles.badgeText}>暖灯书房 · 暗房胶片</Text>
            </View>
          </View>
          <View style={styles.roomBody}>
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

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="打开共同回忆"
          onPress={() => router.push('/memories')}
          style={({ pressed }) => [
            styles.featureCard,
            styles.memoryCard,
            pressed && styles.pressed,
          ]}
        >
          <LinearGradient
            colors={['rgba(44,34,27,0.92)', 'rgba(24,20,17,0.96)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.memoryTopRow}>
            <View style={styles.badge}>
              <Ionicons name="images-outline" size={12} color={colors.amberBright} />
              <Text style={styles.badgeText}>共 {commonMemories.length} 条珍藏</Text>
            </View>
            <CommonMemoriesArt />
          </View>

          <View style={styles.cardOverlay}>
            <Text style={styles.entryTitle}>共同回忆</Text>
            <Text numberOfLines={1} style={styles.entryBody}>
              状态卡片、情感胶囊和你们收藏的话，都在这里。
            </Text>
          </View>

          <View style={styles.memoryStatsRow}>
            <View style={styles.memoryStatChip}>
              <Text style={styles.memoryStatText}>状态卡片 {statusCount}</Text>
            </View>
            <View style={styles.memoryStatChip}>
              <Text style={styles.memoryStatText}>情感胶囊 {capsuleCount}</Text>
            </View>
            <View style={styles.memoryStatChip}>
              <Text style={styles.memoryStatText}>收藏的话 {messageCount}</Text>
            </View>
          </View>

          {latestMemory ? (
            <View style={styles.latestMemoryRow}>
              <View style={styles.latestTag}>
                <Text style={styles.latestTagText}>最近珍藏</Text>
              </View>
              <Text numberOfLines={1} style={styles.latestMemoryText}>
                {latestMemory.title || latestMemory.body}
              </Text>
              <Text style={styles.latestMemoryDate}>{latestMemory.date}</Text>
            </View>
          ) : null}

          <View style={styles.inlineActionTight}>
            <Text style={styles.inlineActionText}>翻开回忆</Text>
            <Ionicons name="arrow-forward" size={15} color={colors.amberBright} />
          </View>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  exploreLayout: {
    flex: 1,
    gap: spacing.x4,
    paddingBottom: 100,
  },
  exploreLayoutCompact: {
    gap: spacing.x3,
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
  cardsColumn: {
    flex: 1,
    gap: spacing.x3,
  },
  roomCardWrap: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.42)',
    backgroundColor: colors.surface,
  },
  roomCoverWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    overflow: 'hidden',
    backgroundColor: '#191410',
  },
  roomCoverWrapTall: {
    aspectRatio: 16 / 10,
  },
  roomCoverImage: {
    width: '100%',
    height: '100%',
  },
  roomCoverBadge: {
    position: 'absolute',
    left: spacing.x3,
    top: spacing.x3,
  },
  roomBody: {
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
    gap: 2,
    backgroundColor: 'rgba(24, 20, 17, 0.96)',
  },
  featureCard: {
    borderRadius: 24,
    overflow: 'hidden',
    gap: spacing.x3,
    padding: spacing.x4,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  memoryCard: {
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  memoryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  memoryStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  memoryStatChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 248, 240, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 248, 240, 0.08)',
  },
  memoryStatText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  latestMemoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x2,
    borderRadius: 12,
    backgroundColor: 'rgba(22, 18, 15, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.16)',
  },
  latestTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(221, 161, 94, 0.16)',
  },
  latestTagText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  latestMemoryText: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  latestMemoryDate: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  inlineActionTight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  badge: {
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
  badgeText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  cardOverlay: {
    gap: 2,
  },
  entryTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
  },
  entryBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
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
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
});
