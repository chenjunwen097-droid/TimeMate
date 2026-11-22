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
        colors={['#211B16', '#161412', '#13110F']}
        locations={[0, 0.38, 1]}
        style={StyleSheet.absoluteFill}
      />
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
  onBack?: () => void;
  right?: ReactNode;
}

export function PageHeader({ title, subtitle, back = true, onBack, right }: PageHeaderProps) {
  return (
    <View style={styles.pageHeader}>
      <View style={styles.headerSide}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={8}
            onPress={onBack ?? (() => router.back())}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={21} color={colors.ink} />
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
  flex?: boolean;
}

export function PrimaryButton({
  label,
  icon,
  onPress,
  disabled,
  tone = 'lavender',
  compact,
  flex,
}: PrimaryButtonProps) {
  const isInk = tone === 'ink';
  const fillColor =
    tone === 'peach'
      ? colors.peach
      : isInk
        ? colors.surfaceRaised
        : colors.amber;
  const fgColor = isInk ? colors.ink : colors.amberOn;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryPressable,
        flex && styles.flexButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.primaryPressed,
      ]}
    >
      <View
        style={[
          styles.primaryButton,
          { backgroundColor: fillColor },
          isInk && styles.primaryButtonInkBorder,
          compact && styles.primaryButtonCompact,
        ]}
      >
        {icon ? <Ionicons name={icon} size={18} color={fgColor} /> : null}
        <Text numberOfLines={1} style={[styles.primaryLabel, { color: fgColor }]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

interface SecondaryButtonProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  flex?: boolean;
}

export function SecondaryButton({
  label,
  icon,
  onPress,
  disabled,
  flex,
}: SecondaryButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        flex && styles.flexButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={colors.amberBright} /> : null}
      <Text numberOfLines={1} style={styles.secondaryLabel}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  tint = colors.surfaceRaised,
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
          color={selected ? colors.amberOn : colors.amberBright}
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
  const keyboardMetrics = useKeyboardMetrics();
  const keyboardPadding = manualKeyboardPadding(
    Platform.OS,
    keyboardMetrics.visible,
    keyboardMetrics.height,
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable accessibilityLabel="关闭弹层" onPress={onClose} style={styles.backdrop} />
        <View
          style={[
            styles.sheet,
            {
              paddingBottom: keyboardMetrics.visible
                ? Math.max(keyboardPadding + 14, 24)
                : Math.max(insets.bottom + 16, 28),
            },
          ]}
        >
          <View style={styles.sheetHandle} />
          {title ? <Text style={styles.sheetTitle}>{title}</Text> : null}
          {children}
        </View>
      </KeyboardAvoidingView>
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
            <Ionicons name="alert-circle-outline" size={24} color={colors.danger} />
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
        <Ionicons name={icon} size={24} color={colors.amberBright} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {action}
    </View>
  );
}

export const sharedStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.glassSurface,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    borderWidth: 1,
    borderRadius: radius.large,
    padding: spacing.x5,
  },
  input: {
    backgroundColor: colors.glassSurface,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    borderWidth: 1,
    borderRadius: radius.medium,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 23,
    minHeight: 50,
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
    backgroundColor: colors.desk,
    alignItems: 'center',
    overflow: 'hidden',
  },
  surface: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    backgroundColor: 'transparent',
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
  pageHeader: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerSide: {
    width: 68,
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
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glassSurface,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
  flexButton: {
    flex: 1,
  },
  primaryPressable: {
    alignSelf: 'stretch',
    borderRadius: radius.medium,
    overflow: 'hidden',
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: radius.medium,
    paddingHorizontal: spacing.x4,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.x2,
  },
  primaryButtonInkBorder: {
    borderWidth: 1,
    borderColor: colors.warmBorder,
  },
  primaryButtonCompact: {
    minHeight: 44,
  },
  primaryPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  primaryLabel: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.42,
  },
  secondaryButton: {
    minHeight: 50,
    borderRadius: radius.medium,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    borderTopColor: colors.glassHighlight,
    backgroundColor: colors.glassSurface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x4,
  },
  secondaryLabel: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 24,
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
    borderRadius: radius.medium,
    paddingHorizontal: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  pillSelected: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  pillLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  pillLabelSelected: {
    color: colors.amberOn,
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
    borderRadius: 24,
    padding: spacing.x5,
    backgroundColor: colors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    borderTopColor: colors.glassHighlight,
    alignItems: 'center',
    gap: spacing.x3,
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 14 },
    elevation: 16,
  },
  confirmIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: 'rgba(224, 122, 122, 0.14)',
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
    fontSize: 13,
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
    minHeight: 46,
    borderRadius: radius.medium,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  confirmDanger: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.medium,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDangerText: {
    color: '#1D1111',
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
    backgroundColor: 'rgba(10, 8, 7, 0.62)',
  },
  sheet: {
    width: '100%',
    maxWidth: 430,
    backgroundColor: colors.glassSurfaceStrong,
    borderTopWidth: 1,
    borderColor: colors.warmBorder,
    borderTopColor: colors.glassHighlight,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    gap: spacing.x4,
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -10 },
    elevation: 14,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(242, 235, 225, 0.2)',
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
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amberSoft,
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
