import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { BackendHealth, checkBackendHealth } from '@/api/client';
import { useBackendHealth } from '@/api/useBackendHealth';
import { PrimaryButton, Screen, SectionTitle } from '@/components/AppChrome';
import { RelationshipOrbs } from '@/components/Illustrations';
import { emotions } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing } from '@/theme';

const quickEntries = [
  {
    title: '状态卡片',
    subtitle: '共享状态',
    icon: 'albums-outline' as const,
    tint: '#FFE4DA',
    route: '/emotion/card' as const,
  },
  {
    title: '情感胶囊',
    subtitle: '快速发送',
    icon: 'sparkles-outline' as const,
    tint: '#E6E4FF',
    route: '/emotion/capsule' as const,
  },
  {
    title: '日记',
    subtitle: '记录今日',
    icon: 'book-outline' as const,
    tint: '#DFF1E9',
    route: '/emotion/diary' as const,
  },
  {
    title: '关系沙盘',
    subtitle: '探索内心',
    icon: 'leaf-outline' as const,
    tint: '#EEEAFF',
    route: '/relationship/sandbox' as const,
  },
];

interface HomeScreenProps {
  checkHealth?: () => Promise<BackendHealth>;
}

const healthCopy = {
  loading: { label: '连接中', dot: '#A29EB7', text: colors.inkSoft, fill: 'rgba(255,255,255,0.7)' },
  healthy: { label: 'API 正常', dot: '#57A48B', text: colors.mintDark, fill: 'rgba(223,244,236,0.82)' },
  unavailable: { label: '服务不可用', dot: '#C45E72', text: colors.danger, fill: 'rgba(255,230,234,0.86)' },
} as const;

