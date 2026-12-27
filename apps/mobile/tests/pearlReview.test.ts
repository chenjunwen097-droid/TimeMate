import { afterEach, expect, jest, test } from '@jest/globals';
import { act, createElement, type ComponentType } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root, type TestNode } from 'test-renderer';
import { ThemeContext } from '../src/theme';
import { SecondaryButton } from '../src/components/Buttons';
import Review from '../app/review';
import Archive from '../app/relationship-profile';
import Report from '../app/review/[id]';
import { createInitialConflictReviewDetails } from '../src/state/guardReview';
import { reviewTimeScale } from '../src/components/review/PearlTensionCurve';

// The first native component render loads the Expo runtime on cold CI workers.
jest.setTimeout(30000);

const mockEvidence = jest.fn<() => Promise<{ sufficient_evidence: boolean }>>();
const mockGuard = {
  guardStatus: 'active',
  reviews: [],
  evaluations: [],
  preferences: [],
  getReviewDetail: () => createInitialConflictReviewDetails()[0],
  refreshReviewDetail: jest.fn(),
};
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../src/components', () => ({
  ...jest.requireActual<object>('../src/components/Buttons'),
  ...jest.requireActual<object>('../src/components/GlassSurface'),
  ...jest.requireActual<object>('../src/components/Screen'),
}));
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: 'paired', user: { id: 'me' }, couple: { id: 'couple' } }),
  useGuardReview: () => mockGuard,
  usePartnerChat: () => ({ messages: [] }),
}));
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => ({ apiClient: { request: mockEvidence } }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'rev-seed-1' }),
  useRouter: () => ({}),
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

let currentRoot: Root | undefined;
async function open(Page: ComponentType) {
  const root = createRoot();
  currentRoot = root;
  await act(async () => {
    root.render(createElement(ThemeContext.Provider, {
      value: { mode: 'light', setMode() {}, toggleMode() {} },
    }, createElement(Page)));
  });
  return root.container;
}
afterEach(async () => {
  await act(async () => currentRoot?.unmount());
  currentRoot = undefined;
  jest.restoreAllMocks();
});
function visible(node: TestNode): string {
  return typeof node === 'string' ? node : node.children.map(visible).join('');
}

test('insufficient authorized conversation disables generation while keeping conditions and invitations accessible', async () => {
  mockEvidence.mockResolvedValue({ sufficient_evidence: false });
  const page = await open(Review);
  expect(visible(page)).toContain('还没有可以复盘的对话');
  expect(page.queryAll(node => node.props.accessibilityLabel === '生成复盘')[0]?.props.accessibilityState?.disabled).toBe(true);
  expect(visible(page)).toContain('查看生成条件');
  expect(visible(page)).toContain('还没有记录');
  expect(visible(page)).toContain('邀请 TA 一起聊聊');
});

test('the private archive shows two clearly marked examples before the empty thirty-day summary', async () => {
  const page = visible(await open(Archive));
  expect(page).toMatch(/我的相处偏好.*已记录 0 条.*从一个小习惯开始.*举个例子.*举个例子.*写下第一条偏好.*近 30 天相处小结.*暂无小结/);
});

test('a private sample report labels its source and uses elapsed times for actual turning points', async () => {
  const page = visible(await open(Report));
  expect(page).toContain('示意 · 非真实记录');
  expect(page).toContain('仅自己可见');
  expect(page).toMatch(/整体氛围.*各自视角.*双方同意后可看.*沟通中的变化/);
  expect(page).toMatch(/关键转折.*00:07.*情绪顶峰.*00:10.*玩偶暂停提示.*00:15.*表达方式转换/);
});

test('a turning point stays expanded until a different point or the same row is pressed', async () => {
  const page = await open(Report);
  const press = async (label: string) => {
    const [row] = page.queryAll(node => node.props.onClick && visible(node).includes(label));
    await act(async () => row.props.onClick({ currentTarget: row, target: row }));
  };
  jest.useFakeTimers();
  try {
    await press('玩偶暂停提示');
    expect(visible(page)).toContain('通过玩偶轻拍触发暂停');
    await act(async () => { jest.advanceTimersByTime(5000); });
    expect(visible(page)).toContain('通过玩偶轻拍触发暂停');
    await press('表达方式转换');
    expect(visible(page)).not.toContain('通过玩偶轻拍触发暂停');
    expect(visible(page)).toContain('转为直接说出自己此刻的需要');
    await press('表达方式转换');
    expect(visible(page)).not.toContain('转为直接说出自己此刻的需要');
  } finally {
    jest.useRealTimers();
  }
});

