import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader, PrimaryButton, Screen, sharedStyles } from '@/components/AppChrome';
import { SunsetScene } from '@/components/Illustrations';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

export default function DiaryScreen() {
  const { diaryText, setDiaryText, diarySaved, saveDiary } = usePrototype();
  const insets = useSafeAreaInsets();
  const days = ['21', '22', '23', '24', '25', '26', '27'];

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="日记" subtitle="只属于你的安静角落" />
      <View style={styles.privateTools}>
        <Pressable accessibilityRole="button" onPress={() => router.push('/emotion/tags')} style={styles.privateTool}>
          <Ionicons name="pricetags-outline" size={17} color={colors.lavenderDark} />
          <Text style={styles.privateToolText}>情绪标签</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.push('/emotion/assets')} style={styles.privateTool}>
          <Ionicons name="images-outline" size={17} color={colors.lavenderDark} />
          <Text style={styles.privateToolText}>我的素材</Text>
        </Pressable>
      </View>
      <View style={styles.calendar}>
        <Text style={styles.month}>九月</Text>
        <View style={styles.days}>
          {days.map((day) => (
            <View key={day} style={[styles.day, day === '26' && styles.dayActive]}>
              <Text style={[styles.dayText, day === '26' && styles.dayTextActive]}>{day}</Text>
              {day === '24' || day === '26' ? <View style={styles.dayDot} /> : null}
            </View>
          ))}
        </View>
      </View>

      <View style={styles.entry}>
        <View style={styles.entryHeader}>
          <Text style={styles.entryTitle}>今天的心情</Text>
          <View style={styles.feeling}>
            <Ionicons name="heart-outline" size={14} color="#9D655F" />
            <Text style={styles.feelingText}>想念</Text>
          </View>
        </View>
        <TextInput
          accessibilityLabel="日记正文"
          multiline
          value={diaryText}
          onChangeText={setDiaryText}
          style={[sharedStyles.input, styles.textArea]}
        />
        <View style={styles.photo}>
          <SunsetScene />
          <View style={styles.photoTag}>
            <Text style={styles.photoTagText}>今天的晚霞</Text>
          </View>
        </View>
      </View>

      {diarySaved ? (
        <View style={styles.saved}>
          <Ionicons name="checkmark" size={17} color={colors.mintDark} />
          <Text style={styles.savedText}>已收进你的日记</Text>
        </View>
      ) : null}
      <PrimaryButton label={diarySaved ? '已保存' : '写进今天'} icon="book-outline" onPress={saveDiary} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x2,
  },
  privateTools: {
    flexDirection: 'row',
    gap: spacing.x2,
  },
  privateTool: {
    minHeight: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.7)',
    paddingHorizontal: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  privateToolText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  calendar: {
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.66)',
    padding: spacing.x3,
    gap: spacing.x2,
  },
  month: {
    color: colors.ink,
    fontFamily: fonts.body,
    ...typeScale.small,
    fontWeight: '700',
  },
  days: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    width: 34,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  dayActive: {
    backgroundColor: colors.lavender,
  },
  dayText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
  },
  dayTextActive: {
    color: colors.white,
  },
  dayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E98B8B',
  },
  entry: {
    flex: 1,
    gap: spacing.x2,
    padding: spacing.x3,
    borderRadius: 24,
    backgroundColor: 'rgba(255,253,250,0.78)',
  },
  entryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  entryTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
  },
  feeling: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: colors.peachPale,
    paddingHorizontal: spacing.x3,
    minHeight: 32,
  },
  feelingText: {
    color: '#9D655F',
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  textArea: {
    flex: 1,
    minHeight: 68,
    maxHeight: 120,
    textAlignVertical: 'top',
  },
  photo: {
    height: 112,
    borderRadius: 18,
    overflow: 'hidden',
  },
  photoTag: {
    position: 'absolute',
    left: spacing.x3,
    bottom: spacing.x3,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.82)',
    paddingHorizontal: spacing.x3,
    paddingVertical: 6,
  },
  photoTagText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  saved: {
    minHeight: 36,
    borderRadius: radius.large,
    backgroundColor: 'rgba(223,244,235,0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  savedText: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
});
