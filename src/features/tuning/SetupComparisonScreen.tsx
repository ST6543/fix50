/** Setups vergelijken — verschillen naast elkaar zien. */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNav } from '@/navigation/types';

import { Badge, Card, EmptyState, LoadError, Loading, SectionTitle } from '@/components/ui';
import { ScaleIcon } from '@/components/icons';
import { calculateCvt, cvtSpeedLabel, cvtStateFromSetupParts, SETUP_NUMERIC_KEYS } from '@/lib/afstel';
import { applyCalibration, calibrateModel } from '@/lib/model-calibration';
import * as perfService from '@/services/performance';
import { useScooters } from '@/hooks/useScooters';
import * as tuningService from '@/services/tuning';
import { createThemedStyles, colors, fonts, spacing } from '@/theme';
import type { PerformanceRun, TuningSetup } from '@/types';

type Nav = AppNav;

export default function SetupComparisonScreen() {
  const navigation = useNavigation<Nav>();
  const { activeScooter } = useScooters();
  const [setups, setSetups] = useState<TuningSetup[]>([]);
  const [runs, setRuns] = useState<PerformanceRun[]>([]);
  const [aId, setAId] = useState<string | null>(null);
  const [bId, setBId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** Een mislukte query is geen lege setup-lijst — die laten we zien. */
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    if (!activeScooter) {
      setLoading(false);
      return;
    }
    setFailed(false);
    Promise.all([
      tuningService.listSetups(activeScooter.id),
      perfService.listRuns(100, activeScooter.id),
    ])
      .then(([s, r]) => {
        setSetups(s);
        setRuns(r);
        setAId(s[0]?.id ?? null);
        setBId(s[1]?.id ?? null);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [activeScooter]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (loading) return <Loading label="Setups laden…" />;

  if (failed) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <LoadError
          title="Setups niet geladen"
          subtitle="Je opstellingen en metingen konden niet worden opgehaald. Controleer je verbinding en probeer het opnieuw."
          onRetry={() => {
            setLoading(true);
            load();
          }}
        />
      </SafeAreaView>
    );
  }

  const a = setups.find((s) => s.id === aId) ?? null;
  const b = setups.find((s) => s.id === bId) ?? null;

  if (!activeScooter || setups.length < 1) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <EmptyState
          icon={ScaleIcon}
          title="Sla eerst minimaal twee setups op"
          subtitle="Daarna kun je ze hier naast elkaar leggen."
          actionLabel="Naar tuning"
          onAction={() => navigation.goBack()}
        />
      </SafeAreaView>
    );
  }

  const hidden = new Set<string>(SETUP_NUMERIC_KEYS);
  const allKeys = Array.from(new Set([...Object.keys(a?.parts ?? {}), ...Object.keys(b?.parts ?? {})])).filter(
    (k) => !hidden.has(k),
  );
  const differences = allKeys.filter((k) => String(a?.parts[k] ?? '') !== String(b?.parts[k] ?? ''));

  // Voorspelde score per opstelling, uit dezelfde rekenregels als de Afstelhulp.
  const predA = a ? calculateCvt(cvtStateFromSetupParts(a.parts)) : null;
  const predB = b ? calculateCvt(cvtStateFromSetupParts(b.parts)) : null;
  // ── Modelijking: voorspelling vs. echte GPS-metingen ──────────
  const usableRuns = runs.filter((r) => r.setup_id && r.max_speed_kmh !== null && r.gps_quality !== 'slecht');
  const pairs = usableRuns.flatMap((r) => {
    const s = setups.find((x) => x.id === r.setup_id);
    if (!s || r.max_speed_kmh === null) return [];
    return [{ predicted: calculateCvt(cvtStateFromSetupParts(s.parts)).topSpeed, measured: r.max_speed_kmh }];
  });
  const accuracy = calibrateModel(pairs);

  const measuredFor = (setupId: string | null) => {
    const list = usableRuns.filter((r) => r.setup_id === setupId).map((r) => r.max_speed_kmh as number);
    if (list.length === 0) return null;
    return { avg: list.reduce((x, y) => x + y, 0) / list.length, count: list.length };
  };

  const winner =
    a && b && predA && predB
      ? predA.balanceScore > predB.balanceScore ||
        (predA.balanceScore === predB.balanceScore && predA.topSpeed > predB.topSpeed)
        ? { name: a.name, model: predA }
        : { name: b.name, model: predB }
      : null;

  function Side({
    title,
    selected,
    onSelect,
  }: {
    title: string;
    selected: string | null;
    onSelect: (id: string) => void;
  }) {
    return (
      <View style={{ flex: 1 }}>
        <Text style={styles.sideTitle}>{title}</Text>
        {setups.map((s) => (
          <Text
            key={s.id}
            onPress={() => onSelect(s.id)}
            style={[styles.sideOption, selected === s.id && styles.sideOptionActive]}
          >
            {s.name}
          </Text>
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Card>
          <View style={styles.pickersRow}>
            <Side title="Setup A" selected={aId} onSelect={setAId} />
            <Side title="Setup B" selected={bId} onSelect={setBId} />
          </View>
        </Card>

        {a && b && predA && predB ? (
          <Card style={styles.predCard}>
            <Text style={styles.predTitle}>VOORSPELLING</Text>
            <Text style={styles.predSub}>Wat de rekenregels verwachten — vóór je gaat rijden.</Text>
            <View style={styles.predHeadRow}>
              <Text style={styles.predLabel} />
              <Text style={styles.predColName} numberOfLines={1}>
                {a.name}
              </Text>
              <Text style={styles.predColName} numberOfLines={1}>
                {b.name}
              </Text>
            </View>
            {[
              {
                label: 'Launch',
                av: `${predA.launchScore.toFixed(1)}/10`,
                bv: `${predB.launchScore.toFixed(1)}/10`,
                aWins: predA.launchScore > predB.launchScore,
                bWins: predB.launchScore > predA.launchScore,
              },
              {
                label: 'Balans',
                av: `${predA.balanceScore.toFixed(1)}/10`,
                bv: `${predB.balanceScore.toFixed(1)}/10`,
                aWins: predA.balanceScore > predB.balanceScore,
                bWins: predB.balanceScore > predA.balanceScore,
              },
              {
                label: 'Shift-toeren',
                av: `${Math.round(predA.shiftRpm)} rpm`,
                bv: `${Math.round(predB.shiftRpm)} rpm`,
                aWins: false,
                bWins: false,
              },
              {
                label: 'Top (schatting)',
                av: cvtSpeedLabel(predA.topSpeed),
                bv: cvtSpeedLabel(predB.topSpeed),
                aWins: predA.topSpeed > predB.topSpeed,
                bWins: predB.topSpeed > predA.topSpeed,
              },
            ].map((row) => (
              <View key={row.label} style={styles.predRow}>
                <Text style={styles.predLabel}>{row.label}</Text>
                <Text style={[styles.predVal, row.aWins && styles.predWin]}>{row.av}</Text>
                <Text style={[styles.predVal, row.bWins && styles.predWin]}>{row.bv}</Text>
              </View>
            ))}
            <View style={styles.divider} />
            <View style={styles.predVerdictRow}>
              <Badge label="BESTE UIT DE BUS" tone="success" />
              <Text style={styles.predWinner} numberOfLines={1}>
                {winner?.name ?? '—'}
              </Text>
            </View>
            <Text style={styles.hint}>
              {winner
                ? `${winner.model.verdict} · ${winner.model.advice}`
                : 'Kies twee setups om een voorspelling te zien.'}
            </Text>
            <Text style={styles.predNote}>
              Schatting op basis van rolgewicht, drukveer, snaar en powerband. Een testrit blijft de echte meting.
            </Text>
          </Card>
        ) : null}

        {a && b && predA && predB ? (
          <Card style={styles.predCard}>
            <Text style={styles.predTitle}>MODEL IJKING</Text>
            <Text style={styles.predSub}>Voorspelling vergeleken met je eigen GPS-testritten.</Text>
            {accuracy.samples === 0 ? (
              <Text style={styles.hint}>
                Nog geen testrit gekoppeld aan een opstelling. Rijd een GPS-test met een opgeslagen setup — daarna rekent
                Fix50 hier uit hoeveel het model ernaast zit.
              </Text>
            ) : (
              <>
                <View style={styles.calibRow}>
                  <Badge
                    label={`${accuracy.samples} meting${accuracy.samples === 1 ? '' : 'en'}`}
                    tone={accuracy.confidence === 'hoog' ? 'success' : accuracy.confidence === 'gemiddeld' ? 'warning' : 'neutral'}
                  />
                  <Badge label={`model voorspelt ${accuracy.bias}`} tone="info" />
                  <Badge label={`±${accuracy.meanAbsErrorPct}%`} tone="neutral" />
                </View>
                <Text style={styles.hint}>{accuracy.label}</Text>
                <View style={styles.divider} />
                {[
                  { setup: a, pred: predA },
                  { setup: b, pred: predB },
                ].map(({ setup, pred }) => {
                  const cal = applyCalibration(pred.topSpeed, accuracy);
                  const meas = measuredFor(setup.id);
                  return (
                    <View key={setup.id} style={styles.calibSetupRow}>
                      <Text style={styles.calibSetupName} numberOfLines={1}>
                        {setup.name}
                      </Text>
                      <Text style={styles.calibLine}>
                        {`voorspeld ${Math.round(pred.topSpeed)} km/u`}
                        {cal.calibrated ? ` · bijgesteld ${cal.low}–${cal.high}` : ''}
                      </Text>
                      <Text style={[styles.calibLine, meas ? styles.calibMeasured : null]}>
                        {meas
                          ? `gemeten ${meas.avg.toFixed(1)} km/u gemiddeld (${meas.count} run${meas.count === 1 ? '' : 's'})`
                          : 'nog geen eigen meting'}
                      </Text>
                    </View>
                  );
                })}
                <Text style={styles.predNote}>
                  De bijstelling is een correctie op een schatting, geen meting. Meer runs = smallere band; onder de 3 runs
                  blijft het een grove indicatie.
                </Text>
              </>
            )}
          </Card>
        ) : null}

        <SectionTitle>{differences.length} verschillen</SectionTitle>
        {a && b ? (
          <>
            {differences.map((k) => (
              <Card key={k} style={styles.diffCard}>
                <Text style={styles.diffKey}>{k}</Text>
                <View style={styles.diffRow}>
                  <Text style={styles.diffValue}>{String(a.parts[k] ?? '—')}</Text>
                  <Text style={styles.arrow}>→</Text>
                  <Text style={[styles.diffValue, { color: colors.primary }]}>{String(b.parts[k] ?? '—')}</Text>
                </View>
              </Card>
            ))}
            {allKeys
              .filter((k) => !differences.includes(k))
              .map((k) => (
                <Card key={k} style={styles.sameCard}>
                  <Text style={styles.sameText}>
                    {k}: {String(a.parts[k] ?? '—')} (gelijk)
                  </Text>
                </Card>
              ))}
          </>
        ) : (
          <Text style={styles.hint}>Kies twee setups om te vergelijken.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: spacing.xxl },
  pickersRow: { flexDirection: 'row', gap: spacing.l },
  sideTitle: { color: colors.primary, fontWeight: '800', marginBottom: spacing.s },
  sideOption: { color: colors.textMuted, paddingVertical: spacing.xs, fontSize: 15 },
  sideOptionActive: { color: colors.text, fontWeight: '700' },
  diffCard: { marginBottom: spacing.m },
  diffKey: { color: colors.textMuted, fontSize: 13 },
  diffRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: 2 },
  diffValue: { color: colors.text, fontWeight: '800', fontSize: 17 },
  arrow: { color: colors.textMuted },
  sameCard: { marginBottom: spacing.s, opacity: 0.7 },
  sameText: { color: colors.textMuted, fontSize: 13 },
  hint: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.l },
  divider: { height: 1, backgroundColor: colors.borderSoft, marginTop: spacing.m, marginBottom: spacing.s },
  predCard: { marginBottom: spacing.m },
  predTitle: { color: colors.text, fontSize: 15, fontWeight: '700', fontFamily: fonts.display, textTransform: 'uppercase' },
  predSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  predHeadRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.m },
  predRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  predLabel: { flex: 1.2, color: colors.textMuted, fontSize: 12 },
  predColName: { flex: 1, color: colors.text, fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  predVal: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '700', textAlign: 'center', fontFamily: fonts.display },
  predWin: { color: colors.success },
  predVerdictRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
  predWinner: { color: colors.text, fontSize: 15, fontWeight: '700', fontFamily: fonts.display, flexShrink: 1 },
  predNote: { color: colors.textSubtle, fontSize: 11, marginTop: spacing.s, lineHeight: 16 },
  calibRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.m },
  calibSetupRow: { marginTop: spacing.m },
  calibSetupName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  calibLine: { color: colors.textMuted, fontSize: 12.5, marginTop: 2 },
  calibMeasured: { color: colors.success, fontWeight: '600' },
}));
