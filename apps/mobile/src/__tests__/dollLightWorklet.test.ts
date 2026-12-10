/// <reference types="node" />
/**
 * 灯语 worklet 传递调用链回归测试（issue 03，P0）。
 *
 * 背景：2026-12-10 真机 release 下点「玩偶灯语」闪退，adb logcat 抓到 3 次
 * 相同崩溃 `com.facebook.jni.CppException: [Worklets] Tried to synchronously
 * call a Remote Function`，栈顶 haloScaleFor ← 灯语组件 useAnimatedStyle。
 * Jest 抓不到它：Reanimated 全被 mock，动画又被 JEST_WORKER_ID 守卫跳过。
 *
 * 真正根因（已逐链核对，不是 issue 文件里写的“haloScaleFor 不是 worklet”——
 * 它在 84ba267 里就已有 'worklet' 标记）：worklet 在 UI 线程同步调用了
 * 普通 JS 函数。Reanimated 要求 worklet 传递调用的每个函数本身也是
 * worklet，否则 UI Runtime 上抛上述 C++ 异常。
 *
 * 本测试是源码级调用链测试：解析 heartMatrix.ts，从每个带 'worklet' 标记
 * 的函数出发建传递调用图，断言图内每个被调函数都带 'worklet' 标记；再
 * 解析 GlowingHeart.tsx 的 useAnimatedStyle 回调，断言其直接调用的
 * glowingHeart / heartMatrix 函数也都带标记，并对 glowingHeart.ts
 * 做同样的传递调用链检查。只断言标记存在，不跑真 worklet、不造假。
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
const GLOWING_HEART_PATH = 'src/components/doll/glowingHeart.ts';
const GLOWING_HEART_TSX_PATH = 'src/components/doll/GlowingHeart.tsx';
const BIG_HEART_PATH = 'src/doll/DollBigHeart.tsx';
const LIGHT_PATH = 'src/app/doll/light.tsx';
const HOME_PATH = 'src/app/(tabs)/index.tsx';
const BREATH_CLOCK_PATH = 'src/doll/breathClock.ts';

/**
 * 从源码中抽出顶层函数定义：名字 → 函数体起始后的源码。
 * 认三种写法：`function name(` 声明、`const name = (...) =>` 与
 * `const name = x =>` 箭头函数 helper（后者未来出现在 worklet 调用
 * 链里时 BFS 必须看得见）。三种写法的匹配按源码位置合并排序，
 * 函数体截到下一个定义的起始处。
 */
function parseFunctions(source: string): Map<string, string> {
  const patterns = [
    /(?:export\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g,
    /(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\([^)]*\)\s*(?::[^\n=>]+)?=>/g,
    /(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?[A-Za-z_$][\w$]*\s*=>/g,
  ];
  type Hit = { name: string; index: number; end: number };
  const hits: Hit[] = [];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      hits.push({
        name: match[1],
        index: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
      });
    }
  }
  hits.sort((a, b) => a.index - b.index);
  const functions = new Map<string, string>();
  hits.forEach((hit, index) => {
    if (functions.has(hit.name)) return;
    const bodyEnd =
      index + 1 < hits.length ? hits[index + 1].index : source.length;
    functions.set(hit.name, source.slice(hit.end, bodyEnd));
  });
  return functions;
}

