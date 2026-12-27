import { afterEach, expect, jest, test } from '@jest/globals';
import { act, type ReactElement } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import Memories from '../app/memories';
import Pairing from '../app/pairing';
import Account from '../app/profile/account';
import { AccessCard } from '../src/components/AccessCard';
import { PrivacyConsentRow } from '../src/components/PrivacyConsentModal';
import { ThemeContext, type ThemeMode } from '../src/theme';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({ useRouter: () => ({}), useFocusEffect: () => {} }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: require('react-native').ScrollView,
}));
jest.mock('../src/components', () => ({
  ...require('../src/components/Buttons'),
  ...require('../src/components/GlassSurface'),
  Screen: require('react-native').View,
  LocalDemoBanner: () => null,
}));
let mockCooldown = 'active';
jest.mock('../src/providers', () => ({
  useAuth: () => ({
    user: { id: 'me', email: 'a@example.com' }, tier: 'paired',
    couple: { partnerNickname: '小满', cooldown: { status: mockCooldown } },
  }),
  useCommonMemories: () => ({
    items: [{ id: '1', kind: 'capsule', title: '回忆', body: '信件', createdAt: '2026-03-01T02:00:00Z' }],
    stats: { total: 1 },
  }),
}));
jest.mock('../src/auth/authClient', () => ({
  ...jest.requireActual<object>('../src/auth/authClient'),
  getConfiguredAuthClient: () => null,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 40, bottom: 48, left: 0, right: 0 }),
}));

let root: Root;
jest.setTimeout(30000);
async function open(content: ReactElement, mode: ThemeMode = 'light', width = 320, fontScale = 1.6) {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 568, scale: 2, fontScale });
  root = createRoot();
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
      {content}
    </ThemeContext.Provider>,
  ));
  return root.container;
}
afterEach(async () => {
  await act(async () => root.unmount());
  mockCooldown = 'active';
  jest.restoreAllMocks();
});

const access = (
  <AccessCard title="登录后即可使用" message="登录并配对后，可与伴侣共同开启麦麦沟通守护。"
    primaryLabel="去登录" dismissLabel="返回首页" onConfirm={jest.fn()} onDismiss={jest.fn()} />
);

// Centered dialogs on a 568dp screen must leave 48dp on each side to clear the navigation bar.
function heightInDp(height: number | string) {
  return typeof height === 'string' ? parseFloat(height) * 568 / 100 : height;
}

function actionDirection(scope: TestInstance, labels: string[]) {
  const buttons = scope.queryAll(node => node.props.accessibilityRole === 'button');
  expect(buttons.map(node => node.props.accessibilityLabel)).toEqual(labels);
  let group = buttons[0].parent!;
  while (!group.queryAll(node => node === buttons[1]).length) group = group.parent!;
  return StyleSheet.flatten(group.props.style)?.flexDirection ?? 'column';
}

test.each(['light', 'dark'] as const)('%s access actions give 返回首页 its own line at 320dp and 160% text', async mode => {
  const page = await open(access, mode);
  expect(actionDirection(page, ['返回首页', '去登录'])).toBe('column');
  const scroll = scrollFor(page, '返回首页');
  expect(scroll).toBeDefined();
  expect(heightInDp(StyleSheet.flatten(scroll.props.style).maxHeight)).toBeLessThanOrEqual(472);
});

async function press(label: string) {
  const [button] = root.container.queryAll(node => node.props.accessibilityLabel === label);
  await act(async () => button.props.onClick({ currentTarget: button, target: button }));
}

function scrollFor(page: TestInstance, label: string) {
  return page.queryAll(node => node.type.includes('ScrollView') &&
    node.queryAll(child => child.props.accessibilityLabel === label).length > 0)[0];
}

test.each([[1, 'row'], [1.15, 'column']] as const)(
  'at 360dp and %p text scale the full early release label has room',
  async (scale, expected) => {
    mockCooldown = 'cooling_down';
    const page = await open(<Pairing />, 'dark', 360, scale);
    const [code] = page.queryAll(node => node.props.accessibilityLabel === '新伴侣的 6 位邀请码');
    await act(async () => code.props.onChangeText('123456'));
    await press('提前结束冷静期并与新人配对');
    const dialog = scrollFor(page, '确认释放并配对');
    expect(actionDirection(dialog, ['再想想', '确认释放并配对'])).toBe(expected);
    await press('再想想');
    expect(scrollFor(page, '确认释放并配对')).toBeUndefined();
  },
);

test.each([
  [Pairing, '解除伴侣绑定', '确认解绑'],
  [Account, '注销账号', '确认注销'],
  [Memories, '从回忆中移除', '确认移除'],
] as const)('%p keeps both confirmation choices reachable by scrolling on a short phone', async (Page, trigger, confirm) => {
  const page = await open(<Page />);
  if (Page === Account) {
    const [password] = page.queryAll(node => node.props.placeholder === '输入当前密码以确认注销');
    await act(async () => password.props.onChangeText('test-password'));
  }
  await press(trigger);
  if (Page === Pairing) await press(confirm);
  const dialog = scrollFor(page, confirm);
  expect(dialog).toBeDefined();
  expect(heightInDp(StyleSheet.flatten(dialog.props.style).maxHeight)).toBeLessThanOrEqual(472);
  expect(dialog.queryAll(node => node.props.accessibilityLabel === '取消')).toHaveLength(1);
  if (Page === Pairing) {
    expect(dialog.queryAll(node => node.children.some(text => String(text).includes('后端地址未配置')))).toHaveLength(1);
  }
  await press('取消');
  expect(scrollFor(page, confirm)).toBeUndefined();
});

test.each(['light', 'dark'] as const)('%s terms stay inside the safe area with an independent reading pane', async mode => {
  const onToggle = jest.fn();
  const page = await open(<PrivacyConsentRow accepted={false} onToggle={onToggle} />, mode);
  const [link] = page.queryAll(node => node.props.accessibilityRole === 'link');
  await act(async () => link.props.onPress());
  const [frame] = page.queryAll(node => node.props.accessibilityViewIsModal);
  const height = heightInDp(StyleSheet.flatten(frame.props.style)?.height);
  expect(height).toBeGreaterThan(0);
  expect(height).toBeLessThanOrEqual(472);
  const [body] = frame.queryAll(node => node.type.includes('ScrollView'));
  expect(body.queryAll(node => node.children.includes('5. 撤回与管理权'))).toHaveLength(1);
  expect(body.queryAll(node => node.props.accessibilityLabel === '我已阅读并同意')).toHaveLength(0);
  await press('关闭条款');
  expect(onToggle).not.toHaveBeenCalled();
});
