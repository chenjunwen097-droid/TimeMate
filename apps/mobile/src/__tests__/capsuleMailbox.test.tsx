/**
 * capsule-mailbox-v7 票01–03：胶囊管理页（去海景/去推近两段）。
 * 01 双 tab 卡片列表时间倒序、无时长外露、亮核/余烬、空态欢迎胶囊；
 * 02 点卡拆封/详情（拆播分离）、年轮册按月分组、手动归档；
 * 03 底部按钮「寄一枚情感胶囊」无语音图标无底部小字。
 */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CapsuleScreen from '@/app/emotion/capsule';
import { PrototypeProvider } from '@/prototype/PrototypeContext';

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => ({
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(),
    stop: jest.fn(async () => undefined),
    uri: 'file:///cache/capsule.m4a',
    currentTime: 2.0,
    getStatus: jest.fn(() => ({ durationMillis: 2000, fileSize: 2048 })),
    isRecording: false,
  }),
  AudioModule: {
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  },
  setAudioModeAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

async function renderCapsule(empty = false) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider
        {...(empty
          ? {
              memorySync: {
                load: jest.fn().mockResolvedValue({ items: [] }),
                setFavorite: jest.fn(),
                remove: jest.fn(),
              },
            }
          : {})}
      >
        <CapsuleScreen />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

describe('票01 胶囊管理页列表', () => {
  it('标题+双tab，卡片时间倒序，右侧时间+状态标签，不外露时长，无海景无推近', async () => {
    const screen = await renderCapsule();
    expect(screen.getByText('情感胶囊')).toBeTruthy();
    expect(screen.getByText('TA 寄来的')).toBeTruthy();
    expect(screen.getByText('我寄出的')).toBeTruthy();
    expect(screen.queryByText('TA 寄来的海')).toBeNull();
    expect(screen.queryByText(/漂流瓶/)).toBeNull();
    expect(screen.queryByTestId('capsule-sea-scene')).toBeNull();
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();

    // 演示数据：未拆(5h前) / 已拆(2天前) / 旧条目未拆(11月12日) 进主列表，
    // 已归档(40天前) 不进主列表、只进年轮册。时间倒序断言。
    const cards = screen.getAllByTestId(/^capsule-card-/);
    expect(cards.map((card) => card.props.testID)).toEqual([
      'capsule-card-memory-capsule-demo-unopened',
      'capsule-card-memory-capsule-demo-opened',
      'capsule-card-memory-capsule-1',
    ]);
    expect(screen.getAllByText('未拆封')).toHaveLength(2);
    expect(screen.getByText('已拆封')).toBeTruthy();
    // 时长不外露：列表无 mm:ss、无「N秒」。
    expect(screen.queryByText(/00:42/)).toBeNull();
    expect(screen.queryByText(/42秒/)).toBeNull();
    // 未拆亮核光晕；已拆余烬只靠降透明/弱光，无圆点叠加（Williams 反馈小圈圈怪）。
    expect(screen.getAllByTestId('capsule-glow').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByTestId('capsule-ember')).toBeNull();
    // 日期时间在卡片框右侧右对齐。
    const dates = screen.getAllByTestId('capsule-date-label');
    expect(dates.length).toBeGreaterThanOrEqual(1);
    for (const date of dates) {
      const flat = Object.assign({}, ...[].concat(date.props.style));
      expect(flat.textAlign).toBe('right');
    }
    // 整个模块（日期+状态标签+演示标记）一起放卡片右侧、垂直居中，左只留胶囊体。
    const metas = screen.getAllByTestId('capsule-meta-block');
    expect(metas.length).toBe(dates.length);
    for (const meta of metas) {
      const flat = Object.assign({}, ...[].concat(meta.props.style));
      expect(flat.marginLeft).toBe('auto');
      expect(flat.alignItems).toBe('flex-end');
      expect(flat.justifyContent).toBe('center');
      expect(flat.alignSelf).toBe('center');
    }
  });

  it('空态轻文案+欢迎胶囊一枚，可点开拆封', async () => {
    const screen = await renderCapsule(true);
    await waitFor(() => expect(screen.getByText(/还没有收到胶囊/)).toBeTruthy());
    const welcome = await screen.findByTestId('capsule-card-capsule-welcome-demo');
    await fireEvent.press(welcome);
    expect(screen.getByText('来自 TimeMate')).toBeTruthy();
    expect(screen.getByText('在手机上听')).toBeTruthy();
  });

  it('我寄出的空态轻文案', async () => {
    const screen = await renderCapsule();
    await fireEvent.press(screen.getByText('我寄出的'));
    expect(screen.getByText(/还没有寄出胶囊/)).toBeTruthy();
  });
});

