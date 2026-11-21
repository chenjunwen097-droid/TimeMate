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

export interface MaMaiApiMessage {
  id: string;
  episode_id: string;
  role: 'user' | 'assistant' | 'divider' | 'system_card';
  content: string;
  anchor_message_id?: string | null;
  anchor_preview?: string | null;
  suggested_draft?: string | null;
  quick_prompts: string[];
  skill_used?: string | null;
  safety_triggered?: boolean;
  created_at: string;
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

export interface MaMaiStreamHandlers {
  selectedMessageId?: string | null;
  onMeta?: (meta: { episode_id: string; user_message: MaMaiApiMessage }) => void;
  onDelta?: (delta: string) => void;
  onDone?: (response: MaMaiSendResponse) => void;
}

export interface MaMaiTransport {
  loadHistory: (limit?: number) => Promise<MaMaiHistoryResponse>;
  sendMessage: (
    content: string,
    selectedMessageId?: string | null,
  ) => Promise<MaMaiSendResponse>;
  startNewTopic: (
    selectedMessageId?: string | null,
  ) => Promise<MaMaiNewTopicResponse>;
  streamMessage?: (
    content: string,
    handlers: MaMaiStreamHandlers,
  ) => Promise<MaMaiSendResponse>;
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
    request<MaMaiHistoryResponse>(`/api/v1/mamai/messages?limit=${limit}`);

  const sendMessage = (
    content: string,
    selectedMessageId?: string | null,
  ): Promise<MaMaiSendResponse> =>
    request<MaMaiSendResponse>('/api/v1/mamai/messages', {
      method: 'POST',
      body: JSON.stringify({
        content,
        selected_message_id: selectedMessageId ?? null,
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
    if (!accessToken || typeof XMLHttpRequest === 'undefined') {
      const result = await sendMessage(content, handlers.selectedMessageId);
      handlers.onDone?.(result);
      return result;
    }

    return await new Promise<MaMaiSendResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const state = { consumed: 0 };
      let receivedAnyStreamData = false;
      let donePayload: MaMaiSendResponse | null = null;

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
        if (receivedAnyStreamData) {
          reject(new Error('Stream interrupted before completion'));
          return;
        }
        sendMessage(content, handlers.selectedMessageId).then((res) => {
          handlers.onDone?.(res);
          resolve(res);
        }, reject);
      };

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
          resolve(donePayload);
        } else {
          fallbackOrReject();
        }
      };

      xhr.onerror = fallbackOrReject;
      xhr.ontimeout = fallbackOrReject;
      xhr.send(
        JSON.stringify({
          content,
          selected_message_id: handlers.selectedMessageId ?? null,
        }),
      );
    });
  };

  return {
    loadHistory,
    sendMessage,
    startNewTopic,
    streamMessage,
  };
}