export default function HomeScreen({ checkHealth = checkBackendHealth }: HomeScreenProps) {
  const { currentStatusCard, partnerStatusCard } = usePrototype();
  const backendHealth = useBackendHealth(checkHealth);
  const { height } = useWindowDimensions();
  const compact = height < 760;
  const currentHealth = healthCopy[backendHealth.state];
  const myEmotion = emotions.find((emotion) => emotion.key === currentStatusCard.emotion) ?? emotions[0];
  const partnerEmotion =
    emotions.find((emotion) => emotion.key === partnerStatusCard.emotion) ?? emotions[0];

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.homeLayout, compact && styles.homeLayoutCompact]}
    >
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
        <View style={styles.brandActions}>
          {backendHealth.state === 'unavailable' ? (
            <Pressable
              accessibilityHint="点击重新检查后端服务"
              accessibilityLabel="服务不可用"
              accessibilityLiveRegion="polite"
              accessibilityRole="button"
              onPress={backendHealth.retry}
              style={[styles.healthChip, { backgroundColor: currentHealth.fill }]}
            >
              <View style={[styles.healthDot, { backgroundColor: currentHealth.dot }]} />
              <Text style={[styles.healthLabel, { color: currentHealth.text }]}>
                {currentHealth.label}
              </Text>
            </Pressable>
          ) : (
            <View
              accessibilityLabel={currentHealth.label}
              accessibilityLiveRegion="polite"
              style={[styles.healthChip, { backgroundColor: currentHealth.fill }]}
            >
              <View style={[styles.healthDot, { backgroundColor: currentHealth.dot }]} />
              <Text style={[styles.healthLabel, { color: currentHealth.text }]}>
                {currentHealth.label}
              </Text>
            </View>
          )}
          <Pressable
            accessibilityLabel="打开麦麦聊天"
            onPress={() => router.push('/mamai')}
            style={styles.bell}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={21} color={colors.ink} />
            <View style={styles.bellDot} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.hero, compact && styles.heroCompact]}>
        <LinearGradient
          colors={['rgba(255,255,255,0.86)', 'rgba(235,234,255,0.9)']}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroHalo} />
        <View style={styles.heroCopy}>
          <Text style={styles.heroTitle}>今天过得怎么样？</Text>
          <Text numberOfLines={2} style={styles.heroBody}>
            选一张照片和心情，分享你此刻的状态。
          </Text>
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

      <View style={styles.statusSection}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>你们的状态</Text>
          <Text style={styles.statusHint}>双方可见 · 48 小时后下线</Text>
        </View>
        <View style={styles.statusRow}>
          {[
            { card: partnerStatusCard, emotion: partnerEmotion },
            { card: currentStatusCard, emotion: myEmotion },
          ].map(({ card, emotion }) => (
            <Pressable
              key={card.id}
              accessibilityRole="button"
              onPress={() => router.push(card.ownerId === 'me' ? '/emotion/card' : '/memories')}
              style={({ pressed }) => [
                styles.statusCard,
                compact && styles.statusCardCompact,
                { backgroundColor: emotion.tint },
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.statusCardTop}>
                <View style={[styles.statusAvatar, { backgroundColor: emotion.color }]}>
                  <Text style={styles.statusAvatarText}>{card.ownerName.slice(0, 1)}</Text>
                </View>
                <View style={styles.statusOwner}>
                  <Text style={styles.statusOwnerName}>{card.ownerName}</Text>
                  <Text style={styles.statusExpiry}>{card.expiresAt}</Text>
                </View>
              </View>
              <View style={styles.statusMood}>
                <Ionicons
                  name={emotion.icon as keyof typeof Ionicons.glyphMap}
                  size={14}
                  color={emotion.color}
                />
                <Text style={[styles.statusMoodText, { color: emotion.color }]}>{emotion.label}</Text>
              </View>
              <Text numberOfLines={compact ? 1 : 2} style={styles.statusNote}>
                {card.note}
              </Text>
            </Pressable>
          ))}
        </View>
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
                compact && styles.quickTileCompact,
                index === 1 && styles.quickTileLifted,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.quickIcon, compact && styles.quickIconCompact, { backgroundColor: entry.tint }]}>
                <Ionicons name={entry.icon} size={compact ? 20 : 22} color={colors.lavenderDark} />
              </View>
              <View style={styles.quickCopy}>
                <Text style={styles.quickTitle}>{entry.title}</Text>
                <Text style={styles.quickSubtitle}>{entry.subtitle}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  homeLayout: {
    flex: 1,
    gap: 12,
    paddingBottom: 100,
  },
  homeLayoutCompact: {
    gap: 8,
    paddingBottom: 92,
  },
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
  brandActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  healthChip: {
    minHeight: 30,
    borderRadius: 15,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  healthDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  healthLabel: {
    fontFamily: fonts.body,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '700',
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
    minHeight: 184,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: spacing.x5,
    paddingVertical: spacing.x4,
  },
  heroCompact: {
    minHeight: 164,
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
    width: '72%',
    zIndex: 2,
    gap: spacing.x2,
  },
  heroTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  heroBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: spacing.x1,
  },
  heroArt: {
    position: 'absolute',
    right: -12,
    bottom: -1,
  },
  statusSection: {
    gap: spacing.x2,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  statusTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  statusHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  statusCard: {
    flex: 1,
    minHeight: 100,
    borderRadius: 20,
    padding: spacing.x2,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.75)',
  },
  statusCardCompact: {
    minHeight: 86,
  },
  statusCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  statusAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusAvatarText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  statusOwner: {
    flex: 1,
    gap: 1,
  },
  statusOwnerName: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  statusExpiry: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 9,
  },
  statusMood: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.65)',
    paddingHorizontal: spacing.x2,
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusMoodText: {
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  statusNote: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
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
    gap: spacing.x2,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  quickTile: {
    width: '48%',
    minHeight: 90,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.82)',
    padding: spacing.x2,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.x2,
  },
  quickTileCompact: {
    minHeight: 78,
  },
  quickTileLifted: {
    backgroundColor: 'rgba(244,241,255,0.86)',
    transform: [{ translateY: 3 }],
  },
  quickIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIconCompact: {
    width: 34,
    height: 34,
    borderRadius: 12,
  },
  quickCopy: {
    alignItems: 'center',
    gap: 3,
  },
  quickTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  quickSubtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
    textAlign: 'center',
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
