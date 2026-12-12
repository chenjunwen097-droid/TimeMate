/// <reference types="node" />
/**
 * 真机反馈小修（2026-12-11 22:55）：
 * 1. 首页双胶囊内部右边留白去掉——宽度贴合内容自适应，不固定 120；
 *    玻璃质感要凸起来的玻璃胶囊（凸面高光/边缘折射/投影层次，
 *    深浅双模式，勿 1px 粗糙线、勿对角 banding）。
 * 2. 灯语大爱心清晰一些——羽化保留但心形辨识度提高：alpha 有
 *    高平台（旧资产 max 0.54 全程线性=糊团），边缘跳变仍低
 *    （6 逻辑 px 窗口 alpha 跳变有上限，远离旧硬边台阶）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// PNG 解码只用 Node 内置 zlib（审查：pngjs 是传递依赖幻影依赖，
// 复用 lampAsset.test.ts 先例；只支持 8-bit RGBA 非隔行）。
function decodePngRgba(buffer: Buffer): { width: number; height: number; data: Uint8Array } {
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
      if (chunk[8] !== 8 || chunk[9] !== 6 || chunk[12] !== 0) {
        throw new Error('不支持的 PNG 格式（期望 8-bit RGBA 非隔行）');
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
        const pp = left + up - upLeft;
        const pa = Math.abs(pp - left);
        const pb = Math.abs(pp - up);
        const pc = Math.abs(pp - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) {
        throw new Error(`不支持的 PNG 行过滤器 ${filter}`);
      }
      data[y * stride + i] = (raw[rowStart + i] + predictor) & 0xff;
    }
  }
  return { width, height, data };
}

const mobileRoot = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(mobileRoot, rel), 'utf8');

describe('1. 双胶囊自适应宽 + 凸面玻璃', () => {
  const home = read('src/app/(tabs)/index.tsx');

  it('胶囊宽度贴合内容：dollPill 无固定 width，右留白去掉', () => {
    const pillStyle = /dollPill: \{([\s\S]*?)\n  \},/.exec(home)?.[1] ?? '';
    expect(pillStyle).not.toMatch(/width:\s*120/);
    expect(pillStyle).not.toMatch(/^\s*width:/m);
    expect(pillStyle).toMatch(/alignSelf: 'stretch'/); // 双胶囊等宽（2026-12-12）
    // 内容内边距收紧（左 10 容光晕、右 12 文字呼吸），右侧不再空一大截。
    const content = /dollPillContent: \{([^}]*)\}/.exec(home)?.[1] ?? '';
    expect(content).toMatch(/paddingLeft:/);
    expect(content).toMatch(/paddingRight:/);
  });

  it('凸面玻璃层：顶部凸面高光 + 底部折射反光 + 投影，深浅双模式', () => {
    expect(home).toMatch(/doll-pill-convex-highlight/);
    expect(home).toMatch(/doll-pill-convex-reflect/);
    // 高光/反光是垂直渐变（凸面受光），不对角。
    expect(home).toMatch(/dollPillConvexHighlight/);
    expect(home).toMatch(/dollPillConvexReflect/);
    // 投影层次：只留 GlassSurface theme.shadow.card 一层（审查：勿双重投影）。
    const pillStyle = /dollPill: \{([\s\S]*?)\n  \},/.exec(home)?.[1] ?? '';
    expect(pillStyle).not.toMatch(/shadowOpacity:/);
    expect(home).toMatch(/level=\{2\}/);
    expect(pillStyle).not.toMatch(/borderWidth: 1/);
    // 深浅两套高光强度（theme.mode 分支）。
    expect(home).toMatch(/convexHighlightColors/);
  });
});

describe('2. 大爱心清晰化：alpha 平台 + 边缘跳变上限', () => {
  const asset = join(mobileRoot, 'assets/doll/heart-feathered.png');
  const png = decodePngRgba(readFileSync(asset));
  const alphaAt = (x: number, y: number) =>
    png.data[(y * png.width + x) * 4 + 3] / 255;

  it('alpha 有高平台：max≥0.9 且高 alpha 面积占比显著（心形可辨）', () => {
    let max = 0;
    let plateau = 0;
    let total = 0;
    for (let y = 0; y < png.height; y += 2) {
      for (let x = 0; x < png.width; x += 2) {
        const a = alphaAt(x, y);
        if (a > max) max = a;
        if (a > 0.85) plateau += 1;
        total += 1;
      }
    }
    expect(max).toBeGreaterThanOrEqual(0.9);
    // 旧资产 max 0.54、平台占比 0；清晰版平台应占画面 ≥15%。
    expect(plateau / total).toBeGreaterThanOrEqual(0.15);
  });

  it('边缘仍羽化：6 逻辑 px 窗口 alpha 跳变 ≤0.30（无硬边台阶）', () => {
    // 资产 768 表示 224dp，6dp ≈ 21 资产 px。
    const w = Math.round((6 / 224) * png.width);
    const cy = Math.floor(png.height / 2);
    const cx = Math.floor(png.width / 2);
    let jump = 0;
    for (let x = 0; x + w < png.width; x += 1) {
      jump = Math.max(jump, Math.abs(alphaAt(x + w, cy) - alphaAt(x, cy)));
    }
    for (let y = 0; y + w < png.height; y += 1) {
      jump = Math.max(jump, Math.abs(alphaAt(cx, y + w) - alphaAt(cx, y)));
    }
    expect(jump).toBeLessThanOrEqual(0.3);
    // 同时不能糊到没有边缘：跳变应明显大于旧线性剖面（约 0.03）。
    expect(jump).toBeGreaterThan(0.08);
  });
});

describe('3. 同类审计当批修：亮度滑块光晕硬边', () => {
  it('thumbGlow 用羽化资产染色，不再实心圆 opacity 硬边', () => {
    const slider = read('src/components/doll/BrightnessSlider.tsx');
    expect(slider).toMatch(/amber-glow-soft\.png/);
    expect(slider).not.toMatch(/thumbGlow[\s\S]*?backgroundColor: theme\.accent\.iconGlow/);
  });
});
