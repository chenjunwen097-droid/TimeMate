import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton, Screen, SectionTitle } from '@/components/AppChrome';
import { RelationshipOrbs } from '@/components/Illustrations';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const quickEntries = [
  {
    title: '情绪卡片',
    subtitle: '把此刻做成一张卡片',
    icon: 'albums-outline' as const,
    tint: '#FFE4DA',
    route: '/emotion/card' as const,
  },
  {
    title: 'AI 情感胶囊',
    subtitle: '把没说完的话整理好',
    icon: 'sparkles-outline' as const,
    tint: '#E6E4FF',
    route: '/emotion/capsule' as const,
  },
  {
    title: '情绪日记',
    subtitle: '只写给自己的今天',
    icon: 'book-outline' as const,
    tint: '#DFF1E9',
    route: '/emotion/diary' as const,
  },
  {
    title: '关系沙盘',
    subtitle: '一起想象未来的小空间',
    icon: 'leaf-outline' as const,
    tint: '#EEEAFF',
    route: '/relationship/sandbox' as const,
  },
];

export default function HomeScreen() {
  const { messages } = usePrototype();
  const lastMessage = messages[messages.length - 1];

  return (
    <Screen>
      <View style={styles.brandRow}>
        <View style={styles.brand}>
          <LinearGradient colors={['#8796F2', '#686FD4']} style={styles.brandMark}>
            <Ionicons name="heart" size={17} color={colors.white} />
          </LinearGradient>
          <View>
            <Text style={styles.brandName}>TimeMate</Text>
            <Text style={styles.brandLine}>在意彼此，也照顾自己</Text>
          </View>
        </View>
        <Pressable accessibilityLabel="通知" style={styles.bell}>
          <Ionicons name="notifications-outline" size={21} color={colors.ink} />
          <View style={styles.bellDot} />
        </Pressable>
      </View>

      <View style={styles.hero}>
        <LinearGradient
          colors={['rgba(255,255,255,0.86)', 'rgba(235,234,255,0.9)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroHalo} />
        <View style={styles.heroCopy}>
          <Text style={styles.greeting}>晚上好，晚间风很轻。</Text>
          <Text style={styles.heroTitle}>今天过得怎么样？</Text>
          <Text style={styles.heroBody}>先写下你真正想说的，再决定要不要让 TA 听见。</Text>
          <PrimaryButton
            compact
            icon="create-outline"
            label="写下此刻心情"
            onPress={() => router.push('/emotion/card')}
          />
        </View>
        <View style={styles.heroArt}>
          <RelationshipOrbs compact />
        </View>
      </View>

      <View style={styles.miniConnection}>
        <View style={styles.avatar}>
          <Text style={styles.avatarLetter}>屿</Text>
        </View>
        <View style={styles.connectionCopy}>
          <Text style={styles.connectionTitle}>林屿 · 将在 21:30 前回复</Text>
          <Text numberOfLines={1} style={styles.connectionBody}>
            {lastMessage.text}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="打开对话"
          onPress={() => router.push('/conversation')}
          style={styles.connectionButton}
        >
          <Ionicons name="arrow-forward" size={18} color={colors.lavenderDark} />
        </Pressable>
      </View>

      <View style={styles.section}>
        <SectionTitle title="现在就做" hint="轻轻开始就好" />
        <View style={styles.quickGrid}>
          {quickEntries.map((entry, index) => (
            <Pressable
              key={entry.title}
              accessibilityRole="button"
              onPress={() => router.push(entry.route)}
              style={({ pressed }) => [
                styles.quickTile,
                index === 1 && styles.quickTileLifted,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.quickIcon, { backgroundColor: entry.tint }]}>
                <Ionicons name={entry.icon} size={22} color={colors.lavenderDark} />
              </View>
              <View style={styles.quickCopy}>
                <Text style={styles.quickTitle}>{entry.title}</Text>
                <Text style={styles.quickSubtitle}>{entry.subtitle}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>

      <LinearGradient colors={['#FFF2EA', '#F1ECFF']} style={styles.note}>
        <View style={styles.noteIcon}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color="#A96167" />
        </View>
        <View style={styles.noteCopy}>
          <Text style={styles.noteTitle}>今晚的小提示</Text>
          <Text style={styles.noteBody}>先说出感受，比猜对方为什么这样做更容易靠近。</Text>
        </View>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.x2,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-5deg' }],
  },
  brandName: {
    color: colors.lavenderDark,
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 21,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  brandLine: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
  },
  bell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.66)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 11,
    right: 11,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F08386',
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  hero: {
    minHeight: 295,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    padding: spacing.x6,
  },
  heroHalo: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: 'rgba(195,204,255,0.35)',
    right: -70,
    top: -60,
  },
  heroCopy: {
    width: '70%',
    zIndex: 2,
    gap: spacing.x3,
  },
  greeting: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  heroTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 27,
    lineHeight: 35,
    fontWeight: '700',
  },
  heroBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
    marginBottom: spacing.x3,
  },
  heroArt: {
    position: 'absolute',
    right: -12,
    bottom: 10,
  },
  miniConnection: {
    minHeight: 76,
    borderRadius: radius.large,
    backgroundColor: 'rgba(255,255,255,0.7)',
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.x3,
    gap: spacing.x3,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.peach,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: '#704746',
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  connectionCopy: {
    flex: 1,
    gap: 2,
  },
  connectionTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  connectionBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  connectionButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lavenderPale,
  },
  section: {
    gap: spacing.x3,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x3,
  },
  quickTile: {
    width: '48%',
    minHeight: 116,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.82)',
    padding: spacing.x4,
    justifyContent: 'space-between',
  },
  quickTileLifted: {
    backgroundColor: 'rgba(244,241,255,0.86)',
    transform: [{ translateY: 3 }],
  },
  quickIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCopy: {
    gap: 3,
  },
  quickTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
  },
  quickSubtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  note: {
    borderRadius: 24,
    padding: spacing.x4,
    flexDirection: 'row',
    gap: spacing.x3,
    alignItems: 'center',
  },
  noteIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteCopy: {
    flex: 1,
    gap: 2,
  },
  noteTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  noteBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.985 }],
  },
});
