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
    expect(content).toContain('anchorMessageId,');
  });
});
