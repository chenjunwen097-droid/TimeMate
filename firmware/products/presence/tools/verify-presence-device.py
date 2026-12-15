#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
真机侧 presence 验证：串口读 [show] 日志 + MQTT 注入，断言固件策略层。

本脚本验"真实 ESP32-S3 上跑的 C++ 固件 resolveShow()"（串口日志为观测点）

固件日志（firmware/products/presence/src/main.cpp）：
  [presence] A → out        收到状态
  [show] → 1                光效切换（0=home 1=out 2=presleep 3=sleep
                            4=miss 5=lost 6=idle 7=dnd）
  [miss] 守夜中，寄存第 N 条（不点亮）
  [miss] 点亮：双脉 + 常量 8s
  [inbox] 醒来，推送 N 条思念

──────────────────────────────────────────────────────────────────────
两个踩过的坑（2026-12-06，都在真机上实测到，别改回去）：

1) idle 在真机上"看不见"。
   固件 gShown 的初值就是 SHOW_IDLE(6)，render() 只在 want != gShown 时
   打印 [show]。所以板子稳定停在待机时**不打印任何 [show]→6**；而且清空
   broker 的 retained 也不会复位板子内存里的 gPeer.hasData（那要重启才归零）。
   原脚本第一组 wait_show(6) 因此必然超时 —— 这不是固件错，是观测契约错。
   现在第①组改为真机独有的价值：清场后确认链路能响应一次明确注入；
   idle 分支本身由浏览器侧 14/14 与闭环 18/18 覆盖（那里有 idle 断言）。
   另加一条硬断言：清场后不许自发出现 dnd(7)/miss(4)。

2) rev 必须和线上同一个数量级（unix 秒）。
   曾经用 REV_BASE = 2_000_000_000 这种"高位 rev"压残留，结果把板子的
   applyPresence() 版本号顶到了未来：之后手机 App 发的正常 unix 秒 rev
   全部被 `rev <= slot.rev` 当成旧消息丢弃 —— 手机能发、broker 能收，
   但板子不动，而且不重启永远不恢复。现场演示就栽在这里。
   现在改为：开跑前 clear_all() 清掉 retained，rev 从当前 unix 秒起单调递增；
   最后一组用"基线 - 1000"验证去重。验证脚本绝不能往生产链路写未来 rev。

──────────────────────────────────────────────────────────────────────
前置：
  1. 板子已烧 presence 版 firmware/products/presence 固件，且 WiFi/MQTT 已连上 broker
  2. 串口没被别的程序占用（关掉 PlatformIO 串口监视器）
  3. mosquitto_pub 在 D:/Mosquitto/ 或 MOSQ_DIR 指定目录

跑法（用带 pyserial 的 PlatformIO Python）：
  "/c/Users/lenovo/.platformio/penv/Scripts/python.exe" \
      firmware/products/presence/tools/verify-presence-device.py COM5 A
  第二个参数是"这块板自己是谁"（SELF_ID）。烧的是 doll-a 就传 A，doll-b 传 B。

注意：不改板子任何配置，只往 broker 发消息 + 读串口。验证完脚本会自行清空
  本次写入的 retained。
