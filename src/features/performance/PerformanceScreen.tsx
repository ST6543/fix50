/** Performance tab — Stitch GPS-meter: veiligheidsstrip, telemetry-bento, curve, logboek. */
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNav } from '@/navigation/types';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconTile,
  PageHeadline,
  SectionTitle,
  SegmentSwitch,
  SkeletonScreen,
  type SegmentItem,
} from '@/components/ui';
import { SpeedChart } from '@/components/charts';
import { FadeInView } from '@/components/motion';
import { AlertCircleIcon, FlagIcon, ShieldIcon, TimerIcon } from '@/components/icons';
import * as perfService from '@/services/performance';
import { useScooters } from '@/hooks/useScooters';
import { usePerformanceData } from '@/hooks/useAppData';
import {
  formatDistance,
  formatSeconds,
  formatSpeed,
  scooterContextLabel,
  timeAgo,
} from '@/lib/format';
import { createThemedStyles, colors, fonts, radii, spacing, typography } from '@/theme';

type Nav = AppNav;

/** De drie metrieken achter de segmented control. */
type Metric = 't0_50_s' | 't0_80_s' | 'max_speed_kmh';

const METRIC_SEGMENTS: SegmentItem<Metric>[] = [
  { key: 't0_50_s', label: '0–50' },
  { key: 't0_80_s', label: '0–80' },
  { key: 'max_speed_kmh', label: 'Top' },
];