describe('票02 详情拆封与年轮归档', () => {
  it('点未拆卡直接拆封浮层（无推近），不自动外放、不露正文；关闭后转已拆封', async () => {
    const screen = await renderCapsule();
    await fireEvent.press(screen.getByTestId('capsule-card-memory-capsule-demo-unopened'));
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
    expect(screen.getByText('来自 林屿')).toBeTruthy();
    expect(screen.getByText(/时长 00:42/)).toBeTruthy();
    expect(screen.queryByText(/肉松小贝/)).toBeNull();
    expect(screen.queryByText(/正在手机上播放/)).toBeNull();
    await fireEvent.press(screen.getByText('先收起来，稍后再听'));
    expect(screen.queryByText('在玩偶上听')).toBeNull();
    expect(
      screen.getByTestId('capsule-card-memory-capsule-demo-unopened').props
        .accessibilityLabel,
    ).toContain('已拆封');
  });

  it('点已拆卡打开详情听语音看转写，可手动收进年轮册', async () => {
    const screen = await renderCapsule();
    await fireEvent.press(screen.getByTestId('capsule-card-memory-capsule-demo-opened'));
    expect(screen.getByText(/昨晚的雨下得很大/)).toBeTruthy();
    expect(screen.getByText('在手机上听')).toBeTruthy();
    expect(screen.getByText('在玩偶上听')).toBeTruthy();
    await fireEvent.press(screen.getByText('收进年轮册'));
    expect(screen.queryByText('在玩偶上听')).toBeNull();
    // 归档后年轮册展开，该卡已在年轮册组内且标签已归档（不在主列表）。
    expect(
      screen.getByTestId('capsule-card-memory-capsule-demo-opened').props
        .accessibilityLabel,
    ).toContain('已归档');
  });

  it('年轮册按月分组，已归档在组内可打开详情', async () => {
    const screen = await renderCapsule();
    expect(screen.queryByTestId('capsule-card-memory-capsule-demo-archived')).toBeNull();
    await fireEvent.press(screen.getByText(/年轮册/));
    expect(screen.getByText(/\d{4}年\d{1,2}月/)).toBeTruthy();
    const archived = screen.getByTestId('capsule-card-memory-capsule-demo-archived');
    expect(archived.props.accessibilityLabel).toContain('已归档');
    await fireEvent.press(archived);
    expect(screen.getByText(/流星雨/)).toBeTruthy();
  });
});

describe('票03 寄一枚情感胶囊按钮', () => {
  it('按钮文案改名、无底部小字，点开封存弹窗流程不变', async () => {
    const screen = await renderCapsule();
    expect(screen.getByText('寄一枚情感胶囊')).toBeTruthy();
    expect(screen.queryByText('封存一枚新胶囊')).toBeNull();
    expect(screen.queryByText(/按住录音 · 转写后封存/)).toBeNull();
    await fireEvent.press(screen.getByText('寄一枚情感胶囊'));
    expect(screen.getByText('先录一段语音给我')).toBeTruthy();
    expect(screen.getByText('按住 说话')).toBeTruthy();
    expect(screen.getByLabelText('情感胶囊输入').props.editable).toBe(false);
  });
});
