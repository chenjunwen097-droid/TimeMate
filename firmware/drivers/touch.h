/**
 * 触摸驱动（drivers/touch）—— 无业务逻辑
 * ============================================================
 * 为什么必须用它，而不是 Arduino 标准 touchRead()：
 *   ESP32-S3 上 Arduino 的 touchRead() 在本工程配置下返回全 0
 *   （presence 固件烧进去 baseline=0、raw 恒 0，两板都这样）。
 *   本驱动用 IDF 原生 touch sensor API：显式建控制器、建通道、启动连续扫描，
 *   再读 SMOOTH 数据 —— 经真机验证可用。
 *
 * 关键语义：触摸判据用「绝对偏差 |v - base|」，不假设读数方向。
 *   IDF 的 SMOOTH 值随触摸可能升也可能降，只看方向会漏判。
 *   状态机 pollTouchDown() 都基于这个语义，presence 移植时必须照做。
 *
 * 用法：
 *   #include "firmware/drivers/touch.h"
 *   if (!touchBegin(PIN_TOUCH)) { ... }   // setup 里调一次
 *   uint32_t v = touchReadSmoothed();      // 每次采样调三次取中值更好：touchRead3()
 */
#pragma once

#include "driver/touch_sens.h"

static touch_sensor_handle_t s_touchSens   = NULL;
static touch_channel_handle_t s_touchChan  = NULL;
static bool s_touchOK = false;

/** 初始化触摸通道。chan = GPIO 号（S3 上通道号与 GPIO 号相同，如 GPIO10 → chan 10）。*/
static bool touchBegin(uint8_t chan) {
  touch_sensor_sample_config_t sample =
      TOUCH_SENSOR_V2_DEFAULT_SAMPLE_CONFIG(500, TOUCH_VOLT_LIM_L_0V5, TOUCH_VOLT_LIM_H_2V2);

  touch_sensor_config_t cfg = {};
  cfg.power_on_wait_us = 256;
  cfg.meas_interval_us = 32.0f;
  cfg.max_meas_time_us = 0;
  cfg.sample_cfg_num = 1;
  cfg.sample_cfg = &sample;

  if (touch_sensor_new_controller(&cfg, &s_touchSens) != ESP_OK) return false;
  touch_sensor_filter_config_t fcfg = TOUCH_SENSOR_DEFAULT_FILTER_CONFIG();
  touch_sensor_config_filter(s_touchSens, &fcfg);

  touch_channel_config_t ccfg = TOUCH_CHANNEL_DEFAULT_CONFIG();
  if (touch_sensor_new_channel(s_touchSens, chan, &ccfg, &s_touchChan) != ESP_OK) return false;

  touch_sensor_enable(s_touchSens);
  touch_sensor_start_continuous_scanning(s_touchSens);
  s_touchOK = true;
  return true;
}

/** 读一次滤波后的触摸值；失败返回 0（调用方要处理 0 = 无效采样）。*/
static uint32_t touchReadType(touch_chan_data_type_t type) {
  if (!s_touchOK) return 0;
  uint32_t v = 0;
  if (touch_channel_read_data(s_touchChan, type, &v) != ESP_OK) return 0;
  return v;
}

static inline uint32_t touchReadSmoothed() {
  return touchReadType(TOUCH_CHAN_DATA_TYPE_SMOOTH);
}

/** 三次取中值，抑制偶发毛刺。*/
static inline uint32_t touchRead3() {
  uint32_t a = touchReadSmoothed();
  uint32_t b = touchReadSmoothed();
  uint32_t c = touchReadSmoothed();
  uint32_t mx = max(a, max(b, c));
  uint32_t mn = min(a, min(b, c));
  return a + b + c - mx - mn;
}
