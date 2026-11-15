import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { PageHeader, PrimaryButton, Screen, SecondaryButton, sharedStyles } from '@/components/AppChrome';
import { CapsuleArtifact } from '@/components/Illustrations';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function CapsuleResultScreen() {
  const { capsuleResult, setCapsuleResult, capsuleSent, sendCapsule } = usePrototype();
  const [copied, setCopied] = useState(false);

  return (
    <Screen>
      <PageHeader title="情感胶囊" subtitle="读一遍，再决定它是不是你的语气" />
      <CapsuleArtifact />
      <Text style={styles.resultTitle}>你的情感胶囊已经准备好</Text>
      <TextInput
        accessibilityLabel="情感胶囊结果"
        multiline
        value={capsuleResult}
        onChangeText={setCapsuleResult}
        style={[sharedStyles.input, styles.resultInput]}
      />
      <Text style={styles.hint}>你可以继续修改，发送前不会让 TA 看到。</Text>
      <View style={styles.actions}>
        <SecondaryButton
          label={copied ? '已复制' : '复制内容'}
          icon="copy-outline"
          onPress={() => setCopied(true)}
        />
        <PrimaryButton
          label={capsuleSent ? '已发送' : '发送给 TA'}
          icon="paper-plane-outline"
          onPress={sendCapsule}
        />
      </View>
      <View style={styles.swipeHint}>
        <Ionicons name="refresh-outline" size={16} color={colors.inkSoft} />
        <Text style={styles.swipeText}>想换个表达，可以返回重新生成</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  resultTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  resultInput: {
    minHeight: 190,
    textAlignVertical: 'top',
    backgroundColor: 'rgba(255,252,249,0.86)',
    fontSize: 16,
    lineHeight: 26,
  },
  hint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  swipeHint: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.x1,
  },
  swipeText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
});
