import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/AppChrome';
import { notifications } from '@/prototype/fixtures';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function MessagesScreen() {
  return (
    <Screen>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>消息</Text>
          <Text style={styles.subtitle}>来自麦麦、关系和 TA 的新动态</Text>
        </View>
        <View style={styles.headerIcon}>
          <Ionicons name="notifications-outline" size={21} color={colors.ink} />
        </View>
      </View>

      <View style={styles.list}>
        {notifications.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() =>
              router.push(item.kind === 'partner' ? '/conversation' : '/mamai')
            }
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <View style={[styles.itemIcon, { backgroundColor: item.tint }]}>
              <Ionicons
                name={item.icon as keyof typeof Ionicons.glyphMap}
                size={21}
                color={colors.lavenderDark}
              />
            </View>
            <View style={styles.itemCopy}>
              <View style={styles.itemTitleRow}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.itemTime}>{item.time}</Text>
              </View>
              <Text style={styles.itemBody}>{item.body}</Text>
              <Text style={styles.destination}>
                {item.kind === 'partner' ? '打开双人对话' : '打开麦麦聊天'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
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
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    marginTop: 2,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: spacing.x3,
  },
  item: {
    minHeight: 104,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x4,
    backgroundColor: 'rgba(255,255,255,0.66)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.82)',
  },
  itemIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemCopy: {
    flex: 1,
    gap: 3,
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
    fontSize: 10,
    lineHeight: 16,
  },
  itemBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  destination: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 9,
    fontWeight: '600',
    marginTop: 2,
  },
  pressed: {
    opacity: 0.74,
  },
});
