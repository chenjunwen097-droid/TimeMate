static void onMqttMessage(char* topic, byte* payload, unsigned int len) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, len);
  if (err) { Serial.printf("[mqtt] JSON 解析失败: %s\n", err.c_str()); return; }

  uint32_t now = millis();

  // ---- 他的状态（决定我的灯亮什么）----
  if (strcmp(topic, TP_PEER_PRESENCE) == 0) {
    applyPresence(gPeer, doc, now);
    return;
  }
  // ---- 我自己的状态（决定要不要守夜）----
  if (strcmp(topic, TP_SELF_PRESENCE) == 0) {
    applyPresence(gSelf, doc, now);
    return;
  }
  // ---- 他的玩偶：遗嘱（掉线）或硬件健康上报 ----
  if (strcmp(topic, TP_PEER_STATE) == 0) {
    bool online = doc["online"] | true;
    if (!online) {
      // 收到遗嘱先不降级：Wi-Fi 抖动 5 秒就会重连，立刻转灰烬会让灯闪跳。
      // 90 秒后仍未恢复才真正算"我拿不到他了"。
      if (gPeer.offlinePendingAt == 0) {
        gPeer.offlinePendingAt = now;
        Serial.println("[lwt] 对方设备离线（90 秒后才降级）");
      }
    } else {
      gPeerStateAt = now;
      gPeer.offlinePendingAt = 0;
      gPeer.online = true;
    }
    return;
  }
  // ---- 思念：唯一允许跨设备写入的事件 ----
  if (strcmp(topic, TP_SELF_MISS) == 0) {
    const char* id = doc["id"] | "";
    uint8_t lvl = doc["lvl"] | 1;

    // 守夜的闸门在事件之前：过不去就只记录，一个 LED 都不许亮
    if (dndActive()) {
      if (gInboxCount < 999) gInboxCount++;
      Serial.printf("[miss] 守夜中，寄存第 %u 条（不点亮）\n", gInboxCount);
      publishReceipt(id, "stored");
      return;
    }
    gMissStart = now;
    gMissLvl   = lvl;
    publishReceipt(id, "live");
    Serial.printf("[miss] 点亮：双脉 + 常量 %lus\n", (unsigned long)(MISS_HOLD_MS / 1000));
    return;
  }

  if (strcmp(topic, TP_PEER_TOUCH) == 0) {
    uint8_t seq = doc["seq"] | 0;
    if (gHaveLastSeq && seq == gLastSeq) return;  // QoS1 重复投递去重；首帧无条件放行（双方 seq 都从 0 起）
    gLastSeq = seq;
    gHaveLastSeq = true;

    if ((doc["value"] | 0) == 1) {
      gLastPeerHit = millis();
      if (dndActive()) {                     // 摸着玩偶表达想念，同样不该点亮熟睡的灯
        if (gInboxCount < 999) gInboxCount++;
        Serial.println("[touch] 守夜中，寄存一次触摸");
      } else {
        startPulse(CRGB(255, 48, 92), 1.0f);
      }
      Serial.printf("[mqtt] 收到 %s 的触摸\n", PEER_ID);
      publishState();
    }
    return;
  }

  if (strcmp(topic, TP_SELF_CMD) == 0) {
    if (doc["brightness"].is<int>()) {
      gBrightness = constrain((int)doc["brightness"], 0, 255);
      FastLED.setBrightness(gBrightness);
    }
    const char* hex = doc["color"] | "";
    if (strlen(hex) == 7 && hex[0] == '#') {
      long v = strtol(hex + 1, nullptr, 16);
      gPulseColor = CRGB((v >> 16) & 0xFF, (v >> 8) & 0xFF, v & 0xFF);
    }
    if (doc["dnd"].is<int>() || doc["dnd"].is<bool>()) {
      gDndFlag = (doc["dnd"] | 0) != 0;
      Serial.printf("[cmd] 临时静音 = %d\n", gDndFlag ? 1 : 0);
    }
    if ((doc["flash"] | 0) == 1 && !dndActive()) startPulse(gPulseColor, 1.0f);
    publishState();
    Serial.println("[mqtt] 执行 APP 指令");
  }
}

