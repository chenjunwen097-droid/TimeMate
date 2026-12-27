import { afterEach, expect, jest, test } from '@jest/globals';
import { act, createElement, type ComponentType } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root, type TestNode } from 'test-renderer';
import { ThemeContext } from '../src/theme';
import Review from '../app/review';
import Archive from '../app/relationship-profile';
import Report from '../app/review/[id]';
import { createInitialConflictReviewDetails, type PersonalPreference } from '../src/state/guardReview';

jest.setTimeout(30000);

const mockEvidence = jest.fn<() => Promise<{ sufficient_evidence: boolean }>>();
const mockInvite = jest.fn<(onSent?: (invitationId: string) => void) => Promise<boolean>>();
const mockAuth = { tier: 'paired', user: { id: 'me' }, couple: { id: 'couple' } };
const mockMessages: { id: string; invitationAccepted: boolean; invitationExpired?: boolean }[] = [];
const mockPush = jest.fn();
const mockGuard = {
  guardStatus: 'active', reviews: [], evaluations: [], preferences: [] as PersonalPreference[],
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
  useAuth: () => mockAuth,
  useGuardReview: () => mockGuard,
  usePartnerChat: () => ({ messages: mockMessages, sendBilateralInviteMessage: mockInvite }),
}));
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => ({ apiClient: { request: mockEvidence } }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'rev-seed-1' }),
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

let currentRoot: Root | undefined;
async function open(Page: ComponentType) {
  const root = currentRoot ?? createRoot();
  currentRoot = root;
  await act(async () => {
    root.render(createElement(ThemeContext.Provider, {
      value: { mode: 'dark', setMode() {}, toggleMode() {} },
    }, createElement(Page)));
  });
  return root.container;
}
afterEach(async () => {
  await act(async () => currentRoot?.unmount());
  currentRoot = undefined;
  mockGuard.preferences = [];
  mockAuth.user.id = 'me';
  mockAuth.couple.id = 'couple';
  mockMessages.length = 0;
  jest.clearAllMocks();
  jest.restoreAllMocks();
});
function visible(node: TestNode): string {
  return typeof node === 'string' ? node : node.children.map(visible).join('');
}

test('dark review keeps the invitation available when the evidence check blocks generation', async () => {
  mockEvidence.mockResolvedValue({ sufficient_evidence: false });
  const page = await open(Review);
  expect(visible(page)).toMatch(/沟通复盘.*还没有可以复盘的对话.*查看生成条件.*复盘记录.*还没有记录.*邀请 TA 一起聊聊/);
  const [generate] = page.queryAll(n => n.props.accessibilityLabel === '生成复盘');
  const [invite] = page.queryAll(n => n.props.accessibilityLabel === '邀请 TA 一起聊聊');
  expect(generate.props.accessibilityState.disabled).toBe(true);
  expect(invite.props.accessibilityState.disabled).toBe(false);
  const [label] = page.queryAll(n => n.children.includes('邀请 TA 一起聊聊'));
  expect(StyleSheet.flatten(label.props.style).color).toBe('#FFD17B');
});

test('sending an invitation leaves the sender waiting instead of granting entry to a shared space', async () => {
  mockEvidence.mockResolvedValue({ sufficient_evidence: true });
  mockInvite.mockResolvedValue(true);
  const page = await open(Review);
  const [invite] = page.queryAll(n => n.props.accessibilityLabel === '邀请 TA 一起聊聊');
  await act(async () => invite.props.onClick({ target: invite, currentTarget: invite }));
  expect(mockInvite).toHaveBeenCalledTimes(1);
  expect(visible(page)).toContain('邀请已发出');
  expect(visible(page)).not.toContain('进入双边沟通');
  const [waiting] = page.queryAll(n => n.props.accessibilityLabel === '等待 TA 同意');
  expect(waiting.props.accessibilityState.disabled).toBe(true);
  expect(mockPush).not.toHaveBeenCalled();
});

test.each(['user', 'couple'] as const)('only acceptance of this invitation enables entry until the %s changes', async scope => {
  mockEvidence.mockResolvedValue({ sufficient_evidence: false });
  mockInvite.mockImplementation(async onSent => {
    onSent?.('current');
    return true;
  });
  mockMessages.push({ id: 'local-invite-other', invitationAccepted: true });
  let page = await open(Review);
  const [invite] = page.queryAll(n => n.props.accessibilityLabel === '邀请 TA 一起聊聊');
  await act(async () => invite.props.onClick({ target: invite, currentTarget: invite }));
  expect(visible(page)).toContain('等待 TA 同意');
  mockMessages.push({ id: 'local-invite-current', invitationAccepted: true });
  page = await open(Review);
  expect(visible(page)).toContain('进入双边沟通');
  expect(mockPush).not.toHaveBeenCalled();
  const [enter] = page.queryAll(n => n.props.accessibilityLabel === '进入双边沟通');
  await act(async () => enter.props.onClick({ target: enter, currentTarget: enter }));
  expect(mockPush).toHaveBeenCalledWith('/mediation?mode=bilateral');
  expect(mockInvite).toHaveBeenCalledTimes(1);
  mockAuth[scope].id = 'changed';
  page = await open(Review);
  expect(visible(page)).not.toContain('进入双边沟通');
  expect(visible(page)).toContain('邀请 TA 一起聊聊');
});

