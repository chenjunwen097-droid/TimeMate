/**
 * 全板管脚单一真相源（core/pins）
 * ============================================================
 * 玩偶存在灯语固件（presence）使用这一套物理接线。
 * 任何脚号都只在这里定义一次，feature 的 hardware.h
 * 必须引用这里，禁止再写字面量。
 *
 * 历史教训：
 *  - LED_PIN 曾写成 5（旧触摸灯带时代）→ 固件一切正常但灯全黑，数据写到了没接线的脚上。
 *  - TOUCH_PIN 曾写成 1 → presence 固件触摸读数全零（实物接 GPIO10）。
 *
 * GPIO14 必须悬空（S3 触摸通道冲突），任何产品不得占用。
 *
 * 注意：本文件只管"脚接在哪"，不管"这个脚归谁用"。
 * 能力归属由各 feature 决定；互斥烧录时只有一个 feature 在板上运行。
 */
#pragma once

// ============ 物理接线（唯一定义）============
static const uint8_t PIN_LED      = 11;   // WS2812 数据线
static const uint8_t PIN_TOUCH    = 10;   // 触摸片（S3 触摸通道 10）

// I2S 麦克风（RX）与功放（TX）——灯光固件不初始化 I2S，仅用于静音拉低
static const int PIN_I2S_RX_SCK   = 4;
static const int PIN_I2S_RX_WS    = 5;
static const int PIN_I2S_RX_SD    = 6;
static const int PIN_I2S_TX_BCLK  = 15;
static const int PIN_I2S_TX_LRC   = 16;
static const int PIN_I2S_TX_DIN   = 7;

// ============ 编译期断言：物理脚不得互相冲突 ============
static_assert(PIN_LED != PIN_TOUCH,            "LED 与触摸不能共用同一 GPIO");
static_assert(PIN_TOUCH != 14,                 "GPIO14 必须悬空，不能接触摸（S3 触摸通道冲突）");
static_assert(PIN_I2S_RX_SCK != PIN_LED,       "I2S SCK 与 LED 冲突");
static_assert(PIN_I2S_TX_DIN != PIN_TOUCH,     "I2S DIN 与触摸冲突");

// 各 feature 的 hardware.h 引用本文件后，用自己的惯用名（LED_PIN / TOUCH_PIN /
// RX_SCK ...）绑定这些 PIN_*，不要再写任何字面量脚号。
