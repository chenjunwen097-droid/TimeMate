#pragma once
#include <cstdint>

/**
 * 守夜"轻触窥视"的亮度包络 —— 纯 C++，不依赖 Arduino，可在主机上单测。
 *
 * 说明书 §3 的承诺：守夜全黑期间，夜里醒来轻触顶额电极，
 * 微亮窥视 4 秒后自动淡出回黑。
 *
 * 形状刻意做成"常量 4s + 短淡出"，不做呼吸：
 *   - 呼吸会被误读成"玩偶还醒着"，与守夜语义冲突；
 *   - 常量段让醒来的人有足够时间看清对方的状态色；
 *   - 短淡出避免"啪"地熄灯在暗房里吓人。
 */

namespace doll {

/** 返回 0..1 的窥视增益；0 表示窥视已结束，应落回守夜全黑。 */
static inline float peekGain(uint32_t elapsedMs, uint32_t holdMs, uint32_t fadeMs) {
  if (elapsedMs < holdMs) return 1.0f;
  if (fadeMs == 0) return 0.0f;
  if (elapsedMs < holdMs + fadeMs) {
    return 1.0f - static_cast<float>(elapsedMs - holdMs) / static_cast<float>(fadeMs);
  }
  return 0.0f;
}

}  // namespace doll
