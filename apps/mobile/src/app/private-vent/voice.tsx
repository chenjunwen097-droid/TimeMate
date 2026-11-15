import {
  RecordingPresets,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { PrivateVentVoiceScreen } from '@/privateVent/VoiceScreen';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import { createPrivateVentVoiceTransport } from '@/privateVent/voiceTransport';
import { colors, fonts, spacing } from '@/theme';

export { PrivateVentVoiceScreen } from '@/privateVent/VoiceScreen';

export default function PrivateVentVoiceRoute() {
  const { request, user } = useAuth();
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

  if (!user) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.lavender} />
        <Text style={styles.loadingText}>正在准备私密录音…</Text>
      </View>
    );
  }

  return (
    <PrivateVentVoiceScreen
      recorder={recorder}
      transport={transport}
      elapsedSeconds={Math.floor(recorderState.durationMillis / 1000)}
    />
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
    backgroundColor: colors.paper,
  },
  loadingText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
});
