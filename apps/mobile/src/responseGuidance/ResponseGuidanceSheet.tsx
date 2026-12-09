import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { BottomSheet, PrimaryButton, SecondaryButton } from '@/components/AppChrome';
import type { RealtimeMessage } from '@/messages/transport';
import type {
  ResponseDraftCheck,
  ResponseGuidance,
  ResponseGuidanceKind,
  ResponseGuidanceTransport,
} from '@/responseGuidance/types';
import { fonts, radius, spacing, ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';
type CheckState = 'idle' | 'checking' | 'ready' | 'error';

const guidanceOptions: {
  key: ResponseGuidanceKind;
  title: string;
  summary: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
}[] = [
  {
    key: 'empathy',
    title: '先接住感受',
    summary: '让对方知道你听见了他的情绪，不急着解释。',
    icon: 'heart-outline',
    tint: '#FFE5EC',
  },
  {
    key: 'listening',
    title: '留一个继续说的空间',
    summary: '用开放式问题代替对隐藏想法的猜测。',
    icon: 'ear-outline',
    tint: '#E5E8FF',
  },
  {
    key: 'action',
    title: '一起定个小行动',
    summary: '把理解落到一个轻量、可选择的下一步。',
    icon: 'footsteps-outline',
    tint: '#DFF3EC',
  },
];

const checkLabels: {
  key: keyof ResponseDraftCheck;
  title: string;
}[] = [
  { key: 'emotion_acknowledged', title: '回应了情绪' },
  { key: 'facts_and_guesses_distinguished', title: '区分事实与猜测' },
  { key: 'clear_next_step', title: '包含清晰下一步' },
];

export function ResponseGuidanceSheet({
  visible,
  message,
  transport,
  draft,
  onDraftChange,
  onPutInComposer,
  onClose,
}: {
  visible: boolean;
  message: RealtimeMessage;
  transport: ResponseGuidanceTransport;
  draft: string;
  onDraftChange: (value: string) => void;
  onPutInComposer: () => void;
  onClose: () => void;
}) {
  const { colors: themeColors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const [guidance, setGuidance] = useState<ResponseGuidance | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<ResponseDraftCheck | null>(null);
  const [checkState, setCheckState] = useState<CheckState>('idle');
  const requestedMessageId = useRef<string | null>(null);

  const loadGuidance = useCallback(async () => {
    setLoadState('loading');
    setLoadError(null);
    try {
      const result = await transport.generate(message.id);
      setGuidance(result);
      setLoadState('ready');
    } catch {
      setLoadError('这次没有成功生成回应建议，可以重试。');
      setLoadState('error');
    }
  }, [message.id, transport]);

  useEffect(() => {
    if (!visible || requestedMessageId.current === message.id) return;
    requestedMessageId.current = message.id;
    void loadGuidance();
  }, [loadGuidance, message.id, visible]);

  const runCheck = async () => {
    const value = draft.trim();
    if (!value) return;
    setCheckState('checking');
    setCheckResult(null);
    try {
      setCheckResult(await transport.check(message.id, value));
      setCheckState('ready');
    } catch {
      setCheckState('error');
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <View style={styles.privateNotice}>
          <Ionicons name="lock-closed-outline" size={15} color={themeColors.lavenderDark} />
          <Text style={styles.privateNoticeText}>
            只有你能看到。不会通知对方，也不会自动发送。
          </Text>
        </View>

        <View style={styles.quote}>
          <Text numberOfLines={3} style={styles.quoteText}>
            “{message.content}”
          </Text>
        </View>

        {loadState === 'loading' || loadState === 'idle' ? (
          <View accessibilityLabel="正在生成回应建议" style={styles.loadingState}>
            <ActivityIndicator color={themeColors.lavender} />
            <Text style={styles.loadingText}>麦麦正在听你说的这句话…</Text>
          </View>
        ) : null}

        {loadState === 'error' ? (
          <View accessibilityRole="alert" style={styles.errorState}>
            <Ionicons name="cloud-offline-outline" size={23} color={themeColors.danger} />
            <Text style={styles.errorTitle}>回应建议暂时没有生成</Text>
            <Text style={styles.errorBody}>{loadError}</Text>
            <SecondaryButton
              label="重试生成"
              icon="refresh-outline"
              onPress={() => void loadGuidance()}
            />
          </View>
        ) : null}

        {loadState === 'ready' && guidance ? (
          <>
            <Text style={styles.sectionTitle}>先选一个方向</Text>
            {guidanceOptions.map((option) => (
              <Pressable
                key={option.key}
                accessibilityRole="button"
                accessibilityLabel={`选择${option.title}`}
                onPress={() => onDraftChange(guidance.guidance[option.key])}
                style={({ pressed }) => [
                  styles.option,
                  draft === guidance.guidance[option.key] && styles.optionSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.optionIcon, { backgroundColor: option.tint }]}>
                  <Ionicons
                    name={option.icon}
                    size={20}
                    color={themeColors.lavenderDark}
                  />
                </View>
                <View style={styles.optionCopy}>
                  <Text style={styles.optionTitle}>{option.title}</Text>
                  <Text style={styles.optionSummary}>{option.summary}</Text>
                  <Text style={styles.optionDraft}>
                    {guidance.guidance[option.key]}
                  </Text>
                </View>
              </Pressable>
            ))}

            <View style={styles.contextPanel}>
              <Text style={styles.contextLabel}>消息里能观察到</Text>
              {guidance.context.observations.map((item) => (
                <Text key={item} style={styles.contextText}>
                  · {item}
                </Text>
              ))}
              <Text style={styles.contextLabel}>还需要确认</Text>
              {guidance.context.guesses.map((item) => (
                <Text key={item} style={styles.contextText}>
                  · {item}
                </Text>
              ))}
            </View>

            <Text style={styles.sectionTitle}>改成你的语气</Text>
            <TextInput
              accessibilityLabel="回应建议草稿"
              multiline
              value={draft}
              onChangeText={(value) => {
                onDraftChange(value);
                setCheckResult(null);
                setCheckState('idle');
              }}
              placeholder="选择一条建议，或写下你自己的回应…"
              placeholderTextColor={themeColors.inkSoft}
              style={styles.draftInput}
            />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="私密检查草稿"
              disabled={!draft.trim() || checkState === 'checking'}
              onPress={() => void runCheck()}
              style={({ pressed }) => [
                styles.checkButton,
                (!draft.trim() || checkState === 'checking') &&
                  styles.checkButtonDisabled,
                pressed && styles.pressed,
              ]}
            >
              {checkState === 'checking' ? (
                <ActivityIndicator size="small" color={themeColors.lavenderDark} />
              ) : (
                <Ionicons
                  name="shield-checkmark-outline"
                  size={18}
                  color={themeColors.lavenderDark}
                />
              )}
              <Text style={styles.checkButtonText}>
                {checkState === 'checking' ? '正在私密检查' : '私密检查草稿'}
              </Text>
            </Pressable>

            {checkState === 'error' ? (
              <Text accessibilityRole="alert" style={styles.inlineError}>
                检查暂时没有完成，可以再试一次。
              </Text>
            ) : null}

            {checkResult ? (
              <View style={styles.checkPanel}>
                {checkLabels.map((item) => (
                  <View key={item.key} style={styles.checkRow}>
                    <Ionicons
                      name={
                        checkResult[item.key]
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={17}
                      color={
                        checkResult[item.key]
                          ? themeColors.mintDark
                          : themeColors.inkSoft
                      }
                    />
                    <Text
                      style={[
                        styles.checkText,
                        checkResult[item.key] && styles.checkTextPassed,
                      ]}
                    >
                      {item.title}
                    </Text>
                  </View>
                ))}
                <Text style={styles.checkFootnote}>
                  检查只帮助你观察表达，不评价关系，也不会替换你的判断。
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              label="放到消息输入框"
              icon="arrow-forward"
              disabled={!draft.trim()}
              onPress={onPutInComposer}
            />
            <Text style={styles.footnote}>
              放进去仍然只是草稿。只有你回到对话并点击发送，才会创建普通消息。
            </Text>
          </>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}

function createStyles(themeColors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
  scroll: {
    maxHeight: 680,
  },
  content: {
    gap: spacing.x3,
    paddingBottom: spacing.x2,
  },
  privateNotice: {
    minHeight: 38,
    borderRadius: radius.pill,
    backgroundColor: themeColors.lavenderPale,
    paddingHorizontal: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  privateNoticeText: {
    flex: 1,
    color: themeColors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '600',
  },
  quote: {
    borderRadius: radius.medium,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    padding: spacing.x4,
  },
  quoteText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
  },
  loadingState: {
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  loadingText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  errorState: {
    minHeight: 170,
    borderRadius: radius.large,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.x4,
    gap: spacing.x3,
  },
  errorTitle: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
  },
  errorBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    textAlign: 'center',
  },
  sectionTitle: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    marginTop: spacing.x1,
  },
  option: {
    minHeight: 98,
    borderRadius: radius.medium,
    padding: spacing.x3,
    flexDirection: 'row',
    gap: spacing.x3,
    borderWidth: 1,
    borderColor: themeColors.line,
    backgroundColor: themeColors.glassSurface,
  },
  optionSelected: {
    borderColor: isDark ? 'rgba(143,151,232,0.52)' : 'rgba(111,116,216,0.42)',
    backgroundColor: themeColors.lavenderPale,
  },
  optionIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: {
    flex: 1,
    gap: 3,
  },
  optionTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  optionSummary: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 15,
  },
  optionDraft: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
  },
  contextPanel: {
    borderRadius: radius.medium,
    backgroundColor: themeColors.glassWarmSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    padding: spacing.x3,
    gap: 3,
  },
  contextLabel: {
    color: themeColors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
    fontWeight: '700',
    marginTop: spacing.x1,
  },
  contextText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
  },
  draftInput: {
    minHeight: 116,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: themeColors.line,
    backgroundColor: themeColors.surfaceRaised,
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
    paddingHorizontal: spacing.x3,
    paddingVertical: spacing.x3,
    textAlignVertical: 'top',
  },
  checkButton: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: isDark ? 'rgba(126,184,158,0.18)' : 'rgba(223,244,235,0.7)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  checkButtonDisabled: {
    opacity: 0.45,
  },
  checkButtonText: {
    color: themeColors.mintDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  inlineError: {
    color: themeColors.danger,
    fontFamily: fonts.body,
    fontSize: 10,
    textAlign: 'center',
  },
  checkPanel: {
    borderRadius: radius.medium,
    padding: spacing.x3,
    backgroundColor: isDark ? 'rgba(126,184,158,0.14)' : 'rgba(223,244,235,0.58)',
    gap: spacing.x2,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  checkText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  checkTextPassed: {
    color: themeColors.mintDark,
  },
  checkFootnote: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
    lineHeight: 14,
  },
  footnote: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
    lineHeight: 15,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.74,
  },
  });
}
