import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader, PrimaryButton, Screen, SecondaryButton } from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import type {
  PrivateVentVoiceTransport,
  RecordedAudio,
  VoiceRecorder,
} from '@/privateVent/types';
import { privateVentTranscriptionErrorMessage } from '@/privateVent/errors';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { SpeechToTextTransport } from '@/speechToText/types';
import { fonts, radius, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

type VoiceState =
  | 'intro'
  | 'requesting'
  | 'recording'
  | 'uploading'
  | 'transcribing'
  | 'error'
  | 'ready';

export function PrivateVentVoiceScreen({
  recorder,
  transport,
  capsuleTransport,
  elapsedSeconds = 0,
  mode = 'private-vent',
}: {
  recorder: VoiceRecorder;
  transport: PrivateVentVoiceTransport;
  capsuleTransport?: SpeechToTextTransport;
  elapsedSeconds?: number;
  mode?: 'private-vent' | 'capsule';
}) {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const [state, setState] = useState<VoiceState>('intro');
  const [recordedAudio, setRecordedAudio] = useState<RecordedAudio | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const {
    setPrivateInput,
    setCapsuleInput,
    setCapsuleVoiceTranscript,
    setVoiceReflection,
    voiceReflection,
  } = usePrototype();

  const startRecording = async () => {
    setState('requesting');
    setErrorMessage(null);
    try {
      const granted = await recorder.requestPermission();
      if (!granted) {
        setErrorMessage('没有麦克风权限。你仍然可以回到文字输入。');
        setState('error');
        return;
      }
      await recorder.start();
      setState('recording');
    } catch {
      setErrorMessage('麦克风暂时无法开启，请稍后重试。');
      setState('error');
    }
  };

  const cancelRecording = async () => {
    await recorder.cancel();
    setRecordedAudio(null);
    setState('intro');
  };

  const transcribeRecording = async (audio: RecordedAudio) => {
    setRecordedAudio(audio);
    setUploadProgress(0);
    setErrorMessage(null);
    setState('uploading');
    try {
      let nextTranscript: string;
      if (mode === 'capsule') {
        if (!capsuleTransport) {
          throw new Error('Capsule transcription transport is unavailable');
        }
        const result = await capsuleTransport.transcribe(audio, (percent) => {
          setUploadProgress(percent);
          if (percent >= 100) setState('transcribing');
        });
        nextTranscript = result.transcript;
      } else {
        const reflection = await transport.transcribe(audio, (percent) => {
          setUploadProgress(percent);
          if (percent >= 100) setState('transcribing');
        });
        nextTranscript = reflection.transcript ?? reflection.source_text;
        setVoiceReflection(reflection);
        setPrivateInput(nextTranscript);
      }
      setTranscript(nextTranscript);
      if (mode === 'capsule') {
        setCapsuleVoiceTranscript(nextTranscript, audio.duration_ms);
      }
      setState('ready');
      await recorder.discard(audio).catch(() => undefined);
    } catch (transcriptionError) {
      setErrorMessage(privateVentTranscriptionErrorMessage(transcriptionError));
      setState('error');
    }
  };

  const stopRecording = async () => {
    try {
      const audio = await recorder.stop();
      await transcribeRecording(audio);
    } catch {
      setErrorMessage('结束录音时出现问题，请重新录制。');
      setState('error');
    }
  };

  const continueToAnalysis = () => {
    if (transcript) {
      if (mode === 'capsule') {
        setCapsuleInput(transcript);
      } else {
        setPrivateInput(transcript);
      }
    }
    router.replace(mode === 'capsule' ? '/emotion/capsule' : '/private-vent');
  };

  const switchToManualInput = async () => {
    if (recordedAudio) {
      await recorder.discard(recordedAudio).catch(() => undefined);
    }
    router.replace(mode === 'capsule' ? '/emotion/capsule' : '/private-vent');
  };

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="语音输入" subtitle="让停顿和叹气也留在你的语气里" />

      <GlassCard variant="primary" style={styles.recordingStage}>
        <View style={styles.ambientOne} />
        <View style={styles.ambientTwo} />
        {state === 'intro' ? (
          <>
            <View style={styles.micOrb}>
              <Ionicons name="mic-outline" size={34} color={themeColors.amberAccentText} />
            </View>
            <Text style={styles.stageTitle}>准备好时，再开始录音</Text>
            <Text style={styles.stageBody}>
              麦克风只在你选择语音整理时开启，录音仅用于生成这次私密转写。
            </Text>
            <PrimaryButton
              label="允许麦克风并开始录音"
              icon="mic-outline"
              onPress={() => void startRecording()}
            />
          </>
        ) : null}

        {state === 'requesting' ? (
          <>
            <View style={styles.loadingOrb}>
              <ActivityIndicator color={themeColors.amberAccentText} />
            </View>
            <Text style={styles.stageTitle}>正在请求麦克风权限</Text>
            <Text style={styles.stageBody}>系统会询问你是否允许本次语音整理。</Text>
          </>
        ) : null}

        {state === 'recording' ? (
          <>
            <Text style={styles.recordTime}>
              {Math.floor(elapsedSeconds / 60)
                .toString()
                .padStart(2, '0')}
              :
              {Math.floor(elapsedSeconds % 60)
                .toString()
                .padStart(2, '0')}
            </Text>
            <View style={styles.waveform}>
              {[20, 31, 47, 28, 54, 39, 61, 35, 24, 43, 58, 32, 21, 49, 29, 38].map((height, index) => (
                <View key={`${height}-${index}`} style={[styles.waveBar, { height }]} />
              ))}
            </View>
            <Text style={styles.stageTitle}>正在听你说</Text>
            <View style={styles.recordActions}>
              <SecondaryButton
                label="取消录音"
                icon="close-outline"
                onPress={() => void cancelRecording()}
              />
              <PrimaryButton
                label="说完了"
                icon="stop"
                onPress={() => void stopRecording()}
              />
            </View>
          </>
        ) : null}

        {state === 'uploading' || state === 'transcribing' ? (
          <>
            <View style={styles.loadingOrb}>
              <ActivityIndicator color={themeColors.amberAccentText} />
            </View>
            <Text style={styles.stageTitle}>
              {state === 'uploading' ? '正在接收这段语音' : '正在转成文字'}
            </Text>
            <Text style={styles.stageBody}>转写完成后，原始录音会被删除。</Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${state === 'uploading' ? uploadProgress : 100}%`,
                  },
                ]}
              />
            </View>
          </>
        ) : null}

        {state === 'error' ? (
          <>
            <View style={styles.errorOrb}>
              <Ionicons name="cloud-offline-outline" size={30} color={themeColors.danger} />
            </View>
            <Text style={styles.stageTitle}>这段语音没有成功处理</Text>
            <Text style={styles.stageBody}>
              {errorMessage ?? '可以重新试一次，已经输入的文字不会被清空。'}
            </Text>
            <PrimaryButton
              label="重新上传"
              icon="refresh-outline"
              onPress={() =>
                recordedAudio
                  ? void transcribeRecording(recordedAudio)
                  : void startRecording()
              }
            />
            {mode === 'private-vent' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void switchToManualInput()}
              >
                <Text style={styles.link}>改为手动输入</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}

        {state === 'ready' ? (
          <View style={styles.transcriptCard}>
            <View style={styles.transcriptHeader}>
              <View style={styles.transcriptIcon}>
                <Ionicons name="checkmark" size={18} color={themeColors.mintDark} />
              </View>
              <View style={styles.transcriptHeaderCopy}>
                <Text style={styles.transcriptTitle}>已经转成文字</Text>
                <Text style={styles.transcriptHint}>
                  录音已删除，只保留这段私密文字
                </Text>
              </View>
            </View>
            <Text style={styles.transcriptText}>
              {transcript ?? voiceReflection?.transcript ?? voiceReflection?.source_text}
            </Text>
            <PrimaryButton
              label={mode === 'capsule' ? '用在情感胶囊' : '继续整理心情'}
              icon="sparkles-outline"
              onPress={continueToAnalysis}
            />
            <SecondaryButton
              label="重新录一次"
              icon="mic-outline"
              onPress={() => {
                setRecordedAudio(null);
                setState('intro');
              }}
            />
          </View>
        ) : null}
      </GlassCard>

      <Text style={styles.footnote}>
        完成转写后，服务端音频会立即删除，也不会进入情感素材库。
      </Text>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
    },
    recordingStage: {
      flex: 1,
      minHeight: 280,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      padding: spacing.x4,
      gap: spacing.x3,
    },
  ambientOne: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: colors.amberSoft,
    top: -80,
    right: -70,
  },
  ambientTwo: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: colors.peachPale,
    bottom: -60,
    left: -50,
  },
  micOrb: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.amberSoft,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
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
    color: colors.amberAccentText,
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
    backgroundColor: colors.amber,
  },
  recordActions: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  loadingOrb: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    width: '78%',
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: colors.amber,
  },
  errorOrb: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(224, 122, 122, 0.16)',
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
    borderRadius: radius.large,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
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
    backgroundColor: 'rgba(108, 163, 142, 0.22)',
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
