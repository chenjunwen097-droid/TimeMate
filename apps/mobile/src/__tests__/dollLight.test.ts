import {
  BRIGHTNESS_DEFAULT,
  DOLL_BREATHING_SECONDS_SPEC,
  DOLL_LIGHT_COLORS_SPEC,
  HEART_MATRIX_5X5,
  clampBrightnessPercent,
  countLitCells,
  haloOpacityFor,
  haloScaleFor,
  isMatrixRowSymmetric,
  ledBrightness01,
  mixHex,
  pulseHighlightColor,
  pulseHighlightMixAt,
  pulseMultiplierAt,
  resolveBreathSeconds,
  resolveDollLightColor,
  sliderValueFromX,
  sliderXFromValue,
} from '@/components/doll/heartMatrix';
import { DOLL_PRESENCE_LIST, DOLL_PRESENCE_META } from '@/doll/protocol';

describe('爱心点阵矩阵（§六）', () => {
  it('是 5×5 标准对称爱心：16 亮 + 9 暗', () => {
    expect(HEART_MATRIX_5X5).toHaveLength(25);
    expect(HEART_MATRIX_5X5).toEqual([
      0, 1, 0, 1, 0,
      1, 1, 1, 1, 1,
      1, 1, 1, 1, 1,
      0, 1, 1, 1, 0,
      0, 0, 1, 0, 0,
    ]);
    expect(countLitCells(HEART_MATRIX_5X5)).toBe(16);
    expect(25 - countLitCells(HEART_MATRIX_5X5)).toBe(9);
  });

  it('每行左右对称', () => {
    expect(isMatrixRowSymmetric(HEART_MATRIX_5X5)).toBe(true);
    expect(isMatrixRowSymmetric([1, 0, 0, 0, 0].concat(Array(20).fill(0)))).toBe(
      false,
    );
  });

  it('8 种状态共用同一爱心矩阵（仅颜色随状态变）', () => {
    expect(DOLL_PRESENCE_LIST).toHaveLength(8);
    for (const meta of DOLL_PRESENCE_LIST) {
      expect([...DOLL_PRESENCE_META[meta.state].matrix]).toEqual([
        ...HEART_MATRIX_5X5,
      ]);
    }
  });
});

describe('说明书灯色与统一呼吸表（v5）', () => {
  it('灯色表与文档一致', () => {
    expect(DOLL_LIGHT_COLORS_SPEC).toEqual({
      home: '#FFB067',
      out: '#6FCB9A',
      presleep: '#7C9FD6',
      sleep: '#FFB067',
      miss: '#FF9AB0',
      lost: '#585858',
      idle: '#FFB067',
      dnd: '#000000',
    });
  });

  it('呼吸时长表与文档一致', () => {
    // v5 统一口径：App 内 8 态统一周期 4s（固件各态周期不在此表）。
    expect(DOLL_BREATHING_SECONDS_SPEC).toEqual({
      home: 4,
      out: 4,
      presleep: 4,
      sleep: 4,
      miss: 4,
      lost: 4,
      idle: 4,
      dnd: 4,
    });
  });

  it('theme 已是 §六新表时优先用 theme，否则用本地兜底', () => {
    const freshTheme = { ...DOLL_LIGHT_COLORS_SPEC };
    expect(resolveDollLightColor(freshTheme, 'miss')).toBe('#FF9AB0');
    const staleTheme = { ...DOLL_LIGHT_COLORS_SPEC, home: '#F6CA86' };
    expect(resolveDollLightColor(staleTheme, 'miss')).toBe('#FF9AB0');
    expect(resolveDollLightColor(undefined, 'home')).toBe('#FFB067');

    const freshDurations = { ...DOLL_BREATHING_SECONDS_SPEC };
    expect(resolveBreathSeconds(freshDurations, 'sleep')).toBe(4);
    expect(resolveBreathSeconds(undefined, 'sleep')).toBe(4);
  });
});

describe('轻拍脉冲三段时间（§六）', () => {
  it('0ms 无脉冲，300ms 到达 1.45× 峰值', () => {
    expect(pulseMultiplierAt(0)).toBe(1);
    expect(pulseMultiplierAt(-50)).toBe(1);
    expect(pulseMultiplierAt(300)).toBeCloseTo(1.45, 6);
    expect(pulseMultiplierAt(150)).toBeGreaterThan(1);
    expect(pulseMultiplierAt(150)).toBeLessThan(1.45);
  });

  it('300–700ms 高位微颤，始终贴近峰值', () => {
    for (const t of [320, 400, 500, 600, 690]) {
      const value = pulseMultiplierAt(t);
      expect(value).toBeGreaterThanOrEqual(1.45 * 0.96);
      expect(value).toBeLessThanOrEqual(1.45 * 1.04);
    }
  });

  it('700–2200ms 平滑回落，2200ms 后回到 1', () => {
    expect(pulseMultiplierAt(1450)).toBeGreaterThan(1);
    expect(pulseMultiplierAt(1450)).toBeLessThan(1.45);
    expect(pulseMultiplierAt(2100)).toBeGreaterThan(1);
    expect(pulseMultiplierAt(2100)).toBeLessThan(pulseMultiplierAt(1450));
    expect(pulseMultiplierAt(2200)).toBe(1);
    expect(pulseMultiplierAt(5000)).toBe(1);
  });

  it('高光混入：300–700ms 满混，2200ms 后归零', () => {
    expect(pulseHighlightMixAt(0)).toBe(0);
    expect(pulseHighlightMixAt(300)).toBeCloseTo(1, 6);
    expect(pulseHighlightMixAt(500)).toBe(1);
    expect(pulseHighlightMixAt(2200)).toBe(0);
    expect(pulseHighlightMixAt(1450)).toBeGreaterThan(0);
    expect(pulseHighlightMixAt(1450)).toBeLessThan(1);
  });
});

