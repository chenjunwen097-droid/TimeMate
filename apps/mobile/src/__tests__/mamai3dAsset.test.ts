import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

// 麦麦 3D 版资产红检查：单只头像高清透明底、双只组合资产存在且被空态引用。
const mobileRoot = join(__dirname, '..', '..');

function pngSize(path: string) {
  const buf = readFileSync(path);
  expect(buf.subarray(1, 4).toString()).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe('麦麦 3D 形象资产', () => {
  it('单只头像为高清方图（>=512），全 App MaMaiAvatar 共用', () => {
    const { width, height } = pngSize(
      join(mobileRoot, 'assets/images/mamai-avatar.png'),
    );
    expect(width).toBeGreaterThanOrEqual(512);
    expect(width).toBe(height);
  });

  it('双只组合资产存在且宽高比横向', () => {
    const pair = join(mobileRoot, 'assets/images/mamai-pair.png');
    expect(existsSync(pair)).toBe(true);
    const { width, height } = pngSize(pair);
    expect(width).toBeGreaterThan(height * 1.4);
  });

  it('空态提示卡引用双只组合形象', () => {
    const src = readFileSync(
      join(mobileRoot, 'src/mamai/MaMaiPromptCards.tsx'),
      'utf8',
    );
    expect(src).toContain('mamai-pair.png');
  });
});
