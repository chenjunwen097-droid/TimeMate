import {
  RecordingPresets,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { PrivateVentVoiceScreen } from '@/privateVent/VoiceScreen';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import { createPrivateVentVoiceTransport } from '@/privateVent/voiceTransport';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { fonts, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export { PrivateVentVoiceScreen } from '@/privateVent/VoiceScreen';

export default function PrivateVentVoiceRoute() {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const { request, user } = useAuth();
  const { target } = useLocalSearchParams<{ target?: string }>();
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder, 250);
  const recorder = useMemo(
    () => createExpoVoiceRecorder(audioRecorder),
    [audioRecorder],
  );
  const transport = useMemo(
    () => createPrivateVentVoiceTransport(request),
    [request],
  );
  const capsuleTransport = useMemo(
    () => createSpeechToTextTransport(request),
    [request],
  );

  if (!user) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={themeColors.amberAccentText} />
        <Text style={styles.loadingText}>正在准备私密录音…</Text>
      </View>
    );
  }

  return (
    <PrivateVentVoiceScreen
      recorder={recorder}
      transport={transport}
      capsuleTransport={capsuleTransport}
      elapsedSeconds={Math.floor(recorderState.durationMillis / 1000)}
      mode={target === 'capsule' ? 'capsule' : 'private-vent'}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x3,
      backgroundColor: colors.desk,
    },
    loadingText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
    },
  });
