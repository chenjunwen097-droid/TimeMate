import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { createPrivateVentTransport } from '@/api/privateVent';
import { useAuth } from '@/auth/AuthContext';
import { PrivateVentScreen } from '@/privateVent/PrivateVentScreen';
import { usePrototype } from '@/prototype/PrototypeContext';
import { fonts, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export { PrivateVentScreen } from '@/privateVent/PrivateVentScreen';

export default function PrivateVentRoute() {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const { request, user } = useAuth();
  const { voiceReflection, setVoiceReflection } = usePrototype();
  const transport = useMemo(() => createPrivateVentTransport(request), [request]);

  if (!user) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={themeColors.amberAccentText} />
        <Text style={styles.loadingText}>正在打开你的私密空间…</Text>
      </View>
    );
  }

  return (
    <PrivateVentScreen
      transport={transport}
      initialReflection={voiceReflection}
      onClearInitialReflection={() => setVoiceReflection(null)}
    />
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x3,
      backgroundColor: colors.desk,
    },
    loadingText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
    },
  });
