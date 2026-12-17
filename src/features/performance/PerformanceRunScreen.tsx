/** Live performance-meting: minimale UI tijdens het rijden — grote cijfers. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { AppNav, RootStackParamList } from '@/navigation/types';

import { Button, Card, Chip, ChipRow, Loading } from '@/components/ui';
import { AlertCircleIcon } from '@/components/icons';
import { useScooters } from '@/hooks/useScooters';
import { computeMetrics, gpsQuality, isStationaryEnough, smoothSpeed, type GpsSample } from './gps';
import * as perfService from '@/services/performance';
import {
  attachRunToJetChange,
  getActiveSetup,
  isChangePending,
  listChanges,
} from '@/services/tuning';
import { jetChoices, jetGroupHasRun, jetGroupLabel, JET_RETEST_WARNING } from '@/lib/jet-log';
import { supabase } from '@/lib/supabase';
import type { TuningChange, TuningSetup, UUID } from '@/types';
import { performanceRunSchema } from '@/lib/validation';
import { createThemedStyles, colors, fonts, spacing, typography } from '@/theme';
import { showAlert } from '@/lib/alert';

type Nav = AppNav;

export default function PerformanceRunScreen() {
  const navigation = useNavigation<Nav>();
  const { activeScooter } = useScooters();
  // Vanuit een sproeierwissel gestart? Dan staat die wissel vast.
  const route = useRoute<RouteProp<RootStackParamList, 'PerformanceRun'>>();
  const linkedKey = route.params?.jetChangeKey ?? null;

  const [phase, setPhase] = useState<'pre' | 'gps' | 'ready' | 'running' | 'saving'>('pre');
  const [speed, setSpeed] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [distance, setDistance] = useState(0);
  const [gpsStatus, setGpsStatus] = useState('GPS zoeken…');
  // Actieve tuningsetup (voor koppeling van de meting aan de afstelling).
  const [activeSetup, setActiveSetup] = useState<TuningSetup | null>(null);
  const [setupId, setSetupId] = useState<UUID | null>(null);
  // Sproeierwissels om te testen: de wachtende wissels plus de wissel waar je
  // vandaan kwam, ook als die al een meting heeft. null = nog niet geladen;
  // een lege lijst betekent echt dat er niets te kiezen is.
  const [choices, setChoices] = useState<TuningChange[][] | null>(null);
  // Geen keuze = geen koppeling. Alleen "Test deze wissel" vult een wissel in.
  const [jetKey, setJetKey] = useState<string | null>(linkedKey);

  const samplesRef = useRef<GpsSample[]>([]);
  const smoothedRef = useRef(0);
  const startTimeRef = useRef(0);
  const watchRef = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    return () => {
      watchRef.current?.remove();
    };
  }, []);

  // Koppel de actieve setup van deze scooter: metingen horen bij de huidige afstelling.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setSetupId(null);
      setActiveSetup(null);
      if (!activeScooter) return;
      try {
        const setup = await getActiveSetup(activeScooter.id);
        if (!cancelled) {
          setActiveSetup(setup);
          setSetupId(setup?.id ?? null);
        }
      } catch {
        // Zonder setups meet je gewoon; er is dan niets om aan te koppelen.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeScooter?.id]);

  // Wissels opnieuw inlezen. De meter kan openstaan terwijl een wissel elders
  // verdwijnt (ander scherm of ander device); dan moet de waarschuwing meteen
  // verschijnen in plaats van pas bij het opslaan.
  const refreshChoices = useCallback(async () => {
    if (!activeScooter) {
      setChoices([]);
      return;
    }
    try {
      const rows = await listChanges(activeScooter.id);
      setChoices(jetChoices(rows, linkedKey));
    } catch {
      // Netwerkfout: de laatst geladen lijst blijft staan in plaats van leeg te lopen.
    }
  }, [activeScooter?.id, linkedKey]);

  // Welke sproeierwissel test je? Standaard geen: alleen "Test deze wissel"
  // vult er een in, dus er wordt niets op tijd of op volgorde geraden.
  useEffect(() => {
    setChoices(null);
    setJetKey(linkedKey);
    void refreshChoices();
  }, [refreshChoices]);

  // Bij terugkeer op dit scherm verversen (de eerste focus is al door het
  // laadeffect hierboven gedekt).
  const firstFocusRef = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      void refreshChoices();
    }, [refreshChoices]),
  );

  // Terug uit de achtergrond: de schermfocus verandert dan niet, dus apart verversen.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshChoices();
    });
    return () => sub.remove();
  }, [refreshChoices]);

  // En meteen bij een wijziging in de log (toevoegen, koppelen of verwijderen),
  // ook als die op een ander device gebeurt.
  useEffect(() => {
    const scooterId = activeScooter?.id;
    if (!scooterId) return;
    const channel = supabase
      .channel(`tuning-changes:${scooterId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tuning_changes',
          filter: `scooter_id=eq.${scooterId}`,
        },
        () => {
          void refreshChoices();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeScooter?.id, refreshChoices]);

  // De keuzelijst bevat ook de wissel uit de navigatie (ook als die al een
  // meting heeft), dus de key opzoeken in deze lijst is genoeg.
  const selectedJet = choices?.find((group) => group[0]?.id === jetKey) ?? null;
  // Gekozen wissel die niet (meer) in het log staat: nooit stil ongekoppeld opslaan.
  const linkMissing = !!jetKey && choices !== null && !selectedJet;
  // Deze wissel is al getest: een nieuwe meting vervangt de koppeling.
  const replacesExisting = jetGroupHasRun(selectedJet);
  const choiceCount = choices?.length ?? 0;
  // Eén uitleg onder de keuze, in plaats van een geneste ternary in de JSX.
  const pickHint = linkMissing
    ? 'Deze sproeierwissel staat niet in je geladen log.'
    : selectedJet
      ? `Top en 0–50 van deze meting komen als resultaat bij: ${jetGroupLabel(selectedJet)}.`
      : choiceCount > 0
        ? 'Geen wissel gekozen — deze meting wordt niet aan een sproeierwissel gekoppeld.'
        : 'Geen sproeierwissel wacht op een meting. Log eerst een wissel in de Afstelhulp; die kun je daar ook direct testen.';

  async function prepare() {
    setPhase('gps');
    const { granted, canAskAgain } = await Location.requestForegroundPermissionsAsync();
    if (!granted) {
      showAlert(
        'Locatie nodig',
        'De performance-meter heeft GPS nodig. Zonder toestemming kun je niet meten.',
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
      return;
    }
    if (!canAskAgain) {
      showAlert('Locatie geblokkeerd', 'Zet locatie aan in je instellingen om te meten.', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
      return;
    }

    watchRef.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 500, distanceInterval: 1 },
      (loc) => {
        if (phaseRef.current === 'running') handleSample(loc);
        else {
          setGpsStatus(
            isStationaryEnough(loc)
              ? 'GPS-signaal goed — je staat stil. Klaar om te starten.'
              : 'GPS-signal found — wacht tot je stilstaat.',
          );
        }
      },
    );

    setPhase('ready');
    setGpsStatus('GPS-signaal actief. Start alleen op een veilige, afgesloten plek.');
  }

  // Houd phase bij zonder de watch-callback te herbouwen
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  function handleSample(loc: Location.LocationObject) {
    const now = Date.now();
    const t = now - startTimeRef.current;
    const raw = (loc.coords.speed ?? 0) * 3.6;
    smoothedRef.current = smoothSpeed(smoothedRef.current, Math.max(0, raw));

    const prev = samplesRef.current[samplesRef.current.length - 1];
    if (
      prev &&
      loc.coords.latitude !== null &&
      prev.lat !== null &&
      loc.coords.longitude !== null &&
      prev.lon !== null
    ) {
      const d = haversine(prev.lat, prev.lon, loc.coords.latitude, loc.coords.longitude);
      if (d < 100) setDistance((v) => v + d);
    }

    samplesRef.current.push({
      t,
      speedKmh: smoothedRef.current,
      rawSpeedKmh: raw,
      lat: loc.coords.latitude,
      lon: loc.coords.longitude,
      accuracy: loc.coords.accuracy ?? null,
    });
    setSpeed(smoothedRef.current);
    setElapsed(t / 1000);
  }

  function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const a =
      Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  async function start() {
    samplesRef.current = [];
    smoothedRef.current = 0;
    setDistance(0);
    setSpeed(0);
    startTimeRef.current = Date.now();
    setPhase('running');
  }

  async function stopAndSave() {
    const samples = samplesRef.current;
    const metrics = computeMetrics(samples);
    if (!metrics) {
      showAlert('Te weinig data', 'De meting was te kort of GPS gaf te weinig punten.', [
        { text: 'Opnieuw', onPress: () => setPhase('ready') },
      ]);
      return;
    }

    const candidate = {
      duration_s: metrics.durationS,
      distance_m: metrics.distanceM,
      max_speed_kmh: metrics.maxSpeedKmh,
      avg_speed_kmh: metrics.avgSpeedKmh,
      t0_50_s: metrics.t0_50,
      t0_80_s: metrics.t0_80,
      t50_80_s: metrics.t50_80,
    };
    const check = performanceRunSchema.safeParse(candidate);
    if (!check.success) {
      showAlert(
        'Meting ongeldig',
        'De resultaten lijken niet fysiek plausibel (gps-ruis?). De meting is niet opgeslagen.',
        [{ text: 'Opnieuw', onPress: () => setPhase('ready') }],
      );
      return;
    }

    setPhase('saving');
    try {
      const result = await perfService.saveRun({
        scooterId: activeScooter?.id ?? null,
        setupId,
        run: {
          ...check.data,
          gps_quality: gpsQuality(samples.map((s) => s.accuracy)),
          points: samples
            .filter((_, i) => i % 2 === 0)
            .map((s) => ({
              t_ms: s.t,
              speed_kmh: Math.round(s.speedKmh * 10) / 10,
              lat: null,
              lon: null,
              accuracy_m: s.accuracy,
            })),
          started_at: new Date(Date.now() - metrics.durationS * 1000).toISOString(),
        },
      });
      // Offline: de meting staat lokaal klaar. Het resultaatscherm leest van de
      // server, dus sturen we de gebruiker naar de geschiedenis met een eerlijke
      // melding in plaats van "opslaan mislukt".
      if (result.queued) {
        // De koppeling met de gekozen sproeierwissel kan pas als de meting op de
        // server staat. Onthoud hem, zodat hij bij de verzending alsnog gelegd
        // wordt in plaats van stil te verdwijnen.
        let linkNote = '';
        if (jetKey) {
          try {
            await perfService.rememberRunLink(result.run.id, selectedJet?.map((c) => c.id) ?? [jetKey]);
            linkNote = ' De koppeling met de sproeierwissel wordt dan automatisch gelegd.';
          } catch {
            linkNote = ' De koppeling met de sproeierwissel kon niet worden bewaard.';
          }
        }
        watchRef.current?.remove();
        showAlert(
          'Meting lokaal bewaard',
          'Je bent offline. De meting is op dit toestel bewaard en wordt verzonden zodra je weer online bent.' +
            linkNote,
          [{ text: 'OK', onPress: () => navigation.navigate('PerformanceHistory') }],
        );
        return;
      }

      const saved = result.run;
      // De key uit de navigatie is leidend. Staat de wissel niet meer in het
      // log, dan proberen we hem alsnog te koppelen; de service zegt hoeveel
      // regels echt gekoppeld zijn, zodat niets stil ongekoppeld blijft.
      let linkIssue: 'niet-gevonden' | 'opslaan-mislukt' | 'wacht-op-verzending' | undefined;
      if (jetKey) {
        const changeIds = selectedJet?.map((c) => c.id) ?? [jetKey];
        try {
          const linked = await attachRunToJetChange({ runId: saved.id, changeIds });
          if (linked === 0) {
            // De wissel kan zelf nog in de wachtrij staan. Dan is er niets weg:
            // de koppeling wordt bij de verzending alsnog gelegd.
            if (await isChangePending(jetKey)) {
              await perfService.rememberRunLink(saved.id, changeIds);
              linkIssue = 'wacht-op-verzending';
            } else {
              linkIssue = 'niet-gevonden';
            }
          }
        } catch {
          linkIssue = 'opslaan-mislukt';
        }
      }
      watchRef.current?.remove();
      navigation.replace('PerformanceResult', { runId: saved.id, linkIssue });
    } catch (err) {
      showAlert('Opslaan mislukt', err instanceof Error ? err.message : 'Probeer het opnieuw.', [
        { text: 'OK' },
      ]);
      setPhase('ready');
    }
  }

  if (phase === 'pre') {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.preWrap}>
          <Card style={styles.preCard}>
            <View style={styles.preHead}>
              <AlertCircleIcon size={22} color={colors.danger} />
              <Text style={styles.preTitle}>Veiligheid eerst</Text>
            </View>
            <Text style={styles.preBody}>
              • Voer metingen ALLEEN uit op een veilige, afgesloten locatie (bijv. evenemententerrein).{'\n'}
              • Niet meten in het verkeer.{'\n'}
              • Telefoon vast zetten, niet in je zak.{'\n'}
              • Start de test pas als je stilstaat.{'\n'}
              • Kijk NIET op je scherm tijdens het rijden — het resultaat staat daarna klaar.
            </Text>
          </Card>
          <Button label="Ik begrijp het — GPS starten" onPress={prepare} />
          <Button label="Annuleren" variant="ghost" onPress={() => navigation.goBack()} />
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'gps') return <Loading label="GPS zoeken…" />;

  if (phase === 'ready' || phase === 'saving') {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.preWrap}>
          <Text style={styles.gpsStatus}>{gpsStatus}</Text>
          <Card>
            <Text style={styles.gpsHint}>
              Je meet{activeScooter ? ` met ${activeScooter.name}` : ''}. Rijd vanaf stilstand vol gas en stop de
              meting als je op topsnelheid zit.
            </Text>
            <Text style={styles.setupTag}>
              {activeSetup
                ? `Gekoppeld aan setup: ${activeSetup.name}`
                : 'Geen actieve tuningsetup — meting wordt niet gekoppeld aan een afstelling.'}
            </Text>
          </Card>
          <Card>
            <Text style={styles.jetPickLabel}>DEZE METING TEST</Text>
            {choices && choices.length > 0 ? (
              <ChipRow>
                <Chip label="Geen wissel" active={jetKey === null} onPress={() => setJetKey(null)} />
                {choices.slice(0, 6).map((group) => (
                  <Chip
                    key={group[0]!.id}
                    label={jetGroupLabel(group)}
                    active={jetKey === group[0]!.id}
                    onPress={() => setJetKey(group[0]!.id)}
                  />
                ))}
              </ChipRow>
            ) : null}
            <Text style={styles.jetPickHint}>{pickHint}</Text>
            {replacesExisting ? <Text style={styles.jetReplaceWarn}>{JET_RETEST_WARNING}</Text> : null}
          </Card>
          <Button label="START TEST" onPress={start} disabled={phase === 'saving'} />
          <Button label="Opslaan & stoppen" variant="secondary" onPress={stopAndSave} disabled={phase === 'saving'} />
          <Button
            label="Afbreken"
            variant="ghost"
            onPress={() => {
              watchRef.current?.remove();
              navigation.goBack();
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  // running: alleen grote cijfers, minimale afleiding — Stitch cockpit-look
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.runWrap}>
        <View style={styles.liveTag}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>Live telemetrie</Text>
        </View>
        <Text style={styles.bigSpeed}>{Math.round(speed)}</Text>
        <Text style={styles.bigSpeedUnit}>KM/U</Text>
        <View style={styles.midRow}>
          <View style={styles.midCell}>
            <Text style={styles.midLabel}>Tijd</Text>
            <Text style={styles.midValue}>{elapsed.toFixed(1)}s</Text>
          </View>
          <View style={styles.midCell}>
            <Text style={styles.midLabel}>Afstand</Text>
            <Text style={styles.midValue}>{distance < 1000 ? `${Math.round(distance)} m` : `${(distance / 1000).toFixed(2)} km`}</Text>
          </View>
        </View>
        <Button label="STOP & OPSLAAN" variant="danger" onPress={stopAndSave} style={styles.stopBtn} />
      </View>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  preWrap: { flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.m },
  preCard: { borderColor: colors.danger },
  preHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
  preTitle: { color: colors.danger, fontWeight: '800', fontSize: 18 },
  preBody: { color: colors.text, lineHeight: 22 },
  gpsStatus: { color: colors.primary, textAlign: 'center', fontWeight: '700', marginBottom: spacing.s },
  setupTag: { color: colors.primary, fontWeight: '600', marginTop: spacing.xs },
  jetPickLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: spacing.xs },
  jetPickHint: { color: colors.textMuted, fontSize: 12.5, lineHeight: 18, marginTop: spacing.s },
  jetReplaceWarn: { color: colors.warning, fontSize: 12.5, lineHeight: 18, fontWeight: '600', marginTop: spacing.s },
  gpsHint: { color: colors.textMuted, lineHeight: 19, marginBottom: spacing.m },
  runWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  liveTag: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.s },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  liveText: { color: colors.textMuted, fontFamily: fonts.display, fontSize: 12, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase' },
  bigSpeed: { fontFamily: fonts.displayBold, fontSize: 104, fontWeight: '700', color: colors.text, letterSpacing: -2 },
  bigSpeedUnit: { color: colors.textMuted, fontFamily: fonts.display, fontSize: 13, fontWeight: '700', letterSpacing: 4, marginTop: spacing.xs },
  midRow: { flexDirection: 'row', gap: spacing.xl, marginTop: spacing.xl },
  midCell: { alignItems: 'center' },
  midLabel: { color: colors.textMuted, fontFamily: fonts.display, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  midValue: { color: colors.text, fontFamily: fonts.displayBold, fontSize: 24, fontWeight: '700', marginTop: 2 },
  stopBtn: { marginTop: spacing.xxl, alignSelf: 'stretch' },
}));
