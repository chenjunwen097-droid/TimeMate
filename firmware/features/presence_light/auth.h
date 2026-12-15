static void initAuth() {
  if (strcmp(SELF_ID, "A") == 0) {
    gUser = AUTH_USER_A;
    gPass = AUTH_PASS_A;
  } else {
    gUser = AUTH_USER_B;
    gPass = AUTH_PASS_B;
  }
}

/**
 * 静音开关：presence 固件不发声，必须按死音频脚消除功放"嘶嘶"底噪。
 * 实现已抽到 drivers/pins.h；本处只保留编译开关与调用入口。
 *
 * 为什么做成编译开关而非无条件调用：由 platformio.ini 的 build_flags 决定，
 * 需要时（如临时调试音频底噪）可以单独关掉。
 */
#include "firmware/drivers/pins.h"

#ifndef PRESENCE_SILENCE_AUDIO
#define PRESENCE_SILENCE_AUDIO 0
#endif

static void buildTopics() {
  snprintf(TP_SELF_TOUCH, sizeof(TP_SELF_TOUCH), "pet/%s/%s/touch", PAIR_ID, SELF_ID);
  snprintf(TP_SELF_STATE, sizeof(TP_SELF_STATE), "pet/%s/%s/state", PAIR_ID, SELF_ID);
  snprintf(TP_SELF_CMD,   sizeof(TP_SELF_CMD),   "pet/%s/%s/cmd",   PAIR_ID, SELF_ID);
  snprintf(TP_PEER_TOUCH, sizeof(TP_PEER_TOUCH), "pet/%s/%s/touch", PAIR_ID, PEER_ID);
  // presence：手机发的状态广播（本机订阅自己那台用于守夜，订阅对方那台用于显示）
  snprintf(TP_SELF_PRESENCE, sizeof(TP_SELF_PRESENCE), "pet/%s/%s/presence", PAIR_ID, SELF_ID);
  snprintf(TP_PEER_PRESENCE, sizeof(TP_PEER_PRESENCE), "pet/%s/%s/presence", PAIR_ID, PEER_ID);
  // 对方玩偶的 state：它离线时 broker 会在这里代发遗嘱
  snprintf(TP_PEER_STATE, sizeof(TP_PEER_STATE), "pet/%s/%s/state", PAIR_ID, PEER_ID);
  // 思念事件与回执（"想你"是全系统唯一允许跨设备写入的东西，见设计文档 §9.4）
  snprintf(TP_SELF_MISS,    sizeof(TP_SELF_MISS),    "pet/%s/%s/miss",    PAIR_ID, SELF_ID);
  snprintf(TP_SELF_RECEIPT, sizeof(TP_SELF_RECEIPT), "pet/%s/%s/receipt", PAIR_ID, SELF_ID);
  snprintf(TP_SELF_INBOX,   sizeof(TP_SELF_INBOX),   "pet/%s/%s/inbox",   PAIR_ID, SELF_ID);
  // 订阅用的通配
  snprintf(TP_SELF_SUB, sizeof(TP_SELF_SUB), "pet/%s/%s/cmd",  PAIR_ID, SELF_ID);
  snprintf(TP_PEER_SUB, sizeof(TP_PEER_SUB), "pet/%s/%s/touch", PAIR_ID, PEER_ID);
}

static void startPulse(CRGB color, float gain) {
  gPulseColor = color;
  gPulseGain  = gain;
  gPulseStart = millis();
  gPulsing    = true;
}

// ==================== 4.5 策略层（纯判断，不碰 LED）====================
// 与 state-light-sim/index.html 的 resolveShow() 逐行对应。
// 这一层只回答一个问题："现在该显示什么"，不做任何渲染。
// 拆开的好处：观感不对时先怀疑渲染，逻辑不对时只改这里，两边不互相污染。

/** SNTP 没同步前 time() 是 1970，任何基于时间的判断都必须先问这一句 */
