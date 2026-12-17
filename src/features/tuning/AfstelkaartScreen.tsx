/** Afstelkaart per gasstand — welk onderdeel beheerst welk gasbereik. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { AppNav } from '@/navigation/types';

import { Card, PageHeadline } from '@/components/ui';
import { createThemedStyles, colors, fonts, layout, spacing } from '@/theme';

const BAND_LABELS = [
  { label: '0 – ¼ gas', tone: 'success' as const },
  { label: '¼ – ¾ gas', tone: 'warning' as const },
  { label: '¾ – vol gas', tone: 'primary' as const },
] as const;

const ROWS = [
  { range: 'Stationair', component: 'Stationair-schroef', circuit: 'idle' as const },
  { range: 'Middenbereik', component: 'Naaldclip', circuit: 'mid' as const },
  { range: 'Vol gas', component: 'Hoofdsproeier', circuit: 'full' as const },
];

export default function AfstelkaartScreen() {
  const navigation = useNavigation<AppNav>();
  const bands = BAND_LABELS.map((b) => ({ ...b, color: colors[b.tone] }));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeadline title="Afstelkaart" sub="Per gasstand: wat stel je af?" />

        <Card style={styles.bandCard}>
          <View style={styles.bars}>
            {bands.map((b) => (
              <View key={b.label} style={[styles.bar, { backgroundColor: b.color }]} />
            ))}
          </View>
          <View style={styles.barLabels}>
            {bands.map((b) => (
              <Text key={b.label} style={styles.barLabel}>
                {b.label}
              </Text>
            ))}
          </View>
        </Card>

        <Card style={styles.listCard}>
          {ROWS.map((row, i) => (
            <Pressable
              key={row.range}
              accessibilityRole="button"
              accessibilityLabel={`Verstel ${row.range}`}
              onPress={() => navigation.navigate('Afstel', { circuit: row.circuit, partLabel: row.component })}
              style={({ pressed }) => [
                styles.row,
                i > 0 && styles.rowDivider,
                pressed && { opacity: 0.7 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{row.range}</Text>
                <Text style={styles.rowSub}>{row.component}</Text>
              </View>
              <Text style={styles.rowAction}>Verstel</Text>
            </Pressable>
          ))}
        </Card>

        <Card style={styles.tipCard}>
          <Text style={styles.tipText}>Stel altijd één ding tegelijk af en meet daarna opnieuw.</Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.l, paddingBottom: spacing.xl, gap: spacing.m },
  bandCard: { padding: layout.cardPadding },
  bars: { flexDirection: 'row', gap: 6, height: 26 },
  bar: { flex: 1, borderRadius: 13 },
  barLabels: { flexDirection: 'row', marginTop: spacing.s },
  barLabel: { flex: 1, color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  listCard: { paddingVertical: 2, paddingHorizontal: layout.cardPadding },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, gap: spacing.m },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.borderSoft },
  rowTitle: { color: colors.text, fontFamily: fonts.bodySemiBold, fontSize: 15, fontWeight: '600' },
  rowSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  rowAction: { color: colors.primary, fontFamily: fonts.bodySemiBold, fontSize: 15, fontWeight: '600' },
  tipCard: { padding: layout.cardPadding },
  tipText: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
}));
