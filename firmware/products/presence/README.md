# 玩偶存在灯语固件（presence）

两台 ESP32-S3 玩偶跑同一套代码，通过 `DEV_ID` 区分 A/B 身份，经 MQTT
交换 presence / touch / miss / cmd，按「颜色 × 呼吸节奏 × 点亮范围」显示对方状态。
完整灯语规格、消息映射与后端配置见 [`../../README.md`](../../README.md)。

## 硬件引脚

引脚定义在 `firmware/core/pins.h`，不要在各处写死字面量：

| 功能 | GPIO |
|---|---|
| WS2812 数据线（25 颗） | `PIN_LED = 11` |
| 顶部触摸电极 | `PIN_TOUCH = 10` |
| GPIO14 | 必须悬空（S3 触摸通道冲突） |

## MQTT Topic

| Topic | 方向 | 说明 |
|---|---|---|
| `pet/{pair}/{slot}/presence` | 后端/设备 → 板子 | 状态广播（retained），如 `{"st":"home","rev":N}` |
| `pet/{pair}/{slot}/touch` | 设备 → 对端/后端 | 触摸事件 `{"from":"A","value":1,"seq":N,"ts":ms}` |
| `pet/{pair}/{slot}/miss` | 后端 → 对端板子 | 想念事件 `{"id":"...","lvl":1}` |
| `pet/{pair}/{slot}/cmd` | 后端 → 本机板子 | 守夜/亮度等指令 `{"dnd":1}`、`{"brightness":0..255}` |
| `pet/{pair}/{slot}/state` | 设备 → broker | 设备在线状态（retained，含遗嘱） |

## 编译与烧录

先准备本地凭据文件（已 gitignore）：

```bash
cp firmware/contracts/config.example.h firmware/contracts/config.h
# 填 CFG_WIFI_SSID / CFG_WIFI_PASS / CFG_MQTT_HOST / CFG_PAIR_ID 等
```

通过仓库脚本调用 PlatformIO（会自动定位 CLI）：

```powershell
.\scripts\firmware.ps1 -Action build  -Product presence
.\scripts\firmware.ps1 -Action upload -Product presence -BuildEnv doll-a -Port COM5
.\scripts\firmware.ps1 -Action upload -Product presence -BuildEnv doll-b -Port COM6
.\scripts\firmware.ps1 -Action monitor -Product presence -Port COM5
.\scripts\firmware.ps1 -Action test
```

`platformio.ini` 里 `PRESENCE_TOUCH_DEBUG=1` 仅用于触摸调参，`CALIBRATE_ON_BOOT=1`
会在开机打印触摸基线；阈值调好后可在 `hardware.h` 中关闭。

## 凭据

仓库不保存明文 broker 密码：`contracts/config.h` 被 `.gitignore` 忽略，
`tools/` 脚本从它读取 `CFG_MQTT_*`（可用环境变量 `TM_<NAME>` 覆盖）。
换密码时需同时修改 `mosquitto/passwd`、本地 `config.h` 并重新烧录固件。

## 真机验证

`tools/verify-presence-device.py` 通过串口日志 + MQTT 注入校验板子的灯语策略：

```bash
python firmware/products/presence/tools/verify-presence-device.py COM5 A
```

## 固件主循环要点

- 上电后连接 WiFi / MQTT，订阅自己与对端的 presence、touch、cmd、miss 等主题。
- 守夜（DND）期间全黑；轻触顶部电极显示 4 秒对端状态微光（`PEEK_GAIN=0.16`），
  再淡出回黑。窥视包络由 `firmware/features/presence_light/peek_curve.h` 定义。
- 自身 `sleep`、远程 `dnd` 或宵禁窗口都会进入守夜；优先级与保鲜规则见 `policy.h`。