test('guidance feedback distinguishes adoption counts from helpfulness without a default vote', async () => {
  const page = await open(Report);
  expect(visible(page)).toMatch(/麦麦这次的引导.*2 条建议被采用 · 1 条被跳过.*采纳不代表一定有效/);
  for (const label of ['有帮助', '一般', '被打扰']) {
    const [option] = page.queryAll(node => node.props.accessibilityLabel === label);
    expect(option.props.accessibilityState.selected).toBe(false);
  }
});

test('a private review offers a consent request, personal capsule and delete, without a shared memory write', async () => {
  const page = visible(await open(Report));
  expect(page).toMatch(/邀请 TA 共同查看.*双方同意后才共享.*保存到胶囊.*删除记录/);
  expect(page).not.toContain('存入共同记忆');
});

test('revoked access immediately hides cached report contents from the invitee', async () => {
  const [cached] = createInitialConflictReviewDetails();
  jest.spyOn(mockGuard, 'getReviewDetail').mockReturnValue({
    ...cached,
    share: { status: 'revoked', role: 'invitee', canViewDualSeries: false },
    visibility: 'private',
    summaryText: '缓存中的私密复盘内容',
  });
  const page = visible(await open(Report));
  expect(page).not.toContain('缓存中的私密复盘内容');
  expect(page).not.toContain('关键转折');
  expect(page).not.toContain('保存到胶囊');
});

test('a list-only review offers a detail retry without inventing a curve', async () => {
  const [cached] = createInitialConflictReviewDetails();
  jest.spyOn(mockGuard, 'getReviewDetail').mockReturnValue({ ...cached, id: 'rev-real', series: null });
  const page = await open(Report);
  expect(visible(page)).toContain('沟通变化暂未载入');
  expect(visible(page)).toContain('重新载入');
  // A real summary may itself mention 关键转折点 without a loaded timeline.
  expect(page.queryAll(node => node.children.includes('关键转折'))).toHaveLength(0);
  expect(visible(page)).not.toContain('整体氛围');
});

test('the common-memory action is available to mutually shared real reports', async () => {
  const [cached] = createInitialConflictReviewDetails();
  jest.spyOn(mockGuard, 'getReviewDetail').mockReturnValue({
    ...cached,
    id: 'rev-real',
    share: { status: 'accepted', role: 'owner', canViewDualSeries: true },
    visibility: 'shared',
  });
  const page = await open(Report);
  const [action] = page.queryAll(node => node.props.accessibilityLabel === '存入共同记忆');
  expect(action.props.accessibilityState.disabled).toBe(false);
});

test('irregular samples and six-minute labels share a real-time horizontal scale', () => {
  const axis = reviewTimeScale(1080, 270);
  expect(axis.ticks).toEqual([0, 360, 720, 1080]);
  expect(axis.x(160)).toBe(40);
  expect(axis.x(360)).toBe(90);
  expect(axis.x(720)).toBe(180);
  expect(reviewTimeScale(0, 270).ticks).toEqual([0]);
});

test('a narrow review plot with large time labels keeps both endpoints without crowding', () => {
  const axis = reviewTimeScale(1081, 180, 2);
  expect(axis.ticks).toEqual([0, 1081]);
  expect(axis.x(1081)).toBe(180);
});

test('long button actions can wrap inside a narrow face without losing the end of the label', async () => {
  const label = '提前结束冷静期并与新人配对';
  const page = await open(() => createElement(SecondaryButton, { label }));
  const [text] = page.queryAll(node => node.children.includes(label));
  expect(text.props.numberOfLines).toBeUndefined();
  expect(StyleSheet.flatten(text.props.style)).toMatchObject({ flexShrink: 1, textAlign: 'center' });
});
