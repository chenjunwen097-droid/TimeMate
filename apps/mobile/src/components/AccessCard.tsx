import { Image, StyleSheet, Text } from 'react-native';
import { useThemeMode, useThemeTokens } from '../theme';
import { detailTheme } from '../theme/detailTheme';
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
  const mode = useThemeMode();
  const detail = detailTheme(mode);
  const tokens = useThemeTokens();
  return (
    <DialogFrame>
      <Image accessible={false} source={detail.coupleArt} style={styles.art} resizeMode="contain" />
      <Text
        accessibilityRole="header"
        style={[detail.sectionTitle, styles.center]}
      >
        {title}
      </Text>
      <Text style={[styles.message, { color: tokens.textSecondary }, styles.center]}>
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
  message: { fontSize: 14, lineHeight: 20 },
  center: { textAlign: 'center' },
});
