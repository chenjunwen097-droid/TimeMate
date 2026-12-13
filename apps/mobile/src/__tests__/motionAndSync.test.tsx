import { act, fireEvent, render } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FloatingTabBar } from '@/components/FloatingTabBar';
import {
  estimateDeviceKeyboardHeight,
  hydratePersistedKeyboardHeight,
  persistMeasuredKeyboardHeight,
  resetCachedKeyboardHeightForTests,
} from '@/components/keyboardOverlap';
import {
  LaunchSplashOverlay,
  MIN_LAUNCH_SPLASH_MS,
} from '@/components/LaunchSplashOverlay';
import {
  isHorizontalListGesture,
  resolveListGestureEnd,
  resolveListGestureMove,
} from '@/messages/listGesture';
import {
  clearMessageCachesForTests,
  getCachedMaMaiMessages,
  getCachedPartnerMessages,
  setCachedMaMaiMessages,
  setCachedPartnerMessages,
} from '@/messages/messageCache';
import type { RealtimeMessage } from '@/messages/transport';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

describe('listGesture', () => {
  it('opens keyboard when swiping up at bottom regardless of current input state', () => {
    expect(
      resolveListGestureMove({
        wasAtBottom: true,
        dx: 2,
        dy: -32,
        hasOpenInput: false,
      }),
    ).toBe('open_keyboard');

    expect(
      resolveListGestureMove({
        wasAtBottom: true,
        dx: -4,
        dy: -40,
        hasOpenInput: true,
        keyboardAlreadyOpen: false,
      }),
    ).toBe('open_keyboard');

    expect(
      resolveListGestureMove({
        wasAtBottom: true,
        dx: 0,
        dy: -40,
        hasOpenInput: true,
        keyboardAlreadyOpen: true,
      }),
    ).toBe('none');
  });

  it('dismisses keyboard/toolbars on swipe down, non-bottom swipe up, or tap', () => {
    expect(
      resolveListGestureMove({
        wasAtBottom: true,
        dx: 0,
        dy: 20,
        hasOpenInput: true,
      }),
    ).toBe('dismiss_all');

    expect(
      resolveListGestureMove({
        wasAtBottom: false,
        dx: 0,
        dy: -24,
        hasOpenInput: true,
      }),
    ).toBe('dismiss_all');

    expect(
      resolveListGestureEnd({
        moved: false,
        isHorizontal: false,
        alreadyTriggered: false,
        hasOpenInput: true,
      }),
    ).toBe('dismiss_all');

    expect(
      resolveListGestureEnd({
        moved: false,
        isHorizontal: false,
        alreadyTriggered: false,
        hasOpenInput: false,
      }),
    ).toBe('none');
  });

  it('ignores horizontal swipe-to-quote gestures', () => {
    expect(isHorizontalListGesture(-24, 4)).toBe(true);
    expect(
      resolveListGestureMove({
        wasAtBottom: true,
        dx: -40,
        dy: 4,
        hasOpenInput: true,
      }),
    ).toBe('none');
  });
});

describe('messageCache', () => {
  afterEach(() => {
    clearMessageCachesForTests();
  });

  it('stores and caps partner and MaMai messages at 25 items', () => {
    const partnerItems: RealtimeMessage[] = Array.from({ length: 30 }, (_, i) => ({
      id: `m-${i}`,
      couple_id: 'c-1',
      sender_id: 'u-1',
      content: `msg-${i}`,
      message_type: 'text',
      created_at: '2026-11-24T00:00:00Z',
    }));
    setCachedPartnerMessages('u-1:c-1', partnerItems);
    const cachedPartner = getCachedPartnerMessages('u-1:c-1');
    expect(cachedPartner).toHaveLength(25);
    expect(cachedPartner?.[0]?.id).toBe('m-5');
    expect(cachedPartner?.[24]?.id).toBe('m-29');

    setCachedMaMaiMessages(
      'u-1',
      Array.from({ length: 28 }, (_, i) => ({
        id: `mm-${i}`,
        episode_id: 'ep-1',
        role: 'assistant',
        content: `reply-${i}`,
        quick_prompts: [],
        created_at: '2026-11-24T00:00:00Z',
      })),
    );
    const cachedMaMai = getCachedMaMaiMessages('u-1');
    expect(cachedMaMai).toHaveLength(25);
    expect(cachedMaMai?.[0]?.id).toBe('mm-3');
  });
});

describe('adaptive keyboard height persistence', () => {
  beforeEach(() => {
    resetCachedKeyboardHeightForTests();
    jest.clearAllMocks();
  });

  it('estimates device keyboard height proportionally and persists measured IME height', async () => {
    expect(estimateDeviceKeyboardHeight(800)).toBe(288);
    expect(estimateDeviceKeyboardHeight(1200)).toBe(380);
    expect(estimateDeviceKeyboardHeight(600)).toBe(260);

    await persistMeasuredKeyboardHeight(334);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'timemate.measured_keyboard_height_v1',
      '334',
    );

    resetCachedKeyboardHeightForTests();
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce('352');
    expect(await hydratePersistedKeyboardHeight()).toBe(352);
  });
});

describe('LaunchSplashOverlay', () => {
  it('stays visible until both 1.1s minimum JS duration and appReady are satisfied', async () => {
    expect(MIN_LAUNCH_SPLASH_MS).toBe(1100);
    jest.useFakeTimers();
    const screen = await render(
      <LaunchSplashOverlay appReady={false} forceVisibleForTests />,
    );
    expect(screen.getByLabelText('TimeMate 启动加载')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(MIN_LAUNCH_SPLASH_MS);
    });
    expect(screen.getByLabelText('TimeMate 启动加载')).toBeTruthy();

    await screen.rerender(<LaunchSplashOverlay appReady forceVisibleForTests />);
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.queryByLabelText('TimeMate 启动加载')).toBeNull();
    jest.useRealTimers();
  });
});

describe('FloatingTabBar', () => {
  it('renders tabs and supports layout-driven pill indicator without flicker', async () => {
    const navigateToTab = jest.fn();
    const emit = jest.fn(() => ({ defaultPrevented: false }));
    const screen = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <FloatingTabBar
          state={
            {
              index: 0,
              key: 'tab-state',
              routeNames: ['index', 'explore', 'messages', 'profile'],
              routes: [
                { key: 'index-1', name: 'index' },
                { key: 'explore-1', name: 'explore' },
                { key: 'messages-1', name: 'messages' },
                { key: 'profile-1', name: 'profile' },
              ],
              type: 'tab',
              stale: false,
              history: [],
            } as never
          }
          descriptors={{}}
          insets={{ top: 0, bottom: 0, left: 0, right: 0 }}
          emitter={{ emit } as never}
          navigateToTab={navigateToTab}
        />
      </SafeAreaProvider>,
    );

    await fireEvent(screen.getByLabelText('首页'), 'press');
    expect(navigateToTab).not.toHaveBeenCalled();

    await fireEvent(screen.getByLabelText('消息'), 'press');
    expect(navigateToTab).toHaveBeenCalledWith('messages-1');
  });
});
