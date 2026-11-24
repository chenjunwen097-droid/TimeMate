import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type {
  MaMaiTransport,
  MonitoringConsentStatus,
  PrivateMemoryItem,
} from '@/api/mamai';
import { colors, fonts, spacing } from '@/theme';

const CATEGORY_LABELS: Record<string, string> = {
  communication_preference: '沟通偏好',
  emotional_trigger: '情绪触发点',
  soothing_style: '安抚方式',
};

interface MaMaiPreferencesPanelProps {
  transport: MaMaiTransport;
  active?: boolean;
}

export function MaMaiPreferencesPanel({
  transport,
  active = true,
}: MaMaiPreferencesPanelProps) {
  const [memories, setMemories] = useState<PrivateMemoryItem[]>([]);
  const [consent, setConsent] = useState<MonitoringConsentStatus | null>(null);
  const [vocalEmotionEnabled, setVocalEmotionEnabled] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setLoading(true);
      setError(null);
      try {
        const [memRes, consentRes, prefRes] = await Promise.all([
          transport.listMemories
            ? transport.listMemories()
            : Promise.resolve({ items: [] }),
          transport.getMonitoringConsent
            ? transport.getMonitoringConsent()
            : Promise.resolve(null),
          transport.getPreferences
            ? transport.getPreferences().catch(() => ({ vocal_emotion_enabled: true }))
            : Promise.resolve({ vocal_emotion_enabled: true }),
        ]);
        if (cancelled) return;
        setMemories(memRes.items);
        setConsent(consentRes);
        setVocalEmotionEnabled(prefRes.vocal_emotion_enabled);
      } catch {
        if (!cancelled) {
          setError('暂时没能加载偏好与守护设置，请稍后重试');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [active, transport]);

  const handleToggleVocalEmotion = async () => {
    if (!transport.updatePreferences || mutating) return;
    setMutating(true);
    setError(null);
    const nextValue = !vocalEmotionEnabled;
    try {
      const updated = await transport.updatePreferences(nextValue);
      setVocalEmotionEnabled(updated.vocal_emotion_enabled);
    } catch {
      setError('语音情绪感知设置暂时没有保存成功，请稍后再试');
    } finally {
      setMutating(false);
    }
  };

  const handleToggleConsent = async () => {
    if (!transport.setMonitoringConsent || !consent || mutating) return;
    setMutating(true);
    setError(null);
    try {
      const updated = await transport.setMonitoringConsent(!consent.own_consent);
      setConsent(updated);
    } catch {
      setError('沟通守护开关暂时没有保存成功，请稍后再试');
    } finally {
      setMutating(false);
    }
  };

  const handleDeleteMemory = async (memoryId: string) => {
    if (!transport.deleteMemory || mutating) return;
    setMutating(true);
    setError(null);
    try {
      await transport.deleteMemory(memoryId);
      setMemories((current) => current.filter((item) => item.id !== memoryId));
    } catch {
      setError('暂时没能删除这条记忆，请稍后重试');
    } finally {
      setMutating(false);
    }
  };

  const handleClearMemories = async () => {
    if (!transport.clearMemories || mutating) return;
    setMutating(true);
    setError(null);
    try {
      await transport.clearMemories();
      setMemories([]);
    } catch {
      setError('暂时没能清空记忆，请稍后重试');
    } finally {
      setMutating(false);
    }
  };

  const consentDescription = (
    consent?.status_message ??
    '需双方分别开启后，才从当前起守护后续授权对话\n不回溯历史，也不读取私人吐槽'
  ).replace(/。$/u, '');

  return (
    <View style={styles.container}>
      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.lavender} />
          <Text style={styles.loadingText}>正在加载麦麦记录…</Text>
        </View>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {error}
        </Text>
      ) : null}

      {transport.getMonitoringConsent ? (
        <>
          <View style={styles.guardianControlCard}>
            <View style={styles.cardHeader}>
              <View style={styles.titleRow}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={18}
                  color={colors.amberBright}
                />
                <View style={styles.controlCopy}>
                  <Text style={styles.cardTitle}>麦麦沟通守护</Text>
                  <Text style={styles.controlStateLine}>{consentDescription}</Text>
                </View>
              </View>

              {consent && transport.setMonitoringConsent ? (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: consent.own_consent }}
                  accessibilityLabel={
                    consent.own_consent ? '暂停沟通守护' : '开启沟通守护'
                  }
                  disabled={mutating}
                  onPress={() => void handleToggleConsent()}
                  style={({ pressed }) => [
                    styles.consentToggle,
                    consent.own_consent && styles.consentToggleOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <View
                    style={[
                      styles.toggleDot,
                      consent.own_consent && styles.toggleDotOn,
                    ]}
                  />
                  <Text
                    style={[
                      styles.toggleText,
                      consent.own_consent && styles.toggleTextOn,
                    ]}
                  >
                    {consent.monitoring_active
                      ? '已生效'
                      : consent.own_consent
                        ? '已开启'
                        : '未开启'}
                  </Text>
                </Pressable>
              ) : consent ? (
                <Text style={styles.toggleText}>
                  {consent.monitoring_active ? '已生效' : '未生效'}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.privacyBoundaryCard}>
            <View style={styles.titleRow}>
              <Ionicons
                name="eye-outline"
                size={16}
                color={colors.amberBright}
              />
              <Text style={styles.boundaryHeader}>隐私与能力边界说明</Text>
            </View>

            <View style={styles.boundaryGroup}>
              <Text style={styles.boundaryGroupTitle}>
                默认不开启时，麦麦能做什么
              </Text>
              <Text style={styles.boundaryBullet}>
                • 仅响应你主动发起的 1 对 1 倾诉，绝不自动读取双人聊天
              </Text>
              <Text style={styles.boundaryBullet}>
                • 长按单条消息点「跟麦麦聊这句 / 帮我回应」时，仅读取你点选的那一句
              </Text>
              <Text style={styles.boundaryBullet}>
                • 与麦麦对话或双边沟通发语音时，默认隐式感知语气以提供更贴合的回应（不直出情绪标签）
              </Text>
              <Text style={styles.boundaryBullet}>
                • 仅记住你在麦麦对话中透露的个人偏好，伴侣不可见且可随时删清
              </Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.boundaryGroup}>
              <Text style={styles.boundaryGroupTitleAccent}>
                双方开启沟通守护后，新增什么
              </Text>
              <Text style={styles.boundaryBullet}>
                • 每 5 轮授权对话轻度感知情绪升温或摩擦，仅向你私密亮起红点提醒
              </Text>
              <Text style={styles.boundaryBullet}>
                • 检测到极端高风险表达时，第一时间私密推送安全支持卡
              </Text>
              <Text style={styles.boundaryBullet}>
                • 后台错峰整理授权对话中的语音语气与关系记忆，不回溯历史，永不读取私人日记与私密吐槽
              </Text>
            </View>
          </View>
        </>
      ) : null}

      <View style={styles.guardianControlCard}>
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <Ionicons
              name="mic-outline"
              size={18}
              color={colors.amberBright}
            />
            <View style={styles.controlCopy}>
              <Text style={styles.cardTitle}>语音语气隐式感知</Text>
              <Text style={styles.controlStateLine}>
                在麦麦对话与双边沟通发语音时隐式参考语气，不直接展示情绪标签{'\n'}关闭后零等待跳过，不影响语音转文字与正常对话
              </Text>
            </View>
          </View>
          {transport.updatePreferences ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: vocalEmotionEnabled }}
              accessibilityLabel={
                vocalEmotionEnabled ? '关闭语音语气隐式感知' : '开启语音语气隐式感知'
              }
              disabled={mutating}
              onPress={() => void handleToggleVocalEmotion()}
              style={({ pressed }) => [
                styles.consentToggle,
                vocalEmotionEnabled && styles.consentToggleOn,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.toggleDot,
                  vocalEmotionEnabled && styles.toggleDotOn,
                ]}
              />
              <Text
                style={[
                  styles.toggleText,
                  vocalEmotionEnabled && styles.toggleTextOn,
                ]}
              >
                {vocalEmotionEnabled ? '已开启' : '已关闭'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.unifiedCard}>
        <View style={styles.sectionBlock}>
          <View style={styles.cardHeader}>
            <View style={styles.titleRow}>
              <Ionicons
                name="sparkles-outline"
                size={17}
                color={colors.amberBright}
              />
              <Text style={styles.cardTitle}>麦麦记住的偏好</Text>
            </View>
            {memories.length > 0 && transport.clearMemories ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空全部记忆"
                disabled={mutating}
                onPress={() => void handleClearMemories()}
              >
                <Text style={styles.clearAllText}>清空全部记忆</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.cardHint}>
            仅对你自己可见（默认保留 60 天，伴侣永远无法查看）
          </Text>

          {memories.length === 0 ? (
            <Text style={styles.emptyText}>
              目前还没有记住任何偏好，多和麦麦聊聊习惯后会展示在这里
            </Text>
          ) : (
            <View style={styles.memoryList}>
              {memories.map((item) => (
                <View key={item.id} style={styles.memoryRow}>
                  <View style={styles.memoryCopy}>
                    <Text style={styles.memoryCategory}>
                      {CATEGORY_LABELS[item.category] ?? '沟通偏好'}
                    </Text>
                    <Text style={styles.memorySummary}>{item.summary}</Text>
                  </View>
                  {transport.deleteMemory ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`删除记忆 ${item.summary}`}
                      disabled={mutating}
                      onPress={() => void handleDeleteMemory(item.id)}
                      style={styles.deleteButton}
                    >
                      <Text style={styles.deleteText}>删除</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.x3,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    paddingVertical: spacing.x2,
  },
  loadingText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  guardianControlCard: {
    padding: spacing.x4,
    borderRadius: 20,
    backgroundColor: colors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  controlCopy: {
    flex: 1,
    gap: 3,
  },
  controlStateLine: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
  privacyBoundaryCard: {
    padding: spacing.x4,
    borderRadius: 20,
    backgroundColor: 'rgba(26, 22, 19, 0.72)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    gap: spacing.x3,
  },
  boundaryHeader: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  boundaryGroup: {
    gap: 5,
  },
  boundaryGroupTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  boundaryGroupTitleAccent: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  boundaryBullet: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  unifiedCard: {
    padding: spacing.x4,
    borderRadius: 20,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    gap: spacing.x4,
  },
  sectionBlock: {
    gap: spacing.x2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  cardHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  consentToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(25, 21, 18, 0.7)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  consentToggleOn: {
    backgroundColor: 'rgba(134, 190, 169, 0.18)',
    borderColor: 'rgba(134, 190, 169, 0.45)',
  },
  toggleDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.inkSoft,
  },
  toggleDotOn: {
    backgroundColor: colors.mintDark,
  },
  toggleText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  toggleTextOn: {
    color: colors.mintDark,
  },
  clearAllText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    paddingTop: 2,
  },
  memoryList: {
    gap: spacing.x2,
    paddingTop: 4,
  },
  memoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
    padding: spacing.x3,
    borderRadius: 14,
    backgroundColor: 'rgba(24, 20, 17, 0.56)',
    borderWidth: 1,
    borderColor: colors.line,
  },
  memoryCopy: {
    flex: 1,
    gap: 2,
  },
  memoryCategory: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  memorySummary: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
  },
  deleteButton: {
    paddingHorizontal: spacing.x2,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(224, 122, 122, 0.14)',
  },
  deleteText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
});
