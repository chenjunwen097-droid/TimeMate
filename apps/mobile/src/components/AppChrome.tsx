import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { PropsWithChildren, ReactNode } from 'react';
import {
  Image,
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
import { AmbientBackground } from './AmbientBackground';
import { BackButton } from './ui/BackButton';
import { colors, fonts, radius, shadow, spacing, typeScale } from '../theme';
import { useTheme } from '../theme/ThemeContext';

const HOME_BG_DARK = require('../../assets/home/home-bg-dark.webp');
const HOME_BG_LIGHT = require('../../assets/home/home-bg-light.webp');

interface ScreenProps extends PropsWithChildren {
  scroll?: boolean;
  padded?: boolean;
  bottomInset?: boolean;
  silkBackdrop?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Screen({
  children,
  scroll = true,
  padded = true,
  bottomInset = true,
  silkBackdrop = false,
  style,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors: themeColors } = useTheme();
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
    <View style={[styles.outer, { backgroundColor: themeColors.desk }]}>
      <SafeAreaView style={styles.surface} edges={['top', 'left', 'right']}>
        {/* 第二轮打磨 §五.1：全局根背景氛围光（基底 + 3 颗文档色值光团），
            每屏底层挂载一次；silkBackdrop 的图片仍盖在其上（原有行为不变）。
            旧的三段 gradients.backdrop + AmbientGlowField（0.45）已移除，
            避免双重光球叠加过曝。 */}
        <AmbientBackground />
        {silkBackdrop ? (
          <Image
            source={isDark ? HOME_BG_DARK : HOME_BG_LIGHT}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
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
  const { colors: themeColors } = useTheme();
  return (
    <View style={styles.pageHeader}>
      <View style={styles.headerSide}>
        {/* P5：返回按钮收敛为共享 BackButton（38×38 L1 静谧玻璃）。 */}
        {back ? <BackButton onPress={onBack ?? (() => router.back())} /> : null}
      </View>
      <View style={styles.headerTitleBlock}>
        <Text style={[styles.pageTitle, { color: themeColors.ink }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.pageSubtitle, { color: themeColors.inkSoft }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

interface PrimaryButtonProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  trailingIcon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'lavender' | 'peach' | 'ink';
  compact?: boolean;
  flex?: boolean;
}

export function PrimaryButton({
  label,
  icon,
  trailingIcon,
  onPress,
  disabled,
  tone = 'lavender',
  compact,
  flex,
}: PrimaryButtonProps) {
  const { colors: themeColors, theme } = useTheme();
  const isInk = tone === 'ink';
  const isPeach = tone === 'peach';
  const fgColor = isInk ? themeColors.ink : themeColors.amberOn;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryPressable,
        // 第二轮打磨 §五.5：琥珀 CTA 的暖金 Bloom 投影以 theme.shadow.ctaBloom 为准。
        // v4 fixup（票03遗留）：外层是投影载体，给中间段实色底，
        // Android elevation / iOS 阴影才有药丸轮廓可投；渐变与高光
        // 在内层 primaryButton 裁切（同 FloatingTabBar 分层）。
        !isInk && !isPeach && { backgroundColor: theme.accent.cta[1] },
        !isInk && !isPeach && theme.shadow.ctaBloom,
        flex && styles.flexButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.primaryPressed,
      ]}
    >
      <View
        style={[
          styles.primaryButton,
          !isInk && !isPeach && styles.primaryAmberBorder,
          isPeach && { backgroundColor: themeColors.peach },
          isInk && {
            backgroundColor: themeColors.surfaceRaised,
            borderWidth: 1,
            borderColor: themeColors.warmBorder,
          },
          compact && styles.primaryButtonCompact,
        ]}
      >
        {!isInk && !isPeach ? (
          <LinearGradient
            // 第二轮打磨 §五.5：三段琥珀/蜂蜜渐变以新规范 theme.accent.cta 为准
            //（与灯语/胶囊等处的 CTA 同源；旧 gradients.amberCta 不再用于此处）。
            colors={theme.accent.cta}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {/* 第二轮打磨 §五.5：CTA 顶部 1px 极细暖白内高光。 */}
        {!isInk && !isPeach ? (
          <View pointerEvents="none" style={styles.ctaTopHighlight} />
        ) : null}
        {icon ? (
          <Ionicons name={icon} size={compact ? 15 : 18} color={fgColor} />
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.primaryLabel,
            compact && styles.primaryLabelCompact,
            { color: fgColor },
          ]}
        >
          {label}
        </Text>
        {trailingIcon ? (
          <Ionicons
            name={trailingIcon}
            size={compact ? 14 : 16}
            color={fgColor}
          />
        ) : null}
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
  const { colors: themeColors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        {
          borderColor: themeColors.warmBorder,
          borderTopColor: themeColors.glassHighlight,
          backgroundColor: themeColors.glassSurface,
        },
        flex && styles.flexButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={themeColors.amberAccentText} /> : null}
      <Text numberOfLines={1} style={[styles.secondaryLabel, { color: themeColors.ink }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  tint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tint?: string;
}) {
  const { colors: themeColors, theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        {
          // P5：与 BackButton 同款 L1 静谧玻璃（38×38，见 styles.iconButton），
          // 去掉旧的顶部高光边；tint 仍可覆盖底色。
          backgroundColor: tint ?? theme.surface.l1,
          borderColor: theme.border.subtle,
        },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={20} color={themeColors.ink} />
    </Pressable>
  );
}

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  const { colors: themeColors } = useTheme();
  return (
    <View style={styles.sectionTitleRow}>
      <View style={styles.sectionTitleLead}>
        <View style={[styles.sectionAccentBar, { backgroundColor: themeColors.amber }]} />
        <Text style={[styles.sectionTitle, { color: themeColors.ink }]}>{title}</Text>
      </View>
      {hint ? (
        <Text style={[styles.sectionHint, { color: themeColors.inkSoft }]}>{hint}</Text>
      ) : null}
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
  const { colors: themeColors } = useTheme();
  const content = (
    <>
      {icon ? (
        <Ionicons
          name={icon}
          size={15}
          color={selected ? themeColors.amberOn : themeColors.amberAccentText}
        />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          styles.pillLabel,
          { color: selected ? themeColors.amberOn : themeColors.inkSoft },
        ]}
      >
        {label}
      </Text>
    </>
  );

  const pillDynamicStyle = {
    backgroundColor: selected ? themeColors.amber : themeColors.surface,
    borderColor: selected ? themeColors.amber : themeColors.line,
  };

  if (!onPress) {
    return (
      <View testID={testID} style={[styles.pill, pillDynamicStyle]}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pillDynamicStyle, pressed && styles.pressed]}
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
  const { colors: themeColors } = useTheme();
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
              backgroundColor: themeColors.glassSurfaceStrong,
              borderColor: themeColors.warmBorder,
              borderTopColor: themeColors.glassHighlight,
              paddingBottom: keyboardMetrics.visible
                ? Math.max(keyboardPadding + 14, 24)
                : Math.max(insets.bottom + 16, 28),
            },
          ]}
        >
          <View style={styles.sheetHandle} />
          {title ? (
            <Text style={[styles.sheetTitle, { color: themeColors.ink }]}>{title}</Text>
          ) : null}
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
  const { colors: themeColors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.confirmRoot}>
        <Pressable
          accessibilityLabel="取消操作"
          onPress={onCancel}
          style={styles.backdrop}
        />
        <View
          accessibilityRole="alert"
          style={[
            styles.confirmCard,
            {
              backgroundColor: themeColors.glassSurfaceStrong,
              borderColor: themeColors.warmBorder,
              borderTopColor: themeColors.glassHighlight,
            },
          ]}
        >
          <View style={styles.confirmIcon}>
            <Ionicons name="alert-circle-outline" size={24} color={themeColors.danger} />
          </View>
          <Text style={[styles.confirmTitle, { color: themeColors.ink }]}>{title}</Text>
          <Text style={[styles.confirmBody, { color: themeColors.inkSoft }]}>{body}</Text>
          <View style={styles.confirmActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="取消"
              onPress={onCancel}
              style={[
                styles.confirmCancel,
                {
                  backgroundColor: themeColors.surfaceRaised,
                  borderColor: themeColors.line,
                },
              ]}
            >
              <Text style={[styles.confirmCancelText, { color: themeColors.ink }]}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              onPress={onConfirm}
              style={[styles.confirmDanger, { backgroundColor: themeColors.danger }]}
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
  const { colors: themeColors } = useTheme();
  return (
    <View style={styles.emptyState}>
      <View style={[styles.emptyIcon, { backgroundColor: themeColors.amberSoft }]}>
        <Ionicons name={icon} size={24} color={themeColors.amberAccentText} />
      </View>
      <Text style={[styles.emptyTitle, { color: themeColors.ink }]}>{title}</Text>
      <Text style={[styles.emptyBody, { color: themeColors.inkSoft }]}>{body}</Text>
      {action}
    </View>
  );
}

export function useSharedStyles() {
  const { colors: themeColors } = useTheme();
  return {
    card: {
      backgroundColor: themeColors.glassSurface,
      borderColor: themeColors.glassBorder,
      borderTopColor: themeColors.glassHighlight,
      borderWidth: 1,
      borderRadius: radius.large,
      padding: spacing.x5,
    },
    input: {
      backgroundColor: themeColors.glassSurface,
      borderColor: themeColors.glassBorder,
      borderTopColor: themeColors.glassHighlight,
      borderWidth: 1,
      borderRadius: radius.medium,
      color: themeColors.ink,
      fontFamily: fonts.body,
      fontSize: 15,
      lineHeight: 23,
      minHeight: 50,
      paddingHorizontal: spacing.x4,
      paddingVertical: spacing.x3,
    },
    body: {
      color: themeColors.inkSoft,
      fontFamily: fonts.body,
      ...typeScale.body,
    },
    row: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
    },
  };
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
    width: 78,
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
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  pageSubtitle: {
    fontFamily: fonts.body,
    ...typeScale.small,
    marginTop: 2,
    textAlign: 'center',
  },
  iconButton: {
    // P5：与 BackButton 对齐，38×38、borderRadius 13 的 L1 静谧玻璃。
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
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
    borderRadius: radius.pill,
    // v4 fixup（票03遗留）：此处绝不能加 overflow:'hidden'，
    // 同层会把 iOS 暖金投影整层裁掉；裁切见内层 primaryButton。
  },
  primaryAmberBorder: {
    borderWidth: 1,
    borderColor: 'rgba(255, 246, 224, 0.34)',
  },
  // 第二轮打磨 §五.5：CTA 顶部 1px 暖白内高光（位于渐变之上、文字之下）。
  ctaTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 250, 232, 0.55)',
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.x4,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.x2,
    overflow: 'hidden',
  },
  primaryButtonCompact: {
    minHeight: 40,
    paddingHorizontal: 10,
    gap: 5,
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
  primaryLabelCompact: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  disabled: {
    opacity: 0.42,
  },
  secondaryButton: {
    minHeight: 50,
    borderRadius: radius.medium,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x4,
  },
  secondaryLabel: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleLead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionAccentBar: {
    width: 3,
    height: 14,
    borderRadius: 2,
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
  },
  sectionHint: {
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
    borderWidth: 1,
  },
  pillLabel: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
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
    borderWidth: 1,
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
    fontFamily: fonts.display,
    ...typeScale.subtitle,
    textAlign: 'center',
  },
  confirmBody: {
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  confirmDanger: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.medium,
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
    borderTopWidth: 1,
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
    backgroundColor: 'rgba(164, 153, 141, 0.35)',
    alignSelf: 'center',
  },
  sheetTitle: {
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
  },
  emptyTitle: {
    fontFamily: fonts.display,
    ...typeScale.subtitle,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: fonts.body,
    ...typeScale.body,
    textAlign: 'center',
  },
});
