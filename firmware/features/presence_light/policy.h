static bool clockReady() {
  return time(nullptr) > 1700000000L;
}

/** 本地时间的"当日第几分钟"。用 config.h 里的固定偏移，不做夏令时换算 */
static int localMinuteOfDay() {
  time_t t = time(nullptr) + (time_t)CFG_TZ_OFFSET_MIN * 60;
  long   s = (long)(t % 86400);
  if (s < 0) s += 86400;
  return (int)(s / 60);
}

/** 时间窗判定：支持同日（02:00–07:00）与跨零点（23:30–07:30）两种写法 */
static bool inMinuteWindow(int m, int startMin, int endMin) {
  return startMin <= endMin ? (m >= startMin && m < endMin)
                            : (m >= startMin || m < endMin);
}

// 演示期宵禁窗：02:00–07:00。原为 23:30–07:30，
// 因为 23:31 起灯就全黑、现场没法测灯语，先临时后移到 01:00，
// 00:54 再后移到 02:00，给现场多留一小时测试窗口。
// 白天演示不受影响；正式发布前应恢复 23:30–07:30（见 config.h 注释）。
static const int CURFEW_START_MIN = 2 * 60;
static const int CURFEW_END_MIN   = 7 * 60;

/**
 * 本地宵禁：人一定会忘记在手机上设"睡了"。
 * 忘了设的后果是——你的卧室在凌晨三点有一块绿光在呼吸。这条是安全网，不是体验功能。
 */
static bool inCurfew() {
  if (!clockReady()) return false;      // 时钟没同步就不瞎猜，宁可不守夜
  return inMinuteWindow(localMinuteOfDay(), CURFEW_START_MIN, CURFEW_END_MIN);
}

/** 夜间调光：即使我不睡，也不该看到 70% 的绿光。与守夜正交，守夜优先。
 *  演示期与宵禁同窗（02:00–07:00）：若沿用 23:00 起调光，23:31 的灯会暗到像坏了 */
static bool inNightDim() {
  if (!clockReady()) return false;
  return inMinuteWindow(localMinuteOfDay(), CURFEW_START_MIN, CURFEW_END_MIN);
}

/**
 * 守夜 = 三件事的 OR。
 * 必须写在固件里：手机没电、App 被杀、蓝牙断——只要灯还亮着，这个产品就已经失败了。
 */
static bool dndActive() {
  return strcmp(gSelf.st, "sleep") == 0   // ① 我自己的状态
      || gDndFlag                          // ② 手机下发的临时静音
      || inCurfew();                       // ③ 本地宵禁
}

static Show mapState(const char* st) {
  if (strcmp(st, "out") == 0)      return SHOW_OUT;
  if (strcmp(st, "presleep") == 0) return SHOW_PRESLEEP;
  if (strcmp(st, "sleep") == 0)    return SHOW_SLEEP;
  return SHOW_HOME;
}

/**
 * 他这条状态还能不能信（设计文档 §9.3.3）。
 *
 * 分三档，因为三种状态被"设备掉线"影响的后果不一样：
 *   home / out  是活动型：必须被持续刷新，遗嘱一到就作废 → 转灰烬
 *   presleep    是过渡型：同上，但多等 90 秒抖动抑制
 *   sleep       是离开型：他设完就不再发消息，手机被 Doze 是常态，
 *               所以**不因遗嘱否决**，改用 14 小时沉默上限兜底
 */
/**
 * 无符号 millis() 相减必须走有符号差值。
 * 只要"起点"比"现在"晚一点（同一轮 loop 内先收消息再渲染就会这样），
 * 直接 now - at 会下溢成 ≈2^32，任何"是否在有效期内"的判断都会反着走。
 */
static inline int32_t elapsedMs(uint32_t now, uint32_t at) {
  return (int32_t)(now - at);
}

static bool presenceTrusted(uint32_t now) {
  if (!gPeer.hasData) return false;

  if (!gPeer.online) {                                  // 收到遗嘱且已过抖动抑制
    if (strcmp(gPeer.st, "sleep") == 0) return elapsedMs(now, gPeer.atMs) < (int32_t)SILENCE_LIMIT_MS;
    return false;
  }
  if (strcmp(gPeer.st, "sleep") == 0) return true;       // ttl = 0：直到被覆盖
  int32_t age = elapsedMs(now, gPeer.atMs);
  if (age < 0) age = 0;                                  // 尚未到来的时间戳一律当"刚收到"
  return (uint32_t)age < PEER_TTL_MS;
}

static bool missActive(uint32_t now) {
  // 波形走完就不再占用画面，否则常量段结束后会先黑一帧才被 housekeeping 收回
  if (gMissStart == 0) return false;
  int32_t el = elapsedMs(now, gMissStart);
  if (el < 0) el = 0;                       // 同上：消息刚到时 now 可能还落后一帧
  return (uint32_t)el < (MISS_HOLD_MS + MISS_FADE_MS);
}

/**
 * 唯一决定"亮什么"的函数。顺序就是优先级，改顺序等于改产品。
 */
static Show resolveShow(uint32_t now) {
  // ① 本地覆盖有否决权：我睡了，世界上任何事都不该点亮这块板
  if (dndActive())      return SHOW_DND;
  // ② 煽情事件优先，但越不过守夜（上面那一行）
  if (missActive(now))  return SHOW_MISS;
  // ③ 还没收到过他的任何状态 → 还没配对，不是失联
  if (!gPeer.hasData)   return SHOW_IDLE;
  // ④ 可信 → 直接映射（他的状态就是我的底色）
  if (presenceTrusted(now)) return mapState(gPeer.st);
  // ⑤ 不知道 → 诚实地表达"不知道"，而不是停在旧颜色上撒谎
  return SHOW_LOST;
}

// ==================== 5. 状态发布 ====================