function isWorklet(body: string): boolean {
  // 'worklet' 标记后分号可有可无（ASI）；只认字符串字面量本身。
  return /['"]worklet['"]\s*;?/.test(body);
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
 * 正则跨行匹配，避免回调内嵌套对象字面量时截断。扫描时跳过字符串
 * （单/双引号、模板字面量含 ${} 插值）、行注释与块注释里的花括号，
 * 否则回调里写个 '}' 字符串或注释就会提前截断。
 * 已知局限：正则字面量里的花括号不跳过——当前三个回调里没有正则，
 * 出现时本测试会显式失败（bodies 数量断言），不要静默通过。
 */
function extractAnimatedStyleBodies(source: string): string[] {
  const bodies: string[] = [];
  const marker = /useAnimatedStyle\s*\(\s*\(\s*\)\s*=>\s*\{/g;
  for (const match of source.matchAll(marker)) {
    const bodyStart = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let i = bodyStart;
    // 扫描器状态：code | 单引号 | 双引号 | 模板字面量 | 行注释 | 块注释。
    // tplStack 记每次进入 ${} 插值时的花括号深度，插值闭合时回到模板。
    let mode: 'code' | 'sq' | 'dq' | 'tpl' | 'line' | 'block' = 'code';
    const tplStack: number[] = [];
    while (i < source.length) {
      const ch = source[i];
      const next = source[i + 1];
      if (mode === 'line') {
        if (ch === '\n') mode = 'code';
        i += 1;
        continue;
      }
      if (mode === 'block') {
        if (ch === '*' && next === '/') {
          mode = 'code';
          i += 2;
          continue;
        }
        i += 1;
        continue;
      }
      if (mode === 'sq' || mode === 'dq') {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if ((mode === 'sq' && ch === "'") || (mode === 'dq' && ch === '"')) {
          mode = 'code';
        }
        i += 1;
        continue;
      }
      if (mode === 'tpl') {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === '`') {
          mode = 'code';
          i += 1;
          continue;
        }
        if (ch === '$' && next === '{') {
          tplStack.push(depth);
          mode = 'code';
          i += 2;
          continue;
        }
        i += 1;
        continue;
      }
      // mode === 'code'
      if (ch === '/' && next === '/') {
        mode = 'line';
        i += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        mode = 'block';
        i += 2;
        continue;
      }
      if (ch === "'") {
        mode = 'sq';
        i += 1;
        continue;
      }
      if (ch === '"') {
        mode = 'dq';
        i += 1;
        continue;
      }
      if (ch === '`') {
        mode = 'tpl';
        i += 1;
        continue;
      }
      if (ch === '{') {
        depth += 1;
        i += 1;
        continue;
      }
      if (ch === '}') {
        if (tplStack.length > 0 && depth === tplStack[tplStack.length - 1]) {
          // 闭合一个 ${} 插值：回到模板字面量，深度不变。
          tplStack.pop();
          mode = 'tpl';
          i += 1;
          continue;
        }
        depth -= 1;
        if (depth === 0) break;
        i += 1;
        continue;
      }
      i += 1;
    }
    bodies.push(source.slice(bodyStart, i));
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
    // 票04：轻拍不再 scale 膨胀，haloScaleFor 不再调脉冲乘数。
    expect(localCallees(functions.get('haloScaleFor') ?? '', names)).toEqual(
      expect.arrayContaining(['clampBrightnessPercent']),
    );
    expect(localCallees(functions.get('haloScaleFor') ?? '', names)).not.toContain(
      'pulseMultiplierAt',
    );
    expect(localCallees(functions.get('pulseMultiplierAt') ?? '', names)).toEqual(
      expect.arrayContaining(['easeOutCubic', 'easeInOutCubic']),
    );
    expect(localCallees(functions.get('mixHex') ?? '', names)).toEqual(
      expect.arrayContaining(['parseHexColor']),
    );
  });

  it('解析器没有漏掉任何顶层函数式 helper（箭头函数也在内）', () => {
    // 大声失败的守卫：若以后有人加了箭头函数 helper 而 parseFunctions
    // 的写法没认出来，本测试显式失败，而不是让 BFS 静默漏掉一条边。
    // 只看行首（顶层）的 const 赋值，RHS 以 ( 、标识符 => 或 function 开头；
    // 对象 / 数字 / 字符串常量（RHS 以 { / 数字 / 引号开头）不在内。
    const declared = new Set<string>();
    const arrowDecl =
      /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::(?:[^=\n]|=(?=>))+)?=\s*(?:async\s+)?(?:\(|[A-Za-z_$][\w$]*\s*=>|function\b)/gm;
    for (const match of source.matchAll(arrowDecl)) {
      declared.add(match[1]);
    }
    const unparsed = [...declared].filter((name) => !names.has(name));
    expect(unparsed).toEqual([]);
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

  it('glowingHeart 每个 worklet 传递调用的函数都带 worklet 标记', () => {
    const glowingFunctions = parseFunctions(readSource(GLOWING_HEART_PATH));
    // 合并两模块：glowingHeart 的 worklet 会跨模块调 heartMatrix 的函数。
    const merged = new Map([...functions, ...glowingFunctions]);
    const mergedNames = new Set(merged.keys());
    expect([...glowingFunctions.keys()]).toEqual(
      expect.arrayContaining([
        'heartPatScaleAt',
        'heartScaleFor',
        'heartRippleOpacityAt',
        'heartRippleScaleAt',
        'heartBodyOpacityFor',
        'heartHaloOpacityFor',
        'heartHaloScaleFor',
      ]),
    );
    const missing: string[] = [];
    const visited = new Set<string>();
    const queue = [...glowingFunctions.entries()]
      .filter(([, body]) => isWorklet(body))
      .map(([name]) => name);
    expect(queue.length).toBeGreaterThan(0);
    while (queue.length > 0) {
      const name = queue.shift() as string;
      if (visited.has(name)) continue;
      visited.add(name);
      for (const callee of localCallees(merged.get(name) ?? '', mergedNames)) {
        if (!isWorklet(merged.get(callee) ?? '')) {
          missing.push(`${name} -> ${callee}`);
        } else if (!visited.has(callee)) {
          queue.push(callee);
        }
      }
    }
    expect(missing.sort()).toEqual([]);
  });

  it('GlowingHeart 的 useAnimatedStyle 直接调用的函数都带 worklet 标记', () => {
    const glowingFunctions = parseFunctions(readSource(GLOWING_HEART_PATH));
    const merged = new Map([...functions, ...glowingFunctions]);
    const mergedNames = new Set(merged.keys());
    const tsx = readSource(GLOWING_HEART_TSX_PATH);
    const bodies = extractAnimatedStyleBodies(tsx);
    // haloStyle / bodyStyle / rippleStyle 三处回调。
    expect(bodies).toHaveLength(3);
    const called = new Set<string>();
    for (const body of bodies) {
      for (const match of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (mergedNames.has(match[1])) called.add(match[1]);
      }
    }
    expect([...called].sort()).toEqual(
      expect.arrayContaining([
        'heartBodyOpacityFor',
        'heartHaloOpacityFor',
        'heartHaloScaleFor',
        'heartRippleOpacityAt',
        'heartRippleScaleAt',
        'heartScaleFor',
      ]),
    );
    const missing = [...called].filter(
      (name) => !isWorklet(merged.get(name) ?? ''),
    );
    expect(missing.sort()).toEqual([]);
  });

  it('DollBigHeart 每个 worklet 传递调用的函数都带 worklet 标记（票04）', () => {
    const heartFunctions = parseFunctions(readSource(BIG_HEART_PATH));
    expect([...heartFunctions.keys()]).toEqual(
      expect.arrayContaining([
        'breathGainAt',
        'missPulseGainAt',
        'dollHeartGainAt',
        'patScatterLayerGainAt',
      ]),
    );
    const names = new Set(heartFunctions.keys());
    const missing: string[] = [];
    const visited = new Set<string>();
    const queue = [...heartFunctions.entries()]
      .filter(([, body]) => isWorklet(body))
      .map(([name]) => name);
    expect(queue.length).toBeGreaterThan(0);
    while (queue.length > 0) {
      const name = queue.shift() as string;
      if (visited.has(name)) continue;
      visited.add(name);
      for (const callee of localCallees(heartFunctions.get(name) ?? '', names)) {
        if (!isWorklet(heartFunctions.get(callee) ?? '')) {
          missing.push(`${name} -> ${callee}`);
        } else if (!visited.has(callee)) {
          queue.push(callee);
        }
      }
    }
    expect(missing.sort()).toEqual([]);
    // useAnimatedStyle 回调直接调用的本地函数也必须带标记。
    const bodies = extractAnimatedStyleBodies(readSource(BIG_HEART_PATH));
    // HeartFace + ScatterLayer 两处回调。
    expect(bodies.length).toBeGreaterThanOrEqual(2);
    const called = new Set<string>();
    for (const body of bodies) {
      for (const match of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (names.has(match[1])) called.add(match[1]);
      }
    }
    expect([...called]).toEqual(
      expect.arrayContaining(['dollHeartGainAt', 'patScatterLayerGainAt']),
    );
    expect(
      [...called].filter((name) => !isWorklet(heartFunctions.get(name) ?? '')),
    ).toEqual([]);
  });

  it('灯语页 useAnimatedStyle 调用的波形函数都带 worklet 标记（票04）', () => {
    const heartFunctions = parseFunctions(readSource(BIG_HEART_PATH));
    const lightSource = readSource(LIGHT_PATH);
    const lightFunctions = parseFunctions(lightSource);
    const merged = new Map([...heartFunctions, ...lightFunctions]);
    const bodies = extractAnimatedStyleBodies(lightSource);
    expect(bodies.length).toBeGreaterThanOrEqual(2);
    const called = new Set<string>();
    for (const body of bodies) {
      for (const match of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (merged.has(match[1])) called.add(match[1]);
      }
    }
    expect([...called]).toContain('dollDotGainAt');
    expect(
      [...called].filter((name) => !isWorklet(merged.get(name) ?? '')),
    ).toEqual([]);
  });
});

describe('票07 全局呼吸时钟守卫', () => {
  it('breathClock 是共享单例：makeMutable + 统一 4s 半周期往返', () => {
    const clock = readSource(BREATH_CLOCK_PATH);
    expect(clock).toMatch(/makeMutable/);
    expect(clock).toMatch(/dollBreathSharedValue/);
    expect(clock).toMatch(/useDollBreathClock/);
    expect(clock).toMatch(/DOLL_UNIFIED_BREATH_PERIOD_SECONDS/);
    expect(clock).toMatch(/withRepeat/);
    // 减动效处理保持。
    expect(clock).toMatch(/prefers-reduced-motion/);
    expect(clock).toMatch(/isReduceMotionEnabled/);
  });

  it('灯语页与首页胶囊字面共用同一 breath，不再各自建时钟', () => {
    for (const path of [LIGHT_PATH, HOME_PATH]) {
      const source = readSource(path);
      expect(source).toMatch(/useDollBreathClock/);
      expect(source).not.toMatch(/const breath = useSharedValue/);
    }
  });

  it('首页胶囊 useAnimatedStyle 调用的波形函数都带 worklet 标记', () => {
    const heartFunctions = parseFunctions(readSource(BIG_HEART_PATH));
    const homeSource = readSource(HOME_PATH);
    const homeFunctions = parseFunctions(homeSource);
    const merged = new Map([...heartFunctions, ...homeFunctions]);
    const bodies = extractAnimatedStyleBodies(homeSource);
    expect(bodies.length).toBeGreaterThanOrEqual(2);
    const called = new Set<string>();
    for (const body of bodies) {
      for (const match of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (merged.has(match[1])) called.add(match[1]);
      }
    }
    expect([...called]).toEqual(
      expect.arrayContaining(['breathGainAt', 'missPulseGainAt']),
    );
    expect(
      [...called].filter((name) => !isWorklet(merged.get(name) ?? '')),
    ).toEqual([]);
  });
});
