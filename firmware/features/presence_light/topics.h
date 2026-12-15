#include "firmware/drivers/touch.h"
#include "firmware/drivers/touch_state.h"   // 触摸状态机（共用驱动）

// 共用状态机实例。gTouch（state.h）保留作为对外只读镜像，供调试/其它模块读取。
static TouchDetector gTouchDet;

static void publishState() {
  if (!mqtt.connected()) return;
  char buf[288];
  snprintf(buf, sizeof(buf),
           "{\"dev\":\"%s\",\"online\":true,\"brightness\":%d,"
           "\"color\":\"#%02X%02X%02X\",\"lighting\":%d,"
           "\"touches\":%d,\"rssi\":%d,\"uptime\":%lu}",
           SELF_ID, gBrightness,
           gPulseColor.r, gPulseColor.g, gPulseColor.b,
           gPulsing ? 1 : 0,
           gTouchCount, WiFi.RSSI(), millis() / 1000UL);
  mqtt.publish(TP_SELF_STATE, buf, /*retained=*/true);
  gLastStatePub = millis();
}

static void publishTouch(bool pressed) {
  if (!mqtt.connected()) return;
  static uint8_t seq = 0;
  char buf[128];
  snprintf(buf, sizeof(buf),
           "{\"from\":\"%s\",\"value\":%d,\"seq\":%u,\"ts\":%lu}",
           SELF_ID, pressed ? 1 : 0, seq++, millis());
  mqtt.publish(TP_SELF_TOUCH, buf, /*retained=*/false);
}

// ==================== 6. 触摸检测 ====================
// 判据/基线/迟滞/兜底全部走共用 drivers/touch_state.h。
// 这里只负责：读原始值 → 喂状态机 → 按边沿发 MQTT/灯效。
static uint32_t touchValue() { return touchRead3(); }

static void calibrateTouch() {
  Serial.println("[touch] 请松开触摸片，正在校准基线…");
  delay(400);
  uint32_t bm = 0;
  for (int i = 0; i < 40; i++) {
    bm = touchReadType(TOUCH_CHAN_DATA_TYPE_BENCHMARK);
    if (bm > 1000 && bm < 0x3FFFFFUL) break;
    delay(50);
  }
  uint32_t base = (bm > 1000 && bm < 0x3FFFFFUL) ? bm : 30000;
  gTouchDet.begin(base);
  gTouchDet.trackAlpha  = TOUCH_TRACK_ALPHA;
  gTouchDet.latchMs     = TOUCH_LATCH_MS;
  gTouch.baseline = (int)base;
  Serial.printf("[touch] baseline = %lu%s\n", (unsigned long)base,
                (bm > 1000 && bm < 0x3FFFFFUL) ? "" : " (警告：无有效基准，用默认)");
}

static void pollTouch() {
  uint32_t raw = touchValue();
  TouchEdge e = gTouchDet.poll(millis(), raw, 0x3FFFFFUL,
                               TOUCH_PRESS_DELTA, TOUCH_RELEASE_DELTA);

  // 同步对外镜像（调试打印 / 其它模块读 gTouch.active）
  gTouch.baseline = (int)gTouchDet.base;
  gTouch.active   = gTouchDet.down();
  long dev = (raw == 0 || raw >= 0x3FFFFFUL || gTouchDet.base < 1000)
             ? 0 : labs((long)raw - (long)gTouchDet.base);
#ifdef PRESENCE_TOUCH_DEBUG
  static uint32_t s_dbgAt = 0;
  if (millis() - s_dbgAt >= 100) {
    s_dbgAt = millis();
    Serial.printf("[TD] raw=%u base=%lu dev=%ld on=%d edge=%d\n",
                  raw, (unsigned long)gTouchDet.base, dev, gTouch.active ? 1 : 0, (int)e);
  }
#endif

  if (e == EDGE_DOWN) {
    publishTouch(true);
    gTouchCount++;
    if (dndActive()) {
      // 守夜中：不是普通轻反馈，而是"醒来窥视一眼"。微亮 4 秒后自动回黑，
      // 由 render() 的覆盖层处理；这里只记起点，不碰 pulse 状态机。
      gPeekStart = millis();
      Serial.println("[peek] 守夜轻触 → 微亮窥视 4s");
    } else {
      startPulse(CRGB(0, 200, 255), 0.35f);  // 本机轻反馈
    }
    publishState();
  } else if (e == EDGE_UP) {
    publishTouch(false);
  }
}

// ==================== 7. MQTT 回调 ====================
static void publishReceipt(const char* missId, const char* kind) {
  if (!mqtt.connected()) return;
  char buf[160];
  snprintf(buf, sizeof(buf),
           "{\"v\":2,\"dev\":\"%s\",\"re\":\"%s\",\"d\":\"%s\",\"ts\":%lu}",
           SELF_ID, missId, kind, clockReady() ? (unsigned long)time(nullptr) : 0UL);
  mqtt.publish(TP_SELF_RECEIPT, buf, /*retained=*/false);
}

/** 收下一条 presence。回来的第一件事永远是"记本地到达时刻"，不是读它的 ts */
static void applyPresence(Presence& slot, JsonDocument& doc, uint32_t now) {
  const char* st = doc["st"] | "";
  if (strlen(st) == 0) return;

  uint32_t rev = (uint32_t)(doc["rev"] | 0);
  if (slot.hasData && rev != 0 && rev <= slot.rev) return;   // QoS1 重投去重，否则状态会闪回

  bool changed = !slot.hasData || strcmp(slot.st, st) != 0;
  strncpy(slot.st, st, sizeof(slot.st) - 1);
  slot.st[sizeof(slot.st) - 1] = 0;
  slot.rev       = rev ? rev : slot.rev + 1;
  slot.atMs      = now;
  slot.hasData   = true;
  slot.online    = true;              // 任何一条新 presence 都说明发布者活着
  slot.offlinePendingAt = 0;

  if (changed) Serial.printf("[presence] %s → %s\n", &slot == &gPeer ? PEER_ID : SELF_ID, slot.st);
}

