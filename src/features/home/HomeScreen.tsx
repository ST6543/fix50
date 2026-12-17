/**
 * Home — ontwerp "FIX50 — Ontwerp": begroeting met avatar, scooter-hero,
 * statusregel, twee tegels (verbruik en volgend onderhoud), één signaal en de
 * knop "Start diagnose". Externe waarden komen uit de bestaande hooks.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { AppNav, TabNav } from '@/navigation/types';

import { SkeletonScreen } from '@/components/ui';
import ScooterIllustration from '@/components/ScooterIllustration';
import { PhotoCropModal, type CropSource } from '@/features/home/PhotoCropModal';
import { ChevronRightIcon } from '@/components/icons';
import { useAuth } from '@/hooks/useAuth';
import { useScooters } from '@/hooks/useScooters';
import { usePerformanceData, useTuningData, useMaintenanceData } from '@/hooks/useAppData';
import * as scootersService from '@/services/scooters';
import { buildWeekOverview, buildWeekForecast } from '@/services/maintenance';
import { computeFuelStats, listFuelLogs, type FuelStats } from '@/services/fuel';
import { buildInsights } from '@/lib/insights';
import { formatKmShort } from '@/lib/format';
import { createThemedStyles, colors, fonts, layout, radii, shadows, spacing } from '@/theme';
import { showAlert } from '@/lib/alert';

type Nav = AppNav;

/** Begroeting op basis van het uur van de dag — geen data, puur presentatie. */
function greetingFor(date: Date): string {
  const h = date.getHours();
  if (h < 6) return 'Goedenacht';
  if (h < 12) return 'Goedemorgen';
  if (h < 18) return 'Goedemiddag';
  return 'Goedenavond';
}

const fmt1 = (v: number): string => v.toFixed(1).replace('.', ',');

