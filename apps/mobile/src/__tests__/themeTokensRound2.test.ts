import { DARK_THEME, LIGHT_THEME } from '@/theme/themeTokens';

// 第二轮打磨（timemate_ui__1.md §五/§六）新增/更新的 token 断言。
// 灯语路（light.tsx）只读这些字段，不改 themeTokens.ts。
describe('themeTokens round-2 (§五/§六)', () => {
  it('dollLights matches the §六 table in both modes (hardware lamp color)', () => {
    const expected = {
      home: '#FFB067',
      out: '#6FCB9A',
      presleep: '#7C9FD6',
      sleep: '#E09652',
      miss: '#FF9AB0',
      lost: '#8E95A0',
      idle: '#E5C38A',
      dnd: '#A67C96',
    };
    expect(DARK_THEME.dollLights).toEqual(expected);
    expect(LIGHT_THEME.dollLights).toEqual(expected);
  });

  it('dollBreathDurations matches the §六 breathing table (seconds)', () => {
    const expected = {
      home: 5.5,
      out: 4.2,
      presleep: 6.5,
      sleep: 8.0,
      miss: 4.5,
      lost: 6.0,
      idle: 5.5,
      dnd: 7.0,
    };
    expect(DARK_THEME.dollBreathDurations).toEqual(expected);
    expect(LIGHT_THEME.dollBreathDurations).toEqual(expected);
  });

  it('border.specular matches the §五.2 135° mirror highlight triples', () => {
    expect(DARK_THEME.border.specular).toEqual([
      'rgba(240, 216, 184, 0.65)',
      'rgba(210, 175, 130, 0.18)',
      'rgba(255, 210, 150, 0.08)',
    ]);
    expect(LIGHT_THEME.border.specular).toEqual([
      'rgba(255, 255, 255, 0.98)',
      'rgba(255, 248, 238, 0.60)',
      'rgba(230, 198, 165, 0.35)',
    ]);
  });

  it('hero gradient is the §五.4 dark warm triple with locations [0, 0.55, 1]', () => {
    expect(DARK_THEME.hero.gradient).toEqual([
      'rgba(72, 52, 34, 0.86)',
      'rgba(38, 26, 17, 0.90)',
      'rgba(108, 74, 42, 0.78)',
    ]);
    expect(DARK_THEME.hero.locations).toEqual([0, 0.55, 1]);
    expect(LIGHT_THEME.hero.locations).toEqual([0, 0.55, 1]);
    expect(LIGHT_THEME.hero.gradient).toHaveLength(3);
  });

  it('light card surface is brightened and shadows are warm brown (§五.3)', () => {
    expect(LIGHT_THEME.surface.l2).toBe('rgba(255, 252, 248, 0.84)');
    expect(LIGHT_THEME.shadow.card.shadowColor).toBe('#B88450');
    expect(LIGHT_THEME.shadow.card.shadowOpacity).toBe(0.12);
    expect(LIGHT_THEME.shadow.card.shadowRadius).toBe(18);
    expect(LIGHT_THEME.shadow.row.shadowColor).toBe('#B88450');
    expect(LIGHT_THEME.shadow.row.shadowOpacity).toBe(0.08);
    expect(LIGHT_THEME.shadow.row.shadowRadius).toBe(12);
  });

  it('ambientOrbs carry the §五.1 orb colors and opacities', () => {
    expect(DARK_THEME.bg.ambientOrbs).toHaveLength(3);
    expect(DARK_THEME.bg.ambientOrbs.map((o) => [o.color, o.opacity])).toEqual([
      ['#4A331E', 0.78],
      ['#382515', 0.65],
      ['#805B37', 0.52],
    ]);
    expect(LIGHT_THEME.bg.ambientOrbs.map((o) => [o.color, o.opacity])).toEqual([
      ['#F9CFA0', 0.85],
      ['#FCE3C6', 0.65],
      ['#F0C79C', 0.82],
    ]);
    expect(DARK_THEME.bg.baseGradient).toEqual(['#160F09', '#1D140C']);
    expect(LIGHT_THEME.bg.baseGradient).toEqual(['#FEEFDC', '#FBF0E6']);
  });

  it('tabActive is a three-stop honey gradient (§五.5)', () => {
    expect(DARK_THEME.accent.tabActive).toHaveLength(3);
    expect(LIGHT_THEME.accent.tabActive).toHaveLength(3);
    expect(DARK_THEME.accent.cta).toHaveLength(3);
    expect(LIGHT_THEME.accent.cta).toHaveLength(3);
  });
});
