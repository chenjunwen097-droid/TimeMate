import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type {
  MaMaiEpisode,
  MaMaiHistoryResponse,
  MaMaiTransport,
  MonitoringConsentStatus,
} from '@/api/mamai';
import { MaMaiSheet } from '@/mamai/MaMaiSheet';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const activeEpisode: MaMaiEpisode = {
  id: 'ep-1',
  status: 'active',
  anchor_message_id: null,
  anchor_preview: null,
  summary: null,
  turn_count: 1,
  created_at: '2026-11-22T00:00:00Z',
  updated_at: '2026-11-22T00:00:00Z',
};

describe('MaMaiSheet L2 memory transparency, monitoring consent & state card', () => {
  it('renders memories and monitoring consent in 守护与偏好 tab with transparent disclosure, deletes single item and clears all', async () => {
    let consentState: MonitoringConsentStatus = {
      own_consent: false,
      partner_consent: false,
      monitoring_active: false,
      active_since: null,
      status_message: '麦麦沟通守护未开启（仅在双方共同开启后才分析后续对话）',
    };

    const transport: MaMaiTransport = {
      loadHistory: jest.fn(async () => ({
        items: [],
        active_episode: activeEpisode,
        quick_prompts: [],
      })),
      sendMessage: jest.fn(),
      startNewTopic: jest.fn(),
      listMemories: jest.fn(async () => ({
        items: [
          {
            id: 'mem-1',
            category: 'communication_preference',
            summary: '希望伴侣忙碌前提前打招呼或报备',
            confidence: 0.9,
            last_confirmed_at: '2026-11-22T00:00:00Z',
            expires_at: '2027-01-21T00:00:00Z',
          },
          {
            id: 'mem-2',
            category: 'soothing_style',
            summary: '难受时更希望先被共情拥抱，暂时不急着听道理',
            confidence: 0.85,
            last_confirmed_at: '2026-11-22T00:00:00Z',
            expires_at: '2027-01-21T00:00:00Z',
          },
        ],
      })),
      deleteMemory: jest.fn(async () => undefined),
      clearMemories: jest.fn(async () => ({ deleted_count: 1 })),
      getMonitoringConsent: jest.fn(async () => consentState),
      setMonitoringConsent: jest.fn(async (enabled: boolean) => {
        consentState = {
          own_consent: enabled,
          partner_consent: false,
          monitoring_active: false,
          active_since: null,
          status_message: enabled
            ? '已开启，等待伴侣同意后生效'
            : '麦麦沟通守护未开启',
        };
        return consentState;
      }),
    };

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <MaMaiSheet
          visible
          onClose={jest.fn()}
          partnerName="林屿"
          mamaiTransport={transport}
          onPutInComposer={jest.fn()}
        />
      </SafeAreaProvider>,
    );

    await fireEvent.press(await screen.findByText('守护与偏好'));
    expect(await screen.findByText('隐私与能力边界说明')).toBeTruthy();
    expect(screen.getByText('默认不开启时，麦麦能做什么')).toBeTruthy();
    expect(screen.getByText('双方开启沟通守护后，新增什么')).toBeTruthy();
    expect(await screen.findByText('麦麦记住的偏好')).toBeTruthy();
    expect(
      await screen.findByText('希望伴侣忙碌前提前打招呼或报备'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('开启沟通守护'));
    await waitFor(() =>
      expect(transport.setMonitoringConsent).toHaveBeenCalledWith(true),
    );
    expect(await screen.findByText('已开启，等待伴侣同意后生效')).toBeTruthy();

    await fireEvent.press(
      screen.getByLabelText('删除记忆 希望伴侣忙碌前提前打招呼或报备'),
    );
    await waitFor(() =>
      expect(transport.deleteMemory).toHaveBeenCalledWith('mem-1'),
    );
    expect(screen.queryByText('希望伴侣忙碌前提前打招呼或报备')).toBeNull();

    await fireEvent.press(screen.getByLabelText('清空全部记忆'));
    await waitFor(() => expect(transport.clearMemories).toHaveBeenCalled());
    expect(
      await screen.findByText(/目前还没有记住任何偏好/),
    ).toBeTruthy();
  });

  it('triggers lazy private conflict analysis from a Relationship State Card and fills composer', async () => {
    const onPutInComposer = jest.fn();
    const transport: MaMaiTransport = {
      loadHistory: jest.fn(
        async (): Promise<MaMaiHistoryResponse> => ({
          items: [
            {
              id: 'card-1',
              episode_id: 'ep-1',
              role: 'system_card',
              card_type: 'relationship_state',
              evaluation_id: 'eval-1',
              state: 'conflict',
              signals: ['连续出现对撞与冷处理信号'],
              content:
                '麦麦留意到近几轮对话出现了一些沟通张力（状态：摩擦）。需要的话可以点下方梳理。',
              quick_prompts: [],
              created_at: '2026-11-22T00:00:00Z',
            },
          ],
          active_episode: activeEpisode,
          quick_prompts: [],
        }),
      ),
      sendMessage: jest.fn(),
      startNewTopic: jest.fn(),
      requestConflictAnalysis: jest.fn(async () => ({
        id: 'ca-1',
        evaluation_id: 'eval-1',
        sufficient_evidence: true,
        evidence_gap_reason: null,
        analysis: {
          summary: '双方在等待节奏与表达安全感上出现了错位。',
          requester_perspective: {
            emotional_expression: '有些失落',
            position: '希望得到及时回音',
            underlying_need: '需要确认彼此依然在意并可联系',
          },
          partner_perspective: {
            emotional_expression: '有些紧绷沉默',
            position: '想先喘口气',
            underlying_need: '可能需要先消化外部忙碌压力',
          },
          possible_misunderstandings: ['回得短被当成冷漠'],
          recommendations: [
            '刚才我也有些急，其实只是等消息有点慌，晚点方便聊聊吗？',
            '先各自喘口气，九点半再心平气和接着说好吗？',
          ],
        },
        created_at: '2026-11-22T00:01:00Z',
        expires_at: '2026-12-22T00:01:00Z',
      })),
    };

    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <MaMaiSheet
          visible
          onClose={jest.fn()}
          partnerName="林屿"
          mamaiTransport={transport}
          onPutInComposer={onPutInComposer}
        />
      </SafeAreaProvider>,
    );

    expect(await screen.findByText('关系沟通状态卡片')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('请麦麦帮我梳理'));
    await waitFor(() =>
      expect(transport.requestConflictAnalysis).toHaveBeenCalledWith('eval-1'),
    );
    expect(
      await screen.findByText('双方在等待节奏与表达安全感上出现了错位。'),
    ).toBeTruthy();

    const fillButtons = screen.getAllByLabelText('填入聊天输入框');
    await fireEvent.press(fillButtons[0]);
    expect(onPutInComposer).toHaveBeenCalledWith(
      '刚才我也有些急，其实只是等消息有点慌，晚点方便聊聊吗？',
    );
  });
});
