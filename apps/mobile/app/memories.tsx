import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Images, Quote } from 'lucide-react-native';
import {
  BackButton,
  DangerButton,
  GhostButton,
  GlassSurface,
  LocalDemoBanner,
  Screen,
  SecondaryButton,
} from '../src/components';
import { DialogActions, DialogFrame } from '../src/components/DialogFrame';
import { StatusCardEmotionIcon } from '../src/components/StatusCardVisuals';
import { useAuth, useCommonMemories } from '../src/providers';
import { formatCapsuleTimestamp } from '../src/state/capsule';
import {
  MEMORY_FILTER_OPTIONS,
  MEMORY_KIND_LABELS,
  filterCommonMemories,
  type MemoryFilter,
  type MemoryItem,
} from '../src/state/commonMemories';
import { EMOTION_LABELS } from '../src/state/statusCard';
import { PEARL_GLOW_TOKENS, useThemeMode, useThemeTokens } from '../src/theme';
import { getWarmMood } from '../src/theme/warmGlass';
import { detailTheme } from '../src/theme/detailTheme';

export default function CommonMemoriesScreen() {
  const tokens = useThemeTokens();
  const mode = useThemeMode();
  const light = mode === 'light';
  const detail = detailTheme(mode);
  const memoryCards = light
    ? require('../assets/light/pearl-glow/memory-cards.png')
    : require('../assets/dark/warm-glass/memory-cards.png');
  const router = useRouter();
  const { tier } = useAuth();
  const isLivePaired = Boolean(
    tier === 'paired' && process.env.EXPO_PUBLIC_API_BASE_URL?.trim(),
  );
  const { items, stats, removeFromMemories, removalError } = useCommonMemories();

  const [filter, setFilter] = useState<MemoryFilter>('all');
  const [confirmRemoveItem, setConfirmRemoveItem] = useState<MemoryItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visibleItems = filterCommonMemories(items, filter);
  const count = (
    <View style={[styles.totalBadge, { backgroundColor: tokens.tabBarActiveBg }, styles.count, !light && { borderColor: tokens.l1Border }]}>
      <Images size={14} color={tokens.textAccent} />
      <Text style={[styles.totalText, { color: tokens.textAccent }]}>共 {stats.total} 条</Text>
    </View>
  );

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.backRow}>
          <BackButton onPress={() => router.back()} />
          {count}
        </View>

        <View style={[styles.headerRow, styles.intro]}>
          <View style={styles.headerText}>
            <Text accessibilityRole="header" style={detail.pageTitle}>
              共同回忆
            </Text>
            <Text style={detail.description}>
              {isLivePaired ? '只读纪念时间流' : '只读纪念时间流（本机演示聚合）'}
            </Text>
          </View>
          {visibleItems.length > 0 && (
            <Image source={memoryCards} accessible={false} resizeMode="contain" style={styles.deck} />
          )}
        </View>

        <LocalDemoBanner subject="共同回忆" />

        {/* Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterRow, styles.filterSpacing]}
        >
          {MEMORY_FILTER_OPTIONS.map((opt) => {
            const active = opt.key === filter;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                aria-pressed={active}
                hitSlop={6}
                onPress={() => setFilter(opt.key)}
                style={[
                  styles.filterChip,
                  { borderColor: tokens.l1Border },
                  active && {
                    backgroundColor: tokens.tabBarActiveBg,
                    borderColor: tokens.textAccent,
                  },
                  light ? styles.lightChip : styles.darkChip,
                ]}
              >
                <LinearGradient
                  pointerEvents="none"
                  colors={active ? detail.tabHoney : detail.reading}
                  style={styles.filterTint}
                />
                <Text
                  style={[
                    styles.filterText,
                    styles.meta,
                    { color: !active ? tokens.textSecondary : light ? tokens.textAccent : tokens.ctaText },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {notice ? <Text style={[styles.notice, { color: tokens.textAccent }]}>{notice}</Text> : null}
        {removalError ? <Text style={[styles.notice, { color: tokens.danger }]}>{removalError}</Text> : null}

        {visibleItems.length === 0 ? (
          <GlassSurface level="L2" fillGradient={detail.blush} contentStyle={styles.emptyCard}>
            <Image source={memoryCards} accessible={false} resizeMode="contain" style={styles.emptyArt} />
            <Text style={detail.sectionTitle}>
              暂时还没有这类珍藏
            </Text>
            <Text style={[styles.emptySub, { color: tokens.textSecondary }, detail.description]}>
              {isLivePaired
                ? '保存状态卡片、拆封情感胶囊或收藏对话后，都会自动沉淀到这里'
                : '本机演示期间，保存状态卡片、拆封胶囊或收藏的话只会沉淀在这台设备上'}
            </Text>
          </GlassSurface>
        ) : (
          <View style={styles.list}>
            {visibleItems.map((item) => (
              <GlassSurface
                key={item.id}
                level="L2"
                borderRadius={22}
                rimColor={!light && item.emotion ? getWarmMood(item.emotion).rim : undefined}
                fillGradient={item.emotion
                  ? (light ? PEARL_GLOW_TOKENS.homeGlass.emotion[item.emotion] : getWarmMood(item.emotion).gradient)
                  : item.kind === 'capsule' ? detail.warm : detail.reading}
                contentStyle={styles.memoryCard}
              >
                <View style={styles.cardTop}>
                  <View style={styles.cardMetaLeft}>
                    {item.emotion ? (
                      <StatusCardEmotionIcon
                        emotion={item.emotion}
                        size={30}
                        accessibilityLabel={EMOTION_LABELS[item.emotion]}
                      />
                    ) : item.kind === 'favorite_message' ? (
                      <Quote color={tokens.textAccent} size={21} />
                    ) : null}
                    <View style={styles.cardHeading}>
                      <Text style={[styles.cardTitle, { color: tokens.textPrimary }, styles.entryTitle]}>
                        {item.title}
                        {item.isWelcomeDemo
                          ? ' · 演示'
                          : item.isLocalSimulated
                            ? ' · 本机模拟'
                            : ''}
                      </Text>
                      <Text style={[styles.cardSub, { color: tokens.textSecondary }, styles.meta]}>
                        {MEMORY_KIND_LABELS[item.kind]}
                        {item.emotion ? ` · ${EMOTION_LABELS[item.emotion]}` : ''}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.timeText, { color: tokens.textSecondary }, styles.entryTime]}>
                    {formatCapsuleTimestamp(item.createdAt)}
                  </Text>
                </View>

                {item.photoUrl ? (
                  <Image source={{ uri: item.photoUrl }} style={styles.photo} />
                ) : null}

                <Text style={[styles.bodyText, { color: tokens.textPrimary }, styles.entryText]}>{item.body}</Text>

                <View style={[styles.cardFooter, styles.footerLine, !light && { borderTopColor: tokens.l1Border }]}>
                  <Text style={[styles.readonlyTag, { color: tokens.textSecondary }, styles.meta]}>
                    只读纪念
                  </Text>
                  <GhostButton
                    compact
                    label="从回忆中移除"
                    color={tokens.danger}
                    onPress={() => setConfirmRemoveItem(item)}
                  />
                </View>
              </GlassSurface>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Opaque Non-Destructive Removal Confirmation */}
      <Modal
        transparent
        animationType="fade"
        visible={confirmRemoveItem !== null}
        onRequestClose={() => setConfirmRemoveItem(null)}
      >
        <View style={[styles.modalBackdrop, light ? styles.lightScrim : detail.scrim]}>
          <DialogFrame>
            <Text style={detail.sectionTitle}>
              从共同回忆中移除？
            </Text>
            <Text style={[styles.modalHint, { color: tokens.textSecondary }]}>
              仅从共同回忆聚合时间流中隐藏这条记录，不会删除原伴侣聊天消息、状态卡或情感胶囊。
            </Text>
            <DialogActions>
              <SecondaryButton
                compact
                label="取消"
                onPress={() => setConfirmRemoveItem(null)}
              />
              <DangerButton
                compact
                label="确认移除"
                onPress={() => {
                  const item = confirmRemoveItem;
                  setConfirmRemoveItem(null);
                  if (item) {
                    void removeFromMemories(item).then((ok) => {
                      if (ok) {
                        setNotice(
                          tier === 'guest'
                            ? '本机演示：已在本机隐藏这条回忆，不会同步给对方（原聊天消息未删除）'
                            : '已从你的共同回忆中移除（原聊天消息未删除，对方那边不受影响）',
                        );
                      }
                    });
                  }
                }}
              />
            </DialogActions>
          </DialogFrame>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  intro: { alignItems: 'center', minHeight: 74 },
  deck: { width: 88, height: 74, marginRight: 4 },
  count: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 0,
    borderRadius: 18, minHeight: 30, borderWidth: 1, borderColor: '#FFF',
  },
  filterSpacing: { paddingVertical: 6, paddingHorizontal: 2 },
  lightChip: {
    borderColor: '#FFF',
    boxShadow: '0 3px 5px rgba(167, 122, 99, 0.14)',
  },
  darkChip: { boxShadow: '0 2px 5px rgba(18,9,7,0.18)' },
  filterTint: { ...StyleSheet.absoluteFill, borderRadius: 18 },
  meta: { fontSize: 12, lineHeight: 18 },
  cardHeading: { flex: 1, gap: 2 },
  entryTitle: { fontSize: 16, lineHeight: 24 },
  entryTime: { fontSize: 12, lineHeight: 18, textAlign: 'right', maxWidth: '42%' },
  entryText: { fontSize: 15, lineHeight: 23 },
  footerLine: {
    flexWrap: 'wrap', paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(123, 88, 61, 0.14)',
  },
  emptyArt: { width: 106, height: 100, marginBottom: 4 },
  lightScrim: { backgroundColor: 'rgba(60, 36, 23, 0.34)' },
  scroll: {
    paddingHorizontal: 16, paddingTop: 14, paddingBottom: 48, gap: 12,
    width: '100%', maxWidth: 632, alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerText: { flex: 1, gap: 4 },
  totalBadge: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 4,
  },
  totalText: { fontSize: 12, fontWeight: '700' },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  filterText: { fontSize: 13, fontWeight: '600' },
  notice: { fontSize: 12, textAlign: 'center' },
  list: { gap: 12 },
  memoryCard: { padding: 16, gap: 10 },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardMetaLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  cardSub: { fontSize: 11 },
  timeText: { fontSize: 11 },
  photo: { width: '100%', height: 160, borderRadius: 14 },
  bodyText: { fontSize: 14, lineHeight: 22 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  readonlyTag: { fontSize: 11 },
  emptyCard: { padding: 24, alignItems: 'center', gap: 8 },
  emptySub: { fontSize: 12, textAlign: 'center', lineHeight: 19 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHint: { fontSize: 13, lineHeight: 20 },
});
