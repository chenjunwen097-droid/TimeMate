import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ChevronLeft, LockKeyhole, RefreshCw } from 'lucide-react-native';
import { GhostButton, IconButton, SecondaryButton } from '../components/Buttons';
import { AgentComposer, type ComposerVoiceResult } from '../components/composer';
import { chatGlass } from '../components/conversation/chatGlass';
import { PearlReflections } from '../components/PearlReflections';
import { getConfiguredAuthClient } from '../auth/authClient';
import { transcribeAudioUri } from '../media/transcribeClient';
import { useAuth } from '../providers/AuthProvider';
import { useThemeMode, useThemeTokens } from '../theme';
import { createSecureTokenStorage } from '../transport/secureTokenStorage';
import { MaMaiStructuredBlocks } from './MaMaiStructuredBlocks';
import {
  DEMO_PREVIEW_MESSAGES,
  decideMaMaiAction,
  pickIcebreakers,
} from './mamaiAccess';
import {
  createFetchMaMaiTransports,
  createMaMaiClient,
  createMaMaiHistoryAndRelayClient,
  type MaMaiClient,
} from './mamaiClient';
import { mergePartnerDraft, resolveMaMaiDraftDestination } from './partnerDraft';
import {
  appendAssistantDelta,
  appendUserMessage,
  clearStreamingAssistant,
  finalizeAssistantMessage,
  initialMaMaiConversation,
  startNewTopic,
  type MaMaiConversationItem,
  type MaMaiConversationState,
} from './mamaiConversation';

const MAMAI_AVATAR = require('../../assets/images/mamai-avatar.png');

export interface MaMaiChatContentProps {
  /** `page` = /mamai full page; `sheet` = content for the FE-07 host drawer shell. */
  variant?: 'page' | 'sheet';
  onClose?: () => void;
  onOpenPreferences?: () => void;
  /** Injectable client for tests / host wiring; defaults to fetch transports. */
  client?: MaMaiClient;
  /** Voice-to-text hook; defaults to backend cloud STT when not injected. */
  transcribeVoice?: (voice: ComposerVoiceResult) => Promise<string>;
  /**
   * Preview of the partner message this session is anchored to (long-press
   * 「跟麦麦聊这句」). Shown in the anchor bar only; the composer starts
   * empty so the user describes their own feelings.
   */
  anchorPreview?: string | null;
  /** Source partner message ID when opened from a chat bubble long-press (`#68`). */
  anchorMessageId?: string | null;
  /**
   * Draft-card tap: the card is a sentence for the partner, so the host
   * takes it to the partner chat composer (page host navigates, sheet
   * host closes the sheet and fills its own composer). Never auto-sends.
   */
  onUsePartnerDraft?: (text: string) => void;
}

function createDefaultClient(): MaMaiClient {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';
  const tokenStorage = createSecureTokenStorage();
  return createMaMaiClient(
    createFetchMaMaiTransports({
      baseUrl,
      getAccessToken: async () => (await tokenStorage.getTokens())?.accessToken ?? null,
    }),
  );
}

/**
 * Self-contained MaMai private-chat content (spec.md §2.3.9), shared by the
 * /mamai page and the MaMaiSheet drawer content slot. The FE-07 host shell
 * owns the 85%–90% drawer height and opaque background; in `sheet` variant
 * this content flex-fills the host slot (claiming its own 88% height here
 * would overflow the sheet and push the composer past its bottom edge).
 *
 * Safety Events stay inside this session only: a safety card is rendered
 * here and never notifies the partner, writes memory, or opens the conflict
 * overlay (ADR-0003). Keyboard handling is delegated to AgentComposer
 * (resize + keyboard-controller; no KeyboardAvoidingView / manual padding).
 */
