import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useRouter } from 'expo-router';
import { Clock3, LockKeyhole, MailOpen } from 'lucide-react-native';
import {
  BackButton,
  CapsuleArt,
  CapsuleAudioPlayer,
  GlassSurface,
  LocalDemoBanner,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../src/components';
import { useAuth, useCapsules } from '../../src/providers';
import { formatCapsuleScheduleLabel } from '../../src/state/capsule';
import { useThemeMode, useThemeTokens } from '../../src/theme';
import { detailTheme } from '../../src/theme/detailTheme';

export default function CapsuleResultScreen() {
  const { user, couple } = useAuth();
  return <CapsuleResultSession key={JSON.stringify([user?.id, couple?.id])} />;
}

function CapsuleResultSession() {
  const tokens = useThemeTokens();
  const mode = useThemeMode();
  const light = mode === 'light';
  const detail = detailTheme(mode);
  const { width, fontScale } = useWindowDimensions();
  const stackActions = width < 335 || fontScale > 1.35;
  const router = useRouter();
  const { tier, requestAccess } = useAuth();
  const { draft, sendDraft } = useCapsules();

  const [isUnsealedPreview, setIsUnsealedPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const flipScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!draft) {
      router.replace('/emotion/capsule' as never);
    }
  }, [draft, router]);

  if (!draft) {
    return null;
  }

  const toggleFlip = (nextOpen: boolean) => {
    Animated.timing(flipScale, {
      toValue: 0.08,
      duration: 140,
      useNativeDriver: true,
    }).start(() => {
      setIsUnsealedPreview(nextOpen);
      Animated.spring(flipScale, {
        toValue: 1,
        useNativeDriver: true,
        damping: 14,
        stiffness: 180,
      }).start();
    });
  };

  const handleSend = () => {
    if (sending) return;
    if (tier === 'guest') {
      requestAccess('capsule_send', '/emotion/capsule');
      return;
    }
    setSending(true);
    setSendError(null);
    void sendDraft(draft).then((created) => {
      setSending(false);
      if (created) {
        router.replace('/emotion/capsule' as never);
      } else {
        setSendError('寄出失败，请检查网络后重试，草稿还在。');
      }
    });
  };

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BackButton label="返回修改" onPress={() => router.back()} />

        <Text accessibilityRole="header" style={detail.pageTitle}>
          预览与试拆封
        </Text>
        <LocalDemoBanner subject="情感胶囊" />
        <View style={styles.infoRow}>
          <Clock3 size={16} color={tokens.textSecondary} />
          <Text style={[detail.description, styles.shrink]}>
            {draft.scheduleMode === 'scheduled' && draft.scheduledDeliverAt
              ? `定时寄出 · ${formatCapsuleScheduleLabel(draft.scheduledDeliverAt)}`
              : '立即寄出 · 拆封前对收件人严格脱敏'}
          </Text>
        </View>

        <Animated.View style={{ transform: [{ scaleX: flipScale }] }}>
          <GlassSurface
            level="L2"
            fillGradient={isUnsealedPreview ? detail.reading : detail.warm}
            contentStyle={styles.previewCard}
          >
            {!isUnsealedPreview ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="轻点试拆封"
                accessibilityHint="确认封存后的展示效果，发送前收件人不会看到任何内容"
                onPress={() => toggleFlip(true)}
                style={styles.sealedWrap}
              >
                {/* 中央 160dp 发光胶囊 + 呼吸（旧版预览形态），轻点试拆封保留 */}
                <CapsuleArt size={160} glowing />
                <Text style={detail.sectionTitle}>轻点试拆封</Text>
                <Text style={[styles.sealedSub, { color: tokens.textSecondary }, detail.description]}>
                  确认封存后的展示效果，{'\n'}发送前收件人不会看到任何内容
                </Text>
              </Pressable>
            ) : (
              <View style={styles.openWrap}>
                <View style={[styles.letterHead, !light && { borderBottomColor: tokens.l1Border }]}>
                  <MailOpen size={19} color={tokens.textAccent} />
                  <Text style={detail.sectionTitle}>{draft.content.trim() ? '信件正文' : '封存原声'}</Text>
                </View>
                {draft.content.trim().length > 0 ? (
                  <Text style={[styles.contentText, { color: tokens.textPrimary }]}>
                    {draft.content.trim()}
                  </Text>
                ) : null}
                {draft.audioUrl ? (
                  <CapsuleAudioPlayer
                    uri={draft.audioUrl}
                    durationSec={draft.audioDurationSec}
                    label="试听封存的原声"
                  />
                ) : null}
                {draft.transcript ? (
                  <View style={[styles.transcriptBox, { borderColor: tokens.l1Border }, detail.halo]}>
                    <Text style={[styles.transcriptHint, { color: tokens.textSecondary }]}>
                      {draft.transcript}
                    </Text>
                  </View>
                ) : null}
                <SecondaryButton
                  compact
                  label="重新合上"
                  style={styles.reseal}
                  onPress={() => toggleFlip(false)}
                />
              </View>
            )}
          </GlassSurface>
        </Animated.View>

        <View style={styles.privacyRow}>
          <LockKeyhole size={14} color={tokens.textSecondary} />
          <Text style={[styles.simNote, { color: tokens.textSecondary }, styles.meta]}>
            {tier === 'paired'
              ? '寄出后封存送达 TA，拆封前内容严格脱敏。'
              : '当前未配对，寄出后仅在本机模拟保存，不会同步给 TA。'}
          </Text>
        </View>
        {sendError ? (
          <Text accessibilityRole="alert" style={[styles.simNote, { color: tokens.danger }, styles.meta]}>
            {sendError}
          </Text>
        ) : null}

        <View style={[styles.actionRow, stackActions && styles.stacked]}>
          <SecondaryButton flex={!stackActions} label="返回修改" onPress={() => router.back()} />
          <PrimaryButton
            flex={!stackActions}
            label={sending ? '寄出中...' : tier === 'paired' ? '寄出胶囊' : '本机模拟寄出'}
            onPress={handleSend}
            disabled={sending}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: -8 },
  privacyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  meta: { flexShrink: 1, lineHeight: 18 },
  letterHead: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 12,
    borderBottomColor: 'rgba(123,88,61,0.14)', borderBottomWidth: 1,
  },
  reseal: { alignSelf: 'center', minWidth: 144, marginTop: 4 },
  stacked: { flexDirection: 'column' },
  scroll: {
    paddingHorizontal: 16, paddingTop: 14, paddingBottom: 40, gap: 16,
    width: '100%', maxWidth: 632, alignSelf: 'center',
  },
  previewCard: { padding: 22, gap: 16 },
  sealedWrap: { alignItems: 'center', paddingVertical: 16, gap: 12 },
  sealedSub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  openWrap: { gap: 14 },
  contentText: { fontSize: 15, lineHeight: 24 },
  transcriptBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  transcriptHint: { fontSize: 12, lineHeight: 18 },
  simNote: { fontSize: 12, textAlign: 'center' },
  actionRow: { flexDirection: 'row', gap: 12 },
});
