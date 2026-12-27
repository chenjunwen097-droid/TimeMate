import { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import {
  BackButton,
  GlassSurface,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../src/components';
import { useAuth, useGuardReview } from '../src/providers';
import { PearlReviewHeader, ReviewGeneration, ReviewInvitation, canReadReview } from '../src/components/review/ReviewOverview';
import {
  RELATIONSHIP_STATE_LABELS,
} from '../src/state/guardReview';
import { useThemeTokens } from '../src/theme';

/**
 * `/review` — 矛盾复盘 (`spec.md` §2.3.4, ADR-0003, ADR-0005).
 *
 * - Stage evaluation timeline (discrete states only; zero numeric scores / vocal emotion labels).
 * - Dual-perspective review cards with uncertain phrasing & editable icebreaker starters.
 * - Honest gap explanation when sufficient-evidence gate is not met.
 * - Generation and the voluntary invitation remain independent actions.
 */
export default function ConflictReviewScreen() {
  const tokens = useThemeTokens();
  const router = useRouter();
  const { tier, user, couple, requestAccess } = useAuth();
  const scope = `${user?.id}:${couple?.id}`;
  const {
    guardStatus,
    guardNotice,
    evaluations,
    reviews: allReviews,
    getReviewDetail,
    pendingShareInviteId: liveInviteId,
    acceptReviewShare,
    declineReviewShare,
    generateReview,
  } = useGuardReview();

  const [inlineNotice, setInlineNotice] = useState<string | null>(null);
  const [icebreakerDrafts, setIcebreakerDrafts] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);

  if (tier !== 'paired') {
    return (
      <Screen safeAreaBottom>
        <View style={styles.gateWrap}>
          <BackButton onPress={() => router.back()} />
          <Text style={[styles.heading, { color: tokens.textPrimary }]}>矛盾复盘</Text>
          <Text style={[styles.gateSub, { color: tokens.textSecondary }]}>
            {tier === 'guest'
              ? '登录并完成配对、双方开启沟通守护后，才能查看阶段评估与双视角复盘。'
              : '完成伴侣配对并共同开启沟通守护后，即可解锁双视角矛盾复盘。'}
          </Text>
          <PrimaryButton
            label={tier === 'guest' ? '去登录' : '去配对'}
            onPress={() => requestAccess('communication_guard', '/review')}
          />
        </View>
      </Screen>
    );
  }

  const reviews = allReviews.filter(item => canReadReview(getReviewDetail(item.id)));
  const pendingShareInviteId = liveInviteId ?? allReviews.find(item => {
    const share = getReviewDetail(item.id)?.share;
    return share?.role === 'invitee' && share.status === 'pending';
  })?.id;

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    try {
      const result = await generateReview();
      setInlineNotice(result.message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Screen safeAreaBottom>
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <PearlReviewHeader guardStatus={guardStatus} />

          {guardNotice ? (
            <GlassSurface level="L1" contentStyle={styles.noticeCard}>
              <Text style={[styles.noticeText, { color: tokens.textAccent }]}>
                {guardNotice}
              </Text>
            </GlassSurface>
          ) : null}

          {pendingShareInviteId ? (
            <GlassSurface level="L2" contentStyle={styles.inviteCard}>
              <Text style={[styles.inviteTitle, { color: tokens.textPrimary }]}>
                TA 邀请你共同查看一次沟通复盘
              </Text>
              <Text style={[styles.inviteSub, { color: tokens.textSecondary }]}>
                双方都同意后，才会解锁并展示各自视角的温差曲线。
              </Text>
              <View style={styles.inviteActions}>
                <SecondaryButton
                  flex
                  compact
                  label="暂不查看"
                  onPress={async () => {
                    const res = await declineReviewShare(pendingShareInviteId);
                    setInlineNotice(res.message);
                  }}
                />
                <PrimaryButton
                  flex
                  compact
                  label="同意并解锁"
                  onPress={async () => {
                    const res = await acceptReviewShare(pendingShareInviteId);
                    setInlineNotice(res.message);
                    if (res.ok) {
                      router.push(`/review/${encodeURIComponent(pendingShareInviteId)}` as never);
                    }
                  }}
                />
              </View>
            </GlassSurface>
          ) : null}

          <ReviewGeneration
            key={`${scope}:${guardStatus}`}
            active={guardStatus === 'active'}
            generating={generating}
            onGenerate={handleGenerate}
          />

          {inlineNotice ? (
            <Text style={[styles.inlineNotice, { color: tokens.textAccent }]}>
              {inlineNotice}
            </Text>
          ) : null}

          {/* Relationship Stage Evaluation Timeline (discrete states only) */}
          {guardStatus === 'active' && evaluations.length > 0 ? (
            <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>
              关系阶段评估时间线（不打分）
            </Text>
          ) : null}
          {guardStatus === 'active' ? (
            <>
              {evaluations.length > 0 ? <View style={styles.list}>
                {evaluations.map((ev) => (
                  <GlassSurface key={ev.id} level="L1" contentStyle={styles.timelineCard}>
                    <View style={styles.timelineHeader}>
                      <Text style={[styles.windowLabel, { color: tokens.textPrimary }]}>
                        {ev.windowLabel}
                      </Text>
                      <View style={[styles.stateChip, { borderColor: tokens.l1Border }]}>
                        <Text style={[styles.stateChipText, { color: tokens.textAccent }]}>
                          {RELATIONSHIP_STATE_LABELS[ev.state]}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.timelineBody, { color: tokens.textSecondary }]}>
                      {ev.summary}
                    </Text>
                  </GlassSurface>
                ))}
              </View> : null}

              {/* Dual-perspective review cards */}
              <Text style={[styles.recordsTitle, { color: tokens.textPrimary }]}>复盘记录</Text>
              {reviews.length === 0 ? (
                <GlassSurface borderRadius={20} contentStyle={styles.recordsEmpty}>
                  <Text style={[styles.emptyLabel, { color: tokens.textSecondary }]}>还没有记录</Text>
                </GlassSurface>
              ) : null}
              {reviews.length > 0 ? <View style={styles.list}>
                {reviews.map((rev) =>
                  rev.sufficientEvidence ? (
                    <GlassSurface key={rev.id} level="L2" contentStyle={styles.reviewCard}>
                      <View style={styles.block}>
                        <Text style={[styles.blockLabel, { color: tokens.textAccent }]}>
                          我的情绪与底层需要
                        </Text>
                        <Text style={[styles.blockText, { color: tokens.textPrimary }]}>
                          {rev.myPerspective?.feeling}
                        </Text>
                        <Text style={[styles.blockSub, { color: tokens.textSecondary }]}>
                          需要：{rev.myPerspective?.need}
                        </Text>
                      </View>

                      <View style={[styles.divider, { backgroundColor: tokens.l1Border }]} />

                      <View style={styles.block}>
                        <Text style={[styles.blockLabel, { color: tokens.textAccent }]}>
                          伴侣可能的视角
                        </Text>
                        <Text style={[styles.blockText, { color: tokens.textPrimary }]}>
                          {rev.partnerPerspective?.possibleView}
                        </Text>
                        <Text style={[styles.blockHint, { color: tokens.textSecondary }]}>
                          {rev.partnerPerspective?.uncertaintyNote}
                        </Text>
                      </View>

                      <View style={[styles.divider, { backgroundColor: tokens.l1Border }]} />

                      <View style={styles.block}>
                        <Text style={[styles.blockLabel, { color: tokens.textAccent }]}>
                          可能的误解点
                        </Text>
                        <Text style={[styles.blockText, { color: tokens.textPrimary }]}>
                          {rev.misunderstandingPoint}
                        </Text>
                      </View>

                      <SecondaryButton
                        compact
                        label="查看情绪温度曲线与 AI 效能报告"
                        trailingIcon={ArrowRight}
                        onPress={() => router.push(`/review/${encodeURIComponent(rev.id)}` as never)}
                      />

                      {rev.icebreakers && rev.icebreakers.length > 0 ? (
                        <View style={styles.block}>
                          <Text style={[styles.blockLabel, { color: tokens.textAccent }]}>
                            可编辑破冰起手句
                          </Text>
                          {rev.icebreakers.map((line, idx) => {
                            const key = `${rev.id}-${idx}`;
                            const draftLine = icebreakerDrafts[key] ?? line;
                            return (
                              <View key={key} style={styles.icebreakerRow}>
                                <TextInput
                                  value={draftLine}
                                  onChangeText={(text) =>
                                    setIcebreakerDrafts((prev) => ({ ...prev, [key]: text }))
                                  }
                                  multiline
                                  style={[
                                    styles.icebreakerInput,
                                    {
                                      color: tokens.textPrimary,
                                      borderColor: tokens.l1Border,
                                      backgroundColor: tokens.surfaceL1Bg,
                                    },
                                  ]}
                                />
                                <SecondaryButton
                                  compact
                                  label="带入调解室"
                                  trailingIcon={ArrowRight}
                                  accessibilityLabel="带入这句到双边调解室"
                                  onPress={() =>
                                    router.push(
                                      `/mediation?mode=bilateral&draft=${encodeURIComponent(draftLine)}` as never,
                                    )
                                  }
                                />
                              </View>
                            );
                          })}
                        </View>
                      ) : null}
                    </GlassSurface>
                  ) : (
                    <GlassSurface key={rev.id} level="L1" contentStyle={styles.gapCard}>
                      <Text style={[styles.gapTitle, { color: tokens.textPrimary }]}>
                        暂时还不足以生成双视角复盘
                      </Text>
                      <Text style={[styles.gapIntro, { color: tokens.textSecondary }]}>
                        为避免凭单方内容猜测编造结论，7 天内需同时满足 ≥ 5 个有效双向回合、双方各 ≥ 2 条表达且 ≥ 3 条实质内容。本次缺口：
                      </Text>
                      {rev.evidenceGapReasons.map((reason) => (
                        <Text key={reason} style={[styles.gapItem, { color: tokens.textAccent }]}>
                          • {reason}
                        </Text>
                      ))}
                    </GlassSurface>
                  ),
                )}
              </View> : null}
            </>
          ) : null}
          <View style={{ marginTop: 8 }}><ReviewInvitation key={scope} /></View>
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    width: '100%', maxWidth: 630, alignSelf: 'center',
    paddingHorizontal: 15, paddingTop: 10, paddingBottom: 36, gap: 16,
  },
  recordsTitle: { fontSize: 18, lineHeight: 26, fontWeight: '700', marginTop: 6, marginLeft: 5, marginBottom: -8 },
  recordsEmpty: { alignItems: 'center', justifyContent: 'center', minHeight: 58 },
  emptyLabel: { fontSize: 13.5, fontWeight: '500', lineHeight: 20 },
  heading: { fontSize: 24, fontWeight: '700' },
  noticeCard: { paddingHorizontal: 14, paddingVertical: 10 },
  noticeText: { fontSize: 12, lineHeight: 18 },
  inviteCard: { padding: 14, gap: 8 },
  inviteTitle: { fontSize: 14, fontWeight: '700' },
  inviteSub: { fontSize: 12, lineHeight: 18 },
  inviteActions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  inlineNotice: { fontSize: 12, textAlign: 'center', lineHeight: 18 },
  deviceEntryCard: { padding: 14, gap: 8 },
  deviceEntryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  deviceEntryTitle: { fontSize: 14, fontWeight: '700' },
  deviceEntryBadge: { fontSize: 12, fontWeight: '600' },
  deviceEntrySub: { fontSize: 12, lineHeight: 18 },
  sectionLabel: { fontSize: 12, fontWeight: '600', marginLeft: 4, marginTop: 6 },
  list: { gap: 10 },
  timelineCard: { padding: 14, gap: 6 },
  timelineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  windowLabel: { fontSize: 14, fontWeight: '700' },
  stateChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  stateChipText: { fontSize: 11, fontWeight: '600' },
  timelineBody: { fontSize: 13, lineHeight: 19 },
  reviewCard: { padding: 18, gap: 12 },
  block: { gap: 6 },
  blockLabel: { fontSize: 12, fontWeight: '700' },
  blockText: { fontSize: 14, lineHeight: 21 },
  blockSub: { fontSize: 13, lineHeight: 19 },
  blockHint: { fontSize: 11, lineHeight: 16 },
  divider: { height: StyleSheet.hairlineWidth },
  icebreakerRow: { gap: 4 },
  icebreakerInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    lineHeight: 19,
  },
  gapCard: { padding: 16, gap: 8 },
  gapTitle: { fontSize: 15, fontWeight: '700' },
  gapIntro: { fontSize: 13, lineHeight: 19 },
  gapItem: { fontSize: 12, lineHeight: 18 },
  gateWrap: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  gateSub: { fontSize: 14, lineHeight: 20 },
});
