/// <reference types="node" />
/**
 * v4 fixup（B 方案）：首页四图标 + 弹窗胶囊透明底回归测试。
 *
 * 背景：深色胶囊与浅色四图曾是不透明 RGB 方形图，靠 lighten/multiply
 * 混合融底；Web 端混合不生效露方形鬼影。B 方案把五张资产转透明底
 * RGBA、渲染统一 normal，不再依赖混合模式。
 *
 * 断言可观测性质：五张资产 RGBA 且四角 Alpha=0、主体仍有足够不透明
 * 像素（去底没把主体删掉）；首页/弹窗源码无 lighten/multiply 特例；
 * 弹窗胶囊 120dp、占位两行；大爱心无玻璃高光椭圆。
 * PNG 解码同 lampAsset.test.ts（Node 内置 zlib，无新依赖）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const ASSETS = [
  'assets/home/artifact-capsule-dark.png',
  'assets/home/artifact-doll-bear-lamp-light.png',
  'assets/home/artifact-capsule-light.png',
  'assets/home/artifact-diary-light.png',
  'assets/home/artifact-room-lamp-light.png',
];

interface Decoded {
  width: number;
  height: number;
  colorType: number;
  alphaAt: (x: number, y: number) => number;
  opaqueCount: number;
}

function decodePng(buffer: Buffer): Decoded {
  let width = 0;
  let height = 0;
  let colorType = -1;
  const idat: Buffer[] = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      colorType = chunk[9];
      if (chunk[8] !== 8 || chunk[12] !== 0 || (colorType !== 6 && colorType !== 2)) {
        throw new Error(`不支持的 PNG 格式 colorType=${colorType}`);
      }
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(chunk));
    } else if (type === 'IEND') break;
    offset += 12 + length;
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= channels ? data[y * stride + i - channels] : 0;
      const up = y > 0 ? data[(y - 1) * stride + i] : 0;
      const upLeft = y > 0 && i >= channels ? data[(y - 1) * stride + i - channels] : 0;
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
      } else if (filter !== 0) throw new Error(`不支持的过滤器 ${filter}`);
      data[y * stride + i] = (raw[rowStart + i] + predictor) & 0xff;
    }
  }
  const alphaAt = (x: number, y: number) =>
    channels === 4 ? data[(y * width + x) * 4 + 3] : 255;
  let opaqueCount = 0;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) if (alphaAt(x, y) >= 200) opaqueCount += 1;
  return { width, height, colorType, alphaAt, opaqueCount };
}

function loadAsset(path: string): Decoded {
  const full = join(process.cwd(), path);
  if (!existsSync(full)) throw new Error(`资产不存在：${full}`);
  return decodePng(readFileSync(full));
}

function readSource(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('v4 fixup B：图标资产透明底', () => {
  it.each(ASSETS)('%s 是 RGBA 且四角 Alpha=0、主体保留', (path) => {
    const img = loadAsset(path);
    expect(img.colorType).toBe(6);
    expect(img.alphaAt(0, 0)).toBe(0);
    expect(img.alphaAt(img.width - 1, 0)).toBe(0);
    expect(img.alphaAt(0, img.height - 1)).toBe(0);
    expect(img.alphaAt(img.width - 1, img.height - 1)).toBe(0);
    expect(img.opaqueCount).toBeGreaterThan(5000);
  });

  it('首页与弹窗无 lighten/multiply 融底特例', () => {
    const home = readSource('src/app/(tabs)/index.tsx');
    const capsule = readSource('src/app/emotion/capsule.tsx');
    expect(home).not.toContain("'lighten'");
    expect(home).not.toContain("'multiply'");
    expect(capsule).not.toContain("'lighten'");
    expect(capsule).not.toContain("'multiply'");
  });

  it('弹窗胶囊 120dp，占位两行覆盖层垂直居中', () => {
    const capsule = readSource('src/app/emotion/capsule.tsx');
    expect(capsule).toContain('size={120}');
    // 占位文字走覆盖层（不依赖 TextInput placeholder 渲染，Web 会吞 paddingTop 贴顶）
    expect(capsule).toContain('inputPlaceholderOverlay');
    expect(capsule).toContain('按住下方语音按钮录音并转写后，');
    expect(capsule).toContain('文字会出现在这里');
    expect(capsule).not.toContain('inputPlaceholderCentered');
  });

  it('大爱心无玻璃高光椭圆与小白点', () => {
    const heart = readSource('src/components/doll/GlowingHeart.tsx');
    expect(heart).not.toContain('heart-glass-highlight');
    expect(heart).not.toContain('opacity={0.85}');
  });
});
