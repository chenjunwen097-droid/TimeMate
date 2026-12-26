import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { expect, test } from '@jest/globals';
import { getSurfaceStyleContract } from '../src/components/surfaceStyles';
import { PEARL_GLOW_TOKENS, THEME_TOKENS } from '../src/theme/tokens';

const root = join(__dirname, '..');
const sha = (p: string) => createHash('sha256').update(readFileSync(join(root, p))).digest('hex');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

test('dark and light glass borders use the spec one-pixel width', () => {
  const specular = [
    'rgba(240, 216, 184, 0.65)',
    'rgba(210, 175, 130, 0.18)',
    'rgba(255, 210, 150, 0.08)',
  ];
  expect(THEME_TOKENS.dark.l2BorderGradient).toEqual(specular);
  expect(THEME_TOKENS.dark.l3BorderGradient).toEqual(specular);
  expect(getSurfaceStyleContract('L2', 'dark').borderWidth).toBe(1);
  expect(getSurfaceStyleContract('L2', 'light').borderWidth).toBe(1);
  expect(read('src/components/GlassSurface.tsx')).toContain('locations={[0, 0.38, 1]}');
});

test('light bear is byte-identical and quick cards use separate soft glass fills', () => {
  expect(sha('assets/home/artifact-doll-light.png')).toBe(
    '9642ed74fc5659d18c1491f448ae6db1235bf55763935ffd740e1602bdc8dde5',
  );
  const home = read('app/(tabs)/index.tsx');
  expect(home).not.toContain('QuickSilkArc');
  expect(home).toContain('PEARL_GLOW_TOKENS.homeGlass.doll');
  expect(home).toContain('PEARL_GLOW_TOKENS.homeGlass.capsule');
  expect(home).toContain('PEARL_GLOW_TOKENS.mood.miss.bg');
  expect(home).toContain('PEARL_GLOW_TOKENS.mood.happy.bg');
  expect(PEARL_GLOW_TOKENS.homeGlass.doll).not.toEqual(PEARL_GLOW_TOKENS.homeGlass.capsule);
  expect(PEARL_GLOW_TOKENS.homeGlass.emotion.heartbroken[0]).toBe('rgba(216,234,248,0.84)');
});

test('home top pills use 30dp full-radius convex glass, lamp dot untouched', () => {
  const home = read('app/(tabs)/index.tsx');
  expect(home).toContain('height: 30');
  expect(home).toContain('borderRadius: 999');
  expect(home).toContain('doll-pill-convex-highlight');
  expect(home).toContain('doll-pill-convex-reflect');
  expect(home).toContain('<DollGlowDot state={partnerLamp.dotState} size={8} />');
});
