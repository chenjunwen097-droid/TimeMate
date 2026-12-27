import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassSurface, Screen } from '../../src/components';
import { useTabBarLayout } from '../../src/components/useTabBarLayout';
import { useAuth, useCouple, useGuardReview, usePartnerChat } from '../../src/providers';
import { GUARD_STATUS_LABELS } from '../../src/state/guardReview';
import {
  formatConversationPreview,
  shouldShowPartnerConversation,
} from '../../src/state/messagesSummary';
import { formatMessageTime } from '../../src/state/partnerChat';
import { useThemeMode, useThemeTokens } from '../../src/theme';

const MAMAI_AVATAR = require('../../assets/images/mamai-avatar.png');
const ARCHIVE_BOOK_ART = require('../../assets/light/pearl-glow/archive-book.png');
const REVIEW_DIALOGUE_ART = require('../../assets/light/pearl-glow/review-dialogue.png');

const BLUSH = ['rgba(255,251,245,0.72)', 'rgba(253,239,234,0.62)', 'rgba(253,210,208,0.54)'] as const;
const CREAM = ['rgba(255,251,246,0.74)', 'rgba(255,244,234,0.68)', 'rgba(255,229,191,0.52)'] as const;

function SupportCard({ kind, badge }: { kind: 'review' | 'archive'; badge: string }) {
  const light = useThemeMode() === 'light';
  const tokens = useThemeTokens();
  const review = kind === 'review';
  const title = (
    <Text style={[styles.insightTitle, { color: tokens.textPrimary }]}>
      {review ? '沟通复盘' : '相处档案'}
    </Text>
  );
  const status = review ? (
    <View style={[styles.pill, { borderColor: tokens.l1Border }, light && pearl.pill]}>
      <Text style={[styles.pillText, { color: tokens.textAccent }, light && pearl.pillText]}>
        {badge}
      </Text>
    </View>
  ) : badge ? (
    <Text style={[styles.insightCount, { color: tokens.textSecondary }]}>{badge}</Text>
  ) : null;
  const description = (
    <Text
      numberOfLines={light ? undefined : 2}
      style={[light ? pearl.description : styles.insightBodyText, { color: tokens.textSecondary }]}
    >
      {review ? '回看一次沟通，看见彼此的需要。' : '记录你的沟通习惯与安抚方式。'}
    </Text>
  );
  const art = (
    <Image
      source={review ? REVIEW_DIALOGUE_ART : ARCHIVE_BOOK_ART}
      style={light
        ? review ? pearl.dialogue : pearl.book
        : review ? styles.reviewDialogueArt : styles.archiveBookArt}
      resizeMode="contain"
      accessible={false}
      {...(Platform.OS === 'ios' ? { accessibilityElementsHidden: true } : {})}
      {...(Platform.OS === 'android' ? { importantForAccessibility: 'no' as const } : {})}
    />
  );

  return (
    <GlassSurface
      level="L2"
      fillGradient={light ? review ? BLUSH : CREAM : undefined}
      contentStyle={light ? pearl.insightCard : styles.insightCard}
    >
      {light ? (
        <View style={[pearl.supportBody, !review && pearl.archiveBody]}>
          <View style={pearl.supportText}>
            <View style={pearl.supportHeading}>{title}{!review && status}</View>
            {description}
          </View>
          <View style={pearl.supportVisual}>
            {review && status}
            <View style={pearl.art}>{art}</View>
          </View>
        </View>
      ) : (
        <>
          <View style={review ? styles.insightHeader : styles.archiveInsightTitleBlock}>
            {title}{status}
          </View>
          {description}
          {art}
        </>
      )}
      <View style={[styles.insightFooterRow, { borderTopColor: tokens.l1Border }, light && pearl.footer]}>
        <Text style={[styles.insightMetaText, { color: tokens.textSecondary }, light && pearl.meta]}>
          {review ? '默认仅自己可见 · 不打分' : light ? '个人偏好仅自己可见' : '个人偏好仅自己可见 · 随时可改'}
        </Text>
        <View style={pearl.action}>
          <Text style={[styles.insightActionText, { color: tokens.textAccent }, light && pearl.actionText]}>
            {review ? '查看复盘' : '打开档案'}
          </Text>
          {light && <ChevronRight size={14} strokeWidth={2.6} color={tokens.textAccent} />}
        </View>
      </View>
    </GlassSurface>
  );
}