/** Getal met één decimaal en een Nederlandse komma. */
function metricNumber(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

export default function PerformanceScreen({ embedded = false }: { embedded?: boolean }) {
  const navigation = useNavigation<Nav>();
  const { activeScooter } = useScooters();
  const { runs, loading, refresh } = usePerformanceData();
  const [metric, setMetric] = useState<Metric>('t0_50_s');

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const best50 = perfService.bestRun(runs, 't0_50_s');

  if (loading) return <SkeletonScreen />;

  // Waarden van de gekozen metriek, nieuwste meting eerst (zo komt `runs` binnen).
  const metricRuns = runs
    .map((run) => ({ run, value: run[metric] }))
    .filter((row): row is { run: (typeof runs)[number]; value: number } => row.value !== null && row.value !== undefined);
  const lowerIsBetter = metric !== 'max_speed_kmh';
  const record = metricRuns.reduce<{ run: (typeof runs)[number]; value: number } | null>((best, row) => {
    if (!best) return row;
    const better = lowerIsBetter ? row.value < best.value : row.value > best.value;
    return better ? row : best;
  }, null);
  // Delta-chip: laatste meting tegenover de meting daarvoor.
  const delta = metricRuns.length >= 2 ? metricRuns[0]!.value - metricRuns[1]!.value : null;
  const deltaIsGood = delta === null || delta === 0 ? null : lowerIsBetter ? delta < 0 : delta > 0;
  const valueText = record ? metricNumber(record.value) : '—';
  const unitText = metric === 'max_speed_kmh' ? 'km/u' : 's';
  const deltaText =
    delta === null
      ? null
      : `${delta > 0 ? '+' : '−'}${metricNumber(Math.abs(delta))} ${unitText}`;
  const captionText = record
    ? `record · ${timeAgo(record.run.created_at)}${deltaText ? ' · t.o.v. vorige meting' : ''}`
    : 'Nog geen meting voor deze waarde';

  return (
    <SafeAreaView style={styles.safe} edges={embedded ? [] : ['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Kop zonder de tabnaam te herhalen: het segment heet al "GPS-test". */}
        <PageHeadline
          eyebrow={scooterContextLabel(activeScooter)}
          title="Metingen"
          sub="Meet 0–50, 0–80 en topsnelheid — als indicatie, niet als labwaarde."
        />

        {/* Veiligheidsstrip */}
        <FadeInView>
          <Card style={styles.safety}>
            <IconTile tone="neutral" size={30} radius={9}>
              <AlertCircleIcon size={16} color={colors.textMuted} />
            </IconTile>
            <Text style={styles.safetyText}>
              <Text style={styles.safetyStrong}>Veiligheid eerst: </Text>
              meet uitsluitend op afgesloten terrein. Bedien niet tijdens het rijden.
            </Text>
          </Card>
        </FadeInView>

        {/* Metriek-kaart: segmented control met delta-chip in plaats van stat-tegels */}
        {runs.length > 0 ? (
          <FadeInView index={1}>
            <Card style={styles.metricCard}>
              <SegmentSwitch segments={METRIC_SEGMENTS} value={metric} onChange={setMetric} />
              <View style={styles.metricValueRow}>
                <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>
                  {valueText}
                </Text>
                <Text style={styles.metricUnit}>{unitText}</Text>
                {deltaText ? (
                  <View
                    style={[
                      styles.deltaChip,
                      deltaIsGood === null
                        ? styles.deltaChipNeutral
                        : deltaIsGood
                          ? styles.deltaChipSuccess
                          : styles.deltaChipWarning,
                    ]}
                  >
                    <Text
                      style={[
                        styles.deltaLabel,
                        deltaIsGood === null
                          ? styles.deltaNeutral
                          : deltaIsGood
                            ? styles.deltaSuccess
                            : styles.deltaWarning,
                      ]}
                    >
                      {deltaText}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.metricCaption} numberOfLines={1}>
                {captionText}
              </Text>
            </Card>
          </FadeInView>
        ) : null}

        {/* Acceleratiecurve van de beste run */}
        {best50 && best50.points && best50.points.length > 4 ? (
          <FadeInView index={2}>
            <Card style={styles.curve}>
              <View style={styles.curveHead}>
                <Text style={typography.eyebrow}>Acceleratiecurve (V/T)</Text>
                <Text style={styles.curveTag}>{formatSeconds(best50.t0_50_s, 1)} RUN</Text>
              </View>
              <SpeedChart points={best50.points} height={110} />
            </Card>
          </FadeInView>
        ) : null}

        {/* Primaire sprintknop */}
        <FadeInView index={3}>
          <Button
            label="START SPRINT TEST"
            icon={<FlagIcon size={17} color={colors.onPrimary} />}
            onPress={() => navigation.navigate('PerformanceRun')}
          />
        </FadeInView>

        {/* GPS-nauwkeurigheid */}
        {runs.length > 0 ? (
          <FadeInView index={4}>
            <Text style={styles.note}>
              Telefoon-GPS is niet zo nauwkeurig als professionele meetapparatuur (±5 m). Zie metingen als indicatie.
            </Text>
          </FadeInView>
        ) : null}

        {/* Recente metingen */}
        <FadeInView index={5}>
          <SectionTitle>Recente metingen</SectionTitle>
          {runs.length === 0 ? (
            <EmptyState
              icon={FlagIcon}
              title="Nog geen meting gedaan"
              subtitle="Meet 0–50, 0–80 en topsnelheid op een veilige plek."
            />
          ) : (
            // Eén kaart met rijen en dunne scheidingen, zoals in het ontwerp —
            // niet per meting een eigen kaart.
            <Card style={styles.runsCard}>
              {runs.slice(0, 8).map((r, ri, shown) => (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('PerformanceResult', { runId: r.id })}
                  style={({ pressed }) => [
                    styles.runRow,
                    ri < shown.length - 1 && styles.runDivider,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <IconTile tone="neutral" size={32} radius={9}>
                    <TimerIcon size={16} color={colors.textMuted} />
                  </IconTile>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.runMain} numberOfLines={1}>
                      0–50 in <Text style={styles.runStrong}>{formatSeconds(r.t0_50_s, 1)}</Text> · Top{' '}
                      <Text style={styles.runStrong}>{formatSpeed(r.max_speed_kmh)}</Text>
                    </Text>
                    <Text style={styles.runMeta} numberOfLines={1}>
                      {timeAgo(r.created_at)} · {formatDistance(r.distance_m)}
                    </Text>
                  </View>
                  <Badge
                    label={r.gps_quality}
                    tone={r.gps_quality === 'goed' ? 'success' : r.gps_quality === 'matig' ? 'warning' : 'danger'}
                  />
                </Pressable>
              ))}
            </Card>
          )}
        </FadeInView>

        {runs.length > 0 ? (
          <Button label="Alle metingen" variant="secondary" onPress={() => navigation.navigate('PerformanceHistory')} />
        ) : null}

        {/* Privacy-voetnoot */}
        <View style={styles.privacy}>
          <ShieldIcon size={14} color={colors.textMuted} />
          <Text style={styles.privacyText}>Alleen snelheidspunten opgeslagen, geen routes. Privacy gewaarborgd.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.m },
  safety: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, padding: spacing.m },
  safetyText: { flex: 1, color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17 },
  safetyStrong: { color: colors.text, fontFamily: fonts.bodySemiBold, fontWeight: '600' },
  metricCard: { gap: spacing.m },
  metricValueRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.s },
  metricValue: {
    fontFamily: fonts.displayBold,
    fontSize: 44,
    lineHeight: 48,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -1.2,
  },
  metricUnit: {
    color: colors.textMuted,
    fontFamily: fonts.display,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 8,
  },
  /** Delta-chip: groen = verbeterd, geel = verslechterd, neutraal = gelijk. */
  deltaChip: {
    marginLeft: 'auto',
    marginBottom: 8,
    paddingHorizontal: spacing.m,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  deltaChipSuccess: { backgroundColor: colors.successSubtle, borderColor: colors.successBorder },
  deltaChipWarning: { backgroundColor: colors.warningSubtle, borderColor: colors.warningBorder },
  deltaChipNeutral: { backgroundColor: colors.surfaceAlt, borderColor: colors.borderSoft },
  deltaLabel: { fontFamily: fonts.display, fontSize: 12.5, fontWeight: '700' },
  deltaSuccess: { color: colors.success },
  deltaWarning: { color: colors.warning },
  deltaNeutral: { color: colors.textMuted },
  metricCaption: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5 },
  curve: { gap: spacing.s },
  curveHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  curveTag: { color: colors.textMuted, fontFamily: fonts.display, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.4 },
  note: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17 },
  runsCard: { padding: 0, overflow: 'hidden' },
  runRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    minHeight: 58,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
  },
  runDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  runMain: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13 },
  runStrong: { color: colors.text, fontFamily: fonts.display, fontWeight: '700' },
  runMeta: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, marginTop: 1 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingHorizontal: 2, paddingVertical: spacing.xs },
  privacyText: { flex: 1, color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17 },
}));
