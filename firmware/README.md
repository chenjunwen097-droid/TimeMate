# TimeMate 玩偶固件（firmware/）

ESP32-S3 玩偶灯语（presence）固件工程及其契约/驱动/特性层。本文档聚焦
**手机指令如何联通到玩偶灯语**，以及本地/生产怎么配。

## 1. 目录结构

```text
firmware/
├── contracts/
│   ├── config.example.h      配置模板（复制成 config.h 后填写真实值）
│   └── config.h              WiFi / broker IP / PAIR_ID / 时区（本地文件，已 gitignore）
├── core/pins.h               引脚单一真相源（LED / 触摸 / I2S）
├── drivers/                  共用驱动：touch / touch_state / pins
├── features/
│   └── presence_light/       灯语特性
│       ├── state.h           Show 枚举、8 态参数表、全局状态
│       ├── policy.h          优先级 / 守夜 / 保鲜 / 宵禁（纯判断）
│       ├── render.h          渲染：呼吸、思念双脉、交叉淡入、守夜窥视
│       ├── peek_curve.h      窥视亮度包络（纯函数，可主机单测）
│       ├── topics.h          topic 构造 + 触摸轮询 + 状态上报
│       ├── network.h         MQTT 回调（presence/miss/touch/cmd）
│       ├── auth.h            账号选择 + 订阅 + pulse 工具
│       └── hardware.h        灯珠/触摸/时序常量
├── products/
│   └── presence/             灯语固件：env doll-a / doll-b（靠 DEV_ID 区分身份）
│       ├── src/main.cpp
│       ├── platformio.ini
│       └── tools/            真机验证脚本
└── test/
    └── test_peek.cpp         守夜窥视包络的主机测试（无需硬件）
```

固件启动时通过 `PRESENCE_SILENCE_AUDIO=1` 把音频引脚按到确定电平，
消除功放底噪（灯光固件不发声）。

## 2. 灯语规格（说明书三维编码，未改变）

玩偶永远只映射**对方**的状态，三维编码 = 色相 × 呼吸节奏 × 点亮范围，
并按 `L1 日程 → L2 自述 → L3 瞬时 → O 本地覆盖` 合成，本地覆盖有最终否决权。

| 对方状态 | 颜色 | 呼吸周期 | 点亮范围 |
|---|---|---|---|
| 在家 home | 暖琥珀 | 5.5s | 全板 25 颗 |
| 出门 out | 薄荷绿 | 4.2s | 全板 25 颗 |
| 睡前 presleep | 雾蓝（逐周期渐暗） | 8.5s | 全板 25 颗 |
| 睡了 sleep | 暖琥珀余烬 | 12s | 心口 5 颗 |
| 想你 miss | 藕粉双脉 + 8s 常亮渐退 | 事件波形 | 全板 25 颗 |
| 失联 lost | 中性灰 | 6s | 四角散点 7 颗 |
| 待配对 idle | 暖琥珀微光 | 7s | 全板 25 颗 |
| 守夜 dnd | 全黑 | — | 熄灭 |

优先级（`policy.h: resolveShow`）：本地守夜 > 想念事件 > 待配对 > 可信状态 > 失联。
保鲜：活动态 600s、presleep 690s、sleep 14h；遗嘱到达后 90s 抖动抑制才降级。

### 本次新增：守夜轻触窥视

说明书承诺但代码原先缺失：守夜全黑期间轻触顶额电极，**微亮看一眼对方状态
4 秒，再淡出回黑**。实现要点：

- `state.h` 的 `gPeekStart` 记录触摸起点；`topics.h: pollTouch()` 在守夜触摸时
  只记起点，不走普通 pulse。
- `render.h` 的覆盖层在守夜期间优先渲染：显示**对方当前状态色**的微亮档
  （`PEEK_GAIN=0.16`），4 秒常量段 + 1.2 秒淡出，结束干净落回全黑。
- 亮度包络在 `peek_curve.h`，是纯 C++ 函数，可用 `test/test_peek.cpp` 主机验证：

```bash
cd firmware/test
g++ -std=c++17 -I../.. test_peek.cpp -o test_peek.exe && ./test_peek.exe
```

