/** Onderhoud — één plan per scooter: wat komt eraan, over hoeveel km, en wat is te laat. */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNav } from '@/navigation/types';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  SectionTitle,
  SkeletonScreen,
} from '@/components/ui';
import { AlertCircleIcon, ArrowRightIcon, MotoIcon, WrenchIcon } from '@/components/icons';
import { PressableScale } from '@/components/motion';
import { useScooters } from '@/hooks/useScooters';
import { useMaintenanceData } from '@/hooks/useAppData';
import {
  buildMaintenancePlan,
  groupPlan,
  planDueShort,
  summarizePlan,
  type PlanEntry,
} from '@/lib/maintenance-plan';
import { dismissReminder } from '@/services/maintenance';
import { syncLocalMaintenanceReminders } from '@/services/notifications';
import { highestDoneKm, isBelowLastService } from '@/lib/km-history';
import { formatKm } from '@/lib/format';
import { createThemedStyles, colors, fonts, layout, radii, shadows, spacing } from '@/theme';

type Nav = AppNav;

/** Korte statusregel op de taakkaart: "Te laat", "Over 2 weken", "Over 9 weken". */
function taskStatusLabel(entry: PlanEntry): string {
  if (entry.status === 'te laat') return 'Te laat';
  if (entry.daysLeft !== null && entry.daysLeft > 0) {
    const weeks = Math.max(1, Math.round(entry.daysLeft / 7));
    return `Over ${weeks} ${weeks === 1 ? 'week' : 'weken'}`;
  }
  if (entry.remainingKm !== null && entry.remainingKm > 0) {
    return `Nog ${formatKm(entry.remainingKm)}`;
  }
  return planDueShort(entry);
}

function taskTone(entry: PlanEntry): string {
  return entry.status === 'te laat'
    ? colors.danger
    : entry.status === 'binnenkort'
      ? colors.warning
      : colors.success;
}

