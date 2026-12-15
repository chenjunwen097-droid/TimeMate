#include "firmware/features/presence_light/peek_curve.h"

static float missCurve(uint32_t t) {
  if (t < 300)                    return 1.00f;   // 第一下
  if (t < 550)                    return 0.15f;   // 收
  if (t < 900)                    return 1.00f;   // 第二下
  if (t < MISS_HOLD_MS)           return 1.00f;   // 常量
  if (t < MISS_HOLD_MS + MISS_FADE_MS)
    return 1.0f - (float)(t - MISS_HOLD_MS) / (float)MISS_FADE_MS;
  return 0.0f;
}

static bool inMask(uint8_t mask, uint8_t i) {
  if (mask == 0) return true;
  if (mask == 1) { for (uint8_t k = 0; k < HEART_N; k++)   if (HEART_LEDS[k]   == i) return true; return false; }
  if (mask == 2) { for (uint8_t k = 0; k < SCATTER_N; k++) if (SCATTER_LEDS[k] == i) return true; return false; }
  return false;
}

/** 按 Show 的配置画一帧，不含淡入 */
static void paintShow(Show show, uint32_t now, CRGB* out) {
  const ShowCfg& c = SHOW_CFG[show];

  float    gain   = 1.0f;
  uint32_t period = c.period;

  // 夜间调光与守夜正交：守夜是"全灭"，这是"压暗"。两者叠加时守夜优先（DND 的 L 本来就是 0）
  if (inNightDim() && show != SHOW_DND) {
    gain = 0.35f;
    if (period) period = (uint32_t)(period * 1.4f);   // 更慢 = 更安静
  }

  float lvl;   // 0–1，最终乘 CAP_DUTY
  if (show == SHOW_MISS) {
    lvl = missCurve(now - gShowSince);
  } else if (period == 0) {
    lvl = c.L / 100.0f;
  } else {
    // 不是正弦：0.5-0.5cos 会让高亮段停留太久，看起来像"喘"。2.2 次幂让低亮度停留更久、峰值更短促
    float u      = 0.5f - 0.5f * cosf(TWO_PI * (float)(now % period) / (float)period);
    float shaped = powf(u, 2.2f);
    float L      = c.L / 100.0f;
    if (c.decay < 1.0f) {                       // presleep：逐周期变暗，地板 12
      int32_t decayEl = elapsedMs(now, gShowSince);
      if (decayEl < 0) decayEl = 0;
      float cyc = (float)decayEl / (float)c.period;
      if (cyc > 10.0f) cyc = 10.0f;
      L *= powf(c.decay, cyc);
      if (L < 0.12f) L = 0.12f;
    }
    lvl = L * (c.base + (1.0f - c.base) * shaped);   // base 是呼吸下限：余烬不能熄灭
  }

  float duty = CAP_DUTY * lvl * gain;            // 0–90，硬上限见电流预算
  if (duty < 0) duty = 0;
  if (duty > CAP_DUTY) duty = CAP_DUTY;

  for (uint8_t i = 0; i < NUM_LEDS; i++) {
    if (!inMask(c.mask, i)) { out[i] = CRGB::Black; continue; }
    out[i].r = (uint8_t)((uint16_t)c.r * duty / 255.0f);
    out[i].g = (uint8_t)((uint16_t)c.g * duty / 255.0f);
    out[i].b = (uint8_t)((uint16_t)c.b * duty / 255.0f);
  }
}

static CRGB     gFrame[NUM_LEDS];   // 本帧
static CRGB     gPrev[NUM_LEDS];    // 上一帧，用于交叉淡入
static uint16_t gFadeDur = 700;

