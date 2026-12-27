import { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { PEARL_GLOW_TOKENS, useThemeMode, useThemeTokens } from '../../theme';
import { detailTheme } from '../../theme/detailTheme';

export function IdentityField({ style, ...props }: TextInputProps) {
  const mode = useThemeMode();
  const tokens = useThemeTokens();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      accessibilityLabel={props.placeholder}
      placeholderTextColor={mode === 'light' ? PEARL_GLOW_TOKENS.textMuted : tokens.textSecondary}
      {...props}
      onFocus={event => {
        setFocused(true);
        props.onFocus?.(event);
      }}
      onBlur={event => {
        setFocused(false);
        props.onBlur?.(event);
      }}
      style={[
        detailTheme(mode).field,
        style,
        focused && { borderColor: tokens.textAccent, outlineColor: tokens.textAccent },
      ]}
    />
  );
}
