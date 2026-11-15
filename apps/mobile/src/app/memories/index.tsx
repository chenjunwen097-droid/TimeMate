import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader, Screen } from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const kindLabels = {
  status: '状态卡片',
  capsule: '情感胶囊',
  message: '聊天收藏',
};

export default function CommonMemoriesScreen() {
  const { commonMemories, removeMemory, currentStatusCard, partnerStatusCard } = usePrototype();

  return (
    <Screen>
      <PageHeader
        title="共同回忆"
        subtitle="只收录你们明确共享过的东西"
        right={
          <View style={styles.sharedBadge}>
            <Ionicons name="people-outline" size={15} color={colors.lavenderDark} />
            <Text style={styles.sharedBadgeText}>双方可见</Text>
          </View>
        }
      />

      <View style={styles.activeRow}>
        {[partnerStatusCard, currentStatusCard].map((card) => (
          <View key={card.id} style={styles.activeCard}>
            <View style={styles.activeTop}>
              <Text style={styles.activeOwner}>{card.ownerName}</Text>
              <Text style={styles.activeTime}>{card.expiresAt}</Text>
            </View>
            <Text numberOfLines={2} style={styles.activeNote}>{card.note}</Text>
          </View>
        ))}
      </View>

      <View style={styles.timelineHeader}>
        <Text style={styles.timelineTitle}>一起留下的事</Text>
        <Text style={styles.timelineHint}>任一方都可以移除</Text>
      </View>

      <View style={styles.timeline}>
        {commonMemories.map((entry, index) => (
          <View key={entry.id} style={styles.memoryRow}>
            <View style={styles.rail}>
              <View style={[styles.memoryIcon, { backgroundColor: entry.tint }]}>
                <Ionicons
                  name={entry.icon as keyof typeof Ionicons.glyphMap}
                  size={18}
                  color={colors.lavenderDark}
                />
              </View>
              {index < commonMemories.length - 1 ? <View style={styles.line} /> : null}
            </View>
            <View style={styles.memoryCopy}>
              <View style={styles.memoryMeta}>
                <Text style={styles.memoryKind}>{kindLabels[entry.kind]}</Text>
                <Text style={styles.memoryDate}>{entry.date}</Text>
              </View>
              <Text style={styles.memoryTitle}>{entry.title}</Text>
              <Text style={styles.memoryBody}>{entry.body}</Text>
              <View style={styles.memoryFooter}>
                <Text style={styles.memoryOwner}>来自 {entry.ownerName}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`移除${entry.title}`}
                  onPress={() => removeMemory(entry.id)}
                  style={styles.removeButton}
                >
                  <Ionicons name="trash-outline" size={15} color={colors.inkSoft} />
                  <Text style={styles.removeText}>移除回忆</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ))}
      </View>

      {commonMemories.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="images-outline" size={30} color={colors.lavenderDark} />
          <Text style={styles.emptyTitle}>还没有共同回忆</Text>
          <Text style={styles.emptyBody}>发布一张状态卡片，或给 TA 发送一枚情感胶囊。</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sharedBadge: {
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: spacing.x2,
    backgroundColor: colors.lavenderPale,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  sharedBadgeText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 9,
    fontWeight: '600',
  },
  activeRow: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  activeCard: {
    flex: 1,
    minHeight: 104,
    borderRadius: 20,
    padding: spacing.x3,
    backgroundColor: 'rgba(255,255,255,0.67)',
    gap: spacing.x2,
  },
  activeTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.x1,
  },
  activeOwner: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  activeTime: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  activeNote: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  timelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  timelineTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
  },
  timelineHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  timeline: {
    gap: 0,
  },
  memoryRow: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  rail: {
    width: 42,
    alignItems: 'center',
  },
  memoryIcon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    width: 1,
    flex: 1,
    minHeight: 28,
    backgroundColor: 'rgba(94,94,153,0.16)',
  },
  memoryCopy: {
    flex: 1,
    paddingBottom: spacing.x5,
    gap: spacing.x1,
  },
  memoryMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  memoryKind: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  memoryDate: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  memoryTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
  },
  memoryBody: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
    padding: spacing.x3,
    borderRadius: radius.medium,
    backgroundColor: 'rgba(255,255,255,0.64)',
  },
  memoryFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.x1,
  },
  memoryOwner: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  removeButton: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  removeText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  empty: {
    alignItems: 'center',
    gap: spacing.x2,
    paddingVertical: spacing.x8,
  },
  emptyTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
  },
  emptyBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    textAlign: 'center',
  },
});
