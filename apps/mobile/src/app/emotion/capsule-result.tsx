import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PageHeader,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '@/components/AppChrome';
import { CapsuleArtifact } from '@/components/Illustrations';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

export default function CapsuleResultScreen() {
  const {
    capsuleResult,
    capsuleSent,
    capsuleVoiceDurationMs,
    capsuleVoiceReady,
    sendCapsule,
  } = usePrototype();
  const insets = useSafeAreaInsets();
  const [sending, setSending] = useState(false);
  const [sentSnapshot, setSentSnapshot] = useState<{
    text: string;
    voiceSeconds: number;
  } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const canSend =
    capsuleVoiceReady &&
    capsuleVoiceDurationMs !== null &&
    capsuleVoiceDurationMs > 0 &&
    capsuleResult.trim().length > 0;
  const voiceSeconds =
    sentSnapshot?.voiceSeconds ??
    Math.max(1, Math.round((capsuleVoiceDurationMs ?? 1000) / 1000));
  const previewText = sentSnapshot?.text ?? capsuleResult.trim();
  const showVoiceTag =
    Boolean(sentSnapshot) || Boolean(capsuleVoiceReady && capsuleVoiceDurationMs);

  const submit = async () => {
    if (sending || !canSend) return;
    const snapshot = { text: capsuleResult.trim(), voiceSeconds };
    setSendError(null);
    setSending(true);
    try {
      setSentSnapshot(snapshot);
      await sendCapsule();
      if (typeof router.dismissAll === 'function') {
        router.dismissAll();
      }
      router.replace('/');
    } catch {
      setSentSnapshot(null);
      setSendError('胶囊没有发送成功，请检查网络后再试一次。');
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="情感胶囊预览" subtitle="这是 TA 收到时的样子，预览界面不可修改" />
      <CapsuleArtifact />
      <Text style={styles.resultTitle}>对方看到的胶囊预览</Text>

      <View style={styles.previewCard}>
        <View style={styles.previewHeader}>
          <View style={styles.badge}>
            <Ionicons name="sparkles" size={13} color={colors.lavenderDark} />
            <Text style={styles.badgeText}>情感胶囊</Text>
          </View>
          {showVoiceTag ? (
            <View style={styles.voiceTag}>
              <Ionicons name="mic-outline" size={13} color={colors.inkSoft} />
              <Text style={styles.voiceTagText}>源自 {voiceSeconds}″ 真实语音</Text>
            </View>
          ) : null}
        </View>

        <Text accessibilityLabel="情感胶囊结果" style={styles.resultText}>
          {previewText || '暂无胶囊内容'}
        </Text>
      </View>

      <Text style={styles.hint}>预览界面不可修改文字或语音；如需调整请返回上一步。</Text>

      {!canSend && !sentSnapshot ? (
        <Text accessibilityRole="alert" style={styles.error}>
          这枚胶囊没有有效语音来源，请返回重新录音并确认文字后再发送。
        </Text>
      ) : null}
      {sendError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {sendError}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <SecondaryButton
          label="返回修改"
          icon="arrow-back-outline"
          onPress={() => router.back()}
        />
        <PrimaryButton
          label={capsuleSent ? '已发送' : sending ? '正在发送…' : '发送给 TA'}
          icon="paper-plane-outline"
          disabled={!canSend || sending || capsuleSent}
          onPress={() => void submit()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x3,
  },
  resultTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  previewCard: {
    flex: 1,
    minHeight: 120,
    maxHeight: 220,
    borderRadius: radius.large,
    padding: spacing.x4,
    backgroundColor: 'rgba(255,252,249,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(111,116,216,0.16)',
    gap: spacing.x3,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.x3,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(236,240,255,0.95)',
  },
  badgeText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  voiceTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  voiceTagText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  resultText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 26,
  },
  hint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
});
