import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft, type LucideIcon } from 'lucide-react-native';
import { useThemeMode, useThemeTokens, type ThemeMode } from '../theme';
import { getButtonStyleContract, type ButtonVariant } from './buttonStyles';
import { PearlReflections } from './PearlReflections';

const NATIVE_DECORATIVE_ACCESSIBILITY = Platform.OS === 'web'
  ? {}
  : {
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants' as const,
    };

export interface AppButtonProps {
  label: string;
  onPress?: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  /** Lucide icon rendered before the label. */
  icon?: LucideIcon;
  /** Lucide icon rendered after the label (e.g. ChevronRight). */
  trailingIcon?: LucideIcon;
  /** 40dp pill / 13px label instead of 48dp / 15px. */
  compact?: boolean;
  /** Face height override (e.g. AUDIT-15 detail actions are 48dp). */
  height?: number;
  flex?: boolean;
  /** Solid face when floating over content (no text ghosting through). */
  opaqueFace?: boolean;
  mode?: ThemeMode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

function AppButton(variant: ButtonVariant, props: AppButtonProps) {
  const {
    label,
    onPress,
    disabled = false,
    icon: Icon,
    trailingIcon: TrailingIcon,
    compact = false,
    height,
    flex = false,
    opaqueFace = false,
    mode: modeOverride,
    style,
    testID,
    accessibilityLabel,
  } = props;
  const mode = useThemeMode(modeOverride);
  const iconSize = compact ? 15 : 18;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      hitSlop={(height ?? (compact ? 40 : 50)) < 44 ? 4 : undefined}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[flex && styles.flex, style]}
    >
      {({ pressed }) => {
        const contract = getButtonStyleContract(variant, mode, {
          pressed,
          disabled,
          compact,
          height,
          opaqueFace,
        });
        return (
          <View style={contract.outerStyle}>
            <View style={contract.faceStyle}>
              {contract.gradient ? (
                <LinearGradient
                  colors={contract.gradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
              ) : null}
              {contract.highlightGradient ? (
                <LinearGradient
                  colors={contract.highlightGradient}
                  locations={[0, 0.5, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.topHighlight}
                  pointerEvents="none"
                />
              ) : null}
              {contract.gradient ? (
                <View pointerEvents="none" style={styles.honeyRim} />
              ) : null}
              {variant !== 'danger' && !disabled && !opaqueFace && (
                <PearlReflections mode={mode} radius={Number(contract.faceStyle.minHeight) / 2} kind="control" />
              )}
              {Icon ? (
                <View pointerEvents="none" {...NATIVE_DECORATIVE_ACCESSIBILITY}>
                  <Icon size={iconSize} color={contract.iconColor} strokeWidth={2} />
                </View>
              ) : null}
              <Text
                style={[
                  styles.label,
                  { color: contract.labelColor, fontSize: contract.labelFontSize },
                ]}
              >
                {label}
              </Text>
              {TrailingIcon ? (
                <View pointerEvents="none" {...NATIVE_DECORATIVE_ACCESSIBILITY}>
                  <TrailingIcon size={compact ? 14 : 16} color={contract.iconColor} strokeWidth={2} />
                </View>
              ) : null}
            </View>
          </View>
        );
      }}
    </Pressable>
  );
}

/** Gold three-stop gradient + top highlight + bloom shadow (AUDIT-18). */
export function PrimaryButton(props: AppButtonProps) {
  return AppButton('primary', props);
}

/** Glass face + warm border + glass top highlight edge. */
export function SecondaryButton(props: AppButtonProps) {
  return AppButton('secondary', props);
}

/** Danger-token face for destructive actions. */
export function DangerButton(props: AppButtonProps) {
  return AppButton('danger', props);
}

export interface GhostButtonProps extends Omit<AppButtonProps, 'icon' | 'trailingIcon' | 'height'> {
  icon?: LucideIcon;
  trailingIcon?: LucideIcon;
  /** Label colour override; defaults to textAccent. */
  color?: string;
  align?: 'center' | 'flex-start' | 'flex-end';
}

/** Text-only link button (忘记密码？/查看全部 style), unified pressed state. */
export function GhostButton({
  label,
  onPress,
  disabled = false,
  icon: Icon,
  trailingIcon: TrailingIcon,
  compact = false,
  flex = false,
  mode: modeOverride,
  style,
  testID,
  accessibilityLabel,
  color,
  align = 'center',
}: GhostButtonProps) {
  const tokens = useThemeTokens(modeOverride);
  const labelColor = color ?? tokens.textAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => [
        styles.ghost,
        { alignSelf: align === 'center' ? 'center' : align },
        flex && styles.flex,
        disabled && styles.disabled,
        pressed && !disabled && styles.ghostPressed,
        style,
      ]}
    >
      {Icon ? <Icon size={compact ? 14 : 16} color={labelColor} strokeWidth={2} pointerEvents="none" /> : null}
      <Text
        style={[styles.ghostLabel, { color: labelColor, fontSize: compact ? 13 : 14 }]}
      >
        {label}
      </Text>
      {TrailingIcon ? (
        <TrailingIcon size={compact ? 14 : 16} color={labelColor} strokeWidth={2} pointerEvents="none" />
      ) : null}
    </Pressable>
  );
}

