import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  initialMaMaiConversation,
  startNewTopic,
} from '../src/mamai/mamaiConversation';

describe('night batch B topic scoping', () => {
  it('initial topic and each new topic get distinct conversation ids', () => {
    const initial = initialMaMaiConversation();
    expect(initial.conversationId).toBeTruthy();
    const next = startNewTopic(initial);
    expect(next.conversationId).toBeTruthy();
    expect(next.conversationId).not.toBe(initial.conversationId);
  });

  it('client sends conversation_id and anchor_message_id in the body', () => {
    const client = readFileSync(
      join(__dirname, '../src/mamai/mamaiClient.ts'),
      'utf8',
    );
    expect(client).toContain('conversation_id: req.conversationId');
    expect(client).toContain('anchor_message_id: req.anchorMessageId');
    const content = readFileSync(
      join(__dirname, '../src/mamai/MaMaiChatContent.tsx'),
      'utf8',
    );
    expect(content).toContain('anchorMessageId: activeAnchorId');
  });
});

import { reconcileServerWindow } from '../src/state/partnerChatClient';
import type { ChatMessage } from '../src/state/partnerChat';

function msg(id: string, createdAt: string): ChatMessage {
  return {
    id, coupleId: 'c1', senderId: 'b', content: id, messageType: 'text',
    mediaUrl: null, source: 'chat', mediationSessionId: null, replyToId: null,
    createdAt, editedAt: null, recalledAt: null, favoriteAt: null, capsule: null,
  } as ChatMessage;
}

describe('delete-for-me multi-device reconcile', () => {
  it('drops server rows deleted on another device, keeps older and local', () => {
    const prev = [
      msg('old-1', '2026-12-01T00:00:00.000Z'),
      msg('del-1', '2026-12-20T00:00:00.000Z'),
      msg('keep-1', '2026-12-21T00:00:00.000Z'),
      msg('local-1', '2026-12-22T00:00:00.000Z'),
    ];
    const page = [msg('keep-1', '2026-12-21T00:00:00.000Z')];
    // Full window: rows older than the window survive, deleted inside it goes.
    expect(reconcileServerWindow(prev, page, false).map((m) => m.id)).toEqual([
      'old-1', 'del-1', 'keep-1', 'local-1',
    ]);
    // Realistic full page: boundary row is older than the deleted one.
    const page2 = [
      msg('boundary-1', '2026-12-19T00:00:00.000Z'),
      msg('keep-1', '2026-12-21T00:00:00.000Z'),
    ];
    expect(reconcileServerWindow(prev, page2, false).map((m) => m.id)).toEqual([
      'old-1', 'boundary-1', 'keep-1', 'local-1',
    ]);
    // Short page = complete history: absence means deleted everywhere.
    expect(reconcileServerWindow(prev, page, true).map((m) => m.id)).toEqual([
      'keep-1', 'local-1',
    ]);
  });
});