export default function MessagesScreen() {
  const tokens = useThemeTokens();
  const mode = useThemeMode();
  const light = mode === 'light';
  const { scrollPadding } = useTabBarLayout(mode);
  const router = useRouter();
  const { tier, requestAccess } = useAuth();
  const { couple } = useCouple();
  const { guardStatus, preferences, isGuestExample } = useGuardReview();
  const { messages: partnerMessages } = usePartnerChat();

  const showPartner = shouldShowPartnerConversation(tier);
  const lastPartnerMsg =
    partnerMessages.length > 0 ? partnerMessages[partnerMessages.length - 1] : null;
  const partnerPreview = formatConversationPreview({
    draft: null,
    lastMessage: lastPartnerMsg
      ? {
          messageType:
            lastPartnerMsg.messageType === 'bilateral_invite'
              ? 'text'
              : lastPartnerMsg.messageType,
          content: lastPartnerMsg.recalledAt ? '撤回了一条消息' : lastPartnerMsg.content,
        }
      : null,
  });
  const partnerTimeLabel = lastPartnerMsg ? formatMessageTime(lastPartnerMsg.createdAt) : '伴侣';

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.scroll, light && pearl.scroll, { paddingBottom: scrollPadding }]} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={[styles.heading, light && pearl.heading, { color: tokens.textPrimary }]}>消息</Text>
        <Text style={[styles.subheading, light && pearl.subheading, { color: tokens.textSecondary }]}>
          和麦麦私密聊聊，或与伴侣保持安心连结
        </Text>

        <Text style={[styles.sectionLabel, light && pearl.sectionLabel, { color: light ? tokens.textPrimary : tokens.textSecondary }]}>对话</Text>
        <View style={[styles.list, light && pearl.conversations]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="打开麦麦私密对话"
            onPress={() => {
              const decision = requestAccess('mamai_chat', '/mamai');
              if (decision.outcome === 'allow') {
                router.push('/mamai' as never);
              }
            }}
          >
            <GlassSurface
              level={light ? 'L2' : 'L1'}
              borderRadius={light ? 22 : undefined}
              contentStyle={[styles.convCard, light && pearl.convCard]}
            >
              <View style={[styles.avatarWrap, light && pearl.art]}>
                <Image source={MAMAI_AVATAR} style={styles.mamaiAvatar} resizeMode="contain" />
              </View>
              <View style={styles.convBody}>
                <View style={styles.convTop}>
                  <Text style={[styles.convTitle, { color: tokens.textPrimary }]}>麦麦</Text>
                  <Text style={[styles.convTime, light && pearl.convTime, { color: tokens.textSecondary }]}>随时都在</Text>
                </View>
                <Text
                  style={[styles.convSummary, light && pearl.convSummary, { color: tokens.textSecondary }]}
                >
                  {tier === 'guest'
                    ? '登录后开启 1 对 1 私密关系助手对话'
                    : '你的私密关系助手，随时陪你理清感受'}
                </Text>
              </View>
            </GlassSurface>
          </Pressable>

          {showPartner && couple ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const decision = requestAccess('partner_chat', '/conversation');
                if (decision.outcome === 'allow') {
                  router.push('/conversation' as never);
                }
              }}
            >
              <GlassSurface
                level={light ? 'L2' : 'L1'}
                borderRadius={light ? 22 : undefined}
                fillGradient={light ? BLUSH : undefined}
                contentStyle={[styles.convCard, light && pearl.convCard]}
              >
                <View style={[styles.partnerBadge, { backgroundColor: tokens.tabBarActiveBg }, light && pearl.partnerBadge]}>
                  {couple.partnerAvatarUrl ? (
                    <Image
                      source={{ uri: couple.partnerAvatarUrl }}
                      style={styles.partnerAvatarImage}
                    />
                  ) : (
                    <Text style={[styles.partnerLetter, { color: tokens.textAccent }]}>
                      {(couple.partnerNickname.trim()[0] ?? 'T').toUpperCase()}
                    </Text>
                  )}
                </View>
                <View style={styles.convBody}>
                  <View style={styles.convTop}>
                    <Text numberOfLines={light ? 1 : undefined} style={[styles.convTitle, light && pearl.partnerTitle, { color: tokens.textPrimary }]}>
                      {couple.partnerNickname}
                    </Text>
                    <Text style={[styles.convTime, light && pearl.convTime, { color: tokens.textSecondary }]}>
                      {partnerTimeLabel}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[styles.convSummary, light && pearl.convSummary, { color: tokens.textSecondary }]}
                  >
                    {partnerPreview}
                  </Text>
                </View>
              </GlassSurface>
            </Pressable>
          ) : null}
        </View>

        {/* Lower: Dual Relationship Insight Entries */}
        <Text style={[styles.sectionLabel, light && pearl.supportLabel, { color: light ? tokens.textPrimary : tokens.textSecondary }]}>相处支持</Text>
        <View style={styles.list}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="打开沟通复盘"
            onPress={() => {
              const decision = requestAccess('communication_guard', '/review');
              if (decision.outcome === 'allow') {
                router.push('/review' as never);
              }
            }}
          >
            <SupportCard
              kind="review"
              badge={light && guardStatus === 'active' ? '守护已开启' : GUARD_STATUS_LABELS[guardStatus]}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="打开相处档案"
            onPress={() => {
              const decision = requestAccess('mamai_preferences', '/relationship-profile');
              if (decision.outcome === 'allow') {
                router.push('/relationship-profile' as never);
              }
            }}
          >
            <SupportCard
              kind="archive"
              badge={isGuestExample
                ? `示例 · ${preferences.length} 条`
                : light && !preferences.length ? '' : `${preferences.length} 条`}
            />
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 16,
  },
  heading: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  subheading: { fontSize: 13, lineHeight: 20, marginBottom: 4 },
  sectionLabel: { fontSize: 14, lineHeight: 20, fontWeight: '600', marginLeft: 4, marginTop: 4 },
  list: { gap: 10 },
  convCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  avatarWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mamaiAvatar: { width: 44, height: 44 },
  partnerBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  partnerAvatarImage: { width: 46, height: 46, borderRadius: 23 },
  partnerLetter: { fontSize: 18, fontWeight: '700' },
  convBody: { flex: 1, gap: 4 },
  convTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  convTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700' },
  convTime: { fontSize: 12, lineHeight: 18 },
  convSummary: { fontSize: 13, lineHeight: 20 },
  insightCard: {
    minHeight: 140,
    paddingHorizontal: 18,
    paddingVertical: 16,
    justifyContent: 'space-between',
  },
  insightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  insightBodyText: { maxWidth: '72%', paddingRight: 4, fontSize: 13, lineHeight: 20 },
  insightCount: { fontSize: 12, lineHeight: 18 },
  reviewDialogueArt: { position: 'absolute', right: 18, top: 42, width: 76, height: 52 },
  archiveInsightTitleBlock: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  archiveBookArt: { position: 'absolute', right: 18, top: 28, width: 72, height: 66 },
  insightTitle: { fontSize: 18, lineHeight: 25, fontWeight: '700' },
  pill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pillText: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  insightFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 7,
  },
  insightMetaText: { fontSize: 12, lineHeight: 18, fontWeight: '500' },
  insightActionText: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
});

