/**
 * ESP32-S3 作息状态灯光联动（MQTT + presence）
 *
 * 玩偶订阅对方的 presence 决定"灯亮什么"，订阅自己的 presence 决定"要不要守夜"；
 * 手机只发布"我现在是什么状态"，不下发任何灯效控制指令。
 * 实物灯板为 25 位 WS2812（几何由 LED_LAYOUT 选择，见 §2）。
 *
 * 两台烧同一份代码，platformio.ini 的 doll-a / doll-b 分别传 -DDEV_ID=0/1。
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <FastLED.h>
#include <ArduinoJson.h>
#include <time.h>
#include <config.h>       // firmware/contracts/config.h：WiFi、broker IP、PAIR、时区都在那里


#include "firmware/features/presence_light/hardware.h"
#include "firmware/features/presence_light/state.h"
#include "firmware/features/presence_light/auth.h"
#include "firmware/features/presence_light/policy.h"
#include "firmware/features/presence_light/topics.h"
#include "firmware/features/presence_light/network.h"
#include "firmware/features/presence_light/render.h"

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== 双向触摸灯光 MQTT v1 ===");
  Serial.printf("身份: %s   对端: %s   配对: %s\n", SELF_ID, PEER_ID, PAIR_ID);

#if PRESENCE_SILENCE_AUDIO
  silenceAudio();      // 仅在明确要"只做灯光、不要底噪"时打开
#endif
  FastLED.addLeds<LED_TYPE, LED_PIN, COLOR_ORDER>(leds, NUM_LEDS);
  FastLED.setBrightness(gBrightness);
  FastLED.clear(true);

  // 开机自检：整板全白闪 0.6s。这是唯一不经 CAP_DUTY 的满功率路径，
  // 现场第一眼就该看到它 —— 看不到就是接线/供电问题，不是策略问题。
  Serial.printf("[boot] LED 自检：GPIO%u × %u 颗全白 0.6s\n", (unsigned)LED_PIN, (unsigned)NUM_LEDS);
  fill_solid(leds, NUM_LEDS, CRGB::White);
  FastLED.show();
  delay(600);
  FastLED.clear(true);

  initAuth();
  buildTopics();
  Serial.printf("MQTT: %s:%u  user=%s\n", MQTT_HOST, MQTT_PORT, gUser);

  if (!touchBegin(TOUCH_PIN)) {
    Serial.println("[FATAL] 触摸驱动初始化失败（检查 GPIO10 焊盘）");
  }

#if CALIBRATE_ON_BOOT
  calibrateTouch();
#else
  uint32_t bm = 0;
  for (int i = 0; i < 40; i++) {
    bm = touchReadType(TOUCH_CHAN_DATA_TYPE_BENCHMARK);
    if (bm > 1000 && bm < 0x3FFFFFUL) break;
    delay(50);
  }
  gTouch.baseline = (bm > 1000 && bm < 0x3FFFFFUL) ? (int)bm : 30000;
  Serial.printf("[touch] baseline = %d (无校准模式)\n", gTouch.baseline);
#endif

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("[wifi] 连接中");
  for (int i = 0; i < 60 && WiFi.status() != WL_CONNECTED; i++) { delay(250); Serial.print("."); }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[wifi] 已连接 %s\n", WiFi.localIP().toString().c_str());
    // SNTP：宵禁与夜间调光都靠本地时间判断。以 UTC 校时，偏移由 CFG_TZ_OFFSET_MIN 在本地加，
    // 这样夏令时切换不会让固件在半年后错一小时。
    configTime(0, 0, "pool.ntp.org", "time.google.com");
    Serial.println("[time] 已在后台校时，同步前不做宵禁判断");
  }

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  // 20 s → broker 在 1.5 倍周期（30 s）收不到包才代发遗嘱。
  // 这个 30 s 就是"设备失联"的检测下限，也是这套设计里唯一无法绕开的物理延迟。
  // 不要调更小：酒店/校园网一丢包就重连，每次重连都发一次遗嘱，反而制造抖动。
  // 不要调更大：拔电后对方的灯会长时间停在旧状态，那就成了"灯在撒谎"。
  mqtt.setKeepAlive(20);
}

// ==================== 11. 周期性维护 ====================
/** 醒来时把守夜期间攒下的思念一次性交出去，而不是逐条弹窗打扰 */
static void publishInbox() {
  if (!mqtt.connected()) return;
  char buf[128];
  snprintf(buf, sizeof(buf),
           "{\"v\":2,\"dev\":\"%s\",\"n\":%u,\"last\":%lu}",
           SELF_ID, gInboxCount, clockReady() ? (unsigned long)time(nullptr) : 0UL);
  mqtt.publish(TP_SELF_INBOX, buf, /*retained=*/true);
}

static void housekeeping(uint32_t now) {
  // ① 遗嘱的抖动抑制：90 秒内恢复就当没发生过
  if (gPeer.offlinePendingAt && now - gPeer.offlinePendingAt >= HOLD_OFFLINE_MS) {
    gPeer.online          = false;
    gPeer.offlinePendingAt = 0;
    Serial.println("[lwt] 90 秒未恢复 → 对方真的联系不上了");
  }
  // ② 思念的常量段走完就收回
  if (gMissStart && now - gMissStart > MISS_HOLD_MS + MISS_FADE_MS) {
    gMissStart = 0;
  }
  // ③ 守夜结束 → 把攒下的思念交出去
  static bool wasDnd = false;
  bool nowDnd = dndActive();
  if (wasDnd && !nowDnd && gInboxCount > 0) {
    Serial.printf("[inbox] 醒来，推送 %u 条思念\n", gInboxCount);
    publishInbox();
    gInboxCount = 0;
  }
  wasDnd = nowDnd;

  // ④ 硬件健康心跳：App 靠它判断"他的玩偶有没有通电"
  if (now - gLastStatePub >= STATE_PUB_MS) publishState();
}

void loop() {
  uint32_t now = millis();

  ensureWifi();
  ensureMqtt();
  if (mqtt.connected()) mqtt.loop();

  // 必须在这里重新取时。mqtt.loop() 收到 presence 时会把"到达时刻"记成更晚的 millis()，
  // 而进入 loop 时抓的 now 比它小；继续拿旧 now 去比 now - atMs 会下溢成 ≈2^32，
  // 被 presenceTrusted() 判成"超过 10 分钟保鲜期" → 每收一条状态就闪一帧失联灰白。
  // 现场表现就是灯在正确颜色和白色之间反复呼吸，很容易被误判成硬件故障。
  now = millis();

  static uint32_t lastPoll = 0;
  if (now - lastPoll >= 20) { lastPoll = now; pollTouch(); }

  // 触摸动画期间 400ms 刷一次状态，让 App 看到"回应中"
  static uint32_t lastPub = 0;
  if (gPulsing && now - lastPub > 400) { lastPub = now; publishState(); }

  static uint32_t lastHouse = 0;
  if (now - lastHouse >= 200) { lastHouse = now; housekeeping(now); }

  render(now);
  delay(16);
}
