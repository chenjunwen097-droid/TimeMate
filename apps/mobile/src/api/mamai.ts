import { apiBaseUrl, type AuthenticatedRequest } from './client';

export interface MaMaiEpisode {
  id: string;
  status: 'active' | 'archived';
  anchor_message_id: string | null;
  anchor_preview: string | null;
  summary: string | null;
  turn_count: number;
  created_at: string;
  updated_at: string;
}

export interface MaMaiTableBlock {
  headers: string[];
  rows: string[][];
}

export interface MaMaiQuestionBlock {
  id: string;
  title: string;
  allow_multiple?: boolean;
  options: string[];
  other_placeholder?: string;
}

export interface MaMaiDraftCard {
  label: string;
  text: string;
}

export interface BilateralTranslation {
  original: string;
  emotion_detected: string;
  gentle_draft: string;
  empathy_draft: string;
  valence?: 'warm_or_neutral' | 'tense_or_hurt' | 'harsh_or_blaming';
  gentle_label?: string;
  empathy_label?: string;
  can_send_original_directly?: boolean;
}

export interface MaMaiApiMessage {
  id: string;
  episode_id: string;
  role: 'user' | 'assistant' | 'divider' | 'system_card';
  content: string;
  anchor_message_id?: string | null;
  anchor_preview?: string | null;
  suggested_draft?: string | null;
  quick_prompts: string[];
  table?: MaMaiTableBlock | null;
  questions?: MaMaiQuestionBlock[];
  draft_cards?: MaMaiDraftCard[];
  skill_used?: string | null;
  safety_triggered?: boolean;
  card_type?: string | null;
  evaluation_id?: string | null;
  state?: string | null;
  signals?: string[];
  created_at: string;
}

export interface PrivateMemoryItem {
  id: string;
  category: 'communication_preference' | 'emotional_trigger' | 'soothing_style' | string;
  summary: string;
  confidence: number;
  last_confirmed_at: string;
  expires_at: string;
}

export interface MonitoringConsentStatus {
  own_consent: boolean;
  partner_consent: boolean;
  monitoring_active: boolean;
  active_since: string | null;
  status_message: string;
}

export interface ConflictPerspective {
  emotional_expression: string;
  position: string;
  underlying_need: string;
}

export interface ConflictAnalysisBody {
  summary: string;
  requester_perspective: ConflictPerspective;
  partner_perspective: ConflictPerspective;
  possible_misunderstandings: string[];
  recommendations: string[];
}

export interface ConflictAnalysisRecord {
  id: string;
  evaluation_id: string | null;
  sufficient_evidence: boolean;
  evidence_gap_reason: string | null;
  analysis: ConflictAnalysisBody | null;
  created_at: string;
  expires_at: string;
}

export interface MaMaiHistoryResponse {
  items: MaMaiApiMessage[];
  active_episode: MaMaiEpisode;
  quick_prompts: string[];
}

export interface MaMaiSendResponse {
  user_message: MaMaiApiMessage;
  assistant_message: MaMaiApiMessage;
  active_episode: MaMaiEpisode;
  quick_prompts: string[];
}

export interface MaMaiNewTopicResponse {
  active_episode: MaMaiEpisode;
  divider_message: MaMaiApiMessage;
  quick_prompts: string[];
}

export interface MaMaiPreferences {
  vocal_emotion_enabled: boolean;
}

export interface MaMaiStreamHandlers {
  selectedMessageId?: string | null;
  vocalEmotion?: string | null;
  onMeta?: (meta: { episode_id: string; user_message: MaMaiApiMessage }) => void;
  onDelta?: (delta: string) => void;
  onDone?: (response: MaMaiSendResponse) => void;
}

export interface MaMaiTransport {
  loadHistory: (limit?: number) => Promise<MaMaiHistoryResponse>;
  sendMessage: (
    content: string,
    selectedMessageId?: string | null,
    vocalEmotion?: string | null,
    clientRequestId?: string,
  ) => Promise<MaMaiSendResponse>;
  startNewTopic: (
    selectedMessageId?: string | null,
  ) => Promise<MaMaiNewTopicResponse>;
  streamMessage?: (
    content: string,
    handlers: MaMaiStreamHandlers,
  ) => Promise<MaMaiSendResponse>;
  listMemories?: () => Promise<{ items: PrivateMemoryItem[] }>;
  deleteMemory?: (memoryId: string) => Promise<void>;
  clearMemories?: () => Promise<{ deleted_count: number }>;
  getMonitoringConsent?: () => Promise<MonitoringConsentStatus>;
  setMonitoringConsent?: (enabled: boolean) => Promise<MonitoringConsentStatus>;
  getPreferences?: () => Promise<MaMaiPreferences>;
  updatePreferences?: (vocalEmotionEnabled: boolean) => Promise<MaMaiPreferences>;
  requestConflictAnalysis?: (
    evaluationId?: string | null,
  ) => Promise<ConflictAnalysisRecord>;
  translateBilateralMessage?: (
    content: string,
    vocalEmotion?: string | null,
  ) => Promise<BilateralTranslation>;
}