"""
import sys
import os
import re
import time
import json
import threading
import subprocess

# ---------------------------------------------------------------- 配置
# 凭据从本地 config.h（已 gitignore）读，环境变量 TM_<NAME> 可覆盖；
# 不再把 broker 明文密码写进脚本。
def cfg(name, default=''):
    env = os.environ.get('TM_' + name)
    if env is not None:
        return env
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        '..', '..', '..', 'contracts', 'config.h')
    try:
        with open(path, encoding='utf-8') as f:
            text = f.read()
    except OSError:
        return default
    m = re.search(r'^\s*#define\s+' + name + r'\s+"([^"]*)"', text, re.M)
    return m.group(1) if m else default


PAIR = cfg('CFG_PAIR_ID', 'pair-change-me')
BROKER = os.environ.get('BROKER_IP') or cfg('CFG_MQTT_HOST', '127.0.0.1')
MOSQ_DIR = os.environ.get('MOSQ_DIR', 'D:/Mosquitto')
PUB = os.path.join(MOSQ_DIR, 'mosquitto_pub.exe')

CRED_ALL = (cfg('CFG_MQTT_USER_APP', 'pet_app'), cfg('CFG_MQTT_PASS_APP'))  # 全权限，注 presence/miss/inbox
CRED_A = (cfg('CFG_MQTT_USER_A', 'pet_a'), cfg('CFG_MQTT_PASS_A'))          # 只有设备 A 能写 A/state（遗嘱）
CRED_B = (cfg('CFG_MQTT_USER_B', 'pet_b'), cfg('CFG_MQTT_PASS_B'))

# rev 基线：必须和手机 App 同一个数量级（unix 秒），否则会把板子的去重水位顶到未来
REV_BASE = int(time.time()) + 2

SHOW_NAME = {
    0: 'home(暖黄)', 1: 'out(薄荷绿)', 2: 'presleep(雾蓝)', 3: 'sleep(心口余烬)',
    4: 'miss(粉色双脉)', 5: 'lost(灰烬)', 6: 'idle(待机)', 7: 'dnd(守夜全黑)',
}

PORT = sys.argv[1] if len(sys.argv) > 1 else 'COM5'
SELF = (sys.argv[2] if len(sys.argv) > 2 else 'A').upper()
PEER = 'A' if SELF == 'B' else 'B'
BAUD = 115200

results = []


def check(ok, label, detail=''):
    results.append(ok)
    print(('PASS  ' if ok else 'FAIL  ') + label + ('  — ' + detail if detail else ''), flush=True)
    return ok


def T(dev, suffix):
    return 'pet/%s/%s/%s' % (PAIR, dev, suffix)


def pub(topic, payload, cred=CRED_ALL, retain=False):
    cmd = [PUB, '-h', BROKER, '-p', '1883', '-u', cred[0], '-P', cred[1],
           '-t', topic, '-m', payload, '-q', '1']
    if retain:
        cmd.append('-r')
    r = subprocess.run(cmd, capture_output=True, timeout=6)
    if r.returncode != 0:
        print('  [pub 失败]', topic, r.stderr.decode('utf-8', 'replace')[:120], flush=True)


def clear(topic, cred=CRED_ALL):
    """发空 payload retained 清掉残留状态"""
    pub(topic, '', cred, True)


def presence(dev, st, rev, retain=True):
    pub(T(dev, 'presence'), json.dumps({'v': 2, 'st': st, 'rev': rev, 'tz': 480}),
        CRED_ALL, retain)


def miss(mid, dev=None):
    pub(T(dev or SELF, 'miss'), json.dumps({'v': 2, 'id': mid, 'from': PEER, 'lvl': 1}),
        CRED_ALL, False)


def lwt(dev):
    """对端玩偶掉线：必须用该设备自己的账号写它自己的 state topic"""
    pub(T(dev, 'state'), json.dumps({'dev': dev, 'online': False, 'why': 'lwt'}),
        CRED_A if dev == 'A' else CRED_B, True)


# ---------------------------------------------------------------- 串口读取
class SerialLog:
    def __init__(self, port, baud):
        import serial
        self.ser = serial.Serial(port, baud, timeout=0.2)
        self.ser.dtr = False
        self.ser.rts = False       # 关键：不复位板子
        self.lines = []
        self.lock = threading.Lock()
        self.stop = False
        self.th = threading.Thread(target=self._reader, daemon=True)
        self.th.start()

    def _reader(self):
        while not self.stop:
            try:
                raw = self.ser.readline()
                if raw:
                    line = raw.decode('utf-8', 'replace').rstrip()
                    if line:
                        with self.lock:
                            self.lines.append((time.time(), line))
            except Exception:
                break

    def take(self):
        with self.lock:
            return list(self.lines)

    def clear(self):
        with self.lock:
            self.lines = []

    def shows(self):
        """返回 [(t, show_id)]"""
        out = []
        for t, l in self.take():
            m = re.search(r'\[show\]\s*→\s*(\d+)', l)
            if m:
                out.append((t, int(m.group(1))))
        return out

    def has(self, pattern):
        return any(re.search(pattern, l) for _, l in self.take())

    def wait_ready(self, timeout=30.0):
        """等到固件连上 broker 再注入。

        关键坑：pyserial 打开串口瞬间的 DTR/RTS 毛刺会把 ESP32-S3 复位，
        而固件开机要跑约 3s 触摸校准 + 3s 观察 + WiFi/MQTT 连接，加起来近 10s。
        不等就绪就注入，消息会被 broker 收下但板子根本没订阅 —— 表现为
        "pub 成功、灯不动、只有第一组 FAIL、后面的组全 PASS"，极难排查。
        返回 (ok, 诊断串)。
        """
        t0 = time.time()
        while time.time() - t0 < timeout:
            # 只认本次调用之后新到的连接日志：串口缓冲里可能还留着复位前的
            # "[mqtt] 已连接"，若用 has() 看全历史会瞬间误判为就绪。
            hit = any(t >= t0 and re.search(r'\[mqtt\]\s*已连接', l)
                      for t, l in self.take())
            if hit:
                time.sleep(1.2)   # 让 CONNACK 后的 SUBSCRIBE + retained 投递落地
                return True, '%.1fs 内已见 [mqtt] 已连接' % (time.time() - t0)
            time.sleep(0.2)
        return False, '%.1fs 内未见 [mqtt] 已连接；末段日志=%s' % (
            timeout, [l[:60] for _, l in self.take()][-5:])

    def close(self):
        self.stop = True
        time.sleep(0.3)
        try:
            self.ser.close()
        except Exception:
            pass


def wait_show(log, want, timeout=6.0):
    """等到出现目标 show（只看调用之后的日志）。只返回 bool，由外层统一 check"""
    t0 = time.time()
    while time.time() - t0 < timeout:
        shows = [s for t, s in log.shows() if t >= t0]
        if want in shows:
            return True
        time.sleep(0.15)
    shows = [s for t, s in log.shows() if t >= t0]
    print('  [wait_show 超时] 目标=%s 实际序列=%s'
          % (SHOW_NAME.get(want, want), [SHOW_NAME.get(s, s) for s in shows[-6:]]), flush=True)
    return False


def no_show(log, banned, seconds):
    """等待若干秒，返回"这段窗口内没出现被禁止的 show"。只返回 bool，由外层统一 check"""
    t0 = time.time()
    time.sleep(seconds)
    shows = [s for t, s in log.shows() if t >= t0]
    bad = [s for s in shows if s in banned]
    print('  [no_show] 禁止=%s 窗口序列=%s'
          % ([SHOW_NAME.get(s, s) for s in banned],
             [SHOW_NAME.get(s, s) for s in shows[-6:]]), flush=True)
    return not bad


def clear_all():
    """清掉本次会用到的所有 retained，state 用对应设备账号"""
    for dev in ('A', 'B'):
        for sfx in ('presence', 'receipt', 'inbox'):
            clear(T(dev, sfx))
        clear(T(dev, 'state'), CRED_A if dev == 'A' else CRED_B)
        clear(T(dev, 'miss'))


def main():
    print('=== 真机 presence 验证  port=%s  self=%s peer=%s  broker=%s  REV_BASE=%d ==='
          % (PORT, SELF, PEER, BROKER, REV_BASE), flush=True)
    log = SerialLog(PORT, BAUD)
    time.sleep(0.5)

    # 开串口的 DTR/RTS 毛刺会复位板子；先清 retained，再等固件重新联网就绪。
    # 顺序很重要：必须在 wait_ready 之前清，否则板子一订阅就吃到旧 retained 造成振荡。
    clear_all()
    log.clear()   # 丢掉复位前残留的串口日志，wait_ready 只认复位后新到的「已连接」

    ready, diag = log.wait_ready(30.0)
    check(ready, '⓪ 固件已联网就绪（等待 [mqtt] 已连接）', diag)
    if not ready:
        log.close()
        print('\n=== 真机侧：%d/%d 通过 ===' % (sum(results), len(results)), flush=True)
        sys.exit(1)

    log.clear()
    time.sleep(0.6)

    # ① 清场 → 链路自检。真机上 idle 不打印 [show]，所以改用"能响应一次注入"
    #    证明 broker→固件→串口 全链路通；同时确认清场后不会自发守夜/思念。
    check(no_show(log, (7, 4), 1.2),
          '① 清场后板子不瞎猜（守夜 7 / 思念 4 都不许自发出现）')
    rev = REV_BASE
    log.clear()
    presence(PEER, 'out', rev)
    check(wait_show(log, 1, 6.0), '① 注入对方「出门」→ 本板薄荷绿(1)（链路自检）')
    check(log.has(r'\[presence\]\s*%s\s*→\s*out' % PEER), '① 串口打印收到对方 presence')

    # ② 对方 presleep → 雾蓝
    log.clear()
    rev += 1
    presence(PEER, 'presleep', rev)
    check(wait_show(log, 2, 6.0), '② 对方「准备睡」→ 本板雾蓝慢呼吸(2)')

    # ③ 自己 sleep → 守夜全黑（优先级最高，压过对方一切状态）
    log.clear()
    rev += 1
    presence(SELF, 'sleep', rev)
    check(wait_show(log, 7, 6.0), '③ 我设「睡了」→ 守夜全黑(7)，压过对方状态')

    # ④ 守夜期间收到思念 → 寄存，不点亮
    log.clear()
    miss('probe-1')
    time.sleep(1.2)
    check(log.has(r'\[miss\] 守夜中，寄存'), '④ 守夜期间思念 → 只寄存，不点亮')
    shows = [s for t, s in log.shows() if t >= time.time() - 2]
    check(4 not in shows, '④ 守夜期间 [show] 不跳到 miss(4)',
          'show 序列=%s' % [SHOW_NAME.get(s, s) for s in shows])

    # ⑤ 醒来 → inbox 推送，并按对方 presleep 显示
    log.clear()
    rev += 1
    presence(SELF, 'home', rev)
    check(wait_show(log, 2, 6.0), '⑤ 醒来 → 不再守夜，恢复按对方状态显示(2)')
    time.sleep(0.5)
    check(log.has(r'\[inbox\] 醒来，推送\s*1\s*条'), '⑤ 醒来一次性推送「1 条思念」')

    # ⑥ 活动型状态 + 遗嘱 → 90s 抖动抑制内不闪回 lost(5)
    log.clear()
    rev += 1
    presence(PEER, 'out', rev)
    wait_show(log, 1, 6.0)
    time.sleep(0.4)
    lwt(PEER)
    check(no_show(log, (5,), 1.2),
          '⑥ 活动型状态收到遗嘱 → 90s 抑制内不闪回灰烬(5)')

    # ⑦ sleep + 遗嘱 → 余烬保留（离开型状态不被否决）
    log.clear()
    rev += 1
    presence(PEER, 'sleep', rev)
    check(wait_show(log, 3, 6.0), '⑦ 对方「睡了」→ 心口余烬(3)，不是全黑')
    lwt(PEER)
    time.sleep(1.0)
    shows = [s for t, s in log.shows()]
    check(shows[-1] == 3 if shows else False,
          '⑦ 睡眠 + 设备离线 → 余烬仍保留（离开型状态不被遗嘱否决）',
          'show 序列=%s' % [SHOW_NAME.get(s, s) for s in shows[-5:]])

    # ⑧ 旧 rev 不闪回：故意注入一条小于 REV_BASE 的 home，应被去重丢弃
    log.clear()
    pub(T(PEER, 'presence'),
        json.dumps({'v': 2, 'st': 'home', 'rev': max(1, REV_BASE - 1000), 'tz': 480}),
        CRED_ALL, False)
    check(no_show(log, (0,), 1.5),
          '⑧ 旧 rev 重投 → 不闪回 home(0)（QoS1 去重生效）')

    # ⑨ 醒着时思念 → 点亮粉色双脉。放最后：miss 常量段 8+2s，会压住后续组。
    log.clear()
    miss('probe-2')
    check(wait_show(log, 4, 6.0), '⑨ 醒着收到「想你」→ 粉色双脉点亮(4)')
    check(log.has(r'\[miss\] 点亮'), '⑨ 串口打印「点亮：双脉 + 常量」')

    # 收尾：清 retained，别把状态留给下次演示
    clear_all()

    log.close()
    ok = sum(1 for r in results if r)
    print('\n=== 真机侧：%d/%d 通过 ===' % (ok, len(results)), flush=True)
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
