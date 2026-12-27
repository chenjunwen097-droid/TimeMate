import { expect, jest, test } from '@jest/globals';
import StatusCardEditorScreen from '../app/emotion/card';
import StatusCardPreviewScreen from '../app/emotion/card-preview';
import { EMOTION_KEYS } from '../src/assets/placeholderSpec';
import { StatusCardEmotionIcon } from '../src/components/StatusCardVisuals';
import { EMOTION_LABELS } from '../src/state/statusCard';
import { ThemeContext } from '../src/theme';

// Use the libraries' Web renderers to inspect actual SVG output in Jest.
jest.mock('react-native', () => ({
  ...require('react-native-web'),
  TurboModuleRegistry: jest.requireActual<typeof import('react-native')>('react-native').TurboModuleRegistry,
}));
jest.mock('react-native-svg', () => require('react-native-svg/lib/commonjs/elements.web'));
// Supply Metro's intrinsic dimensions and a cached source for the Web Image.
jest.mock('../assets/emotions/cozy.png', () => {
  const png = require('node:fs').readFileSync(require.resolve('../assets/emotions/cozy.png'));
  return {
    uri: 'data:image/png;base64,' + png.toString('base64'),
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
  };
});
const { renderToStaticMarkup } = require('react-dom/server');
const { JSDOM } = require('jsdom');

jest.mock('expo-router', () => ({ useRouter: () => ({}) }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('lucide-react-native', () => ({}));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: require('react-native-web').ScrollView,
}));
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: 'guest' }),
  useStatusCards: () => ({ draft: { emotion: 'heartbroken', note: '伤心', photoUrl: null } }),
}));
jest.mock('../src/components', () => ({
  Screen: require('react-native-web').View,
  LocalDemoBanner: () => null,
  IconButton: () => null,
  PrimaryButton: () => null,
  SecondaryButton: () => null,
}));

test('the light status cover renders an accessible, scalable 伤心 illustration immediately', () => {
  const markup = renderToStaticMarkup(
    <ThemeContext.Provider value={{ mode: 'light', setMode() {}, toggleMode() {} }}>
      <StatusCardEmotionIcon emotion="heartbroken" size={48} accessibilityLabel="伤心" />
    </ThemeContext.Provider>,
  );
  const cover: DocumentFragment = JSDOM.fragment(markup);
  const face = cover.querySelector('svg[aria-label="伤心"]');
  expect(face).not.toBeNull();
  expect(face?.getAttribute('width')).toBe('48');
  expect(face?.getAttribute('height')).toBe('48');
  expect(face?.hasAttribute('viewBox')).toBe(true);
  expect(cover.querySelector('img, image')).toBeNull();
  expect(cover.textContent).toBe('');
});

test('the light picker has 12 distinct, labelled expressions that work side by side', () => {
  const markup = renderToStaticMarkup(
    <ThemeContext.Provider value={{ mode: 'light', setMode() {}, toggleMode() {} }}>
      {EMOTION_KEYS.map((emotion) => (
        <StatusCardEmotionIcon
          key={emotion} emotion={emotion} size={30} accessibilityLabel={EMOTION_LABELS[emotion]}
        />
      ))}
    </ThemeContext.Provider>,
  );
  const grid: DocumentFragment = JSDOM.fragment(markup);
  const faces = Array.from(grid.querySelectorAll('svg'));
  expect(faces.map((face) => face.getAttribute('aria-label'))).toEqual([
    '开心', '兴奋', '想念', '平静', '期待', '惬意', '疲惫', '委屈', '伤心', '焦虑', '生气', '迷茫',
  ]);
  expect(grid.querySelector('img, image')).toBeNull();
  const drawings = faces.map((face) =>
    Array.from(face.querySelectorAll('path'), (path) => path.getAttribute('d')).join(' '),
  );
  expect(new Set(drawings).size).toBe(12);
  const ids = Array.from(grid.querySelectorAll('defs [id]'), (item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('a dark picker tile keeps the original PNG within its 30 dp slot', () => {
  const markup = renderToStaticMarkup(
    <ThemeContext.Provider value={{ mode: 'dark', setMode() {}, toggleMode() {} }}>
      <StatusCardEmotionIcon emotion="cozy" size={30} accessibilityLabel="惬意" />
    </ThemeContext.Provider>,
  );
  const tile: DocumentFragment = JSDOM.fragment(markup);
  const image = tile.querySelector('img[alt="惬意"]');
  expect(image?.getAttribute('src')).toMatch(/^data:image\/png/);
  expect(image?.parentElement?.style.width).toBe('30px');
  expect(image?.parentElement?.style.height).toBe('30px');
});

test.each([StatusCardEditorScreen, StatusCardPreviewScreen])(
  'the 伤心 tag in %p uses the mist-blue background and ink from the light home card',
  (Screen) => {
    const markup = renderToStaticMarkup(
      <ThemeContext.Provider value={{ mode: 'light', setMode() {}, toggleMode() {} }}>
        <Screen />
      </ThemeContext.Provider>,
    );
    const page: DocumentFragment = JSDOM.fragment(markup);
    const tag = page.querySelector('svg[width="18"][aria-label="伤心情绪插画"]')?.parentElement;
    expect(tag?.style.backgroundColor).toBe('rgb(216, 234, 248)');
    expect(tag?.querySelector('div')?.style.color).toBe('rgb(63, 100, 132)');
  },
);
