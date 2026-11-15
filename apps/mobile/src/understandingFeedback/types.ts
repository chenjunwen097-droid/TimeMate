export type UnderstandingFeedbackState =
  | 'understood'
  | 'need_clarification'
  | 'need_more_time';

export interface UnderstandingFeedback {
  message_id: string;
  receiver_id: string;
  state: UnderstandingFeedbackState;
  updated_at: string;
}

export interface UnderstandingFeedbackTransport {
  set: (
    messageId: string,
    state: UnderstandingFeedbackState,
  ) => Promise<UnderstandingFeedback>;
  withdraw: (messageId: string) => Promise<void>;
}
