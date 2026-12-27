import { Image, StyleSheet, Text } from 'react-native';
import { useThemeMode, useThemeTokens } from '../theme';
import { pearl } from '../theme/pearl';
import { PrimaryButton, SecondaryButton } from './Buttons';
import { DialogActions, DialogFrame } from './DialogFrame';

interface AccessCardProps {
  title: string | null;
  message: string | null;
  primaryLabel: string;
  dismissLabel: string;
  onConfirm: () => void;
  onDismiss: () => void;
}

/** Shared presentation only. The callers own access decisions and navigation. */
export function AccessCard({ title, message, primaryLabel, dismissLabel, onConfirm, onDismiss }: AccessCardProps) {
  const light = useThemeMode() === 'light';
  const tokens = useThemeTokens();
  return (
    <DialogFrame>
      {light && (
        <Image
          accessible={false}
          source={require('../../assets/home/hero-scene-light.png')}
          style={styles.art}
          resizeMode="contain"
        />
      )}
      <Text
        accessibilityRole="header"
        style={light ? [pearl.sectionTitle, styles.center] : [styles.title, { color: tokens.textPrimary }]}
      >
        {title}
      </Text>
      <Text style={[styles.message, { color: tokens.textSecondary }, light && styles.center]}>
        {message}
      </Text>
      <DialogActions>
        <SecondaryButton label={dismissLabel} onPress={onDismiss} />
        <PrimaryButton label={primaryLabel} onPress={onConfirm} />
      </DialogActions>
    </DialogFrame>
  );
}

const styles = StyleSheet.create({
  art: { width: 126, height: 92, alignSelf: 'center' },
  title: { fontSize: 18, fontWeight: '700' },
  message: { fontSize: 14, lineHeight: 20 },
  center: { textAlign: 'center' },
});
