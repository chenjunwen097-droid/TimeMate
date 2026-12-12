/// <reference types="node" />
/**
 * 灯语视觉新方向（2026-12-12 Williams 定，取代「灯点无实心芯、
 * 爱心纯羽化糊边」旧口径）：大爱心改 3D 柔光体积资产（灰度光影
 * 烘焙、运行时染色、核心跟随状态色更亮、顶部高光、边缘羽化）；
 * 入睡删心内三点，余烬靠更暗更小、呼吸幅度压缩；8 灯点中心核
 * 更清晰明亮+外围光晕；首页双胶囊等宽。守夜全黑、失联暗灰、
 * 同一呼吸时钟、想念双脉语义不变。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { dollHeartGainAt } from '@/doll/DollBigHeart';
import {
  DOLL_GLOW_CORE_LIGHT,
  DOLL_GLOW_HALO_LIGHT,
  DOLL_GLOW_KERNEL,
  DOLL_GLOW_KERNEL_LIGHT,
} from '@/doll/DollGlowDot';
import {
  DOLL_CORE_COLORS,
  DOLL_GLOW_COLORS,
  DOLL_STATE_LIGHT_COLORS,
} from '@/doll/coreColors';

function decodePngRgba(buffer: Buffer): {
  width: number;
  height: number;
  data: Uint8Array;
} {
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

describe('3D 柔光爱心资产', () => {
  const assetPath = join(mobileRoot, 'assets/doll/heart-3d-amber.png');

  it('五色资产齐全（tintColor 丢光影，按状态色预烘焙）', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink', 'grey']) {
      expect(
        existsSync(join(mobileRoot, `assets/doll/heart-3d-${name}.png`)),
      ).toBe(true);
    }
    const png = decodePngRgba(readFileSync(assetPath));
    expect(png.width).toBeGreaterThanOrEqual(512);
  });

  it('体积感：中心核心比底部尖端亮、顶部瓣面有高光、凹口清晰、边缘羽化无硬边', () => {
    const png = decodePngRgba(readFileSync(assetPath));
    const { width: w, height: h, data } = png;
    const lumAt = (x: number, y: number) =>
      0.299 * data[(y * w + x) * 4] +
      0.587 * data[(y * w + x) * 4 + 1] +
      0.114 * data[(y * w + x) * 4 + 2];
    const alphaAt = (x: number, y: number) => data[(y * w + x) * 4 + 3] / 255;
    const meanLum = (cx: number, cy: number, r: number) => {
      let sum = 0;
      let count = 0;
      for (let y = cy - r; y <= cy + r; y += 4) {
        for (let x = cx - r; x <= cx + r; x += 4) {
          if (alphaAt(x, y) > 0.5) {
            sum += lumAt(x, y);
            count += 1;
          }
        }
      }
      return count ? sum / count : 0;
    };
    const cx = Math.floor(w / 2);
    // 中心核心（几何中心略上）明显亮于底部尖端区。本体已与浅色
    // 一致（2026-12-12 晚），核心-尖端差同浅色口径 ≥15（旧深色
    // 压暗版 ≥25）。
    const core = meanLum(cx, Math.floor(h * 0.44), Math.floor(w * 0.07));
    const tip = meanLum(cx, Math.floor(h * 0.78), Math.floor(w * 0.05));
    expect(core - tip).toBeGreaterThanOrEqual(15);
    // 顶部左瓣高光亮于左侧中段。
    const lobe = meanLum(
      Math.floor(w * 0.33),
      Math.floor(h * 0.27),
      Math.floor(w * 0.06),
    );
    const side = meanLum(
      Math.floor(w * 0.2),
      Math.floor(h * 0.52),
      Math.floor(w * 0.05),
    );
    expect(lobe - side).toBeGreaterThanOrEqual(12);
    // 凹口：alpha 0.5 轮廓中心比瓣顶深 ≥40 资产 px。
    const topContour = (x: number) => {
      for (let y = 0; y < h; y += 1) {
        if (alphaAt(x, y) > 0.5) return y;
      }
      return h;
    };
    const lobeTop = Math.min(
      topContour(cx - Math.floor(w * 0.16)),
      topContour(cx + Math.floor(w * 0.16)),
    );
    expect(topContour(cx) - lobeTop).toBeGreaterThanOrEqual(40);
    // 边缘羽化：相邻像素 alpha 跳变 ≤0.12（无硬边）。
    let maxJump = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 1; x < w; x += 2) {
        maxJump = Math.max(maxJump, Math.abs(alphaAt(x, y) - alphaAt(x - 1, y)));
      }
    }
    expect(maxJump).toBeLessThanOrEqual(0.12);
  });
});

describe('浅色模式爱心资产（2026-12-12 Williams：深色版在白底暗沉，浅色单独一版）', () => {
  const stats = (name: string) => {
    const png = decodePngRgba(
      readFileSync(join(mobileRoot, `assets/doll/${name}.png`)),
    );
    const { width: w, height: h, data } = png;
    let bodySum = 0;
    let bodyCount = 0;
    let edgeSum = 0;
    let edgeCount = 0;
    for (let i = 0; i < w * h; i += 1) {
      const alpha = data[i * 4 + 3] / 255;
      const lum =
        0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
      if (alpha > 0.5) {
        bodySum += lum;
        bodyCount += 1;
      }
      if (alpha > 0.35 && alpha < 0.65) {
        edgeSum += lum;
        edgeCount += 1;
      }
    }
    return {
      png,
      bodyMean: bodySum / bodyCount,
      edgeMean: edgeSum / edgeCount,
    };
  };

  it('五色浅色版资产齐全，且深浅本体明度一致（2026-12-12 晚 Williams 改口径：深色第二层偏暗，效果要和浅色一样）', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink', 'grey']) {
      expect(
        existsSync(join(mobileRoot, `assets/doll/heart-3d-${name}-light.png`)),
      ).toBe(true);
      const dark = stats(`heart-3d-${name}`);
      const light = stats(`heart-3d-${name}-light`);
      // 旧口径深色版 body 95–152、边缘 40–86，第二层偏暗；
      // 新口径深色本体与浅色同明度同鲜艳，差距只许小容差。
      expect(Math.abs(light.bodyMean - dark.bodyMean)).toBeLessThanOrEqual(8);
      expect(Math.abs(light.edgeMean - dark.edgeMean)).toBeLessThanOrEqual(8);
    }
  });

  it('浅色版保留体积感：核心亮于尖端、凹口清晰、边缘羽化无硬边', () => {
    const { png } = stats('heart-3d-amber-light');
    const { width: w, height: h, data } = png;
    const lumAt = (x: number, y: number) =>
      0.299 * data[(y * w + x) * 4] +
      0.587 * data[(y * w + x) * 4 + 1] +
      0.114 * data[(y * w + x) * 4 + 2];
    const alphaAt = (x: number, y: number) => data[(y * w + x) * 4 + 3] / 255;
    const meanLum = (cx: number, cy: number, r: number) => {
      let sum = 0;
      let count = 0;
      for (let y = cy - r; y <= cy + r; y += 4) {
        for (let x = cx - r; x <= cx + r; x += 4) {
          if (alphaAt(x, y) > 0.5) {
            sum += lumAt(x, y);
            count += 1;
          }
        }
      }
      return count ? sum / count : 0;
    };
    const cx = Math.floor(w / 2);
    const core = meanLum(cx, Math.floor(h * 0.44), Math.floor(w * 0.07));
    const tip = meanLum(cx, Math.floor(h * 0.78), Math.floor(w * 0.05));
    expect(core - tip).toBeGreaterThanOrEqual(15);
    const topContour = (x: number) => {
      for (let y = 0; y < h; y += 1) {
        if (alphaAt(x, y) > 0.5) return y;
      }
      return h;
    };
    const lobeTop = Math.min(
      topContour(cx - Math.floor(w * 0.16)),
      topContour(cx + Math.floor(w * 0.16)),
    );
    expect(topContour(cx) - lobeTop).toBeGreaterThanOrEqual(40);
    let maxJump = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 1; x < w; x += 2) {
        maxJump = Math.max(maxJump, Math.abs(alphaAt(x, y) - alphaAt(x - 1, y)));
      }
    }
    expect(maxJump).toBeLessThanOrEqual(0.12);
  });

  it('DollBigHeart 按主题选资产：浅色用 -light 版、深色用原版', () => {
    const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');
    expect(heart).toMatch(/heart-3d-amber-light\.png/);
    expect(heart).toMatch(/heart-3d-pink-light\.png/);
    expect(heart).toMatch(/isDark/);
  });
});

describe('深浅形态统一与浅色再变浅（2026-12-12 Williams：内部光形不规则、深浅形态不统一、浅色仍太深）', () => {
  const load = (name: string) =>
    decodePngRgba(readFileSync(join(mobileRoot, `assets/doll/${name}.png`)));
  const lumOf = (data: Uint8Array, i: number) =>
    0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];

  it('深浅同几何同 alpha：逐像素 alpha 差异为 0', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink', 'grey']) {
      const dark = load(`heart-3d-${name}`);
      const light = load(`heart-3d-${name}-light`);
      expect(light.width).toBe(dark.width);
      expect(light.height).toBe(dark.height);
      let maxDiff = 0;
      for (let i = 0; i < dark.width * dark.height; i += 1) {
        maxDiff = Math.max(
          maxDiff,
          Math.abs(dark.data[i * 4 + 3] - light.data[i * 4 + 3]),
        );
      }
      expect(maxDiff).toBe(0);
    }
  });

  it('内部光形左右对称：镜像差均值与 p99 在容差内（深浅五色）', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink', 'grey']) {
      for (const suffix of ['', '-light']) {
        const { width: w, height: h, data } = load(`heart-3d-${name}${suffix}`);
        const diffs: number[] = [];
        for (let y = 0; y < h; y += 2) {
          for (let x = 0; x < w; x += 2) {
            const i = y * w + x;
            if (data[i * 4 + 3] / 255 <= 0.5) continue;
            const j = y * w + (w - 1 - x);
            diffs.push(
              (Math.abs(data[i * 4] - data[j * 4]) +
                Math.abs(data[i * 4 + 1] - data[j * 4 + 1]) +
                Math.abs(data[i * 4 + 2] - data[j * 4 + 2])) /
                3,
            );
          }
        }
        diffs.sort((a, b) => a - b);
        const mean = diffs.reduce((s, d) => s + d, 0) / diffs.length;
        const p99 = diffs[Math.floor(diffs.length * 0.99)];
        expect(mean).toBeLessThanOrEqual(0.6);
        expect(p99).toBeLessThanOrEqual(4);
      }
    }
  });

  it('深浅同一光形：心体明度场相关系数 ≥0.97（只换明度/色彩映射）', () => {
    // 形态统一的硬证据是上面 alpha 逐像素差=0 与镜像差=0（同
    // T/W 光影场）；明度相关是代理指标，浅色增艳改 HSL 映射后
    // 灰色相关 0.975、彩色 ≥0.995，门槛放宽到 0.97 防假失败。
    for (const name of ['amber', 'pink', 'grey']) {
      const dark = load(`heart-3d-${name}`);
      const light = load(`heart-3d-${name}-light`);
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = 0; i < dark.width * dark.height; i += 3) {
        if (dark.data[i * 4 + 3] / 255 <= 0.5) continue;
        xs.push(lumOf(dark.data, i));
        ys.push(lumOf(light.data, i));
      }
      const mx = xs.reduce((s, v) => s + v, 0) / xs.length;
      const my = ys.reduce((s, v) => s + v, 0) / ys.length;
      let cov = 0;
      let vx = 0;
      let vy = 0;
      for (let k = 0; k < xs.length; k += 1) {
        cov += (xs[k] - mx) * (ys[k] - my);
        vx += (xs[k] - mx) ** 2;
        vy += (ys[k] - my) ** 2;
      }
      expect(cov / Math.sqrt(vx * vy)).toBeGreaterThanOrEqual(0.97);
    }
  });

  it('浅色版粉彩化：整体与边缘明度再抬一截（上一版 body 192–208 仍被嫌深）', () => {
    const stats = (name: string) => {
      const { width: w, height: h, data } = load(name);
      let bodySum = 0;
      let bodyCount = 0;
      let edgeSum = 0;
      let edgeCount = 0;
      for (let i = 0; i < w * h; i += 1) {
        const alpha = data[i * 4 + 3] / 255;
        if (alpha > 0.5) {
          bodySum += lumOf(data, i);
          bodyCount += 1;
        }
        if (alpha > 0.35 && alpha < 0.65) {
          edgeSum += lumOf(data, i);
          edgeCount += 1;
        }
      }
      return { bodyMean: bodySum / bodyCount, edgeMean: edgeSum / edgeCount };
    };
    // 2026-12-12 晚 Williams 再反馈：浅色粉彩版不够鲜艳，增艳优先于
    // 继续变浅；body 明度门槛由 225 放宽到 208（白底不暗沉），
    // 饱和度另有专项检查。同日晚深色本体已换浅色版，深浅同门槛。
    for (const name of ['amber', 'mint', 'blue', 'pink']) {
      const light = stats(`heart-3d-${name}-light`);
      expect(light.bodyMean).toBeGreaterThanOrEqual(208);
      // 小熊式边缘带含扩散光晕 alpha 带，边缘明度门槛 185→175。
      expect(light.edgeMean).toBeGreaterThanOrEqual(175);
    }
    const grey = stats('heart-3d-grey-light');
    expect(grey.bodyMean).toBeGreaterThanOrEqual(195);
    expect(grey.edgeMean).toBeGreaterThanOrEqual(160);
  });
});

describe('入睡余烬与心体接线', () => {
  const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');

  it('心体用 3D 资产，入睡三点已删', () => {
    expect(heart).toMatch(/heart-3d-amber\.png/);
    expect(heart).not.toMatch(/heart-ember/);
    expect(heart).not.toMatch(/emberDot/);
  });

  it('入睡呼吸增益压缩：峰值明显低于在家、谷值不全黑', () => {
    const sleepPeak = dollHeartGainAt('sleep', 1, -1);
    const homePeak = dollHeartGainAt('home', 1, -1);
    expect(sleepPeak).toBeLessThan(homePeak * 0.78);
    expect(sleepPeak).toBeGreaterThan(0.3);
    expect(dollHeartGainAt('sleep', 0, -1)).toBeGreaterThanOrEqual(0.15);
    // 其余态增益不变（同一时钟语义）。
    expect(dollHeartGainAt('out', 1, -1)).toBe(homePeak);
    expect(dollHeartGainAt('dnd', 1, -1)).toBe(0);
  });
});

describe('8 灯点亮核', () => {
  it('中心核更亮更清晰，亮核资产存在', () => {
    expect(DOLL_GLOW_KERNEL.maxOpacity).toBeGreaterThanOrEqual(0.98);
    expect(DOLL_GLOW_KERNEL.minOpacity).toBeGreaterThanOrEqual(0.5);
    expect(existsSync(join(mobileRoot, 'assets/doll/glow-dot.png'))).toBe(true);
    const dot = readFileSync(join(__dirname, '../doll/DollGlowDot.tsx'), 'utf8');
    expect(dot).toMatch(/glow-dot\.png/);
    // 守夜黑芯语义保留。
    expect(dot).toMatch(/black-core/);
  });
});

describe('首页双胶囊等宽', () => {
  it('胶囊 stretch 到容器宽（=较宽一枚），不再贴合各自内容', () => {
    const home = readFileSync(
      join(__dirname, '../app/(tabs)/index.tsx'),
      'utf8',
    );
    const pillStyle = /dollPill: \{([\s\S]*?)\n  \},/.exec(home)?.[1] ?? '';
    expect(pillStyle).toMatch(/alignSelf: 'stretch'/);
    expect(pillStyle).not.toMatch(/alignSelf: 'flex-start'/);
  });
});

describe('首页 hero 双玩偶接缝瑕疵', () => {
  it('深浅两版接缝上下端无棕色残留三角/缺口', () => {
    for (const name of ['light', 'dark']) {
      const png = decodePngRgba(
        readFileSync(join(mobileRoot, `assets/home/hero-scene-${name}.png`)),
      );
      const { width: w, data } = png;
      let residual = 0;
      // 接缝上端（x338-382,y232-262）与下端（x332-392,y425-465）。
      for (const [x0, x1, y0, y1] of [
        [338, 382, 232, 262],
        [332, 392, 425, 465],
      ]) {
        for (let y = y0; y < y1; y += 1) {
          for (let x = x0; x < x1; x += 1) {
            const i = (y * w + x) * 4;
            const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
            if (
              a > 100 &&
              r >= 90 && r <= 175 &&
              g >= 55 && g <= 125 &&
              b >= 30 && b <= 95 &&
              r > g && g > b
            ) {
              residual += 1;
            }
          }
        }
      }
      expect(residual).toBe(0);
    }
  });
});

describe('浅色增艳与光点-爱心中心同色（2026-12-12 Williams：浅色不够鲜艳、光点更鲜艳且与爱心中心统一）', () => {
  const load = (name: string) =>
    decodePngRgba(readFileSync(join(mobileRoot, `assets/doll/${name}.png`)));
  const hexRgb = (hex: string): [number, number, number] => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];

  it('浅色爱心饱和度显著高于粉彩版（旧 0.07–0.13），明度仍贴白底', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink']) {
      const { width: w, height: h, data } = load(`heart-3d-${name}-light`);
      let satSum = 0;
      let lumSum = 0;
      let count = 0;
      for (let i = 0; i < w * h; i += 1) {
        if (data[i * 4 + 3] / 255 <= 0.5) continue;
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        satSum += mx > 0 ? (mx - mn) / mx : 0;
        lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
        count += 1;
      }
      // 小熊式核心近白拉低整体饱和，鲜艳度以边缘带专项检查为准，
      // 整体门槛 0.19→0.15（仍高于粉彩版 0.07–0.13）。
      expect(satSum / count).toBeGreaterThanOrEqual(0.15);
      expect(lumSum / count).toBeGreaterThanOrEqual(208);
    }
  });

  const edgeMean = (name: string): [number, number, number] => {
    // 中下部边缘采样：y 680..880 每行 alpha>0.9 最左/最右像素
    // 内缩 18px（与 gen_assets_bear.py edge_sample 同算法）。
    const { width: w, data } = load(name);
    const sum = [0, 0, 0];
    let count = 0;
    for (let y = 680; y < 884; y += 4) {
      let minX = -1;
      let maxX = -1;
      for (let x = 0; x < w; x += 1) {
        if (data[(y * w + x) * 4 + 3] / 255 > 0.9) {
          if (minX < 0) minX = x;
          maxX = x;
        }
      }
      if (minX < 0 || maxX - minX < 80) continue;
      for (const x of [minX + 18, maxX - 18]) {
        const i = (y * w + x) * 4;
        sum[0] += data[i];
        sum[1] += data[i + 1];
        sum[2] += data[i + 2];
        count += 1;
      }
    }
    return [sum[0] / count, sum[1] / count, sum[2] / count];
  };

  it('状态光色表与爱心中下部边缘同色（2026-12-12 晚 Williams 重新定义：状态光不是爱心内部色，而是中下部边缘色，深浅都改）', () => {
    const byAsset = {
      amber: 'home',
      mint: 'out',
      blue: 'presleep',
      pink: 'miss',
      grey: 'lost',
    } as const;
    for (const [asset, state] of Object.entries(byAsset)) {
      const edge = edgeMean(`heart-3d-${asset}`);
      const distTo = (hex: string) => {
        const t = hexRgb(hex);
        return Math.sqrt(
          (edge[0] - t[0]) ** 2 + (edge[1] - t[1]) ** 2 + (edge[2] - t[2]) ** 2,
        );
      };
      // 状态光定义色 = 边缘采样色。
      expect(distTo(DOLL_STATE_LIGHT_COLORS[state])).toBeLessThanOrEqual(12);
      // 深色光点核心/芯层与边缘色统一。
      expect(distTo(DOLL_CORE_COLORS.dark[state])).toBeLessThanOrEqual(14);
      expect(distTo(DOLL_GLOW_COLORS.dark[state])).toBeLessThanOrEqual(14);
      // 浅色清晰度增强保留：核心向深色方向混、芯层加深，色相
      // 基准为边缘色，色差量化上限守卫（实测核心 38–55、
      // 芯层 110–159）。
      expect(distTo(DOLL_CORE_COLORS.light[state])).toBeLessThanOrEqual(65);
      expect(distTo(DOLL_GLOW_COLORS.light[state])).toBeLessThanOrEqual(
        state === 'lost' ? 170 : 155,
      );
    }
    // 守夜黑芯语义保留。
    expect(DOLL_CORE_COLORS.dark.dnd).toBe('#000000');
    expect(DOLL_CORE_COLORS.light.dnd).toBe('#000000');
    expect(DOLL_STATE_LIGHT_COLORS.dnd).toBe('#000000');
  });

  it('光点内核用核心色、芯层用增艳色，灯语页与首页胶囊都传参', () => {
    const dot = readFileSync(join(__dirname, '../doll/DollGlowDot.tsx'), 'utf8');
    expect(dot).toMatch(/coreColor/);
    expect(dot).toMatch(/glowColor/);
    const light = readFileSync(join(__dirname, '../app/doll/light.tsx'), 'utf8');
    expect(light).toMatch(/dollDotColors/);
    const home = readFileSync(
      join(__dirname, '../app/(tabs)/index.tsx'),
      'utf8',
    );
    expect(home).toMatch(/dollDotColors/);
  });
});

describe('深色爱心本体与浅色一致（2026-12-12 晚 Williams：深色第二层偏暗，效果要和浅色一样）', () => {
  const load = (name: string) =>
    decodePngRgba(readFileSync(join(mobileRoot, `assets/doll/${name}.png`)));
  const lumOf = (data: Uint8Array, i: number) =>
    0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];

  // 第二层 = 核心外、边缘内的中间明度带（环带采样）。
  const ringMean = (name: string) => {
    const { width: w, height: h, data } = load(name);
    const cx = w / 2;
    const cy = h * 0.47;
    let sum = 0;
    let count = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = y * w + x;
        if (data[i * 4 + 3] / 255 <= 0.9) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d <= 0.18 * w || d >= 0.3 * w) continue;
        sum += lumOf(data, i);
        count += 1;
      }
    }
    return sum / count;
  };

  it('深色第二层不再偏暗：环带明度与浅色同色差距在小容差内', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink', 'grey']) {
      const darkRing = ringMean(`heart-3d-${name}`);
      const lightRing = ringMean(`heart-3d-${name}-light`);
      // 旧深色环带 105–163 vs 浅色 218–226，差 60–117。
      expect(Math.abs(lightRing - darkRing)).toBeLessThanOrEqual(8);
      expect(darkRing).toBeGreaterThanOrEqual(200);
    }
  });

  it('深色爱心鲜艳度与浅色同口径：饱和度与明度达浅色门槛', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink']) {
      const { width: w, height: h, data } = load(`heart-3d-${name}`);
      let satSum = 0;
      let lumSum = 0;
      let count = 0;
      for (let i = 0; i < w * h; i += 1) {
        if (data[i * 4 + 3] / 255 <= 0.5) continue;
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        satSum += mx > 0 ? (mx - mn) / mx : 0;
        lumSum += lumOf(data, i);
        count += 1;
      }
      // 小熊式核心近白拉低整体饱和，鲜艳度以边缘带专项检查为准，
      // 整体门槛 0.19→0.15（仍高于粉彩版 0.07–0.13）。
      expect(satSum / count).toBeGreaterThanOrEqual(0.15);
      expect(lumSum / count).toBeGreaterThanOrEqual(208);
    }
  });

  it('深色光点双色与状态光定义色统一（中下部边缘色）', () => {
    // 2026-12-12 晚 Williams 重新定义状态光：不是爱心内部色，
    // 而是中下部边缘色，深浅都改；深色核心/芯层直接用定义色。
    expect(DOLL_CORE_COLORS.dark.home).toBe(DOLL_STATE_LIGHT_COLORS.home);
    expect(DOLL_GLOW_COLORS.dark.home).toBe(DOLL_STATE_LIGHT_COLORS.home);
    expect(DOLL_CORE_COLORS.light.home).not.toBe(DOLL_CORE_COLORS.dark.home);
    expect(DOLL_GLOW_COLORS.light.home).not.toBe(DOLL_GLOW_COLORS.dark.home);
  });
});

describe('小熊式灯光（2026-12-12 Williams 看对比图批准，深浅统一）', () => {
  const load = (name: string) =>
    decodePngRgba(readFileSync(join(mobileRoot, `assets/doll/${name}.png`)));

  it('深浅资产字节一致（同一套本体）', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink', 'grey']) {
      const dark = readFileSync(join(mobileRoot, `assets/doll/heart-3d-${name}.png`));
      const light = readFileSync(
        join(mobileRoot, `assets/doll/heart-3d-${name}-light.png`),
      );
      expect(dark.equals(light)).toBe(true);
    }
  });

  it('核心近白：中心区明度与各通道接近白（带状态色 tint）', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink']) {
      const { width: w, data } = load(`heart-3d-${name}`);
      const sum = [0, 0, 0];
      let count = 0;
      for (let y = 460; y < 560; y += 2) {
        for (let x = 460; x < 560; x += 2) {
          const i = (y * w + x) * 4;
          if (data[i + 3] / 255 <= 0.9) continue;
          sum[0] += data[i];
          sum[1] += data[i + 1];
          sum[2] += data[i + 2];
          count += 1;
        }
      }
      const mean = sum.map((s) => s / count);
      const lum = 0.299 * mean[0] + 0.587 * mean[1] + 0.114 * mean[2];
      expect(lum).toBeGreaterThanOrEqual(238); // 蓝 tint 中心实测 239.2
      expect(Math.min(...mean)).toBeGreaterThanOrEqual(225);
    }
  });

  it('状态色集中在边缘带且鲜艳：高饱和像素带饱和度达标', () => {
    for (const name of ['amber', 'mint', 'blue', 'pink']) {
      const { width: w, height: h, data } = load(`heart-3d-${name}`);
      const sats: number[] = [];
      for (let i = 0; i < w * h; i += 1) {
        if (data[i * 4 + 3] / 255 <= 0.9) continue;
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        const mx = Math.max(r, g, b);
        sats.push(mx > 0 ? (mx - Math.min(r, g, b)) / mx : 0);
      }
      sats.sort((a, b) => b - a);
      const top = sats.slice(0, Math.floor(sats.length * 0.1));
      const mean = top.reduce((s, v) => s + v, 0) / top.length;
      expect(mean).toBeGreaterThanOrEqual(0.28);
    }
  });

  it('外层光晕超出轮廓扩散：轮廓外 60px 仍有光、向外衰减', () => {
    const { width: w, height: h, data } = load('heart-3d-amber');
    const alphaAt = (x: number, y: number) => data[(y * w + x) * 4 + 3] / 255;
    const y = Math.floor(h * 0.47);
    let contour = 0;
    for (let x = 0; x < w / 2; x += 1) {
      if (alphaAt(x, y) > 0.5) {
        contour = x;
        break;
      }
    }
    expect(contour).toBeGreaterThan(80);
    const near = alphaAt(contour - 30, y);
    const far = alphaAt(contour - 90, y);
    expect(near).toBeGreaterThanOrEqual(0.08);
    expect(far).toBeGreaterThan(0.01);
    expect(far).toBeLessThan(near);
  });

  it('呼吸小熊式：心体基本不动、光晕胀缩扩散', () => {
    const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');
    expect(heart).toMatch(/dollHeartBodyScaleAt/);
    expect(heart).toMatch(/dollHeartGlowScaleAt/);
  });
});

describe('浅色光点清晰度（2026-12-12 晚 Williams：爱心过关，浅色 8 状态灯光不清晰）', () => {
  const hexRgb = (hex: string): [number, number, number] => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
  const relLum = (hex: string) => {
    const lin = hexRgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  // 浅色状态卡底近白暖（约 #FFF6EA）。
  const cardLum = relLum('#FFF6EA');
  const contrast = (hex: string) =>
    (cardLum + 0.05) / (relLum(hex) + 0.05);

  it('浅色芯层增艳色与近白卡底对比度足够（旧值约 1.6–2.0 糊底）', () => {
    for (const state of ['home', 'out', 'presleep', 'sleep', 'miss', 'idle'] as const) {
      expect(contrast(DOLL_GLOW_COLORS.light[state])).toBeGreaterThanOrEqual(2.3);
    }
    // 失联灰加深后也要清晰可辨。
    expect(contrast(DOLL_GLOW_COLORS.light.lost)).toBeGreaterThanOrEqual(4);
    expect(DOLL_GLOW_COLORS.light.dnd).toBe('#000000');
  });

  it('浅色核心色不再近白隐形：与卡底可分辨且保留状态色相', () => {
    for (const state of ['home', 'out', 'presleep', 'miss'] as const) {
      expect(contrast(DOLL_CORE_COLORS.light[state])).toBeGreaterThanOrEqual(1.35);
    }
    expect(contrast(DOLL_CORE_COLORS.light.lost)).toBeGreaterThanOrEqual(2);
  });

  it('浅色光晕参数增强：谷值不消失、峰值更实（滑条低档靠亮度地板）', () => {
    expect(DOLL_GLOW_HALO_LIGHT.minOpacity).toBeGreaterThanOrEqual(0.18);
    expect(DOLL_GLOW_HALO_LIGHT.maxOpacity).toBeGreaterThanOrEqual(0.7);
    expect(DOLL_GLOW_CORE_LIGHT.minOpacity).toBeGreaterThanOrEqual(0.4);
    expect(DOLL_GLOW_CORE_LIGHT.maxOpacity).toBeGreaterThanOrEqual(0.95);
    expect(DOLL_GLOW_KERNEL_LIGHT.minOpacity).toBeGreaterThanOrEqual(0.7);
    const dot = readFileSync(join(__dirname, '../doll/DollGlowDot.tsx'), 'utf8');
    expect(dot).toMatch(/lightBoost/);
    expect(dot).toMatch(/DOLL_GLOW_LIGHT_BRIGHTNESS_FLOOR/);
    const light = readFileSync(join(__dirname, '../app/doll/light.tsx'), 'utf8');
    expect(light).toMatch(/lightBoost=\{!isDark\}/);
    const home = readFileSync(
      join(__dirname, '../app/(tabs)/index.tsx'),
      'utf8',
    );
    expect(home).toMatch(/lightBoost=/);
  });
});


describe('光点描边环删除（2026-12-12 晚 Williams 真机截图：状态光点外围圆环描边像圈圈，是 bug）', () => {
  it('DollGlowDot 无描边环（浅色微描边环已删，深色同查无环）', () => {
    const dot = readFileSync(join(__dirname, '../doll/DollGlowDot.tsx'), 'utf8');
    expect(dot).not.toMatch(/light-ring/);
    expect(dot).not.toMatch(/ringSize/);
    expect(dot).not.toMatch(/borderWidth: 1\.5/);
  });
});
