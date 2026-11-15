import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Pill, Screen } from '@/components/AppChrome';
import { notifications } from '@/prototype/fixtures';
import { colors, fonts, spacing, typeScale } from '@/theme';

type Filter = 'all' | 'system' | 'partner';

export default function MessagesScreen() {
  const [filter, setFilter] = useState<Filter>('all');
  const visible = notifications.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'partner') return item.kind === 'partner';
    return item.kind !== 'partner';
  });

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title}>消息</Text>
        <Pressable accessibilityLabel="消息设置" style={styles.iconButton}>
          <Ionicons name="options-outline" size={21} color={colors.ink} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        <Pill label="全部" selected={filter === 'all'} onPress={() => setFilter('all')} />
        <Pill label="系统" selected={filter === 'system'} onPress={() => setFilter('system')} />
        <Pill label="TA 的互动" selected={filter === 'partner'} onPress={() => setFilter('partner')} />
      </ScrollView>

      <View style={styles.list}>
        {visible.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() => router.push(item.kind === 'partner' ? '/conversation' : '/explore')}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <View style={[styles.itemIcon, { backgroundColor: item.tint }]}>
              <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={21} color={colors.lavenderDark} />
            </View>
            <View style={styles.itemCopy}>
              <View style={styles.itemTitleRow}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.itemTime}>{item.time}</Text>
              </View>
              <Text style={styles.itemBody}>{item.body}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingTop: spacing.x5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.display,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: {
    gap: spacing.x2,
    paddingVertical: spacing.x1,
  },
  list: {
    gap: spacing.x2,
  },
  item: {
    flexDirection: 'row',
    gap: spacing.x3,
    padding: spacing.x4,
    backgroundColor: 'rgba(255,255,255,0.62)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.8)',
  },
  itemIcon: {
    width: 46,
    height: 46,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemCopy: {
    flex: 1,
    gap: spacing.x1,
  },
  itemTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  itemTitle: {
    flex: 1,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  itemTime: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  itemBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.74,
  },
});
