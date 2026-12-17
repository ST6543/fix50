/** Bougie scannen — foto van de bougiekleur met de bestaande plug-photo-analyse. */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import type { AppNav } from '@/navigation/types';

import { Button, Card, PageHeadline } from '@/components/ui';
import { useScooters } from '@/hooks/useScooters';
import { shrinkForScan } from '@/lib/image-shrink';
import { scanPlugPhoto, type PlugScanResult } from '@/services/plug-scan';
import { createThemedStyles, colors, fonts, layout, spacing } from '@/theme';

/** Zelfde standaardlimiet als de plug-photo Edge Function (20 per gebruiker per dag). */
const MAX_SCANS_PER_DAY = 20;

function Viewfinder() {
  return (
    <View style={styles.viewfinder}>
      <Svg viewBox="0 0 300 300" width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Circle
          cx={150}
          cy={150}
          r={104}
          fill="none"
          stroke={colors.text}
          strokeOpacity={0.55}
          strokeWidth={3}
          strokeDasharray="8 8"
        />
      </Svg>
      <Svg width={96} height={168} viewBox="0 0 100 170">
        <Rect x={44} y={0} width={12} height={18} rx={3} fill={colors.surfaceHigh} />
        <Rect x={32} y={18} width={36} height={62} rx={7} fill={colors.surfaceHigh} />
        <Rect x={25} y={80} width={50} height={24} rx={3} fill={colors.surfaceAlt} />
        <Rect x={32} y={104} width={36} height={34} fill={colors.surfaceHigh} />
        <Line x1={32} y1={112} x2={68} y2={112} stroke={colors.textSubtle} strokeWidth={1.5} />
        <Line x1={32} y1={122} x2={68} y2={122} stroke={colors.textSubtle} strokeWidth={1.5} />
        <Line x1={50} y1={138} x2={50} y2={160} stroke={colors.textSubtle} strokeWidth={4} />
        <Line x1={50} y1={160} x2={62} y2={160} stroke={colors.textSubtle} strokeWidth={4} />
        <Circle cx={50} cy={48} r={13} fill="rgba(60,50,35,0.18)" />
      </Svg>
    </View>
  );
}

export default function PlugScanScreen() {
  const navigation = useNavigation<AppNav>();
  const { activeScooter } = useScooters();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PlugScanResult | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function handleScan(source: 'camera' | 'library') {
    setNote(null);
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setNote("Geen toestemming voor camera/foto's — zet dit aan in de instellingen.");
      return;
    }
    const picked =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 0.7, base64: true, exif: false })
        : await ImagePicker.launchImageLibraryAsync({ quality: 0.7, base64: true, exif: false });
    if (picked.canceled || !picked.assets[0]?.base64) return;

    setBusy(true);
    try {
      const shrunk = await shrinkForScan(picked.assets[0]);
      const out = await scanPlugPhoto({
        base64: shrunk.base64,
        mime: shrunk.mime,
        scooterId: activeScooter?.id ?? null,
      });
      if (!out.found) {
        setResult(null);
        setNote(out.warning ?? 'De neus is niet goed te lezen. Probeer een nieuwe bougie en daglicht.');
        return;
      }
      setResult(out);
    } catch (err) {
      setResult(null);
      setNote(err instanceof Error ? err.message : 'Bougie-foto mislukt. Probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeadline title="Bougie scannen" sub="Leg de bougie op een lichte ondergrond." />

        <Viewfinder />

        <Text style={styles.counter}>{`Max ${MAX_SCANS_PER_DAY} scans per dag`}</Text>

        {busy ? (
          <View style={styles.busyRow}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.busyText}>Foto wordt geanalyseerd...</Text>
          </View>
        ) : null}
        {note ? <Text style={styles.note}>{note}</Text> : null}

        {result ? (
          <Card style={styles.resultCard}>
            <Text style={styles.resultLabel}>RICHTLIJN</Text>
            <Text style={styles.resultTitle}>{result.condition_label ?? 'Bougie geanalyseerd'}</Text>
            <Text style={styles.resultMeta}>{`Zekerheid: ${result.confidence}`}</Text>
            {result.code_detected ? (
              <Text style={styles.resultText}>
                {`Gevonden code: ${result.code_detected}${result.heat_estimate ? ` (hittegraad ${result.heat_estimate})` : ''}`}
              </Text>
            ) : null}
            {result.explanation ? <Text style={styles.resultText}>{result.explanation}</Text> : null}
            {result.description ? <Text style={styles.resultText}>{`Wat de AI zag: ${result.description}`}</Text> : null}
            {result.jet_direction || result.plug_grade_direction ? (
              <Text style={styles.resultAction}>
                {[
                  result.jet_direction ? `Mengsel: ${result.jet_direction}` : null,
                  result.plug_grade_direction ? `Hittegraad: ${result.plug_grade_direction}` : null,
                ]
                  .filter(Boolean)
                  .join('  ·  ')}
              </Text>
            ) : null}
            <Text style={styles.resultFootnote}>
              Kleuroordeel is een richtlijn, geen zekerheid. Verander nooit tegelijk de sproeier EN de hittegraad.
            </Text>
          </Card>
        ) : null}

        <View style={styles.shutterWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan bougie"
            disabled={busy}
            onPress={() => handleScan('camera')}
            style={({ pressed }) => [styles.shutter, pressed && { opacity: 0.8 }, busy && { opacity: 0.5 }]}
          >
            {busy ? <ActivityIndicator color={colors.onPrimary} /> : null}
          </Pressable>
        </View>

        <Button
          label="Foto uit galerij"
          variant="secondary"
          onPress={() => handleScan('library')}
          disabled={busy}
          style={{ marginTop: spacing.m }}
        />
        <Button
          label="Bougie lezen"
          variant="ghost"
          onPress={() => navigation.navigate('PlugRead')}
          style={{ marginTop: spacing.xs }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: layout.screenPadding, paddingTop: spacing.l, paddingBottom: spacing.xl },
  viewfinder: {
    height: 300,
    borderRadius: 26,
    backgroundColor: colors.backgroundTop,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  counter: { textAlign: 'center', fontSize: 13, color: colors.textMuted, marginTop: spacing.m },
  busyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, marginTop: spacing.s },
  busyText: { color: colors.textMuted, fontSize: 13 },
  note: { color: colors.warning, fontSize: 13, lineHeight: 18, marginTop: spacing.s, textAlign: 'center' },
  resultCard: { marginTop: spacing.m, padding: layout.cardPadding, borderRadius: 22 },
  resultLabel: { color: colors.textSubtle, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  resultTitle: { color: colors.text, fontFamily: fonts.displayBold, fontSize: 18, fontWeight: '700', marginTop: 4 },
  resultMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  resultText: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: spacing.s },
  resultAction: { color: colors.primary, fontSize: 13, fontWeight: '600', lineHeight: 19, marginTop: spacing.s },
  resultFootnote: { color: colors.textSubtle, fontSize: 12, lineHeight: 17, marginTop: spacing.s },
  shutterWrap: { alignItems: 'center', marginTop: spacing.xl },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: colors.text,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
