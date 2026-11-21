import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  manualKeyboardPadding,
  useKeyboardMetrics,
} from './keyboardOverlap';
import { colors, fonts, radius, shadow, spacing, typeScale } from '../theme';

interface ScreenProps extends PropsWithChildren {
  scroll?: boolean;
  padded?: boolean;
  bottomInset?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Screen({
  children,
  scroll = true,
  padded = true,
  bottomInset = true,
  style,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const keyboardPadding = scroll
    ? manualKeyboardPadding(
        Platform.OS,
        keyboardMetrics.visible,
        keyboardMetrics.height,
      )
    : 0;
  const contentStyle = [
    styles.content,
    padded && styles.contentPadded,
    bottomInset && { paddingBottom: Math.max(insets.bottom + 98, 118) },
    style,
  ];

  return (
    <View style={styles.outer}>
      <LinearGradient
        colors={['#F5F2FF', '#EDF2FF', '#FFF8F3']}
        locations={[0, 0.56, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.glowA} />
      <View style={styles.glowB} />
      <SafeAreaView style={styles.surface} edges={['top', 'left', 'right']}>
        {scroll ? (
          <KeyboardAvoidingView
            style={[styles.surface, { paddingBottom: keyboardPadding }]}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={contentStyle}
            >
              {children}
            </ScrollView>
          </KeyboardAvoidingView>
        ) : (
          <View style={[styles.fixedContent, contentStyle]}>{children}</View>
        )}
      </SafeAreaView>
    </View>
  );
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
}

export function PageHeader({ title, subtitle, back = true, right }: PageHeaderProps) {
  return (
    <View style={styles.pageHeader}>
      <View style={styles.headerSide}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={8}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.headerTitleBlock}>
        <Text style={styles.pageTitle}>{title}</Text>
        {subtitle ? <Text style={styles.pageSubtitle}>{subtitle}</Text> : null}
      </View>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

interface PrimaryButtonProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'lavender' | 'peach' | 'ink';
  compact?: boolean;
}

export function PrimaryButton({
  label,
  icon,
  onPress,
  disabled,
  tone = 'lavender',
  compact,
}: PrimaryButtonProps) {
  const palette =
    tone === 'peach'
      ? (['#FFC3B0', '#E98B8B'] as const)
      : tone === 'ink'
        ? (['#383348', '#252238'] as const)
        : (['#8589EA', '#6268CE'] as const);

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryPressable,
        disabled && styles.disabled,
        pressed && !disabled && styles.primaryPressed,
      ]}
    >
      <LinearGradient
        colors={palette}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.primaryButton, compact && styles.primaryButtonCompact]}
      >
        {icon ? <Ionicons name={icon} size={18} color={colors.white} /> : null}
        <Text numberOfLines={1} style={styles.primaryLabel}>
          {label}
        </Text>
      </LinearGradient>
    </Pressable>
  );
}

interface SecondaryButtonProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}

export function SecondaryButton({ label, icon, onPress }: SecondaryButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
    >
      {icon ? <Ionicons name={icon} size={18} color={colors.lavenderDark} /> : null}
      <Text style={styles.secondaryLabel}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  tint = colors.white,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: tint }, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={20} color={colors.ink} />
    </Pressable>
  );
}

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
    </View>
  );
}

export function Pill({
  label,
  selected,
  icon,
  onPress,
  testID,
}: {
  label: string;
  selected?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  testID?: string;
}) {
  const content = (
    <>
      {icon ? (
        <Ionicons
          name={icon}
          size={15}
          color={selected ? colors.white : colors.lavenderDark}
        />
      ) : null}
      <Text
        numberOfLines={1}
        style={[styles.pillLabel, selected && styles.pillLabelSelected]}
      >
        {label}
      </Text>
    </>
  );

  if (!onPress) {
    return (
      <View
        testID={testID}
        style={[styles.pill, selected && styles.pillSelected]}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        selected && styles.pillSelected,
        pressed && styles.pressed,
      ]}
    >
      {content}
    </Pressable>
  );
}

interface BottomSheetProps extends PropsWithChildren {
  visible: boolean;
  onClose: () => void;
  title?: string;
}

