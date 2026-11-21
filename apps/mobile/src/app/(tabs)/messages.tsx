import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getChatSummary } from '@/api/messages';
import { useAuth } from '@/auth/AuthContext';
import type { AvatarKey } from '@/auth/types';
import { Screen } from '@/components/AppChrome';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import { useCouple } from '@/couples/CoupleContext';
import type { ChatSummary } from '@/messages/transport';
import { createLiveConversationTransport } from '@/messages/liveTransport';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { MaMaiMessage } from '@/prototype/types';
import { colors, fonts, spacing, typeScale } from '@/theme';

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
      return content ? `[情感胶囊] ${content}` : '[情感胶囊]';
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

export function MessagesScreenView({
  partnerName,
  partnerAvatarKey,
  partnerSummary,
  mamaiLatest,
  mamaiUnread,
  now = new Date(),
  onOpenMaMai,
  onOpenPartner,
}: {
  partnerName: string;
  partnerAvatarKey?: AvatarKey;
  partnerSummary: ChatSummary;
  mamaiLatest: MaMaiMessage | null;
  mamaiUnread: boolean;
  now?: Date;
  onOpenMaMai: () => void;
  onOpenPartner: () => void;
}) {
  const partnerTime = partnerSummary.latest
    ? formatChatTime(partnerSummary.latest.created_at, now)
    : '';
  const mamaiTime = mamaiLatest
    ? formatChatTime(mamaiLatest.createdAt, now)
    : '';

  return (
    <Screen scroll={false} bottomInset={false} style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>消息</Text>
          <Text style={styles.subtitle}>和麦麦、伴侣的对话</Text>
        </View>
      </View>

      <View style={styles.list}>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenMaMai}
          style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        >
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
              {mamaiLatest?.text ?? '开始和麦麦聊聊'}
            </Text>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={onOpenPartner}
          style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        >
          <View style={styles.avatarWrap}>
            <UserAvatar avatarKey={partnerAvatarKey} size={52} />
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
              {formatLatestMessagePreview(partnerSummary.latest)}
            </Text>
          </View>
        </Pressable>
      </View>
    </Screen>
  );
}

export default function MessagesScreen() {
  const { request, accessToken } = useAuth();
  const { couple } = useCouple();
  const { mamaiMessages, mamaiUnread, markMaMaiRead } = usePrototype();
  const [partnerSummary, setPartnerSummary] = useState<ChatSummary>({
    latest: null,
    unread_count: 0,
  });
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

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        try {
          const summary = await getChatSummary(request);
          if (active) setPartnerSummary(summary);
        } catch {
          // Keep the last visible summary during a transient connection failure.
        }
      };
      void load();
      const timer = setInterval(() => {
        void load();
      }, CHAT_REFRESH_MS);
      const unsubscribe = liveTransport?.subscribe({
        onMessage: () => {
          void load();
        },
        onRead: () => {
          void load();
        },
      });
      return () => {
        active = false;
        clearInterval(timer);
        unsubscribe?.();
      };
    }, [liveTransport, request]),
  );

  return (
    <MessagesScreenView
      partnerName={couple?.partner.nickname ?? '伴侣'}
      partnerAvatarKey={couple?.partner.avatar_key}
      partnerSummary={partnerSummary}
      mamaiLatest={mamaiMessages[mamaiMessages.length - 1] ?? null}
      mamaiUnread={mamaiUnread}
      onOpenMaMai={() => {
        markMaMaiRead();
        router.push('/mamai');
      }}
      onOpenPartner={() => router.push('/conversation')}
    />
  );
}

const styles = StyleSheet.create({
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
    minHeight: 86,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.66)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.82)',
  },
  avatarWrap: {
    width: 52,
    height: 52,
  },
  unreadBadge: {
    position: 'absolute',
    top: -5,
    right: -8,
    minWidth: 25,
    height: 25,
    borderRadius: 13,
    paddingHorizontal: 6,
    backgroundColor: '#F05B69',
    borderWidth: 2.5,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: colors.white,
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
  pressed: {
    opacity: 0.74,
  },
});
