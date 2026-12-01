/** Registratiescherm — naam, e-mail en wachtwoord. E-mail is verplicht. */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { Button, Card, ErrorText, Input } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { colors, fonts, spacing } from '@/theme';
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
      setError('Vul je naam in.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Vul een geldig e-mailadres in (bijv. jij@gmail.com).');
      return;
    }
    if (password.length < 6) {
      setError('Gebruik minimaal 6 tekens voor je wachtwoord.');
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
          <Card>
            {/* Zelfde ingang als op het inlogscherm: nieuwe gebruikers hoeven
                niet eerst terug naar "Inloggen" om met Google te starten. */}
            <Button
              label="Doorgaan met Google"
              variant="secondary"
              onPress={handleGoogle}
              loading={googleBusy}
              disabled={busy}
            />
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>of met je e-mailadres</Text>
              <View style={styles.dividerLine} />
            </View>
            <Input label="Je naam" value={displayName} onChangeText={setDisplayName} placeholder="Bijv. Sven" autoComplete="name" />
            <Input
              label="E-mailadres"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              placeholder="jij@voorbeeld.nl"
            />
            <Input
              label="Wachtwoord (min. 6 tekens)"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
            />
            {error ? <ErrorText>{error}</ErrorText> : null}
            <Button
              label="Account aanmaken"
              onPress={handleRegister}
              loading={busy}
              disabled={googleBusy}
              style={{ marginTop: spacing.s }}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, justifyContent: 'center', flexGrow: 1 },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: spacing.l },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  dividerText: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 12,
    marginHorizontal: spacing.s,
  },
});
