/**
 * 全局呼吸时钟（doll-light-v5 票07）：8 灯点、大爱心、首页胶囊
 * 字面共用同一个 shared value——同周期（4s）、同相位、同步闪烁，
 * 不再各页面自建时钟靠「同起始相位」近似对齐。亮度只由滑条控制，
 * 呼吸下限 0.15 由 breathGainAt 保证；守夜无光，想念事件期间
 * 本时钟继续推进不重置、双脉叠加在呼吸打底之上（各调用方波形
 * 函数处理，见 missPulseGainAt）。
 *
 * 生命周期引用计数：第一个消费者挂载时启动循环，最后一个卸载时
 * 停。减动效（Web prefers-reduced-motion / 原生 Reduce Motion）时
 * 固定在中位 0.5 不循环。main 不注册 clock（待追认项）：首页/灯语
 * 页任一挂载即启动，两页同在导航栈时相位天然一致。
 */
import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import {
  Easing,
  cancelAnimation,
  makeMutable,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { DOLL_UNIFIED_BREATH_PERIOD_SECONDS } from './protocol';

/**
 * 共享单例。Jest 的 reanimated mock 没有 makeMutable，退回普通
 * { value } 对象（动画在 Jest 下本就被守卫跳过，只验接线）。
 */
export const dollBreathSharedValue: SharedValue<number> =
  typeof makeMutable === 'function'
    ? makeMutable(0.45)
    : ({ value: 0.45 } as SharedValue<number>);

let consumers = 0;
let running = false;

function setBreath(next: number): void {
  dollBreathSharedValue.value = next;
}

function startBreathClock(): void {
  if (running) return;
  running = true;
  if (process.env.JEST_WORKER_ID) {
    setBreath(0.5);
    return;
  }
  const startLoop = () => {
    // 启动前消费者可能已全部卸载（减动效查询是异步的）。
    if (!running || consumers === 0) return;
    setBreath(
      withRepeat(
        withTiming(1, {
          duration: (DOLL_UNIFIED_BREATH_PERIOD_SECONDS * 1000) / 2,
          easing: Easing.inOut(Easing.cubic),
        }),
        -1,
        true,
      ),
    );
  };
  if (Platform.OS === 'web') {
    const reduced =
      typeof globalThis.window !== 'undefined' &&
      typeof globalThis.window.matchMedia === 'function' &&
      globalThis.window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setBreath(0.5);
      return;
    }
    startLoop();
    return;
  }
  void AccessibilityInfo.isReduceMotionEnabled()
    .then((reduced) => {
      if (reduced) {
        if (running && consumers > 0) setBreath(0.5);
        return;
      }
      startLoop();
    })
    .catch(() => {
      startLoop();
    });
}

function stopBreathClock(): void {
  running = false;
  cancelAnimation(dollBreathSharedValue);
  setBreath(0.45);
}

/**
 * 取全局呼吸时钟并持有其生命周期。返回值恒为同一 shared value，
 * 可直接传给大爱心/灯点/胶囊的 useAnimatedStyle（只读 .value，
 * 不调用本文件任何函数，worklet 链不受影响）。
 */
export function useDollBreathClock(): SharedValue<number> {
  useEffect(() => {
    consumers += 1;
    startBreathClock();
    return () => {
      consumers -= 1;
      if (consumers === 0) stopBreathClock();
    };
  }, []);
  return dollBreathSharedValue;
}
