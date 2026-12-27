import { expect, test } from '@jest/globals';
import { getButtonStyleContract } from '../src/components/buttonStyles';
import { getSurfaceStyleContract } from '../src/components/surfaceStyles';
import { PEARL_GLOW_TOKENS, THEME_TOKENS } from '../src/theme/tokens';

/**
 * 珍珠暖光 V1.0 规范对齐（只改浅色，深色不动）：
 * 卡片圆角 lg20/xl24/hero28、玻璃内高光柔和、主按钮高48 纵向金渐变
 * + shadow.button(0 4 12 #D29A45/18%)、次按钮描边 #B97930 字 #99510B、
 * 禁用 #EAE1DA/#A79A90 无光晕。
 */
test('light surface radii follow spec scale, dark unchanged', () => {
  expect(getSurfaceStyleContract('L1', 'light').borderRadius).toBe(16);
  expect(getSurfaceStyleContract('L2', 'light').borderRadius).toBe(24);
  expect(getSurfaceStyleContract('L3', 'light').borderRadius).toBe(28);
  expect(getSurfaceStyleContract('L2', 'dark').borderRadius).toBe(28);
  expect(getSurfaceStyleContract('L3', 'dark').borderRadius).toBe(32);
});

test('light glass inner shade and refraction stay soft (no banding strips)', () => {
  expect(THEME_TOKENS.light.cardInnerShade[1]).toBe('rgba(255,255,255,0.18)');
  expect(PEARL_GLOW_TOKENS.glassRefraction.top[0]).toBe('rgba(255,255,255,0.28)');
  expect(PEARL_GLOW_TOKENS.glassRefraction.left[0]).toBe('rgba(255,255,255,0.18)');
  expect(PEARL_GLOW_TOKENS.glassRefraction.bottom[1]).toBe('rgba(255,255,255,0.12)');
  // 边框渐变：白高光只在顶部，外缘落到暖灰 42%，不做对角粗白边
  expect(THEME_TOKENS.light.l2BorderGradient).toEqual([
    'rgba(255,255,255,0.85)',
    'rgba(231,215,201,0.42)',
    'rgba(231,215,201,0.42)',
  ]);
});

test('light card shadow is warm and light on Android elevation', () => {
  const l2 = getSurfaceStyleContract('L2', 'light');
  expect(l2.outerStyle.shadowOpacity).toBe(0.12);
  expect(l2.outerStyle.elevation).toBe(2);
  const l3 = getSurfaceStyleContract('L3', 'light');
  expect(l3.outerStyle.shadowOpacity).toBe(0.14);
  expect(l3.outerStyle.elevation).toBe(3);
  expect(getSurfaceStyleContract('L3', 'dark').outerStyle.elevation).toBe(8);
});

test('light primary button: 48 high, spec button shadow, disabled tokens', () => {
  const c = getButtonStyleContract('primary', 'light');
  expect(c.faceStyle.minHeight).toBe(48);
  expect(c.outerStyle.shadowColor).toBe('#D29A45');
  expect(c.outerStyle.shadowOpacity).toBe(0.18);
  expect(c.outerStyle.shadowRadius).toBe(12);
  expect(c.outerStyle.elevation).toBe(3);
  const d = getButtonStyleContract('primary', 'light', { disabled: true });
  expect(d.gradient).toBeNull();
  expect(d.faceStyle.backgroundColor).toBe('#EAE1DA');
  expect(d.labelColor).toBe('#A79A90');
  expect(d.outerStyle.shadowOpacity).toBe(0);
  expect(d.outerStyle.opacity).toBeUndefined();
  // 深色保持原样
  expect(getButtonStyleContract('primary', 'dark').faceStyle.minHeight).toBe(50);
});

test('light secondary button follows B03 outline spec', () => {
  const c = getButtonStyleContract('secondary', 'light');
  expect(c.faceStyle.backgroundColor).toBe('rgba(255,252,246,0.80)');
  expect(c.faceStyle.borderColor).toBe('rgba(185,121,48,0.55)');
  expect(c.faceStyle.borderTopColor).toBe('rgba(185,121,48,0.55)');
  expect(c.labelColor).toBe('#99510B');
  expect(c.faceStyle.minHeight).toBe(46);
});
