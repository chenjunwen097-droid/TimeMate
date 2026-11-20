export type PrivateDraftKey = 'emotion_only' | 'need_minimal' | 'original';

export interface PrivateVentAnalysis {
  surface_emotion: string;
  triggering_event: string;
  possible_need: string;
  desired_response: string;
}

export interface PrivateVentDrafts {
  emotion_only: string;
  need_minimal: string;
  original: string;
}

export interface PrivateReflection {
  id: string;
  source_text: string;
  analysis: PrivateVentAnalysis;
  drafts: PrivateVentDrafts;
  created_at: string;
  expires_at: string;
  input_mode?: 'text' | 'audio';
  transcript?: string | null;
}

export interface PrivateVentTransport {
  createReflection: (text: string) => Promise<PrivateReflection>;
}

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

export interface PrivateVentVoiceTransport {
  transcribe: (
    audio: RecordedAudio,
    onProgress: (percent: number) => void,
  ) => Promise<PrivateReflection>;
}
