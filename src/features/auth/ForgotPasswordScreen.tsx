/** Wachtwoord vergeten — ontwerp "FIX50 — Ontwerp". */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PrimaryButton, FieldInput, LinkButton, ErrorText } from '@/features/auth/auth-ui';
import { requestPasswordReset } from '@/services/auth';
import { createThemedStyles, colors, fonts, layout, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForgotPassword'>;

export default function ForgotPasswordScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSend() {
    setError(null);
    if (!email.includes('@')) {
      setError('Vul een geldig e-mailadres in.');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Versturen mislukt.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={styles.title}>Wachtwoord vergeten</Text>
          <Text style={styles.sub}>
            {sent
              ? `We hebben een link gestuurd naar ${email.trim()}. Open die link om een nieuw wachtwoord te kiezen.`
              : 'We sturen een link om een nieuw wachtwoord te kiezen.'}
          </Text>
        </View>
        {sent ? (
          <>
            <View style={{ flex: 1 }} />
            <PrimaryButton label="Terug naar inloggen" onPress={() => navigation.popToTop()} />
          </>
        ) : (
          <>
            <FieldInput
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="jij@voorbeeld.nl"
            />
            {error ? <ErrorText>{error}</ErrorText> : null}
            <LinkButton label="Terug naar inloggen" onPress={() => navigation.popToTop()} />
            <View style={{ flex: 1 }} />
            <PrimaryButton label="Stuur link" onPress={handleSend} loading={busy} />
          </>
        )}
      </ScrollView>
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
}));
