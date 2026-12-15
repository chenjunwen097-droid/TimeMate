// ==================== 1. 用户配置 ====================
// 网络相关的三项从 config.h 取。换网络只改 firmware/contracts/config.h 一个文件。
static const char* WIFI_SSID    = CFG_WIFI_SSID;
static const char* WIFI_PASS    = CFG_WIFI_PASS;

// 自建 Mosquitto：填「跑 broker 那台电脑」的局域网 IP
// 注意不能填 localhost / 127.0.0.1 —— 那是 ESP32 自己
static const char* MQTT_HOST    = CFG_MQTT_HOST;
static const uint16_t MQTT_PORT = CFG_MQTT_PORT;

// 账号密码和 mosquitto/acl 里的 user 一一对应，按 DEV_ID 自动选择
// 凭据本身在 firmware/contracts/config.h（已 gitignore）
static const char* AUTH_USER_A  = CFG_MQTT_USER_A;
static const char* AUTH_PASS_A  = CFG_MQTT_PASS_A;
static const char* AUTH_USER_B  = CFG_MQTT_USER_B;
static const char* AUTH_PASS_B  = CFG_MQTT_PASS_B;

// 同一对设备填相同的 PAIR_ID（建议随机串，防止被陌生人串台）
static const char* PAIR_ID      = CFG_PAIR_ID;

// 设备身份改为编译期选择：platformio.ini 的 doll-a / doll-b 分别传 -DDEV_ID=0/1。
// 以前这里写死 "A"，烧 B 板要手动改源码再编译一次，容易忘、容易两块烧成同一身份
// （clientId 相同会互相踢线，表现为假遗嘱）。宏化后身份和构建目录一一对应。
#ifndef DEV_ID
#define DEV_ID 0
#endif
#if DEV_ID == 1
static const char* SELF_ID      = "B";
static const char* PEER_ID      = "A";
#else
static const char* SELF_ID      = "A";
static const char* PEER_ID      = "B";
#endif

// ==================== 2. 硬件配置 ====================
// 脚号来自 core/pins.h 单一真相源，不允许各写一套。
// 历史故障：LED_PIN=5 灯全黑；TOUCH_PIN=1 触摸全零 —— 都是脚号与实物脱节。
#include "firmware/core/pins.h"
#define LED_PIN      PIN_LED     // WS2812 数据线
#define NUM_LEDS     25          // 实物：25 位 WS2812（默认按 5×5 矩阵编号，见下方索引表）
#define LED_TYPE     WS2812B
#define COLOR_ORDER  GRB
#define TOUCH_PIN    PIN_TOUCH   // 触摸片，实物接 GPIO10

// 注意：下面 calibrateTouch()/setup() 里的 `for (i=0;i<64;i++)` 是「触摸基线采样 64 次」，
// 与灯珠数量无关，不要跟着 NUM_LEDS 一起改。

// 全局亮度固定 255：亮度已经由策略表的 L（感知亮度）控制，
// 这里的可变亮度只留给 App 的调试滑块，别让它再压缩一次观感。
#define START_BRIGHTNESS   255
// 触摸参数：走 drivers/touch_state.h 状态机（慢跟踪 base + 双阈值迟滞 + latch）。
// 真机实测：空闲 dev 个位数~180，真触摸 dev 数千~十几万。
#define TOUCH_PRESS_DELTA   2500  // 按下阈值（用绝对偏差，不假设读数方向）
#define TOUCH_RELEASE_DELTA 1500  // 松开阈值（低于按下 = 迟滞，防临界抖动）
#define TOUCH_TRACK_ALPHA   0.01f // 空闲时 base 慢跟踪比例（真机验证值）
#define TOUCH_LATCH_MS      15000 // 连续"按住"超时强制释放，防漂移锁死
#define PULSE_MS           1600 // 一次触摸动画时长
#define CALIBRATE_ON_BOOT  1    // 开机打印校准信息（调好参数后可改 0）

// ==================== 2.5 策略参数（与设计文档 §3.1 / §10.3 一一对应）====================
// 这一层是"灯为什么是这个样子"的全部依据。改观感只改这里，不动渲染代码。

#define CAP_DUTY        170     // 全板亮度硬上限（/255）。25 颗满白 ≈ 1.0A，5V/2A 可承受。
                                // 2026-12-06 由 90 提到 170：原值按 64 颗（8×8）大板标定，
                                // 换 25 位（5×5）后发光面积只剩 39%，实物观感"像没开灯"（home 仅 9%）。
                                // 这次是整体线性抬升，8 组 SHOW_CFG 的相对关系不变，不需要重标 L。
#define PEER_TTL_MS     (10UL * 60UL * 1000UL)      // 活动型状态的保鲜期 10 分钟
#define HOLD_OFFLINE_MS (90UL * 1000UL)             // 收到遗嘱后先不降级：Wi-Fi 抖动抑制 90 秒
#define SILENCE_LIMIT_MS (14UL * 60UL * 60UL * 1000UL) // sleep 不受遗嘱否决，只受 14 小时沉默上限约束
#define MISS_HOLD_MS    (8UL * 1000UL)              // 思念常量段
#define MISS_FADE_MS    (2000UL)
#define DND_FADE_MS     (400UL)
// 守夜窥视：微亮 4 秒看一眼对方状态，再 1.2 秒淡出回黑（说明书 §3）。
#define PEEK_HOLD_MS    (4UL * 1000UL)
#define PEEK_FADE_MS    (1200UL)
#define PEEK_GAIN       0.16f                       // 微亮档：约正常亮度的 16%
#define STATE_PUB_MS    (30UL * 1000UL)             // 硬件健康心跳

// ── 灯板几何：25 位，索引必须是 0..24 ───────────────────────────────
// 早期按 64 颗（8×8）设计，心口/散点里混进了 27/28/35/…/57 这类 >=25 的编号。
// 那些灯珠在 25 位板上不存在：inMask() 只是"比较等于"，不会越界写内存，
// 但图案会静默残缺 —— sleep 的心口只剩 19、20 两颗，lost 的散点只剩 6 颗。
// 所以换板子不是只改 NUM_LEDS，这两张索引表必须一起重画。
//
// 实物排布尚未最终确认，用 LED_LAYOUT 切换，改一处即可：
//   LED_LAYOUT 0 = 5×5 矩阵（默认，行优先 y*5+x）
//   LED_LAYOUT 1 = 25 位环形 / 单条线性（按 0..24 流水号）
#ifndef LED_LAYOUT
#define LED_LAYOUT 0
#endif

#if LED_LAYOUT == 1
// 环形 / 线性：心口取正中 5 颗，散点沿全环均匀撒 6 颗
static const uint8_t HEART_LEDS[]   = { 10, 11, 12, 13, 14 };
static const uint8_t SCATTER_LEDS[] = { 0, 4, 8, 16, 20, 24 };
#else
// 5×5 矩阵（编号如下）。心口 = 正中十字 5 颗；散点 = 四角与边中错落 7 颗。
//      0  1  2  3  4
//      5  6  7  8  9
//     10 11 12 13 14
//     15 16 17 18 19
//     20 21 22 23 24
static const uint8_t HEART_LEDS[]   = { 7, 11, 12, 13, 17 };
static const uint8_t SCATTER_LEDS[] = { 0, 4, 6, 12, 18, 20, 24 };
#endif
#define HEART_N   (sizeof(HEART_LEDS) / sizeof(HEART_LEDS[0]))
#define SCATTER_N (sizeof(SCATTER_LEDS) / sizeof(SCATTER_LEDS[0]))
