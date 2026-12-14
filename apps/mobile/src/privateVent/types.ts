export interface AudioUploadTarget {
  attempt_id: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expires_at: string;
}

export interface RecordedAudio {
  uri: string;
  content_type:
    | 'audio/aac'
    | 'audio/m4a'
    | 'audio/mp4'
    | 'audio/mpeg'
    | 'audio/wav'
    | 'audio/webm'
    | 'audio/x-wav';
  size_bytes: number;
  duration_ms: number;
}

export interface VoiceRecorder {
  requestPermission: () => Promise<boolean>;
  start: () => Promise<void>;
  stop: () => Promise<RecordedAudio>;
  cancel: () => Promise<void>;
  discard: (audio: RecordedAudio) => Promise<void>;
  getStatus?: () => {
    duration_ms: number;
    metering?: number;
  };
}
