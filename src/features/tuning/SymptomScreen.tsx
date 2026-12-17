/** Symptoom-diagnose — kies wat je merkt en krijg een mengselrichting met schaal. */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, PageHeadline } from '@/components/ui';
import { useScooters } from '@/hooks/useScooters';
import { useTuningData } from '@/hooks/useAppData';
import * as tuningService from '@/services/tuning';
import { MIXTURE_SYMPTOMS } from '@/lib/afstel';
import { createThemedStyles, colors, fonts, layout, radii, spacing } from '@/theme';

type SymptomKey = (typeof MIXTURE_SYMPTOMS)[number]['id'];

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const found = value.replace(',', '.').match(/-?\d+(?:\.\d+)?/);
  if (!found) return null;
  const parsed = Number(found[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function SymptomScreen() {
  const { setup, activeScooter } = useScooters();
  const { setups, refresh } = useTuningData();
  const [selected, setSelected] = useState<SymptomKey>('hakkelt-volgas');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const symptom = MIXTURE_SYMPTOMS.find((s) => s.id === selected) ?? MIXTURE_SYMPTOMS[0]!;

  async function applyToSetup() {
    if (!activeScooter) {
      setNote('Voeg eerst een scooter toe om dit toe te passen.');
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const active = setups.find((s) => s.is_active) ?? (await tuningService.getActiveSetup(activeScooter.id));
      if (!active) {
        setNote('Geen actieve setup — sla eerst een testopstelling op in de Afstelhulp.');
        return;
      }
      const parts = { ...(active.parts ?? {}) };
      const wanted = symptom.part.toLowerCase();
      const existingKey = Object.keys(parts).find((k) => k.toLowerCase() === wanted);
      const key = existingKey ?? symptom.part;
      const fromSetup =
        symptom.part === 'Hoofdsproeier'
          ? (setup?.hoofdsproeier ?? null)
          : (setup?.stationairsproeier ?? null);
      const current = parseNumber(parts[key]) ?? parseNumber(fromSetup);
      if (current === null) {
        setNote(`Vul eerst een ${symptom.part.toLowerCase()} in je setup in.`);
        return;
      }
      const next = symptom.part === 'Hoofdsproeier'
        ? Math.min(140, Math.max(55, current + symptom.delta))
        : Math.min(60, Math.max(28, current + symptom.delta));
      if (next === current) {
        setNote(`${symptom.part} staat al op de grens van het advies (${current}).`);
        return;
      }
      parts[key] = next;
      await tuningService.updateSetup(active.id, { parts });
      await tuningService.addChange({
        scooterId: activeScooter.id,
        setupId: active.id,
        part: symptom.part,
        oldValue: String(current),
        newValue: String(next),
        result: symptom.title,
        notes: `Symptoom-diagnose: ${symptom.label}`,
      });
      await refresh({ force: true });
      setNote(`Toegepast op "${active.name}": ${symptom.part} ${current} → ${next}.`);
    } catch {
      setNote('Toepassen mislukt — controleer je verbinding en probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeadline title="Symptoom" sub="Wat merk je? Je krijgt een afstelrichting." />

        <View style={styles.chips}>
          {MIXTURE_SYMPTOMS.map((s) => {
            const active = s.id === selected;
            return (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                accessibilityLabel={s.label}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setSelected(s.id);
                  setNote(null);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Card style={styles.card}>
          <Text style={styles.eyebrow}>Voorgestelde richting</Text>
          <Text style={styles.title}>{symptom.title}</Text>

          <View style={styles.scaleTrack}>
            <View style={styles.scaleArm} />
            <View style={styles.scaleGoed} />
            <View style={styles.scaleRijk} />
            <View style={[styles.knob, { left: `${symptom.position}%` as unknown as number }]} />
          </View>
          <View style={styles.scaleLabels}>
            <Text style={styles.scaleLabel}>Te arm</Text>
            <Text style={styles.scaleLabel}>Goed</Text>
            <Text style={styles.scaleLabel}>Te rijk</Text>
          </View>

          <Text style={styles.advice}>{symptom.advice}</Text>
        </Card>

        <View style={{ flex: 1 }} />

        {note ? <Text style={styles.note}>{note}</Text> : null}
        <Button label="Pas toe op setup" onPress={applyToSetup} loading={busy} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: layout.screenPadding, paddingTop: spacing.l, paddingBottom: spacing.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.m },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySubtle, borderWidth: 1.5, borderColor: colors.primary },
  chipText: { color: colors.text, fontFamily: fonts.bodySemiBold, fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: colors.primary },
  card: { borderRadius: 22, padding: layout.cardPadding },
  eyebrow: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13 },
  title: {
    color: colors.warning,
    fontFamily: fonts.displayBold,
    fontSize: 19,
    fontWeight: '700',
    marginTop: spacing.xs,
    marginBottom: spacing.m,
  },
  scaleTrack: { flexDirection: 'row', height: 14, borderRadius: radii.s, overflow: 'hidden', position: 'relative' },
  scaleArm: { flex: 1, backgroundColor: colors.info },
  scaleGoed: { flex: 2, backgroundColor: colors.success },
  scaleRijk: { flex: 1, backgroundColor: colors.primary },
  knob: {
    position: 'absolute',
    top: -2,
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: colors.background,
    borderWidth: 3,
    borderColor: colors.text,
  },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.s },
  scaleLabel: { color: colors.textMuted, fontSize: 12 },
  advice: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginTop: spacing.m },
  note: { color: colors.success, fontSize: 13, fontWeight: '600', marginBottom: spacing.s },
}));