const pearl = StyleSheet.create({
  scroll: { alignSelf: 'center', width: '100%', maxWidth: 632, paddingTop: 20, gap: 0 },
  heading: { fontSize: 25, lineHeight: 34, marginLeft: 1 },
  subheading: { marginTop: 10, marginBottom: 0, marginLeft: 1, fontWeight: '600' },
  sectionLabel: { fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 9 },
  conversations: { gap: 9 },
  convCard: { minHeight: 77, paddingVertical: 13, gap: 11 },
  convTime: { fontSize: 11, fontWeight: '600' },
  convSummary: { fontWeight: '600', fontSize: 12.5 },
  partnerTitle: { flexShrink: 1, marginRight: 6 },
  partnerBadge: { borderWidth: 1, borderColor: '#FFFBF5' },
  supportLabel: {
    fontSize: 17, lineHeight: 26, fontWeight: '700', marginTop: 16, marginBottom: 7,
  },
  insightCard: { paddingHorizontal: 18, paddingBottom: 12 },
  supportBody: { flexDirection: 'row', minHeight: 94, gap: 6 },
  archiveBody: { minHeight: 88 },
  supportText: { flex: 1, gap: 8, paddingTop: 20, paddingBottom: 12 },
  supportHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  description: { fontSize: 12, lineHeight: 20, fontWeight: '600' },
  supportVisual: { paddingTop: 10, gap: 7, alignItems: 'flex-end', maxWidth: '36%' },
  pill: { backgroundColor: 'rgba(255,220,185,0.86)', borderColor: '#FFFAF1', paddingVertical: 2, paddingHorizontal: 8 },
  pillText: { fontSize: 10.5, lineHeight: 16 },
  art: { filter: 'drop-shadow(0px 4px 3px rgba(135,69,28,0.18))' },
  dialogue: { height: 54, width: 80, marginRight: 10 },
  book: { width: 72, height: 72, marginTop: 3, marginRight: 7 },
  footer: { flexWrap: 'wrap', paddingTop: 9, gap: 4, borderTopColor: 'rgba(219,178,154,0.40)' },
  meta: { fontSize: 11, fontWeight: '600' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 'auto' },
  actionText: { fontSize: 13, fontWeight: '700' },
});
