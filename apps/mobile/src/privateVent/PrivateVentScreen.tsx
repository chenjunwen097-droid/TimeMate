import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PageHeader,
  Pill,
  PrimaryButton,
  Screen,
  SecondaryButton,
  useSharedStyles,
} from '@/components/AppChrome';
import { manualKeyboardPadding, useKeyboardMetrics } from '@/components/keyboardOverlap';
import { GlassCard } from '@/components/ui/GlassCard';
import type { RealtimeMessage } from '@/messages/transport';
import type {
  PrivateDraftKey,
  PrivateReflection,
  PrivateVentTransport,
} from '@/privateVent/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import { fonts, radius, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

const prompts = [
  '其实我今天有点失落',
  '我不知道该怎么开口',
  '我想被理解，但不想争吵',
];

const insights: {
  key: keyof PrivateReflection['analysis'];
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'surface_emotion', title: '表层情绪', icon: 'water-outline' },
  { key: 'triggering_event', title: '触发事件', icon: 'flash-outline' },
  { key: 'possible_need', title: '可能的需要', icon: 'heart-outline' },
  { key: 'desired_response', title: '期望的回应', icon: 'chatbubble-ellipses-outline' },
];

type OutboundDraftKey = Exclude<PrivateDraftKey, 'original'>;

const draftOptions: { key: OutboundDraftKey; label: string; hint: string }[] = [
  { key: 'emotion_only', label: '只说心情', hint: '先让对方听见感受' },
  { key: 'need_minimal', label: '说需要', hint: '温和讲清此刻期待' },
];

type AnalysisState = 'idle' | 'loading' | 'success' | 'error';

