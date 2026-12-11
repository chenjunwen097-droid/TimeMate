/// <reference types="node" />
/**
 * 真机反馈（2026-12-11 23:17）：大爱心形状不明显，顶部向中心
 * 下凹的凹口看不出来。根因：羽化剖面外扩太远，alpha 平台把
 * 凹口填平（alpha 0.5 轮廓凹口深度仅约 7 资产 px）。
 * 红检查：凹口轮廓深度与凹口/瓣顶 alpha 对比达标，边缘跳变
 * 仍受 pillConvexHeartClarity 的 ≤0.30 上限约束（无硬边）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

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

const png = decodePngRgba(
  readFileSync(join(__dirname, '..', '..', 'assets/doll/heart-feathered.png')),
);
const alphaAt = (x: number, y: number) => png.data[(y * png.width + x) * 4 + 3] / 255;
const topContour = (x: number) => {
  for (let y = 0; y < png.height; y += 1) {
    if (alphaAt(x, y) > 0.5) return y;
  }
  return png.height;
};

describe('大爱心凹口辨识度', () => {
  it('alpha 0.5 轮廓凹口深度 ≥40 资产 px（约 12dp）', () => {
    const cx = Math.floor(png.width / 2);
    const lobeTop = Math.min(topContour(cx - 124), topContour(cx + 124));
    expect(topContour(cx) - lobeTop).toBeGreaterThanOrEqual(40);
  });

  it('凹口上方 alpha 明显低于瓣内（对比 ≥0.4）', () => {
    const cx = Math.floor(png.width / 2);
    const lobeTop = Math.min(topContour(cx - 124), topContour(cx + 124));
    const y = lobeTop + 20;
    expect(alphaAt(cx - 124, y) - alphaAt(cx, y)).toBeGreaterThanOrEqual(0.4);
  });
});
