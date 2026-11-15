import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, PrimaryButton, Screen } from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { ChatMessage, CommunicationStatusKind, FeedbackState } from '@/prototype/types';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const statusOptions: {
  kind: CommunicationStatusKind;
  title: string;
  body: string;
  icon: keyof typeof Ionicons.glyphMap;
  expiresAt: string;
}[] = [
  {
    kind: 'available',
    title: '现在可以聊',
    body: '默认 8 小时后自动结束',
    icon: 'chatbubble-outline',
    expiresAt: '今天 23:45',
  },
  {
    kind: 'coolDown',
    title: '需要缓一缓',
    body: '给情绪一点空间',
    icon: 'leaf-outline',
    expiresAt: '今天 23:45',
  },
  {
    kind: 'unavailable',
    title: '暂时不方便回复',
    body: '不是冷淡，只是现在没空',
    icon: 'time-outline',
    expiresAt: '明天 03:45',
  },
  {
    kind: 'replyBy',
    title: '会在指定时间回复',
    body: '最多可选择未来 24 小时',
    icon: 'alarm-outline',
    expiresAt: '今天 21:30',
  },
];

const feedbackOptions: {
  value: FeedbackState;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: 'understood', title: '我听懂了', icon: 'checkmark-circle-outline' },
  { value: 'clarify', title: '想再确认一下', icon: 'help-circle-outline' },
  { value: 'moreTime', title: '需要一点时间', icon: 'hourglass-outline' },
];