export function MaMaiChatContent({
  variant = 'page',
  onClose,
  onOpenPreferences,
  client: injectedClient,
  transcribeVoice,
  anchorPreview = null,
  anchorMessageId = null,
  onUsePartnerDraft,
}: MaMaiChatContentProps) {
  const mode = useThemeMode();
  const light = mode === 'light';
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 380;
  // Dark secondary buttons leave 88 dp for the subtitle at 384 dp.
  const inlineWidth = light ? 348 : 384;
  const stackActions = width < inlineWidth || width / fontScale < inlineWidth;
  const tokens = useThemeTokens(mode);
  const { tier, requestAccess } = useAuth();

  const defaultClientRef = useRef<MaMaiClient | null>(null);
  if (!injectedClient && !defaultClientRef.current) {
    defaultClientRef.current = createDefaultClient();
  }
  const client = injectedClient ?? (defaultClientRef.current as MaMaiClient);

  const [conversation, setConversation] = useState<MaMaiConversationState>(initialMaMaiConversation);
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const topicGenRef = useRef(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [icebreakerGroup, setIcebreakerGroup] = useState(0);
  const [activeAnchorId, setActiveAnchorId] = useState<string | null>(anchorMessageId);
  const [activeAnchorPreview, setActiveAnchorPreview] = useState<string | null>(anchorPreview);
  const icebreakers = useMemo(() => pickIcebreakers(icebreakerGroup), [icebreakerGroup]);

  const isGuest = tier === 'guest';
  // Anchor the most recent messages and starters at the composer, including
  // after async history hydration. Don't force a jump when reading older turns.
  const latestFirst = light && !isGuest;
  const timeline = useMemo(
    () => latestFirst ? [...conversation.items].reverse() : conversation.items,
    [conversation.items, latestFirst],
  );

  // Hydrate persisted MaMai history on entry for signed-in users (`#70`).
  useEffect(() => {
    if (isGuest || injectedClient) {
      return;
    }
    const authClient = getConfiguredAuthClient();
    if (!authClient) {
      return;
    }
    const gen = topicGenRef.current;
    let cancelled = false;
    void createMaMaiHistoryAndRelayClient(authClient.apiClient)
      .listHistory()
      .then((history) => {
        if (cancelled || gen !== topicGenRef.current || history.length === 0) {
          return;
        }
        setConversation((prev) => {
          if (prev.items.length > 0) {
            return prev;
          }
          const items: MaMaiConversationItem[] = [];
          let prevTopic: string | null | undefined;
          history.forEach((entry, idx) => {
            const topic = entry.conversationId ?? null;
            if (prevTopic !== undefined && topic !== prevTopic) {
              items.push({
                kind: 'divider',
                id: `hist-divider-${idx}`,
                label: '开始新话题',
              });
            }
            prevTopic = topic;
            items.push(
              entry.role === 'user'
                ? {
                    kind: 'user' as const,
                    id: `hist-${idx}-${entry.createdAt}`,
                    text: entry.content,
                  }
                : {
                    kind: 'assistant' as const,
                    id: `hist-${idx}-${entry.createdAt}`,
                    text: entry.content,
                    streaming: false,
                    structuredBlocks: [],
                    safetyCard: entry.safetyCard,
                  },
            );
          });
          // Continue the most recent topic so displayed history and
          // model context stay the same conversation.
          const latestTopic =
            [...history].reverse().find((e) => e.conversationId)?.conversationId ?? null;
          return {
            ...prev,
            items,
            conversationId: latestTopic ?? prev.conversationId,
          };
        });
      })
      .catch(() => {
        // Non-fatal; user can still start chatting immediately.
      });
    return () => {
      cancelled = true;
    };
  }, [isGuest, injectedClient]);

  const gateIfGuest = useCallback(
    (action: 'send' | 'voice_transcribe' | 'open_preferences'): boolean => {
      const decision = decideMaMaiAction(tier, action);
      if (decision.kind === 'login_gate') {
        // Unified graceful interception card (global AccessGateModal).
        requestAccess(action === 'open_preferences' ? 'mamai_preferences' : 'mamai_chat', '/mamai');
        return true;
      }
      return false;
    },
    [requestAccess, tier],
  );

  const sendText = useCallback(
    async (rawText: string, source: 'text' | 'voice' = 'text') => {
      const text = rawText.trim();
      if (!text || sendingRef.current) {
        return;
      }
      if (gateIfGuest('send')) {
        return;
      }
      const gen = topicGenRef.current;
      sendingRef.current = true;
      setNotice(null);
      // A separately recorded voice turn does not consume the typed draft.
      if (source === 'text') setDraft('');
      setSending(true);
      setConversation((prev) => appendUserMessage(prev, text));
      try {
        const result = await client.sendMessage({
          text,
          conversationId: conversationRef.current.conversationId,
          anchorMessageId: activeAnchorId,
          onEvent: (event) => {
            if (gen !== topicGenRef.current) return;
            if (event.type === 'delta') {
              setConversation((prev) => appendAssistantDelta(prev, event.text));
            }
          },
        });
        if (gen !== topicGenRef.current) return;
        setConversation((prev) =>
          finalizeAssistantMessage(prev, {
            text: result.text,
            structuredBlocks: result.structuredBlocks,
            safetyCard: result.safetyCard,
            conversationId: result.conversationId,
          }),
        );
      } catch {
        if (gen !== topicGenRef.current) return;
        setConversation((prev) => clearStreamingAssistant(prev));
        setDraft((current) => mergePartnerDraft(current, text));
        setNotice('麦麦暂时没接上，检查网络后再发一次吧。');
      } finally {
        if (gen === topicGenRef.current) {
          sendingRef.current = false;
          setSending(false);
        }
      }
    },
    [activeAnchorId, client, gateIfGuest],
  );

  const handleTranscribeVoice = useCallback(
    async (voice: ComposerVoiceResult) => {
      if (gateIfGuest('voice_transcribe')) {
        return;
      }
      try {
        const transcript = transcribeVoice
          ? await transcribeVoice(voice)
          : await transcribeAudioUri(
              voice.uri,
              Math.max(1, Math.round(voice.durationMs / 1000)),
            );
        if (transcript.trim()) {
          await sendText(transcript, 'voice');
        }
      } catch {
        setNotice('这段语音没转成文字，再试一次吧。');
      }
    },
    [gateIfGuest, sendText, transcribeVoice],
  );

  const handleNewTopic = useCallback(() => {
    topicGenRef.current += 1;
    sendingRef.current = false;
    setSending(false);
    setNotice(null);
    setConversation((prev) => startNewTopic(prev));
    setIcebreakerGroup(0);
    // A new topic must not keep coaching around the old anchor.
    setActiveAnchorId(null);
    setActiveAnchorPreview(null);
  }, []);

  const handleOpenPreferences = useCallback(() => {
    if (gateIfGuest('open_preferences')) {
      return;
    }
    onOpenPreferences?.();
  }, [gateIfGuest, onOpenPreferences]);

  const handleDraftSelect = useCallback(
    (text: string) => {
      const destination = resolveMaMaiDraftDestination(tier, Boolean(onUsePartnerDraft));
      if (destination === 'partner_chat') {
        onUsePartnerDraft?.(text);
        return;
      }
      setNotice(
        destination === 'needs_pairing'
          ? '这句是说给 TA 的，完成配对后点它就能带到 TA 的聊天框。'
          : '这句暂时带不到 TA 的聊天框，先复制下来再发吧。',
      );
    },
    [onUsePartnerDraft, tier],
  );

  const renderItem = useCallback(
    ({ item }: { item: MaMaiConversationItem }) => {
      if (item.kind === 'divider') {
        return (
          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: tokens.l1Border }]} />
            <Text style={[styles.dividerLabel, { color: tokens.textSecondary }]}>{item.label}</Text>
            <View style={[styles.dividerLine, { backgroundColor: tokens.l1Border }]} />
          </View>
        );
      }
      if (item.kind === 'user') {
        return (
          <View
            style={[
              styles.userBubble,
              light
                ? [styles.lightBubble, styles.lightUserBubble, chatGlass.outgoing]
                : [styles.bubble, { backgroundColor: tokens.tabBarActiveBg }],
            ]}
          >
            <Text style={[light ? styles.lightText : styles.bubbleText, { color: tokens.textPrimary }]}>{item.text}</Text>
            {light && <PearlReflections radius={18} kind="bubble" seed={item.id} />}
          </View>
        );
      }
      return (
        <View
          style={[
            styles.assistantBubble,
            light
              ? [styles.lightBubble, chatGlass.pearl, styles.lightAssistantBubble]
              : [styles.bubble, { backgroundColor: tokens.surfaceL1Bg }],
          ]}
        >
          <Text selectable style={[light ? styles.lightText : styles.bubbleText, { color: tokens.textPrimary }]}>
            {item.text || (item.streaming ? '麦麦正在想…' : '')}
          </Text>
          {!light || item.structuredBlocks.length > 0 ? (
            <MaMaiStructuredBlocks
              blocks={item.structuredBlocks}
              onDraftSelect={handleDraftSelect}
              onIcebergSelect={(label) => void sendText(label)}
            />
          ) : null}
          {item.safetyCard ? (
            <View style={[styles.safetyCard, { borderColor: tokens.textAccent }]}>
              <Text style={[styles.safetyTitle, { color: tokens.textPrimary }]}>
                先照顾好你自己
              </Text>
              <Text style={[styles.safetyText, { color: tokens.textSecondary }]}>
                如果你正很难受，可以拨打希望24热线 400-161-9995，和真人聊聊。这张卡只会出现在这里，不会通知任何人。
              </Text>
            </View>
          ) : null}
          {light && <PearlReflections radius={18} kind="bubble" seed={item.id} />}
        </View>
      );
    },
    [handleDraftSelect, light, sendText, tokens],
  );

  const starters = conversation.showIcebreakers ? (
    <View style={[styles.icebreakerWrap, light && styles.lightStarters]}>
      {icebreakers.prompts.map((prompt) => (
        <Pressable
          key={prompt}
          accessibilityRole="button"
          accessibilityHint="填入输入框，确认后再发送"
          disabled={sending}
          onPress={() => setDraft((current) => mergePartnerDraft(current, prompt))}
          style={({ pressed }) => [
            styles.icebreaker,
            light ? [styles.lightStarter, chatGlass.pearl, pressed && chatGlass.warm] : { borderColor: tokens.l1Border },
          ]}
        >
          <Text style={[styles.icebreakerText, light && styles.lightStarterText, { color: tokens.textPrimary }]}>
            {prompt}
          </Text>
          {light && <PearlReflections radius={20} kind="bubble" seed={prompt} />}
        </Pressable>
      ))}
      <GhostButton
        compact
        label="换一组"
        icon={RefreshCw}
        style={light && styles.rotate}
        onPress={() => setIcebreakerGroup(icebreakers.nextGroupIndex)}
      />
    </View>
  ) : undefined;

  return (
    <View
      style={[
        styles.root,
        light && variant === 'page' && styles.readingColumn,
        variant === 'sheet'
          ? [styles.sheetRoot, { backgroundColor: tokens.overlayOpaqueBg }]
          : styles.pageRoot,
      ]}
    >
      <View style={[styles.header, light && styles.lightHeader, light && compact && styles.compactHeader]}>
        {variant === 'sheet' ? (
          <GhostButton
            compact
            label="收起"
            color={tokens.textSecondary}
            onPress={onClose}
          />
        ) : (
          <IconButton icon={ChevronLeft} label="返回" size={34} style={light && chatGlass.pearl} onPress={onClose} />
        )}
        <View style={styles.avatarWrap}>
          <Image source={MAMAI_AVATAR} style={styles.headerAvatar} resizeMode="contain" />
        </View>
        <View style={styles.headerTitles}>
          <Text style={[styles.headerTitle, light && styles.lightTitle, { color: tokens.textPrimary }]}>麦麦</Text>
          <View style={styles.privacy}>
            <Text style={[styles.headerSub, light && styles.lightSub, { color: tokens.textSecondary }]}>你的私密关系助手</Text>
            {light ? <LockKeyhole size={11} color={tokens.textAccent} strokeWidth={2} /> : null}
          </View>
        </View>
        <View style={[styles.actions, stackActions && styles.stackedActions]}>
          {light ? (
            [
              { label: '新话题', onPress: handleNewTopic },
              { label: '守护与偏好', onPress: handleOpenPreferences },
            ].map(({ label, onPress }) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityLabel={label}
                hitSlop={4}
                onPress={onPress}
                style={({ pressed }) => [
                  styles.action, compact && styles.compactAction, pressed ? chatGlass.warm : chatGlass.pearl,
                ]}
              >
                <Text style={[styles.actionText, { color: tokens.textPrimary }]}>{label}</Text>
                <PearlReflections radius={18} kind="control" />
              </Pressable>
            ))
          ) : (
            <>
              <SecondaryButton compact label="新话题" onPress={handleNewTopic} />
              <SecondaryButton compact label="守护与偏好" onPress={handleOpenPreferences} />
            </>
          )}
        </View>
      </View>

      {variant === 'sheet' && activeAnchorPreview ? (
        <View style={[styles.anchorBar, { borderColor: tokens.l1Border }]}>
          <Text
            numberOfLines={1}
            style={[styles.anchorText, { color: tokens.textSecondary }]}
          >
            围绕这句聊：{activeAnchorPreview}
          </Text>
        </View>
      ) : null}

      <FlatList
        style={styles.list}
        inverted={latestFirst}
        data={timeline}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={!light}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={[styles.listContent, light && styles.lightListContent]}
        ListHeaderComponent={
          latestFirst ? starters : isGuest ? (
            <View style={styles.demoWrap}>
              <Text style={[styles.demoLabel, { color: tokens.textAccent }]}>
                演示预览 · 登录后开启真实对话
              </Text>
              {DEMO_PREVIEW_MESSAGES.map((message, index) => (
                <View
                  key={index}
                  style={[
                    styles.bubble,
                    message.role === 'user' ? styles.userBubble : styles.assistantBubble,
                    mode === 'light' && (message.role === 'user' ? styles.lightUserBubble : styles.lightAssistantBubble),
                    {
                      backgroundColor:
                        message.role === 'user'
                          ? mode === 'light' ? '#FCECE7' : tokens.tabBarActiveBg
                          : mode === 'light' ? 'rgba(255,252,246,0.92)' : tokens.surfaceL1Bg,
                    },
                  ]}
                >
                  <Text style={[styles.bubbleText, { color: tokens.textPrimary }]}>
                    {message.text}
                  </Text>
                </View>
              ))}
            </View>
          ) : undefined
        }
        ListFooterComponent={latestFirst ? undefined : starters}
      />

      {notice ? (
        <Text style={[styles.notice, { color: tokens.textAccent }]}>{notice}</Text>
      ) : null}

      <AgentComposer
        chatAppearance
        value={draft}
        onChangeText={setDraft}
        onSendText={(text) => void sendText(text)}
        clearOnSend={false}
        onTranscribeVoice={(voice) => void handleTranscribeVoice(voice)}
        placeholder="和麦麦说点心里话…"
        disabled={sending}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  pageRoot: { flex: 1 },
  readingColumn: { width: '100%', maxWidth: 600, alignSelf: 'center' },
  // Fill the FE-07 MaMaiSheet content slot; host owns drawer height.
  sheetRoot: { flex: 1 },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  lightHeader: { paddingVertical: 12, gap: 7 },
  compactHeader: { paddingHorizontal: 12, gap: 6 },
  lightTitle: { fontSize: 16, lineHeight: 21 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lightSub: { fontSize: 10, lineHeight: 14, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 8 },
  stackedActions: { width: '100%', flexWrap: 'wrap', justifyContent: 'flex-end' },
  action: { justifyContent: 'center', minHeight: 37, paddingHorizontal: 12, borderRadius: 20 },
  compactAction: { paddingHorizontal: 8 },
  actionText: { fontSize: 13, lineHeight: 19, fontWeight: '700' },
  avatarWrap: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  headerAvatar: { width: 36, height: 36 },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#6FCB9A',
  },
  headerTitles: { flex: 1, gap: 1 },
  headerTitle: { fontSize: 15, fontWeight: '700' },
  headerSub: { fontSize: 11, flexShrink: 1 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  lightListContent: { paddingHorizontal: 14, paddingBottom: 8, paddingTop: 8 },
  demoWrap: { gap: 10, marginBottom: 6 },
  demoLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  bubble: {
    maxWidth: '82%',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.75)',
    shadowColor: '#A77A63',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.09,
    shadowRadius: 8,
    elevation: 1,
  },
  lightBubble: { borderRadius: 18, paddingHorizontal: 13 },
  lightUserBubble: { maxWidth: '82%', paddingVertical: 9, paddingHorizontal: 14 },
  lightAssistantBubble: { maxWidth: '82%', paddingVertical: 12, backgroundColor: 'rgba(255,250,242,0.92)' },
  lightText: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  userBubble: { alignSelf: 'flex-end' },
  assistantBubble: { alignSelf: 'flex-start' },
  bubbleText: { fontSize: 15, lineHeight: 24 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerLabel: { fontSize: 11 },
  icebreakerWrap: { gap: 8, marginTop: 6 },
  lightStarters: { gap: 6 },
  lightStarter: { minHeight: 42, paddingHorizontal: 14, paddingVertical: 9, justifyContent: 'center' },
  lightStarterText: { fontSize: 13, lineHeight: 20, fontWeight: '600' },
  rotate: { minHeight: 44 },
  icebreaker: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: 'rgba(255,252,246,0.72)', borderColor: 'rgba(255,255,255,0.75)' },
  icebreakerText: { fontSize: 13 },
  safetyCard: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6, marginTop: 10 },
  safetyTitle: { fontSize: 14, fontWeight: '700' },
  safetyText: { fontSize: 12, lineHeight: 17 },
  notice: { fontSize: 12, textAlign: 'center', paddingVertical: 6, paddingHorizontal: 16 },
  anchorBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  anchorText: { fontSize: 11, textAlign: 'center' },
});
