/** CVT-onderdelen — overzicht van variateur, drukveer, snaar en trekveren. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import type { AppNav } from '@/navigation/types';

import { Button, Card, PageHeadline } from '@/components/ui';
import { useScooters } from '@/hooks/useScooters';
import { createThemedStyles, colors, fonts, layout, spacing } from '@/theme';

function CvtDiagram() {
  const rollers = [0, 60, 120, 180, 240, 300].map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return { x: 90 + Math.cos(rad) * 24, y: 75 + Math.sin(rad) * 24 };
  });
  return (
    <Svg viewBox="0 0 320 150" width="100%" height={160}>
      {/* Snaar tussen voor- en achterpoelie */}
      <Line x1={90} y1={41} x2={240} y2={48} stroke={colors.textMuted} strokeWidth={7} strokeLinecap="round" />
      <Line x1={90} y1={109} x2={240} y2={102} stroke={colors.textMuted} strokeWidth={7} strokeLinecap="round" />
      {/* Variateur met rollengewichten */}
      <Circle cx={90} cy={75} r={34} fill={colors.surfaceHigh} stroke={colors.border} strokeWidth={1.5} />
      <Circle cx={90} cy={75} r={14} fill={colors.surface} />
      {rollers.map((r, i) => (
        <Circle key={i} cx={r.x} cy={r.y} r={5} fill={colors.primary} />
      ))}
      {/* Achterpoelie */}
      <Circle cx={240} cy={75} r={27} fill={colors.surfaceHigh} stroke={colors.border} strokeWidth={1.5} />
      <Circle cx={240} cy={75} r={17} fill={colors.surface} />
      {/* Drukveer tussen de poelies */}
      <Line x1={174} y1={75} x2={190} y2={63} stroke={colors.textMuted} strokeWidth={2} />
      <Line x1={190} y1={63} x2={190} y2={87} stroke={colors.textMuted} strokeWidth={2} />
      <Line x1={190} y1={87} x2={206} y2={75} stroke={colors.textMuted} strokeWidth={2} />
      {/* Genummerde punten */}
      {[
        { x: 46, y: 22, n: '1' },
        { x: 46, y: 128, n: '2' },
        { x: 165, y: 18, n: '3' },
        { x: 282, y: 128, n: '4' },
      ].map((m) => (
        <React.Fragment key={m.n}>
          <Circle cx={m.x} cy={m.y} r={11} fill={colors.background} stroke={colors.primary} strokeWidth={2} />
          <SvgText x={m.x} y={m.y + 4} fill={colors.text} fontSize={12} fontWeight="700" textAnchor="middle">
            {m.n}
          </SvgText>
        </React.Fragment>
      ))}
    </Svg>
  );
}

export default function CvtPartsScreen() {
  const navigation = useNavigation<AppNav>();
  const { setup } = useScooters();

  const rows = [
    {
      n: '1',
      title: 'Rollengewicht',
      sub: 'Rollen in de variateur',
      value: setup?.rollen?.trim() || 'Onbekend',
      tone: colors.text,
    },
    {
      n: '2',
      title: 'Drukveer',
      sub: 'Veerkracht',
      value: setup?.drukveer?.trim() || 'Onbekend',
      tone: colors.text,
    },
    {
      n: '3',
      title: 'Aandrijfsnaar',
      sub: 'Slijtage controleren',
      value: 'Controle',
      tone: colors.warning,
    },
    {
      n: '4',
      title: 'Trekveren',
      sub: 'Koppeling',
      value: setup?.trekveren?.trim() || 'Onbekend',
      tone: colors.text,
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeadline title="CVT-onderdelen" sub="Variateur, drukveer, snaar en trekveren" />

        <Card style={styles.diagramCard}>
          <CvtDiagram />
        </Card>

        <Card style={styles.listCard}>
          {rows.map((row, i) => (
            <View key={row.n} style={[styles.row, i > 0 && styles.rowDivider]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{`${row.n}  ${row.title}`}</Text>
                <Text style={styles.rowSub}>{row.sub}</Text>
              </View>
              <Text style={[styles.rowValue, { color: row.tone }]}>{row.value}</Text>
            </View>
          ))}
        </Card>

        <Text style={styles.hint}>
          Waarden komen uit je scooter-setup. Niet ingevulde onderdelen staan als onbekend.
        </Text>

        <View style={{ flex: 1 }} />
        <Button label="Simuleer snelheid en toeren" onPress={() => navigation.navigate('TuningSimulator')} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: layout.screenPadding, paddingTop: spacing.l, paddingBottom: spacing.xl },
  diagramCard: { paddingHorizontal: 12, paddingVertical: 14, marginBottom: spacing.m },
  listCard: { paddingVertical: 2, paddingHorizontal: layout.cardPadding },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, gap: spacing.m },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.borderSoft },
  rowTitle: { color: colors.text, fontFamily: fonts.bodySemiBold, fontSize: 15, fontWeight: '600' },
  rowSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  rowValue: { fontSize: 15, fontWeight: '600', fontFamily: fonts.bodySemiBold, textAlign: 'right' },
  hint: { color: colors.textSubtle, fontSize: 12, lineHeight: 17, marginTop: spacing.m, marginBottom: spacing.l },
}));
