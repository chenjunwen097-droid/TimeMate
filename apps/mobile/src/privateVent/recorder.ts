import {
  AudioModule,
  AudioRecorder,
  setAudioModeAsync,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import type { RecordedAudio, VoiceRecorder } from './types';

type RecorderStatusSnapshot = {
  durationMillis?: number;
  fileSize?: number;
  metering?: number;
};

function readRecorderMetrics(
  recorder: AudioRecorder,
  startedAtMs: number | null,
) {
  const status = recorder.getStatus() as RecorderStatusSnapshot;
  const statusDurationMs =
    typeof status.durationMillis === 'number' && Number.isFinite(status.durationMillis)
      ? Math.max(0, Math.round(status.durationMillis))
      : 0;
  const currentTimeMs = Math.max(0, Math.round((recorder.currentTime || 0) * 1000));
  const wallClockMs =
    startedAtMs !== null ? Math.max(0, Date.now() - startedAtMs) : 0;
  return {
    status,
    durationMs: Math.max(statusDurationMs, currentTimeMs, wallClockMs),
  };
}

export function createExpoVoiceRecorder(
  recorder: AudioRecorder,
  platform = Platform.OS,
): VoiceRecorder {
  let startedAtMs: number | null = null;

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
      startedAtMs = Date.now();
    },
    async stop(): Promise<RecordedAudio> {
      const beforeStop = readRecorderMetrics(recorder, startedAtMs);
      startedAtMs = null;
      await recorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      const uri = recorder.uri;
      if (!uri) throw new Error('Recording did not produce a local file');
      const file = platform === 'web' ? null : new File(uri);
      const afterStatus = recorder.getStatus() as RecorderStatusSnapshot;
      const afterStatusDurationMs =
        typeof afterStatus.durationMillis === 'number' &&
        Number.isFinite(afterStatus.durationMillis)
          ? Math.max(0, Math.round(afterStatus.durationMillis))
          : 0;
      const afterCurrentTimeMs = Math.max(
        0,
        Math.round((recorder.currentTime || 0) * 1000),
      );
      const fileSize =
        afterStatus.fileSize ?? beforeStop.status.fileSize ?? file?.size ?? 0;
      return {
        uri,
        content_type: platform === 'web' ? 'audio/webm' : 'audio/m4a',
        size_bytes: fileSize,
        duration_ms: Math.max(
          beforeStop.durationMs,
          afterStatusDurationMs,
          afterCurrentTimeMs,
        ),
      };
    },
    getStatus() {
      const { status, durationMs } = readRecorderMetrics(recorder, startedAtMs);
      return {
        duration_ms: durationMs,
        ...(typeof status.metering === 'number'
          ? { metering: status.metering }
          : {}),
      };
    },
    async cancel() {
      startedAtMs = null;
      if (recorder.isRecording) {
        await recorder.stop();
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
      }
      const uri = recorder.uri;
      if (uri) {
        if (platform === 'web') {
          URL.revokeObjectURL(uri);
          return;
        }
        const file = new File(uri);
        if (file.exists) file.delete();
      }
    },
    async discard(audio) {
      if (platform === 'web') {
        URL.revokeObjectURL(audio.uri);
        return;
      }
      const file = new File(audio.uri);
      if (file.exists) file.delete();
    },
  };
}
