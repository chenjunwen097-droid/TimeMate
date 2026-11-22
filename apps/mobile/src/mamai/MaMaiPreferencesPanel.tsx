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
        const [memRes, consentRes] = await Promise.all([
          transport.listMemories
            ? transport.listMemories()
            : Promise.resolve({ items: [] }),
          transport.getMonitoringConsent
            ? transport.getMonitoringConsent()
            : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setMemories(memRes.items);
        setConsent(consentRes);
      } catch {
        if (!cancelled) {
          setError('暂时没能加载麦麦偏好与守护设置，请稍后重试。');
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

  const handleToggleConsent = async () => {
    if (!transport.setMonitoringConsent || !consent || mutating) return;
    setMutating(true);
    setError(null);
    try {
      const updated = await transport.setMonitoringConsent(!consent.own_consent);
      setConsent(updated);
    } catch {
      setError('沟通守护开关暂时没有保存成功，请稍后再试。');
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
      setError('暂时没能删除这条记忆，请稍后重试。');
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
      setError('暂时没能清空记忆，请稍后重试。');
    } finally {
      setMutating(false);
    }
  };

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
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.titleRow}>
              <Ionicons
                name="shield-checkmark-outline"
                size={17}
                color={colors.lavenderDark}
              />
              <Text style={styles.cardTitle}>麦麦沟通守护</Text>
            </View>
            {consent ? (
              <View
                style={[
                  styles.statusBadge,
                  consent.monitoring_active && styles.statusBadgeActive,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    consent.monitoring_active && styles.statusBadgeTextActive,
                  ]}
                >
                  {consent.monitoring_active ? '已生效' : '未生效'}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.cardBody}>
            {consent?.status_message ??
              '需伴侣双方分别开启后，才从开启时刻起分析后续授权对话；从不回溯历史，也不对私人吐槽生效。'}
          </Text>
          {consent && transport.setMonitoringConsent ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                consent.own_consent ? '暂停沟通守护' : '开启沟通守护'
              }
              disabled={mutating}
              onPress={() => void handleToggleConsent()}
              style={[
                styles.consentButton,
                consent.own_consent && styles.consentButtonActive,
              ]}
            >
              <Text
                style={[
                  styles.consentButtonText,
                  consent.own_consent && styles.consentButtonTextActive,
                ]}
              >
                {consent.own_consent ? '暂停沟通守护' : '开启沟通守护'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <Ionicons
              name="sparkles-outline"
              size={17}
              color={colors.lavenderDark}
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
          仅对你自己可见（默认保留 60 天，伴侣永远无法查看），随时可删。
        </Text>

        {memories.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              目前还没有记住任何偏好。你和麦麦多聊聊沟通习惯后，这里会清晰展示每一条。
            </Text>
          </View>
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
  card: {
    padding: spacing.x4,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    gap: spacing.x2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  cardBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  cardHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  statusBadge: {
    paddingHorizontal: spacing.x2,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: colors.surfaceRaised,
  },
  statusBadgeActive: {
    backgroundColor: 'rgba(134, 190, 169, 0.18)',
  },
  statusBadgeText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  statusBadgeTextActive: {
    color: colors.mintDark,
  },
  consentButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.x3,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.amber,
  },
  consentButtonActive: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
  },
  consentButtonText: {
    color: colors.amberOn,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  consentButtonTextActive: {
    color: colors.amberBright,
  },
  clearAllText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyBox: {
    padding: spacing.x3,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
  },
  emptyText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  memoryList: {
    gap: spacing.x2,
  },
  memoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
    padding: spacing.x3,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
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
});
