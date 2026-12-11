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

// pngjs 为传递依赖无类型声明，测试内局部 require。
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PNG } = require('pngjs') as {
  PNG: { sync: { read: (buf: Buffer) => { width: number; height: number; data: Buffer } } };
};

const mobileRoot = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(mobileRoot, rel), 'utf8');

describe('1. 双胶囊自适应宽 + 凸面玻璃', () => {
  const home = read('src/app/(tabs)/index.tsx');

  it('胶囊宽度贴合内容：dollPill 无固定 width，右留白去掉', () => {
    const pillStyle = /dollPill: \{([\s\S]*?)\n  \},/.exec(home)?.[1] ?? '';
    expect(pillStyle).not.toMatch(/width:\s*120/);
    expect(pillStyle).not.toMatch(/^\s*width:/m);
    expect(pillStyle).toMatch(/alignSelf: 'flex-start'/);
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
    // 投影层次：胶囊本体带 shadow/elevation（凸起感），非 1px 线。
    const pillStyle = /dollPill: \{([\s\S]*?)\n  \},/.exec(home)?.[1] ?? '';
    expect(pillStyle).toMatch(/shadowOpacity:/);
    expect(pillStyle).toMatch(/elevation:/);
    expect(pillStyle).not.toMatch(/borderWidth: 1/);
    // 深浅两套高光强度（isDark 分支）。
    expect(home).toMatch(/convexHighlightColors/);
  });
});

describe('2. 大爱心清晰化：alpha 平台 + 边缘跳变上限', () => {
  const asset = join(mobileRoot, 'assets/doll/heart-feathered.png');
  const png = PNG.sync.read(readFileSync(asset));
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
