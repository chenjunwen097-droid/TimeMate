/// <reference types="node" />
/**
 * UI v4 票 06：聊天与麦麦视觉统一回归检查。
 *
 * 规格（.scratch/ui-polish-v4/spec.md + decisions.md Q6）：
 * - 两页均用丝绸底图（silkBackdrop）与首页统一，放弃 0.35 氛围光
 *   （聊天页旧 chatDimVeil 遮光罩随之删除）；
 * - 返回键/胶囊按钮/隐私横幅/输入框/2×2 卡片统一全局 themeTokens
 *   与 GlassSurface L1（surface.l1 + border.subtle）；
 * - 旧色面（surfaceRaised/glassSurface/glassSurfaceStrong/glassBorder/
 *   glassHighlight/warmBorder 及旧 surface 面）在这两页清零；
 * - 气泡深对方 rgba(44,33,24,0.88)/我方 rgba(92,65,38,0.82)、
 *   浅对方 rgba(255,250,244,0.92)/我方 #F8DFC0，且两页都走 token。
 *
 * 视觉项无可观测的运行时行为面，沿用 splashConfig.test.ts 的源码断言
 * 先例；色值期望来自规格字面量，不从被测代码反推。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DARK_THEME, LIGHT_THEME } from '@/theme/themeTokens';

const CONVERSATION = 'src/messages/ConversationScreen.tsx';
const COMPOSER = 'src/messages/components/MessageComposer.tsx';
const MAMAI = 'src/app/mamai/index.tsx';
const OWNED_PAGES = [CONVERSATION, COMPOSER, MAMAI];

function readMobileFile(relativePath: string): string {
  const fullPath = join(process.cwd(), relativePath);
  if (!existsSync(fullPath)) {
    throw new Error(`文件不存在（请在 apps/mobile 下跑 jest）：${fullPath}`);
  }
  return readFileSync(fullPath, 'utf8');
}

/** 取出某个 StyleSheet 样式块的源码（花括号配平），找不到显式抛错。 */
function extractStyleBlock(source: string, styleName: string): string {
  const start = source.indexOf(`${styleName}: {`);
  if (start === -1) {
    throw new Error(`未找到样式块 ${styleName}`);
  }
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`样式块 ${styleName} 花括号不配平`);
}

describe('票06 聊天与麦麦视觉统一', () => {
  it('两页均用丝绸底图，麦麦补上 silkBackdrop', () => {
    expect(readMobileFile(CONVERSATION)).toMatch(/<Screen[^>]*silkBackdrop/);
    expect(readMobileFile(MAMAI)).toMatch(/<Screen[^>]*silkBackdrop/);
  });

  it('放弃 0.35 氛围光：聊天页不再有 chatDimVeil 遮光罩', () => {
    const conversation = readMobileFile(CONVERSATION);
    expect(conversation).not.toContain('chatDimVeil');
    expect(conversation).not.toContain('chatOrbOpacityScale');
  });

  it('旧色面在这两页清零', () => {
    const oldSurface =
      /\b(surfaceRaised|glassSurface|glassSurfaceStrong|glassBorder|glassHighlight|warmBorder)\b/;
    const oldSurfaceFace = /\b(themeColors|colors)\.surface(?![A-Za-z])/;
    for (const file of OWNED_PAGES) {
      const source = readMobileFile(file);
      expect({ file, hit: source.match(oldSurface)?.[0] ?? null }).toEqual({
        file,
        hit: null,
      });
      expect({ file, hit: source.match(oldSurfaceFace)?.[0] ?? null }).toEqual({
        file,
        hit: null,
      });
    }
  });

  it('气泡 token 与规格色值逐字一致', () => {
    expect(DARK_THEME.surface.bubbleOther).toBe('rgba(44, 33, 24, 0.88)');
    expect(DARK_THEME.surface.bubbleSelf).toBe('rgba(92, 65, 38, 0.82)');
    expect(LIGHT_THEME.surface.bubbleOther).toBe('rgba(255, 250, 244, 0.92)');
    expect(LIGHT_THEME.surface.bubbleSelf).toBe('#F8DFC0');
  });

  it('两页气泡都走 bubbleOther/bubbleSelf token', () => {
    for (const file of [CONVERSATION, MAMAI]) {
      const source = readMobileFile(file);
      expect(source).toContain('theme.surface.bubbleOther');
      expect(source).toContain('theme.surface.bubbleSelf');
    }
  });

  it('胶囊按钮/隐私横幅/输入框/2×2 卡片统一 L1（surface.l1 + border.subtle）', () => {
    const l1Styles: [string, string][] = [
      [CONVERSATION, 'headerButton'],
      [MAMAI, 'headerPill'],
      [MAMAI, 'privateBanner'],
      [COMPOSER, 'composerShell'],
      [COMPOSER, 'addAction'],
    ];
    for (const [file, styleName] of l1Styles) {
      const block = extractStyleBlock(readMobileFile(file), styleName);
      expect({ file, styleName, block }).toEqual(
        expect.objectContaining({
          block: expect.stringContaining('theme.surface.l1'),
        }),
      );
      expect(block).toContain('theme.border.subtle');
    }
  });

  it('两页返回键统一走共享 BackButton（L1）', () => {
    expect(readMobileFile(CONVERSATION)).toContain('<BackButton');
    expect(readMobileFile(MAMAI)).toContain('<BackButton');
  });
});
