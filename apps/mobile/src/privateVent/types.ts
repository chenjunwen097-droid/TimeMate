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
}

export interface PrivateVentTransport {
  createReflection: (text: string) => Promise<PrivateReflection>;
}