test('dark archive shows examples apart from saved records and highlights just the selected filter', async () => {
  const page = await open(Archive);
  expect(visible(page)).toMatch(/我的相处偏好.*已记录 0 条.*举个例子.*举个例子.*写下第一条偏好.*近 30 天相处小结.*暂无小结/);
  const [filter] = page.queryAll(n => n.props.onClick && visible(n) === '安抚方式');
  await act(async () => filter.props.onClick({ target: filter, currentTarget: filter }));
  for (const label of ['全部', '沟通偏好', '情绪触发点', '安抚方式']) {
    const [option] = page.queryAll(n => n.props.onClick && visible(n) === label);
    expect(option.props.accessibilityState.selected).toBe(label === '安抚方式');
    const [text] = page.queryAll(n => n.children.includes(label));
    expect(StyleSheet.flatten(text.props.style).color).toBe(label === '安抚方式' ? '#FFD17B' : '#E6CABB');
  }
  const [add] = page.queryAll(n => n.props.accessibilityLabel === '写下第一条偏好');
  await act(async () => add.props.onClick({ target: add, currentTarget: add }));
  expect(visible(page)).toContain('新增个人沟通偏好');
  expect(visible(page)).not.toContain('举个例子');
});

test('a saved personal preference replaces the examples even when another category is empty', async () => {
  mockGuard.preferences = [{
    id: 'manual-entry', category: 'communication_preference', source: 'manual',
    summary: '先等我把话说完。', createdAt: '2026-12-25T12:00:00Z', expiresAt: '2027-02-23T12:00:00Z',
  }];
  const page = await open(Archive);
  expect(visible(page)).toMatch(/已记录 1 条.*编辑.*删除.*先等我把话说完。/);
  expect(visible(page)).not.toContain('举个例子');
  const [filter] = page.queryAll(n => n.props.onClick && visible(n) === '安抚方式');
  await act(async () => filter.props.onClick({ target: filter, currentTarget: filter }));
  expect(visible(page)).toContain('这个分类还没有记录');
  expect(visible(page)).not.toContain('写下第一条偏好');
});

test('dark private report uses the qualitative bands and the actual turning point times', async () => {
  const page = await open(Report);
  expect(visible(page)).toMatch(/示意 · 非真实记录.*仅自己可见.*整体氛围.*各自视角.*双方同意后可看.*沟通中的变化/);
  const bands = { 紧绷: '#643D39', 波动: '#62482D', 平稳: '#314B43' };
  for (const [name, backgroundColor] of Object.entries(bands)) {
    const [label] = page.queryAll(n => n.children.includes(name));
    expect(StyleSheet.flatten(label.props.style).backgroundColor).toBe(backgroundColor);
  }
  expect(visible(page)).toMatch(/关键转折.*00:07.*情绪顶峰.*00:10.*玩偶暂停提示.*00:15.*表达方式转换/);
  const [row] = page.queryAll(n => n.props.onClick && visible(n).includes('玩偶暂停提示'));
  await act(async () => row.props.onClick({ target: row, currentTarget: row }));
  expect(visible(page)).toContain('通过玩偶轻拍触发暂停');
});

test('a dark sample report shows neutral guidance and read-only actions without a shared-memory write', async () => {
  const page = await open(Report);
  expect(visible(page)).toMatch(/麦麦这次的引导.*2 条建议被采用 · 1 条被跳过.*采纳不代表一定有效/);
  for (const label of ['有帮助', '一般', '被打扰']) {
    const [choice] = page.queryAll(n => n.props.accessibilityLabel === label);
    expect(choice.props.accessibilityState).toMatchObject({ disabled: true, selected: false });
  }
  expect(visible(page)).toMatch(/邀请 TA 共同查看.*双方同意后才共享.*保存到胶囊.*删除记录/);
  expect(visible(page)).not.toContain('存入共同记忆');
  const [share] = page.queryAll(n => n.props.accessibilityRole === 'button' && visible(n).includes('邀请 TA 共同查看'));
  expect(share.props.accessibilityState.disabled).toBe(true);
});

test('when a pending invitation expires the review card allows a fresh invitation', async () => {
  mockInvite.mockImplementation(async onSent => { onSent?.('aging'); return true; });
  let page = await open(Review);
  const [invite] = page.queryAll(n => n.props.accessibilityLabel === '邀请 TA 一起聊聊');
  await act(async () => invite.props.onClick({ target: invite, currentTarget: invite }));
  mockMessages.push({ id: 'local-invite-aging', invitationAccepted: false, invitationExpired: true });
  page = await open(Review);
  expect(visible(page)).toContain('邀请已过期');
  expect(visible(page)).toContain('邀请 TA 一起聊聊');
  expect(visible(page)).not.toContain('等待 TA 同意');
});
