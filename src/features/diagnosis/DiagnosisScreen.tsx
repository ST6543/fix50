/** Diagnose tab — de belangrijkste ingang: hero-metrics, activiteit en snelle chips. */
import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNav } from '@/navigation/types';

import { Button, Card, Chip, IconTile, PageHeadline, SectionTitle } from '@/components/ui';
import { MiniBarChart } from '@/components/charts';
import { CountUp, FadeInView } from '@/components/motion';
import { ChatIcon, MotoIcon } from '@/components/icons';
import { useScooters } from '@/hooks/useScooters';
import { CHAT_QUICK_ACTIONS } from '@/constants/branding';
import * as chatService from '@/services/chat';
import { activityLast7Days, timeAgo } from '@/lib/format';
import { colors, fonts, spacing, typography } from '@/theme';
import type { ChatSession } from '@/types';

type Nav = AppNav;

function isThisMonth(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

export default function DiagnosisScreen({ embedded = false }: { embedded?: boolean }) {
  const navigation = useNavigation<Nav>();
  const { activeScooter } = useScooters();
  const [sessions, setSessions] = useState<ChatSession[] | null>(null);
  /** Een mislukte query mag niet als "nog geen gesprekken" tellen. */
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    chatService
      .listSessions()
      .then(setSessions)
      .catch(() => {
        setFailed(true);
        setSessions([]);
      });
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const loaded = sessions !== null;
  const total = sessions?.length ?? 0;
  const weekActivity = sessions ? activityLast7Days(sessions, (s) => s.updated_at) : [];

  function openChat(seed?: string) {
    navigation.navigate('ChatDetail', seed ? { seedMessage: seed } : undefined);
  }

  return (
    <SafeAreaView style={styles.safe} edges={embedded ? [] : ['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content}>
          <FadeInView>
            <PageHeadline
              eyebrow={
                activeScooter
                  ? [activeScooter.name, activeScooter.engine_type, activeScooter.fuel_system]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Diagnose'
              }
              title="Diagnose-assistent"
              sub='Beschrijf wat er mis is — bijvoorbeeld: "hij start wel, maar valt meteen uit".'
            />
          </FadeInView>

          {/* Cijfers in één rustige kaart: geen gekleurde tegels ernaast, want
              het oranje is op dit scherm voor de actie (Chat openen). */}
          <FadeInView index={1}>
            <Card>
              <Text style={typography.eyebrow}>Diagnoses tot nu toe</Text>
              <View style={styles.heroValueRow}>
                {loaded ? (
                  <CountUp value={total} style={styles.heroValue} />
                ) : (
                  <Text style={styles.heroValue}>—</Text>
                )}
              </View>
              <Text style={styles.heroCaption}>
                {sessions && sessions[0]
                  ? `Laatste activiteit: ${timeAgo(sessions[0].updated_at)}`
                  : loaded
                    ? 'Nog geen gesprekken gestart'
                    : ' '}
              </Text>
              <View style={styles.heroSplit}>
                <View style={styles.heroSplitCell}>
                  <Text style={styles.heroSplitValue}>
                    {weekActivity.reduce((a, d) => a + d.value, 0)}
                  </Text>
                  <Text style={styles.heroSplitLabel}>deze week</Text>
                </View>
                <View style={styles.heroSplitDivider} />
                <View style={styles.heroSplitCell}>
                  <Text style={styles.heroSplitValue}>
                    {sessions ? sessions.filter((s) => isThisMonth(s.updated_at)).length : 0}
                  </Text>
                  <Text style={styles.heroSplitLabel}>deze maand</Text>
                </View>
              </View>
            </Card>
          </FadeInView>

          {failed ? (
            <Card style={styles.loadErrorCard}>
              <Text style={styles.loadErrorTitle}>Gesprekken niet geladen</Text>
              <Text style={styles.loadErrorBody}>
                De cijfers hieronder zijn niet opgehaald, dus ze zeggen niets over je gebruik.
                Controleer je verbinding en probeer het opnieuw.
              </Text>
              <Button
                label="Opnieuw proberen"
                variant="secondary"
                onPress={() => {
                  setSessions(null);
                  load();
                }}
                style={{ marginTop: spacing.m }}
              />
            </Card>
          ) : null}

          {/* 7-daagse activiteit */}
          <FadeInView index={3}>
            <SectionTitle>Activiteit — laatste 7 dagen</SectionTitle>
            <Card style={styles.chartCard}>
              {sessions && sessions.length > 0 ? (
                <MiniBarChart data={weekActivity} />
              ) : loaded ? (
                <Text style={styles.hint}>Nog geen activiteit deze week.</Text>
              ) : null}
            </Card>
          </FadeInView>

          {/* Scooter-context */}
          <FadeInView index={4}>
            {activeScooter ? (
              <Card style={styles.scooterCard}>
                <View style={styles.scooterRow}>
                  <IconTile tone="neutral">
                    <MotoIcon size={20} color={colors.textMuted} />
                  </IconTile>
                  <View style={styles.scooterText}>
                    <Text style={styles.scooterLabel}>Analyseren bij</Text>
                    <Text style={styles.scooterName}>
                      {activeScooter.name}
                      {activeScooter.engine_type ? ` · ${activeScooter.engine_type}` : ''}
                    </Text>
                  </View>
                </View>
              </Card>
            ) : (
              <Card style={styles.scooterCard}>
                <Text style={styles.scooterLabelOnly}>
                  Geen scooter geselecteerd — diagnose werkt beter met je bloktype.
                </Text>
              </Card>
            )}
          </FadeInView>

          <FadeInView index={5}>
            <Button
              label="Chat openen"
              icon={<ChatIcon size={16} color={colors.onPrimary} />}
              onPress={() => openChat()}
              style={{ marginTop: spacing.m }}
            />
          </FadeInView>

          <FadeInView index={6}>
            <Text style={styles.chipsTitle}>Of tik op een veelvoorkomend probleem:</Text>
            <View style={styles.chipsWrap}>
              {CHAT_QUICK_ACTIONS.map((c) => (
                <Chip key={c} label={c} onPress={() => openChat(c)} />
              ))}
            </View>
          </FadeInView>

          <FadeInView index={7}>
            <Card onPress={() => navigation.navigate('ChatHistory')} style={{ marginTop: spacing.m }}>
              <Text style={styles.historyTitle}>Gesprekken bekijken</Text>
              <Text style={styles.historySub}>Vorige diagnoses opnieuw lezen of verwijderen</Text>
            </Card>
          </FadeInView>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: spacing.xxl },
  heroValueRow: { marginTop: spacing.xs },
  heroValue: {
    fontFamily: fonts.displayBold,
    fontSize: 40,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -1,
  },
  heroCaption: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12.5, marginTop: 2 },
  heroSplit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.l,
    marginTop: spacing.l,
    paddingTop: spacing.m,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  heroSplitCell: { flex: 1 },
  heroSplitValue: {
    fontFamily: fonts.displayBold,
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  heroSplitLabel: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11.5, marginTop: 1 },
  heroSplitDivider: { width: 1, height: 28, backgroundColor: colors.borderSoft },
  chartCard: { paddingVertical: spacing.l },
  hint: { color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.l },
  loadErrorCard: { marginTop: spacing.m, borderColor: 'rgba(239,68,68,0.32)' },
  loadErrorTitle: {
    color: colors.danger,
    fontFamily: fonts.bodySemiBold,
    fontSize: 14.5,
    fontWeight: '600',
  },
  loadErrorBody: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2,
  },
  scooterCard: { marginTop: spacing.xl },
  scooterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  scooterText: { flex: 1 },
  scooterLabel: { color: colors.textMuted, fontSize: 12, marginBottom: 2 },
  scooterName: { color: colors.text, fontFamily: fonts.display, fontWeight: '700', fontSize: 16 },
  scooterLabelOnly: { color: colors.textMuted, fontSize: 13 },
  chipsTitle: {
    color: colors.textMuted,
    fontFamily: fonts.display,
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 1,
    marginTop: spacing.xl,
    marginBottom: spacing.s,
    textTransform: 'uppercase' as const,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  historyTitle: { color: colors.text, fontWeight: '700' },
  historySub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
});
