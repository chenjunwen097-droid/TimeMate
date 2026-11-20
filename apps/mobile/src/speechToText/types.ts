import type { RecordedAudio } from '@/privateVent/types';

export interface SpeechTranscript {
  transcript: string;
}

export interface SpeechToTextTransport {
  transcribe: (
    audio: RecordedAudio,
    onProgress: (percent: number) => void,
  ) => Promise<SpeechTranscript>;
}
