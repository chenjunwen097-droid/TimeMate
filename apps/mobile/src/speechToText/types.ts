import type { RecordedAudio } from '@/privateVent/types';

export interface SpeechTranscript {
  transcript: string;
  vocal_emotion?: string | null;
}

export interface SpeechToTextTransport {
  transcribe: (
    audio: RecordedAudio,
    onProgress: (percent: number) => void,
  ) => Promise<SpeechTranscript>;
}
