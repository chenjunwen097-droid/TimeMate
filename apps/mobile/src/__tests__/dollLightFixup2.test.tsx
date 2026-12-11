/// <reference types="node" />
/**
 * 真机验收修复（Williams 截图）：想念粉框与出门绿框同时亮、
 * 爱心发光偏左且边界感明显。
 * 1. 任意时刻至多一张卡高亮：想念事件期间只亮想念卡，
 *    选中态边框暂时让位；选其他状态立即清想念高亮
 *    （含对方想念呈现的本地抑制）。
 * 2. 爱心径向渐变中心在几何中心，边缘羽化带加宽、
 *    散光晕染到舞台边缘完全融入背景。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const light = readFileSync(join(__dirname, '../app/doll/light.tsx'), 'utf8');
const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');

describe('真机验收修复', () => {
  it('高亮单选：想念事件期间选中态边框让位，不再双框同亮', () => {
    // 旧逻辑 selected || missActive 叠加是双框根因。
    expect(light).not.toMatch(/const highlighted =\s*\n\s*selected \|\|/);
    expect(light).toMatch(/missHighlight/);
    expect(light).toMatch(/selected && !missActive && !incomingMissActive/);
  });

  it('选其他状态立即清想念高亮（含对方想念的本地抑制）', () => {
    expect(light).toMatch(/dismissedMissId/);
    expect(light).toMatch(/clearMissEvent\(\);[\s\S]{0,200}setMyPresence/);
  });

  it('爱心发光中心在几何中心，不偏左上', () => {
    // 光晕修复批：心体改预烘焙羽化资产（几何中心对齐），
    // 散光层径向中心仍在 50%。
    expect(heart).not.toMatch(/cx="38%"/);
    expect(heart).toMatch(/heart-feathered\.png/);
    expect(heart).toMatch(/RadialGradient id=\{glowId\} cx="50%"/);
  });

  it('轻拍传暖只播本地散光：不发想念、不显示送达回执、颜色随当前状态', () => {
    const pat = light.slice(
      light.indexOf('const handlePatWarmth'),
      light.indexOf('const handleBrightnessChange'),
    );
    expect(pat).not.toMatch(/sendPatWarmth|sendMiss|startMissEvent/);
    expect(pat).not.toMatch(/TA 收到了|守夜中，明早/);
    expect(pat).toMatch(/暖意散开了/);
    // 散光颜色=当前显示态色（displayState/lightColor），非固定粉色：
    // DollBigHeart 的 color 由 lightColor 传入，轻拍不切 displayState 到 miss。
    expect(light).toMatch(/color=\{lightColor\}/);
  });

  it('深色舞台卡无对角暗带：不用 L3 三段对角渐变', () => {
    // L3 l3Gradient 中段深色在原生大方卡上形成对角色带（真机截图），
    // 舞台卡降 L2 平面玻璃+角部微光，焦点靠爱心散光本身。
    expect(light).not.toMatch(/GlassCard variant="primary" level=\{3\}/);
    expect(light).toMatch(/GlassCard variant="primary" level=\{2\}/);
  });

  it('边缘羽化：资产 alpha 散到透明、散光融入背景无硬边', () => {
    // 光晕修复批方案 A：旧径向渐变心体（边界截断）已删，
    // 羽化由预烘焙资产 alpha 剖面承担（像素横扫见报告）。
    expect(heart).toMatch(/heart-feathered\.png/);
    expect(heart).not.toMatch(/r="95%"/);
    expect(heart).not.toMatch(/shadowOpacity: 0\.28/);
    // 散光不再在 72% 处截断，晕染到 100% 才归零。
    expect(heart).toMatch(/offset="100%" stopColor=\{color\} stopOpacity=\{0\}/);
    expect(heart).not.toMatch(/offset="72%"/);
  });
});
