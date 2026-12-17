/**
 * Onboarding in 3 stappen (ontwerp "FIX50 — Ontwerp"):
 * 1. Scooter toevoegen, 2. Meldingen kiezen, 3. Klaar om te starten.
 * Alle invoer en opslaglogica van het oude formulier blijft behouden.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { Chip, ErrorText, Input, SegmentSwitch } from '@/components/ui';
import ScooterIllustration from '@/components/ScooterIllustration';
import { useAuth } from '@/hooks/useAuth';
import { useScooters } from '@/hooks/useScooters';
import { ENGINE_FAMILIES, FUEL_SYSTEMS, type EngineFamily } from '@/constants/branding';
import { supabase } from '@/lib/supabase';
import { parseDateInput } from '@/lib/invoice-selection';
import { appliesToFuelSystem } from '@/lib/maintenance-plan';
import type { ServiceBaseline } from '@/lib/maintenance-baseline';
import { enablePush, updateUserSettings } from '@/services/notifications';
import { createThemedStyles, colors, fonts, layout, radii, shadows, spacing } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;
type Step = 1 | 2 | 3;

function Progress({ step }: { step: Step }) {
  return (
    <View style={styles.progressRow} accessibilityLabel={`Stap ${step} van 3`}>
      {([1, 2, 3] as const).map((n) =>
        n === step ? (
          <View key={n} style={styles.progressActive} />
        ) : (
          <View key={n} style={styles.progressDot} />
        ),
      )}
    </View>
  );
}

function Toggle({
  value,
  onValueChange,
  label,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={[styles.toggle, value ? styles.toggleOn : styles.toggleOff]}
    >
      <View style={styles.toggleThumb} />
    </Pressable>
  );
}

export default function OnboardingScreen({ navigation }: Props) {
  const { refreshProfile } = useAuth();
  const { reload } = useScooters();
  const [step, setStep] = useState<Step>(1);
  const [scooterName, setScooterName] = useState('');
  const [engine, setEngine] = useState<EngineFamily | null>(null);
  const [fuel, setFuel] = useState<'2T' | '4T' | 'Injectie' | null>(null);
  const [km, setKm] = useState('');
  /** Laatste beurt (km + datum) of alleen de stand bij aankoop. */
  const [baselineMode, setBaselineMode] = useState<'service' | 'new'>('service');
  const [serviceKm, setServiceKm] = useState('');
  const [serviceDate, setServiceDate] = useState('');
  const [purchaseKm, setPurchaseKm] = useState('');
  const [prepared, setPrepared] = useState<{
    currentKm: number;
    baseline: ServiceBaseline | null;
  } | null>(null);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [consumptionEnabled, setConsumptionEnabled] = useState(true);
  const [plannedCount, setPlannedCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [skipBusy, setSkipBusy] = useState(false);

  // Stap 3 toont hoeveel onderhoudsitems er straks voor dit blok klaarstaan.
  useEffect(() => {
    if (step !== 3) return;
    const fuelSystem = fuel;
    if (!fuelSystem) {
      setPlannedCount(null);
      return;
    }
    let alive = true;
    import('@/services/maintenance')
      .then(({ listMaintenanceItems }) => listMaintenanceItems())
      .then((allItems) => {
        if (!alive) return;
        const count = allItems.filter(
          (item) =>
            item.active &&
            appliesToFuelSystem(item, fuelSystem) &&
            (item.interval_km_min ??
              item.interval_km_max ??
              item.interval_months_min ??
              item.interval_months_max) !== null,
        ).length;
        setPlannedCount(count);
      })
      .catch(() => {
        if (alive) setPlannedCount(null);
      });
    return () => {
      alive = false;
    };
  }, [step, fuel]);

  function prepareScooter(): { currentKm: number; baseline: ServiceBaseline | null } | null {
    setError(null);
    if (!scooterName.trim()) {
      setError('Geef je scooter een naam of merk en type, bijv. "Mijn Aerox".');
      return null;
    }

    const currentKmNumber = Number(km.trim().replace(',', '.'));
    const currentKm = Number.isFinite(currentKmNumber) && currentKmNumber > 0 ? Math.round(currentKmNumber) : 0;

    // Zonder beurt blijft het plan eerlijk "vanaf nu" rekenen.
    let baseline: ServiceBaseline | null = null;
    if (baselineMode === 'service') {
      const doneAtIso = parseDateInput(serviceDate);
      if (!doneAtIso) {
        setError('Vul de datum van je laatste beurt in als DD-MM-JJJJ, of kies "Net gekocht".');
        return null;
      }
      const serviceKmNumber = Number(serviceKm.trim().replace(',', '.'));
      if (!serviceKm.trim() || !Number.isFinite(serviceKmNumber) || serviceKmNumber < 0) {
        setError('Vul de kilometerstand van je laatste beurt in, of kies "Net gekocht".');
        return null;
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      if (doneAtIso > todayIso) {
        setError('De datum van je laatste beurt kan niet in de toekomst liggen.');
        return null;
      }
      if (currentKm > 0 && Math.round(serviceKmNumber) > currentKm) {
        setError('De stand van je laatste beurt kan niet hoger zijn dan je huidige kilometerstand.');
        return null;
      }
      baseline = { source: 'service', km: Math.round(serviceKmNumber), doneAtIso };
    } else {
      // Net gekocht: de stand bij aankoop is het startpunt van de planning.
      const purchaseRaw = purchaseKm.trim();
      const purchaseNumber = purchaseRaw ? Number(purchaseRaw.replace(',', '.')) : currentKm;
      if (purchaseRaw && (!Number.isFinite(purchaseNumber) || purchaseNumber < 0)) {
        setError('Vul een geldige aankoopkilometerstand in, of laat het veld leeg.');
        return null;
      }
      if (currentKm > 0 && Number.isFinite(purchaseNumber) && Math.round(purchaseNumber) > currentKm) {
        setError('De aankoopstand kan niet hoger zijn dan je huidige kilometerstand.');
        return null;
      }
      if (purchaseRaw || currentKm > 0) {
        baseline = {
          source: 'purchase',
          km: Math.max(0, Math.round(purchaseNumber)),
          doneAtIso: null,
        };
      }
    }
    return { currentKm, baseline };
  }

  function goToStep2() {
    const result = prepareScooter();
    if (!result) return;
    setPrepared(result);
    setStep(2);
  }

  function goToStep3() {
    setError(null);
    setStep(3);
  }

  function skipNotifications() {
    setRemindersEnabled(false);
    setConsumptionEnabled(false);
    setError(null);
    setStep(3);
  }

  async function handleDone(action: 'home' | 'chat' = 'home') {
    setError(null);
    const data = prepared ?? prepareScooter();
    if (!data) {
      setStep(1);
      return;
    }
    setBusy(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('Niet ingelogd');

      await supabase
        .from('profiles')
        .update({ onboarded_at: new Date().toISOString() })
        .eq('user_id', userData.user.id);

      const { data: scooter, error: sErr } = await supabase
        .from('scooters')
        .insert({
          user_id: userData.user.id,
          name: scooterName.trim(),
          engine_type: engine,
          fuel_system: fuel,
          current_km: data.currentKm,
        })
        .select('id')
        .single();
      if (sErr) throw sErr;

      // Basisplanning meteen vullen: de laatste beurt (of "vanaf nu") bepaalt
      // de eerste vervalstanden en vervaldatums.
      const { ensureSchedulesForScooter } = await import('@/services/maintenance');
      await ensureSchedulesForScooter({ id: scooter.id, fuel_system: fuel, baseline: data.baseline });

      // Meldingskeuzes uit stap 2 bewaren; push aanzetten is best-effort.
      await updateUserSettings({
        push_enabled: consumptionEnabled,
        maintenance_notifications: remindersEnabled,
      }).catch(() => undefined);
      if (remindersEnabled || consumptionEnabled) {
        void enablePush().catch(() => false);
      }

      await refreshProfile();
      await reload();
      if (action === 'chat') {
        navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'ChatDetail' }] });
      } else {
        navigation.replace('Main');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opslaan mislukt. Probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  }

  /**
   * Overslaan moet het profiel ook echt als onboarded markeren. De navigator
   * toont Onboarding zolang `onboarded_at` leeg is; alleen naar Main navigeren
   * zou daarom meteen weer naar dit scherm terugvallen.
   */
  async function handleSkip() {
    setError(null);
    setSkipBusy(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('Niet ingelogd');

      const { error: pErr } = await supabase
        .from('profiles')
        .update({ onboarded_at: new Date().toISOString() })
        .eq('user_id', userData.user.id)
        .select('user_id')
        .single();
      if (pErr) throw pErr;

      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Overslaan mislukt. Probeer het opnieuw.');
    } finally {
      setSkipBusy(false);
    }
  }

  const planned = plannedCount !== null && plannedCount > 0;
  const plannedSub = planned
    ? `${plannedCount} ${plannedCount === 1 ? 'item' : 'items'} met eigen interval`
    : fuel
      ? 'Geen onderhoudsitems gevonden voor dit brandstofsysteem'
      : 'Stel je blok en brandstof in om te plannen';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 1 ? (
            <>
              <View>
                <Text style={styles.title}>Voeg je scooter toe</Text>
                <Text style={styles.subtitle}>Stap 1 van 3 · dit kan later nog aangepast worden.</Text>
              </View>
              <Progress step={1} />

              <View style={styles.illustrationCard}>
                <ScooterIllustration height={130} />
              </View>

              <View>
                <Text style={styles.fieldLabel}>Merk en type</Text>
                <TextInput
                  accessibilityLabel="Merk en type"
                  value={scooterName}
                  onChangeText={setScooterName}
                  placeholder="Kies je scooter"
                  placeholderTextColor={colors.textMuted}
                  style={styles.textInput}
                />
              </View>

              <View>
                <Text style={styles.fieldLabel}>Kilometerstand</Text>
                <TextInput
                  accessibilityLabel="Kilometerstand"
                  value={km}
                  onChangeText={setKm}
                  placeholder="8.420"
                  placeholderTextColor={colors.textSubtle}
                  keyboardType="number-pad"
                  style={[styles.textInput, styles.kmInput]}
                />
              </View>

              <View style={styles.extraSection}>
                <Text style={styles.extraTitle}>Voor je onderhoudsplan</Text>

                <Text style={styles.extraLabel}>Bloktype</Text>
                <View style={styles.chipsWrap}>
                  {ENGINE_FAMILIES.map((e) => (
                    <Chip key={e} label={e} active={engine === e} onPress={() => setEngine(e)} />
                  ))}
                </View>

                <Text style={styles.extraLabel}>Brandstofsysteem</Text>
                <View style={styles.chipsWrap}>
                  {FUEL_SYSTEMS.map((f) => (
                    <Chip key={f} label={f} active={fuel === f} onPress={() => setFuel(f)} />
                  ))}
                </View>

                <Text style={styles.extraLabel}>Laatste onderhoudsbeurt</Text>
                <SegmentSwitch
                  segments={[
                    { key: 'service' as const, label: 'Beurt bekend' },
                    { key: 'new' as const, label: 'Net gekocht' },
                  ]}
                  value={baselineMode}
                  onChange={setBaselineMode}
                />
                {baselineMode === 'service' ? (
                  <View style={styles.baselineRow}>
                    <View style={styles.flex}>
                      <Input
                        label="Km bij die beurt"
                        value={serviceKm}
                        onChangeText={setServiceKm}
                        keyboardType="number-pad"
                        placeholder="11000"
                      />
                    </View>
                    <View style={styles.flex}>
                      <Input
                        label="Datum (DD-MM-JJJJ)"
                        value={serviceDate}
                        onChangeText={setServiceDate}
                        placeholder="15-06-2026"
                        keyboardType="numbers-and-punctuation"
                        maxLength={10}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.baselinePurchase}>
                    <Input
                      label="Aankoop-kilometerstand (mag leeg)"
                      value={purchaseKm}
                      onChangeText={setPurchaseKm}
                      keyboardType="number-pad"
                      placeholder={km.trim() ? km.trim() : '12450'}
                    />
                  </View>
                )}
                <Text style={styles.baselineHint}>
                  {baselineMode === 'service'
                    ? 'We rekenen je eerste planning vanaf deze beurt, zodat de vervaldatums meteen kloppen.'
                    : 'We rekenen je eerste vervalstanden vanaf de aankoop-km en de vervaldatums vanaf vandaag. Laat je het veld leeg, dan gebruiken we je huidige stand.'}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Later invullen"
                onPress={() => void handleSkip()}
                disabled={busy || skipBusy}
                style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.skipLabel}>{skipBusy ? 'Bezig…' : 'Later invullen'}</Text>
              </Pressable>
            </>
          ) : step === 2 ? (
            <>
              <View>
                <Text style={styles.title}>Blijf op de hoogte</Text>
                <Text style={styles.subtitle}>Stap 2 van 3</Text>
              </View>
              <Progress step={2} />

              <View style={styles.prefCard}>
                <View style={styles.prefRow}>
                  <View style={styles.prefCopy}>
                    <Text style={styles.prefTitle}>Onderhoudsherinneringen</Text>
                    <Text style={styles.prefSub}>Zodat je geen beurt mist.</Text>
                  </View>
                  <Toggle
                    value={remindersEnabled}
                    onValueChange={setRemindersEnabled}
                    label="Onderhoudsherinneringen"
                  />
                </View>
                <View style={[styles.prefRow, styles.prefDivider]}>
                  <View style={styles.prefCopy}>
                    <Text style={styles.prefTitle}>Verbruiksmeldingen</Text>
                    <Text style={styles.prefSub}>Als je scooter ineens meer drinkt.</Text>
                  </View>
                  <Toggle
                    value={consumptionEnabled}
                    onValueChange={setConsumptionEnabled}
                    label="Verbruiksmeldingen"
                  />
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Nu niet"
                onPress={skipNotifications}
                style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.secondaryLabel}>Nu niet</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View>
                <Text style={styles.title}>Klaar om te starten</Text>
                <Text style={styles.subtitle}>Stap 3 van 3</Text>
              </View>
              <Progress step={3} />

              <View style={styles.doneCard}>
                <Svg width={72} height={72} viewBox="0 0 72 72" accessibilityLabel="Klaar">
                  <Circle cx="36" cy="36" r="33" stroke={colors.success} strokeWidth={5} fill="none" />
                  <Path
                    d="M21 37L31 47L51 26"
                    stroke={colors.success}
                    strokeWidth={5}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
                <Text style={styles.doneTitle}>Je scooter staat in de garage</Text>
              </View>

              <View style={styles.checkCard}>
                <View style={styles.checkRow}>
                  <View style={styles.prefCopy}>
                    <Text style={styles.checkTitle}>Onderhoud ingepland</Text>
                    <Text style={styles.checkSub}>{plannedSub}</Text>
                  </View>
                  {planned ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Eerste vraag stellen"
                  onPress={() => void handleDone('chat')}
                  disabled={busy}
                  style={({ pressed }) => [
                    styles.checkRow,
                    styles.prefDivider,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <View style={styles.prefCopy}>
                    <Text style={styles.checkTitle}>Eerste vraag stellen</Text>
                    <Text style={styles.checkSub}>Beschrijf wat er mis is</Text>
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>

        <View style={styles.footer}>
          {error ? <ErrorText>{error}</ErrorText> : null}
          {step === 1 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Volgende"
              onPress={goToStep2}
              disabled={busy || skipBusy}
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
            >
              <Text style={styles.primaryLabel}>Volgende</Text>
            </Pressable>
          ) : step === 2 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Volgende"
              onPress={goToStep3}
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
            >
              <Text style={styles.primaryLabel}>Volgende</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Naar mijn scooter"
              onPress={() => void handleDone('home')}
              disabled={busy}
              style={({ pressed }) => [
                styles.primaryBtn,
                busy && { opacity: 0.6 },
                pressed && { opacity: 0.9 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={styles.primaryLabel}>Naar mijn scooter</Text>
              )}
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPadding,
    paddingTop: 28,
    paddingBottom: spacing.l,
    gap: 12,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
  },
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginTop: 4,
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressActive: {
    width: 28,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  progressDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  illustrationCard: {
    backgroundColor: colors.heroBottom,
    borderRadius: radii.l,
    paddingTop: 18,
    paddingBottom: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadows.card,
  },
  fieldLabel: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
    marginBottom: 6,
  },
  textInput: {
    height: 52,
    borderRadius: radii.m,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    fontSize: 16,
    color: colors.text,
    fontFamily: fonts.body,
  },
  kmInput: {},
  extraSection: {
    marginTop: 4,
    paddingTop: spacing.m,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  extraTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  extraLabel: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.m,
    marginBottom: spacing.xs,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  baselineRow: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
  baselinePurchase: { marginTop: spacing.m },
  baselineHint: {
    color: colors.textSubtle,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.s,
  },
  skipBtn: { alignSelf: 'center', minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.m },
  skipLabel: { color: colors.textMuted, fontFamily: fonts.bodyMedium, fontSize: 14 },
  prefCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.l,
    paddingHorizontal: 16,
    paddingVertical: 2,
    ...shadows.card,
  },
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  prefDivider: { borderTopWidth: 1, borderTopColor: colors.borderSoft },
  prefCopy: { flex: 1 },
  prefTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  prefSub: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 17.5,
    color: colors.textMuted,
    marginTop: 3,
  },
  toggle: {
    width: 52,
    height: 32,
    borderRadius: 16,
    padding: 3,
    justifyContent: 'center',
    flexShrink: 0,
  },
  toggleOn: { backgroundColor: colors.primary, alignItems: 'flex-end' },
  toggleOff: { backgroundColor: colors.surfaceHigh, alignItems: 'flex-start' },
  toggleThumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtn: {
    height: 52,
    borderRadius: radii.m,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    color: colors.text,
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    fontWeight: '600',
  },
  doneCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.l,
    paddingHorizontal: 16,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 14,
    ...shadows.card,
  },
  doneTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  checkCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.l,
    paddingHorizontal: 16,
    paddingVertical: 2,
    ...shadows.card,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  checkTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  checkSub: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
    marginTop: 2,
  },
  checkMark: { color: colors.success, fontSize: 16, fontWeight: '700' },
  chevron: { color: colors.textMuted, fontSize: 20, fontWeight: '600', lineHeight: 22 },
  footer: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.s,
    paddingBottom: spacing.m,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    gap: spacing.s,
  },
  primaryBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.glow,
  },
  primaryLabel: {
    color: colors.onPrimary,
    fontSize: 17,
    fontWeight: '700',
    fontFamily: fonts.displayBold,
  },
}));
