/// <reference types="node" />
/**
 * capsule-sea-v6 票05：点击两段——panorama → focused → unseal。
 * 首点推近不拆封、再点/主钮拆封或查看、空白/关闭/Android 返回回全景、
 * 切 tab/开抽屉先回全景、减少动态淡入淡出、信息条无障碍焦点。
 * 纯年龄分层已落地：拆完熄光、层由年龄定（海面胶囊拆后仍在海面）。
 */
import { act, fireEvent, render } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BackHandler, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CapsuleScreen from '@/app/emotion/capsule';
import {
  CAPSULE_FOCUS_DURATION_MS,
  CAPSULE_FOCUS_SCALE,
  capsuleFocusMotion,
  capsuleFocusTransform,
} from '@/components/emotion/CapsuleBottleView';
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

const read = (rel: string) => readFileSync(join(__dirname, rel), 'utf8');
const screenSource = read('../app/emotion/capsule.tsx');

async function renderCapsule() {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrototypeProvider>
        <CapsuleScreen />
      </PrototypeProvider>
    </SafeAreaProvider>,
  );
}

const UNOPENED = '林屿的情感胶囊，42秒，未拆封';
const OPENED = '林屿的情感胶囊，18秒，已拆封';
const ARCHIVED = '林屿的情感胶囊，55秒，已归档';

describe('票05 推近变换与减少动态路径', () => {
  it('约 2.2 倍 / 450ms 缓出；其余降透明微缩退后', () => {
    expect(CAPSULE_FOCUS_SCALE).toBeCloseTo(2.2);
    expect(CAPSULE_FOCUS_DURATION_MS).toBe(450);
    expect(screenSource).toMatch(/Easing\.out/);

    const focused = capsuleFocusTransform({
      focus: 'focused',
      progress: 1,
      translateX: 40,
      translateY: -90,
      reduceMotion: false,
    });
    expect(focused.scale).toBeCloseTo(2.2);
    expect(focused.translateX).toBe(40);
    expect(focused.translateY).toBe(-90);
    expect(focused.opacity).toBe(1);

    const receded = capsuleFocusTransform({
      focus: 'receded',
      progress: 1,
      translateX: 0,
      translateY: 0,
      reduceMotion: false,
    });
    expect(receded.opacity).toBeLessThan(0.5);
    expect(receded.scale).toBeLessThan(1);

    const panorama = capsuleFocusTransform({
      focus: 'panorama',
      progress: 0,
      translateX: 40,
      translateY: -90,
      reduceMotion: false,
    });
    expect(panorama).toEqual({ opacity: 1, scale: 1, translateX: 0, translateY: 0 });
  });

  it('减少动态：推近改淡入淡出，无缩放位移', () => {
    expect(capsuleFocusMotion(true)).toMatchObject({
      mode: 'fade',
      focusedScale: 1,
      translateToCenter: false,
    });
    expect(capsuleFocusMotion(false)).toMatchObject({
      mode: 'zoom',
      focusedScale: 2.2,
      translateToCenter: true,
    });
    const faded = capsuleFocusTransform({
      focus: 'focused',
      progress: 0.5,
      translateX: 40,
      translateY: -90,
      reduceMotion: true,
    });
    expect(faded.scale).toBe(1);
    expect(faded.translateX).toBe(0);
    expect(faded.translateY).toBe(0);
    expect(faded.opacity).toBeCloseTo(0.5);
    // 检测路径与海景时钟一致：Web 媒体查询 + 原生 Reduce Motion。
    expect(screenSource).toContain('prefers-reduced-motion');
    expect(screenSource).toContain('isReduceMotionEnabled');
  });
});

