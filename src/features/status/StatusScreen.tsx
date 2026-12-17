/**
 * Status-overzicht — ontwerp "FIX50 — Ontwerp": ring met hoeveel
 * onderhoudsitems op schema zijn en kaarten voor wat aandacht vraagt.
 * Alle cijfers en teksten komen uit de bestaande hooks en libs.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNav } from '@/navigation/types';

import { EmptyState, Ring, SkeletonScreen } from '@/components/ui';
import { AlertCircleIcon, MotoIcon, WrenchIcon } from '@/components/icons';
import { useScooters } from '@/hooks/useScooters';
import { useMaintenanceData, usePerformanceData, useTuningData } from '@/hooks/useAppData';
import { buildWeekForecast } from '@/services/maintenance';
import { computeFuelStats, listFuelLogs, type FuelStats } from '@/services/fuel';
import {
  buildMaintenancePlan,
  planDueShort,
  summarizePlan,
  type PlanEntry,
} from '@/lib/maintenance-plan';
import { buildInsights } from '@/lib/insights';
import { formatKm } from '@/lib/format';
import { createThemedStyles, colors, fonts, layout, radii, shadows, spacing } from '@/theme';

type Nav = AppNav;

function weeksLabel(days: number): string {
  const weeks = Math.max(1, Math.round(days / 7));
  return `${weeks} ${weeks === 1 ? 'week' : 'weken'}`;
}

/** Korte statusregel onder een onderhoudstaak. */
function taskStatusLine(entry: PlanEntry): string {
  if (entry.status === 'te laat') return `Te laat · ${planDueShort(entry)}`;
  if (entry.daysLeft !== null && entry.daysLeft > 0) {
    return `Verloopt over ${weeksLabel(entry.daysLeft)}.`;
  }
  if (entry.remainingKm !== null && entry.remainingKm > 0) {
    return `Nog ${formatKm(entry.remainingKm)} te rijden.`;
  }
  return `Verloopt ${planDueShort(entry)}.`;
}

