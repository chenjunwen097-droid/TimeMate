import { expect, jest, test } from '@jest/globals';
import type { ReactNode } from 'react';
import CommonMemoriesScreen from '../app/memories';
import EmotionCapsuleScreen from '../app/emotion/capsule';
import CapsuleResultScreen from '../app/emotion/capsule-result';
import { CapsuleSealSheet } from '../src/components/CapsuleSealSheet';
import { CapsuleUnsealSheet } from '../src/components/CapsuleUnsealSheet';
import { createWelcomeDemoCapsule, maskCapsuleForViewer } from '../src/state/capsule';
import { ThemeContext, type ThemeMode } from '../src/theme';

const { renderToStaticMarkup } = require('react-dom/server');
const { JSDOM } = require('jsdom');

// Use the Web controls and accessibility tree, with the native shell and session stubbed.
jest.mock('react-native', () => ({
  ...require('react-native-web'),
  TurboModuleRegistry: jest.requireActual<typeof import('react-native')>('react-native').TurboModuleRegistry,
  Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? children : null,
}));
jest.mock('expo-router', () => ({ useRouter: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: require('react-native-web').View }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-audio', () => ({ RecordingPresets: { HIGH_QUALITY: {} }, useAudioRecorder: () => ({}) }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: require('react-native-web').ScrollView,
}));
jest.mock('../src/media/transcribeClient', () => ({ transcribeAudioUri: jest.fn() }));
jest.mock('../src/auth/authClient', () => ({ getConfiguredAuthClient: () => null }));
jest.mock('lucide-react-native', () => ({
  BookOpen: () => null, ChevronDown: () => null, ChevronLeft: () => null, Clock3: () => null,
  Images: () => null, LockKeyhole: () => null, Mic: () => null, PenLine: () => null, X: () => null,
}));
jest.mock('react-native-svg', () => require('react-native-svg/lib/commonjs/elements.web'));
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: 'paired' }),
  useCommonMemories: () => ({ items: [], stats: { total: 0 } }),
  useCapsules: () => ({
    capsules: [require('../src/state/capsule').createWelcomeDemoCapsule()],
    busyCapsuleIds: new Set(),
    draft: { content: '未寄出的草稿正文', scheduleMode: 'immediate' },
  }),
}));
jest.mock('../src/components', () => ({
  ...require('../src/components/Buttons'),
  ...require('../src/components/GlassSurface'),
  ...require('../src/components/CapsuleArt'),
  ...require('../src/components/CapsuleSealSheet'),
  ...require('../src/components/CapsuleUnsealSheet'),
  Screen: ({ children }: { children: ReactNode }) => children,
  LocalDemoBanner: () => null,
}));

function render(content: ReactNode, mode: ThemeMode = 'light'): DocumentFragment {
  return JSDOM.fragment(renderToStaticMarkup(
    <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
      {content}
    </ThemeContext.Provider>,
  ));
}

test('empty 共同回忆 identifies the active filter and keeps all four categories available', () => {
  const page = render(<CommonMemoriesScreen />);
  expect(page.querySelector('h1')?.textContent).toBe('共同回忆');
  expect(page.querySelector('[aria-pressed="true"]')?.textContent).toBe('全部');
  expect(Array.from(page.querySelectorAll('[aria-pressed="false"]'), item => item.textContent))
    .toEqual(['状态卡片', '情感胶囊', '收藏的话']);
  expect(page.textContent).toContain('暂时还没有这类珍藏');
  expect(page.textContent).toContain('共 0 条');
});

test('情感胶囊 distinguishes the active inbox from 年轮册 without revealing a sealed letter', () => {
  const page = render(<EmotionCapsuleScreen />);
  expect(page.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('TA 寄来的（1）');
  expect(page.querySelector('[role="tab"][aria-selected="false"]')?.textContent).toBe('我寄出的（0）');
  expect(page.querySelector('[aria-expanded="false"]')?.textContent).toContain('年轮册（0）');
  expect(page.textContent).toContain('待拆封');
  expect(page.textContent).not.toContain('欢迎来到情感胶囊');
});

test('试拆封 offers preview separately from sending and starts with the draft closed', () => {
  const page = render(<CapsuleResultScreen />);
  expect(page.querySelector('[role="button"][aria-label="轻点试拆封"]')).not.toBeNull();
  expect(page.querySelector('[role="button"][aria-label="寄出胶囊"]')).not.toBeNull();
  expect(page.textContent).toContain('返回修改');
  expect(page.textContent).not.toContain('未寄出的草稿正文');
});

test('封存 drawer identifies the letter and both send-time options before preview', () => {
  const sheet = render(<CapsuleSealSheet visible onClose={() => {}} onPreview={() => {}} />);
  expect(sheet.querySelector('textarea[aria-label="信件正文"]')).not.toBeNull();
  expect(sheet.querySelector('[aria-pressed="true"]')?.textContent).toBe('立即寄出');
  expect(sheet.querySelector('[aria-pressed="false"]')?.textContent).toBe('定时寄出（3 天内）');
  expect(sheet.textContent).toContain('封存原声（可选，最长 60 秒）');
  expect(sheet.textContent).toContain('预览并封存');
});

test('拆封 identifies the sender but keeps unopened demo content and archiving off the cover', () => {
  const capsule = maskCapsuleForViewer(createWelcomeDemoCapsule(), 'recipient');
  const cover = render(
    <CapsuleUnsealSheet
      visible capsule={capsule} busy={false} notice={null}
      onClose={() => {}} onUnseal={() => {}} onArchive={() => {}}
    />,
  );
  expect(cover.querySelector('h1')?.textContent).toBe('TimeMate 欢迎信');
  expect(cover.textContent).toContain('内置演示');
  expect(cover.textContent).toContain('轻点拆封');
  expect(cover.textContent).not.toMatch(/欢迎来到情感胶囊|收进年轮册|点击收听/);
});
