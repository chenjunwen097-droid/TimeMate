/// <reference types="node" />
/**
 * UI v4 票 01：Splash 黑方框回归检查。
 *
 * 根因（inventory.md 已证实）：原生 expo-splash-screen 插件与 JS 层
 * LaunchSplashOverlay 都引用不透明的 assets/icon.png（RGB，四角
 * Alpha=255 且与底色有色差），冷启动时闪现黑色方框；仓库里已有透明底
 * assets/splash-icon.png（RGBA，四角 Alpha=0）但无人引用。底色旧值
 * #1B140F 与全局 baseGradient 起点 #160F09 也不一致。
 *
 * 本测试解码两层实际引用的 PNG，断言四角 Alpha=0，并断言两层引用
 * 同一张透明底 Logo、底色统一 #160F09。只支持 8-bit 非交织的
 * RGB(2)/RGBA(6) PNG——两种候选资产都是这个格式，格式变化时显式抛错，
 * 不悄悄变绿。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { DARK_THEME } from '@/theme/themeTokens';

import appConfig from '../../app.json';

const SPLASH_BACKGROUND = '#160F09';
const TRANSPARENT_LOGO = './assets/splash-icon.png';

function getSplashPluginProps(): { backgroundColor?: string; image?: string } {
  const plugins =
    (appConfig as unknown as { expo?: { plugins?: unknown[] } }).expo?.plugins ?? [];
  const entry = plugins.find(
    (plugin): plugin is [string, { backgroundColor?: string; image?: string }] =>
      Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
  );
  if (!entry) {
    throw new Error('app.json 缺少 expo-splash-screen 插件配置');
  }
  return entry[1];
}

function readMobileFile(relativePath: string): string {
  const fullPath = join(process.cwd(), relativePath);
  if (!existsSync(fullPath)) {
    throw new Error(`文件不存在（请在 apps/mobile 下跑 jest）：${fullPath}`);
  }
  return readFileSync(fullPath, 'utf8');
}

/** JS 遮罩实际 require 的 Logo 资产路径（相对 apps/mobile 根目录）。 */
function getOverlayLogoPath(): string {
  const source = readMobileFile('src/components/LaunchSplashOverlay.tsx');
  const match = source.match(/require\('(\.\.\/\.\.\/assets\/[^']+\.png)'\)/g) ?? [];
  const logoRequire = match.find((entry) => !entry.includes('splash-warm-glow'));
  if (!logoRequire) {
    throw new Error('LaunchSplashOverlay 未 require 任何 Logo 资产');
  }
  return logoRequire
    .replace(/^require\('\.\.\/\.\.\//, './')
    .replace(/'\)$/, '');
}

/** 解码 PNG 并返回四角像素的 Alpha 值（RGB 无 Alpha 通道，视为 255）。 */
function readCornerAlphas(relativePath: string): number[] {
  const fullPath = join(process.cwd(), relativePath);
  if (!existsSync(fullPath)) {
    throw new Error(`Splash 资产不存在：${fullPath}`);
  }
  const buffer = readFileSync(fullPath);
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error(`不是 PNG 文件：${relativePath}`);
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  const idatChunks: Buffer[] = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idatChunks.push(Buffer.from(data));
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `不支持的 PNG 格式（bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}）：${relativePath}`,
    );
  }
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? pixels[y * stride + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft =
        y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) {
        throw new Error(`不支持的 PNG 行过滤器 ${filter}：${relativePath}`);
      }
      pixels[y * stride + x] = (raw[rowStart + x] + predictor) & 0xff;
    }
  }

  const alphaAt = (x: number, y: number): number =>
    channels === 4 ? pixels[y * stride + x * channels + 3] : 255;
  return [
    alphaAt(0, 0),
    alphaAt(width - 1, 0),
    alphaAt(0, height - 1),
    alphaAt(width - 1, height - 1),
  ];
}

describe('UI v4 票 01: Splash 无黑方框（透明底 Logo + 统一底色）', () => {
  it('原生 splash 引用透明底 Logo，四角 Alpha=0', () => {
    const { image } = getSplashPluginProps();
    expect(image).toBe(TRANSPARENT_LOGO);
    expect(readCornerAlphas(image as string)).toEqual([0, 0, 0, 0]);
  });

  it('JS 启动遮罩引用同一张透明底 Logo，四角 Alpha=0', () => {
    const overlayLogo = getOverlayLogoPath();
    expect(overlayLogo).toBe(TRANSPARENT_LOGO);
    expect(readCornerAlphas(overlayLogo)).toEqual([0, 0, 0, 0]);
  });

  it('原生底色统一 #160F09，与全局 baseGradient 起点一致', () => {
    expect(DARK_THEME.bg.baseGradient[0]).toBe(SPLASH_BACKGROUND);
    expect(getSplashPluginProps().backgroundColor).toBe(SPLASH_BACKGROUND);
  });

  it('JS 启动遮罩底色取 baseGradient 起点，与原生同色', () => {
    const source = readMobileFile('src/components/LaunchSplashOverlay.tsx');
    expect(source).toContain('DARK_THEME.bg.baseGradient[0]');
    expect(source).not.toContain('backgroundColor: colors.desk');
  });
});

describe('Splash 原生→JS 无缝衔接（真机录屏瞬移回归）', () => {
  // 根因：原生 Logo 屏幕正中心；JS 遮罩标题在 Logo 下方流式占位
  // （marginTop 16 + 行高 30），把 Logo 顶高 (16+30)/2=23dp。
  // 原生淡出与 JS 交叉时双影错位，看起来像从下面瞬移到上方。
  it('标题绝对定位不占位，Logo 起始位置与原生同为屏幕正中心', () => {
    const source = readMobileFile('src/components/LaunchSplashOverlay.tsx');
    const wordmarkBlock = source.match(/wordmarkWrap:\s*\{[^}]*\}/)?.[0] ?? '';
    expect(wordmarkBlock).toContain("position: 'absolute'");
    expect(wordmarkBlock).not.toContain('marginTop');
  });

  it('上移与标题淡入延迟到原生淡出后，transform/opacity 原生驱动', () => {
    const source = readMobileFile('src/components/LaunchSplashOverlay.tsx');
    expect(source).toContain('withDelay');
    expect(source).toContain('translateY');
    expect(source).toContain('HANDOFF_RISE_DP');
  });
});