export default function StatusScreen() {
  const navigation = useNavigation<Nav>();
  const { activeScooter, loading: scootersLoading } = useScooters();
  const {
    items,
    schedules,
    km,
    loading: dataLoading,
    error: failed,
    refresh,
  } = useMaintenanceData();
  const { setups } = useTuningData();
  const { runs } = usePerformanceData();
  const [fuelStats, setFuelStats] = useState<FuelStats | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      if (!activeScooter) {
        setFuelStats(null);
        return;
      }
      let alive = true;
      listFuelLogs(activeScooter.id, 50)
        .then((logs) => {
          if (alive) setFuelStats(computeFuelStats(logs));
        })
        .catch(() => {
          if (alive) setFuelStats(null);
        });
      return () => {
        alive = false;
      };
    }, [activeScooter, refresh]),
  );

  const forecast = useMemo(
    () =>
      activeScooter
        ? buildWeekForecast(schedules, items, km, activeScooter.avg_km_per_week)
        : [],
    [activeScooter, schedules, items, km],
  );
  const insights = useMemo(
    () =>
      activeScooter
        ? buildInsights({
            fuel: fuelStats,
            forecast,
            runs,
            setupNames: Object.fromEntries(setups.map((setup) => [setup.id, setup.name])),
          })
            // Onderhoud staat hieronder al als eigen taakkaart.
            .filter((insight) => insight.severity !== 'info' && insight.kind !== 'onderhoud')
        : [],
    [activeScooter, fuelStats, forecast, runs, setups],
  );
  const plan = useMemo(
    () =>
      buildMaintenancePlan({
        items,
        schedules,
        currentKm: km,
        fuelSystem: activeScooter?.fuel_system ?? null,
      }),
    [items, schedules, km, activeScooter],
  );
  const summary = useMemo(() => summarizePlan(plan), [plan]);
  const attentionTasks = useMemo(() => plan.filter((entry) => entry.status !== 'gepland'), [plan]);
  const onTrackCount = Math.max(0, summary.total - summary.overdue - summary.soon);
  const progress = summary.total > 0 ? onTrackCount / summary.total : 0;
  const attentionCount = insights.length + attentionTasks.length;

  if (scootersLoading || dataLoading) return <SkeletonScreen />;

  if (!activeScooter) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <EmptyState
          icon={MotoIcon}
          title="Voeg eerst je brommer toe"
          subtitle="Status wordt per voertuig bijgehouden. Zonder scooter weet de app niet welk blok je hebt."
          actionLabel="Brommer toevoegen"
          onAction={() => navigation.navigate('Scooters')}
        />
      </SafeAreaView>
    );
  }

  if (failed && items.length === 0) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <EmptyState
          icon={AlertCircleIcon}
          tone="danger"
          title="Status niet geladen"
          subtitle="Controleer je verbinding en probeer het opnieuw."
          actionLabel="Opnieuw proberen"
          onAction={() => void refresh({ force: true })}
        />
      </SafeAreaView>
    );
  }

  if (!activeScooter.fuel_system) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <EmptyState
          icon={WrenchIcon}
          title="Plan nog niet beschikbaar"
          subtitle="Vul in of je scooter 2T, 4T of injectie is. Dan weet de app welke onderdelen bij jouw blok horen en wanneer ze aan de beurt zijn."
          actionLabel="Brandstofsysteem instellen"
          onAction={() => navigation.navigate('EditScooter', { scooterId: activeScooter.id })}
        />
      </SafeAreaView>
    );
  }

  const heroColor = attentionCount > 0 ? colors.warning : colors.success;
  const heroTitle =
    attentionCount > 0
      ? `${attentionCount} ${attentionCount === 1 ? 'ding vraagt' : 'dingen vragen'} aandacht`
      : 'Alles is in orde';
  const heroSub =
    summary.total > 0
      ? `${onTrackCount} van ${summary.total} onderhoudsitems ${onTrackCount === 1 ? 'is' : 'zijn'} op schema.`
      : 'Er zijn nog geen onderhoudsitems voor deze scooter.';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View>
          <Text style={styles.title}>Status</Text>
          <Text style={styles.subtitle}>
            {activeScooter.name} · {formatKm(km)}
          </Text>
        </View>

        <View style={styles.hero}>
          <Ring progress={progress} size={84} strokeWidth={9} color={colors.success}>
            <Text style={styles.ringValue}>{onTrackCount}</Text>
          </Ring>
          <View style={styles.heroCopy}>
            <Text style={[styles.heroTitle, { color: heroColor }]}>{heroTitle}</Text>
            <Text style={styles.heroSub}>{heroSub}</Text>
          </View>
        </View>

        {insights.map((insight, index) => (
          <View key={`${insight.kind}-${index}`} style={styles.card}>
            <View style={styles.cardHead}>
              <View
                style={[
                  styles.bar,
                  { backgroundColor: insight.severity === 'risico' ? colors.danger : colors.warning },
                ]}
              />
              <View style={styles.cardCopy}>
                <Text style={styles.cardTitle}>{insight.title}</Text>
                <Text style={styles.cardBody}>{insight.detail}</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open diagnose"
              onPress={() => navigation.navigate('ChatDetail')}
              style={({ pressed }) => [styles.cardBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.cardBtnLabel}>Open diagnose</Text>
            </Pressable>
          </View>
        ))}

        {attentionTasks.map((entry) => {
          const tone = entry.status === 'te laat' ? colors.danger : colors.warning;
          return (
            <View key={entry.schedule.id} style={styles.card}>
              <View style={styles.cardHead}>
                <View style={[styles.bar, { backgroundColor: tone }]} />
                <View style={styles.cardCopy}>
                  <Text style={styles.cardTitle}>{entry.item.name}</Text>
                  <Text style={styles.cardBody}>{taskStatusLine(entry)}</Text>
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Onderhoud registreren: ${entry.item.name}`}
                onPress={() => navigation.navigate('AddMaintenance', { itemId: entry.item.id })}
                style={({ pressed }) => [styles.cardBtn, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.cardBtnLabel}>Onderhoud registreren</Text>
              </Pressable>
            </View>
          );
        })}

        {onTrackCount > 0 || attentionCount === 0 ? (
          <View style={styles.okRow}>
            <Text style={styles.okMark}>✓</Text>
            <Text style={styles.okText}>Alles andere is in orde</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.l,
    paddingBottom: spacing.xxl,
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
    color: colors.textMuted,
    marginTop: 4,
  },
  hero: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.xl,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    ...shadows.card,
  },
  ringValue: {
    fontFamily: fonts.displayBold,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  heroCopy: { flex: 1 },
  heroTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 20,
    fontWeight: '600',
    lineHeight: 26,
  },
  heroSub: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.l,
    padding: 16,
    ...shadows.card,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  bar: { width: 6, borderRadius: 3, alignSelf: 'stretch' },
  cardCopy: { flex: 1 },
  cardTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  cardBody: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginTop: 4,
  },
  cardBtn: {
    marginTop: 12,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.heroBottom,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBtnLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  okRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  okMark: { color: colors.success, fontSize: 16, fontWeight: '700' },
  okText: { fontFamily: fonts.body, fontSize: 14, color: colors.textMuted },
}));
