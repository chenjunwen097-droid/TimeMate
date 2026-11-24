import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BilateralTranslation } from '@/api/mamai';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';
import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import type { AvatarKey } from '@/auth/types';
import type { RealtimeMessage } from '@/messages/transport';
import { colors, fonts, radius, spacing } from '@/theme';

function classifyLocalValence(
  rawText: string,
): 'warm_or_neutral' | 'tense_or_hurt' | 'harsh_or_blaming' {
  if (
    /(?:你总是|你每次都|天天|烦死了|随便你|算了|滚|敷衍|根本不管|受够了)/.test(
      rawText,
    )
  ) {
    return 'harsh_or_blaming';
  }
  if (/(?:委屈|难受|失落|生气|气死|不回|冷落|不在乎|烦|失望|难过|累)/.test(rawText)) {
    return 'tense_or_hurt';
  }
  return 'warm_or_neutral';
}

function localFallbackTranslate(rawText: string): BilateralTranslation {
  const valence = classifyLocalValence(rawText);
  if (valence === 'warm_or_neutral') {
    const snippet = rawText.trim().slice(0, 48) || '很想你';
    const isMissing = rawText.includes('想你');
    return {
      original: rawText,
      emotion_detected: '这句话本身很温暖真诚，表达着你想靠近对方的心意',
      gentle_draft: isMissing
        ? '突然好想你呀，真希望能立刻到你身边好好抱抱你。'
        : `跟你说哦，${snippet}，心里一直惦记着你呢。`,
      empathy_draft: isMissing
        ? '这会儿满脑子都是你，忙完了我们多说会儿话好不好？'
        : `${snippet}～等你有空了，我们慢慢聊会儿天吧。`,
      valence,
      gentle_label: '推荐版本一 · 更细腻温暖',
      empathy_label: '推荐版本二 · 更自然俏皮',
      can_send_original_directly: true,
    };
  }

  const cleaned = rawText
    .replace(/(?:你总是|你每次都|天天|烦死了|随便你|算了|滚)/g, '')
    .replace(/[!！?？]+/g, '')
    .trim();
  const snippet = cleaned.slice(0, 48) || '刚才发生的事';
  return {
    original: rawText,
    emotion_detected:
      '这段话里藏着憋住的委屈和期待落空，其实你是想被对方认真听见',
    gentle_draft: `我刚才心里其实有点着急和委屈（关于「${snippet}」），不是想指责你，只是希望我的感受能被认真看到。`,
    empathy_draft: `我知道你那边也许正忙或有压力，不过关于「${snippet}」我确实有点难受，等双方心稳一点时我们心平气和聊聊可以吗？`,
    valence,
    gentle_label: '推荐版本一 · 去刺留心意',
    empathy_label: '推荐版本二 · 共情软着陆',
    can_send_original_directly: false,
  };
}

interface BilateralCommunicationModalProps {
  visible: boolean;
  onClose: () => void;
  currentUserId: string;
  currentUserAvatarKey?: AvatarKey;
  currentUserAvatarUrl?: string | null;
  partnerName: string;
  partnerAvatarKey?: AvatarKey;
  partnerAvatarUrl?: string | null;
  messages: RealtimeMessage[];
  translateBilateral?: (content: string) => Promise<BilateralTranslation>;
  onSendMessage: (content: string, mode: 'recommended' | 'edited' | 'original') => Promise<void>;
}

