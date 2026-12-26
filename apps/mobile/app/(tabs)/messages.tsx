import { useRouter } from 'expo-router';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassSurface, Screen } from '../../src/components';
import { useAuth, useCouple, useGuardReview, usePartnerChat } from '../../src/providers';
import { GUARD_STATUS_LABELS } from '../../src/state/guardReview';
import {
  formatConversationPreview,
  shouldShowPartnerConversation,
} from '../../src/state/messagesSummary';
import { formatMessageTime } from '../../src/state/partnerChat';
import { useThemeTokens } from '../../src/theme';

const MAMAI_AVATAR = require('../../assets/images/mamai-avatar.png');
const ARCHIVE_BOOK_ART = require('../../assets/light/pearl-glow/archive-book.png');
const REVIEW_DIALOGUE_ART = require('../../assets/light/pearl-glow/review-dialogue.png');

export default function MessagesScreen() {
  const tokens = useThemeTokens();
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
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.heading, { color: tokens.textPrimary }]}>消息</Text>
        <Text style={[styles.subheading, { color: tokens.textSecondary }]}>
          和麦麦私密聊聊，或与伴侣保持安心连结
        </Text>

        {/* Upper: Conversation List (Surface L1) */}
        <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>对话</Text>
        <View style={styles.list}>
          <Pressable
            accessibilityLabel="打开麦麦私密对话"
            onPress={() => {
              const decision = requestAccess('mamai_chat', '/mamai');
              if (decision.outcome === 'allow') {
                router.push('/mamai' as never);
              }
            }}
          >
            <GlassSurface level="L1" contentStyle={styles.convCard}>
              <View style={styles.avatarWrap}>
                <Image source={MAMAI_AVATAR} style={styles.mamaiAvatar} resizeMode="contain" />
              </View>
              <View style={styles.convBody}>
                <View style={styles.convTop}>
                  <Text style={[styles.convTitle, { color: tokens.textPrimary }]}>麦麦</Text>
                  <Text style={[styles.convTime, { color: tokens.textSecondary }]}>随时都在</Text>
                </View>
                <Text
                  numberOfLines={1}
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
              onPress={() => {
                const decision = requestAccess('partner_chat', '/conversation');
                if (decision.outcome === 'allow') {
                  router.push('/conversation' as never);
                }
              }}
            >
              <GlassSurface level="L1" contentStyle={styles.convCard}>
                <View style={[styles.partnerBadge, { backgroundColor: tokens.tabBarActiveBg }]}>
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
                    <Text style={[styles.convTitle, { color: tokens.textPrimary }]}>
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
        <Text style={[styles.sectionLabel, { color: tokens.textSecondary }]}>相处支持</Text>
        <View style={styles.list}>
          <Pressable
            accessibilityLabel="打开沟通复盘"
            onPress={() => {
              const decision = requestAccess('communication_guard', '/review');
              if (decision.outcome === 'allow') {
                router.push('/review' as never);
              }
            }}
          >
            <GlassSurface level="L2" contentStyle={styles.insightCard}>
              <View style={styles.insightHeader}>
                <Text style={[styles.insightTitle, { color: tokens.textPrimary }]}>沟通复盘</Text>
                <View style={[styles.pill, { borderColor: tokens.l1Border }]}>
                  <Text style={[styles.pillText, { color: tokens.textAccent }]}>
                    {GUARD_STATUS_LABELS[guardStatus]}
                  </Text>
                </View>
              </View>
              <Text
                style={[styles.insightBodyText, { color: tokens.textSecondary }]}
                numberOfLines={2}
              >
                回看一次沟通，看见彼此的需要。
              </Text>
              <Image
                source={REVIEW_DIALOGUE_ART}
                style={styles.reviewDialogueArt}
                resizeMode="contain"
                accessible={false}
                {...(Platform.OS === 'ios' ? { accessibilityElementsHidden: true } : {})}
                {...(Platform.OS === 'android' ? { importantForAccessibility: 'no' as const } : {})}
              />
              <View style={[styles.insightFooterRow, { borderTopColor: tokens.l1Border }]}>
                <Text style={[styles.insightMetaText, { color: tokens.textSecondary }]}>
                  默认仅自己可见 · 不打分
                </Text>
                <Text style={[styles.insightActionText, { color: tokens.textAccent }]}>
                  查看复盘
                </Text>
              </View>
            </GlassSurface>
          </Pressable>

          <Pressable
            accessibilityLabel="打开相处档案"
            onPress={() => {
              const decision = requestAccess('mamai_preferences', '/relationship-profile');
              if (decision.outcome === 'allow') {
                router.push('/relationship-profile' as never);
              }
            }}
          >
            <GlassSurface level="L2" contentStyle={styles.insightCard}>
              <View style={styles.archiveInsightHeader}>
                <View style={styles.archiveInsightTitleBlock}>
                  <Text style={[styles.insightTitle, { color: tokens.textPrimary }]}>相处档案</Text>
                  <Text style={[styles.insightCount, { color: tokens.textSecondary }]}>
                    {isGuestExample ? `示例 · ${preferences.length} 条` : `${preferences.length} 条`}
                  </Text>
                </View>
              </View>
              <Text
                style={[styles.insightBodyText, { color: tokens.textSecondary }]}
                numberOfLines={2}
              >
                记录你的沟通习惯与安抚方式。
              </Text>
              <Image
                source={ARCHIVE_BOOK_ART}
                style={styles.archiveBookArt}
                resizeMode="contain"
                accessible={false}
                {...(Platform.OS === 'ios' ? { accessibilityElementsHidden: true } : {})}
                {...(Platform.OS === 'android' ? { importantForAccessibility: 'no' as const } : {})}
              />
              <View style={[styles.insightFooterRow, { borderTopColor: tokens.l1Border }]}>
                <Text style={[styles.insightMetaText, { color: tokens.textSecondary }]}>
                  个人偏好仅自己可见 · 随时可改
                </Text>
                <Text style={[styles.insightActionText, { color: tokens.textAccent }]}>打开档案</Text>
              </View>
            </GlassSurface>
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
    paddingBottom: 112,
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
  unreadDot: {
    position: 'absolute',
    right: 2,
    top: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E26A5A',
  },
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
  archiveInsightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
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
