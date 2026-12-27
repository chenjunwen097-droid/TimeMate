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
import { pearl } from '../src/theme/pearl';

const MEMORY_CARDS = require('../assets/light/pearl-glow/memory-cards.png');

export default function CommonMemoriesScreen() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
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
    <View style={[styles.totalBadge, { backgroundColor: tokens.tabBarActiveBg }, light && styles.count]}>
      {light && <Images size={14} color={tokens.textAccent} />}
      <Text style={[styles.totalText, { color: tokens.textAccent }]}>共 {stats.total} 条</Text>
    </View>
  );

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={[styles.scroll, light && styles.lightScroll]} showsVerticalScrollIndicator={false}>
        <View style={styles.backRow}>
          <BackButton onPress={() => router.back()} />
          {light && count}
        </View>

        <View style={[styles.headerRow, light && styles.intro]}>
          <View style={styles.headerText}>
            <Text accessibilityRole="header" style={[styles.heading, { color: tokens.textPrimary }, light && pearl.pageTitle]}>
              共同回忆
            </Text>
            <Text style={[styles.subheading, { color: tokens.textSecondary }, light && pearl.description]}>
              {isLivePaired ? '只读纪念时间流' : '只读纪念时间流（本机演示聚合）'}
            </Text>
          </View>
          {!light && count}
          {light && visibleItems.length > 0 && (
            <Image source={MEMORY_CARDS} accessible={false} resizeMode="contain" style={styles.deck} />
          )}
        </View>

        <LocalDemoBanner subject="共同回忆" />

        {/* Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterRow, light && styles.lightFilters]}
        >
          {MEMORY_FILTER_OPTIONS.map((opt) => {
            const active = opt.key === filter;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                aria-pressed={active}
                hitSlop={light ? 6 : undefined}
                onPress={() => setFilter(opt.key)}
                style={[
                  styles.filterChip,
                  { borderColor: tokens.l1Border },
                  active && {
                    backgroundColor: tokens.tabBarActiveBg,
                    borderColor: tokens.textAccent,
                  },
                  light && styles.lightChip,
                ]}
              >
                {light && (
                  <LinearGradient
                    pointerEvents="none"
                    colors={active ? PEARL_GLOW_TOKENS.tabHoney : pearl.reading}
                    style={styles.filterTint}
                  />
                )}
                <Text
                  style={[
                    styles.filterText,
                    light && styles.meta,
                    { color: active ? tokens.textAccent : tokens.textSecondary },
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
          <GlassSurface level={light ? 'L2' : 'L1'} fillGradient={light ? pearl.blush : undefined} contentStyle={styles.emptyCard}>
            {light && <Image source={MEMORY_CARDS} accessible={false} resizeMode="contain" style={styles.emptyArt} />}
            <Text style={[styles.emptyTitle, { color: tokens.textPrimary }, light && pearl.sectionTitle]}>
              暂时还没有这类珍藏
            </Text>
            <Text style={[styles.emptySub, { color: tokens.textSecondary }, light && pearl.description]}>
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
                level={light ? 'L2' : 'L1'}
                borderRadius={light ? 22 : undefined}
                fillGradient={!light ? undefined : item.emotion
                  ? PEARL_GLOW_TOKENS.homeGlass.emotion[item.emotion]
                  : item.kind === 'capsule' ? pearl.warm : pearl.reading}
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
                    ) : light && item.kind === 'favorite_message' ? (
                      <Quote color={tokens.textAccent} size={21} />
                    ) : null}
                    <View style={light && styles.cardHeading}>
                      <Text style={[styles.cardTitle, { color: tokens.textPrimary }, light && styles.entryTitle]}>
                        {item.title}
                        {item.isWelcomeDemo
                          ? ' · 演示'
                          : item.isLocalSimulated
                            ? ' · 本机模拟'
                            : ''}
                      </Text>
                      <Text style={[styles.cardSub, { color: tokens.textSecondary }, light && styles.meta]}>
                        {MEMORY_KIND_LABELS[item.kind]}
                        {item.emotion ? ` · ${EMOTION_LABELS[item.emotion]}` : ''}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.timeText, { color: tokens.textSecondary }, light && styles.entryTime]}>
                    {formatCapsuleTimestamp(item.createdAt)}
                  </Text>
                </View>

                {item.photoUrl ? (
                  <Image source={{ uri: item.photoUrl }} style={styles.photo} />
                ) : null}

                <Text style={[styles.bodyText, { color: tokens.textPrimary }, light && styles.entryText]}>{item.body}</Text>

                <View style={[styles.cardFooter, light && styles.footerLine]}>
                  <Text style={[styles.readonlyTag, { color: tokens.textSecondary }, light && styles.meta]}>
                    只读纪念
                  </Text>
                  <GhostButton
                    compact
                    label="从回忆中移除"
                    color={light ? tokens.danger : tokens.textSecondary}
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
        <View style={[styles.modalBackdrop, light && styles.lightScrim]}>
          <DialogFrame>
            <Text style={[styles.modalTitle, { color: tokens.textPrimary }, light && pearl.sectionTitle]}>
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
  lightScroll: {
    paddingHorizontal: 16, gap: 12, width: '100%', maxWidth: 632, alignSelf: 'center',
  },
  backRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  intro: { alignItems: 'center', minHeight: 74 },
  deck: { width: 88, height: 74, marginRight: 4 },
  count: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 0,
    borderRadius: 18, minHeight: 30, borderWidth: 1, borderColor: '#FFF',
  },
  lightFilters: { paddingVertical: 6, paddingHorizontal: 2 },
  lightChip: {
    paddingHorizontal: 11, paddingVertical: 6, borderColor: '#FFF',
    boxShadow: '0 3px 5px rgba(167, 122, 99, 0.14)',
  },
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
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 48,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerText: { flex: 1, gap: 4 },
  heading: { fontSize: 26, fontWeight: '700' },
  subheading: { fontSize: 12 },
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
    paddingHorizontal: 14,
    paddingVertical: 7,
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
  emptyTitle: { fontSize: 15, fontWeight: '600' },
  emptySub: { fontSize: 12, textAlign: 'center', lineHeight: 19 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  modalHint: { fontSize: 13, lineHeight: 20 },
});
