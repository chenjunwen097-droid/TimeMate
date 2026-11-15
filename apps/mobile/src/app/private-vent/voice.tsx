import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader, PrimaryButton, Screen, SecondaryButton } from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

type VoiceState = 'intro' | 'recording' | 'uploading' | 'transcribing' | 'error' | 'ready';

const transcript =
  '今天你回消息有点慢，我一开始告诉自己没关系，后来还是忍不住乱想。我其实不是生气，只是想知道你大概什么时候方便。';

export default function PrivateVentVoiceScreen() {
  const [state, setState] = useState<VoiceState>('intro');
  const { setPrivateInput } = usePrototype();

  useEffect(() => {
    if (state !== 'uploading' && state !== 'transcribing') return;
    const timer = setTimeout(() => {
      setState((current) => (current === 'uploading' ? 'transcribing' : 'ready'));
    }, 900);
    return () => clearTimeout(timer);
  }, [state]);

  const continueToAnalysis = () => {
    setPrivateInput(transcript);
    router.replace('/private-vent');
  };

  return (
    <Screen>
      <PageHeader title="语音输入" subtitle="让停顿和叹气也留在你的语气里" />

      <View style={styles.recordingStage}>
        <View style={styles.ambientOne} />
        <View style={styles.ambientTwo} />
        {state === 'intro' ? (
          <>
            <View style={styles.micOrb}>
              <Ionicons name="mic-outline" size={34} color={colors.lavenderDark} />
            </View>
            <Text style={styles.stageTitle}>准备好时，再按住开始</Text>
            <Text style={styles.stageBody}>录音只用于生成这次的私密转写，不会保存为素材。</Text>
            <PrimaryButton label="模拟开始录音" icon="mic-outline" onPress={() => setState('recording')} />
          </>
        ) : null}

        {state === 'recording' ? (
          <>
            <Text style={styles.recordTime}>00:18</Text>
            <View style={styles.waveform}>
              {[20, 31, 47, 28, 54, 39, 61, 35, 24, 43, 58, 32, 21, 49, 29, 38].map((height, index) => (
                <View key={`${height}-${index}`} style={[styles.waveBar, { height }]} />
              ))}
            </View>
            <Text style={styles.stageTitle}>正在听你说</Text>
            <View style={styles.recordActions}>
              <SecondaryButton label="取消" icon="close-outline" onPress={() => setState('intro')} />
              <PrimaryButton label="说完了" icon="stop" onPress={() => setState('uploading')} />
            </View>
          </>
        ) : null}

        {state === 'uploading' || state === 'transcribing' ? (
          <>
            <View style={styles.loadingOrb}>
              <ActivityIndicator color={colors.lavenderDark} />
            </View>
            <Text style={styles.stageTitle}>
              {state === 'uploading' ? '正在接收这段语音' : '正在转成文字'}
            </Text>
            <Text style={styles.stageBody}>转写完成后，原始录音会被删除。</Text>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: state === 'uploading' ? '46%' : '82%' }]} />
            </View>
          </>
        ) : null}

        {state === 'error' ? (
          <>
            <View style={styles.errorOrb}>
              <Ionicons name="cloud-offline-outline" size={30} color={colors.danger} />
            </View>
            <Text style={styles.stageTitle}>这段语音没有成功转写</Text>
            <Text style={styles.stageBody}>可以重新试一次，已经输入的文字不会被清空。</Text>
            <PrimaryButton label="重新上传" icon="refresh-outline" onPress={() => setState('uploading')} />
            <Pressable onPress={() => setState('intro')}>
              <Text style={styles.link}>改为手动输入</Text>
            </Pressable>
          </>
        ) : null}

        {state === 'ready' ? (
          <View style={styles.transcriptCard}>
            <View style={styles.transcriptHeader}>
              <View style={styles.transcriptIcon}>
                <Ionicons name="checkmark" size={18} color={colors.mintDark} />
              </View>
              <View style={styles.transcriptHeaderCopy}>
                <Text style={styles.transcriptTitle}>已经转成文字</Text>
                <Text style={styles.transcriptHint}>录音已删除，只保留这段私密文字</Text>
              </View>
            </View>
            <Text style={styles.transcriptText}>{transcript}</Text>
            <PrimaryButton label="继续整理心情" icon="sparkles-outline" onPress={continueToAnalysis} />
            <SecondaryButton label="重新录一次" icon="mic-outline" onPress={() => setState('intro')} />
          </View>
        ) : null}
      </View>

      {state === 'intro' ? (
        <View style={styles.previewActions}>
          <PrimaryButton label="查看上传失败状态" icon="cloud-offline-outline" tone="peach" onPress={() => setState('error')} />
        </View>
      ) : null}

      <Text style={styles.footnote}>Private Vent 不提供安全识别、紧急求助或外部升级流程。</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  recordingStage: {
    minHeight: 450,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: spacing.x6,
    gap: spacing.x4,
  },
  ambientOne: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: 'rgba(204,199,255,0.34)',
    top: -80,
    right: -70,
  },
  ambientTwo: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(255,211,196,0.25)',
    bottom: -60,
    left: -50,
  },
  micOrb: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: 'rgba(235,233,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#5A54A0',
    shadowOpacity: 0.15,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  stageTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  stageBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    textAlign: 'center',
    maxWidth: 290,
  },
  recordTime: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 32,
    fontWeight: '600',
  },
  waveform: {
    height: 80,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
    backgroundColor: colors.lavender,
  },
  recordActions: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  loadingOrb: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    width: '78%',
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(111,116,216,0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: colors.lavender,
  },
  errorOrb: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#FBE4E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  previewActions: {
    gap: spacing.x3,
  },
  transcriptCard: {
    width: '100%',
    gap: spacing.x4,
    padding: spacing.x4,
    borderRadius: 26,
    backgroundColor: 'rgba(255,253,250,0.9)',
  },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  transcriptIcon: {
    width: 40,
    height: 40,
    borderRadius: 15,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transcriptHeaderCopy: {
    flex: 1,
    gap: 2,
  },
  transcriptTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  transcriptHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  transcriptText: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 28,
  },
  footnote: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
    textAlign: 'center',
  },
});
