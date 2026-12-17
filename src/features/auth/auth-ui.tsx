/**
 * Bouwstenen voor de inlogschermen volgens "FIX50 — Ontwerp": veld met label,
 * oranje hoofdknoop met gloed en een tekstlink.
 */
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { createThemedStyles, colors, fonts, radii, shadows, spacing } from '@/theme';

export function FieldInput({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  const [focused, setFocused] = React.useState(false);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textSubtle}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[
          styles.input,
          focused && styles.inputFocused,
          error ? { borderColor: colors.danger } : null,
          props.style,
        ]}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.primaryBtn,
        !disabled && shadows.glow,
        disabled && { opacity: 0.45 },
        pressed && { opacity: 0.9 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.onPrimary} />
      ) : (
        <Text style={styles.primaryLabel}>{label}</Text>
      )}
    </Pressable>
  );
}

export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.linkBtn, pressed && { opacity: 0.7 }]}
    >
      <Text style={styles.linkLabel}>{label}</Text>
    </Pressable>
  );
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  return <Text style={styles.error}>{children}</Text>;
}

const styles = createThemedStyles((colors) => ({
  label: { fontSize: 13, color: colors.textMuted, fontFamily: fonts.body },
  input: {
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 6,
    paddingHorizontal: 16,
    fontSize: 16,
    color: colors.text,
    fontFamily: fonts.body,
  },
  inputFocused: { borderColor: colors.primaryBorder, backgroundColor: colors.surfaceHigh },
  primaryBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryLabel: { color: colors.onPrimary, fontSize: 17, fontWeight: '700', fontFamily: fonts.displayBold },
  linkBtn: { alignSelf: 'flex-start', height: 44, justifyContent: 'center' },
  linkLabel: { fontSize: 15, color: colors.primary, fontWeight: '600', fontFamily: fonts.bodySemiBold },
  error: { color: colors.danger, fontFamily: fonts.body, fontSize: 13, marginTop: spacing.xs },
}));
