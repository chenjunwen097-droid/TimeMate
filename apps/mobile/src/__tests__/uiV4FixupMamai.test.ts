/// <reference types="node" />
/**
 * UI v4 fixup：票06 遗留（MaMaiRichBlocks / MaMaiSheet 旧色面）+
 * 票04 遗留（prototype 层 partnerStatus 残留）回归检查。
 *
 * 规格（.scratch/ui-polish-v4/spec.md + issues/04 + issues/06）：
 * - 麦麦富块与 Sheet 与票06 同规：旧色面清零，面走 themeTokens
 *   L1/L2/nested（浮层近不透明面沿票06 先例走 bubbleOther），
 *   边走 border.subtle，气泡走 bubbleOther/bubbleSelf，深浅同步
 *   （Sheet 不再静态深色：不用 DARK_THEME / 静态 colors）；
 * - prototype 层沟通状态（partnerStatus）彻底删除：状态卡
 *   partnerStatusCard 是首页状态卡，保留不受影响；
 * - 删除不改变麦麦提示行为：现状 kind 恒为 initialStatus 的
 *   replyBy 且已无任何设置入口，dynamicPrompts 只对
 *   coolDown/unavailable 分支，replyBy 与无状态输出一致，
 *   下面用字面量锁定删除前后的提示输出。
 *
 * 视觉项沿用 chatMamaiVisualUnify.test.ts 的源码断言先例；
 * 提示文案期望为删除前现状字面量，不从被测代码反推。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { pickDynamicMaMaiPrompts } from '@/mamai/dynamicPrompts';

const RICH_BLOCKS = 'src/mamai/MaMaiRichBlocks.tsx';
const SHEET = 'src/mamai/MaMaiSheet.tsx';
const DYNAMIC_PROMPTS = 'src/mamai/dynamicPrompts.ts';
const PROTOTYPE_CONTEXT = 'src/prototype/PrototypeContext.tsx';
const FIXTURES = 'src/prototype/fixtures.ts';
const PROTOTYPE_TYPES = 'src/prototype/types.ts';
const MAMAI_PAGE = 'src/app/mamai/index.tsx';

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

describe('v4 fixup 票06遗留：麦麦富块与 Sheet 旧色面清零', () => {
  it('旧色面在 MaMaiRichBlocks / MaMaiSheet 清零', () => {
    const oldSurface =
      /\b(surfaceRaised|glassSurface|glassSurfaceStrong|glassBorder|glassHighlight|warmBorder)\b/;
    const oldSurfaceFace = /\b(themeColors|colors)\.surface(?![A-Za-z])/;
    for (const file of [RICH_BLOCKS, SHEET]) {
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

  it('Sheet 深浅同步：走 useTheme，不再静态深色（DARK_THEME / 静态 colors）', () => {
    const sheet = readMobileFile(SHEET);
    expect(sheet).toContain('useTheme()');
    expect(sheet).not.toContain('DARK_THEME');
    expect(sheet).not.toMatch(/import \{[^}]*\bcolors\b[^}]*\} from '@\/theme'/);
  });

  it('Sheet 气泡走 bubbleOther/bubbleSelf token（与票06规格一致）', () => {
    const sheet = readMobileFile(SHEET);
    expect(extractStyleBlock(sheet, 'userBubble')).toContain(
      'theme.surface.bubbleSelf',
    );
    expect(extractStyleBlock(sheet, 'assistantBubble')).toContain(
      'theme.surface.bubbleOther',
    );
  });

  it('富块层级：气泡内卡 nested，选项/输入 L1，边 border.subtle', () => {
    const rich = readMobileFile(RICH_BLOCKS);
    for (const styleName of ['tableCard', 'questionGroupCard']) {
      const block = extractStyleBlock(rich, styleName);
      expect(block).toContain('theme.surface.nested');
      expect(block).toContain('theme.border.subtle');
    }
    for (const styleName of ['optionRow', 'otherInput']) {
      const block = extractStyleBlock(rich, styleName);
      expect(block).toContain('theme.surface.l1');
      expect(block).toContain('theme.border.subtle');
    }
  });

  it('Sheet 层级：控件/开场/系统卡 L1，建议子卡 nested，边 border.subtle', () => {
    const sheet = readMobileFile(SHEET);
    for (const styleName of [
      'headerPill',
      'closeButton',
      'openerCard',
      'anchorBanner',
      'systemCard',
    ]) {
      const block = extractStyleBlock(sheet, styleName);
      expect({ styleName, block }).toEqual(
        expect.objectContaining({
          block: expect.stringContaining('theme.surface.l1'),
        }),
      );
    }
    expect(extractStyleBlock(sheet, 'draftCallout')).toContain(
      'theme.surface.nested',
    );
    expect(extractStyleBlock(sheet, 'headerPill')).toContain(
      'theme.border.subtle',
    );
  });
});

describe('v4 fixup 票04遗留：prototype 层 partnerStatus 彻底删除', () => {
  it('状态与引用清零，状态卡 partnerStatusCard 保留', () => {
    const residue =
      /\b(partnerStatus|PartnerStatus|CommunicationStatusKind|initialStatus|setPartnerStatus|clearPartnerStatus|partnerStatusKind)\b/;
    for (const file of [
      PROTOTYPE_CONTEXT,
      FIXTURES,
      PROTOTYPE_TYPES,
      DYNAMIC_PROMPTS,
      SHEET,
      MAMAI_PAGE,
    ]) {
      const source = readMobileFile(file);
      expect({ file, hit: source.match(residue)?.[0] ?? null }).toEqual({
        file,
        hit: null,
      });
    }
    // 首页状态卡不是沟通状态，必须保留
    expect(readMobileFile(PROTOTYPE_CONTEXT)).toContain('partnerStatusCard');
    expect(readMobileFile(FIXTURES)).toContain('initialPartnerStatusCard');
  });

  it('麦麦提示行为与删除前等同（现状恒 replyBy，等同无状态分支）', () => {
    const evening = new Date('2026-12-10T20:00:00+08:00');
    expect(
      pickDynamicMaMaiPrompts({ variantIndex: 0, now: evening }),
    ).toEqual([
      '忙完了一整天，想跟你说说今天让我觉得委屈的小事',
      '今晚想跟 TA 认真聊件在意的事，怎么开个好头？',
      '帮我想一句能把远距离拉近一点点的晚间分享',
    ]);
    expect(
      pickDynamicMaMaiPrompts({ variantIndex: 1, now: evening }),
    ).toEqual([
      '刚聊完心情沉沉的，帮我复盘一下刚刚哪里卡住了',
      '我想被好好哄一哄，怎么跟 TA 撒娇才自然？',
      '只是想找个只属于自己的角落静一静',
    ]);
    expect(
      pickDynamicMaMaiPrompts({
        hasQuotedMessage: true,
        variantIndex: 0,
        now: evening,
      }),
    ).toEqual([
      '帮我听出 TA 可能的需要',
      '给我一句不带刺的回复',
      '我有点委屈，想先跟你吐槽',
    ]);
    expect(
      pickDynamicMaMaiPrompts({
        variantIndex: 0,
        now: evening,
        serverPrompts: ['服务端一', '服务端二', '服务端三', '服务端四'],
      }),
    ).toEqual(['服务端一', '服务端二', '服务端三']);
  });
});
