/** Inloggen — ontwerp "FIX50 — Ontwerp": Welkom terug, e-mail, wachtwoord, Google. */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PrimaryButton, FieldInput, LinkButton, ErrorText } from '@/features/auth/auth-ui';
import { useAuth } from '@/hooks/useAuth';
import { createThemedStyles, colors, fonts, layout, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Auth'>;

export default function LoginScreen({ navigation }: Props) {
  const { signIn, signInWithGoogle } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  async function handleGoogle() {
    setError(null);
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
      // De browser opent; de sessie komt daarna binnen via de redirect.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inloggen met Google mislukt.');
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleLogin() {
    setError(null);
    setBusy(true);
    try {
      await signIn(email, password);
      // Navigatie regelt de overgang via auth-state.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inloggen mislukt.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View>
            <Text style={styles.title}>Welkom terug</Text>
            <Text style={styles.sub}>Log in om je scooter te beheren.</Text>
          </View>
          <View style={{ height: 8 }} />
          <FieldInput
            label="E-mailadres"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            placeholder="jij@voorbeeld.nl"
          />
          <FieldInput
            label="Wachtwoord"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            placeholder="••••••••"
          />
          <LinkButton label="Wachtwoord vergeten?" onPress={() => navigation.navigate('ForgotPassword')} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <PrimaryButton
            label="Inloggen"
            onPress={handleLogin}
            loading={busy}
            disabled={googleBusy}
          />
          <Text style={styles.or}>of</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Doorgaan met Google"
            onPress={handleGoogle}
            disabled={busy || googleBusy}
            style={({ pressed }) => [styles.googleBtn, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.googleLabel}>{googleBusy ? 'Bezig…' : 'Doorgaan met Google'}</Text>
          </Pressable>
          <View style={{ flex: 1 }} />
          <Text style={styles.footer}>
            Nog geen account?{' '}
            <Text
              accessibilityRole="link"
              onPress={() => navigation.navigate('Register')}
              style={styles.footerLink}
            >
              Registreren
            </Text>
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPadding,
    paddingTop: 28,
    paddingBottom: spacing.l,
    gap: 12,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: colors.text,
    fontFamily: fonts.displayBold,
  },
  sub: { fontSize: 14, color: colors.textMuted, marginTop: 4, lineHeight: 20, fontFamily: fonts.body },
  or: { textAlign: 'center', fontSize: 13, color: colors.textMuted, fontFamily: fonts.body },
  googleBtn: {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleLabel: { color: colors.text, fontSize: 16, fontWeight: '600', fontFamily: fonts.bodySemiBold },
  footer: { textAlign: 'center', fontSize: 14, color: colors.textMuted, fontFamily: fonts.body },
  footerLink: { color: colors.primary, fontWeight: '600', fontFamily: fonts.bodySemiBold },
}));
