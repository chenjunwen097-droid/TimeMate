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
import { PortraitImage } from '../../src/components/PortraitImage';
import { warmGlass } from '../../src/theme/warmGlass';

const MAMAI_AVATAR = require('../../assets/images/mamai-avatar.png');
const SUPPORT_ART = {
  light: {
    archive: require('../../assets/light/pearl-glow/archive-book.png'),
    review: require('../../assets/light/pearl-glow/review-dialogue.png'),
  },
  dark: {
    archive: require('../../assets/dark/warm-glass/archive-book.png'),
    review: require('../../assets/dark/warm-glass/review-dialogue.png'),
  },
};

const BLUSH = ['rgba(255,251,245,0.72)', 'rgba(253,239,234,0.62)', 'rgba(253,210,208,0.54)'] as const;
const CREAM = ['rgba(255,251,246,0.74)', 'rgba(255,244,234,0.68)', 'rgba(255,229,191,0.52)'] as const;

function SupportCard({ kind, badge }: { kind: 'review' | 'archive'; badge: string }) {
  const mode = useThemeMode();
  const light = mode === 'light';
  const tokens = useThemeTokens(mode);
  const review = kind === 'review';
  const tint = light ? (review ? BLUSH : CREAM) : (review ? warmGlass.rose : warmGlass.honey);

  return (
    <GlassSurface level="L2" fillGradient={tint} contentStyle={styles.insightCard}>
      <View style={[styles.supportBody, !review && styles.archiveBody]}>
        <View style={styles.supportText}>
          <View style={styles.supportHeading}>
            <Text style={[styles.insightTitle, { color: tokens.textPrimary }]}>
              {review ? '沟通复盘' : '相处档案'}
            </Text>
            {!review && !!badge && (
              <Text style={[styles.insightCount, { color: tokens.textSecondary }]}>{badge}</Text>
            )}
          </View>
          <Text style={[styles.description, { color: tokens.textSecondary }]}>
            {review ? '回看一次沟通，看见彼此的需要。' : '记录你的沟通习惯与安抚方式。'}
          </Text>
        </View>
        <View style={styles.supportVisual}>
          {review && (
            <View style={[styles.pill, light ? pearl.pill : styles.warmPill]}>
              <Text style={[styles.pillText, { color: tokens.textAccent }]}>{badge}</Text>
            </View>
          )}
          <View style={light && pearl.art}>
            <Image
              source={SUPPORT_ART[mode][kind]}
              style={[
                review ? styles.dialogue : styles.book,
                !light && (review ? styles.warmDialogue : styles.warmBook),
              ]}
              resizeMode="contain"
              accessible={false}
              {...(Platform.OS === 'ios' ? { accessibilityElementsHidden: true } : {})}
              {...(Platform.OS === 'android' ? { importantForAccessibility: 'no' as const } : {})}
            />
          </View>
        </View>
      </View>
      <View style={[styles.footer, light && pearl.footer]}>
        <Text style={[styles.meta, { color: tokens.textSecondary }]}>
          {review ? '默认仅自己可见 · 不打分' : '个人偏好仅自己可见'}
        </Text>
        <View style={styles.action}>
          <Text style={[styles.actionText, { color: tokens.textAccent }]}>
            {review ? '查看复盘' : '打开档案'}
          </Text>
          <ChevronRight size={14} strokeWidth={2.6} color={tokens.textAccent} />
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
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: scrollPadding }]} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={[styles.heading, { color: tokens.textPrimary }]}>消息</Text>
        <Text style={[styles.subheading, { color: tokens.textSecondary }]}>
          和麦麦私密聊聊，或与伴侣保持安心连结
        </Text>

        <Text style={[styles.sectionLabel, { color: tokens.textPrimary }]}>对话</Text>
        <View style={styles.conversations}>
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
              level="L2"
              borderRadius={22}
              contentStyle={styles.convCard}
            >
              <View style={[styles.avatarWrap, light && pearl.art]}>
                <PortraitImage amber={!light} source={MAMAI_AVATAR} style={styles.mamaiAvatar} resizeMode="contain" />
              </View>
              <View style={styles.convBody}>
                <View style={styles.convTop}>
                  <Text style={[styles.convTitle, { color: tokens.textPrimary }]}>麦麦</Text>
                  <Text style={[styles.convTime, { color: tokens.textSecondary }]}>随时都在</Text>
                </View>
                <Text
                  style={[styles.convSummary, { color: tokens.textSecondary }]}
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
                level="L2"
                borderRadius={22}
                fillGradient={light ? BLUSH : undefined}
                contentStyle={styles.convCard}
              >
                <View style={[styles.partnerBadge, { backgroundColor: tokens.tabBarActiveBg, borderColor: light ? '#FFFBF5' : tokens.l1Border }]}>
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
                    <Text numberOfLines={1} style={[styles.convTitle, styles.partnerTitle, { color: tokens.textPrimary }]}>
                      {couple.partnerNickname}
                    </Text>
                    <Text style={[styles.convTime, { color: tokens.textSecondary }]}>
                      {partnerTimeLabel}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[styles.convSummary, { color: tokens.textSecondary }]}
                  >
                    {partnerPreview}
                  </Text>
                </View>
              </GlassSurface>
            </Pressable>
          ) : null}
        </View>

        {/* Lower: Dual Relationship Insight Entries */}
        <Text style={[styles.supportLabel, { color: tokens.textPrimary }]}>相处支持</Text>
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
              badge={guardStatus === 'active' ? '守护已开启' : GUARD_STATUS_LABELS[guardStatus]}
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
                : !preferences.length ? '' : `${preferences.length} 条`}
            />
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { alignSelf: 'center', width: '100%', maxWidth: 632, paddingHorizontal: 16, paddingTop: 20 },
  heading: { fontSize: 25, lineHeight: 34, marginLeft: 1, fontWeight: '700' },
  subheading: { fontSize: 13, lineHeight: 20, marginTop: 10, marginLeft: 1, fontWeight: '600' },
  sectionLabel: { fontSize: 13, lineHeight: 20, fontWeight: '700', marginLeft: 4, marginTop: 14, marginBottom: 9 },
  conversations: { gap: 9 },
  list: { gap: 10 },
  convCard: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 77, paddingVertical: 13, gap: 11,
  },
  avatarWrap: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  mamaiAvatar: { width: 44, height: 44 },
  partnerBadge: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, overflow: 'hidden',
  },
  partnerAvatarImage: { width: 46, height: 46, borderRadius: 23 },
  partnerLetter: { fontSize: 18, fontWeight: '700' },
  convBody: { flex: 1, gap: 4 },
  convTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  convTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700' },
  partnerTitle: { flexShrink: 1, marginRight: 6 },
  convTime: { fontSize: 11, lineHeight: 18, fontWeight: '600' },
  convSummary: { fontWeight: '600', fontSize: 12.5, lineHeight: 20 },
  supportLabel: { fontSize: 17, lineHeight: 26, fontWeight: '700', marginLeft: 4, marginTop: 16, marginBottom: 7 },
  insightCard: { paddingHorizontal: 18, paddingBottom: 12 },
  supportBody: { flexDirection: 'row', minHeight: 94, gap: 6 },
  archiveBody: { minHeight: 88 },
  supportText: { flex: 1, gap: 8, paddingTop: 20, paddingBottom: 12 },
  supportHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  insightTitle: { fontSize: 18, lineHeight: 25, fontWeight: '700' },
  insightCount: { fontSize: 12, lineHeight: 18 },
  description: { fontSize: 12, lineHeight: 20, fontWeight: '600' },
  supportVisual: { paddingTop: 10, gap: 7, alignItems: 'flex-end', maxWidth: '36%' },
  pill: { borderWidth: 1, borderRadius: 12, paddingVertical: 2, paddingHorizontal: 8 },
  warmPill: { backgroundColor: 'rgba(117,80,53,0.64)', borderColor: 'rgba(233,174,136,0.38)' },
  pillText: { fontSize: 10.5, lineHeight: 16, fontWeight: '600' },
  dialogue: { height: 54, width: 80, marginRight: 10 },
  book: { width: 72, height: 72, marginTop: 3, marginRight: 7 },
  // The square dark PNGs have transparent gutters around the artwork.
  warmDialogue: { transform: [{ scale: 1.8 }] },
  warmBook: { transform: [{ scale: 1.42 }] },
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(171,120,100,0.45)',
    flexWrap: 'wrap', paddingTop: 9, gap: 4,
  },
  meta: { fontSize: 11, lineHeight: 18, fontWeight: '600' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 'auto' },
  actionText: { fontSize: 13, lineHeight: 20, fontWeight: '700' },
});

const pearl = StyleSheet.create({
  pill: { backgroundColor: 'rgba(255,220,185,0.86)', borderColor: '#FFFAF1' },
  art: { filter: 'drop-shadow(0px 4px 3px rgba(135,69,28,0.18))' },
  footer: { borderTopColor: 'rgba(219,178,154,0.40)' },
});