describe('票05 状态机 panorama → focused → unseal', () => {
  it('首点只推近出信息条，不标记已拆封、不开拆封浮层', async () => {
    const screen = await renderCapsule();
    const glowBefore = screen.queryAllByTestId('capsule-glow').length;

    await fireEvent.press(screen.getByLabelText(UNOPENED));

    const info = screen.getByTestId('capsule-focus-info');
    expect(info).toBeTruthy();
    expect(screen.getByText(/林屿 · 00:42 ·/)).toBeTruthy();
    expect(screen.getByText('未拆封')).toBeTruthy();
    expect(screen.getByText(/演示胶囊/)).toBeTruthy();
    expect(screen.getByText('拆开这枚胶囊')).toBeTruthy();
    expect(screen.queryByText('在玩偶上听')).toBeNull();
    // 首点不拆封：标签仍未拆封、光晕不熄。
    expect(screen.getByLabelText(UNOPENED)).toBeTruthy();
    expect(screen.queryAllByTestId('capsule-glow').length).toBe(glowBefore);
    // 无障碍：信息条可聚焦汇总 + 关闭钮可达。
    expect(screen.getByLabelText(/胶囊信息.*林屿.*42秒.*未拆封/)).toBeTruthy();
    expect(screen.getByLabelText('返回全景')).toBeTruthy();
    expect(screenSource).toContain('setAccessibilityFocus');
  });

  it('再点胶囊本体拆封；关浮层后熄光、纯年龄仍在海面', async () => {
    const screen = await renderCapsule();
    const glowBefore = screen.queryAllByTestId('capsule-glow').length;
    expect(screen.getByText(/海面 · 新到 2\/8/)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(UNOPENED));
    await fireEvent.press(screen.getByLabelText(UNOPENED));
    expect(screen.getByText('在玩偶上听')).toBeTruthy();
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();

    await fireEvent.press(screen.getByText('先收起来，稍后再听'));
    expect(screen.getByLabelText('林屿的情感胶囊，42秒，已拆封')).toBeTruthy();
    expect(screen.queryAllByTestId('capsule-glow').length).toBe(glowBefore - 1);
    // 纯年龄分层：72h 内拆完仍在海面，不因拆封入浅滩。
    expect(screen.getByText(/海面 · 新到 2\/8/)).toBeTruthy();
  });

  it('信息条主钮与再点等价；已拆/归档为打开查看，标签不分听没听', async () => {
    const screen = await renderCapsule();

    await fireEvent.press(screen.getByLabelText(OPENED));
    expect(screen.getByText('已拆封')).toBeTruthy();
    expect(screen.queryByText(/已听|未听/)).toBeNull();
    expect(screen.getByText('打开查看')).toBeTruthy();
    await fireEvent.press(screen.getByText('打开查看'));
    expect(screen.getByText('在玩偶上听')).toBeTruthy();
    await fireEvent.press(screen.getByText('先收起来，稍后再听'));

    await fireEvent.press(screen.getByLabelText(ARCHIVED));
    expect(screen.getByText('已归档')).toBeTruthy();
    expect(screen.queryByText(/已听|未听/)).toBeNull();
    expect(screen.getByText('打开查看')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(ARCHIVED));
    expect(screen.getByText('在玩偶上听')).toBeTruthy();
  });

  it('点空白与关闭钮拉回全景，不改拆封状态', async () => {
    const screen = await renderCapsule();

    await fireEvent.press(screen.getByLabelText(UNOPENED));
    await fireEvent.press(screen.getByTestId('capsule-focus-blank'));
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
    expect(screen.getByLabelText(UNOPENED)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(UNOPENED));
    await fireEvent.press(screen.getByLabelText('返回全景'));
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
    expect(screen.getByLabelText(UNOPENED)).toBeTruthy();
  });

  it('Android 返回键：推近态拉回全景，全景态不拦截', async () => {
    const originalOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    let handler: (() => boolean) | null = null;
    const spy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, fn) => {
        handler = fn as () => boolean;
        return { remove: jest.fn() } as ReturnType<typeof BackHandler.addEventListener>;
      });
    try {
      const screen = await renderCapsule();
      expect(handler).not.toBeNull();

      let handledPanorama = true;
      await act(async () => {
        handledPanorama = handler!();
      });
      expect(handledPanorama).toBe(false);

      await fireEvent.press(screen.getByLabelText(UNOPENED));
      expect(screen.getByTestId('capsule-focus-info')).toBeTruthy();
      let handledFocused = false;
      await act(async () => {
        handledFocused = handler!();
      });
      expect(handledFocused).toBe(true);
      expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
      expect(screen.getByLabelText(UNOPENED)).toBeTruthy();
    } finally {
      spy.mockRestore();
      Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
    }
  });

  it('推近中切 tab / 开录音抽屉：先回全景不叠层', async () => {
    const screen = await renderCapsule();

    await fireEvent.press(screen.getByLabelText(UNOPENED));
    await fireEvent.press(screen.getByText('我寄出的'));
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
    await fireEvent.press(screen.getByText('TA 寄来的海'));
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
    expect(screen.getByLabelText(UNOPENED)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(UNOPENED));
    expect(screen.getByTestId('capsule-focus-info')).toBeTruthy();
    await fireEvent.press(screen.getByText('封存一枚新胶囊'));
    expect(screen.getByText('先录一段语音给我')).toBeTruthy();
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
    await fireEvent.press(screen.getAllByLabelText('关闭录音抽屉')[0]);
    expect(screen.queryByTestId('capsule-focus-info')).toBeNull();
  });
});
