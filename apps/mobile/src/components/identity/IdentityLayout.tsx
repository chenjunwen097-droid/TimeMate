import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react-native';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useThemeMode, useThemeTokens } from '../../theme';
import { pearl } from '../../theme/pearl';
import { GlassSurface } from '../GlassSurface';
import { Screen } from '../Screen';

interface HeadingProps {
  title: string;
  subtitle?: string;
  art?: 'couple' | 'mamai';
}

export function IdentityHeading({ title, subtitle, art, auth }: HeadingProps & { auth?: boolean }) {
  const light = useThemeMode() === 'light';
  const tokens = useThemeTokens();
  const { width, fontScale } = useWindowDimensions();
  if (!light) {
    return (
      <>
        <Text style={[auth ? styles.authTitle : styles.title, { color: tokens.textPrimary }]}>{title}</Text>
        {subtitle ? (
          <Text style={[auth ? styles.authSubtitle : styles.subtitle, { color: tokens.textSecondary }]}>
            {subtitle}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <View style={[styles.heading, fontScale > 1.35 && styles.stacked]}>
      <View style={fontScale > 1.35 ? styles.fullCopy : styles.copy}>
        <Text accessibilityRole="header" style={pearl.pageTitle}>{title}</Text>
        {subtitle ? <Text style={pearl.description}>{subtitle}</Text> : null}
      </View>
      {art ? (
        <Image
          accessible={false}
          resizeMode="contain"
          source={art === 'couple'
            ? require('../../../assets/home/hero-scene-light.png')
            : require('../../../assets/images/mamai-avatar.png')}
          style={[art === 'couple' ? styles.couple : styles.mamai, width < 345 && styles.smallArt]}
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
  const light = useThemeMode() === 'light';
  const tokens = useThemeTokens();
  const text = (
    <Text
      accessibilityRole="header"
      style={[
        light ? pearl.sectionTitle : styles.darkSectionTitle,
        { color: danger ? tokens.danger : tokens.textPrimary },
      ]}
    >
      {title}
    </Text>
  );
  if (!light) return text;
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
  const light = useThemeMode() === 'light';
  return (
    <Screen safeAreaBottom>
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.scroll, light && styles.lightScroll]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={!light}
      >
        <IdentityHeading {...heading} auth />
        <GlassSurface
          level="L2"
          fillGradient={light ? (heading.art === 'mamai' ? pearl.warm : pearl.blush) : undefined}
          style={light && styles.form}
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
    paddingHorizontal: 20,
    paddingVertical: 32,
  },
  lightScroll: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 16 },
  form: { marginTop: 20, marginBottom: 12 },
  card: { padding: 20, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
  copy: { flex: 1, gap: 5 },
  stacked: { flexDirection: 'column-reverse', alignItems: 'flex-start' },
  fullCopy: { alignSelf: 'stretch', gap: 5 },
  smallArt: { width: 52, height: 52 },
  darkSectionTitle: { fontSize: 16, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  couple: { width: '26%', maxWidth: 106, height: 76 },
  mamai: { width: 60, height: 60 },
  authTitle: { fontSize: 28, fontWeight: '700', marginBottom: 6 },
  authSubtitle: { fontSize: 14, marginBottom: 24 },
  title: { fontSize: 24, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: -6 },
});
