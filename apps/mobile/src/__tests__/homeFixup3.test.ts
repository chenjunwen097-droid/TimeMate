/// <reference types="node" />
/**
 * v4 fixup3：浅色顶部两图标底色换浅主题色 + 灯语删英文/在家想念互换
 * + 首页胶囊灯点颜色对齐 dollLights 新色表。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOLL_PRESENCE_LIST, DOLL_PRESENCE_META } from '@/doll/protocol';

const home = readFileSync(join(__dirname, '../app/(tabs)/index.tsx'), 'utf8');
const brand = readFileSync(
  join(__dirname, '../components/TimeMateBrandMark.tsx'),
  'utf8',
);

describe('v4 fixup3 灯语文案与顺序', () => {
  it('8 态 label 只留中文，无英文', () => {
    const labels = Object.values(DOLL_PRESENCE_META).map((m) => m.label);
    expect(labels).toEqual([
      '在家',
      '出门',
      '睡前',
      '入睡',
      '想念',
      '失联',
      '待配对',
      '守夜',
    ]);
    for (const label of labels) expect(label).not.toMatch(/[a-z]/i);
  });

  it('展示顺序：想念与在家互换，其余不动', () => {
    expect(DOLL_PRESENCE_LIST.map((m) => m.state)).toEqual([
      'miss',
      'out',
      'presleep',
      'sleep',
      'home',
      'lost',
      'idle',
      'dnd',
    ]);
  });
});

describe('v4 fixup3 浅色顶部图标底色', () => {
  it('品牌图标仅 goldBorder（首页）时底色 #FCEFD9，默认仍 #FFFDF9', () => {
    expect(brand).toContain("goldBorder ? '#FCEFD9' : '#FFFDF9'");
  });

  it('首页浅色麦麦框底色 #FCEFD9', () => {
    const bellIdx = home.indexOf('accessibilityLabel="打开麦麦聊天"');
    const bellBlock = home.slice(bellIdx, bellIdx + 1600);
    expect(bellBlock).toContain("backgroundColor: '#FCEFD9'");
    expect(bellBlock).not.toContain('#FFFDF9');
  });
});

describe('v4 fixup3 首页胶囊灯点颜色', () => {
  it('灯点颜色来自 theme.dollLights，不再用旧 ledColor', () => {
    expect(home).toContain('theme.dollLights[pillLeftState]');
    expect(home).toContain('theme.dollLights[pillRightState]');
    expect(home).not.toContain('partnerMeta.ledColor');
  });
});
