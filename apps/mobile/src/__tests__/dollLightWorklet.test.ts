/// <reference types="node" />
/**
 * 灯语 worklet 传递调用链回归测试（issue 03，P0）。
 *
 * 背景：2026-12-10 真机 release 下点「玩偶灯语」闪退，adb logcat 抓到 3 次
 * 相同崩溃 `com.facebook.jni.CppException: [Worklets] Tried to synchronously
 * call a Remote Function`，栈顶 haloScaleFor ← HeartMatrix useAnimatedStyle。
 * Jest 抓不到它：Reanimated 全被 mock，动画又被 JEST_WORKER_ID 守卫跳过。
 *
 * 真正根因（已逐链核对，不是 issue 文件里写的“haloScaleFor 不是 worklet”——
 * 它在 84ba267 里就已有 'worklet' 标记）：worklet 在 UI 线程同步调用了
 * 普通 JS 函数。Reanimated 要求 worklet 传递调用的每个函数本身也是
 * worklet，否则 UI Runtime 上抛上述 C++ 异常。
 *
 * 本测试是源码级调用链测试：解析 heartMatrix.ts，从每个带 'worklet' 标记
 * 的函数出发建传递调用图，断言图内每个被调函数都带 'worklet' 标记；再
 * 解析 HeartMatrix.tsx 的 useAnimatedStyle 回调，断言其直接调用的
 * heartMatrix 函数也都带标记。只断言标记存在，不跑真 worklet、不造假。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 源码路径以进程工作目录（apps/mobile，`npm test` 的运行目录）解析：
 * tsconfig 的 `types` 只有 jest，没有 node 类型，用 `__dirname` 会过不了
 * tsc；文件缺失时显式抛错，测试不悄悄变绿。
 */
function readSource(relativePath: string): string {
  const fullPath = join(process.cwd(), relativePath);
  if (!existsSync(fullPath)) {
    throw new Error(`源码文件不存在（请在 apps/mobile 下跑 jest）：${fullPath}`);
  }
  return readFileSync(fullPath, 'utf8');
}

const HEART_MATRIX_PATH = 'src/components/doll/heartMatrix.ts';
const HEART_MATRIX_TSX_PATH = 'src/components/doll/HeartMatrix.tsx';

/** 从源码中抽出顶层 `function name(...)` 定义：名字 → 函数体起始后的源码。 */
function parseFunctions(source: string): Map<string, string> {
  const definition = /(?:export\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  const matches = [...source.matchAll(definition)];
  const functions = new Map<string, string>();
  matches.forEach((match, index) => {
    const name = match[1];
    const bodyStart = (match.index ?? 0) + match[0].length;
    const bodyEnd =
      index + 1 < matches.length
        ? (matches[index + 1].index ?? source.length)
        : source.length;
    functions.set(name, source.slice(bodyStart, bodyEnd));
  });
  return functions;
}

function isWorklet(body: string): boolean {
  return /['"]worklet['"]\s*;/.test(body);
}

/** 函数体内调用的本地同模块函数名（排除 Math/Number 等外部调用）。 */
function localCallees(
  body: string,
  localNames: ReadonlySet<string>,
): string[] {
  const called = new Set<string>();
  for (const match of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
    const name = match[1];
    if (localNames.has(name)) called.add(name);
  }
  return [...called];
}

/**
 * 提取 `useAnimatedStyle(() => { ... })` 回调体：按花括号配对取，不依赖
 * 正则跨行匹配，避免回调内嵌套对象字面量时截断。
 */
function extractAnimatedStyleBodies(source: string): string[] {
  const bodies: string[] = [];
  const marker = 'useAnimatedStyle(() => {';
  let searchFrom = 0;
  for (;;) {
    const start = source.indexOf(marker, searchFrom);
    if (start < 0) break;
    let depth = 1;
    let i = start + marker.length;
    for (; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    bodies.push(source.slice(start + marker.length, i));
    searchFrom = i + 1;
  }
  return bodies;
}

describe('灯语 worklet 传递调用链（issue 03）', () => {
  const source = readSource(HEART_MATRIX_PATH);
  const functions = parseFunctions(source);
  const names = new Set(functions.keys());

  it('解析器本身没有漏读：worklet 入口与关键边都在', () => {
    // 守卫：若解析失效（例如函数改名/改写），本测试应显式失败而非悄悄变绿。
    expect([...names]).toEqual(
      expect.arrayContaining([
        'clampBrightnessPercent',
        'easeOutCubic',
        'easeInOutCubic',
        'pulseMultiplierAt',
        'pulseHighlightMixAt',
        'ledBrightness01',
        'haloScaleFor',
        'haloOpacityFor',
        'parseHexColor',
        'mixHex',
      ]),
    );
    const worklets = [...functions.entries()]
      .filter(([, body]) => isWorklet(body))
      .map(([name]) => name);
    expect(worklets.sort()).toEqual(
      expect.arrayContaining([
        'haloOpacityFor',
        'haloScaleFor',
        'ledBrightness01',
        'mixHex',
        'pulseHighlightMixAt',
        'pulseMultiplierAt',
      ]),
    );
    // 关键边存在：修根因的三条链 + mixHex → parseHexColor 都在图中。
    expect(localCallees(functions.get('ledBrightness01') ?? '', names)).toEqual(
      expect.arrayContaining(['clampBrightnessPercent', 'pulseMultiplierAt']),
    );
    expect(localCallees(functions.get('haloScaleFor') ?? '', names)).toEqual(
      expect.arrayContaining(['clampBrightnessPercent', 'pulseMultiplierAt']),
    );
    expect(localCallees(functions.get('pulseMultiplierAt') ?? '', names)).toEqual(
      expect.arrayContaining(['easeOutCubic', 'easeInOutCubic']),
    );
    expect(localCallees(functions.get('mixHex') ?? '', names)).toEqual(
      expect.arrayContaining(['parseHexColor']),
    );
  });

  it('每个 worklet 传递调用的函数都带 worklet 标记', () => {
    const missing: string[] = [];
    const visited = new Set<string>();
    const queue = [...functions.entries()]
      .filter(([, body]) => isWorklet(body))
      .map(([name]) => name);
    while (queue.length > 0) {
      const name = queue.shift() as string;
      if (visited.has(name)) continue;
      visited.add(name);
      for (const callee of localCallees(functions.get(name) ?? '', names)) {
        if (!isWorklet(functions.get(callee) ?? '')) {
          missing.push(`${name} -> ${callee}`);
        } else if (!visited.has(callee)) {
          queue.push(callee);
        }
      }
    }
    expect(missing.sort()).toEqual([]);
  });

  it('HeartMatrix 的 useAnimatedStyle 直接调用的函数都带 worklet 标记', () => {
    const tsx = readSource(HEART_MATRIX_TSX_PATH);
    const bodies = extractAnimatedStyleBodies(tsx);
    // haloStyle / bodyStyle / rippleStyle 三处回调。
    expect(bodies).toHaveLength(3);
    const called = new Set<string>();
    for (const body of bodies) {
      for (const match of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (names.has(match[1])) called.add(match[1]);
      }
    }
    expect([...called].sort()).toEqual(
      expect.arrayContaining([
        'haloOpacityFor',
        'haloScaleFor',
        'ledBrightness01',
        'pulseHighlightMixAt',
      ]),
    );
    const missing = [...called].filter(
      (name) => !isWorklet(functions.get(name) ?? ''),
    );
    expect(missing.sort()).toEqual([]);
  });
});
