/// <reference types="node" />
/**
 * 票 02：深色台灯资产灯泡下方黑斑回归测试。
 *
 * 背景：artifact-room-lamp-dark.png（512×512）灯泡亮核约 x117–295 / y190–269，
 * 其下方本应是透出的暖光光晕，却被做成一整片不透明暗褐块
 * （盘点时 x82–309 / y226–398 内有 22,939 个 alpha≥250 且亮度<80 的像素），
 * 合成到首页卡片底色上就是灯泡下方的黑斑，边缘还是锯齿状硬切。
 *
 * 本测试只断言可观测的资产性质，不锁具体重建算法：
 *  1. 灯泡下方光晕区没有不透明暗像素（黑斑本体）；
 *  2. 光晕没有被整片删掉——仍有足够多的半透明暖色像素（光是透出来的）；
 *  3. 光晕外围纯暗底透明、区内 alpha 过渡平滑（无硬边）；
 *  4. 台灯本体（灯罩/灯泡/灯臂/底座）仍不透明、灯泡亮核仍在。
 *
 * PNG 解码只用 Node 内置 zlib（项目无 PNG 解码依赖，不为测试新增依赖）；
 * 只支持本资产的格式（8-bit RGBA、非隔行），格式变化时显式抛错而不是悄悄变绿。
 * 路径以进程工作目录（apps/mobile，`npm test` 的运行目录）解析，同 dollLightWorklet.test.ts。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const LAMP_PATH = 'assets/home/artifact-room-lamp-dark.png';

/** 灯泡下方光晕区：避开灯罩内壁（y≤~275）、底座顶面（y≥~380）与灯臂（x≥~295）。 */
const GLOW = { x0: 95, x1: 275, y0: 285, y1: 375 };
/** 平滑度检查区：光晕内部，避开与灯体相接的边界。 */
const GLOW_INNER = { x0: 100, x1: 265, y0: 290, y1: 370 };

interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array; // RGBA, row-major
}

function decodePngRgba(buffer: Buffer): RgbaImage {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (buffer.length < 8 || signature.some((byte, i) => buffer[i] !== byte)) {
    throw new Error('不是 PNG 文件');
  }
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      const [bitDepth, colorType, , , interlace] = [
        chunk[8],
        chunk[9],
        chunk[10],
        chunk[11],
        chunk[12],
      ];
      if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
        throw new Error(
          `不支持的 PNG 格式 bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}（期望 8-bit RGBA 非隔行）`,
        );
      }
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(chunk));
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= 4 ? data[y * stride + i - 4] : 0;
      const up = y > 0 ? data[(y - 1) * stride + i] : 0;
      const upLeft = y > 0 && i >= 4 ? data[(y - 1) * stride + i - 4] : 0;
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
        throw new Error(`不支持的 PNG 行过滤器 ${filter}`);
      }
      data[y * stride + i] = (raw[rowStart + i] + predictor) & 0xff;
    }
  }
  return { width, height, data };
}

function loadLamp(): RgbaImage {
  const fullPath = join(process.cwd(), LAMP_PATH);
  if (!existsSync(fullPath)) {
    throw new Error(`台灯资产不存在（请在 apps/mobile 下跑 jest）：${fullPath}`);
  }
  return decodePngRgba(readFileSync(fullPath));
}

function pixel(image: RgbaImage, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('票02 台灯黑斑：深色台灯资产灯泡下方透明度', () => {
  const lamp = loadLamp();

  it('资产尺寸保持 512×512', () => {
    expect(lamp.width).toBe(512);
    expect(lamp.height).toBe(512);
  });

  it('灯泡下方光晕区没有不透明暗像素块（黑斑）', () => {
    let opaqueDark = 0;
    for (let y = GLOW.y0; y <= GLOW.y1; y += 1) {
      for (let x = GLOW.x0; x <= GLOW.x1; x += 1) {
        const [r, g, b, a] = pixel(lamp, x, y);
        if (a >= 200 && luminance(r, g, b) < 80) opaqueDark += 1;
      }
    }
    expect(opaqueDark).toBe(0);
  });

  it('光晕仍在：区内有足够多的半透明暖色像素（不是整片删掉）', () => {
    let warmGlow = 0;
    for (let y = GLOW.y0; y <= GLOW.y1; y += 1) {
      for (let x = GLOW.x0; x <= GLOW.x1; x += 1) {
        const [r, g, b, a] = pixel(lamp, x, y);
        if (a >= 20 && a <= 180 && r > 150 && r > g && g > b) warmGlow += 1;
      }
    }
    expect(warmGlow).toBeGreaterThan(1000);
  });

  it('光晕外围纯暗底透明', () => {
    // 黑斑旧边缘外侧采样点：左缘、左下、右缘（修复前 alpha 分别为 255/4/255）。
    expect(pixel(lamp, 90, 320)[3]).toBeLessThanOrEqual(30);
    expect(pixel(lamp, 100, 360)[3]).toBeLessThanOrEqual(30);
    expect(pixel(lamp, 280, 320)[3]).toBeLessThanOrEqual(30);
    // 画布四角全透明。
    expect(pixel(lamp, 0, 0)[3]).toBe(0);
    expect(pixel(lamp, 511, 0)[3]).toBe(0);
    expect(pixel(lamp, 0, 511)[3]).toBe(0);
    expect(pixel(lamp, 511, 511)[3]).toBe(0);
  });

  it('光晕区 alpha 过渡平滑，无锯齿硬边', () => {
    let maxJump = 0;
    for (let y = GLOW_INNER.y0; y <= GLOW_INNER.y1; y += 1) {
      for (let x = GLOW_INNER.x0; x <= GLOW_INNER.x1; x += 1) {
        const a = pixel(lamp, x, y)[3];
        maxJump = Math.max(
          maxJump,
          Math.abs(a - pixel(lamp, x + 1, y)[3]),
          Math.abs(a - pixel(lamp, x, y + 1)[3]),
        );
      }
    }
    expect(maxJump).toBeLessThanOrEqual(60);
  });

  it('台灯本体保留：灯罩/灯泡/灯臂/底座仍不透明，灯泡亮核仍在', () => {
    expect(pixel(lamp, 210, 170)[3]).toBeGreaterThanOrEqual(250); // 灯罩
    expect(pixel(lamp, 205, 240)[3]).toBeGreaterThanOrEqual(250); // 灯泡
    expect(pixel(lamp, 380, 250)[3]).toBeGreaterThanOrEqual(250); // 灯臂（原图 251）
    expect(pixel(lamp, 280, 425)[3]).toBeGreaterThanOrEqual(250); // 底座
    let brightCore = 0;
    for (let y = 190; y <= 275; y += 1) {
      for (let x = 110; x <= 300; x += 1) {
        const [r, g, b, a] = pixel(lamp, x, y);
        if (a >= 200 && luminance(r, g, b) > 200) brightCore += 1;
      }
    }
    expect(brightCore).toBeGreaterThan(2000);
  });
});
