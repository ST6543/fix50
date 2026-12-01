/** Performance tab — Stitch GPS-meter: veiligheidsstrip, telemetry-bento, curve, logboek. */
import React, { useCallback } from 'react';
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
  SkeletonScreen,
} from '@/components/ui';
import { SpeedChart } from '@/components/charts';
import { FadeInView } from '@/components/motion';
import { AlertCircleIcon, FlagIcon, GaugeIcon, ShieldIcon, TimerIcon, TrendingUpIcon } from '@/components/icons';
import * as perfService from '@/services/performance';
import { useScooters } from '@/hooks/useScooters';
import { usePerformanceData } from '@/hooks/useAppData';
import { formatDistance, formatSeconds, formatSpeed, timeAgo } from '@/lib/format';
import { colors, fonts, radii, spacing, typography } from '@/theme';

type Nav = AppNav;

export default function PerformanceScreen({ embedded = false }: { embedded?: boolean }) {
  const navigation = useNavigation<Nav>();
  const { activeScooter } = useScooters();
  const { runs, loading, refresh } = usePerformanceData();

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const best50 = perfService.bestRun(runs, 't0_50_s');
  const best80 = perfService.bestRun(runs, 't0_80_s');
  const bestTop = perfService.bestRun(runs, 'max_speed_kmh');

  if (loading) return <SkeletonScreen />;

  return (
    <SafeAreaView style={styles.safe} edges={embedded ? [] : ['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Kop zonder de tabnaam te herhalen: het segment heet al "GPS-test". */}
        <PageHeadline
          eyebrow={
            activeScooter
              ? [activeScooter.name, activeScooter.engine_type, activeScooter.fuel_system]
                  .filter(Boolean)
                  .join(' · ')
              : 'Metingen'
          }
          title="Sprintmetingen"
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

        {/* Telemetry-bento: beste resultaten */}
        {runs.length > 0 ? (
          <FadeInView index={1}>
            <View style={styles.bento}>
              <View style={styles.bentoCell}>
                <View style={styles.bentoHead}>
                  <Text style={typography.eyebrow}>0–50 km/u</Text>
                  <TimerIcon size={13} color={colors.textMuted} />
                </View>
                <Text style={styles.bentoValue}>{best50 ? formatSeconds(best50.t0_50_s, 1) : '--.-'}</Text>
                <Text style={styles.bentoSub} numberOfLines={1}>
                  record
                </Text>
              </View>
              <View style={styles.bentoCell}>
                <View style={styles.bentoHead}>
                  <Text style={typography.eyebrow}>0–80 km/u</Text>
                  <TrendingUpIcon size={13} color={colors.textMuted} />
                </View>
                <Text style={[styles.bentoValue, !best80 && styles.bentoMuted]}>{best80 ? formatSeconds(best80.t0_80_s, 1) : '--.-'}</Text>
                <Text style={styles.bentoSub} numberOfLines={1}>
                  {best80 ? 'record' : 'nog geen'}
                </Text>
              </View>
              <View style={styles.bentoCell}>
                <View style={styles.bentoHead}>
                  <Text style={typography.eyebrow}>Top</Text>
                  <GaugeIcon size={13} color={colors.textMuted} />
                </View>
                <Text style={styles.bentoValue}>{bestTop ? formatSpeed(bestTop.max_speed_kmh).replace(' km/h', '') : '—'}</Text>
                <Text style={styles.bentoSub} numberOfLines={1}>
                  km/u piek
                </Text>
              </View>
            </View>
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.m },
  safety: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, padding: spacing.m },
  safetyText: { flex: 1, color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17 },
  safetyStrong: { color: colors.text, fontFamily: fonts.bodySemiBold, fontWeight: '600' },
  bento: { flexDirection: 'row', gap: spacing.s },
  bentoCell: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: radii.l,
    padding: spacing.m,
  },
  bentoHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bentoValue: { fontFamily: fonts.displayBold, fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 4, letterSpacing: -0.3 },
  bentoMuted: { color: colors.textMuted },
  bentoSub: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11.5, marginTop: 2 },
  curve: { gap: spacing.s },
  curveHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  curveTag: { color: colors.textMuted, fontFamily: fonts.display, fontSize: 12.5, fontWeight: '600', letterSpacing: 0.4 },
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
  runStrong: { color: colors.text, fontFamily: fonts.display, fontWeight: '600' },
  runMeta: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, marginTop: 1 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingHorizontal: 2, paddingVertical: spacing.xs },
  privacyText: { flex: 1, color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17 },
});