export function BottomSheet({ visible, onClose, title, children }: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable accessibilityLabel="关闭弹层" onPress={onClose} style={styles.backdrop} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 16, 28) }]}>
          <View style={styles.sheetHandle} />
          {title ? <Text style={styles.sheetTitle}>{title}</Text> : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function ConfirmDialog({
  visible,
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.confirmRoot}>
        <Pressable
          accessibilityLabel="取消操作"
          onPress={onCancel}
          style={styles.backdrop}
        />
        <View accessibilityRole="alert" style={styles.confirmCard}>
          <View style={styles.confirmIcon}>
            <Ionicons name="alert-circle-outline" size={25} color={colors.danger} />
          </View>
          <Text style={styles.confirmTitle}>{title}</Text>
          <Text style={styles.confirmBody}>{body}</Text>
          <View style={styles.confirmActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="取消"
              onPress={onCancel}
              style={styles.confirmCancel}
            >
              <Text style={styles.confirmCancelText}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              onPress={onConfirm}
              style={styles.confirmDanger}
            >
              <Text style={styles.confirmDangerText}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={26} color={colors.lavenderDark} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {action}
    </View>
  );
}

export const sharedStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.mutedFill,
    borderColor: 'rgba(255,255,255,0.8)',
    borderWidth: 1,
    borderRadius: radius.large,
    padding: spacing.x5,
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.medium,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 23,
    minHeight: 52,
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x3,
  },
  body: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    backgroundColor: '#E9E7F3',
    alignItems: 'center',
    overflow: 'hidden',
  },
  surface: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    backgroundColor: 'rgba(250,249,255,0.64)',
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? shadow : {}),
  },
  content: {
    flexGrow: 1,
    gap: spacing.x5,
  },
  fixedContent: {
    flex: 1,
    overflow: 'hidden',
  },
  contentPadded: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
  },
  glowA: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(188, 197, 255, 0.28)',
    top: -100,
    right: -80,
  },
  glowB: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(255, 207, 190, 0.22)',
    bottom: 30,
    left: -120,
  },
  pageHeader: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerSide: {
    width: 64,
    alignItems: 'flex-start',
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  headerTitleBlock: {
    flex: 1,
    alignItems: 'center',
  },
  pageTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  pageSubtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    marginTop: 2,
    textAlign: 'center',
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderColor: 'rgba(255,255,255,0.9)',
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
  primaryPressable: {
    alignSelf: 'stretch',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.x5,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.x2,
  },
  primaryButtonCompact: {
    minHeight: 46,
  },
  primaryPressed: {
    opacity: 0.9,
    transform: [{ translateY: 1 }],
  },
  primaryLabel: {
    color: colors.white,
    fontFamily: fonts.body,
    ...typeScale.subtitle,
  },
  disabled: {
    opacity: 0.45,
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(85, 91, 190, 0.16)',
    backgroundColor: 'rgba(255,255,255,0.76)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x5,
  },
  secondaryLabel: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    ...typeScale.subtitle,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '700',
  },
  sectionHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  pill: {
    height: 40,
    flexGrow: 0,
    flexShrink: 0,
    alignSelf: 'center',
    boxSizing: 'border-box',
    borderRadius: 20,
    paddingHorizontal: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
    backgroundColor: 'rgba(255,255,255,0.66)',
    borderWidth: 1,
    borderColor: 'rgba(89,91,157,0.11)',
  },
  pillSelected: {
    backgroundColor: colors.lavender,
    borderColor: colors.lavender,
  },
  pillLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  pillLabelSelected: {
    color: colors.white,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  confirmRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x5,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    padding: spacing.x5,
    backgroundColor: colors.paper,
    alignItems: 'center',
    gap: spacing.x3,
    shadowColor: '#29233F',
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
  },
  confirmIcon: {
    width: 50,
    height: 50,
    borderRadius: 20,
    backgroundColor: '#FCE9EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
    textAlign: 'center',
  },
  confirmBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
  },
  confirmActions: {
    width: '100%',
    flexDirection: 'row',
    gap: spacing.x3,
    marginTop: spacing.x1,
  },
  confirmCancel: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  confirmDanger: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDangerText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(37, 32, 58, 0.28)',
  },
  sheet: {
    width: '100%',
    maxWidth: 430,
    backgroundColor: colors.paper,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x4,
    shadowColor: '#29233F',
    shadowOpacity: 0.16,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: -10 },
    elevation: 12,
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(47,43,66,0.12)',
    alignSelf: 'center',
  },
  sheetTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  emptyState: {
    alignItems: 'center',
    gap: spacing.x3,
    paddingVertical: spacing.x8,
    paddingHorizontal: spacing.x6,
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lavenderPale,
  },
  emptyTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.subtitle,
    textAlign: 'center',
  },
  emptyBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    textAlign: 'center',
  },
});