export default function MaintenanceScreen({ embedded = false }: { embedded?: boolean }) {
  const navigation = useNavigation<Nav>();
  const { activeScooter } = useScooters();
  const {
    items,
    schedules,
    reminders,
    km,
    kmIsEstimated,
    loading,
    error: failed,
    refresh,
  } = useMaintenanceData();
  const [showAll, setShowAll] = useState(false);
  /** Laatst gesynchroniseerde km-stand; voorkomt herhalen bij elke focus. */
  const remSyncedRef = useRef<string | null>(null);

  const fuelSystem = activeScooter?.fuel_system ?? null;

  useFocusEffect(
    useCallback(() => {
      void refresh();
      // Lokale herinneringen volgen de km-stand: één keer per stand en planning.
      if (!activeScooter || schedules.length === 0) return;
      const syncKey = `${activeScooter.id}:${km}:${schedules.length}`;
      if (remSyncedRef.current === syncKey) return;
      remSyncedRef.current = syncKey;
      void syncLocalMaintenanceReminders({
        schedules,
        items,
        currentKm: km,
        fuelSystem: activeScooter.fuel_system,
      }).catch(() => undefined);
    }, [refresh, activeScooter, schedules, items, km]),
  );

  const plan = useMemo(
    () =>
      buildMaintenancePlan({
        items,
        schedules,
        currentKm: km,
        fuelSystem,
      }),
    [items, schedules, km, fuelSystem],
  );
  const groups = useMemo(() => groupPlan(plan), [plan]);
  const summary = useMemo(() => summarizePlan(plan), [plan]);
  /** Laatste beurt met een stand: een lagere km maakt het plan onbetrouwbaar. */
  const lastDoneKm = useMemo(() => highestDoneKm(schedules), [schedules]);
  const kmBehind = isBelowLastService(km, lastDoneKm);
  const planningFromNow = plan.filter((entry) => entry.basis === 'vanaf nu').length;
  const visibleGroups = showAll ? groups : groups.filter((group) => group.key !== 'gepland');
  const topEntries = plan.slice(0, 3);

  async function handleDismiss(id: string, status: 'afgerond' | 'genegeerd') {
    await dismissReminder(id, status).catch(() => undefined);
    await refresh({ force: true });
  }

  if (loading) return <SkeletonScreen />;

  if (!activeScooter) {
    return (
      <SafeAreaView style={styles.safe} edges={embedded ? [] : ['top']}>
        <EmptyState
          icon={MotoIcon}
          title="Voeg eerst je brommer toe"
          subtitle="Onderhoud wordt per voertuig bijgehouden. Zonder scooter weet de app niet welk blok je hebt."
          actionLabel="Brommer toevoegen"
          onAction={() => navigation.navigate('Scooters')}
        />
      </SafeAreaView>
    );
  }

  if (failed && items.length === 0) {
    return (
      <SafeAreaView style={styles.safe} edges={embedded ? [] : ['top']}>
        <EmptyState
          icon={AlertCircleIcon}
          tone="danger"
          title="Onderhoudsplan niet geladen"
          subtitle="Controleer je verbinding en probeer het opnieuw."
          actionLabel="Opnieuw proberen"
          onAction={() => void refresh({ force: true })}
        />
      </SafeAreaView>
    );
  }

  if (!fuelSystem) {
    return (
      <SafeAreaView style={styles.safe} edges={embedded ? [] : ['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <EmptyState
            icon={WrenchIcon}
            title="Plan nog niet beschikbaar"
            subtitle="Vul in of je scooter 2T, 4T of injectie is. Dan weet de app welke onderdelen bij jouw blok horen en wanneer ze aan de beurt zijn."
            actionLabel="Brandstofsysteem instellen"
            onAction={() => navigation.navigate('EditScooter', { scooterId: activeScooter.id })}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const subtitle = kmIsEstimated
    ? `Geschat op ${formatKm(km)}, gebaseerd op je gebruik per week`
    : `${formatKm(km)} · ${fuelSystem}`;

  return (
    <SafeAreaView style={styles.safe} edges={embedded ? [] : ['top', 'bottom']}>
      <ScrollView contentContainerStyle={[styles.content, !embedded && styles.contentStandalone]}>
        <View>
          <Text style={styles.title}>Onderhoud</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>

        {kmBehind && lastDoneKm !== null ? (
          <View style={styles.kmWarn}>
            <Text style={styles.kmWarnTitle}>Stand lager dan je vorige beurt</Text>
            <Text style={styles.kmWarnBody}>
              Je laatste beurt staat op {formatKm(lastDoneKm)}, deze stand is {formatKm(km)}.
              Het plan rekent vanaf je beurt en lijkt daardoor te laat. Werk je kilometerstand
              bij of controleer de invoer.
            </Text>
          </View>
        ) : null}

        {topEntries.map((entry) => {
          const tone = taskTone(entry);
          const status = taskStatusLabel(entry);
          return (
            <View key={entry.schedule.id} style={styles.taskCard}>
              <View style={[styles.taskBar, { backgroundColor: tone }]} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${entry.item.name}, ${status}`}
                onPress={() =>
                  navigation.navigate('MaintenanceDetail', { scheduleId: entry.schedule.id })
                }
                style={({ pressed }) => [styles.taskCopy, pressed && { opacity: 0.75 }]}
              >
                <Text style={styles.taskName} numberOfLines={1}>
                  {entry.item.name}
                </Text>
                <Text style={[styles.taskStatus, { color: tone }]}>{status}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Registreer ${entry.item.name}`}
                onPress={() => navigation.navigate('AddMaintenance', { itemId: entry.item.id })}
                style={({ pressed }) => [styles.registerBtn, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.registerLabel}>Registreer</Text>
              </Pressable>
            </View>
          );
        })}

        {reminders.length > 0 ? (
          <>
            <SectionTitle>Herinneringen</SectionTitle>
            {reminders.map((reminder) => (
              <Card key={reminder.id} style={styles.reminderCard}>
                <View style={styles.reminderHead}>
                  <Badge
                    label={reminder.severity === 'warning' ? 'Te laat' : 'Herinnering'}
                    tone={reminder.severity === 'warning' ? 'danger' : 'warning'}
                  />
                  <Text style={styles.reminderTitle}>{reminder.title}</Text>
                </View>
                <Text style={styles.reminderBody}>{reminder.body}</Text>
                <View style={styles.reminderActions}>
                  <Button
                    label="Gedaan"
                    onPress={() => void handleDismiss(reminder.id, 'afgerond')}
                    style={styles.reminderBtn}
                  />
                  <Button
                    label="Sluiten"
                    variant="ghost"
                    onPress={() => void handleDismiss(reminder.id, 'genegeerd')}
                    style={styles.reminderBtn}
                  />
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {groups.length === 0 ? (
          <EmptyState
            icon={WrenchIcon}
            title="Nog geen plan"
            subtitle="Er zijn nog geen onderhoudsintervallen bekend voor dit voertuig."
          />
        ) : null}

        <View style={styles.linkRow}>
          {summary.total > topEntries.length ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showAll ? 'Toon minder' : `Bekijk alle ${summary.total} items`}
              onPress={() => setShowAll((prev) => !prev)}
              style={({ pressed }) => [styles.linkBtn, pressed && { opacity: 0.75 }]}
            >
              <Text style={styles.linkLabel}>
                {showAll ? 'Toon minder' : `Bekijk alle ${summary.total} items`}
              </Text>
            </Pressable>
          ) : (
            <View />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Onderhoudsgeschiedenis"
            onPress={() => navigation.navigate('MaintenanceHistory')}
            style={({ pressed }) => [styles.linkBtn, pressed && { opacity: 0.75 }]}
          >
            <Text style={styles.historyLabel}>Geschiedenis</Text>
          </Pressable>
        </View>

        {showAll
          ? visibleGroups.map((group) => (
              <View key={group.key}>
                <SectionTitle>{group.title}</SectionTitle>
                <Card style={styles.listCard}>
                  {group.entries.map((entry, index) => (
                    <PressableScale
                      key={entry.schedule.id}
                      accessibilityLabel={`${entry.item.name}, ${planDueShort(entry)}`}
                      onPress={() =>
                        navigation.navigate('MaintenanceDetail', { scheduleId: entry.schedule.id })
                      }
                      style={[
                        styles.planRow,
                        index < group.entries.length - 1 && styles.rowDivider,
                      ]}
                    >
                      <View style={styles.planCopy}>
                        <Text style={styles.planName} numberOfLines={1}>
                          {entry.item.name}
                        </Text>
                        <Text style={styles.planMeta} numberOfLines={1}>
                          {entry.interval}
                          {entry.dueKm !== null ? ` · bij ${formatKm(entry.dueKm)}` : ''}
                        </Text>
                      </View>
                      <View style={styles.planRight}>
                        <Badge
                          label={planDueShort(entry)}
                          tone={
                            entry.status === 'te laat'
                              ? 'danger'
                              : entry.status === 'binnenkort'
                                ? 'warning'
                                : 'neutral'
                          }
                        />
                        <ArrowRightIcon size={13} color={colors.textSubtle} />
                      </View>
                    </PressableScale>
                  ))}
                </Card>
                <Text style={styles.groupHint}>{group.hint}</Text>
              </View>
            ))
          : null}

        {planningFromNow > 0 ? (
          <Text style={styles.footnote}>
            {planningFromNow === 1 ? 'Eén taak is' : `${planningFromNow} taken zijn`} gerekend
            vanaf je huidige kilometerstand, omdat er nog geen beurt is geregistreerd. Zodra je
            een beurt opslaat, rekent het plan vanaf die stand.
          </Text>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Onderhoud registreren"
          onPress={() => navigation.navigate('AddMaintenance')}
          style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
        >
          <Text style={styles.primaryBtnLabel}>Onderhoud registreren</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.s,
    paddingBottom: spacing.l,
    gap: 12,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
  },
  contentStandalone: { paddingTop: 28 },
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
  kmWarn: {
    padding: spacing.m,
    borderRadius: radii.m,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningSubtle,
  },
  kmWarnTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    fontWeight: '600',
    color: colors.warning,
  },
  kmWarnBody: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textMuted,
    marginTop: 2,
  },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.l,
    padding: 16,
    ...shadows.card,
  },
  taskBar: { width: 6, borderRadius: 3, alignSelf: 'stretch' },
  taskCopy: { flex: 1, justifyContent: 'center' },
  taskName: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  taskStatus: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 3,
  },
  registerBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.heroBottom,
    alignItems: 'center',
    justifyContent: 'center',
  },
  registerLabel: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  reminderCard: { marginBottom: 0 },
  reminderHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s },
  reminderTitle: {
    flex: 1,
    fontFamily: fonts.bodySemiBold,
    fontWeight: '700',
    fontSize: 14.5,
    color: colors.text,
  },
  reminderBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  reminderActions: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
  reminderBtn: { minHeight: 42, flex: 1 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s,
  },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  linkLabel: {
    color: colors.primary,
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    fontWeight: '600',
  },
  historyLabel: {
    color: colors.textMuted,
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    fontWeight: '600',
  },
  listCard: { padding: 0, overflow: 'hidden' },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    minHeight: 58,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  planCopy: { flex: 1 },
  planName: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.text,
  },
  planMeta: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: colors.textMuted,
    marginTop: 2,
  },
  planRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, flexShrink: 0 },
  groupHint: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSubtle,
    marginTop: spacing.s,
  },
  footnote: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSubtle,
  },
  footer: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.s,
    paddingBottom: spacing.l,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
  },
  primaryBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.glow,
  },
  primaryBtnLabel: {
    color: colors.onPrimary,
    fontSize: 17,
    fontWeight: '700',
    fontFamily: fonts.displayBold,
  },
}));