### 本次修复：无符号下溢

`render.h` 的交叉淡入与 presleep 渐暗原先直接用 `now - gShowSince`（无符号），
在 `mqtt.loop()` 同轮内记录了更晚时刻时会下溢成 ≈2³²，导致淡入瞬间硬切 /
渐暗计算爆炸。已统一改用 `elapsedMs()`（有符号差值，与 `policy.h` 一致）。

## 3. 手机 → 玩偶的通讯管道

打通链路分三层，**手机 App 无需改任何代码**：

```text
手机 App ──REST──> FastAPI /api/v1/doll-light/*
                      │  【新增】app/doll_light/mqtt_bridge.py
                      │  把 state/dnd/brightness/miss 映射成 MQTT 消息
                      ▼
                 Mosquitto broker (TLS)
                      ▼
           pet/{pair}/{slot}/presence | cmd | miss
                      ▼
           ESP32 presence 固件（订阅这些 topic）
```

### 3.1 消息映射（已单测验证）

| 手机操作 | MQTT topic | payload | retain |
|---|---|---|---|
| 设置在家/出门/睡前/睡了 | `pet/{pair}/{本人slot}/presence` | `{"st":"home","rev":N}` | 是 |
| 心跳（保鲜） | 同上 | 同上，`rev` 递增 | 是 |
| 守夜开关 | `pet/{pair}/{本人slot}/cmd` | `{"dnd":1\|0}` | 否 |
| 亮度滑条 | `pet/{pair}/{本人slot}/cmd` | `{"brightness":0..255}` | 否 |
| 想念（仅 live） | `pet/{pair}/{对方slot}/miss` | `{"id":"...","lvl":1}` | 否 |

要点：

- **状态发给自己 slot 的 presence**：对方玩偶订阅 peer presence 后亮对应灯，
  自己的玩偶订阅同一 topic 用于守夜判断。语义天然自洽。
- **想念发给对方 slot**：只有 live 想念会点亮；stored（对方守夜寄存）不发，
  避免固件 dnd 同步滞后时误亮睡着的玩偶。
- `rev` 用"距 2020 年的秒数"uint32，避免 epoch-ms 溢出 ESP32 的 uint32 解析。
- 亮度从 App 的 10–100% 线性映射到固件的 0–255。

### 3.2 slot（A/B）从哪来

固件的 A/B 身份由烧录时的 `DEV_ID` 决定。后端通过绑定记录 `device_label`
解析出这台设备是 A 还是 B（`mqtt_bridge.resolve_slot`）。**绑定时必须填：
`A` / `B` / `doll-a` / `doll-b` / `玩偶A` / `玩偶B` 之一**，否则桥接会跳过
（宁可不亮，也不点错人的玩偶）。

### 3.3 后端配置（环境变量）

桥接默认关闭，不影响任何现有部署。要启用需设置：

```bash
TIMEMATE_DOLL_MQTT_ENABLED=1
TIMEMATE_DOLL_MQTT_HOST=<broker 地址>
TIMEMATE_DOLL_MQTT_PORT=8883              # 生产走 TLS
TIMEMATE_DOLL_MQTT_TLS=1
TIMEMATE_DOLL_MQTT_CA_FILE=<CA 证书路径>   # 可选
TIMEMATE_DOLL_MQTT_PAIR_ID=<与固件 CFG_PAIR_ID 一致>
TIMEMATE_DOLL_MQTT_USERNAME=<broker 账号>
TIMEMATE_DOLL_MQTT_PASSWORD=<broker 密码>
```

依赖：`paho-mqtt` 是**可选**依赖，仅启用桥接时才延迟导入。若未安装或 broker
初始化失败，桥接自动降级为 no-op，**不影响 API 启动与任何 REST 调用**。发布
失败也只记日志，不会让已提交的数据库写入变成 500。

### 3.4 broker ACL 要点

固件账号（`pet_a` / `pet_b`）与后端桥接账号需要这些权限（以 A 为例）：

