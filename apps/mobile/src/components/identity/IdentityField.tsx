import { useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps } from 'react-native';
import { PEARL_GLOW_TOKENS, useThemeMode, useThemeTokens } from '../../theme';
import { pearl } from '../../theme/pearl';

export function IdentityField({ style, ...props }: TextInputProps) {
  const light = useThemeMode() === 'light';
  const tokens = useThemeTokens();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      accessibilityLabel={props.placeholder}
      placeholderTextColor={light ? PEARL_GLOW_TOKENS.textMuted : tokens.textSecondary}
      {...props}
      onFocus={event => {
        if (light) setFocused(true);
        props.onFocus?.(event);
      }}
      onBlur={event => {
        setFocused(false);
        props.onBlur?.(event);
      }}
      style={[
        light ? pearl.field : [styles.darkField, { color: tokens.textPrimary, borderColor: tokens.l1Border }],
        style,
        light && focused && { borderColor: tokens.textAccent, outlineColor: tokens.textAccent },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  darkField: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
});