export function PrivateVentScreen({
  transport,
  initialReflection = null,
  onClearInitialReflection,
  quotedMessage = null,
  onPutInComposer,
  onClose,
}: {
  transport: PrivateVentTransport;
  initialReflection?: PrivateReflection | null;
  onClearInitialReflection?: () => void;
  quotedMessage?: RealtimeMessage | null;
  onPutInComposer?: (text: string) => void;
  onClose?: () => void;
}) {
  const { isDark, colors: themeColors } = useTheme();
  const dynamicShared = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const { privateInput, setPrivateInput, transferDraft } = usePrototype();
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const keyboardPadding = manualKeyboardPadding(
    Platform.OS,
    keyboardMetrics.visible,
    keyboardMetrics.height,
  );
  const [analysisState, setAnalysisState] = useState<AnalysisState>(
    initialReflection ? 'success' : 'idle',
  );
  const [reflection, setReflection] = useState<PrivateReflection | null>(
    initialReflection,
  );
  const [draftValues, setDraftValues] = useState<PrivateReflection['drafts'] | null>(
    initialReflection?.drafts ?? null,
  );
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [focusedDraft, setFocusedDraft] = useState<OutboundDraftKey | null>(null);

  const quotedPreview = quotedMessage
    ? quotedMessage.recalled_at
      ? '这条消息已撤回'
      : quotedMessage.message_type === 'capsule'
        ? '[情感胶囊]'
        : quotedMessage.message_type === 'voice'
          ? Number(quotedMessage.metadata?.duration_ms ?? 0) > 0
            ? `语音 ${Math.max(1, Math.round(Number(quotedMessage.metadata?.duration_ms ?? 0) / 1000))}″`
            : '[语音消息]'
          : quotedMessage.content.trim() || '[附件消息]'
    : null;

  const submitPrivateVent = async () => {
    const text = privateInput.trim();
    if (!text) return;
    setAnalysisState('loading');
    setAnalysisError(null);
    try {
      const requestText = quotedPreview
        ? `伴侣刚才说：「${quotedPreview}」\n我此刻真实的想法：${text}`
        : text;
      const created = await transport.createReflection(requestText);
      setReflection(created);
      setDraftValues(created.drafts);
      setFocusedDraft(null);
      setAnalysisState('success');
    } catch {
      setAnalysisError('暂时无法整理这段感受，请检查网络后重试');
      setAnalysisState('error');
    }
  };

  const clearPrivateReflection = () => {
    setReflection(null);
    setDraftValues(null);
    setAnalysisError(null);
    setFocusedDraft(null);
    setAnalysisState('idle');
    setPrivateInput('');
    onClearInitialReflection?.();
  };

  const pickDraftAndReturn = (key: OutboundDraftKey) => {
    if (!draftValues) return;
    const selectedText = draftValues[key].trim();
    if (!selectedText) return;
    if (onPutInComposer) {
      onPutInComposer(selectedText);
      return;
    }
    transferDraft(selectedText);
    router.replace('/conversation');
  };

  const handleLeave = () => {
    if (onClose) {
      onClose();
      return;
    }
    router.back();
  };

  const compactForKeyboard = keyboardMetrics.visible;

  if (reflection) {
    const visibleOptions =
      compactForKeyboard && focusedDraft
        ? draftOptions.filter((option) => option.key === focusedDraft)
        : draftOptions;

    return (
      <Screen scroll={false} padded={false} bottomInset={false} silkBackdrop>
        <KeyboardAvoidingView
          style={[
            styles.flex,
            styles.screen,
            {
              paddingHorizontal: spacing.x5,
              paddingTop: spacing.x3,
              paddingBottom: compactForKeyboard
                ? Math.max(keyboardPadding + 8, 12)
                : Math.max(insets.bottom + 12, 16),
            },
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <PageHeader
            title="请麦麦帮我回应"
            subtitle={'即时转译 · 不保留私密存档\n选中后再填入聊天'}
            onBack={handleLeave}
            right={
              <Pressable
                accessibilityLabel="新建一次整理"
                onPress={clearPrivateReflection}
                style={styles.headerAction}
              >
                <Ionicons name="refresh-outline" size={19} color={themeColors.amberAccentText} />
              </Pressable>
            }
          />

          {!compactForKeyboard ? (
            <>
              {quotedPreview ? (
                <View style={styles.quotedBar}>
                  <Ionicons
                    name="chatbox-ellipses-outline"
                    size={14}
                    color={themeColors.amberAccentText}
                  />
                  <Text numberOfLines={2} style={styles.quotedBarText}>
                    回应这句：{quotedPreview}
                  </Text>
                </View>
              ) : null}

              <View style={styles.insightGrid}>
                {insights.map((insight) => (
                  <View key={insight.key} style={styles.insightRow}>
                    <View style={styles.insightHead}>
                      <Ionicons name={insight.icon} size={13} color={themeColors.amberAccentText} />
                      <Text style={styles.insightTitle}>{insight.title}</Text>
                    </View>
                    <Text numberOfLines={2} style={styles.insightText}>
                      {reflection.analysis[insight.key]}
                    </Text>
                  </View>
                ))}
              </View>

              {reflection.input_mode === 'audio' && reflection.transcript ? (
                <View style={styles.transcriptSection}>
                  <Text style={styles.transcriptSectionTitle}>这次语音的私密转写</Text>
                  <Text numberOfLines={1} style={styles.transcriptSectionText}>
                    {reflection.transcript}
                  </Text>
                </View>
              ) : null}

              <Text style={styles.interpretationNote}>
                这是私密解释，不是事实判定或诊断
              </Text>
            </>
          ) : null}

          <View style={styles.draftStack}>
            {visibleOptions.map((option) => {
              const currentText = draftValues?.[option.key] ?? '';
              return (
                <GlassCard key={option.key} variant="secondary" style={styles.draftCard}>
                  <View style={styles.draftCardHead}>
                    <View style={styles.draftLabelWrap}>
                      <View style={styles.draftBadge}>
                        <Text style={styles.draftBadgeText}>{option.label}</Text>
                      </View>
                      <Text numberOfLines={1} style={styles.draftHint}>
                        {option.hint}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`选择并填入：${option.label}`}
                      disabled={!currentText.trim()}
                      onPress={() => pickDraftAndReturn(option.key)}
                      style={({ pressed }) => [
                        styles.pickBtn,
                        !currentText.trim() && styles.pickBtnDisabled,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.pickBtnText}>选这句填入</Text>
                      <Ionicons name="arrow-forward" size={13} color={themeColors.amberOn} />
                    </Pressable>
                  </View>

                  <TextInput
                    accessibilityLabel={`编辑表达草稿：${option.label}`}
                    multiline
                    value={currentText}
                    onFocus={() => setFocusedDraft(option.key)}
                    onBlur={() =>
                      setFocusedDraft((prev) => (prev === option.key ? null : prev))
                    }
                    onChangeText={(value) =>
                      setDraftValues((current) =>
                        current ? { ...current, [option.key]: value } : current,
                      )
                    }
                    placeholder="可以在这里直接修改表达…"
                    placeholderTextColor={themeColors.inkSoft}
                    style={[
                      styles.draftInput,
                      compactForKeyboard && styles.draftInputExpanded,
                    ]}
                  />
                </GlassCard>
              );
            })}
          </View>

          {!compactForKeyboard ? (
            <SecondaryButton
              label="回到对话，什么都不发"
              icon="close-outline"
              onPress={handleLeave}
            />
          ) : null}
        </KeyboardAvoidingView>
      </Screen>
    );
  }

  return (
    <Screen scroll={false} padded={false} bottomInset={false}>
      <KeyboardAvoidingView
        style={[
          styles.flex,
          styles.screen,
          {
            paddingHorizontal: spacing.x5,
            paddingTop: spacing.x3,
            paddingBottom: compactForKeyboard
              ? Math.max(keyboardPadding + 8, 12)
              : Math.max(insets.bottom + 12, 16),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <PageHeader
          title="请麦麦帮我回应"
          subtitle={'先对自己诚实\n再换成温和好开口的说法'}
          onBack={handleLeave}
        />

        {quotedPreview && !compactForKeyboard ? (
          <View style={styles.quotedBar}>
            <Ionicons
              name="chatbox-ellipses-outline"
              size={14}
              color={themeColors.amberAccentText}
            />
            <Text numberOfLines={2} style={styles.quotedBarText}>
              针对 TA 的这句：{quotedPreview}
            </Text>
          </View>
        ) : null}

        {!compactForKeyboard ? (
          <GlassCard variant="secondary" style={styles.privateHero}>
            <View style={styles.privateHeroIcon}>
              <Ionicons name="moon-outline" size={20} color={themeColors.amberAccentText} />
            </View>
            <View style={styles.privateHeroCopy}>
              <Text style={styles.privateHeroTitle}>这里不用先考虑对方怎么想</Text>
              <Text style={styles.privateHeroBody}>
                {'写下此刻的委屈或想法\n帮你转成 2 句不带刺的表达，不会通知 TA'}
              </Text>
            </View>
          </GlassCard>
        ) : null}

        {!onClose ? (
          <View style={styles.entryModeRow}>
            <Pill label="文字回应" icon="text-outline" selected />
            <Pill
              label="语音说说"
              icon="mic-outline"
              onPress={() => router.push('/private-vent/voice')}
            />
          </View>
        ) : null}

        {analysisState === 'loading' ? (
          <GlassCard variant="secondary" style={styles.loadingCard}>
            <ActivityIndicator color={themeColors.amber} />
            <Text style={styles.loadingTitle}>正在听你把话说完</Text>
            <Text style={styles.loadingBody}>梳理感受 → 看清期待 → 生成温和回应</Text>
          </GlassCard>
        ) : analysisState === 'error' ? (
          <GlassCard variant="secondary" style={styles.errorCard}>
            <Ionicons name="cloud-offline-outline" size={24} color={themeColors.danger} />
            <Text style={styles.errorTitle}>这次没有整理成功</Text>
            <Text style={styles.errorBody}>{analysisError}</Text>
            <SecondaryButton
              label="重新整理"
              icon="refresh-outline"
              onPress={() => void submitPrivateVent()}
            />
          </GlassCard>
        ) : (
          <View style={styles.composerArea}>
            <TextInput
              accessibilityLabel="Private Vent 输入"
              multiline
              value={privateInput}
              onChangeText={setPrivateInput}
              placeholder="此刻，你最想对 TA 表达什么感受？"
              placeholderTextColor={themeColors.inkSoft}
              style={[dynamicShared.input, styles.privateInput]}
            />
            {!compactForKeyboard ? (
              <View style={styles.prompts}>
                {prompts.map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => setPrivateInput(prompt)}
                    style={({ pressed }) => [styles.prompt, pressed && styles.pressed]}
                  >
                    <Text style={styles.promptText}>{prompt}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <PrimaryButton
              label="帮我理一理"
              icon="sparkles-outline"
              disabled={!privateInput.trim()}
              onPress={() => void submitPrivateVent()}
            />
          </View>
        )}

        {!compactForKeyboard ? (
          <View style={styles.privacyFootnote}>
            <Ionicons name="lock-closed-outline" size={14} color={themeColors.inkSoft} />
            <Text style={styles.privacyText}>
              不保留私密存档，也不参与关系状态监测，不会自动发给伴侣
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  flex: {
    flex: 1,
  },
  screen: {
    gap: spacing.x2,
    justifyContent: 'space-between',
  },
  headerAction: {
    width: 40,
    height: 40,
    borderRadius: radius.medium,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quotedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: 8,
    borderRadius: radius.medium,
    backgroundColor: colors.glassWarmSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  quotedBarText: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
  privateHero: {
    borderRadius: radius.large,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    padding: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  privateHeroIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.small,
    backgroundColor: colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privateHeroCopy: {
    flex: 1,
    gap: 2,
  },
  privateHeroTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  privateHeroBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
  entryModeRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  composerArea: {
    flex: 1,
    gap: spacing.x2,
  },
  privateInput: {
    flex: 1,
    minHeight: 108,
    textAlignVertical: 'top',
    paddingTop: spacing.x3,
    backgroundColor: colors.glassSurface,
    fontSize: 15,
    lineHeight: 22,
  },
  prompts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  prompt: {
    minHeight: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    justifyContent: 'center',
    paddingHorizontal: spacing.x3,
  },
  promptText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  privacyFootnote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x1,
  },
  privacyText: {
    flex: 1,
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  loadingCard: {
    flex: 1,
    minHeight: 180,
    borderRadius: radius.large,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  loadingTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
  },
  loadingBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  errorCard: {
    flex: 1,
    minHeight: 180,
    borderRadius: radius.large,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: 'rgba(224, 122, 122, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.x5,
    gap: spacing.x3,
  },
  errorTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
  },
  errorBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    textAlign: 'center',
  },
  insightGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  insightRow: {
    width: '48.5%',
    paddingHorizontal: spacing.x2,
    paddingVertical: 7,
    borderRadius: radius.small,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    gap: 2,
  },
  insightHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  insightTitle: {
    color: colors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  insightText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
  },
  transcriptSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    paddingVertical: 6,
    borderRadius: radius.small,
    backgroundColor: colors.amberSoft,
  },
  transcriptSectionTitle: {
    color: colors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  transcriptSectionText: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  interpretationNote: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
    textAlign: 'center',
  },
  draftStack: {
    flex: 1,
    gap: spacing.x3,
    justifyContent: 'space-between',
  },
  draftCard: {
    flex: 1,
    borderRadius: radius.medium,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    borderTopColor: colors.glassHighlight,
    padding: spacing.x3,
    gap: 8,
  },
  draftCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  draftLabelWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  draftBadge: {
    borderRadius: 8,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  draftBadgeText: {
    color: colors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  draftHint: {
    flex: 1,
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 10,
    backgroundColor: colors.amber,
    paddingHorizontal: 10,
    minHeight: 30,
  },
  pickBtnDisabled: {
    opacity: 0.45,
  },
  pickBtnText: {
    color: colors.amberOn,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  draftInput: {
    flex: 1,
    minHeight: 72,
    textAlignVertical: 'top',
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.small,
    backgroundColor: isDark ? 'rgba(24, 20, 17, 0.56)' : 'rgba(255, 250, 244, 0.72)',
    borderWidth: 1,
    borderColor: colors.line,
  },
  draftInputExpanded: {
    minHeight: 118,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
});
