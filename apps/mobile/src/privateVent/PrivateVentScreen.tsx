import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PageHeader, Pill, PrimaryButton, Screen, SecondaryButton, sharedStyles } from '@/components/AppChrome';
import type {
  PrivateDraftKey,
  PrivateReflection,
  PrivateVentTransport,
} from '@/privateVent/types';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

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

const draftOptions: { key: PrivateDraftKey; label: string }[] = [
  { key: 'emotion_only', label: '只说心情' },
  { key: 'need_minimal', label: '说需要' },
  { key: 'original', label: '说完整' },
];

type AnalysisState = 'idle' | 'loading' | 'success' | 'error';

export function PrivateVentScreen({
  transport,
  initialReflection = null,
  onClearInitialReflection,
}: {
  transport: PrivateVentTransport;
  initialReflection?: PrivateReflection | null;
  onClearInitialReflection?: () => void;
}) {
  const {
    privateInput,
    setPrivateInput,
    transferDraft,
  } = usePrototype();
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
  const [selectedDraft, setSelectedDraft] = useState<PrivateDraftKey>('need_minimal');

  const submitPrivateVent = async () => {
    const text = privateInput.trim();
    if (!text) return;
    setAnalysisState('loading');
    setAnalysisError(null);
    try {
      const created = await transport.createReflection(text);
      setReflection(created);
      setDraftValues(created.drafts);
      setSelectedDraft('need_minimal');
      setAnalysisState('success');
    } catch {
      setAnalysisError('暂时无法整理这段感受，请检查网络后重试。');
      setAnalysisState('error');
    }
  };

  const clearPrivateReflection = () => {
    setReflection(null);
    setDraftValues(null);
    setAnalysisError(null);
    setAnalysisState('idle');
    setPrivateInput('');
    onClearInitialReflection?.();
  };

  const finishAndReturn = () => {
    if (!draftValues) return;
    const selectedText = draftValues[selectedDraft].trim();
    if (!selectedText) return;
    transferDraft(selectedText);
    router.replace('/conversation');
  };

  if (reflection) {
    return (
      <Screen>
        <PageHeader
          title="Private Vent"
          subtitle="只有你能看到这段整理"
          right={
            <Pressable accessibilityLabel="新建一次整理" onPress={clearPrivateReflection} style={styles.headerAction}>
              <Ionicons name="add" size={20} color={colors.lavenderDark} />
            </Pressable>
          }
        />

        <View style={styles.privateFlag}>
          <Ionicons name="lock-closed" size={16} color={colors.lavenderDark} />
          <Text style={styles.privateFlagText}>这是一段私密整理，没有通知 TA</Text>
        </View>

        <View style={styles.resultIntro}>
          <View style={styles.signal}>
            <View style={styles.signalRing}>
              <Ionicons name="leaf-outline" size={24} color={colors.lavenderDark} />
            </View>
          </View>
          <View style={styles.resultIntroCopy}>
            <Text style={styles.resultTitle}>先不急着说对或错</Text>
            <Text style={styles.resultBody}>把感受拆开看，往往更容易找到真正想表达的东西。</Text>
            <Text style={styles.interpretationNote}>
              这是私密解释，不是事实判定或诊断。
            </Text>
          </View>
        </View>

        <View style={styles.insightTrail}>
          {insights.map((insight, index) => (
            <View key={insight.key} style={styles.insightRow}>
              <View style={styles.insightRail}>
                <View style={styles.insightIcon}>
                  <Ionicons name={insight.icon} size={18} color={colors.lavenderDark} />
                </View>
                {index < insights.length - 1 ? <View style={styles.railLine} /> : null}
              </View>
              <View style={styles.insightCopy}>
                <Text style={styles.insightTitle}>{insight.title}</Text>
                <Text style={styles.insightText}>{reflection.analysis[insight.key]}</Text>
              </View>
            </View>
          ))}
        </View>

        {reflection.input_mode === 'audio' && reflection.transcript ? (
          <View style={styles.transcriptSection}>
            <Text style={styles.transcriptSectionTitle}>这次语音的私密转写</Text>
            <Text style={styles.transcriptSectionText}>{reflection.transcript}</Text>
          </View>
        ) : null}

        <View style={styles.draftSection}>
          <View style={styles.draftHeader}>
            <View>
              <Text style={styles.draftTitle}>选一段想让 TA 听见的</Text>
              <Text style={styles.draftSubtitle}>都可以继续修改，发送前不会离开这个页面。</Text>
            </View>
            <Ionicons name="create-outline" size={20} color={colors.lavenderDark} />
          </View>

          <View style={styles.draftTabs}>
            {draftOptions.map(({ key, label }) => (
              <Pill
                key={key}
                label={label}
                selected={selectedDraft === key}
                onPress={() => setSelectedDraft(key)}
              />
            ))}
          </View>

          <TextInput
            accessibilityLabel={`编辑表达草稿：${
              draftOptions.find((option) => option.key === selectedDraft)?.label ?? ''
            }`}
            multiline
            value={draftValues?.[selectedDraft] ?? ''}
            onChangeText={(value) =>
              setDraftValues((current) =>
                current ? { ...current, [selectedDraft]: value } : current,
              )
            }
            style={[sharedStyles.input, styles.draftInput]}
          />
        </View>

        <PrimaryButton
          label="放到对话里再决定"
          icon="arrow-forward"
          disabled={!draftValues?.[selectedDraft].trim()}
          onPress={finishAndReturn}
        />
        <SecondaryButton
          label="回到对话，什么都不发"
          icon="close-outline"
          onPress={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <PageHeader title="Private Vent" subtitle="先对自己诚实，再决定要不要分享" />

      <View style={styles.privateHero}>
        <View style={styles.privateHeroGlow} />
        <View style={styles.privateHeroIcon}>
          <Ionicons name="moon-outline" size={30} color={colors.lavenderDark} />
        </View>
        <Text style={styles.privateHeroTitle}>这里不用先考虑对方怎么想</Text>
        <Text style={styles.privateHeroBody}>写下你真正的感受。麦麦只会帮你看清它，不会替你发送。</Text>
      </View>

      <View style={styles.entryModeRow}>
        <Pill label="文字" icon="text-outline" selected />
        <Pill label="语音输入" icon="mic-outline" onPress={() => router.push('/private-vent/voice')} />
      </View>

      {analysisState === 'loading' ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.lavender} />
          <Text style={styles.loadingTitle}>正在听你把话说完</Text>
          <Text style={styles.loadingBody}>情绪 → 触发点 → 需要 → 想被怎样回应</Text>
        </View>
      ) : analysisState === 'error' ? (
        <View accessibilityRole="alert" style={styles.errorCard}>
          <Ionicons name="cloud-offline-outline" size={24} color={colors.danger} />
          <Text style={styles.errorTitle}>这次没有整理成功</Text>
          <Text style={styles.errorBody}>{analysisError}</Text>
          <SecondaryButton
            label="重新整理"
            icon="refresh-outline"
            onPress={() => void submitPrivateVent()}
          />
        </View>
      ) : (
        <>
          <TextInput
            accessibilityLabel="Private Vent 输入"
            multiline
            value={privateInput}
            onChangeText={setPrivateInput}
            placeholder="此刻，有什么事让你放不下？"
            placeholderTextColor="rgba(102,99,126,0.52)"
            style={[sharedStyles.input, styles.privateInput]}
          />
          <View style={styles.prompts}>
            {prompts.map((prompt) => (
              <Pressable key={prompt} onPress={() => setPrivateInput(prompt)} style={styles.prompt}>
                <Text style={styles.promptText}>{prompt}</Text>
              </Pressable>
            ))}
          </View>
          <PrimaryButton
            label="帮我理一理"
            icon="sparkles-outline"
            disabled={!privateInput.trim()}
            onPress={() => void submitPrivateVent()}
          />
        </>
      )}

      <View style={styles.privacyFootnote}>
        <Ionicons name="information-circle-outline" size={15} color={colors.inkSoft} />
        <Text style={styles.privacyText}>Private Vent 不参与关系状态监测，也不会自动成为共同聊天内容。</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerAction: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.74)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  privateHero: {
    minHeight: 240,
    borderRadius: 30,
    backgroundColor: 'rgba(239,237,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.x6,
    overflow: 'hidden',
    gap: spacing.x3,
  },
  privateHeroGlow: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(197,204,255,0.42)',
    top: -120,
    right: -70,
  },
  privateHeroIcon: {
    width: 68,
    height: 68,
    borderRadius: 25,
    backgroundColor: 'rgba(255,255,255,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-6deg' }],
  },
  privateHeroTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 21,
    lineHeight: 29,
    fontWeight: '700',
    textAlign: 'center',
  },
  privateHeroBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 290,
  },
  entryModeRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  privateInput: {
    minHeight: 170,
    textAlignVertical: 'top',
    paddingTop: spacing.x4,
    backgroundColor: 'rgba(255,255,255,0.78)',
    fontSize: 16,
    lineHeight: 25,
  },
  prompts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  prompt: {
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.57)',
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
    alignItems: 'flex-start',
    gap: spacing.x2,
    paddingHorizontal: spacing.x2,
  },
  privacyText: {
    flex: 1,
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
  },
  loadingCard: {
    minHeight: 190,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.72)',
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
    minHeight: 190,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.76)',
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
  privateFlag: {
    minHeight: 42,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(238,237,255,0.82)',
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    alignSelf: 'center',
  },
  privateFlagText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  resultIntro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x4,
  },
  signal: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(223,244,235,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signalRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(65,135,113,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultIntroCopy: {
    flex: 1,
    gap: 3,
  },
  resultTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '700',
  },
  resultBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  interpretationNote: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
    fontWeight: '600',
  },
  insightTrail: {
    gap: 0,
  },
  insightRow: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  insightRail: {
    width: 40,
    alignItems: 'center',
  },
  insightIcon: {
    width: 40,
    height: 40,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  railLine: {
    width: 1,
    flex: 1,
    minHeight: 22,
    backgroundColor: 'rgba(100,101,166,0.16)',
  },
  insightCopy: {
    flex: 1,
    paddingBottom: spacing.x4,
    gap: spacing.x1,
  },
  insightTitle: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '700',
  },
  insightText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
  },
  draftSection: {
    gap: spacing.x3,
    padding: spacing.x4,
    borderRadius: 26,
    backgroundColor: 'rgba(255,252,249,0.78)',
  },
  transcriptSection: {
    gap: spacing.x2,
    padding: spacing.x4,
    borderRadius: 22,
    backgroundColor: 'rgba(236,238,255,0.66)',
  },
  transcriptSectionTitle: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  transcriptSectionText: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 15,
    lineHeight: 24,
  },
  draftHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.x3,
  },
  draftTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
  },
  draftSubtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 2,
  },
  draftTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  draftInput: {
    minHeight: 126,
    textAlignVertical: 'top',
    backgroundColor: 'rgba(255,255,255,0.78)',
  },
});
