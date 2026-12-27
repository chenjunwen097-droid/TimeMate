import { afterEach, expect, jest, test } from '@jest/globals';
import { act, type ComponentType } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import Login from '../app/(auth)/login';
import Register from '../app/(auth)/register';
import ForgotPassword from '../app/(auth)/forgot-password';
import Edit from '../app/profile/edit';
import Account from '../app/profile/account';
import Settings from '../app/profile/mamai-settings';
import { ThemeContext, type ThemeMode } from '../src/theme';

jest.setTimeout(30000);
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}), useRouter: () => ({}) }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: require('react-native').ScrollView,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/components', () => ({
  ...jest.requireActual<object>('../src/components/Buttons'),
  ...jest.requireActual<object>('../src/components/GlassSurface'),
  ...jest.requireActual<object>('../src/components/Screen'),
}));
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: 'paired', user: { id: 'me', nickname: '音', email: 'a@example.com' } }),
  useGuardReview: () => ({
    guardStatus: 'waiting_partner', myGuardEnabled: true, vocalEmotionEnabled: false, preferences: [],
  }),
}));

let root: Root;
async function open(Page: ComponentType, mode: ThemeMode = 'light') {
  root = createRoot();
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
      <Page />
    </ThemeContext.Provider>,
  ));
  return root.container;
}
afterEach(async () => { await act(async () => root.unmount()); });

test.each([
  [Login, '回到 TimeMate'], [Register, '创建你的账号'], [ForgotPassword, '找回密码'],
  [Edit, '编辑个人资料'], [Account, '账号与安全'], [Settings, '麦麦守护与偏好'],
] as const)('%p exposes its light page heading above the form', async (Page, title) => {
  const page = await open(Page);
  const [heading] = page.queryAll(node => node.props.accessibilityRole === 'header');
  expect(heading?.children).toContain(title);
  expect(StyleSheet.flatten(heading.props.style)).toMatchObject({
    fontSize: 24, lineHeight: 34, color: '#342219',
  });
});

test('the light login field gains a warm focus border only while editing', async () => {
  const page = await open(Login);
  const email = () => page.queryAll(node => node.props.placeholder === 'you@example.com')[0];
  const border = () => StyleSheet.flatten(email().props.style).borderColor;
  const initial = border();
  await act(async () => email().props.onFocus({}));
  expect(border()).toBe('#99510B');
  await act(async () => email().props.onBlur({}));
  expect(border()).toBe(initial);
});

test('profile editing shows one selected, tappable gender option including 不填写', async () => {
  const page = await open(Edit);
  const choices = () => page.queryAll(node => node.props.accessibilityRole === 'radio');
  const checked = () => choices().filter(node => node.props.accessibilityState.checked)
    .map(node => node.props.accessibilityLabel);
  expect(checked()).toEqual(['不填写']);
  const female = choices().find(node => node.props.accessibilityLabel === '女')!;
  expect(StyleSheet.flatten(female.props.style).minHeight).toBeGreaterThanOrEqual(44);
  await act(async () => female.props.onClick({ currentTarget: female, target: female }));
  expect(checked()).toEqual(['女']);
});

test.each([
  [Account, ['修改密码', '我的数据', '注销账号']],
  [Settings, ['麦麦沟通守护', '隐私与能力边界', '语音语气隐式感知', '个人沟通偏好']],
] as const)('%p groups settings under distinct readable section headings', async (Page, names) => {
  const page = await open(Page);
  const sections = page.queryAll(node => node.props.accessibilityRole === 'header').slice(1);
  expect(sections.map(node => node.children.join(''))).toEqual(names);
  for (const section of sections) {
    expect(StyleSheet.flatten(section.props.style)).toMatchObject({ fontSize: 18, lineHeight: 26 });
  }
});

test('login consent is visibly unchecked until the user selects its checkbox', async () => {
  const page = await open(Login);
  const checkbox = () => page.queryAll(node => node.props.accessibilityRole === 'checkbox')[0];
  const box = checkbox();
  expect(box.props.accessibilityState.checked).toBe(false);
  expect(StyleSheet.flatten(box.props.style).borderColor).toBe('#99510B');
  await act(async () => box.props.onClick({ currentTarget: box, target: box }));
  expect(checkbox().props.accessibilityState.checked).toBe(true);
  expect(StyleSheet.flatten(checkbox().props.style).backgroundColor).toBe('#F8CA75');
});

test.each([Login, Register, ForgotPassword, Edit, Account])(
  '%p keeps all light form fields above the frosted background',
  async (Page) => {
    const page = await open(Page);
    const inputs = page.queryAll(node => node.props.placeholder != null);
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      expect(StyleSheet.flatten(input.props.style)).toMatchObject({
        position: 'relative', minHeight: 48, borderRadius: 16, color: '#342219',
      });
    }
  },
);
