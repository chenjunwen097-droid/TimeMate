import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useThemeMode, useThemeTokens } from '../../theme';
import { detailTheme } from '../../theme/detailTheme';
import { PortraitImage } from '../PortraitImage';
import { GlassSurface } from '../GlassSurface';
import { Screen } from '../Screen';

interface HeadingProps {
  title: string;
  subtitle?: string;
  art?: 'couple' | 'mamai';
}

export function IdentityHeading({ title, subtitle, art }: HeadingProps) {
  const mode = useThemeMode();
  const detail = detailTheme(mode);
  const { width, fontScale } = useWindowDimensions();

  return (
    <View style={[styles.heading, fontScale > 1.35 && styles.stacked]}>
      <View style={fontScale > 1.35 ? styles.fullCopy : styles.copy}>
        <Text accessibilityRole="header" style={detail.pageTitle}>{title}</Text>
        {subtitle ? <Text style={detail.description}>{subtitle}</Text> : null}
      </View>
      {art ? (
        <PortraitImage
          amber={mode === 'dark' && art === 'mamai'}
          accessible={false}
          resizeMode="contain"
          source={art === 'couple'
            ? detail.coupleArt
            : require('../../../assets/images/mamai-avatar.png')}
          style={[
            art === 'couple' ? styles.couple : styles.mamai,
            width < 345 && styles.smallArt,
          ]}
        />
      ) : null}
    </View>
  );
}

export function SettingsTitle({ title, icon: Icon, danger }: {
  title: string;
  icon: LucideIcon;
  danger?: boolean;
}) {
  const detail = detailTheme(useThemeMode());
  const tokens = useThemeTokens();
  const text = (
    <Text
      accessibilityRole="header"
      style={[
        detail.sectionTitle,
        { color: danger ? tokens.danger : tokens.textPrimary },
      ]}
    >
      {title}
    </Text>
  );
  return (
    <View style={styles.sectionHeading}>
      <Icon size={20} strokeWidth={1.8} color={danger ? tokens.danger : tokens.textAccent} />
      {text}
    </View>
  );
}

export function AuthForm({ children, footer, ...heading }: HeadingProps & {
  children: ReactNode;
  footer: ReactNode;
}) {
  const detail = detailTheme(useThemeMode());
  return (
    <Screen safeAreaBottom>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <IdentityHeading {...heading} />
        <GlassSurface
          level="L2"
          fillGradient={heading.art === 'mamai' ? detail.warm : detail.blush}
          style={styles.form}
          contentStyle={styles.card}
        >
          {children}
        </GlassSurface>
        {footer}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 16, width: '100%', maxWidth: 520, alignSelf: 'center',
    paddingVertical: 32,
  },
  form: { marginTop: 20, marginBottom: 12 },
  card: { padding: 20, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
  copy: { flex: 1, gap: 5 },
  stacked: { flexDirection: 'column-reverse', alignItems: 'flex-start' },
  fullCopy: { alignSelf: 'stretch', gap: 5 },
  smallArt: { width: 52, height: 52 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  couple: { width: '26%', maxWidth: 106, height: 76 },
  mamai: { width: 60, height: 60 },
});
