/** Account maken — ontwerp "FIX50 — Ontwerp": e-mail, gebruikersnaam, wachtwoord, Google. */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PrimaryButton, FieldInput, ErrorText } from '@/features/auth/auth-ui';
import { useAuth } from '@/hooks/useAuth';
import { createThemedStyles, colors, fonts, layout, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Register'>;

export default function RegisterScreen({ navigation }: Props) {
  const { signUp, signInWithGoogle } = useAuth();
  const [displayName, setDisplayName] = useState('');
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

  async function handleRegister() {
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Vul je gebruikersnaam in.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Vul een geldig e-mailadres in (bijv. jij@voorbeeld.nl).');
      return;
    }
    if (password.length < 8) {
      setError('Gebruik minimaal 8 tekens voor je wachtwoord.');
      return;
    }
    setBusy(true);
    try {
      await signUp(email, password, displayName);
      // Na succes registreren ben je meteen ingelogd; de auth-state
      // stuurt automatisch door naar onboarding/main.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registreren mislukt. Probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View>
            <Text style={styles.title}>Account maken</Text>
            <Text style={styles.sub}>Gratis, met e-mail of Google.</Text>
          </View>
          <FieldInput
            label="E-mail"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            placeholder="jij@voorbeeld.nl"
          />
          <FieldInput
            label="Gebruikersnaam"
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="scooterrijder"
            autoComplete="username"
          />
          <FieldInput
            label="Wachtwoord"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            placeholder="Minimaal 8 tekens"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Doorgaan met Google"
            onPress={handleGoogle}
            disabled={busy || googleBusy}
            style={({ pressed }) => [styles.googleBtn, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.googleLabel}>{googleBusy ? 'Bezig…' : 'Doorgaan met Google'}</Text>
          </Pressable>
          <Text style={styles.privacy}>
            Door te registreren ga je akkoord met het{' '}
            <Text
              accessibilityRole="link"
              onPress={() => navigation.navigate('Auth')}
              style={styles.privacyLink}
            >
              privacybeleid
            </Text>
            .
          </Text>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <View style={{ flex: 1 }} />
          <PrimaryButton label="Registreren" onPress={handleRegister} loading={busy} disabled={googleBusy} />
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
  googleBtn: {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleLabel: { color: colors.text, fontSize: 16, fontWeight: '600', fontFamily: fonts.bodySemiBold },
  privacy: { fontSize: 12, color: colors.textMuted, lineHeight: 17, fontFamily: fonts.body },
  privacyLink: { color: colors.primary, fontFamily: fonts.bodySemiBold },
}));
