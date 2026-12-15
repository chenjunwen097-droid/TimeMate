/**
 * 触摸状态机（drivers/touch_state）
 * ============================================================
 * 来源：经真机长期验证的 pollTouchDown() 实现。
 * 只负责把原始触摸读数变成稳定的「按下/松开」边沿，不含任何业务逻辑。
 *
 * 为什么必须有这一层（都是真机踩过的坑）：
 *  1) base 必须自己慢跟踪，且只在「判定没碰到」时跟。
 *     若每轮用硬件 benchmark 覆盖 base，长按时 base 会漂到「被按住」的读数，
 *     松手后 dev 恒 > 阈值 → 固件认为手指从没松开 → 永远不会有下一次按下边沿
 *     （录音停不下来 / 灯光摸一次后失效）。
 *  2) 按下和松开用两个阈值（迟滞）：press 高于 release，防临界抖动。
 *  3) 连续「按住」超过 latchMs 判为基准漂移/浮空，强制释放并等一次干净采样。
 *     没有这条，一旦锁死整个触摸键永久失效。
 *
 * 用法：
 *   static TouchDetector ts;
 *   ts.begin(baseValue);                       // 校准后给一个初始基线
 *   // 主循环每个 tick（约 10ms）调一次：
 *   TouchEdge e = ts.poll(millis(), rawValue, pressDelta, releaseDelta);
 *   if (e == EDGE_DOWN) ... ; if (e == EDGE_UP) ... ;
 *   // 想看当前稳定状态：ts.down()
 */
#pragma once

#include <stdint.h>
#include <stdlib.h>   // labs()

enum TouchEdge : uint8_t { EDGE_NONE = 0, EDGE_DOWN = 1, EDGE_UP = 2 };

class TouchDetector {
 public:
  uint32_t base        = 0;       // 慢跟踪的基线（外部可读，用于调试打印）
  uint32_t pressDelta  = 2500;
  uint32_t releaseDelta= 1500;
  float    trackAlpha  = 0.01f;   // 空闲时 base 向 raw 靠拢的比例
  uint8_t  pressNeed   = 3;       // 连续 N 帧超阈值才确认按下
  uint8_t  releaseNeed = 5;       // 连续 N 帧低于阈值才确认松开
  uint32_t hitGapMs    = 400;     // 两次触摸最小间隔，防浮地自触发
  uint32_t latchMs     = 15000;   // 连续按住超时强制释放（0=关闭）

  void begin(uint32_t initialBase) {
    base = initialBase;
    down_ = false;
    overCnt_ = underCnt_ = 0;
    lastHit_ = 0;
    downSince_ = 0;
    needClean_ = false;
  }

  /** 每 tick 调一次。raw=当前读值（0 或 >=sentinel 视为无效）。返回本 tick 产生的边沿。*/
  TouchEdge poll(uint32_t now, uint32_t raw, uint32_t sentinel,
                 uint32_t press, uint32_t release) {
    pressDelta = press;
    releaseDelta = release;
    if (pressDelta < 1) pressDelta = 1;

    // ① 只在「没按下」时慢跟踪 base。按下期间冻结，绝不吃进峰值。
    if (!down_ && raw > 0 && raw < sentinel && base >= 1000) {
      base = (uint32_t)((float)base * (1.0f - trackAlpha) + (float)raw * trackAlpha);
    }

    bool sat = (raw == 0) || (raw >= sentinel) || (base < 1000);
    long dev = sat ? 0 : labs((long)raw - (long)base);

    // ② 强制释放后，必须先看到一次「确实没碰」的采样，才重新收边沿。
    if (needClean_) {
      down_ = false;
      overCnt_ = underCnt_ = 0;
      if (dev < (long)releaseDelta) needClean_ = false;
      return EDGE_NONE;
    }

    TouchEdge edge = EDGE_NONE;
    if (!down_) {
      if (lastHit_ != 0 && (uint32_t)(now - lastHit_) < hitGapMs) {
        overCnt_ = 0;                       // 间隔太短，忽略（防自触发）
      } else if (dev > (long)pressDelta) {
        if (++overCnt_ >= pressNeed) {
          overCnt_ = underCnt_ = 0;
          down_ = true;
          lastHit_ = now;
          downSince_ = now;
          edge = EDGE_DOWN;
        }
      } else {
        overCnt_ = 0;
      }
    } else {
      if (dev < (long)releaseDelta) {
        if (++underCnt_ >= releaseNeed) {
          underCnt_ = overCnt_ = 0;
          down_ = false;
          downSince_ = 0;
          edge = EDGE_UP;
        }
      } else {
        underCnt_ = 0;
      }
    }

    // ③ 兜底：一直「按着」超过 latchMs，判为漂移/浮空，强制释放。
    if (down_ && latchMs > 0 && (uint32_t)(now - downSince_) > latchMs) {
      down_ = false;
      downSince_ = 0;
      overCnt_ = underCnt_ = 0;
      needClean_ = true;
      return EDGE_UP;                       // 让上层把状态复位
    }
    return edge;
  }

  bool down() const { return down_; }

 private:
  bool     down_       = false;
  uint8_t  overCnt_    = 0;
  uint8_t  underCnt_   = 0;
  uint32_t lastHit_    = 0;
  uint32_t downSince_  = 0;
  bool     needClean_  = false;
};