function parseSseFrames(
  chunkText: string,
  state: { consumed: number },
  onEvent: (event: string, data: unknown) => void,
) {
  const pending = chunkText.slice(state.consumed);
  const normalized = pending.replace(/\r\n/g, '\n');
  const lastBoundary = normalized.lastIndexOf('\n\n');
  if (lastBoundary === -1) return;

  const completePart = normalized.slice(0, lastBoundary);
  // Advance consumed length by matching raw slice size (accounting for CRLF vs LF safely).
  const rawConsumed = pending.lastIndexOf('\r\n\r\n');
  if (rawConsumed !== -1 && rawConsumed >= lastBoundary) {
    state.consumed += rawConsumed + 4;
  } else {
    state.consumed += lastBoundary + 2;
  }

  const frames = completePart.split('\n\n');
  for (const frame of frames) {
    if (!frame.trim()) continue;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) continue;
    try {
      const parsed: unknown = JSON.parse(dataLines.join('\n'));
      onEvent(eventName, parsed);
    } catch {
      // Ignore malformed SSE payload fragments.
    }
  }
}

export function createMaMaiTransport(
  request: AuthenticatedRequest,
  accessToken: string | null,
): MaMaiTransport {
  const loadHistory = (limit = 60): Promise<MaMaiHistoryResponse> =>
    request<MaMaiHistoryResponse>(
      `/api/v1/mamai/messages?limit=${Math.max(1, Math.min(200, Math.floor(limit) || 60))}`,
    );

  const sendMessage = (
    content: string,
    selectedMessageId?: string | null,
    vocalEmotion?: string | null,
    clientRequestId?: string,
  ): Promise<MaMaiSendResponse> =>
    request<MaMaiSendResponse>('/api/v1/mamai/messages', {
      method: 'POST',
      body: JSON.stringify({
        content,
        selected_message_id: selectedMessageId ?? null,
        client_request_id:
          clientRequestId ??
          `mamai-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        ...(vocalEmotion ? { vocal_emotion: vocalEmotion } : {}),
      }),
    });

  const startNewTopic = (
    selectedMessageId?: string | null,
  ): Promise<MaMaiNewTopicResponse> =>
    request<MaMaiNewTopicResponse>('/api/v1/mamai/episodes/new', {
      method: 'POST',
      body: JSON.stringify({
        selected_message_id: selectedMessageId ?? null,
      }),
    });

  const streamMessage = async (
    content: string,
    handlers: MaMaiStreamHandlers,
  ): Promise<MaMaiSendResponse> => {
    // I15: one idempotency key for stream + fallback, so a server-side
    // persisted turn is replayed instead of duplicated.
    const clientRequestId = `mamai-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    if (!accessToken || typeof XMLHttpRequest === 'undefined') {
      const result = await sendMessage(
        content,
        handlers.selectedMessageId,
        handlers.vocalEmotion,
        clientRequestId,
      );
      handlers.onDone?.(result);
      return result;
    }

    return await new Promise<MaMaiSendResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const state = { consumed: 0 };
      let receivedAnyStreamData = false;
      let donePayload: MaMaiSendResponse | null = null;
      let fallbackStarted = false;
      let settled = false;
      const settleResolve = (value: MaMaiSendResponse) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const settleReject = (error: unknown) => {
        if (settled) return;
        settled = true;
        reject(error);
      };

      const handleEvent = (eventName: string, data: unknown) => {
        if (!data || typeof data !== 'object') return;
        if (eventName === 'meta') {
          receivedAnyStreamData = true;
          handlers.onMeta?.(
            data as { episode_id: string; user_message: MaMaiApiMessage },
          );
        } else if (eventName === 'delta') {
          receivedAnyStreamData = true;
          const text = (data as { text?: unknown }).text;
          if (typeof text === 'string' && text) {
            handlers.onDelta?.(text);
          }
        } else if (eventName === 'done') {
          receivedAnyStreamData = true;
          donePayload = data as MaMaiSendResponse;
          handlers.onDone?.(donePayload);
        }
      };

      const fallbackOrReject = () => {
        if (settled || fallbackStarted) return;
        if (receivedAnyStreamData && !donePayload) {
          // Stream may already have persisted the turn; replay via the
          // idempotent non-stream endpoint instead of erroring/duplicating.
        }
        fallbackStarted = true;
        sendMessage(
          content,
          handlers.selectedMessageId,
          handlers.vocalEmotion,
          clientRequestId,
        ).then((res) => {
          if (settled) return;
          handlers.onDone?.(res);
          settleResolve(res);
        }, settleReject);
      };

      xhr.timeout = 90_000;
      xhr.open('POST', `${apiBaseUrl}/api/v1/mamai/messages/stream`, true);
      xhr.setRequestHeader('Accept', 'text/event-stream');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);

      xhr.onprogress = () => {
        if (typeof xhr.responseText !== 'string') return;
        parseSseFrames(xhr.responseText, state, handleEvent);
      };

      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          fallbackOrReject();
          return;
        }
        if (typeof xhr.responseText === 'string') {
          parseSseFrames(`${xhr.responseText}\n\n`, state, handleEvent);
        }
        if (donePayload) {
          settleResolve(donePayload);
        } else {
          fallbackOrReject();
        }
      };

      xhr.onerror = fallbackOrReject;
      xhr.ontimeout = fallbackOrReject;
      xhr.send(
        JSON.stringify({
          content,
          client_request_id: clientRequestId,
          selected_message_id: handlers.selectedMessageId ?? null,
          ...(handlers.vocalEmotion
            ? { vocal_emotion: handlers.vocalEmotion }
            : {}),
        }),
      );
    });
  };

  const listMemories = (): Promise<{ items: PrivateMemoryItem[] }> =>
    request<{ items: PrivateMemoryItem[] }>('/api/v1/mamai/memories');

  const deleteMemory = (memoryId: string): Promise<void> =>
    request<void>(`/api/v1/mamai/memories/${encodeURIComponent(memoryId)}`, {
      method: 'DELETE',
    });

  const clearMemories = (): Promise<{ deleted_count: number }> =>
    request<{ deleted_count: number }>('/api/v1/mamai/memories', {
      method: 'DELETE',
    });

  const getMonitoringConsent = (): Promise<MonitoringConsentStatus> =>
    request<MonitoringConsentStatus>('/api/v1/couples/me/monitoring-consent');

  const setMonitoringConsent = (
    enabled: boolean,
  ): Promise<MonitoringConsentStatus> =>
    request<MonitoringConsentStatus>('/api/v1/couples/me/monitoring-consent', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    });

  const requestConflictAnalysis = (
    evaluationId?: string | null,
  ): Promise<ConflictAnalysisRecord> =>
    request<ConflictAnalysisRecord>('/api/v1/monitoring/conflict-analyses', {
      method: 'POST',
      body: JSON.stringify({ evaluation_id: evaluationId ?? null }),
    });

  const getPreferences = (): Promise<MaMaiPreferences> =>
    request<MaMaiPreferences>('/api/v1/mamai/preferences');

  const updatePreferences = (
    vocalEmotionEnabled: boolean,
  ): Promise<MaMaiPreferences> =>
    request<MaMaiPreferences>('/api/v1/mamai/preferences', {
      method: 'PUT',
      body: JSON.stringify({ vocal_emotion_enabled: vocalEmotionEnabled }),
    });

  const translateBilateralMessage = (
    content: string,
    vocalEmotion?: string | null,
  ): Promise<BilateralTranslation> =>
    request<BilateralTranslation>('/api/v1/mamai/bilateral-translate', {
      method: 'POST',
      body: JSON.stringify({
        content,
        ...(vocalEmotion ? { vocal_emotion: vocalEmotion } : {}),
      }),
    });

  return {
    loadHistory,
    sendMessage,
    startNewTopic,
    streamMessage,
    listMemories,
    deleteMemory,
    clearMemories,
    getMonitoringConsent,
    setMonitoringConsent,
    getPreferences,
    updatePreferences,
    requestConflictAnalysis,
    translateBilateralMessage,
  };
}
