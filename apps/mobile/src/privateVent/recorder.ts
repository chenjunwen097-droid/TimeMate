import {
  AudioModule,
  AudioRecorder,
  setAudioModeAsync,
} from 'expo-audio';
import { File } from 'expo-file-system';

import type { RecordedAudio, VoiceRecorder } from './types';

export function createExpoVoiceRecorder(
  recorder: AudioRecorder,
): VoiceRecorder {
  return {
    async requestPermission() {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      return permission.granted;
    },
    async start() {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
    },
    async stop(): Promise<RecordedAudio> {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error('Recording did not produce a local file');
      const file = new File(uri);
      return {
        uri,
        content_type: 'audio/m4a',
        size_bytes: file.size ?? 0,
        duration_ms: Math.max(0, Math.round(recorder.currentTime * 1000)),
      };
    },
    async cancel() {
      if (recorder.isRecording) {
        await recorder.stop();
      }
      const uri = recorder.uri;
      if (uri) {
        const file = new File(uri);
        if (file.exists) file.delete();
      }
    },
    async discard(audio) {
      const file = new File(audio.uri);
      if (file.exists) file.delete();
    },
  };
}
