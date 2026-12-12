/// <reference types="node" />
/**
 * 光晕修复批（Williams 批准排查报告推荐）：
 * 1. 共享 DollGlowDot：删实心圆芯（守夜黑芯保留），双层光晕参数
 *    对齐首页四组件 BreathingFeatheredAsset（opacity 谷峰约 1:5、
 *    scale 0.70→1.14 / 0.78→1.05），统一呼吸时钟同相位，
 *    原生 amber-glow-soft.png + tintColor，Web radial-gradient+blur。
 * 2. 大爱心方案 A：预烘焙 alpha 羽化资产 + tintColor + 双层呼吸，
 *    删 face 阴影暗晕；守夜轮廓/散点/余烬保留现 SVG/View。
 * 3. 首页双胶囊上下排（上 TA 下你，高 30、宽贴合内容 gap 6），位于麦麦钮
 *    左侧、麦麦钮最右，改用 GlassSurface 删手搓 6 层线，
 *    光晕不被 overflow 裁剪，点任一枚进灯语页。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const mobileRoot = join(__dirname, '../..');
const read = (rel: string) => readFileSync(join(mobileRoot, rel), 'utf8');

describe('1. 共享 DollGlowDot 双层光晕', () => {
  it('组件存在且双层参数对齐四组件比例', () => {
    expect(existsSync(join(mobileRoot, 'src/doll/DollGlowDot.tsx'))).toBe(true);
    const dot = read('src/doll/DollGlowDot.tsx');
    // 外环 Halo / 内核 Core 与 BreathingFeatheredAsset 同数值。
    expect(dot).toMatch(/minOpacity: 0\.08/);
    expect(dot).toMatch(/maxOpacity: 0\.52/);
    expect(dot).toMatch(/minScale: 0\.7\b/);
    expect(dot).toMatch(/maxScale: 1\.14/);
    expect(dot).toMatch(/minOpacity: 0\.14/);
    expect(dot).toMatch(/maxOpacity: 0\.68/);
    expect(dot).toMatch(/minScale: 0\.78/);
    expect(dot).toMatch(/maxScale: 1\.05/);
  });

  it('原生预烘焙 PNG + tintColor 染状态色，Web radial-gradient + blur', () => {
    const dot = read('src/doll/DollGlowDot.tsx');
    expect(dot).toMatch(/amber-glow-soft\.png/);
    expect(dot).toMatch(/tintColor/);
    expect(dot).toMatch(/radial-gradient/);
    expect(dot).toMatch(/blur\(/);
    expect(dot).toMatch(/Platform\.OS === 'web'/);
  });

  it('无实心圆芯：非守夜不渲染纯色圆盘，守夜黑芯保留无光', () => {
    const dot = read('src/doll/DollGlowDot.tsx');
    // 实心芯只允许出现在守夜分支（dnd 判断与 backgroundColor 同处）。
    expect(dot).toMatch(/state === 'dnd'/);
    expect(dot).not.toMatch(/stateDot\b/);
    const solidUses = dot.match(/backgroundColor: color/g) ?? [];
    expect(solidUses.length).toBeLessThanOrEqual(1); // 仅守夜黑芯
  });

  it('统一呼吸时钟同相位 + 想念双脉 + 失联弱光，波形函数带 worklet', () => {
    const dot = read('src/doll/DollGlowDot.tsx');
    expect(dot).toMatch(/breathGainAt/);
    expect(dot).toMatch(/missPulseGainAt/);
    expect(dot).toMatch(/'worklet'/);
    // 不学四卡错峰：无 delayMs / withDelay。
    expect(dot).not.toMatch(/delayMs|withDelay/);
  });

  it('灯语页与首页都改用 DollGlowDot，旧实心芯组件删除', () => {
    const light = read('src/app/doll/light.tsx');
    const home = read('src/app/(tabs)/index.tsx');
    expect(light).toMatch(/DollGlowDot/);
    expect(light).not.toMatch(/function DollStateDot/);
    expect(home).toMatch(/DollGlowDot/);
    expect(home).not.toMatch(/function DollPillDot/);
  });
});

describe('2. 大爱心预烘焙羽化资产（方案 A）', () => {
  it('资产存在：RGB 恒定、alpha 羽化（供 tintColor）', () => {
    const asset = join(mobileRoot, 'assets/doll/heart-feathered.png');
    expect(existsSync(asset)).toBe(true);
    const buf = readFileSync(asset);
    // PNG 魔数。
    expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(buf.length).toBeGreaterThan(2000);
  });

  it('DollBigHeart 用资产 + tintColor 双层呼吸，删阴影暗晕与径向截断心体', () => {
    const heart = read('src/doll/DollBigHeart.tsx');
    expect(heart).toMatch(/heart-feathered\.png/);
    expect(heart).toMatch(/tintColor: color/);
    expect(heart).toMatch(/heart-feather-outer/);
    expect(heart).toMatch(/heart-body-image/);
    // 旧根因删除：face shadow 暗晕 + r=95% 径向渐变心体截断。
    expect(heart).not.toMatch(/shadowOpacity: 0\.28/);
    expect(heart).not.toMatch(/r="95%"/);
    // 守夜轮廓 / 散点 / 余烬保留。
    expect(heart).toMatch(/heart-outline/);
    expect(heart).toMatch(/heart-scattered-dots/);
    expect(heart).not.toMatch(/heart-ember/);
  });
});

describe('3. 首页顶部双胶囊上下排 + GlassSurface', () => {
  const home = read('src/app/(tabs)/index.tsx');

  it('上 TA 下你两枚胶囊，点任一枚进灯语页', () => {
    expect(home).toMatch(/doll-pill-ta/);
    expect(home).toMatch(/doll-pill-you/);
    expect(home.indexOf('doll-pill-ta')).toBeLessThan(home.indexOf('doll-pill-you'));
    expect(home.match(/router\.push\('\/doll\/light'/g)?.length).toBeGreaterThanOrEqual(1);
  });

  it('顺序 Logo 标题 → 双胶囊 → 麦麦钮（麦麦最右）', () => {
    const brand = home.indexOf('TimeMateBrandMark');
    const pills = home.indexOf('doll-pill-ta');
    const mamai = home.indexOf('打开麦麦聊天');
    expect(brand).toBeGreaterThan(-1);
    expect(pills).toBeGreaterThan(brand);
    expect(mamai).toBeGreaterThan(pills);
  });

  it('每枚高 30、宽自适应、gap 6，竖排', () => {
    expect(home).not.toMatch(/dollPill: \{[^}]*width: 120/);
    expect(home).toMatch(/height: 30/);
    expect(home).toMatch(/dollPills: \{[^}]*gap: 6/);
  });

  it('改用 GlassSurface，删 6 层手搓线，光晕不被 overflow 裁剪', () => {
    expect(home).toMatch(/GlassSurface/);
    expect(home).not.toMatch(/doll-pill-glass-sheen/);
    expect(home).not.toMatch(/doll-pill-glass-rim/);
    expect(home).not.toMatch(/doll-pill-glass-reflect/);
    expect(home).not.toMatch(/dollPillTopHighlight/);
    expect(home).not.toMatch(/dollPillBottomShade/);
    // 胶囊容器不裁剪（光晕层在 GlassSurface 外）。
    const pillStyle = /dollPill: \{([^}]*)\}/.exec(home)?.[1] ?? '';
    expect(pillStyle).not.toMatch(/overflow: 'hidden'/);
  });
});