export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const tabNav = useNavigation<TabNav>();
  const { profile } = useAuth();
  const { activeScooter, loading: scootersLoading, reload: reloadScooters } = useScooters();
  const { items, schedules, km, loading: dataLoading, refresh: refreshData } = useMaintenanceData();
  const { setups } = useTuningData();
  const { runs } = usePerformanceData();
  const [fuelStats, setFuelStats] = useState<FuelStats | null>(null);
  const [scooterPhotoSrc, setScooterPhotoSrc] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<CropSource | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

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
  const firstTask = weekTasks[0];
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
      showAlert(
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
    if (Platform.OS === 'web') {
      void pickHeroPhoto('library');
      return;
    }
    showAlert('Scooterfoto', 'Maak een foto of kies er één uit je bibliotheek.', [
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
      showAlert('Uploaden mislukt', err instanceof Error ? err.message : 'Onbekende fout.');
    } finally {
      setPhotoBusy(false);
    }
  }

  if (scootersLoading || dataLoading) return <SkeletonScreen />;

  const now = new Date();
  const initial = (profile?.display_name ?? 'F').charAt(0).toUpperCase();
  const attention = insights.filter((i) => i.severity !== 'info').length + weekTasks.length;
  const topInsight = insights[0] ?? null;

  // Verbruiktegel: alleen getallen die de app echt berekend heeft.
  const verbruikValue = fuelStats?.avgKmPerLiter != null ? `1 op ${fmt1(fuelStats.avgKmPerLiter)}` : '—';
  const lastPoint = fuelStats?.points[fuelStats.points.length - 1] ?? null;
  let verbruikSub: string = 'Nog geen meting';
  let verbruikSubColor: string = colors.textMuted;
  if (fuelStats?.avgKmPerLiter != null) {
    if (lastPoint && lastPoint.kmPerLiter < fuelStats.avgKmPerLiter) {
      verbruikSub = 'Lager dan je gemiddelde';
      verbruikSubColor = colors.danger;
    } else {
      verbruikSub = `${fmt1(fuelStats.avgLPer100km ?? 0)} L/100 km`;
      verbruikSubColor = colors.success;
    }
  }

  // Onderhoudtegel: eerstvolgende taak uit de planning.
  const nextDueValue = firstTask
    ? firstTask.overdue
      ? 'Te laat'
      : firstTask.dueLabel.replace(/^Over\s+/i, '')
    : '—';
  const nextDueSub = firstTask ? firstTask.item.name : 'Niets gepland';
  const nextDueColor = firstTask ? (firstTask.overdue ? colors.danger : colors.warning) : colors.textMuted;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Kop: begroeting, titel en avatar */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greetingFor(now)}</Text>
            <Text style={styles.title}>Mijn scooter</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Account openen"
            onPress={() => navigation.navigate('Account')}
            style={({ pressed }) => [styles.avatar, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.avatarText}>{initial}</Text>
          </Pressable>
        </View>

        {/* Hero: foto of ontwerp-illustratie */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scooterfoto wijzigen"
          onPress={openPhotoSheet}
          style={styles.hero}
        >
          {scooterPhotoSrc ? (
            <Image source={{ uri: scooterPhotoSrc }} style={styles.heroPhoto} resizeMode="cover" />
          ) : (
            <ScooterIllustration height={150} />
          )}
        </Pressable>

        {/* Statusregel */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Status scooter openen"
          onPress={() => navigation.navigate('Status')}
          style={({ pressed }) => [styles.statusRow, pressed && { opacity: 0.85 }]}
        >
          <View style={[styles.statusDot, { backgroundColor: attention > 0 ? colors.warning : colors.success }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.statusLabel}>Status scooter</Text>
            <Text style={[styles.statusValue, { color: attention > 0 ? colors.warning : colors.success }]}>
              {attention > 0
                ? `${attention} ${attention === 1 ? 'aandachtspunt' : 'aandachtspunten'}`
                : 'Alles in orde'}
            </Text>
          </View>
          <ChevronRightIcon size={16} color={colors.textMuted} />
        </Pressable>

        {/* Twee tegels: verbruik en volgend onderhoud */}
        <View style={styles.tiles}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Verbruik openen"
            onPress={() => tabNav.navigate('Garage', { segment: 'tankbeurten' })}
            style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.tileLabel}>Verbruik</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
              {verbruikValue}
            </Text>
            <Text style={[styles.tileSub, { color: verbruikSubColor }]} numberOfLines={1}>
              {verbruikSub}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volgend onderhoud openen"
            onPress={() =>
              firstTask
                ? navigation.navigate('MaintenanceDetail', { scheduleId: firstTask.schedule.id })
                : tabNav.navigate('Werkplaats', { segment: 'onderhoud' })
            }
            style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.tileLabel}>Volgend onderhoud</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
              {nextDueValue}
            </Text>
            <Text style={[styles.tileSub, { color: nextDueColor }]} numberOfLines={1}>
              {nextDueSub}
            </Text>
          </Pressable>
        </View>

        {/* Eén signaal uit de berekende inzichten */}
        {topInsight ? (
          <View style={styles.insight}>
            <View
              style={[
                styles.insightDot,
                {
                  backgroundColor:
                    topInsight.severity === 'risico'
                      ? colors.danger
                      : topInsight.severity === 'let op'
                        ? colors.warning
                        : colors.info,
                },
              ]}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.insightTitle}>{topInsight.title}</Text>
              <Text style={styles.insightBody}>{topInsight.detail}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.spacer} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start diagnose"
          onPress={() => navigation.navigate('ChatDetail')}
          style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
        >
          <Text style={styles.primaryBtnLabel}>Start diagnose</Text>
        </Pressable>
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

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPadding,
    paddingTop: 28,
    paddingBottom: spacing.l,
    gap: 14,
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  greeting: { fontSize: 14, color: colors.textMuted, fontFamily: fonts.body },
  title: {
    marginTop: 2,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: colors.text,
    fontFamily: fonts.displayBold,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.heroTop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '600', color: colors.primary, fontFamily: fonts.bodySemiBold, fontSize: 15 },

  hero: {
    backgroundColor: colors.heroBottom,
    borderRadius: radii.xl,
    paddingTop: 18,
    paddingBottom: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroPhoto: { width: '100%', height: 150, borderRadius: radii.m },

  statusRow: {
    height: 60,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    ...shadows.card,
  },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  statusLabel: { fontSize: 13, color: colors.textMuted, fontFamily: fonts.body },
  statusValue: { fontSize: 16, fontWeight: '700', marginTop: 1, fontFamily: fonts.displayBold },

  tiles: { flexDirection: 'row', gap: 12 },
  tile: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.xl,
    padding: 16,
    ...shadows.card,
  },
  tileLabel: { fontSize: 13, color: colors.textMuted, fontFamily: fonts.body },
  tileValue: {
    fontSize: 32,
    fontWeight: '700',
    marginTop: 6,
    letterSpacing: -1,
    color: colors.text,
    fontFamily: fonts.displayBold,
  },
  tileSub: { fontSize: 13, marginTop: 4, fontFamily: fonts.bodyMedium },

  insight: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.xl,
    padding: 16,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    ...shadows.card,
  },
  insightDot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  insightTitle: { fontSize: 15, fontWeight: '600', color: colors.text, fontFamily: fonts.bodySemiBold },
  insightBody: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: 4,
    lineHeight: 20,
    fontFamily: fonts.body,
  },

  spacer: { flex: 1, minHeight: spacing.s },
  primaryBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.glow,
  },
  primaryBtnLabel: { color: colors.onPrimary, fontSize: 17, fontWeight: '700', fontFamily: fonts.displayBold },
}));
