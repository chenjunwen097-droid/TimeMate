/// <reference types="node" />
/**
 * v4 fixup2 追加：封存后胶囊与首页同款。
 * 结果页与聊天拆封卡不再用插画版 CapsuleArtifact，
 * 改首页发光胶囊资产（透明底、normal），尺寸大一档。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const result = readFileSync(
  join(__dirname, '../app/emotion/capsule-result.tsx'),
  'utf8',
);
const chat = readFileSync(
  join(__dirname, '../messages/ConversationScreen.tsx'),
  'utf8',
);

describe('封存后胶囊与首页同款', () => {
  it('结果页用首页胶囊资产 160dp、无插画版、无混合模式', () => {
    expect(result).toContain('artifact-capsule-dark.png');
    expect(result).toContain('artifact-capsule-light.png');
    expect(result).toContain('size={160}');
    expect(result).not.toContain('CapsuleArtifact');
    expect(result).not.toContain('lighten');
    expect(result).not.toContain('multiply');
  });

  it('聊天拆封卡用首页胶囊资产 128dp、无插画版、无混合模式', () => {
    expect(chat).toContain('artifact-capsule-dark.png');
    expect(chat).toContain('artifact-capsule-light.png');
    expect(chat).toContain('size={128}');
    expect(chat).not.toContain('CapsuleArtifact');
  });
});
