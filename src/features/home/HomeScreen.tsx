/** Home-dashboard — Dribbble "Automind"-stijl: voertuig-hero, twee gauges, diagnostische tegels, diagnose-knop. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import Svg, { Circle } from 'react-native-svg';
import type { AppNav, TabNav } from '@/navigation/types';

import {
  Badge,
  Button,
  Card,
  Eyebrow,
  IconTile,
  PageHeadline,
  SectionTitle,
  SkeletonScreen,
} from '@/components/ui';
import { SpeedChart } from '@/components/charts';
import { PhotoCropModal, type CropSource } from '@/features/home/PhotoCropModal';
import SyncBanner from '@/components/SyncBanner';
import { FadeInView } from '@/components/motion';
import { notifyDeterioration } from '@/services/notifications';
import { CameraIcon, ChevronRightIcon, GaugeIcon, MotoIcon, WarningIcon, DropletIcon, ClipboardIcon } from '@/components/icons';
import { useAuth } from '@/hooks/useAuth';
import { useScooters } from '@/hooks/useScooters';
import { useMaintenanceData, usePerformanceData, useTuningData } from '@/hooks/useAppData';
import * as scootersService from '@/services/scooters';
import { buildWeekOverview, buildWeekForecast } from '@/services/maintenance';
import { computeFuelStats, listFuelLogs, type FuelStats } from '@/services/fuel';
import { buildInsights, applyAiVerwoording, type Insight, type AiVerwoordingItem } from '@/lib/insights';
import { fetchAiVerwoording } from '@/services/ai-insights';
import { formatKmShort, longDateLabel, timeAgo } from '@/lib/format';
import { colors, fonts, layout, radii, spacing, typography } from '@/theme';

type Nav = AppNav;

/** Begroeting op basis van het uur van de dag — geen data, puur presentatie. */
function greetingFor(date: Date): string {
  const h = date.getHours();
  if (h < 6) return 'Goedenacht';
  if (h < 12) return 'Goedemorgen';
  if (h < 18) return 'Goedemiddag';
  return 'Goedenavond';
}

