import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import { useAuth } from '../providers/AuthProvider';
import { useDevice } from '../providers/DeviceProvider';
import { useThemeMode, useThemeTokens } from '../theme';
import { pearl } from '../theme/pearl';
import { GhostButton, PrimaryButton, SecondaryButton } from './Buttons';
import { GlassSurface } from './GlassSurface';

const channelStatus = {
  connected: '实时通道已连接',
  connecting: '实时通道连接中',
  reconnecting: '实时通道重连中',
  disconnected: '实时通道未连接',
};
const dollArt = require('../../assets/home/artifact-doll-light.png');

/** The realtime channel can be available even when there is no bound device. */
export function DevicePanel() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const router = useRouter();
  const { user } = useAuth();
  const {
    binding,
    deviceStatus,
    connectionStatus,
    sessionMode,
    deviceError,
    pause,
    canPause,
    pauseDisabledReason,
    alerts,
    pressPause,
    setRecording: sendRecording,
    dismissAlert,
    refreshDevice,
  } = useDevice();
  const hasSession = sessionMode !== 'none';
  const pauseLabel = pause.pending ? '等待设备确认…' : pause.breathing ? '停止呼吸引导' : '开始呼吸引导';
  const pauseDisabled = !canPause || pause.pending;
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const recordLabel = recording ? '关闭录音抑制' : '开启录音抑制';
  const [refreshing, setRefreshing] = useState(hasSession);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshDevice();
    } finally {
      setRefreshing(false);
    }
  }, [refreshDevice]);

  useEffect(() => {
    if (hasSession) {
      void refresh();
    }
  }, [hasSession, refresh]);

  const onToggleRecording = async () => {
    setNotice(null);
    const target = !recording;
    const ok = await sendRecording(target);
    if (ok) {
      setRecording(target);
    } else {
      setNotice('录音抑制指令未送达');
    }
  };

  return (
    <View style={styles.sectionBlock}>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: tokens.textPrimary }, light && styles.lightHeading]}>冲突语音节点</Text>
        {hasSession && light ? (
          <GhostButton
            icon={RefreshCw}
            label={refreshing ? '刷新中…' : '刷新'}
            accessibilityLabel="刷新"
            onPress={() => void refresh()}
            disabled={refreshing}
          />
        ) : hasSession ? (
          <Pressable onPress={() => void refreshDevice()}>
            <Text style={[styles.link, { color: tokens.textAccent }]}>刷新</Text>
          </Pressable>
        ) : null}
      </View>

      {hasSession && binding ? (
        <GlassSurface level="L2" fillGradient={light ? pearl.warm : undefined} contentStyle={[styles.card, light && styles.lightCard]}>
          {light ? (
            <>
              <View style={styles.deviceRow}>
                <View style={styles.deviceInfo}>
                  <Text style={pearl.sectionTitle}>{binding.deviceId} · 槽位 {binding.slot}</Text>
                  <Text style={pearl.description}>
                    设备{deviceStatus === 'online' ? '在线' : '离线'} · {channelStatus[connectionStatus]}
                  </Text>
                  <Text style={pearl.description}>
                    呼吸引导{pause.breathing ? '中' : '未开启'}
                    {sessionMode === 'guest' ? ' · 访客调试会话' : ''}
                  </Text>
                </View>
                <Image accessible={false} source={dollArt} resizeMode="contain" style={styles.boundArt} />
              </View>
              <PrimaryButton label={pauseLabel} onPress={() => void pressPause()} disabled={pauseDisabled} />
            </>
          ) : (
            <>
              <Text style={[styles.title, { color: tokens.textPrimary }]}>
                {binding.deviceId} · 槽位 {binding.slot}
              </Text>
              <Text style={[styles.meta, { color: tokens.textSecondary }]}>
                设备{deviceStatus === 'online' ? '在线' : '离线'} · {connectionStatus} · 呼吸引导
                {pause.breathing ? '中' : '未开启'}
                {sessionMode === 'guest' ? ' · 访客调试会话' : ''}
              </Text>
              <Pressable
                onPress={() => void pressPause()}
                disabled={pauseDisabled}
                style={[styles.btn, pauseDisabled && styles.disabled]}
              >
                <Text style={[styles.btnText, { color: tokens.textPrimary }]}>{pauseLabel}</Text>
              </Pressable>
            </>
          )}
          {pause.notice || pauseDisabledReason ? (
            <Text style={[styles.meta, { color: tokens.textSecondary }]}>
              {pause.notice ?? pauseDisabledReason}
            </Text>
          ) : null}

          {light ? (
            <SecondaryButton label={recordLabel} onPress={() => void onToggleRecording()} />
          ) : (
            <Pressable onPress={() => void onToggleRecording()} style={styles.btn}>
              <Text style={[styles.btnText, { color: tokens.textPrimary }]}>{recordLabel}</Text>
            </Pressable>
          )}
          {notice ? <Text style={[styles.error, { color: tokens.danger }]}>{notice}</Text> : null}
          {deviceError ? (
            <Text style={[styles.error, { color: tokens.danger }]}>{deviceError}</Text>
          ) : null}

          <Text style={[styles.title, { color: tokens.textPrimary }, light && styles.reminderTitle]}>
            {light ? '设备提醒' : '冲突预警'}（{alerts.length}）
          </Text>
          {alerts.slice(0, 5).map((alert) => (
            <View key={alert.id} style={[styles.alertRow, light && styles.lightAlert]}>
              <Text style={[styles.meta, { color: tokens.textPrimary }, light && styles.lightHeading]}>
                较大声的对话 · 槽位 {alert.slot}
              </Text>
              <Pressable accessibilityRole="button" style={light && styles.dismiss} onPress={() => void dismissAlert(alert.id)}>
                <Text style={[styles.link, { color: tokens.textAccent }]}>知道了</Text>
              </Pressable>
            </View>
          ))}
          {alerts.length === 0 ? (
            <Text style={[styles.meta, { color: tokens.textSecondary }]}>{light ? '暂无提醒' : '暂无预警'}</Text>
          ) : null}
        </GlassSurface>
      ) : light ? (
        <GlassSurface fillGradient={pearl.blush} contentStyle={styles.emptyCard}>
          <Image
            accessible={false}
            source={dollArt}
            resizeMode="contain"
            style={styles.emptyArt}
          />
          <Text accessibilityLiveRegion="polite" style={[pearl.sectionTitle, styles.center]}>
            {!hasSession || deviceError
              ? '暂时无法读取玩偶状态'
              : refreshing ? '正在读取玩偶状态…' : '暂未发现绑定的玩偶'}
          </Text>
          <Text style={[pearl.description, styles.center]}>
            {hasSession
              ? '绑定实体玩偶后，可以在这里开启呼吸引导、管理录音抑制和查看提醒。'
              : '请登录已绑定玩偶的账号，查看设备状态。'}
          </Text>
          {sessionMode === 'guest' && <Text style={pearl.description}>访客调试会话</Text>}
          {deviceError && (
            <Text style={[pearl.description, styles.errorPanel, { color: tokens.danger }]}>
              读取失败：{deviceError}
            </Text>
          )}
          {(connectionStatus === 'connecting' || connectionStatus === 'reconnecting') && (
            <Text style={pearl.description}>
              实时通道{connectionStatus === 'connecting' ? '连接中' : '重连中'}…
            </Text>
          )}
          {!hasSession && <SecondaryButton label="去登录" onPress={() => router.push('/(auth)/login' as never)} />}
        </GlassSurface>
      ) : (
        <GlassSurface level="L2" contentStyle={styles.card}>
          <Text style={[styles.title, { color: tokens.textPrimary }]}>
            {user
              ? hasSession
                ? '正在读取冲突语音节点…'
                : '当前账号暂未绑定冲突语音节点'
              : '访客调试：未找到已绑定节点'}
          </Text>
          <Text style={[styles.meta, { color: tokens.textSecondary }]}>
            {user
              ? '此入口已接入后端 /api/v1/doll/*，绑定设备后可直接控制呼吸引导、录音抑制并接收预警。'
              : '无需登录即可调试。请确认后端已开启 DOLL_GUEST_DEBUG，且数据库中已有绑定节点；然后点右上角刷新。'}
          </Text>
          {deviceError ? (
            <Text style={[styles.error, { color: tokens.danger }]}>
              读取失败：{deviceError}
            </Text>
          ) : null}
          {connectionStatus === 'connecting' || connectionStatus === 'reconnecting' ? (
            <Text style={[styles.meta, { color: tokens.textSecondary }]}>
              实时通道{connectionStatus === 'connecting' ? '连接中' : '重连中'}…
            </Text>
          ) : null}
          {hasSession ? null : (
            <Pressable
              onPress={() => router.push('/(auth)/login' as never)}
              style={styles.btn}
            >
              <Text style={[styles.btnText, { color: tokens.textPrimary }]}>去登录</Text>
            </Pressable>
          )}
        </GlassSurface>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  lightCard: { gap: 12, padding: 18 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  deviceInfo: { flexShrink: 1, flexGrow: 1, gap: 4 },
  boundArt: { width: 82, height: 82 },
  reminderTitle: { paddingTop: 14, borderTopWidth: 1, borderColor: '#E7D7C9' },
  lightAlert: { paddingTop: 0, borderColor: '#E7D7C9', gap: 8 },
  dismiss: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  lightHeading: { flexShrink: 1, lineHeight: 24 },
  emptyCard: { alignItems: 'center', padding: 24, gap: 10 },
  emptyArt: { width: 132, height: 132, marginVertical: -8 },
  center: { textAlign: 'center' },
  errorPanel: { borderRadius: 12, padding: 10, backgroundColor: '#FCEAE6' },
  sectionBlock: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  link: { fontSize: 13, fontWeight: '600' },
  card: { padding: 16, gap: 10 },
  title: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 12, lineHeight: 18 },
  btn: {
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 14, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  error: { fontSize: 12 },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(128,128,128,0.35)',
    paddingTop: 8,
  },
});
