import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { inflateSync } from 'zlib';

// 麦麦 3D 版资产红检查：单只头像高清透明底、空态卡不放双只大图、
// 底部边缘无深色残边（真机反馈：麦麦底部粗糙）、聊天页头像无框、
// 无隐私提示横幅模块。
const mobileRoot = join(__dirname, '..', '..');

function pngSize(path: string) {
  const buf = readFileSync(path);
  expect(buf.subarray(1, 4).toString()).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// Node 内置 zlib 解 RGBA PNG（同 artifactTransparency.test.ts，无新依赖）。
function decodeRgba(path: string) {
  const buffer = readFileSync(path);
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
        throw new Error('不支持的 PNG 格式');
      }
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(chunk));
    } else if (type === 'IEND') break;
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
      } else if (filter !== 0) throw new Error(`不支持的过滤器 ${filter}`);
      data[y * stride + i] = (raw[rowStart + i] + predictor) & 0xff;
    }
  }
  return { width, height, data };
}

describe('麦麦 3D 形象资产', () => {
  it('单只头像为高清方图（>=512），全 App MaMaiAvatar 共用', () => {
    const { width, height } = pngSize(
      join(mobileRoot, 'assets/images/mamai-avatar.png'),
    );
    expect(width).toBeGreaterThanOrEqual(512);
    expect(width).toBe(height);
  });

  it('双只组合资产已删除、空态提示卡不引用', () => {
    expect(existsSync(join(mobileRoot, 'assets/images/mamai-pair.png'))).toBe(false);
    const src = readFileSync(
      join(mobileRoot, 'src/mamai/MaMaiPromptCards.tsx'),
      'utf8',
    );
    expect(src).not.toContain('mamai-pair');
  });

  it('底部保留自然阴影体积：下部半透明边缘不黑边也不被提亮削扁', () => {
    const { width, height, data } = decodeRgba(
      join(mobileRoot, 'assets/images/mamai-avatar.png'),
    );
    let lumSum = 0;
    let count = 0;
    for (let y = Math.floor(height * 0.82); y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const alpha = data[i + 3];
        if (alpha > 30 && alpha < 230) {
          lumSum += (data[i] + data[i + 1] + data[i + 2]) / 3;
          count += 1;
        }
      }
    }
    expect(count).toBeGreaterThan(50);
    // Williams 批候选：保留底部自然阴影（边缘约 37），
    // 既不回到地面黑边（约 27），也不提亮削扁（旧版约 76）。
    expect(lumSum / count).toBeGreaterThan(30);
    expect(lumSum / count).toBeLessThan(55);

    // 底部轮廓平滑：逐列底边 y 的曲率跳变（锯齿）为 0。
    // 旧资产曲率跳变 12 处、最大 3px。
    const bottoms: number[] = [];
    for (let x = Math.floor(width * 0.16); x < width * 0.85; x += 1) {
      let bottom = -1;
      for (let y = height - 1; y >= 0; y -= 1) {
        if (data[(y * width + x) * 4 + 3] > 128) {
          bottom = y;
          break;
        }
      }
      bottoms.push(bottom);
    }
    let curvatureJumps = 0;
    for (let i = 2; i < bottoms.length; i += 1) {
      const curvature = Math.abs(
        bottoms[i] - 2 * bottoms[i - 1] + bottoms[i - 2],
      );
      if (curvature > 1) curvatureJumps += 1;
    }
    expect(curvatureJumps).toBe(0);
  });

  it('全轮廓光滑：底边贴合平滑弧线、底部阴影保留', () => {
    const { width, height, data } = decodeRgba(
      join(mobileRoot, 'assets/images/mamai-avatar.png'),
    );
    // 逐列底边（alpha>128 的最下像素）
    const bottoms: number[] = [];
    for (let x = 0; x < width; x += 1) {
      let bottom = -1;
      for (let y = height - 1; y >= 0; y -= 1) {
        if (data[(y * width + x) * 4 + 3] > 128) {
          bottom = y;
          break;
        }
      }
      bottoms.push(bottom);
    }
    const fgXs = bottoms
      .map((b, x) => (b > height * 0.6 ? x : -1))
      .filter((x) => x >= 0);
    const x0 = fgXs[0];
    const x1 = fgXs[fgXs.length - 1];
    const lo = Math.ceil(x0 + (x1 - x0) * 0.15);
    const hi = Math.floor(x0 + (x1 - x0) * 0.85);
    const arc = bottoms.slice(lo, hi + 1);
    // 高频波浪残差：底边减去高斯平滑（sigma 约宽 1.5%）后的底边。
    // 平底弧形本身不算粗糙，波浪起伏才是「不平整」。
    const sigma = (width * 15) / 1024;
    const radius = Math.ceil(sigma * 3);
    const kernel: number[] = [];
    let kSum = 0;
    for (let k = -radius; k <= radius; k += 1) {
      const v = Math.exp(-(k * k) / (2 * sigma * sigma));
      kernel.push(v);
      kSum += v;
    }
    const residuals = arc.map((b, i) => {
      let acc = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const j = Math.min(arc.length - 1, Math.max(0, i + k));
        acc += arc[j] * kernel[k + radius];
      }
      return b - acc / kSum;
    });
    const rms = Math.sqrt(
      residuals.reduce((sum, r) => sum + r * r, 0) / residuals.length,
    );
    const maxResid = Math.max(...residuals.map(Math.abs));
    // 旧资产（512）：波浪残差 RMS 为宽 0.067%、底边肉眼不平整；
    // 重抠（1024）后须明显更光滑。
    expect(rms / width).toBeLessThan(0.0005);
    expect(maxResid / width).toBeLessThan(0.0035);

    // 底部半透明边缘保留自然阴影渐暗（候选约 37），不提亮削扁。
    let lumSum = 0;
    let count = 0;
    for (let y = Math.floor(height * 0.82); y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const alpha = data[i + 3];
        if (alpha > 30 && alpha < 230) {
          lumSum += (data[i] + data[i + 1] + data[i + 2]) / 3;
          count += 1;
        }
      }
    }
    expect(count).toBeGreaterThan(50);
    expect(lumSum / count).toBeGreaterThan(30);
    expect(lumSum / count).toBeLessThan(55);
  });

  it('麦麦聊天页头像无框、无隐私提示横幅模块', () => {
    const src = readFileSync(join(mobileRoot, 'src/app/mamai/index.tsx'), 'utf8');
    expect(src).not.toContain('这段聊天只对你自己可见');
    expect(src).not.toContain('privateBanner');
    const avatarUses = src.match(/<MaMaiAvatar[^>]*\/>/g) ?? [];
    expect(avatarUses.length).toBeGreaterThan(0);
    for (const use of avatarUses) {
      expect(use).toContain('frameless');
    }
  });
});