/** Cirkelvormige gauge (Automind-stijl): ring met voortgang + centrale waarde. */
function CircularGauge({
  value,
  unit,
  label,
  progress,
  color = colors.primary,
}: {
  value: string;
  unit: string;
  label: string;
  progress: number; // 0..1
  color?: string;
}) {
  const size = 108;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, progress));
  const dash = c * clamped;
  return (
    <View style={gaugeStyles.wrap}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.surfaceAlt} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${dash} ${c - dash}`}
          strokeLinecap="round"
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <View style={gaugeStyles.center} pointerEvents="none">
        <Text style={gaugeStyles.value} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        <Text style={gaugeStyles.unit}>{unit}</Text>
      </View>
      <Text style={gaugeStyles.label}>{label}</Text>
    </View>
  );
}

const gaugeStyles = StyleSheet.create({
  wrap: { alignItems: 'center', flex: 1 },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 22, alignItems: 'center', justifyContent: 'center' },
  value: { fontFamily: fonts.displayBold, fontSize: 18, fontWeight: '700', color: colors.text, letterSpacing: -0.4 },
  unit: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 10.5, marginTop: 1 },
  label: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11.5, marginTop: spacing.s, textAlign: 'center' },
});

export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const tabNav = useNavigation<TabNav>();
  const { profile } = useAuth();
  const { activeScooter, loading: scootersLoading, reload: reloadScooters } = useScooters();
  const {
    items,
    schedules,
    reminders,
    km,
    kmIsEstimated,
    kmAnchor,
    loading: dataLoading,
    refresh: refreshData,
  } = useMaintenanceData();
  const { setups } = useTuningData();
  const { runs } = usePerformanceData();
  const [fuelStats, setFuelStats] = useState<FuelStats | null>(null);
  const [scooterPhotoSrc, setScooterPhotoSrc] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<CropSource | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [aiVer, setAiVer] = useState<AiVerwoordingItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refreshData();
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
    }, [activeScooter, refreshData]),
  );

  const forecastFull = useMemo(
    () => (activeScooter ? buildWeekForecast(schedules, items, km, activeScooter.avg_km_per_week) : []),
    [activeScooter, schedules, items, km],
  );
  const weekTasks = useMemo(
    () =>
      activeScooter
        ? buildWeekOverview(schedules, items, km).filter((task) => task.overdue || task.dueThisWeek)
        : [],
    [activeScooter, schedules, items, km],
  );
  const forecast = forecastFull.slice(0, 4);
  const lastRun = runs[0] ?? null;
  const insights = useMemo(
    () =>
      activeScooter
        ? buildInsights({
            fuel: fuelStats,
            forecast: forecastFull,
            runs,
            setupNames: Object.fromEntries(setups.map((setup) => [setup.id, setup.name])),
          })
        : [],
    [activeScooter, fuelStats, forecastFull, runs, setups],
  );
  const displayInsights = useMemo(() => applyAiVerwoording(insights, aiVer), [insights, aiVer]);

  useEffect(() => {
    if (!activeScooter || insights.length === 0) {
      setAiVer(null);
      return;
    }
    let alive = true;
    fetchAiVerwoording(activeScooter.id, insights)
      .then((texts) => {
        if (alive && texts) setAiVer(texts);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [activeScooter?.id, insights]);

  useEffect(() => {
    if (activeScooter && insights.length > 0) {
      notifyDeterioration(activeScooter.id, insights).catch(() => undefined);
    }
  }, [activeScooter?.id, insights]);

  useEffect(() => {
    let cancelled = false;
    const stored = activeScooter?.image_url;
    if (!stored) {
      setScooterPhotoSrc(null);
      return () => {
        cancelled = true;
      };
    }
    scootersService
      .photoUrl(stored)
      .then((url) => {
        if (!cancelled) setScooterPhotoSrc(url);
      })
      .catch(() => {
        if (!cancelled) setScooterPhotoSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeScooter?.image_url]);

  /**
   * Foto kiezen of maken → eerst bijsnijden in de modal, daarna uploaden.
   * De picker laden we pas bij gebruik: zo blijven tests en web onaangetast.
   */
  async function pickHeroPhoto(source: 'camera' | 'library') {
    const ImagePicker = await import('expo-image-picker');
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Geen toegang',
        source === 'camera'
          ? 'Geef FIX50 toegang tot je camera om een foto te maken.'
          : 'Geef FIX50 toegang tot je foto’s om er één te kiezen.',
      );
      return;
    }
    const options: Parameters<typeof ImagePicker.launchImageLibraryAsync>[0] = {
      mediaTypes: ['images'],
      quality: 0.9,
      base64: true,
      exif: false,
    };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    setCropSource({
      uri: asset.uri,
      width: asset.width ?? 1,
      height: asset.height ?? 1,
      base64: asset.base64 ?? null,
      mime: asset.mimeType ?? null,
    });
  }

  function openPhotoSheet() {
    // In de browser doet Alert.alert() niets (react-native-web): kies daar meteen
    // de fotobibliotheek. Op de desktop is er toch geen camera.
    if (Platform.OS === 'web') {
      void pickHeroPhoto('library');
      return;
    }
    Alert.alert('Scooterfoto', 'Maak een foto of kies er één uit je bibliotheek.', [
      { text: 'Annuleren', style: 'cancel' },
      { text: 'Camera', onPress: () => void pickHeroPhoto('camera') },
      { text: 'Kies foto', onPress: () => void pickHeroPhoto('library') },
    ]);
  }

  /** Bijgesneden foto uploaden: hij geldt meteen voor hero, profiel en dossiers. */
  async function saveHeroPhoto(payload: { base64: string; mime: string }) {
    if (!activeScooter) return;
    setPhotoBusy(true);
    try {
      await scootersService.uploadScooterPhoto(activeScooter.id, payload);
      await reloadScooters();
      setCropSource(null);
    } catch (err) {
      Alert.alert('Uploaden mislukt', err instanceof Error ? err.message : 'Onbekende fout.');
    } finally {
      setPhotoBusy(false);
    }
  }

  if (scootersLoading || dataLoading) return <SkeletonScreen />;

  const now = new Date();
  const overdue = weekTasks.filter((t) => t.overdue);
  const firstTask = weekTasks[0];
  const initial = (profile?.display_name ?? 'F').charAt(0).toUpperCase();
  const firstName = profile?.display_name?.trim().split(/\s+/)[0] ?? null;
  const hasRisk = insights.some((i) => i.severity === 'risico');
  const openTasks = weekTasks.length;

  function handleSignalPress(ins: Insight) {
    switch (ins.kind) {
      case 'onderhoud':
        tabNav.navigate('Werkplaats', { segment: 'onderhoud' });
        break;
      case 'verbruik':
        tabNav.navigate('Garage', { segment: 'tankbeurten' });
        break;
      case 'performance':
      case 'tuning':
        tabNav.navigate('Garage', { segment: 'tuning' });
        break;
    }
  }

  // Diagnostische tegels (Automind-stijl) — data uit bestaande hooks.
  const diagnosticTiles: { label: string; value: string; icon: React.ReactNode }[] = activeScooter
    ? [
        { label: 'Kilometerstand', value: `${formatKmShort(km)} km`, icon: <GaugeIcon size={16} color={colors.textMuted} /> },
        { label: 'Km per week', value: activeScooter.avg_km_per_week ? `${formatKmShort(activeScooter.avg_km_per_week)}` : '—', icon: <GaugeIcon size={16} color={colors.textMuted} /> },
        { label: 'Open taken', value: `${openTasks}`, icon: <ClipboardIcon size={16} color={colors.textMuted} /> },
        { label: 'Verbruik', value: fuelStats?.avgLPer100km != null ? `${fuelStats.avgLPer100km.toFixed(1)} L/100` : '—', icon: <DropletIcon size={16} color={colors.textMuted} /> },
        { label: 'Status', value: overdue.length > 0 ? `${overdue.length} te laat` : 'In orde', icon: <WarningIcon size={16} color={overdue.length > 0 ? colors.danger : colors.success} /> },
        { label: 'Laatste meting', value: lastRun?.t0_50_s != null ? `${lastRun.t0_50_s.toFixed(1)} s` : '—', icon: <GaugeIcon size={16} color={colors.textMuted} /> },
      ]
    : [];

  // Volgende onderhoud: eerste forecast-item of "niets gepland".
  const nextServiceLabel = firstTask ? firstTask.dueLabel : 'Niets gepland';
  const nextServiceProgress = firstTask ? (firstTask.overdue ? 1 : 0.6) : 0.1;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <PageHeadline
          eyebrow={longDateLabel(now)}
          title={`${greetingFor(now)}${firstName ? `, ${firstName}` : ''}`}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Account openen"
              onPress={() => navigation.navigate('Account')}
              style={styles.avatar}
            >
              <Text style={styles.avatarText}>{initial}</Text>
            </Pressable>
          }
        />

        <SyncBanner />

        {activeScooter ? (
          <FadeInView>
            <Card style={styles.hero}>
              {/* Voertuig-hero: scooter centraal, foto vult de hele kaart-breedte */}
              <View style={styles.vehicleHero}>
                {scooterPhotoSrc ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Scooterfoto wijzigen"
                    onPress={openPhotoSheet}
                    style={styles.vehiclePhotoPressable}
                  >
                    <Image source={{ uri: scooterPhotoSrc }} style={styles.vehiclePhotoLarge} resizeMode="cover" />
                    <View style={styles.photoEditPill}>
                      <CameraIcon size={13} color={colors.text} />
                      <Text style={styles.photoEditLabel}>{photoBusy ? 'Bezig…' : 'Foto wijzigen'}</Text>
                    </View>
                  </Pressable>
                ) : (
                  <View style={styles.photoEmpty}>
                    <MotoIcon size={40} color={colors.textMuted} />
                    <Text style={styles.photoEmptyTitle}>Zet je scooter in beeld</Text>
                    <Text style={styles.photoEmptyBody}>
                      Eén foto maakt dit dashboard van jou — je kunt hem verschuiven en bijsnijden voordat hij wordt
                      opgeslagen.
                    </Text>
                    <Button
                      label="Voeg een foto toe"
                      onPress={openPhotoSheet}
                      loading={photoBusy}
                      icon={<CameraIcon size={16} color={colors.onPrimary} />}
                      style={styles.photoEmptyBtn}
                    />
                  </View>
                )}
                <View style={styles.vehicleInfoBlock}>
                  <Text style={styles.vehicleNameLarge} numberOfLines={1}>
                    {[activeScooter.brand, activeScooter.model].filter(Boolean).join(' ') || activeScooter.name}
                  </Text>
                  <Text style={styles.vehicleSubLarge} numberOfLines={1}>
                    {activeScooter.engine_type ? `${activeScooter.engine_type} · ${activeScooter.fuel_system ?? ''}`.trim() : 'Setup'}
                  </Text>
                  <View style={styles.statusWrap}>
                    <Badge label={overdue.length > 0 ? `${overdue.length} te laat` : 'Actief'} tone={overdue.length > 0 ? 'danger' : 'success'} dot />
                  </View>
                </View>
              </View>

              {/* Twee circulaire gauges */}
              <View style={styles.gaugeRow}>
                <CircularGauge
                  value={formatKmShort(km)}
                  unit="km"
                  label="Kilometerstand"
                  progress={Math.min(1, km / 200000)}
                />
                <CircularGauge
                  value={nextServiceLabel === 'Niets gepland' ? '—' : (nextServiceLabel.split(' ')[0] ?? '—')}
                  unit={nextServiceLabel === 'Niets gepland' ? '' : (nextServiceLabel.split(' ').slice(1).join(' ') || 'te gaan')}
                  label="Volgende onderhoud"
                  progress={nextServiceProgress}
                  color={firstTask?.overdue ? colors.danger : colors.primary}
                />
              </View>

              {/* Diagnostische tegels (2×3) */}
              <View style={styles.tileGrid}>
                {diagnosticTiles.map((t) => (
                  <View key={t.label} style={styles.tile}>
                    <View style={styles.tileIcon}>{t.icon}</View>
                    <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
                      {t.value}
                    </Text>
                    <Text style={styles.tileLabel} numberOfLines={1}>
                      {t.label}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Diagnose-knop */}
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('ChatDetail', { seedMessage: 'Mijn scooter start niet' })}
                style={({ pressed }) => [styles.diagBtn, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.diagBtnLabel}>Diagnose starten</Text>
                <ChevronRightIcon size={16} color={colors.onPrimary} />
              </Pressable>

              {/* Open taken + volgende stap (compact) */}
              <View style={styles.footerRow}>
                <View style={styles.footerCell}>
                  <Text style={styles.footerValue}>{openTasks}</Text>
                  <Text style={styles.footerLabel}>open taken</Text>
                </View>
                <View style={styles.footerDivider} />
                <Pressable
                  accessibilityRole="button"
                  disabled={!firstTask}
                  onPress={() =>
                    firstTask
                      ? navigation.navigate('MaintenanceDetail', { scheduleId: firstTask.schedule.id })
                      : tabNav.navigate('Werkplaats', { segment: 'onderhoud' })
                  }
                  style={styles.footerNext}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={typography.eyebrow}>Volgende stap</Text>
                    <Text style={styles.footerNextTitle} numberOfLines={1}>
                      {firstTask ? firstTask.item.name : 'Alles is bij'}
                    </Text>
                  </View>
                  {firstTask ? (
                    <Badge label={firstTask.dueLabel} tone={firstTask.overdue ? 'danger' : 'warning'} />
                  ) : (
                    <Badge label="Niets gepland" tone="neutral" />
                  )}
                </Pressable>
              </View>
            </Card>
          </FadeInView>
        ) : (
          <FadeInView>
            <Card style={styles.emptyCard}>
              <IconTile tone="primary" size={48} radius={15}>
                <MotoIcon size={23} color={colors.primary} />
              </IconTile>
              <Text style={styles.emptyTitle}>Voeg je brommer toe</Text>
              <Text style={styles.emptySub}>
                Met je scooter erin zie je hieronder kilometerstand, onderhoud en metingen.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('Scooters')}
                style={({ pressed }) => [styles.emptyAction, pressed && { opacity: 0.8 }]}
              >
                <Text style={styles.emptyActionLabel}>Mijn scooters</Text>
                <ChevronRightIcon size={15} color={colors.onPrimary} />
              </Pressable>
            </Card>
          </FadeInView>
        )}

        {!hasRisk ? (
          <FadeInView index={1}>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('ChatDetail', { seedMessage: 'Mijn scooter start niet' })}
              style={({ pressed }) => [styles.emergency, pressed && { opacity: 0.85 }]}
            >
              <IconTile tone="warning" size={34} radius={11}>
                <WarningIcon size={17} color={colors.warning} />
              </IconTile>
              <View style={styles.emergencyText}>
                <Text style={styles.emergencyTitle}>Mijn scooter start niet</Text>
                <Text style={styles.emergencySub}>Directe check: vonk, brandstof & compressie</Text>
              </View>
              <ChevronRightIcon size={17} color={colors.textMuted} />
            </Pressable>
          </FadeInView>
        ) : null}

        {displayInsights.length > 0 ? (
          <FadeInView index={2}>
            <SectionTitle>Slimme signalen</SectionTitle>
            <Card style={styles.signals}>
              {displayInsights.map((ins, idx) => (
                <Pressable
                  key={`${ins.kind}-${idx}`}
                  accessibilityRole="button"
                  onPress={() => handleSignalPress(ins)}
                  style={({ pressed }) => [
                    styles.signalRow,
                    idx < displayInsights.length - 1 && styles.signalRowBorder,
                    pressed && { backgroundColor: colors.surfaceAlt },
                  ]}
                >
                  <View
                    style={[
                      styles.signalDot,
                      ins.severity === 'risico' && styles.signalDotDanger,
                      ins.severity === 'let op' && styles.signalDotWarn,
                      ins.severity === 'info' && styles.signalDotInfo,
                    ]}
                  />
                  <View style={styles.signalBody}>
                    <Text style={styles.signalTitle} numberOfLines={2}>
                      {ins.title}
                    </Text>
                    <Text style={styles.signalDetail} numberOfLines={3}>
                      {ins.detail}
                    </Text>
                    <Text style={styles.signalEvidence} numberOfLines={1}>
                      {ins.evidence}
                    </Text>
                  </View>
                  <ChevronRightIcon size={16} color={colors.textSubtle} />
                </Pressable>
              ))}
            </Card>
          </FadeInView>
        ) : null}

        {forecast.length > 0 ? (
          <FadeInView index={3}>
            <Card style={styles.forecast}>
              <View style={styles.forecastHead}>
                <IconTile tone="neutral" size={34} radius={11}>
                  <GaugeIcon size={17} color={colors.textMuted} />
                </IconTile>
                <View style={styles.forecastHeadText}>
                  <Text style={[typography.eyebrow, { marginBottom: 2 }]}>Verwachting</Text>
                  <Text style={styles.forecastTitle} numberOfLines={1}>
                    {activeScooter?.avg_km_per_week
                      ? `Bij ±${formatKmShort(activeScooter.avg_km_per_week)} km per week`
                      : 'Op basis van je intervallen'}
                  </Text>
                </View>
              </View>
              <View style={styles.forecastList}>
                {forecast.map((f) => (
                  <Pressable
                    key={f.schedule.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${f.item.name} openen`}
                    onPress={() => navigation.navigate('MaintenanceDetail', { scheduleId: f.schedule.id })}
                    style={({ pressed }) => [styles.forecastRow, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={[styles.forecastName, f.overdue && styles.forecastOverdue]} numberOfLines={1}>
                      {f.item.name}
                    </Text>
                    <Badge
                      label={f.dueLabel}
                      tone={f.overdue ? 'danger' : f.weeksUntilDue !== null && f.weeksUntilDue <= 2 ? 'warning' : 'neutral'}
                    />
                  </Pressable>
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => tabNav.navigate('Werkplaats', { segment: 'onderhoud' })}
                style={({ pressed }) => [styles.forecastMore, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.forecastMoreLabel}>Volledig onderhoudsschema</Text>
                <ChevronRightIcon size={14} color={colors.primary} />
              </Pressable>
            </Card>
          </FadeInView>
        ) : null}

        {lastRun ? (
          <FadeInView index={4}>
            <Card style={styles.sprint}>
              <View style={styles.sprintHead}>
                <View style={styles.sprintHeadText}>
                  <Eyebrow>Sprintmeting</Eyebrow>
                  <Text style={styles.sprintTitle}>0–50 km/u</Text>
                  <Text style={styles.sprintMeta} numberOfLines={1}>
                    {timeAgo(lastRun.created_at)} · top{' '}
                    {lastRun.max_speed_kmh != null ? `${Math.round(lastRun.max_speed_kmh)} km/u` : '—'}
                  </Text>
                </View>
                <View style={styles.sprintValueRow}>
                  <Text style={styles.sprintValue}>{lastRun.t0_50_s != null ? lastRun.t0_50_s.toFixed(1) : '--.-'}</Text>
                  <Text style={styles.sprintUnit}>s</Text>
                </View>
              </View>
              <View style={styles.sprintChart}>
                {lastRun.points && lastRun.points.length > 4 ? (
                  <SpeedChart points={lastRun.points} height={90} />
                ) : (
                  <Text style={styles.sprintHint}>Te weinig punten voor een curve.</Text>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('PerformanceHistory')}
                style={({ pressed }) => [styles.sprintLink, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.sprintLinkLabel}>Alle metingen</Text>
                <ChevronRightIcon size={14} color={colors.textMuted} />
              </Pressable>
            </Card>
          </FadeInView>
        ) : null}

        {reminders.length > 0 ? (
          <FadeInView index={5}>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Notifications')}
              style={({ pressed }) => [styles.reminderRow, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.reminderText}>
                {reminders.length === 1 ? '1 openstaande herinnering' : `${reminders.length} openstaande herinneringen`}
              </Text>
              <ChevronRightIcon size={15} color={colors.textMuted} />
            </Pressable>
          </FadeInView>
        ) : null}
      </ScrollView>

      <PhotoCropModal
        visible={!!cropSource}
        source={cropSource}
        busy={photoBusy}
        onCancel={() => setCropSource(null)}
        onDone={(payload) => void saveHeroPhoto(payload)}
      />
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: layout.screenPadding,
    paddingBottom: spacing.xxl + spacing.l,
    gap: 14,
    maxWidth: layout.maxWidth,
    width: '100%',
    alignSelf: 'center',
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.displayBold, fontSize: 15, fontWeight: '700', color: colors.primary },

  // Hero (Automind-stijl): scooter centraal, foto vult de kaart
  hero: { gap: spacing.l, overflow: 'hidden' },
  vehicleHero: { marginHorizontal: -layout.cardPadding, marginTop: -layout.cardPadding, marginBottom: spacing.m, gap: spacing.m, alignItems: 'center' },
  vehiclePhotoLarge: {
    width: '100%',
    height: 240,
    backgroundColor: colors.surfaceAlt,
  },
  /** Tik op de foto om een andere te kiezen of hem opnieuw bij te snijden. */
  vehiclePhotoPressable: { width: '100%', height: 240 },
  photoEditPill: {
    position: 'absolute',
    right: spacing.m,
    bottom: spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.m,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(12,13,15,0.74)',
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  photoEditLabel: { color: colors.text, fontFamily: fonts.bodyMedium, fontSize: 12 },
  /** Lege hero: foto-first, met één duidelijke actie. */
  photoEmpty: {
    width: '100%',
    height: 240,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s,
    paddingHorizontal: spacing.xl,
  },
  photoEmptyTitle: {
    fontFamily: fonts.display,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    marginTop: spacing.xs,
  },
  photoEmptyBody: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 300,
  },
  photoEmptyBtn: { marginTop: spacing.m, paddingHorizontal: spacing.xl },
  vehicleInfoBlock: { alignItems: 'center', gap: 4, paddingHorizontal: layout.cardPadding },
  vehicleNameLarge: { fontFamily: fonts.displayBold, fontSize: 22, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  vehicleSubLarge: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5 },
  statusWrap: { alignItems: 'center', marginTop: 2 },
  gaugeRow: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.s },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.s },
  tile: {
    width: '31%',
    flexGrow: 1,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: radii.m,
    padding: spacing.m,
    gap: 4,
    alignItems: 'flex-start',
  },
  tileIcon: { marginBottom: 2 },
  tileValue: { fontFamily: fonts.displayBold, fontSize: 15, fontWeight: '700', color: colors.text, letterSpacing: -0.2 },
  tileLabel: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 10.5 },
  diagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingVertical: 12,
    marginTop: spacing.s,
  },
  diagBtnLabel: { color: colors.onPrimary, fontFamily: fonts.display, fontSize: 14, fontWeight: '600' },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingTop: spacing.m,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  footerCell: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.s },
  footerValue: { fontFamily: fonts.displayBold, fontSize: 17, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  footerLabel: { color: colors.textSubtle, fontFamily: fonts.body, fontSize: 11.5 },
  footerDivider: { width: 1, height: 28, backgroundColor: colors.borderSoft },
  footerNext: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.s, minHeight: 40 },
  footerNextTitle: { fontFamily: fonts.display, fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 2 },

  emptyCard: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.xl },
  emptyTitle: { fontFamily: fonts.displayBold, fontSize: 18, fontWeight: '700', color: colors.text, marginTop: spacing.s },
  emptySub: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 280 },
  emptyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.l + 2,
    paddingVertical: 10,
    marginTop: spacing.s,
  },
  emptyActionLabel: { color: colors.onPrimary, fontFamily: fonts.display, fontSize: 13, fontWeight: '600' },

  emergency: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(250,204,21,0.22)',
    borderRadius: radii.l,
    padding: spacing.m + 2,
  },
  emergencyText: { flex: 1 },
  emergencyTitle: { fontFamily: fonts.display, fontSize: 14.5, fontWeight: '600', color: colors.text },
  emergencySub: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11.5, marginTop: 1 },

  signals: { paddingVertical: spacing.xs, paddingHorizontal: 0, overflow: 'hidden' },
  signalRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.m, paddingVertical: spacing.m + 2, paddingHorizontal: layout.cardPadding },
  signalRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  signalDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: colors.textMuted },
  signalDotDanger: { backgroundColor: colors.danger },
  signalDotWarn: { backgroundColor: colors.warning },
  signalDotInfo: { backgroundColor: colors.info },
  signalBody: { flex: 1, gap: 2 },
  signalTitle: { fontFamily: fonts.display, fontSize: 14.5, fontWeight: '600', color: colors.text },
  signalDetail: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  signalEvidence: { color: colors.textSubtle, fontFamily: fonts.body, fontSize: 11, marginTop: 1 },

  forecast: { gap: spacing.m },
  forecastHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  forecastHeadText: { flex: 1 },
  forecastTitle: { fontFamily: fonts.display, fontSize: 14.5, fontWeight: '600', color: colors.text },
  forecastList: { gap: 0 },
  forecastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.m,
    paddingVertical: spacing.s + 2,
    minHeight: 44,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  forecastName: { flex: 1, color: colors.text, fontFamily: fonts.body, fontSize: 14 },
  forecastOverdue: { color: colors.danger, fontFamily: fonts.bodySemiBold },
  forecastMore: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  forecastMoreLabel: { color: colors.primary, fontFamily: fonts.display, fontSize: 12.5, fontWeight: '600' },

  sprint: { gap: spacing.m },
  sprintHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
  sprintHeadText: { flex: 1 },
  sprintTitle: { fontFamily: fonts.display, fontSize: 16, fontWeight: '600', color: colors.text, letterSpacing: -0.2 },
  sprintMeta: { color: colors.textSubtle, fontFamily: fonts.body, fontSize: 11.5, marginTop: 2 },
  sprintValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  sprintValue: { fontFamily: fonts.displayBold, fontSize: 28, fontWeight: '700', color: colors.primary, letterSpacing: -0.6 },
  sprintUnit: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12 },
  sprintChart: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderSoft, borderRadius: radii.m, padding: spacing.m },
  sprintHint: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, textAlign: 'center', paddingVertical: spacing.l },
  sprintLink: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 30 },
  sprintLinkLabel: { color: colors.textMuted, fontFamily: fonts.display, fontSize: 12, fontWeight: '600' },

  reminderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: spacing.s },
  reminderText: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5 },
});

// Keep TrendingUpIcon import working (it's not exported from icons).
// Already handled via GaugeIcon fallback above.
