
/** 灯要表达的 8 种东西。策略层只输出这个枚举，渲染层只认这个枚举。 */
enum Show : uint8_t { SHOW_HOME, SHOW_OUT, SHOW_PRESLEEP, SHOW_SLEEP, SHOW_MISS, SHOW_LOST, SHOW_IDLE, SHOW_DND };

struct ShowCfg {
  uint8_t  r, g, b;    // 色相（满亮时的通道值）
  uint8_t  L;          // 感知亮度 0–100
  float    base;       // 呼吸下限：0 = 会完全熄灭，睡眠的余烬必须 > 0.5
  uint32_t period;     // 呼吸周期 ms，0 = 静止
  float    decay;      // 每周期的亮度衰减（1.0 = 不衰减）
  uint8_t  mask;       // 0=全板 1=心口 2=散点 3=熄灭
  uint16_t fade;       // 进场过渡 ms
};

static const ShowCfg SHOW_CFG[8] = {
  // 颜色（R,G,B）刻意偏暖偏饱和：原来的 (255,176,103) 是 3000K 暖白，
  // 在扩散板上现场会被读成"白色"，和"暖黄＝在家"的产品语义对不上。
  /* HOME     */ { 255, 155,  45, 70, 0.15f, 5500,  1.00f, 0,  700 },
  /* OUT      */ { 111, 203, 154, 55, 0.12f, 4200,  1.00f, 0,  700 },
  /* PRESLEEP */ { 124, 159, 214, 35, 0.08f, 8500,  0.94f, 0, 1200 },
  /* SLEEP    */ { 255, 130,  45, 14, 0.55f, 12000, 1.00f, 1, 2000 },
  /* MISS     */ { 255, 154, 176, 85, 0.00f, 0,     1.00f, 0,  300 },
  /* LOST     */ {  88,  88,  88, 18, 0.45f, 6000,  1.00f, 2, 1500 },
  /* IDLE     */ { 255, 155,  45, 15, 0.20f, 7000,  1.00f, 0,  900 },
  /* DND      */ {   0,   0,   0,  0, 0.00f, 0,     1.00f, 3,  400 },
};


// ==================== 3. 全局对象 ====================
static WiFiClient   netClient;
static PubSubClient mqtt(netClient);
static CRGB         leds[NUM_LEDS];

static char TP_SELF_TOUCH[80];
static char TP_SELF_STATE[80];
static char TP_SELF_CMD[80];
static char TP_PEER_TOUCH[80];
static char TP_SELF_SUB[80];
static char TP_PEER_SUB[80];
static char TP_SELF_PRESENCE[80];
static char TP_PEER_PRESENCE[80];
static char TP_PEER_STATE[80];
static char TP_SELF_MISS[80];
static char TP_SELF_RECEIPT[80];
static char TP_SELF_INBOX[80];

static int      gBrightness   = START_BRIGHTNESS;
static CRGB     gPulseColor   = CRGB(255, 48, 92);   // 对端触摸时的主色
static bool     gPulsing      = false;
static float    gPulseGain    = 1.0f;
static uint32_t gPulseStart   = 0;
static uint32_t gLastPeerHit  = 0;
static uint32_t gLastStatePub = 0;
static int      gTouchCount   = 0;                   // APP 端可看累计互动次数
static uint8_t  gLastSeq      = 0;                   // QoS1 去重
static bool     gHaveLastSeq  = false;               // 是否收到过对端触摸（首帧 seq=0 不能被当成重复丢弃）
static const char* gUser      = nullptr;             // 运行时按 SELF_ID 选
static const char* gPass      = nullptr;

/**
 * presence：手机发布的状态广播，不是控制指令。
 *
 * 这里的关键区别——**玩偶订阅的是"他的状态"，不是"他的指令"**：
 *   presence 是数据（他在哪 / 睡着没有），谁都能消费，不指向任何执行动作；
 *   cmd      是指令（把灯调成什么），只允许发给自己那台。
 * 所以"B 的玩偶直接显示 A 的状态"不需要 A 的手机参与，也不需要任何控制指令——
 * A 的手机只负责说"我出门了"，剩下的由 B 的玩偶自己决定怎么亮。
 */
struct Presence {
  char     st[10];        // home / out / presleep / sleep
  bool     hasData;       // 收到过至少一条（否则是"还没配对"的 idle，不是失联）
  uint32_t rev;           // 单调递增，丢弃 rev <= 本地的重投
  uint32_t atMs;          // **本地**收到时刻。不用对方的 ts：那是另一块设备的时钟
  bool     online;        // 未收到遗嘱
  uint32_t offlinePendingAt; // 遗嘱到达时刻，90 秒后仍未恢复才真正降级
};

static Presence gPeer = { "home", false, 0, 0, true, 0 };  // 对方（决定灯亮什么）
static Presence gSelf = { "home", false, 0, 0, true, 0 };  // 自己（决定要不要守夜）
static uint32_t gPeerStateAt = 0;      // 对方玩偶最后一次上报（硬件健康，与"人"无关）

static bool     gDndFlag      = false; // 手机下发的临时静音（cmd {"dnd":1}）
static uint32_t gMissStart    = 0;     // 思念事件起点，0 = 无
static uint8_t  gMissLvl      = 1;
static uint16_t gInboxCount   = 0;     // 守夜期间收到的思念条数（醒来后一次性推送）
static Show     gShown        = SHOW_IDLE; // 当前显示，用于交叉淡入
static uint32_t gShowSince    = 0;

// 守夜窥视（说明书 §3）：本机触摸顶额电极时，微亮看一眼对方状态 4 秒。
// 它是 SHOW_DND 之上的**临时覆盖层**，不占用 Show 枚举，也不改 8 态优先级。
// gPeekStart=0 表示没有窥视在进行。
static uint32_t gPeekStart    = 0;

struct TouchState {
  int      baseline = 0;
  bool     active   = false;
  uint8_t  stable   = 0;
};
static TouchState gTouch;

// ==================== 4. 工具 ====================
