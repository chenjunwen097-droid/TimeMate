import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader, PrimaryButton, Screen } from '@/components/AppChrome';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function StoryGameScreen() {
  const insets = useSafeAreaInsets();

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="剧情游戏" subtitle="一起走进故事，也看见彼此的选择" />
      <LinearGradient colors={['#F0E7FF', '#FFF0E8']} style={styles.stage}>
        <View style={styles.book}>
          <View style={styles.pageLeft} />
          <View style={styles.pageRight} />
          <View style={styles.bookmark} />
          <Ionicons name="sparkles" size={34} color="#9F73C7" />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title}>下一次，想和 TA 进入哪种故事？</Text>
          <Text style={styles.body}>共同做选择、解锁对话，把你们真实的偏好留在故事里。</Text>
        </View>
      </LinearGradient>
      <View style={styles.points}>
        {[
          ['git-branch-outline', '共同选择'],
          ['chatbubbles-outline', '关系对话'],
          ['bookmark-outline', '故事回忆'],
        ].map(([icon, label]) => (
          <View key={label} style={styles.point}>
            <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.lavenderDark} />
            <Text style={styles.pointText}>{label}</Text>
          </View>
        ))}
      </View>
      <PrimaryButton label="预约第一个故事" icon="notifications-outline" onPress={() => {}} />
      <Text style={styles.note}>剧情内容仍在准备中，首版先开放入口。</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x3,
  },
  stage: {
    flex: 1,
    minHeight: 200,
    maxHeight: 300,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.x4,
    gap: spacing.x4,
  },
  book: {
    width: 190,
    height: 155,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageLeft: {
    position: 'absolute',
    width: 92,
    height: 132,
    left: 4,
    borderTopLeftRadius: 22,
    borderBottomLeftRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.72)',
    transform: [{ rotate: '-6deg' }],
  },
  pageRight: {
    position: 'absolute',
    width: 92,
    height: 132,
    right: 4,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.62)',
    transform: [{ rotate: '6deg' }],
  },
  bookmark: {
    position: 'absolute',
    width: 18,
    height: 44,
    top: -12,
    right: 45,
    borderRadius: 6,
    backgroundColor: '#D98B9D',
  },
  copy: {
    alignItems: 'center',
    gap: spacing.x2,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  body: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    textAlign: 'center',
  },
  points: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  point: {
    flex: 1,
    minHeight: 82,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.64)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  pointText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  note: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
});