export function BilateralCommunicationModal({
  visible,
  onClose,
  currentUserId,
  currentUserAvatarKey,
  currentUserAvatarUrl,
  partnerName,
  partnerAvatarKey,
  partnerAvatarUrl,
  messages,
  translateBilateral,
  onSendMessage,
}: BilateralCommunicationModalProps) {
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const keyboardPadding = manualKeyboardPadding(
    Platform.OS,
    keyboardMetrics.visible,
    keyboardMetrics.height,
  );
  const [draftInput, setDraftInput] = useState('');
  const [translating, setTranslating] = useState(false);
  const [sending, setSending] = useState(false);
  const [translation, setTranslation] = useState<BilateralTranslation | null>(null);
  const [editingDraft, setEditingDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<{
    scrollToEnd: (options?: { animated?: boolean }) => void;
  } | null>(null);

  const bilateralMessages = messages.filter(
    (item) =>
      !item.recalled_at &&
      item.metadata?.bilateral_kind !== 'invite' &&
      item.metadata?.bilateral_kind !== 'accept',
  );

  useEffect(() => {
    if (!visible) return;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: false });
    });
  }, [visible, bilateralMessages.length]);

  const handleRequestRelay = async () => {
    const trimmed = draftInput.trim();
    if (!trimmed || translating || sending) return;
    setTranslating(true);
    setError(null);
    setEditingDraft(null);
    try {
      const result = translateBilateral
        ? await translateBilateral(trimmed)
        : localFallbackTranslate(trimmed);
      setTranslation(result);
    } catch {
      setTranslation(localFallbackTranslate(trimmed));
    } finally {
      setTranslating(false);
    }
  };

  const handleConfirmSend = async (
    text: string,
    mode: 'recommended' | 'edited' | 'original',
  ) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSendMessage(trimmed, mode);
      setDraftInput('');
      setTranslation(null);
      setEditingDraft(null);
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    } catch {
      setError('这条话没有发出去，请稍后再试。');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View
        accessibilityLabel="双边沟通界面"
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top + 8, 20),
            paddingBottom: keyboardMetrics.visible
              ? keyboardPadding + 8
              : composerBottomPadding(insets.bottom),
          },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <MaMaiAvatar size={36} />
            <View style={styles.headerCopy}>
              <Text style={styles.title}>麦麦双边温和沟通</Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                麦麦做中立传话筒 · 帮你们把刺去掉、留住心意
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="结束双边沟通"
            onPress={onClose}
            style={({ pressed }) => [styles.endButton, pressed && styles.pressed]}
          >
            <Text style={styles.endButtonText}>结束双边沟通</Text>
          </Pressable>
        </View>

        <View style={styles.noticeBar}>
          <Ionicons name="shield-checkmark-outline" size={14} color={colors.amberBright} />
          <Text style={styles.noticeText}>
            发送前会由你亲自确认：按麦麦推荐、修改后发送，或坚持原话
          </Text>
        </View>

        <ScrollView
          ref={(node) => {
            scrollRef.current = node as unknown as {
              scrollToEnd: (options?: { animated?: boolean }) => void;
            } | null;
          }}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {bilateralMessages.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>麦麦已就位，双方都在这里</Text>
              <Text style={styles.emptyBody}>
                有委屈或气话先写进下方输入框，麦麦会先帮你温和整理，再由你决定怎么发给 {partnerName}
              </Text>
            </View>
          ) : (
            bilateralMessages.map((item) => {
              const mine = item.sender_id === currentUserId;
              const isRelayed = item.metadata?.bilateral_kind === 'relay';
              return (
                <View
                  key={item.id}
                  style={[styles.msgRow, mine && styles.msgRowMine]}
                >
                  {!mine ? (
                    <UserAvatar
                      avatarKey={partnerAvatarKey}
                      avatarUrl={partnerAvatarUrl}
                      size={34}
                    />
                  ) : null}
                  <View
                    style={[
                      styles.msgBubble,
                      mine ? styles.msgBubbleMine : styles.msgBubblePartner,
                    ]}
                  >
                    {isRelayed ? (
                      <Text style={styles.relayBadge}>麦麦传话</Text>
                    ) : null}
                    <Text style={styles.msgText}>
                      {item.content || '[附件消息]'}
                    </Text>
                  </View>
                  {mine ? (
                    <UserAvatar
                      avatarKey={currentUserAvatarKey}
                      avatarUrl={currentUserAvatarUrl}
                      size={34}
                    />
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>

        {translation ? (
          <View
            accessibilityLabel="麦麦传话确认卡"
            style={styles.confirmCard}
          >
            <View style={styles.confirmHeader}>
              <Text style={styles.confirmTitle}>麦麦帮你听见了底下的感受</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="取消传话确认"
                onPress={() => {
                  setTranslation(null);
                  setEditingDraft(null);
                }}
              >
                <Ionicons name="close" size={18} color={colors.inkSoft} />
              </Pressable>
            </View>
            <Text style={styles.emotionSummary}>{translation.emotion_detected}</Text>
            {translation.can_send_original_directly ? (
              <Text style={styles.warmHint}>
                这句话本身已经很温暖，可以直接发送原话，或选一版更细腻的表达
              </Text>
            ) : null}

            {editingDraft !== null ? (
              <View style={styles.editSection}>
                <TextInput
                  accessibilityLabel="编辑传话内容"
                  multiline
                  value={editingDraft}
                  onChangeText={setEditingDraft}
                  style={styles.editInput}
                />
                <View style={styles.confirmActionRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="返回推荐选项"
                    onPress={() => setEditingDraft(null)}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>返回选项</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="确认发送修改版"
                    disabled={sending || !editingDraft.trim()}
                    onPress={() => void handleConfirmSend(editingDraft, 'edited')}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnText}>确认发送修改版</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.draftOptionCard}>
                  <Text style={styles.draftOptionLabel}>
                    {translation.gentle_label ?? '推荐版本一 · 去刺留心意'}
                  </Text>
                  <Text style={styles.draftOptionText}>
                    {translation.gentle_draft}
                  </Text>
                  <View style={styles.draftBtnRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="按麦麦推荐发送"
                      disabled={sending}
                      onPress={() =>
                        void handleConfirmSend(translation.gentle_draft, 'recommended')
                      }
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.primaryBtnText}>按麦麦推荐发送</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="修改麦麦推荐"
                      onPress={() => setEditingDraft(translation.gentle_draft)}
                      style={styles.secondaryBtn}
                    >
                      <Text style={styles.secondaryBtnText}>修改后发送</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.draftOptionCard}>
                  <Text style={styles.draftOptionLabel}>
                    {translation.empathy_label ?? '推荐版本二 · 共情软着陆'}
                  </Text>
                  <Text style={styles.draftOptionText}>
                    {translation.empathy_draft}
                  </Text>
                  <View style={styles.draftBtnRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="发送推荐版本二"
                      disabled={sending}
                      onPress={() =>
                        void handleConfirmSend(translation.empathy_draft, 'recommended')
                      }
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.primaryBtnText}>按此版发送</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="修改版本二"
                      onPress={() => setEditingDraft(translation.empathy_draft)}
                      style={styles.secondaryBtn}
                    >
                      <Text style={styles.secondaryBtnText}>修改后发送</Text>
                    </Pressable>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="坚持发送原话"
                  disabled={sending}
                  onPress={() =>
                    void handleConfirmSend(translation.original, 'original')
                  }
                  style={styles.rawBtn}
                >
                  <Text style={styles.rawBtnText}>坚持发送原话</Text>
                </Pressable>
              </>
            )}
          </View>
        ) : null}

        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : null}

        <View style={styles.composerRow}>
          <TextInput
            accessibilityLabel="双边沟通输入框"
            multiline
            value={draftInput}
            onChangeText={setDraftInput}
            placeholder={`把气话或委屈先写在这里，麦麦帮温和转达给 ${partnerName}…`}
            placeholderTextColor="#7D7368"
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="请麦麦转达"
            disabled={!draftInput.trim() || translating || sending}
            onPress={() => void handleRequestRelay()}
            style={[
              styles.relayBtn,
              (!draftInput.trim() || translating || sending) && styles.disabledBtn,
            ]}
          >
            {translating ? (
              <ActivityIndicator size="small" color={colors.amberOn} />
            ) : (
              <Text style={styles.relayBtnText}>请麦麦转达</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.desk,
    paddingHorizontal: spacing.x4,
    gap: spacing.x3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    flex: 1,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  endButton: {
    paddingHorizontal: spacing.x3,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  endButtonText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  noticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  noticeText: {
    flex: 1,
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: spacing.x3,
    paddingVertical: spacing.x2,
  },
  emptyCard: {
    padding: spacing.x4,
    borderRadius: 18,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    gap: spacing.x2,
  },
  emptyTitle: {
    color: colors.amberBright,
    fontFamily: fonts.display,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
  },
  msgRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  msgRowMine: {
    justifyContent: 'flex-end',
  },
  msgBubble: {
    maxWidth: '75%',
    borderRadius: 16,
    paddingHorizontal: spacing.x3,
    paddingVertical: 9,
    gap: 4,
  },
  msgBubblePartner: {
    backgroundColor: colors.glassBubblePartner,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  msgBubbleMine: {
    backgroundColor: colors.glassBubbleMine,
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.36)',
  },
  relayBadge: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  msgText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },
  confirmCard: {
    padding: spacing.x3,
    borderRadius: 18,
    backgroundColor: colors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.38)',
    gap: spacing.x2,
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  confirmTitle: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  emotionSummary: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
  warmHint: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  draftOptionCard: {
    padding: spacing.x2,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    gap: 6,
  },
  draftOptionLabel: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  draftOptionText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  draftBtnRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  editSection: {
    gap: spacing.x2,
  },
  editInput: {
    minHeight: 72,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    paddingHorizontal: spacing.x3,
    paddingVertical: 8,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  confirmActionRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  primaryBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x2,
  },
  primaryBtnText: {
    color: colors.amberOn,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x3,
  },
  secondaryBtnText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  rawBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
    paddingHorizontal: spacing.x3,
  },
  rawBtnText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    textDecorationLine: 'underline',
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x2,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 96,
    borderRadius: 16,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: spacing.x3,
    paddingVertical: 10,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
  },
  relayBtn: {
    minHeight: 44,
    borderRadius: 16,
    backgroundColor: colors.amber,
    paddingHorizontal: spacing.x3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  relayBtnText: {
    color: colors.amberOn,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.78,
  },
});
