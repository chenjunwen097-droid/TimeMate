export type ResponseGuidanceKind = 'empathy' | 'listening' | 'action';

export interface ResponseGuidanceTips {
  empathy: string;
  listening: string;
  action: string;
}

export interface ResponseGuidance {
  source_message_id: string;
  guidance: ResponseGuidanceTips;
  context: {
    observations: string[];
    guesses: string[];
  };
}

export interface ResponseDraftCheck {
  emotion_acknowledged: boolean;
  facts_and_guesses_distinguished: boolean;
  clear_next_step: boolean;
}

export interface ResponseGuidanceTransport {
  generate: (messageId: string) => Promise<ResponseGuidance>;
  check: (messageId: string, draft: string) => Promise<ResponseDraftCheck>;
}
