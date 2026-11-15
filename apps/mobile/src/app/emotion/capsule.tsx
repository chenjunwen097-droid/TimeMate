import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PageHeader, PrimaryButton, Screen, sharedStyles } from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const prompts = ['表达感谢', '传递想念', '化解误会', '表达爱意'];

export default function CapsuleScreen() {
  const [mode, setMode] = useState<'text' | 'voice'>('text');
  const { capsuleInput, setCapsuleInput } = usePrototype();

  return (
    <Screen>
      <PageHeader title="AI 情感胶囊" subtitle="说出心意，我帮你整理得更清楚" />

      <View style={styles.segmented}>
        {(['text', 'voice'] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === value }}
            onPress={() => setMode(value)}
            style={[styles.segment, mode === value && styles.segmentActive]}
          >
            <Ionicons
              name={value === 'text' ? 'text-outline' : 'mic-outline'}
              size={17}
              color={mode === value ? colors.white : colors.inkSoft}
            />
            <Text style={[styles.segmentText, mode === value && styles.segmentTextActive]}>
              {value === 'text' ? '写下来' : '说出来'}
            </Text>
          </Pressable>
        ))}
      </View>

      {mode === 'voice' ? (
        <View style={styles.voiceCard}>
          <View style={styles.waveform}>
            {[18, 28, 42, 25, 53, 34, 48, 30, 20, 38, 51, 28, 18, 33, 24].map((height, index) => (
              <View key={`${height}-${index}`} style={[styles.waveBar, { height }]} />
            ))}
          </View>
          <Text style={styles.voiceTime}>00:12</Text>
          <Pressable accessibilityLabel="停止录音" style={styles.recordButton}>
            <Ionicons name="stop" size={24} color={colors.white} />
          </Pressable>
          <Text style={styles.voiceHint}>正在听你说，停顿也没关系</Text>
        </View>
      ) : (
        <TextInput
          accessibilityLabel="情感胶囊输入"
          multiline
          value={capsuleInput}
          onChangeText={setCapsuleInput}
          placeholder="此刻最想让 TA 知道什么？"
          placeholderTextColor="rgba(102,99,126,0.54)"
          style={[sharedStyles.input, styles.input]}
        />
      )}

      <View style={styles.templates}>
        <Text style={styles.templatesTitle}>想换个角度说</Text>
        <View style={styles.templateRow}>
          {prompts.map((prompt) => (
            <Pressable key={prompt} style={styles.template}>
              <Text style={styles.templateText}>{prompt}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <PrimaryButton
        label="整理成情感胶囊"
        icon="sparkles-outline"
        onPress={() => router.push('/emotion/capsule-result')}
      />
      <Text style={styles.disclaimer}>生成结果会先给你确认，不会直接发送。</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  segmented: {
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.62)',
    padding: 4,
    flexDirection: 'row',
  },
  segment: {
    flex: 1,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  segmentActive: {
    backgroundColor: colors.lavender,
  },
  segmentText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  segmentTextActive: {
    color: colors.white,
  },
  input: {
    minHeight: 170,
    textAlignVertical: 'top',
    paddingTop: spacing.x4,
  },
  voiceCard: {
    minHeight: 250,
    borderRadius: radius.large,
    backgroundColor: 'rgba(255,255,255,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  waveform: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.lavender,
  },
  voiceTime: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
  },
  recordButton: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#7779DA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  templates: {
    gap: spacing.x3,
  },
  templatesTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  templateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  template: {
    minHeight: 38,
    borderRadius: 999,
    paddingHorizontal: spacing.x3,
    backgroundColor: '#FFF0E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateText: {
    color: '#9D655F',
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  disclaimer: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
});
