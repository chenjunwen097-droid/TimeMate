import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import { useDevice } from '../providers/DeviceProvider';
import { useThemeMode, useThemeTokens } from '../theme';
import { detailTheme } from '../theme/detailTheme';
import { GhostButton, PrimaryButton, SecondaryButton } from './Buttons';
import { GlassSurface } from './GlassSurface';

const channelStatus = {
  connected: '实时通道已连接',
  connecting: '实时通道连接中',
  reconnecting: '实时通道重连中',
  disconnected: '实时通道未连接',
};

/** The realtime channel can be available even when there is no bound device. */
export function DevicePanel() {
  const tokens = useThemeTokens();
  const mode = useThemeMode();
  const light = mode === 'light';
  const detail = detailTheme(mode);
  const dollArt = light
    ? require('../../assets/home/artifact-doll-light.png')
    : require('../../assets/home/artifact-doll-dark.png');
  const divider = { borderColor: light ? '#E7D7C9' : tokens.l1Border };
  const router = useRouter();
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
        <Text style={[styles.sectionTitle, { color: tokens.textPrimary }, styles.inlineHeading]}>冲突语音节点</Text>
        {hasSession ? (
          <GhostButton
            icon={RefreshCw}
            label={refreshing ? '刷新中…' : '刷新'}
            accessibilityLabel="刷新"
            onPress={() => void refresh()}
            disabled={refreshing}
          />
        ) : null}
      </View>

      {hasSession && binding ? (
        <GlassSurface level="L2" fillGradient={detail.warm} contentStyle={styles.panel}>
          <View style={styles.deviceRow}>
            <View style={styles.deviceInfo}>
              <Text style={detail.sectionTitle}>{binding.deviceId} · 槽位 {binding.slot}</Text>
              <Text style={detail.description}>
                设备{deviceStatus === 'online' ? '在线' : '离线'} · {channelStatus[connectionStatus]}
              </Text>
              <Text style={detail.description}>
                呼吸引导{pause.breathing ? '中' : '未开启'}
                {sessionMode === 'guest' ? ' · 访客调试会话' : ''}
              </Text>
            </View>
            <Image accessible={false} source={dollArt} resizeMode="contain" style={styles.boundArt} />
          </View>
          <PrimaryButton label={pauseLabel} onPress={() => void pressPause()} disabled={pauseDisabled} />
          {pause.notice || pauseDisabledReason ? (
            <Text style={[styles.meta, { color: tokens.textSecondary }]}>
              {pause.notice ?? pauseDisabledReason}
            </Text>
          ) : null}

          <SecondaryButton label={recordLabel} onPress={() => void onToggleRecording()} />
          {notice ? <Text style={[styles.error, { color: tokens.danger }]}>{notice}</Text> : null}
          {deviceError ? (
            <Text style={[styles.error, { color: tokens.danger }]}>{deviceError}</Text>
          ) : null}

          <Text style={[styles.title, { color: tokens.textPrimary }, styles.reminderTitle, divider]}>
            设备提醒（{alerts.length}）
          </Text>
          {alerts.slice(0, 5).map((alert) => (
            <View key={alert.id} style={[styles.alertRow, styles.alertSpacing, divider]}>
              <Text style={[styles.meta, { color: tokens.textPrimary }, styles.inlineHeading]}>
                较大声的对话 · 槽位 {alert.slot}
              </Text>
              <Pressable accessibilityRole="button" style={styles.dismiss} onPress={() => void dismissAlert(alert.id)}>
                <Text style={[styles.link, { color: tokens.textAccent }]}>知道了</Text>
              </Pressable>
            </View>
          ))}
          {alerts.length === 0 ? (
            <Text style={[styles.meta, { color: tokens.textSecondary }]}>暂无提醒</Text>
          ) : null}
        </GlassSurface>
      ) : (
        <GlassSurface fillGradient={detail.blush} contentStyle={styles.emptyCard}>
          <Image
            accessible={false}
            source={dollArt}
            resizeMode="contain"
            style={styles.emptyArt}
          />
          <Text accessibilityLiveRegion="polite" style={[detail.sectionTitle, styles.center]}>
            {!hasSession || deviceError
              ? '暂时无法读取玩偶状态'
              : refreshing ? '正在读取玩偶状态…' : '暂未发现绑定的玩偶'}
          </Text>
          <Text style={[detail.description, styles.center]}>
            {hasSession
              ? '绑定实体玩偶后，可以在这里开启呼吸引导、管理录音抑制和查看提醒。'
              : '请登录已绑定玩偶的账号，查看设备状态。'}
          </Text>
          {sessionMode === 'guest' && <Text style={detail.description}>访客调试会话</Text>}
          {deviceError && (
            <Text style={[detail.description, styles.errorPanel, { color: tokens.danger, backgroundColor: tokens.dangerBg }]}>
              读取失败：{deviceError}
            </Text>
          )}
          {(connectionStatus === 'connecting' || connectionStatus === 'reconnecting') && (
            <Text style={detail.description}>
              实时通道{connectionStatus === 'connecting' ? '连接中' : '重连中'}…
            </Text>
          )}
          {!hasSession && <SecondaryButton label="去登录" onPress={() => router.push('/(auth)/login' as never)} />}
        </GlassSurface>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12, padding: 18 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  deviceInfo: { flexShrink: 1, flexGrow: 1, gap: 4 },
  boundArt: { width: 82, height: 82 },
  reminderTitle: { paddingTop: 14, borderTopWidth: 1 },
  alertSpacing: { paddingTop: 0, gap: 8 },
  dismiss: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  inlineHeading: { flexShrink: 1, lineHeight: 24 },
  emptyCard: { alignItems: 'center', padding: 24, gap: 10 },
  emptyArt: { width: 132, height: 132, marginVertical: -8 },
  center: { textAlign: 'center' },
  errorPanel: { borderRadius: 12, padding: 10 },
  sectionBlock: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  link: { fontSize: 13, fontWeight: '600' },
  title: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 12, lineHeight: 18 },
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
