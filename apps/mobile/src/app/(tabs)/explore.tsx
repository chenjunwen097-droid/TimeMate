import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen, SectionTitle } from '@/components/AppChrome';
import { SandboxTree } from '@/components/Illustrations';
import { colors, fonts, spacing, typeScale } from '@/theme';

const exploreItems = [
  {
    title: '情绪标签',
    body: '快速标记今天最贴近你的词',
    icon: 'pricetags-outline' as const,
    route: '/emotion/tags' as const,
    tint: '#FFE6D7',
  },
  {
    title: '情绪素材',
    body: '照片、语音与文字都在这里',
    icon: 'images-outline' as const,
    route: '/emotion/assets' as const,
    tint: '#E3E7FF',
  },
  {
    title: '关系对话',
    body: '看见彼此，也保留自己的空间',
    icon: 'chatbubbles-outline' as const,
    route: '/conversation' as const,
    tint: '#DFF2E9',
  },
];

export default function ExploreScreen() {
  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title}>一起探索</Text>
        <Text style={styles.subtitle}>留下情绪，也留下你们共同的小世界。</Text>
      </View>

      <View style={styles.sandbox}>
        <SandboxTree />
        <View style={styles.sandboxCopy}>
          <Text style={styles.sandboxTitle}>你们的未来房间</Text>
          <Text style={styles.sandboxBody}>沙盘场景正在准备中，先一起想象想放进去的东西。</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/relationship/sandbox')}
            style={styles.sandboxButton}
          >
            <Text style={styles.sandboxButtonText}>看看沙盘</Text>
            <Ionicons name="arrow-forward" size={17} color={colors.lavenderDark} />
          </Pressable>
        </View>
      </View>

      <View style={styles.section}>
        <SectionTitle title="更多入口" />
        {exploreItems.map((item) => (
          <Pressable
            key={item.title}
            accessibilityRole="button"
            onPress={() => router.push(item.route)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <View style={[styles.itemIcon, { backgroundColor: item.tint }]}>
              <Ionicons name={item.icon} size={22} color={colors.lavenderDark} />
            </View>
            <View style={styles.itemCopy}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.itemBody}>{item.body}</Text>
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
    gap: spacing.x2,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.display,
  },
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
  },
  sandbox: {
    overflow: 'hidden',
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.66)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.86)',
  },
  sandboxCopy: {
    padding: spacing.x5,
    gap: spacing.x2,
  },
  sandboxTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
  },
  sandboxBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
  },
  sandboxButton: {
    marginTop: spacing.x2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    alignSelf: 'flex-start',
    minHeight: 44,
  },
  sandboxButtonText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    ...typeScale.subtitle,
  },
  section: {
    gap: spacing.x2,
  },
  item: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    paddingVertical: spacing.x2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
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
    gap: 2,
  },
  itemTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
  },
  itemBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.72,
  },
});