export interface IconButtonProps {
  icon: LucideIcon;
  /** Accessibility label (required: no visible text). */
  label: string;
  onPress?: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  size?: number;
  mode?: ThemeMode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Glass icon-only button (close/back circles), replaces glyph-Text icons. */
export function IconButton({
  icon: Icon,
  label,
  onPress,
  disabled = false,
  size = 38,
  mode: modeOverride,
  style,
  testID,
}: IconButtonProps) {
  const mode = useThemeMode(modeOverride);
  const tokens = useThemeTokens(mode);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      hitSlop={Math.max(6, (44 - size) / 2)}
      style={({ pressed }) => [
        styles.iconButton,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: tokens.surfaceL1Bg,
          borderColor: tokens.l1Border,
          borderTopColor: tokens.l1Border,
        },
        disabled && styles.disabled,
        pressed && !disabled && styles.ghostPressed,
        style,
      ]}
    >
      {mode === 'dark' && !disabled && StyleSheet.flatten(style)?.boxShadow && (
        <PearlReflections mode={mode} radius={size / 2} kind="control" seed={label} />
      )}
      <Icon
        size={Math.round(size * 0.52)}
        color={tokens.textPrimary}
        strokeWidth={2}
        pointerEvents="none"
        {...NATIVE_DECORATIVE_ACCESSIBILITY}
      />
    </Pressable>
  );
}

export interface BackButtonProps {
  onPress?: (event: GestureResponderEvent) => void;
  label?: string;
  accessibilityLabel?: string;
  mode?: ThemeMode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Back row: lucide ChevronLeft + label, replaces glyph Text. */
export function BackButton({
  onPress,
  label = '返回',
  accessibilityLabel,
  mode,
  style,
  testID,
}: BackButtonProps) {
  return (
    <GhostButton
      label={label}
      accessibilityLabel={accessibilityLabel ?? label}
      icon={ChevronLeft}
      onPress={onPress}
      mode={mode}
      align="flex-start"
      style={style}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  label: { fontWeight: '600', lineHeight: 22, flexShrink: 1, textAlign: 'center', paddingVertical: 4 },
  honeyRim: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
    boxShadow: 'inset 0 2px 6px rgba(255,255,245,0.76), inset 0 -1px 3px rgba(255,240,191,0.85)',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 1,
  },
  ghost: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  ghostLabel: { fontWeight: '600', lineHeight: 20, flexShrink: 1, textAlign: 'center' },
  ghostPressed: { opacity: 0.65 },
  disabled: { opacity: 0.42 },
  iconButton: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