export default function ConversationScreen() {
  const insets = useSafeAreaInsets();
  const {
    messages,
    composerDraft,
    setComposerDraft,
    sendComposerDraft,
    partnerStatus,
    setPartnerStatus,
    clearPartnerStatus,
    setMessageFeedback,
    setGuidanceMessageId,
  } = usePrototype();
  const [composerMenu, setComposerMenu] = useState(false);
  const [statusSheet, setStatusSheet] = useState(false);
  const [messageSheet, setMessageSheet] = useState<ChatMessage | null>(null);

  const openGuidance = () => {
    if (!messageSheet) return;
    setGuidanceMessageId(messageSheet.id);
    setMessageSheet(null);
    router.push('/guidance');
  };

  return (
    <Screen scroll={false} padded={false} bottomInset={false}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable accessibilityLabel="返回" onPress={() => router.back()} style={styles.headerButton}>
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
          <View style={styles.partnerIdentity}>
            <View style={styles.partnerAvatar}>
              <Text style={styles.partnerLetter}>屿</Text>
              <View style={styles.onlineDot} />
            </View>
            <View>
              <Text style={styles.partnerName}>林屿</Text>
              <Text style={styles.partnerMeta}>你的伴侣</Text>
            </View>
          </View>
          <Pressable accessibilityLabel="对话选项" style={styles.headerButton}>
            <Ionicons name="ellipsis-horizontal" size={21} color={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.statusStrip}>
          <View style={styles.statusCopy}>
            <Ionicons name="alarm-outline" size={16} color={colors.lavenderDark} />
            <Text style={styles.statusText}>
              {partnerStatus.expiresAt === '未设置'
                ? '当前没有设置沟通状态'
                : `会在 ${partnerStatus.expiresAt} 前回复`}
            </Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => setStatusSheet(true)}>
            <Text style={styles.statusAction}>调整</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.flex}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.messages}
        >
          <Text style={styles.dayLabel}>今天</Text>
          {messages.map((message) => {
            const mine = message.author === 'me';
            return (
              <View key={message.id} style={[styles.messageRow, mine && styles.messageRowMine]}>
                {!mine ? (
                  <View style={styles.smallAvatar}>
                    <Text style={styles.smallAvatarText}>屿</Text>
                  </View>
                ) : null}
                <View style={[styles.messageColumn, mine && styles.messageColumnMine]}>
                  <Pressable
                    accessibilityRole="button"
                    onLongPress={() => !mine && setMessageSheet(message)}
                    delayLongPress={260}
                    style={({ pressed }) => [
                      styles.bubble,
                      mine ? styles.myBubble : styles.partnerBubble,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.messageText, mine && styles.myMessageText]}>{message.text}</Text>
                  </Pressable>
                  <View style={[styles.messageMeta, mine && styles.messageMetaMine]}>
                    <Text style={styles.time}>{message.time}</Text>
                    {!mine && message.feedback ? (
                      <View style={styles.feedbackBadge}>
                        <Ionicons name="checkmark" size={11} color={colors.mintDark} />
                        <Text style={styles.feedbackText}>
                          {message.feedback === 'understood'
                            ? '已理解'
                            : message.feedback === 'clarify'
                              ? '想再确认'
                              : '稍后回复'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>

        <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom + 10, 18) }]}>
          <Pressable
            accessibilityLabel="更多操作"
            onPress={() => setComposerMenu(true)}
            style={styles.plusButton}
          >
            <Ionicons name="add" size={23} color={colors.lavenderDark} />
          </Pressable>
          <TextInput
            accessibilityLabel="消息输入框"
            multiline
            value={composerDraft}
            onChangeText={setComposerDraft}
            placeholder="说点什么..."
            placeholderTextColor="rgba(102,99,126,0.54)"
            style={styles.composerInput}
          />
          <Pressable
            accessibilityLabel="发送消息"
            disabled={!composerDraft.trim()}
            onPress={sendComposerDraft}
            style={[styles.sendButton, !composerDraft.trim() && styles.sendButtonDisabled]}
          >
            <Ionicons name="arrow-up" size={20} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <BottomSheet visible={composerMenu} onClose={() => setComposerMenu(false)} title="想怎么表达？">
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setComposerMenu(false);
            router.push('/private-vent');
          }}
          style={styles.sheetAction}
        >
          <View style={[styles.sheetActionIcon, { backgroundColor: colors.lavenderPale }]}>
            <Ionicons name="leaf-outline" size={22} color={colors.lavenderDark} />
          </View>
          <View style={styles.sheetActionCopy}>
            <Text style={styles.sheetActionTitle}>Private Vent</Text>
            <Text style={styles.sheetActionBody}>先只对自己说，整理好再决定是否分享</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setComposerMenu(false);
            setStatusSheet(true);
          }}
          style={styles.sheetAction}
        >
          <View style={[styles.sheetActionIcon, { backgroundColor: colors.peachPale }]}>
            <Ionicons name="alarm-outline" size={22} color="#A96167" />
          </View>
          <View style={styles.sheetActionCopy}>
            <Text style={styles.sheetActionTitle}>沟通状态</Text>
            <Text style={styles.sheetActionBody}>让对方知道你现在能不能聊</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
        </Pressable>
      </BottomSheet>

      <BottomSheet visible={statusSheet} onClose={() => setStatusSheet(false)} title="现在的沟通状态">
        <Text style={styles.sheetDescription}>状态会显示具体结束时间，不产生催促提醒。</Text>
        {statusOptions.map((option) => (
          <Pressable
            key={option.kind}
            accessibilityRole="button"
            onPress={() => {
              setPartnerStatus({ kind: option.kind, expiresAt: option.expiresAt });
              setStatusSheet(false);
            }}
            style={styles.optionRow}
          >
            <View style={styles.optionIcon}>
              <Ionicons name={option.icon} size={19} color={colors.lavenderDark} />
            </View>
            <View style={styles.optionCopy}>
              <Text style={styles.optionTitle}>{option.title}</Text>
              <Text style={styles.optionBody}>{option.body}</Text>
            </View>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            clearPartnerStatus();
            setStatusSheet(false);
          }}
          style={styles.clearStatus}
        >
          <Text style={styles.clearStatusText}>清除当前状态</Text>
        </Pressable>
      </BottomSheet>

      <BottomSheet
        visible={Boolean(messageSheet)}
        onClose={() => setMessageSheet(null)}
        title="这条消息对你意味着什么？"
      >
        <View style={styles.quoteBubble}>
          <Text numberOfLines={3} style={styles.quoteText}>{messageSheet?.text}</Text>
        </View>
        <PrimaryButton label="请麦麦帮我回应" icon="sparkles-outline" onPress={openGuidance} />
        <View style={styles.feedbackOptions}>
          {feedbackOptions.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              onPress={() => {
                if (!messageSheet) return;
                setMessageFeedback(
                  messageSheet.id,
                  messageSheet.feedback === option.value ? undefined : option.value,
                );
                setMessageSheet(null);
              }}
              style={styles.feedbackOption}
            >
              <Ionicons name={option.icon} size={19} color={colors.mintDark} />
              <Text style={styles.feedbackOptionText}>{option.title}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.sheetDescription}>理解反馈只显示最新状态，不会通知，也不计分。</Text>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    minHeight: 68,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.64)',
  },
  partnerIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  partnerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.peach,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerLetter: {
    color: '#704746',
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#6DB38D',
    borderWidth: 2,
    borderColor: colors.white,
  },
  partnerName: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  partnerMeta: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
  },
  statusStrip: {
    marginHorizontal: spacing.x5,
    minHeight: 42,
    borderRadius: 18,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(238,237,255,0.78)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusCopy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  statusText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  statusAction: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  messages: {
    paddingHorizontal: spacing.x4,
    paddingTop: spacing.x4,
    paddingBottom: spacing.x4,
    gap: spacing.x4,
  },
  dayLabel: {
    alignSelf: 'center',
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    marginBottom: spacing.x1,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  smallAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.peach,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallAvatarText: {
    color: '#704746',
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  messageColumn: {
    maxWidth: '76%',
    gap: 5,
  },
  messageColumnMine: {
    alignItems: 'flex-end',
  },
  bubble: {
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
    borderRadius: 20,
  },
  partnerBubble: {
    borderBottomLeftRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.82)',
  },
  myBubble: {
    borderBottomRightRadius: 7,
    backgroundColor: colors.lavender,
  },
  messageText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
  },
  myMessageText: {
    color: colors.white,
  },
  messageMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  messageMetaMine: {
    justifyContent: 'flex-end',
  },
  time: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  feedbackBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(223,244,235,0.9)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  feedbackText: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    fontSize: 9,
    fontWeight: '600',
  },
  composerArea: {
    paddingTop: spacing.x3,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
    backgroundColor: 'rgba(250,249,255,0.92)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  plusButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 104,
    borderRadius: 21,
    paddingHorizontal: spacing.x4,
    paddingVertical: 10,
    backgroundColor: colors.white,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.38,
  },
  sheetAction: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  sheetActionIcon: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionCopy: {
    flex: 1,
    gap: 2,
  },
  sheetActionTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
  },
  sheetActionBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  sheetDescription: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  optionRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 15,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  optionBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  clearStatus: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearStatusText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  quoteBubble: {
    borderRadius: radius.medium,
    backgroundColor: colors.lavenderPale,
    padding: spacing.x4,
  },
  quoteText: {
    color: colors.ink,
    fontFamily: fonts.body,
    ...typeScale.body,
  },
  feedbackOptions: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  feedbackOption: {
    flex: 1,
    minHeight: 76,
    borderRadius: 18,
    backgroundColor: 'rgba(223,244,235,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
    paddingHorizontal: spacing.x2,
  },
  feedbackOptionText: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
