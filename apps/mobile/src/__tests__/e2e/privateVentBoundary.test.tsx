import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConversationScreen } from '@/messages/ConversationScreen';
import type {
  ConversationTransport,
  MessageEventHandlers,
  RealtimeMessage,
} from '@/messages/transport';
import { PrivateVentScreen } from '@/privateVent/PrivateVentScreen';
import type { PrivateReflection } from '@/privateVent/types';
import { PrototypeProvider, usePrototype } from '@/prototype/PrototypeContext';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const privateText = 'PRIVATE_UI_SENTINEL：我有点失落，也有点想你。';
const publicReply = 'PUBLIC_UI_SENTINEL：谢谢你告诉我，等你方便再聊。';
const fs = jest.requireActual('fs') as {
  readdirSync: (
    directory: string,
    options: { withFileTypes: true },
  ) => { name: string; isDirectory: () => boolean }[];
  readFileSync: (file: string, encoding: 'utf8') => string;
};
const path = jest.requireActual('path') as {
  join: (...parts: string[]) => string;
  relative: (from: string, to: string) => string;
};

const reflection: PrivateReflection = {
  id: 'private-e2e',
  source_text: privateText,
  analysis: {
    surface_emotion: '可能夹着失落和想念。',
    triggering_event: '等待回应时开始不安。',
    possible_need: '需要可预期的回应。',
    desired_response: '先被理解，再约一个方便的时间。',
  },
  drafts: {
    emotion_only: '我现在有点失落。',
    need_minimal: '我有些不安，能不能告诉我什么时候方便回？',
    original: privateText,
  },
  created_at: '2026-11-15T10:00:00Z',
  expires_at: '2026-12-15T10:00:00Z',
};

function sentMessage(content: string): RealtimeMessage {
  return {
    id: 'public-message',
    couple_id: 'couple-1',
    sender_id: 'user-alice',
    content,
    message_type: 'text',
    created_at: '2026-11-15T10:05:00Z',
    understanding_feedback: null,
  };
}

describe('Private Vent mobile boundary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('waits for explicit message send after private analysis and draft editing', async () => {
    const sendMessage = jest.fn(async (content: string) => sentMessage(content));
    let realtimeHandlers: MessageEventHandlers | null = null;
    const conversationTransport: ConversationTransport = {
      loadPage: jest.fn(async () => ({ items: [], next_cursor: null })),
      sendMessage,
      markRead: jest.fn(async (messageId: string) => ({
        message_id: messageId,
        reader_id: 'user-alice',
        read_at: '2026-11-15T10:05:00Z',
      })),
      subscribe: jest.fn((handlers: MessageEventHandlers) => {
        realtimeHandlers = handlers;
        return jest.fn();
      }),
    };
    const privateTransport = {
      createReflection: jest.fn(async () => reflection),
    };

    function JourneyHarness() {
      const [stage, setStage] = useState<'private' | 'conversation'>('private');
      const { composerDraft } = usePrototype();
      return (
        <>
          {stage === 'private' ? (
            <PrivateVentScreen transport={privateTransport} />
          ) : (
            <ConversationScreen
              transport={conversationTransport}
              currentUserId="user-alice"
              partnerName="林屿"
            />
          )}
          <Text testID="composer-draft">{composerDraft}</Text>
          <Pressable
            accessibilityLabel="打开对话"
            onPress={() => setStage('conversation')}
          >
            <Text>打开对话</Text>
          </Pressable>
        </>
      );
    }

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <JourneyHarness />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.changeText(
      screen.getByLabelText('Private Vent 输入'),
      privateText,
    );
    await fireEvent.press(screen.getByText('帮我理一理'));
    expect(await screen.findByText('只说心情')).toBeTruthy();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(realtimeHandlers).toBeNull();

    await fireEvent.press(screen.getByText('说需要'));
    await fireEvent.changeText(
      screen.getByLabelText('编辑表达草稿：说需要'),
      publicReply,
    );
    await fireEvent.press(screen.getByText('放到对话里再决定'));
    expect(screen.getByTestId('composer-draft').props.children).toBe(publicReply);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/conversation');

    await fireEvent.press(screen.getByLabelText('打开对话'));
    await fireEvent.press(screen.getByLabelText('发送消息'));

    expect(sendMessage).toHaveBeenCalledWith(publicReply, expect.any(String));
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(realtimeHandlers).not.toBeNull();
    expect(screen.queryByText(/紧急联系人|危机热线|安全面板|外部升级/)).toBeNull();
  });

  it('contains no dedicated safety intervention surfaces in mobile production source', () => {
    const sourceRoot = path.join(process.cwd(), 'src');
    const forbidden = /紧急联系人|危机热线|安全面板|外部升级|附近医院|呼吸训练/;
    const violations: string[] = [];

    function scan(directory: string) {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const target = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          if (
            entry.name !== '__tests__' &&
            entry.name !== 'node_modules' &&
            entry.name !== '.expo'
          ) {
            scan(target);
          }
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry.name)) continue;
        if (forbidden.test(fs.readFileSync(target, 'utf8'))) {
          violations.push(path.relative(sourceRoot, target));
        }
      }
    }

    scan(sourceRoot);
    expect(violations).toEqual([]);
  });
});
