import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

// 麦麦 3D 版资产红检查：单只头像高清透明底、空态卡不放双只大图。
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

  it('双只组合资产已删除、空态提示卡不引用', () => {
    expect(existsSync(join(mobileRoot, 'assets/images/mamai-pair.png'))).toBe(false);
    const src = readFileSync(
      join(mobileRoot, 'src/mamai/MaMaiPromptCards.tsx'),
      'utf8',
    );
    expect(src).not.toContain('mamai-pair');
  });
});
