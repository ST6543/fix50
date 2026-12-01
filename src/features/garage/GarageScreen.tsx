/** Garage-tab — Tuning en GPS-test bij elkaar, met segment-switch bovenin. */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useRoute } from '@react-navigation/native';

import TuningScreen from '@/features/tuning/TuningScreen';
import PerformanceScreen from '@/features/performance/PerformanceScreen';
import FuelScreen from '@/features/fuel/FuelScreen';
import { SegmentSwitch, TabHeader } from '@/components/ui';
import SyncBanner from '@/components/SyncBanner';
import { colors, spacing } from '@/theme';

type Segment = 'tuning' | 'gpstest' | 'tankbeurten';

type TabParams = { Garage: { segment?: Segment } | undefined };

export default function GarageScreen() {
  const route = useRoute<RouteProp<TabParams, 'Garage'>>();
  const [segment, setSegment] = useState<Segment>(route.params?.segment ?? 'tuning');

  useEffect(() => {
    if (route.params?.segment) setSegment(route.params.segment);
  }, [route.params?.segment]);

  // Zonder iconen: met drie labels naast elkaar hield "Tankbeurten" op een
  // smal scherm geen ruimte over en werd het afgekapt.
  const segments = [
    { key: 'tuning' as const, label: 'Tuning' },
    { key: 'tankbeurten' as const, label: 'Tankbeurten' },
    { key: 'gpstest' as const, label: 'GPS-test' },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Kleine tabnaam: de grote kop staat op het scherm zelf (PageHeadline). */}
      <TabHeader title="Garage" compact />
      {/* Nog niet verzonden wijzigingen — ook zichtbaar op de tab waar ze gemaakt zijn. */}
      <SyncBanner style={styles.banner} />
      <SegmentSwitch segments={segments} value={segment} onChange={setSegment} style={styles.switchRow} />
      <View style={styles.body}>
        {segment === 'tuning' ? (
          <TuningScreen embedded />
        ) : segment === 'tankbeurten' ? (
          <FuelScreen />
        ) : (
          <PerformanceScreen embedded />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  banner: { marginHorizontal: spacing.xl, marginTop: spacing.s },
  switchRow: { marginHorizontal: spacing.m, marginTop: spacing.s, marginBottom: spacing.s },
  body: { flex: 1 },
});
