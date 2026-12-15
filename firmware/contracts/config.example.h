#pragma once
/**
 * 全局配置模板 —— 复制成 config.h 再填真实值
 *
 *   cp firmware/contracts/config.example.h firmware/contracts/config.h
 *
 * 真实的 config.h 含 WiFi / broker 凭据，已在 .gitignore 中忽略，不要提交。
 *
 * 供 firmware/products/presence（作息灯语固件）使用。
 *
 * platformio.ini 里加了  -I"${PROJECT_DIR}/../../contracts"
 * 所以 src/main.cpp 直接  #include <config.h>  就能用。
 */

// ==================== WiFi ====================
// ESP32-S3 只支持 2.4GHz，填 5G 的 SSID 会一直连不上
#define CFG_WIFI_SSID   "your-2.4g-ssid"
#define CFG_WIFI_PASS   "your-wifi-password"

// ==================== MQTT broker ====================
// 填「跑 broker 那台电脑」的局域网 IP。
// 绝不能填 127.0.0.1 / localhost —— 那指的是 ESP32 自己。
//
// 换网络后必须重新编译烧录：IP 是编进固件的常量，改这里只是第一步。
// 手机网页不用改 —— 它从 location.hostname 取，见 pet-app/src/link/LinkProvider.tsx
#define CFG_MQTT_HOST   "192.168.1.100"
#define CFG_MQTT_PORT   1883

// mosquitto/acl 里的账号密码，按 DEV_ID 自动选 A/B。
// 换密码时这里和 mosquitto/passwd 要同时改。
#define CFG_MQTT_USER_A "pet_a"
#define CFG_MQTT_PASS_A "change-me-a"
#define CFG_MQTT_USER_B "pet_b"
#define CFG_MQTT_PASS_B "change-me-b"
// 联调账号（tools/ 脚本与 app/index.html 用），ACL 里有 +/cmd 写权限
#define CFG_MQTT_USER_APP "pet_app"
#define CFG_MQTT_PASS_APP "change-me-app"

// 手机网页走 WebSocket 端口。网页端不写死 IP，
// 而是从 location.hostname 取（见 app/index.html），所以换网络不用改网页。
#define CFG_WS_PORT     8083

// ==================== 设备对 ====================
// 同一对设备填相同值。建议用随机串，避免在公共 broker 上被人串台。
#define CFG_PAIR_ID     "pair-change-me"

// ==================== 时区 ====================
// 本地时区偏移（分钟，东八区 = 480）。只用于固件本地的宵禁与夜间调光：
//   宵禁 02:00–07:00 → 灯全灭（人一定会忘记在手机上设"睡了"）
//   夜间调光 02:00–07:00 → 亮度 ×0.35、呼吸 ×1.4
// 注意：这是**演示期临时窗口**，原设计为宵禁 23:30–07:30 / 调光 23:00–07:00，
//       因现场 23:31 之后灯全黑无法测灯语而后移。发布前改回（两个窗口都在
//       firmware/features/presence_light/policy.h 的 CURFEW_START_MIN/END_MIN）。
// 两台设备各填各的：上海 480，洛杉矶 -480。不需要两端协商，也不受夏令时影响
//（夏令时的那一小时误差对"宵禁"这种粗粒度判断无所谓；要精确就填当地当时的偏移）。
#define CFG_TZ_OFFSET_MIN   480
