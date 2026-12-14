import { Ionicons } from '@expo/vector-icons';
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  createMaMaiTransport,
  type MaMaiApiMessage,
  type MonitoringConsentStatus,
  type PrivateMemoryItem,
} from '@/api/mamai';
import { getChatSummary } from '@/api/messages';
import { useAuth } from '@/auth/AuthContext';
import type { AvatarKey } from '@/auth/types';
import { Screen } from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import { useCouple } from '@/couples/CoupleContext';
import { createLiveConversationTransport } from '@/messages/liveTransport';
import {
  buildPartnerCacheKey,
  setCachedMaMaiMessages,
  setCachedPartnerMessages,
} from '@/messages/messageCache';
import type { ChatSummary } from '@/messages/transport';
import { usePrototype } from '@/prototype/PrototypeContext';
import { createPoller } from '@/utils/polling';
import type { MaMaiMessage } from '@/prototype/types';
import { fonts, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

const CHAT_REFRESH_MS = 5_000;

function sameLocalDate(first: Date, second: Date): boolean {
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

export function formatLatestMessagePreview(
  latest: ChatSummary['latest'],
): string {
  if (!latest) return '还没有消息';
  if (latest.recalled_at) return '消息已撤回';
  const content = latest.content.trim();
  switch (latest.message_type) {
    case 'voice':
      return '[语音]';
    case 'image':
      return '[图片]';
    case 'video':
      return '[视频]';
    case 'file': {
      const fileName = latest.metadata?.file_name;
      return typeof fileName === 'string' && fileName.trim()
        ? `[文件] ${fileName.trim()}`
        : '[文件]';
    }
    case 'capsule':
      return '[情感胶囊] 轻点开启';
    case 'sticker':
      return content || '[表情]';
    default:
      return content || '还没有消息';
  }
}

export function formatChatTime(value: string, now = new Date()): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const elapsed = now.getTime() - date.getTime();
  if (elapsed >= 0 && elapsed < 60_000) return '刚刚';
  if (sameLocalDate(date, now)) {
    return new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameLocalDate(date, yesterday)) return '昨天';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

const MEMORY_CATEGORY_LABELS: Record<string, string> = {
  communication_preference: '沟通偏好',
  emotional_trigger: '情绪触发点',
  soothing_style: '安抚方式',
};

export function MessagesScreenView({
  isPaired = true,
  partnerName,
  partnerAvatarKey,
  partnerAvatarUrl,
  partnerSummary,
  draftPreview = '',
  mamaiLatest,
  mamaiUnread,
  monitoringConsent = null,
  latestStateCard = null,
  privateMemories = [],
  now = new Date(),
  onOpenMaMai,
  onOpenPartner,
  onOpenMaMaiSettings,
}: {
  isPaired?: boolean;
  partnerName: string;
  partnerAvatarKey?: AvatarKey;
  partnerAvatarUrl?: string | null;
  partnerSummary: ChatSummary;
  draftPreview?: string;
  mamaiLatest: MaMaiMessage | null;
  mamaiUnread: boolean;
  monitoringConsent?: MonitoringConsentStatus | null;
  latestStateCard?: MaMaiApiMessage | null;
  privateMemories?: PrivateMemoryItem[];
  now?: Date;
  onOpenMaMai: () => void;
  onOpenPartner: () => void;
  onOpenMaMaiSettings?: () => void;
}) {
  const { isDark, colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, isDark, theme),
    [themeColors, isDark, theme],
  );
  const partnerTime = partnerSummary.latest
    ? formatChatTime(partnerSummary.latest.created_at, now)
    : '';
  const mamaiTime = mamaiLatest
    ? formatChatTime(mamaiLatest.createdAt, now)
    : '';
  const visibleMemories = privateMemories.slice(0, 4);
  const remainingMemoryCount = Math.max(0, privateMemories.length - visibleMemories.length);

  return (
    <Screen scroll bottomInset={false} silkBackdrop style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>消息</Text>
          <Text style={styles.subtitle}>
            {isPaired ? '和麦麦、伴侣的对话' : '先和麦麦聊聊，连接伴侣后这里会看到 TA'}
          </Text>
        </View>
      </View>

      <View style={styles.list}>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenMaMai}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <GlassCard variant="secondary" level={1} style={styles.item}>
            <View style={styles.avatarWrap}>
              <MaMaiAvatar size={52} />
              {mamaiUnread ? (
                <View accessibilityLabel="1 条麦麦未读消息" style={styles.unreadBadge}>
                  <Text style={styles.unreadBadgeText}>1</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.itemCopy}>
              <View style={styles.itemTitleRow}>
                <Text style={styles.itemTitle}>麦麦</Text>
                <Text style={styles.itemTime}>{mamaiTime}</Text>
              </View>
              <Text numberOfLines={1} style={styles.itemBody}>
                {mamaiLatest?.text ?? '这里是只属于你的私密树洞，随时开口'}
              </Text>
            </View>
          </GlassCard>
        </Pressable>

        {isPaired ? (
          <Pressable
            accessibilityRole="button"
            onPress={onOpenPartner}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <GlassCard variant="secondary" level={1} style={styles.item}>
              <View style={styles.avatarWrap}>
                <UserAvatar
                  avatarKey={partnerAvatarKey}
                  avatarUrl={partnerAvatarUrl}
                  size={52}
                />
                {partnerSummary.unread_count > 0 ? (
                  <View
                    accessibilityLabel={`${partnerSummary.unread_count} 条伴侣未读消息`}
                    style={styles.unreadBadge}
                  >
                    <Text style={styles.unreadBadgeText}>
                      {partnerSummary.unread_count > 99
                        ? '99+'
                        : partnerSummary.unread_count}
                    </Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.itemCopy}>
                <View style={styles.itemTitleRow}>
                  <Text style={styles.itemTitle}>{partnerName}</Text>
                  <Text style={styles.itemTime}>{partnerTime}</Text>
                </View>
                <Text numberOfLines={1} style={styles.itemBody}>
                  {draftPreview ? (
                    <>
                      <Text style={styles.draftPrefix}>[草稿] </Text>
                      {draftPreview}
                    </>
                  ) : (
                    formatLatestMessagePreview(partnerSummary.latest)
                  )}
                </Text>
              </View>
            </GlassCard>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.insightsSection}>
        <View style={styles.insightsHeader}>
          <View style={styles.insightsTitleRow}>
            <Ionicons name="lock-closed-outline" size={13} color={themeColors.amberAccentText} />
            <Text style={styles.insightsTitle}>麦麦私密观察</Text>
          </View>
          <Text style={styles.insightsHint}>仅对你自己可见</Text>
        </View>

        {isPaired ? (
          <GlassCard variant="secondary" level={2}>
            {/* L2 卡的 padding/gap 必须落在内层容器上：GlassSurface 把 style
                作用于外层渐变边框，padding 会顶出 12px 渐变框、gap 会失效。 */}
            <View style={styles.insightCard}>
              <View style={styles.insightCardHeader}>
                <View style={styles.insightCardTitleRow}>
                  <Ionicons name="pulse-outline" size={16} color={themeColors.amberAccentText} />
                  <Text style={styles.insightCardTitle}>麦麦沟通守护</Text>
                  <View
                    style={[
                      styles.statusPill,
                      monitoringConsent?.monitoring_active && styles.statusPillActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        monitoringConsent?.monitoring_active && styles.statusPillTextActive,
                      ]}
                    >
                      {monitoringConsent?.monitoring_active
                        ? '已生效'
                        : monitoringConsent?.own_consent
                          ? '等待伴侣'
                          : '未开启'}
                    </Text>
                  </View>
                </View>
                {onOpenMaMaiSettings ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="设置麦麦沟通守护"
                    onPress={onOpenMaMaiSettings}
                  >
                    <Text style={styles.insightActionText}>设置</Text>
                  </Pressable>
                ) : null}
              </View>

              {monitoringConsent?.monitoring_active ? (
                latestStateCard ? (
                  <View style={styles.stateAlertBox}>
                    <Text numberOfLines={3} style={styles.stateAlertText}>
                      {latestStateCard.content}
                    </Text>
                    {latestStateCard.signals && latestStateCard.signals.length > 0 ? (
                      <View style={styles.reassuranceRow}>
                        {latestStateCard.signals.slice(0, 2).map((signal) => (
                          <View key={signal} style={styles.reassurancePill}>
                            <Text style={styles.reassuranceText}>{signal}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    <View style={styles.stateAlertFooter}>
                      <Text style={styles.stateAlertTime}>
                        {formatChatTime(latestStateCard.created_at, now)}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="去麦麦聊聊"
                        onPress={onOpenMaMai}
                        style={({ pressed }) => [styles.inlineCta, pressed && styles.pressed]}
                      >
                        <Text style={styles.inlineCtaText}>去麦麦聊聊</Text>
                        <Ionicons name="arrow-forward" size={12} color={themeColors.amberOn} />
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.calmStateWrap}>
                    <Text style={styles.insightBody}>
                      近期沟通平稳，麦麦正在安静守护你们的授权对话。
                    </Text>
                    <View style={styles.reassuranceRow}>
                      {['每 5 轮轻度感知', '不读麦麦私聊', '不回溯历史'].map((tag) => (
                        <View key={tag} style={styles.reassurancePill}>
                          <Text style={styles.reassuranceText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )
              ) : monitoringConsent?.own_consent ? (
                <Text style={styles.insightBody}>
                  你已开启沟通守护，等待 {partnerName} 同意后生效。
                </Text>
              ) : (
                <View style={styles.insightPromptRow}>
                  <Text style={[styles.insightBody, styles.insightPromptCopy]}>
                    双方开启后，麦麦会在每 5 轮授权对话中轻度感知情绪升温或摩擦，仅私密提醒你。
                  </Text>
                  {onOpenMaMaiSettings ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="去开启沟通守护"
                      onPress={onOpenMaMaiSettings}
                      style={({ pressed }) => [styles.inlineCta, pressed && styles.pressed]}
                    >
                      <Text style={styles.inlineCtaText}>去开启</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
              <Text style={styles.dualConsentLine}>
                你：{monitoringConsent?.own_consent ? '已开启' : '未开启'} ·{' '}
                {partnerName}：{monitoringConsent?.partner_consent ? '已开启' : '未开启'}
              </Text>
            </View>
          </GlassCard>
        ) : null}

        <GlassCard variant="secondary" level={2}>
          {/* 与守护卡同理：L2 卡的 padding/gap 落在内层容器上。 */}
          <View style={styles.insightCard}>
            <View style={styles.insightCardHeader}>
              <View style={styles.insightCardTitleRow}>
                <Ionicons name="sparkles-outline" size={16} color={themeColors.amberAccentText} />
                <Text style={styles.insightCardTitle}>麦麦记住的偏好</Text>
                {privateMemories.length > 0 ? (
                  <View style={styles.countPill}>
                    <Text style={styles.countPillText}>{privateMemories.length} 条</Text>
                  </View>
                ) : null}
              </View>
              {onOpenMaMaiSettings ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="管理麦麦记住的偏好"
                  onPress={onOpenMaMaiSettings}
                >
                  <Text style={styles.insightActionText}>管理</Text>
                </Pressable>
              ) : null}
            </View>

            {visibleMemories.length > 0 ? (
              <View style={styles.memoryList}>
                {visibleMemories.map((item) => (
                  <View key={item.id} style={styles.memoryItemCard}>
                    <View style={styles.memoryCategoryPill}>
                      <Text style={styles.memoryCategoryText}>
                        {MEMORY_CATEGORY_LABELS[item.category] ?? '沟通偏好'}
                      </Text>
                    </View>
                    <Text numberOfLines={3} style={styles.memorySummaryText}>
                      {item.summary}
                    </Text>
                  </View>
                ))}
                <View style={styles.memoryFooterRow}>
                  <Text style={styles.memoryMoreText}>
                    {remainingMemoryCount > 0
                      ? `共记住 ${privateMemories.length} 条（还有 ${remainingMemoryCount} 条）· 伴侣不可见`
                      : `共记住 ${privateMemories.length} 条 · 伴侣不可见`}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="补充偏好"
                    onPress={onOpenMaMai}
                    style={({ pressed }) => [styles.subtleCta, pressed && styles.pressed]}
                  >
                    <Text style={styles.subtleCtaText}>补充偏好</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.memoryEmptyWrap}>
                <Text style={styles.insightBody}>
                  和麦麦聊天时，它会帮你私密记下这 3 类习惯，让每次表达更合拍：
                </Text>
                <View style={styles.memoryList}>
                  {[
                    ['沟通偏好', '例：忙碌前先简单说一声，不用长篇回复'],
                    ['情绪触发点', '例：很久没回且没说明时容易胡思乱想'],
                    ['安抚方式', '例：委屈时先被听见和抱抱，不急着听道理'],
                  ].map(([label, sample]) => (
                    <View key={label} style={styles.memoryItemCard}>
                      <View style={styles.memoryCategoryPill}>
                        <Text style={styles.memoryCategoryText}>{label}</Text>
                      </View>
                      <Text style={styles.memorySampleText}>{sample}</Text>
                    </View>
                  ))}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="告诉麦麦我的习惯"
                  onPress={onOpenMaMai}
                  style={({ pressed }) => [styles.fullCta, pressed && styles.pressed]}
                >
                  <Ionicons name="chatbubble-ellipses-outline" size={14} color={themeColors.amberOn} />
                  <Text style={styles.fullCtaText}>告诉麦麦我的习惯</Text>
                </Pressable>
              </View>
            )}
          </View>
        </GlassCard>
      </View>
    </Screen>
  );
}

export default function MessagesScreen() {
  const { request, accessToken, user } = useAuth();
  const { couple } = useCouple();
  const isPaired = Boolean(couple);
  const { composerDraft, mamaiUnread, markMaMaiRead } =
    usePrototype();
  const [partnerSummary, setPartnerSummary] = useState<ChatSummary>({
    latest: null,
    unread_count: 0,
  });
  const [liveMaMaiLatest, setLiveMaMaiLatest] = useState<MaMaiMessage | null>(null);
  const [hasLoadedLiveMaMai, setHasLoadedLiveMaMai] = useState(false);
  const [monitoringConsent, setMonitoringConsent] =
    useState<MonitoringConsentStatus | null>(null);
  const [latestStateCard, setLatestStateCard] = useState<MaMaiApiMessage | null>(
    null,
  );
  const [privateMemories, setPrivateMemories] = useState<PrivateMemoryItem[]>([]);

  const liveTransport = useMemo(
    () =>
      accessToken && couple
        ? createLiveConversationTransport({
            request,
            accessToken,
            coupleId: couple.id,
          })
        : null,
    [accessToken, couple, request],
  );

  const mamaiTransport = useMemo(
    () => (accessToken ? createMaMaiTransport(request, accessToken) : null),
    [accessToken, request],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        try {
          const [summary, mamaiHistory, partnerPage, memoriesRes, consentRes] =
            await Promise.all([
              isPaired
                ? getChatSummary(request)
                : Promise.resolve<ChatSummary>({ latest: null, unread_count: 0 }),
              mamaiTransport ? mamaiTransport.loadHistory(25) : Promise.resolve(null),
              isPaired && liveTransport
                ? liveTransport.loadPage().catch(() => null)
                : Promise.resolve(null),
              mamaiTransport?.listMemories
                ? mamaiTransport.listMemories().catch(() => ({ items: [] }))
                : Promise.resolve({ items: [] }),
              isPaired && mamaiTransport?.getMonitoringConsent
                ? mamaiTransport.getMonitoringConsent().catch(() => null)
                : Promise.resolve(null),
            ]);
          if (!active) return;
          setPartnerSummary(summary);
          setPrivateMemories(memoriesRes.items);
          setMonitoringConsent(consentRes);
          if (partnerPage && user && couple) {
            setCachedPartnerMessages(
              buildPartnerCacheKey(user.id, couple.id),
              partnerPage.items,
            );
          }
          if (mamaiHistory) {
            setCachedMaMaiMessages(user?.id, mamaiHistory.items);
            const latestNonDivider = [...mamaiHistory.items]
              .reverse()
              .find((item) => item.role !== 'divider');
            setLiveMaMaiLatest(
              latestNonDivider
                ? {
                    id: latestNonDivider.id,
                    author: latestNonDivider.role === 'user' ? 'me' : 'mamai',
                    text: latestNonDivider.content,
                    time: '',
                    createdAt: latestNonDivider.created_at,
                    kind:
                      latestNonDivider.role === 'system_card'
                        ? 'systemCard'
                        : 'text',
                  }
                : null,
            );
            const latestState = [...mamaiHistory.items]
              .reverse()
              .find(
                (item) =>
                  item.role === 'system_card' &&
                  item.card_type === 'relationship_state',
              );
            setLatestStateCard(latestState ?? null);
            setHasLoadedLiveMaMai(true);
          }
        } catch {
          // Keep the last visible summary during a transient connection failure.
        }
      };
      // I14: in-flight guard + WS burst coalescing + background pause.
      const poller = createPoller(load, CHAT_REFRESH_MS);
      poller.start();
      const unsubscribe = liveTransport?.subscribe({
        onMessage: () => poller.trigger(),
        onRead: () => poller.trigger(),
      });
      return () => {
        active = false;
        poller.stop();
        unsubscribe?.();
      };
    }, [couple, isPaired, liveTransport, mamaiTransport, request, user]),
  );

  const effectiveMaMaiLatest =
    accessToken && hasLoadedLiveMaMai ? liveMaMaiLatest : null;

  const effectiveMaMaiUnread =
    Boolean(accessToken) &&
    liveMaMaiLatest?.kind === 'systemCard' &&
    mamaiUnread;

  return (
    <MessagesScreenView
      isPaired={isPaired}
      partnerName={couple?.partner.nickname ?? '伴侣'}
      partnerAvatarKey={couple?.partner.avatar_key}
      partnerAvatarUrl={couple?.partner.avatar_url}
      partnerSummary={partnerSummary}
      draftPreview={composerDraft.trim()}
      mamaiLatest={effectiveMaMaiLatest}
      mamaiUnread={effectiveMaMaiUnread}
      monitoringConsent={monitoringConsent}
      latestStateCard={latestStateCard}
      privateMemories={privateMemories}
      onOpenMaMai={() => {
        if (!user) {
          router.push('/login?next=/mamai' as Href);
          return;
        }
        markMaMaiRead();
        router.push('/mamai');
      }}
      onOpenPartner={() => router.push('/conversation')}
      onOpenMaMaiSettings={() => router.push('/profile/mamai-settings' as Href)}
    />
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean, theme: TimeMateTheme) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x4,
      paddingBottom: 96,
    },
    header: {
      paddingTop: spacing.x5,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      color: colors.ink,
      fontFamily: fonts.display,
      ...typeScale.display,
    },
    subtitle: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      ...typeScale.small,
      marginTop: 2,
    },
    list: {
      gap: spacing.x3,
    },
    item: {
      minHeight: 84,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
      padding: spacing.x3,
    },
    avatarWrap: {
      width: 52,
      height: 52,
    },
    unreadBadge: {
      position: 'absolute',
      top: -4,
      right: -6,
      minWidth: 22,
      height: 22,
      borderRadius: 11,
      paddingHorizontal: 5,
      backgroundColor: colors.amber,
      borderWidth: 2,
      borderColor: colors.desk,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unreadBadgeText: {
      color: colors.amberOn,
      fontFamily: fonts.body,
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '800',
    },
    itemCopy: {
      flex: 1,
      gap: 5,
    },
    itemTitleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.x2,
    },
    itemTitle: {
      flex: 1,
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 15,
      lineHeight: 21,
      fontWeight: '700',
    },
    itemTime: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 10,
      lineHeight: 16,
    },
    itemBody: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 18,
    },
    draftPrefix: {
      color: colors.amberAccentText,
      fontWeight: '700',
    },
    insightsSection: {
      gap: spacing.x3,
      marginTop: spacing.x2,
    },
    insightsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.x1,
    },
    insightsTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    insightsTitle: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '700',
    },
    insightsHint: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 10,
    },
    // L2 卡的内层容器：padding/gap 落在这里（见守护卡/偏好卡处的注释）。
    // 禁止加 flex:1：它是 GlassSurface 内层自适应高度 column 容器的直接子级，
    // Yoga 下 flexBasis:0 会把卡片压塌（与 profile.tsx 的 .profile 同款问题）。
    insightCard: {
      padding: spacing.x3,
      gap: spacing.x2,
    },
    insightCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.x2,
    },
    insightCardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    insightCardTitle: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 14,
      fontWeight: '700',
    },
    insightActionText: {
      color: theme.text.accent,
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '600',
    },
    statusPill: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(25, 21, 18, 0.7)' : 'rgba(255, 248, 238, 0.85)',
      borderWidth: 1,
      borderColor: colors.glassBorder,
    },
    statusPillActive: {
      backgroundColor: theme.semantic.activeBg,
      borderColor: theme.semantic.activeBorder,
    },
    statusPillText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 10,
      fontWeight: '700',
    },
    statusPillTextActive: {
      color: theme.semantic.activeText,
    },
    insightBody: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 18,
    },
    insightPromptRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x2,
    },
    insightPromptCopy: {
      flex: 1,
    },
    stateAlertBox: {
      padding: spacing.x2,
      borderRadius: 12,
      backgroundColor: colors.amberSoft,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(221, 161, 94, 0.3)' : colors.warmBorder,
      gap: spacing.x2,
    },
    stateAlertText: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 18,
    },
    stateAlertFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    stateAlertTime: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 10,
    },
    inlineCta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 10,
      backgroundColor: colors.amber,
    },
    inlineCtaText: {
      color: colors.amberOn,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '700',
    },
    memoryList: {
      gap: 8,
    },
    calmStateWrap: {
      gap: 8,
    },
    reassuranceRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    reassurancePill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: theme.surface.nested,
      borderWidth: 1,
      borderColor: theme.border.subtle,
    },
    reassuranceText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 10,
    },
    dualConsentLine: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 10,
      paddingTop: 2,
    },
    countPill: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.amberSoft,
    },
    countPillText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 10,
      fontWeight: '700',
    },
    memoryItemCard: {
      padding: spacing.x2,
      borderRadius: 12,
      backgroundColor: theme.surface.nested,
      borderWidth: 1,
      borderColor: theme.border.subtle,
      gap: 4,
      alignItems: 'flex-start',
    },
    memoryCategoryPill: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 8,
      backgroundColor: colors.amberSoft,
    },
    memoryCategoryText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 10,
      fontWeight: '700',
    },
    memorySummaryText: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 18,
    },
    memorySampleText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 11,
      lineHeight: 16,
    },
    memoryFooterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.x2,
      paddingTop: 2,
    },
    memoryMoreText: {
      flex: 1,
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 11,
    },
    subtleCta: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 9,
      backgroundColor: theme.surface.l1,
      borderWidth: 1,
      borderColor: theme.border.subtle,
    },
    subtleCtaText: {
      color: theme.text.accent,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '600',
    },
    memoryEmptyWrap: {
      gap: spacing.x2,
    },
    fullCta: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 12,
      backgroundColor: colors.amber,
    },
    fullCtaText: {
      color: colors.amberOn,
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '700',
    },
    pressed: {
      opacity: 0.78,
    },
  });
