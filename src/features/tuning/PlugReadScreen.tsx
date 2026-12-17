/** Bougie lezen — de vier bougiekleuren na een volgas-test. */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import type { AppNav } from '@/navigation/types';

import { Button, Card, PageHeadline } from '@/components/ui';
import { createThemedStyles, colors, fonts, layout, spacing } from '@/theme';

type Tone = 'goed' | 'arm' | 'rijk' | 'olie';

type PlugTone = 'success' | 'warning' | 'danger';

const PLUGS: { id: Tone; title: string; desc: string; tone: PlugTone; ceramic: string; tip: string }[] = [
  {
    id: 'goed',
    title: 'Lichtbruin',
    desc: 'Goed mengsel.',
    tone: 'success',
    ceramic: '#FFF1E3',
    tip: '#FFF1E3',
  },
  {
    id: 'arm',
    title: 'Wit',
    desc: 'Te arm. Sproeier groter.',
    tone: 'warning',
    ceramic: '#ECEAE4',
    tip: '#ECEAE4',
  },
  {
    id: 'rijk',
    title: 'Zwart, droog',
    desc: 'Te rijk. Sproeier kleiner.',
    tone: 'warning',
    ceramic: '#15171B',
    tip: '#0E0F11',
  },
  {
    id: 'olie',
    title: 'Nat, olie',
    desc: 'Slijtage of te veel olie.',
    tone: 'danger',
    ceramic: '#1E2126',
    tip: '#15171B',
  },
];

/** Kleur uit het actieve palet, per render opgehaald (licht/donker). */
function plugColor(tone: PlugTone): string {
  if (tone === 'success') return colors.success;
  if (tone === 'warning') return colors.warning;
  return colors.danger;
}

function PlugArt({ ceramic, tip }: { ceramic: string; tip: string }) {
  return (
    <Svg width={64} height={84} viewBox="0 0 64 84">
      <Rect x={28} y={0} width={8} height={10} rx={2} fill={colors.surfaceHigh} />
      <Rect x={20} y={9} width={24} height={34} rx={5} fill={ceramic} />
      <Rect x={15} y={43} width={34} height={13} rx={2} fill={colors.surfaceAlt} />
      <Rect x={20} y={56} width={24} height={16} fill={colors.surfaceHigh} />
      <Line x1={20} y1={60} x2={44} y2={60} stroke={colors.textSubtle} strokeWidth={1.2} />
      <Line x1={20} y1={65} x2={44} y2={65} stroke={colors.textSubtle} strokeWidth={1.2} />
      <Line x1={32} y1={72} x2={32} y2={80} stroke={tip} strokeWidth={3} />
      <Line x1={32} y1={80} x2={40} y2={80} stroke={tip} strokeWidth={3} />
      <Circle cx={32} cy={20} r={8} fill={tip} opacity={0.45} />
    </Svg>
  );
}

export default function PlugReadScreen() {
  const navigation = useNavigation<AppNav>();
  const [selected, setSelected] = useState<Tone>('goed');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeadline title="Bougie lezen" sub="De kleur zegt iets over het mengsel." />

        <View style={styles.grid}>
          {[PLUGS.slice(0, 2), PLUGS.slice(2)].map((row, ri) => (
            <View key={ri} style={styles.gridRow}>
              {row.map((p) => {
                const active = selected === p.id;
                const tint = plugColor(p.tone);
                return (
                  <Card
                    key={p.id}
                    onPress={() => setSelected(p.id)}
                    style={[styles.card, active && { borderWidth: 2, borderColor: tint }]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={p.title}
                      accessibilityState={{ selected: active }}
                      onPress={() => setSelected(p.id)}
                    >
                      <PlugArt ceramic={p.ceramic} tip={p.tip} />
                      <Text style={[styles.cardTitle, { color: tint }]}>{p.title}</Text>
                      <Text style={styles.cardDesc}>{p.desc}</Text>
                    </Pressable>
                  </Card>
                );
              })}
            </View>
          ))}
        </View>

        <View style={{ flex: 1 }} />
        <Button label="Scan mijn bougie" onPress={() => navigation.navigate('PlugScan')} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: layout.screenPadding, paddingTop: spacing.l, paddingBottom: spacing.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.l },
  gridRow: { flexDirection: 'row', gap: spacing.s, padding: spacing.s },
  card: { padding: 14, borderRadius: 22, borderWidth: 2, borderColor: colors.border },
  cardTitle: { fontFamily: fonts.bodyBold, fontSize: 15, fontWeight: '700', marginTop: 6 },
  cardDesc: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginTop: 2 },
}));
