import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';
import { PearlReflections } from '../../src/components/PearlReflections';
import { useRouter } from 'expo-router';
import { BookOpen, ChevronDown, ChevronUp, LockKeyhole, PenLine } from 'lucide-react-native';
import {
  BackButton,
  CapsuleArt,
  CapsuleSealSheet,
  CapsuleUnsealSheet,
  DangerButton,
  GlassSurface,
  LocalDemoBanner,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../src/components';
import { useAuth, useCapsules } from '../../src/providers';
import {
  canCancelScheduledCapsule,
  formatCapsuleScheduleLabel,
  formatCapsuleTimestamp,
  maskCapsuleForViewer,
  partitionCapsules,
  type CapsuleRecord,
} from '../../src/state/capsule';
import { useThemeMode, useThemeTokens } from '../../src/theme';
import { detailTheme } from '../../src/theme/detailTheme';

export default function EmotionCapsuleScreen() {
  const { user, couple } = useAuth();
  return <EmotionCapsuleSession key={JSON.stringify([user?.id, couple?.id])} />;
}

function EmotionCapsuleSession() {
  const tokens = useThemeTokens();
  const mode = useThemeMode();
  const light = mode === 'light';
  const compactSentTitle = useWindowDimensions().width < 336 && !light;
  const detail = detailTheme(mode);
  const router = useRouter();
  const { requestAccess } = useAuth();
  const {
    capsules,
    draft,
    setDraft,
    unsealCapsule,
    archiveCapsule,
    cancelScheduledCapsule,
    busyCapsuleIds,
  } = useCapsules();

  const [activeTab, setActiveTab] = useState<'received' | 'sent'>('received');
  const [ringExpanded, setRingExpanded] = useState(false);
  const [sealSheetOpen, setSealSheetOpen] = useState(false);
  const [selectedCapsuleId, setSelectedCapsuleId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheetNotice, setSheetNotice] = useState<{ id: string; text: string } | null>(null);

  const partitioned = partitionCapsules(capsules);
  const activeList = activeTab === 'received' ? partitioned.receivedActive : partitioned.sentActive;
  const ringList = activeTab === 'received' ? partitioned.receivedRing : partitioned.sentRing;

  const selectedRaw = capsules.find((c) => c.id === selectedCapsuleId) ?? null;
  const selectedMasked = selectedRaw
    ? maskCapsuleForViewer(
        selectedRaw,
        selectedRaw.direction === 'received' ? 'recipient' : 'sender',
      )
    : null;

  const handleOpenSealSheet = () => {
    const decision = requestAccess('capsule_send', '/emotion/capsule');
    if (decision.outcome === 'redirect_login') {
      return;
    }
    setNotice(null);
    setSealSheetOpen(true);
  };

  const renderCard = (raw: CapsuleRecord) => {
    const isReceived = raw.direction === 'received';
    const masked = maskCapsuleForViewer(raw, isReceived ? 'recipient' : 'sender');
    const canCancel = canCancelScheduledCapsule(raw);
    const canCheckCancellation = !raw.isLocalSimulated && canCancelScheduledCapsule(raw, 0);
    const isScheduledPending = !isReceived && raw.deliveredAt === null && raw.scheduledDeliverAt;
    const localPrefix = raw.isLocalSimulated ? '本机' : '';

    return (
      <Pressable
        key={raw.id}
        onPress={() => {
          setNotice(null);
          setSelectedCapsuleId(raw.id);
        }}
      >
        <GlassSurface
          level="L2"
          borderRadius={22}
          fillGradient={masked.isSealed ? detail.warm : detail.reading}
          contentStyle={styles.card}
        >
          <View style={[styles.cardTop, styles.wrap]}>
            <View style={[styles.cardLeft, styles.sender]}>
              {/* 68dp 发光胶囊本体：未拆呼吸/已拆余烬，统一尺寸不外露时长 */}
              <CapsuleArt size={68} glowing={masked.isSealed} />
              <View style={styles.cardTitleWrap}>
                <Text style={[styles.entryTitle, !isReceived && compactSentTitle && styles.compactSentTitle, { color: tokens.textPrimary }]}>
                  {isReceived ? masked.senderLabel : '我寄出的情感胶囊'}
                  {masked.isWelcomeDemo ? ' · 演示' : ''}
                </Text>
                <Text style={[styles.cardMeta, styles.meta, { color: tokens.textSecondary }]}>
                  {'封存信件'}
                  {masked.isLocalSimulated ? ' · 本机模拟' : ''}
                </Text>
              </View>
            </View>

            <View style={[
                styles.badge,
                styles.badgeShape,
                !light && { backgroundColor: tokens.tabBarActiveBg, borderColor: tokens.l1Border },
              ]}>
              <Text style={[styles.badgeText, styles.meta, { color: tokens.textAccent }]}>
                {isScheduledPending && raw.scheduledDeliverAt
                  ? `${localPrefix}定时 · ${formatCapsuleScheduleLabel(raw.scheduledDeliverAt)}`
                  : isReceived
                    ? masked.isSealed
                      ? '待拆封'
                      : '已拆封'
                    : `${localPrefix}已寄出`}
              </Text>
            </View>
          </View>

          {isReceived && masked.isSealed ? (
            <Text style={detail.description}>
              已封蜡保护 · 轻点拆封后才可见内容{masked.hasVoice ? '（含原声）' : ''}
            </Text>
          ) : (
            <Text numberOfLines={2} style={[styles.bodyPreview, { color: tokens.textPrimary }]}>
              {masked.content ?? (masked.hasVoice ? '一段封存的原声' : '已封存')}
            </Text>
          )}

          <View style={[styles.cardFooter, styles.footerLine, !light && { borderTopColor: tokens.l1Border }]}>
            <Text style={[styles.timeText, styles.meta, { color: tokens.textSecondary }]}>
              {formatCapsuleTimestamp(raw.createdAt)}
            </Text>
            {canCancel || canCheckCancellation ? (
              <DangerButton
                compact
                label={busyCapsuleIds.has(raw.id)
                  ? '正在确认…'
                  : canCancel ? '取消撤回' : '核对投递状态'}
                disabled={busyCapsuleIds.has(raw.id)}
                onPress={(event) => {
                  event.stopPropagation();
                  setNotice(null);
                  void cancelScheduledCapsule(raw.id).then((result) => {
                    if (result === 'ignored') return;
                    if (result === 'cancelled') {
                      setNotice(raw.isLocalSimulated
                        ? '本机演示：已取消这枚定时胶囊，不会同步给对方'
                        : '已取消这枚定时胶囊，对方不会看到');
                    } else if (result === 'delivered') {
                      setNotice('投递已经完成，无法取消这枚胶囊。');
                    } else if (result === 'unknown') {
                      setNotice('暂时无法确认是否取消。请稍后再点一次核对。');
                    } else {
                      setNotice('取消未成功，请稍后再试。');
                    }
                  });
                }}
              />
            ) : !masked.isSealed && raw.capsuleArchivedAt === null ? (
              <SecondaryButton
                compact
                label={busyCapsuleIds.has(raw.id) ? '正在确认…' : '收进年轮册'}
                disabled={busyCapsuleIds.has(raw.id)}
                onPress={(event) => {
                  event.stopPropagation();
                  setNotice(null);
                  void archiveCapsule(raw.id).then((result) => {
                    if (result === 'ignored') return;
                    setNotice(result === 'unconfirmed'
                      ? '暂时无法确认归档，请重试。'
                      : raw.isLocalSimulated
                        ? '本机演示：已收进本机年轮册，不会同步给对方'
                        : '已收进年轮册');
                  });
                }}
              />
            ) : null}
          </View>
        </GlassSurface>
      </Pressable>
    );
  };

  return (
    <Screen safeAreaBottom>
      <View style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <BackButton onPress={() => router.back()} />

          <Text accessibilityRole="header" style={detail.pageTitle}>
            情感胶囊
          </Text>
          <View style={styles.privacy}>
            <LockKeyhole size={15} color={tokens.textSecondary} />
            <Text style={[detail.description, styles.shrink]}>
              写下心意封存起来，拆封前严格保密
            </Text>
          </View>

          <LocalDemoBanner subject="情感胶囊" />

          {/* Dual Tabs */}
          <GlassSurface level="L2" borderRadius={26} fillGradient={detail.reading}>
            <View accessibilityRole="tablist" style={styles.tabBar}>
              {(['received', 'sent'] as const).map(tab => {
                const selected = activeTab === tab;
                return (
                  <Pressable
                    key={tab}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    aria-selected={selected}
                    onPress={() => setActiveTab(tab)}
                    style={[
                      styles.tabItem,
                      styles.tabSize,
                    ]}
                  >
                    {selected && <LinearGradient colors={detail.tabHoney} style={styles.honey} />}
                    {selected && light && <PearlReflections radius={22} kind="control" />}
                    <Text style={[styles.tabText, styles.tabLabel, {
                      color: selected ? tokens.ctaText : tokens.textSecondary,
                    }]}>
                      {tab === 'received'
                        ? `TA 寄来的（${partitioned.receivedActive.length}）`
                        : `我寄出的（${partitioned.sentActive.length}）`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </GlassSurface>

          {notice ? (
            <Text style={[styles.notice, { color: tokens.textAccent }]}>{notice}</Text>
          ) : null}

          {activeList.length === 0 ? (
            <GlassSurface
              level="L2"
              fillGradient={detail.warm}
              contentStyle={[styles.emptyCard, styles.emptySpacing]}
            >
              <CapsuleArt size={100} glowing />
              <Text style={detail.sectionTitle}>
                {activeTab === 'received' ? '暂时没有待拆封的胶囊' : '还没有寄出过情感胶囊'}
              </Text>
              <Text style={[styles.emptySub, { color: tokens.textSecondary }, detail.description]}>
                点击底部「寄一枚情感胶囊」，{'\n'}写一段话或留一段可选原声
              </Text>
            </GlassSurface>
          ) : (
            <View style={styles.list}>{activeList.map(renderCard)}</View>
          )}

          {/* Collapsible Ring Archive (年轮册) */}
          <View style={styles.ringSection}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: ringExpanded }}
              aria-expanded={ringExpanded}
              onPress={() => setRingExpanded((prev) => !prev)}
              style={[styles.ringHeader, styles.ringPanel, !light && styles.darkRing, !light && detail.halo]}
            >
              <View style={[styles.book, !light && detail.halo]}><BookOpen size={20} color={tokens.textAccent} /></View>
              <View style={styles.flex}>
                <Text style={[styles.entryTitle, { color: tokens.textPrimary }]}>年轮册（{ringList.length}）</Text>
                <Text style={[styles.meta, { color: tokens.textSecondary }]}>拆封满 7 天自动归档</Text>
              </View>
              <View style={styles.ringArrowRow}>
                <Text style={[styles.ringArrow, { color: tokens.textAccent }, styles.meta]}>
                  {ringExpanded ? '收起' : '展开'}
                </Text>
                {ringExpanded ? (
                  <ChevronUp size={14} color={tokens.textAccent} strokeWidth={2} />
                ) : (
                  <ChevronDown size={14} color={tokens.textAccent} strokeWidth={2} />
                )}
              </View>
            </Pressable>
            {ringExpanded ? (
              ringList.length === 0 ? (
                <Text style={[styles.ringEmpty, { color: tokens.textSecondary }, detail.description]}>
                  还没有归档到年轮册的胶囊
                </Text>
              ) : (
                <View style={styles.list}>{ringList.map(renderCard)}</View>
              )
            ) : null}
          </View>
        </ScrollView>

        {/* Keep the letter list above the action, including on short phones. */}
        <View style={styles.footer}>
          <PrimaryButton
            label="寄一枚情感胶囊"
            icon={PenLine}
            style={styles.cta}
            onPress={handleOpenSealSheet}
          />
        </View>
      </View>

      <CapsuleSealSheet
        visible={sealSheetOpen}
        initialDraft={draft}
        onClose={() => setSealSheetOpen(false)}
        onPreview={(nextDraft) => {
          setDraft(nextDraft);
          setSealSheetOpen(false);
          router.push('/emotion/capsule-result' as never);
        }}
      />

      <CapsuleUnsealSheet
        visible={selectedMasked !== null}
        capsule={selectedMasked}
        busy={selectedCapsuleId !== null && busyCapsuleIds.has(selectedCapsuleId)}
        notice={sheetNotice && sheetNotice.id === selectedCapsuleId ? sheetNotice.text : null}
        onClose={() => {
          setSheetNotice(null);
          setSelectedCapsuleId(null);
        }}
        onUnseal={(id) => {
          setSheetNotice(null);
          void unsealCapsule(id).then((result) => {
            if (result === 'unconfirmed') setSheetNotice({ id, text: '暂时无法确认拆封，请重试。' });
          });
        }}
        onArchive={(id) => {
          setSheetNotice(null);
          void archiveCapsule(id).then((result) => {
            if (result === 'unconfirmed') setSheetNotice({ id, text: '暂时无法确认归档，请重试。' });
            if (result === 'confirmed') setSelectedCapsuleId((selected) => selected === id ? null : selected);
          });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: -10 },
  shrink: { flexShrink: 1 },
  tabSize: { height: 'auto', minHeight: 44, paddingVertical: 6 },
  honey: { ...StyleSheet.absoluteFill, borderRadius: 24 },
  tabLabel: { textAlign: 'center', lineHeight: 20, paddingHorizontal: 4 },
  emptySpacing: { gap: 8, paddingVertical: 26 },
  wrap: { flexWrap: 'wrap' },
  sender: { flexBasis: 186 },
  entryTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700' },
  meta: { fontSize: 12, lineHeight: 18 },
  badgeShape: { maxWidth: '100%', backgroundColor: '#FFEACB', borderColor: '#FFF', borderRadius: 16 },
  footerLine: { flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(123,88,61,0.14)' },
  ringPanel: {
    paddingVertical: 14, paddingHorizontal: 16, gap: 12, borderRadius: 22,
    backgroundColor: 'rgba(255,252,246,0.72)', borderWidth: 1, borderBottomWidth: 1, borderColor: '#FFF',
    boxShadow: '0 5px 12px rgba(167, 122, 99, 0.14)',
  },
  darkRing: { boxShadow: '0 5px 12px rgba(18,9,7,0.24)' },
  book: {
    width: 38, height: 38, borderRadius: 14, backgroundColor: '#FDEAD5',
    alignItems: 'center', justifyContent: 'center',
  },
  cta: { minWidth: 202, maxWidth: '100%' },
  footer: { paddingTop: 12, paddingBottom: 24, paddingHorizontal: 16, alignItems: 'center' },
  flex: { flex: 1 },
  scroll: {
    paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, gap: 16,
    width: '100%', maxWidth: 632, alignSelf: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    height: 38,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: { fontSize: 13, fontWeight: '600' },
  notice: { fontSize: 12, textAlign: 'center' },
  list: { gap: 10 },
  card: { padding: 16, gap: 10 },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  cardTitleWrap: { flex: 1, gap: 2 },
  compactSentTitle: { fontSize: 14 },
  cardMeta: { fontSize: 11 },
  badge: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 170,
  },
  badgeText: { fontSize: 10, fontWeight: '600' },
  bodyPreview: { fontSize: 14, lineHeight: 20 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timeText: { fontSize: 11 },
  emptyCard: { padding: 22, alignItems: 'center', gap: 6 },
  emptySub: { fontSize: 12, textAlign: 'center', lineHeight: 18 },
  ringSection: { gap: 10, marginTop: 6 },
  ringHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  ringArrowRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  ringArrow: { fontSize: 11, fontWeight: '600' },
  ringEmpty: { fontSize: 12, textAlign: 'center', paddingVertical: 8 },
});
