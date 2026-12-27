import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowRight, Image as ImageIcon } from 'lucide-react-native';
import { GlassSurface, Screen } from '../../src/components';
import { useCommonMemories } from '../../src/providers';
import { ROOM_OVERVIEW_COVER } from '../../src/room/roomAssets';
import { useTabBarLayout } from '../../src/components/useTabBarLayout';
import { useThemeMode, useThemeTokens } from '../../src/theme';

const MEMORY_CARDS_ART = {
  light: require('../../assets/light/pearl-glow/memory-cards.png'),
  dark: require('../../assets/dark/warm-glass/memory-deck-3d.png'),
};

function formatMemoryShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ExploreScreen() {
  const mode = useThemeMode();
  const tokens = useThemeTokens(mode);
  const router = useRouter();
  const { stats } = useCommonMemories();

  const latestTitle =
    stats.latestItem?.title?.trim() ||
    stats.latestItem?.body?.trim() ||
    '先去写张状态卡或拆封胶囊吧';
  const latestTime = formatMemoryShortTime(stats.latestItem?.createdAt);
  const isDark = mode === 'dark';
  const compact = useWindowDimensions().width < 380;
  const { scrollPadding } = useTabBarLayout(mode);

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: scrollPadding }]} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={[styles.heading, { color: tokens.textPrimary }]}>一起探索</Text>
        <Text style={[styles.subheading, { color: tokens.textSecondary }]}>
          只放你们可以一起进入的空间和共同记忆。
        </Text>

        {/* Card 1: Immersive Room (Surface L3) */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="进入沉浸房间"
          onPress={() => router.push('/room' as never)}
        >
          <GlassSurface level="L3" borderRadius={isDark ? 28 : 30} contentStyle={styles.roomCard}>
            <View style={[styles.roomCoverWrap, isDark && styles.warmCover]}>
              <Image
                source={ROOM_OVERVIEW_COVER}
                style={[styles.roomCover, !isDark && pearl.roomCover]}
                resizeMode="cover"
              />
              {!isDark && (
                <LinearGradient
                  colors={['rgba(255,245,239,0)', 'rgba(255,245,239,0.48)', '#FCF1EA']}
                  locations={[0, 0.7, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={pearl.roomFade}
                />
              )}
              <View style={[styles.roomBadge, isDark && styles.warmRoomBadge]}>
                <Text style={styles.roomBadgeText}>暖灯书房 · 暗房胶片</Text>
              </View>
            </View>

            <View style={[styles.roomBody, compact && styles.compactBody]}>
              <Text style={[styles.roomTitle, { color: tokens.textPrimary }]}>沉浸房间</Text>
              <Text style={[styles.description, compact && styles.compactDescription, { color: tokens.textSecondary }]}>
                听光影流转晨昏，轻触暖灯传暖，把共同影像冲印挂上墙
              </Text>
              <View style={styles.ctaLinkRow}>
                <Text style={[styles.ctaLink, { color: tokens.textAccent }]}>推门进入</Text>
                <ArrowRight size={15} color={tokens.textAccent} strokeWidth={2.2} />
              </View>
            </View>
          </GlassSurface>
        </Pressable>

        {/* Common memories use only the live aggregate and its latest visible item. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="翻开共同回忆"
          onPress={() => router.push('/memories' as never)}
        >
          <GlassSurface level="L2" borderRadius={isDark ? 24 : 27} contentStyle={styles.memoriesCard}>
            <View style={styles.memoriesTopRow}>
              <View style={[styles.chip, styles.memoriesBadge, isDark ? styles.warmBadge : pearl.chip]}>
                <ImageIcon size={13} color={tokens.textAccent} strokeWidth={2} />
                <Text style={[styles.countText, { color: tokens.textAccent }]}>
                  共 {stats.total} 条珍藏
                </Text>
              </View>
              <View style={[styles.deckShadow, isDark ? styles.warmDeckShadow : pearl.deckShadow]}>
                <Image
                  source={MEMORY_CARDS_ART[mode]}
                  style={styles.memoryCardsArt}
                  resizeMode="contain"
                  accessible={false}
                  {...(Platform.OS === 'ios' ? { accessibilityElementsHidden: true } : {})}
                  {...(Platform.OS === 'android' ? { importantForAccessibility: 'no' as const } : {})}
                />
              </View>
            </View>

            <View style={styles.memoriesHeadingBlock}>
              <Text style={[styles.memoriesTitle, { color: tokens.textPrimary }]}>共同回忆</Text>
              <Text style={[styles.description, { color: tokens.textSecondary }]}>
                状态卡片、情感胶囊和你们收藏的话，都在这里
              </Text>
            </View>

            <View style={styles.chipRow}>
              {[
                `状态卡片 ${stats.statusCardCount}`,
                `情感胶囊 ${stats.capsuleCount}`,
                `收藏的话 ${stats.favoriteCount}`,
              ].map((label) => (
                <View
                  key={label}
                  style={[styles.chip, isDark ? styles.warmChip : pearl.chip]}
                >
                  <Text style={[styles.chipText, { color: tokens.textPrimary }]}>{label}</Text>
                </View>
              ))}
            </View>

            <View
              style={[styles.latestStrip, isDark ? styles.warmStrip : pearl.latestStrip]}
            >
              <View
                style={[
                  styles.latestTag,
                  {
                    backgroundColor: isDark ? 'rgba(117,80,53,0.80)' : 'rgba(252,222,186,0.92)',
                  },
                ]}
              >
                <Text style={[styles.latestTagText, { color: tokens.textAccent }]}>
                  最近珍藏
                </Text>
              </View>
              <Text
                numberOfLines={1}
                style={[styles.latestTitle, { color: tokens.textPrimary }]}
              >
                {latestTitle}
              </Text>
              {latestTime ? (
                <Text style={[styles.latestTime, { color: tokens.textSecondary }]}>
                  {latestTime}
                </Text>
              ) : null}
            </View>

            <View style={styles.ctaLinkRow}>
              <Text style={[styles.ctaLink, { color: tokens.textAccent }]}>翻开回忆</Text>
              <ArrowRight size={15} color={tokens.textAccent} strokeWidth={2.2} />
            </View>
          </GlassSurface>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { width: '100%', maxWidth: 632, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 18, gap: 14 },
  heading: { fontSize: 26, lineHeight: 34, fontWeight: '700' },
  subheading: { fontSize: 13, lineHeight: 20, marginTop: -12, marginBottom: -4, fontWeight: '600' },
  roomCard: { overflow: 'hidden' },
  roomCoverWrap: {
    marginTop: 3, marginHorizontal: 2, height: 185, overflow: 'hidden',
    borderTopLeftRadius: 27, borderTopRightRadius: 27,
  },
  warmCover: { borderBottomWidth: 1, borderBottomColor: 'rgba(233,174,136,0.55)' },
  // Explicit sizing avoids cropping the image to one corner on Web.
  roomCover: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' },
  roomBadge: {
    position: 'absolute', top: 12, left: 14, borderRadius: 24,
    paddingHorizontal: 10, paddingVertical: 5, backgroundColor: 'rgba(65,40,26,0.82)',
  },
  warmRoomBadge: { backgroundColor: 'rgba(36,19,14,0.72)' },
  roomBadgeText: { color: '#FFF9EE', fontSize: 11, lineHeight: 16, fontWeight: '600' },
  roomBody: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 16, gap: 4 },
  compactBody: { paddingHorizontal: 15 },
  compactDescription: { fontSize: 12, letterSpacing: -0.24 },
  roomTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  description: { fontSize: 12.25, lineHeight: 20, fontWeight: '600' },
  memoriesCard: { padding: 20, gap: 12 },
  memoriesTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', minHeight: 80 },
  memoriesBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warmBadge: {
    backgroundColor: 'rgba(117,80,53,0.64)', borderColor: 'rgba(233,174,136,0.55)',
    boxShadow: '0 3px 6px rgba(26,9,4,0.22), inset 0 2px 3px rgba(255,217,149,0.28)',
  },
  deckShadow: { width: 112, flexShrink: 1, marginTop: -4 },
  memoryCardsArt: { width: '100%', height: 104 },
  warmDeckShadow: { filter: 'drop-shadow(-2px 6px 5px rgba(27,8,3,0.46))' },
  countText: { fontSize: 11.5, fontWeight: '600', lineHeight: 16, flexShrink: 1 },
  memoriesHeadingBlock: { gap: 4, marginTop: -10 },
  memoriesTitle: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 24, paddingHorizontal: 12, paddingVertical: 6 },
  warmChip: {
    backgroundColor: 'rgba(96,64,55,0.70)', borderColor: 'rgba(233,174,136,0.38)',
    boxShadow: '0 3px 5px rgba(22,8,4,0.25), inset 0 1px 2px rgba(255,216,168,0.32)',
  },
  chipText: { fontSize: 11.5, lineHeight: 16, fontWeight: '600' },
  latestStrip: {
    flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap',
    borderWidth: 1, borderRadius: 16, paddingVertical: 9, paddingHorizontal: 10,
  },
  warmStrip: {
    backgroundColor: 'rgba(48,29,25,0.70)', borderColor: 'rgba(233,174,136,0.32)',
    boxShadow: '0 4px 8px rgba(22,8,4,0.22), inset 0 1px 3px rgba(255,208,158,0.26)',
  },
  latestTag: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  latestTagText: { fontSize: 11, fontWeight: '700' },
  latestTitle: { flex: 1, minWidth: 64, fontSize: 12, lineHeight: 20, fontWeight: '700' },
  latestTime: { fontSize: 11, lineHeight: 18, fontWeight: '600', marginLeft: 'auto' },
  ctaLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  ctaLink: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
});

const pearl = StyleSheet.create({
  roomCover: { filter: 'brightness(1.115)' },
  roomFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 36 },
  deckShadow: { filter: 'drop-shadow(0px 5px 4px rgba(156,89,26,0.18))' },
  chip: {
    borderColor: 'rgba(230,166,104,0.28)', backgroundColor: 'rgba(253,232,204,0.72)',
    boxShadow: '0px 3px 6px rgba(179,99,24,0.08), inset 0px 1px 1px rgba(255,255,255,0.9)',
  },
  latestStrip: {
    backgroundColor: 'rgba(255,236,211,0.55)', borderColor: 'rgba(255,255,255,0.93)',
    boxShadow: '0px 4px 8px rgba(195,113,44,0.12), inset 0px 1px 2px rgba(255,255,255,0.8)',
  },
});