```text
user pet_a
topic write pet/{pair}/A/touch
topic write pet/{pair}/A/state
topic read  pet/{pair}/A/cmd
topic read  pet/{pair}/A/presence
topic read  pet/{pair}/B/presence
topic read  pet/{pair}/B/touch
topic read  pet/{pair}/B/state        # 遗嘱

user timemate-api                      # 桥接账号
topic write pet/{pair}/+/presence
topic write pet/{pair}/+/cmd
topic write pet/{pair}/+/miss
```

注意 README 旧版的 ACL 示例里没有 `presence` / `miss` topic（那是后加的），
上生产前必须补齐，否则桥接消息会被 broker 静默丢弃。

## 4. 烧录与固件配置

两台设备烧同一份代码，只差 `DEV_ID`：

```bash
# A 端
pio run -e doll-a -t upload --upload-port COM5
# B 端
pio run -e doll-b -t upload --upload-port COM6
```

烧录前必须先准备 `contracts/config.h`（含 WiFi / broker 凭据，已被 gitignore）：

```bash
cp firmware/contracts/config.example.h firmware/contracts/config.h
```

然后填：

- `CFG_WIFI_SSID` / `CFG_WIFI_PASS`：2.4GHz WiFi（ESP32-S3 不支持 5G）
- `CFG_MQTT_HOST` / `CFG_MQTT_PORT`：broker 地址（**不能填 localhost**）
- `CFG_MQTT_USER_A/PASS_A`、`CFG_MQTT_USER_B/PASS_B`：与 `mosquitto/passwd`、ACL 一致
- `CFG_PAIR_ID`：必须与后端 `TIMEMATE_DOLL_MQTT_PAIR_ID` 一致
- `CFG_TZ_OFFSET_MIN`：东八区 480

## 5. 本地验证环境（已配置）

VS Code 装了 PlatformIO IDE 扩展，CLI 在 `~/.platformio/penv/Scripts/platformio.exe`，
**不在 PATH 上**。仓库封装了 `scripts/firmware.ps1` 自动定位它，无需记长路径：

```powershell
.\scripts\firmware.ps1 -Action check                                  # 环境探测
.\scripts\firmware.ps1 -Action build  -Product presence               # 编译 A/B 两端
.\scripts\firmware.ps1 -Action test                                   # 窥视包络主机测试
.\scripts\firmware.ps1 -Action upload -Product presence -BuildEnv doll-a -Port COM5
.\scripts\firmware.ps1 -Action monitor -Product presence -Port COM5
```

> `.ps1` 保持纯 ASCII：Windows PowerShell 5.1 会把无 BOM 的 UTF-8 当 GBK 读，
> 中文注释乱码会吞掉后面的代码行（曾导致 CLI 路径变量为 null）。改这个脚本别加中文。

工具链实测：PlatformIO Core 6.2.0 / Python 3.11.7 / espressif32@9.0.0，
framework-arduinoespressif32@4.40000.0 与 Xtensa/RISC-V 工具链齐全。编译结果：

| env | 结果 | RAM | Flash |
|---|---|---|---|
| presence doll-a | ✅ | 15.6% | 31.4% |
| presence doll-b | ✅ | 15.6% | 31.4% |

## 6. 验证清单

- [x] `test/test_peek.cpp` 主机测试通过（窥视包络 4 项断言 ALL PASS）
- [x] presence doll-a / doll-b 编译通过（PlatformIO 6.2.0 真机工具链）
- [x] 后端 `pytest apps/api/tests/test_doll_light*.py` 全绿（49 项）
- [x] `ruff check` 通过
- [ ] 真机：A 设"在家" → B 玩偶亮暖琥珀呼吸
- [ ] 真机：A 发想念 → B 玩偶双脉，A 收到 live 回执
- [ ] 真机：B 设 sleep → B 玩偶全黑，A 发想念不点亮（stored）
- [ ] 真机：B 守夜期间轻触 → 微亮窥视 4s 后回黑
- [ ] 真机：拔掉 B 电源 → 90s 后 A 玩偶转失联灰

> 编译与主机测试已在本机完成；**真机烧录需接上 ESP32-S3 板**（当前未连接串口）。
> 后端桥接逻辑已用 15 个纯单测覆盖，无需 broker 即可验证映射正确性。
