/**
 * 管脚状态管理（drivers/pins）—— 无业务逻辑
 * ============================================================
 * 来源：presence_light/auth.h 的 silenceAudio（原来塞在认证模块里，位置错误）。
 *
 * 板上焊着 I2S 麦克风 + 功放，功放没有使能/SD 脚，一上电就放大。
 * 灯光固件不初始化 I2S 时这些脚悬空，功放把 DIN 上的随机电平放大成持续"嘶嘶"声。
 * 本函数把这些脚按到确定电平，消除底噪。
 *
 * 调用时机：presence 固件在 PRESENCE_SILENCE_AUDIO=1 时调用（默认已开）。
 *
 * 这是方案里「core/pins 编译期管脚断言」的运行时对应物：
 * 编译期保证脚号不冲突，运行时保证不发声的产品把音频脚按到确定态。
 */
#pragma once

#include "firmware/core/pins.h"

/**
 * 静音音频链路：把功放/麦克风的时钟与数据脚按到确定电平。
 * 只影响数字脚状态，不改任何音频算法或固件配置。
 */
static void silenceAudioPins() {
  const uint8_t clockAndData[] = {
      (uint8_t)PIN_I2S_TX_BCLK,  // 15
      (uint8_t)PIN_I2S_TX_LRC,   // 16
      (uint8_t)PIN_I2S_TX_DIN,   // 7
      (uint8_t)PIN_I2S_RX_SCK,   // 4
      (uint8_t)PIN_I2S_RX_WS     // 5
  };
  for (uint8_t i = 0; i < sizeof(clockAndData); i++) {
    pinMode(clockAndData[i], OUTPUT);
    digitalWrite(clockAndData[i], LOW);
  }
  pinMode(PIN_I2S_RX_SD, INPUT_PULLDOWN);  // 麦克风数据输出，下拉确定态
}

/** 兼容旧名：presence 现有代码调的是 silenceAudio()。*/
static inline void silenceAudio() { silenceAudioPins(); }