static void render(uint32_t now) {
  // ── 守夜窥视（说明书 §3，本地覆盖层，优先级高于一切其它灯效）──────────
  // 夜里醒来轻触顶额电极 → 微亮看一眼对方的当前状态 4 秒 → 淡出回黑。
  // 只有守夜中才有意义：醒着时触摸走下面的普通 pulse 轻反馈。
  // 它刻意不经过 paintShow / 交叉淡入：那是"状态"的渲染路径，而窥视是一次性动作，
  // 结束必须干净地落回 SHOW_DND 的全黑，不能被 gPrev 残留拖出尾巴。
  if (gPeekStart && dndActive()) {
    int32_t peekEl = elapsedMs(now, gPeekStart);
    if (peekEl < 0) peekEl = 0;                // 同轮内消息记录了更晚时刻，当刚发生
    uint32_t peekMs = (uint32_t)peekEl;
    float gain = doll::peekGain(peekMs, PEEK_HOLD_MS, PEEK_FADE_MS);
    if (gain <= 0.0f) {
      gPeekStart = 0;                          // 结束，落回守夜全黑
    } else {
      // 窥视显示的是"对方此刻的状态色"，微亮。这样它是有信息的：
      // 醒来的人看一眼就知道对方是在家/出门/睡前/睡了，而不是一盏无意义的灯。
      Show peekShow = gPeer.hasData && presenceTrusted(now)
                        ? mapState(gPeer.st) : SHOW_LOST;
      const ShowCfg& c = SHOW_CFG[peekShow];
      float duty = CAP_DUTY * PEEK_GAIN * gain;
      for (uint8_t i = 0; i < NUM_LEDS; i++) {
        leds[i].r = (uint8_t)((uint16_t)c.r * duty / 255.0f);
        leds[i].g = (uint8_t)((uint16_t)c.g * duty / 255.0f);
        leds[i].b = (uint8_t)((uint16_t)c.b * duty / 255.0f);
      }
      FastLED.show();
      return;
    }
  }

  // 本机触摸的轻反馈：只在自己醒着时给，守夜期间摸不出任何光。
  // 顺手把被打断的脉冲清掉，否则守夜结束后它会从中断处"复活"一下。
  if (gPulsing && dndActive()) gPulsing = false;

  if (gPulsing && !dndActive()) {
    uint32_t el = now - gPulseStart;
    if (el >= PULSE_MS) {
      gPulsing = false;
    } else {
      float k    = el / (float)PULSE_MS;
      float amp  = (1.0f - k) * gPulseGain;
      for (uint8_t i = 0; i < NUM_LEDS; i++) {
        float ph = (float)i / NUM_LEDS * TWO_PI - k * TWO_PI * 2.0f;
        float w  = (sinf(ph) + 1.0f) * 0.5f;
        CRGB c = gPulseColor;
        c.nscale8_video((uint8_t)(255.0f * amp * (0.30f + 0.70f * w)));
        leds[i] = c;
      }
      FastLED.show();
      return;
    }
  }

  // 策略 → 显示
  Show want = resolveShow(now);
  static bool diagPending = false;
  if (want != gShown) {
    // 离开"想你"要走 2 秒淡出：情绪产品里硬切等于"啪"地关灯
    gFadeDur  = (gShown == SHOW_MISS) ? MISS_FADE_MS : SHOW_CFG[want].fade;
    gShown    = want;
    gShowSince = now;
    diagPending = true;
    Serial.printf("[show] → %u\n", (unsigned)want);
  }

  paintShow(gShown, now, gFrame);

  // 每次换效果打印一帧里最亮的 RGB，给现场一个"到底发出去什么颜色"的硬证据。
  // 只在切换时打，不周期打印 —— 无读端时 USB CDC 写多了会拖慢主循环。
  if (diagPending) {
    diagPending = false;
    uint8_t mr = 0, mg = 0, mb = 0;
    for (uint8_t i = 0; i < NUM_LEDS; i++) {
      if (gFrame[i].r > mr) mr = gFrame[i].r;
      if (gFrame[i].g > mg) mg = gFrame[i].g;
      if (gFrame[i].b > mb) mb = gFrame[i].b;
    }
    Serial.printf("[diag] show=%u rgb=%u,%u,%u duty_cap=%u\n",
                  (unsigned)gShown, mr, mg, mb, (unsigned)CAP_DUTY);
  }

  // 用有符号差值：now 可能因同轮内 mqtt.loop() 记录了更晚的 gShowSince 而略小，
  // 无符号相减会下溢成 ≈2^32 → f 变成天文数字 → 交叉淡入瞬间跳到新帧（硬切感）。
  int32_t fadeEl = elapsedMs(now, gShowSince);
  if (fadeEl < 0) fadeEl = 0;
  float f = gFadeDur ? (float)fadeEl / (float)gFadeDur : 1.0f;
  if (f > 1.0f) f = 1.0f;

  // 交叉淡入：冻结上一帧，随时间混到新效果。不做硬切。
  for (uint8_t i = 0; i < NUM_LEDS; i++) {
    leds[i].r = (uint8_t)(gPrev[i].r * (1.0f - f) + gFrame[i].r * f);
    leds[i].g = (uint8_t)(gPrev[i].g * (1.0f - f) + gFrame[i].g * f);
    leds[i].b = (uint8_t)(gPrev[i].b * (1.0f - f) + gFrame[i].b * f);
    gPrev[i]  = leds[i];
  }
  FastLED.show();
}

// ==================== 10. setup / loop ====================
