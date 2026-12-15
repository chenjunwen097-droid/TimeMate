# ESP32 玩偶灯语 · 真机验证记录

- 日期：2026-12-14 18:20–18:30
- 固件：`firmware/products/presence`（doll-a / doll-b），含守夜窥视补丁
- 板卡：ESP32-S3，A=COM5(FTDI) / B=COM6(CH343)
- 网络：手机热点 `Xiaomi 15`（2.4G），本机 broker `10.76.122.120:1883`
- 固件配置：`contracts/config.h` 的 `CFG_MQTT_HOST` 已改为 `10.76.122.120`
- broker：本机 Mosquitto（临时配置），账号 pet_a/pet_b 与固件对齐

## 链路打通结论

两块板均成功连接热点与 broker：A 订阅 `B/presence`、`A/presence`、`B/state`、`A/miss` 等，B 同理；均正常发布自身 `state`。

## 已通过项（实测串口 diag）

### 1. 状态三维编码（A 板显示「对方」状态）

| 注入 `B/presence` st | A 板 Show | RGB | 语义 |
|---|---|---|---|
| `home` | 0 (HOME) | 36,22,6 → 70,43,12 | 暖琥珀呼吸 ✅ |
| `out` | 1 (OUT) | 9,17,13 | 薄荷绿 ✅ |
| `presleep` | 2 (PRESLEEP) | 2,3,4 | 雾蓝极暗 ✅ |
| `sleep` | 3 (SLEEP) | 16,8,2 | 暖琥珀余烬（心口） ✅ |

### 2. 想念事件（发往接收方自己的 miss topic）

注入 `B/miss {"id":"test-miss-001","lvl":1}`：

```
[miss] 点亮：双脉 + 常量 8s
[show] → 4
[diag] show=4 rgb=170,102,117
```

藕粉双脉 ✅，且 B 板回执 `publishReceipt(id,"live")` 路径被触发。

### 3. 守夜否决（DND 优先级最高）

注入 `B/presence {"st":"sleep"}`：

- B 板：`[show] → 7`，`rgb=0,0,0` 全黑 ✅（自己 sleep → 任何事件不点亮）
- A 板：`[show] → 3`，`rgb=14,7,2` 极暗余烬 ✅（看到对方睡着）

同时验证了「守夜覆盖正在播放的想念」：miss 播放中注入 sleep，立即转 DND 全黑。

## 未完成项（因网络中断）

18:28 左右两块板同时开始 `[wifi] 重新连接…`，每 5 秒一次持续失败。排查发现**电脑 WiFi 从 `Xiaomi 15` 自动切回 `Xiaomi_4669_5G`（5G 家宽），IP 变回 192.168.31.211**，热点不可达。属环境问题，非固件问题。

待网络恢复后补测：

- [x] **守夜轻触窥视**：B 处于 DND（sleep）时轻触 GPIO10 顶额电极 → B 串口打印 `[peek] 守夜轻触 → 微亮窥视 4s`；A 的状态为 `out` 时 B 微亮薄荷绿（`SHOW_OUT`，约 16% duty），4 秒常量 + 1.2 秒淡出后干净落回 `show=7 rgb=0,0,0`。此前一次"B 无变化"是因为 A 的 presence 已过期/未上报，窥视落在 `SHOW_LOST` 灰（88,88,88）× 0.16 约 `(9,9,9)`，肉眼几乎不可见。
- [ ] **失联降级**：B 为非 sleep 状态（如 home）时断开 B 电源 → broker 代发遗嘱 → A 板打印 `[lwt] 对方设备离线（90 秒后才降级）`，约 90 秒后 `show=5`（LOST）灰色
- [ ] **亮度下发**：`A/cmd {"lvl":0..3}` → `duty_cap` 变化
- [~] **触摸灯效**：对方触摸 → 品红 pulse 已通过（摸 B → A 粉色脉冲 `255,48,92`）；醒着时本机触摸 → 青色轻反馈 pulse 待单独确认

## 复现命令

```bash
# 观察两块板
tail -f X:/TimeMate/outputs/fw-COM5.log
tail -f X:/TimeMate/outputs/fw-COM6.log

# 注入（以让 A 看到 B 出门为例）
D:/Mosquitto/mosquitto_pub.exe -h 127.0.0.1 -u verifier -P verify123 \
  -t 'pet/pair-demo-7c1f/B/presence' -m '{"st":"out","rev":900001}' -q 1

# 给 B 发想念
D:/Mosquitto/mosquitto_pub.exe -h 127.0.0.1 -u verifier -P verify123 \
  -t 'pet/pair-demo-7c1f/B/miss' -m '{"id":"m1","lvl":1}' -q 1
```

注意：`rev` 必须严格递增，否则被 `applyPresence` 的 QoS1 去重丢弃。

## 环境注意事项

1. 电脑 WiFi 会被系统自动切回家宽（5G）。验证期间关掉「自动连接」或锁定 `Xiaomi 15`。
2. `10.76.122.120` 是 DHCP 分配，热点重启后可能变化 → 变了要改 `config.h` 重烧。
3. 手机锁屏可能关闭热点，建议临时把热点设为「常开」。
