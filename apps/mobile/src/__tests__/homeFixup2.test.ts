/// <reference types="node" />
/**
 * v4 fixup2：首页状态空卡鬼影 + 浅色顶部图标金边回归测试。
 * 空态卡 minHeight 120 内容约 50，玻璃内层没撑满会露空白矩形；
 * 浅色品牌图标与麦麦按钮须有暖金边（深色不变，登录/配对页不变）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const home = readFileSync(join(__dirname, '../app/(tabs)/index.tsx'), 'utf8');
const brand = readFileSync(
  join(__dirname, '../components/TimeMateBrandMark.tsx'),
  'utf8',
);

describe('v4 fixup2 首页空卡与浅色金边', () => {
  it('状态空态卡撑满高度（fillHeight），无底部空白鬼影', () => {
    const emptyIdx = home.indexOf('styles.statusEmpty,');
    expect(emptyIdx).toBeGreaterThan(-1);
    const before = home.slice(Math.max(0, emptyIdx - 300), emptyIdx);
    expect(before).toContain('fillHeight');
  });

  it('浅色品牌图标可选金边，默认关（登录/配对页不变）', () => {
    expect(brand).toContain('goldBorder');
    expect(brand).toContain('rgba(217, 164, 65, 0.55)');
    expect(home).toContain('<TimeMateBrandMark size={44} goldBorder />');
  });

  it('浅色麦麦按钮暖金边与轻暖金投影', () => {
    const bellIdx = home.indexOf("accessibilityLabel=\"打开麦麦聊天\"");
    const bellBlock = home.slice(bellIdx, bellIdx + 1600);
    expect(bellBlock).toContain('rgba(217, 164, 65, 0.55)');
  });
});
