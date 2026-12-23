import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { oldestServerCursor } from '../src/state/partnerChatClient';
import type { ChatMessage } from '../src/state/partnerChat';

function msg(id: string, createdAt: string): ChatMessage {
  return {
    id, coupleId: 'c1', senderId: 'b', content: id, messageType: 'text',
    mediaUrl: null, source: 'chat', mediationSessionId: null, replyToId: null,
    createdAt, editedAt: null, recalledAt: null, favoriteAt: null, capsule: null,
  } as ChatMessage;
}

describe('chat pagination cursor', () => {
  it('uses the oldest server message, skipping local optimistic rows', () => {
    expect(
      oldestServerCursor([
        msg('local-1', '2026-12-01T00:00:00.000Z'),
        msg('srv-2', '2026-12-03T00:00:00.000Z'),
        msg('srv-1', '2026-12-02T00:00:00.000Z'),
      ]),
    ).toBe('srv-1');
    expect(oldestServerCursor([msg('local-1', '2026-12-01T00:00:00.000Z')])).toBeNull();
    expect(oldestServerCursor([])).toBeNull();
  });

  it('provider exposes loadOlder and conversation triggers it at list end', () => {
    const provider = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'providers', 'PartnerChatProvider.tsx'),
      'utf8',
    );
    expect(provider).toContain('loadOlderMessages');
    expect(provider).toContain('hasMoreOlder');
    const conversation = fs.readFileSync(
      path.join(__dirname, '..', 'app', 'conversation.tsx'),
      'utf8',
    );
    expect(conversation).toContain('onEndReached');
    expect(conversation).toContain('loadOlderMessages');
  });
});

import { reconcileServerWindow } from '../src/state/partnerChatClient';

describe('delivery-order cursor', () => {
  it('capsule created long ago but delivered recently is not the cursor', () => {
    const capsule = {
      ...msg('cap-1', '2026-12-01T00:00:00.000Z'),
      deliveredAt: '2026-12-22T00:00:00.000Z',
    };
    const older = msg('srv-old', '2026-12-10T00:00:00.000Z');
    expect(oldestServerCursor([capsule, older])).toBe('srv-old');
  });

  it('reconcile keeps same-second rows older than the window boundary', () => {
    const boundary = msg('b-id', '2026-12-20T00:00:00.000Z');
    const sameSecondOlder = msg('a-id', '2026-12-20T00:00:00.000Z');
    const deletedInWindow = msg('z-id', '2026-12-20T00:00:00.000Z');
    const out = reconcileServerWindow(
      [sameSecondOlder, deletedInWindow, boundary],
      [boundary],
      false,
    );
    expect(out.map((m) => m.id)).toEqual(['a-id', 'b-id']);
  });
});