// ==================== 8. 网络重连 ====================
static void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  static uint32_t nextTry = 0;
  if (millis() < nextTry) return;
  nextTry = millis() + 5000;
  Serial.println("[wifi] 重新连接…");
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

static void ensureMqtt() {
  if (mqtt.connected() || WiFi.status() != WL_CONNECTED) return;
  static uint32_t nextTry = 0;
  if (millis() < nextTry) return;
  nextTry = millis() + 4000;

  char clientId[48];
  // clientId 必须含 dev 且全局唯一。
  // 两台设备共用 clientId 会互相踢下线，被踢的那条会话由 broker 代发遗嘱，
  // App 上就会看到"离线/在线/离线"来回跳 —— 这正是 LWT 最容易踩的坑。
  snprintf(clientId, sizeof(clientId), "pet-%s-%s", PAIR_ID, SELF_ID);

  // 遗嘱消息：设备掉电 / 断网 / 崩溃时由 broker 代发。
  // 挂在 retained 的 state topic 上，与"在线"互斥覆盖，新订阅者一眼就能看到离线。
  //   why=lwt  表示"连接断了"（拔电、WiFi 掉、路由重启、串口复位都会触发）
  //   why=bye  留给主动下线（如切换账号），目前固件没有这条路径
  // 注意：遗嘱说的是"连接断了"，不是"设备坏了"。灯的余烬怎么处理见设计文档 §9.3。
  char lwt[96];
  snprintf(lwt, sizeof(lwt), "{\"dev\":\"%s\",\"online\":false,\"why\":\"lwt\"}", SELF_ID);

  mqtt.setBufferSize(512);
  Serial.printf("[mqtt] 连接 %s:%u  user=%s\n", MQTT_HOST, MQTT_PORT, gUser);
  bool ok = mqtt.connect(clientId, gUser, gPass, TP_SELF_STATE, 1, true, lwt);

  if (ok) {
    Serial.println("[mqtt] 已连接");
    mqtt.subscribe(TP_PEER_SUB, 1);
    mqtt.subscribe(TP_SELF_SUB, 1);
    // 他的状态（灯亮什么）与我的状态（要不要守夜）分开订阅：
    // 两个都是精确 topic，不用通配 —— broker 的 ACL 才能逐条对上，也省得猜哪条没权限
    mqtt.subscribe(TP_PEER_PRESENCE, 1);
    mqtt.subscribe(TP_SELF_PRESENCE, 1);
    mqtt.subscribe(TP_PEER_STATE, 1);       // 遗嘱在这里
    mqtt.subscribe(TP_SELF_MISS, 1);
    publishState();
  } else {
    int rc = mqtt.state();
    Serial.printf("[mqtt] 失败 rc=%d -> ", rc);
    switch (rc) {
      case -3: Serial.println("连接丢失"); break;
      case -2: Serial.println("连不上 broker：IP/端口错，或 Windows 防火墙没放行 1883"); break;
      case -1: Serial.println("已断开"); break;
      case  1: Serial.println("协议版本不支持"); break;
      case  2: Serial.println("clientId 被拒"); break;
      case  3: Serial.println("broker 不可用"); break;
      case  4: Serial.println("账号或密码错（对照 mosquitto/passwd）"); break;
      case  5: Serial.println("未授权（检查 mosquitto/acl）"); break;
      default: Serial.println("未知"); break;
    }
  }
}

// ==================== 9. 渲染 ====================
// 只认 Show，不认业务。这里一处都不判断"他是不是睡了"，只按参数表画。

/** 思念的波形：双脉 → 常量 → 淡出。单次渐亮会被误读成"设备故障"，所以必须有那两下"咚、咚" */