describe('亮度合成与光晕联动（Slider 联动纯函数）', () => {
  it('亮度 68% + 满呼吸 + 无脉冲 = 0.68', () => {
    expect(ledBrightness01(68, 1, null)).toBeCloseTo(0.68, 6);
  });

  it('呼吸谷值下限 0.15、余弦^2.2 曲线（v5 统一口径）', () => {
    expect(ledBrightness01(68, 0, null)).toBeCloseTo(0.68 * 0.15, 6);
    expect(ledBrightness01(68, 0.5, null)).toBeCloseTo(
      0.68 * (0.15 + 0.85 * Math.pow(0.5, 2.2)),
      6,
    );
  });

  it('脉冲峰值 1.45×，绝对亮度封顶 1.0', () => {
    expect(ledBrightness01(68, 1, 300)).toBeCloseTo(0.68 * 1.45, 6);
    expect(ledBrightness01(100, 1, 300)).toBe(1);
    expect(ledBrightness01(100, 1, null)).toBe(1);
  });

  it('亮度 10% 是最暗档，100% 是最亮档', () => {
    expect(ledBrightness01(10, 1, null)).toBeCloseTo(0.1, 6);
    expect(ledBrightness01(5, 1, null)).toBeCloseTo(0.1, 6);
    expect(ledBrightness01(120, 1, null)).toBe(1);
  });

  it('光晕半径与不透明度随亮度单调递增，脉冲时胀大', () => {
    expect(haloScaleFor(10, 1, null)).toBeLessThan(haloScaleFor(68, 1, null));
    expect(haloScaleFor(68, 1, null)).toBeLessThan(haloScaleFor(100, 1, null));
    // v5 票04：轻拍不再 scale 膨胀，脉冲不改变光晕半径。
    expect(haloScaleFor(68, 1, 300)).toBe(haloScaleFor(68, 1, null));
    expect(haloOpacityFor(10, 1, null)).toBeLessThan(haloOpacityFor(100, 1, null));
    expect(haloOpacityFor(68, 1, 300)).toBeGreaterThan(
      haloOpacityFor(68, 1, null),
    );
  });
});

describe('颜色混合与 Slider 换算', () => {
  it('脉冲高光色是灯色向藕粉/暖白的混合', () => {
    expect(pulseHighlightColor('#FFB067')).toBe('rgba(255, 193, 155, 1)');
  });

  it('mixHex 在两端与中点正确', () => {
    expect(mixHex('#FF0000', '#0000FF', 0)).toBe('rgba(255, 0, 0, 1)');
    expect(mixHex('#FF0000', '#0000FF', 1)).toBe('rgba(0, 0, 255, 1)');
    expect(mixHex('#FF0000', '#0000FF', 0.5)).toBe('rgba(128, 0, 128, 1)');
    expect(mixHex('#FFB067', '#FFE4B5', 0.5)).toBe('rgba(255, 202, 142, 1)');
  });

  it('亮度钳制到 10–100，非法值回默认 68', () => {
    expect(clampBrightnessPercent(30)).toBe(30);
    expect(clampBrightnessPercent(9)).toBe(10);
    expect(clampBrightnessPercent(101)).toBe(100);
    expect(clampBrightnessPercent(68.4)).toBe(68);
    expect(clampBrightnessPercent(Number.NaN)).toBe(BRIGHTNESS_DEFAULT);
  });

  it('Slider 坐标与亮度值互为逆换算', () => {
    expect(sliderValueFromX(0, 200)).toBe(10);
    expect(sliderValueFromX(200, 200)).toBe(100);
    expect(sliderValueFromX(100, 200)).toBe(55);
    expect(sliderValueFromX(-20, 200)).toBe(10);
    expect(sliderValueFromX(300, 200)).toBe(100);
    expect(sliderValueFromX(50, 0)).toBe(BRIGHTNESS_DEFAULT);
    expect(sliderXFromValue(10, 200)).toBe(0);
    expect(sliderXFromValue(100, 200)).toBe(200);
    expect(sliderXFromValue(55, 200)).toBe(100);
  });
});
