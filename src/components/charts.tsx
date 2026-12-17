/**
 * FIX50 charts — rustige, professionele grafieken in de Stitch-designtaal.
 * Ontwerpprincipes: veel witruimte, kleur alleen semantisch (oranje accent),
 * dunne gridlines zonder as-frame, vloeiende lijnen met een zachte gradient
 * onder de curve, en motion met betekenis (gegroeide balken, fade-in).
 */
import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Polyline, Stop } from 'react-native-svg';

import { FadeInView, GrowInView } from '@/components/motion';
import { createThemedStyles, colors, fonts, spacing } from '@/theme';

/** Breed canvas dat met preserveAspectRatio="none" de volle kaartbreedte vult. */
const CHART_W = 1000;

/**
 * Vloeiende lijn door de punten (Catmull-Rom → kubieke bézier).
 * Voorkomt de hoekige "polyline"-look zonder de data te veranderen: elk punt
 * blijft exact op zijn waarde, alleen de segmenten ertussen worden afgerond.
 */
function smoothPath(points: readonly (readonly [number, number])[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  if (points.length < 3) {
    return points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }
  let d = `M${first[0].toFixed(1)},${first[1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Eén gridstijl voor alle grafieken: dun, gedempt en gestippeld. */
const GRID_DASH = '2 7';

// ── MiniBarChart ─────────────────────────────────────────────
/** Geanimeerde balkgrafiek (bijv. 7-daagse activiteit). Balken groeien met stagger van onderaf. */
export function MiniBarChart({
  data,
  height = 110,
  style,
}: {
  data: { label: string; value: number }[];
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const lastIndex = data.length - 1;

  return (
    <View style={[styles.chartRow, style]}>
      {data.map((d, i) => {
        const isPeak = d.value > 0 && d.value === max;
        const isLast = i === lastIndex;
        const barHeight = d.value > 0 ? Math.max(7, (d.value / max) * height) : 5;
        return (
          <View key={`${d.label}-${i}`} style={styles.barCol}>
            <View style={[styles.barTrack, { height }]}>
              <GrowInView index={i} style={styles.barGrow}>
                <View
                  style={[
                    styles.bar,
                    {
                      height: barHeight,
                      backgroundColor: d.value > 0 ? colors.primary : colors.surfaceHigh,
                      // Eén accent, maar wel hiërarchie: de piek en de laatste
                      // dag staan vol in oranje, de rest iets gedempt.
                      opacity: d.value > 0 ? (isPeak || isLast ? 1 : 0.55) : 1,
                    },
                  ]}
                />
              </GrowInView>
            </View>
            <Text style={[styles.barLabel, (isPeak || isLast) && styles.barLabelStrong]} numberOfLines={1}>
              {d.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// ── TrendChart ───────────────────────────────────────────────
/**
 * Trendlijn van een waarde over tijd (bijv. verbruik per tankbeurt).
 * Punten zijn chronologisch; automatisch geschaald met marge, met markeerpunten.
 * Geeft null bij minder dan 2 punten — caller toont dan niets.
 */
export function TrendChart({
  data,
  height = 120,
  style,
}: {
  data: { label: string; value: number }[];
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  // Breed canvas dat met preserveAspectRatio="none" de volle kaartbreedte vult;
  // non-scaling-stroke houdt de lijnen even dik op elk venster.
  const [boxWidth, setBoxWidth] = useState(0);
  const gradientId = useRef(`trend-${Math.random().toString(36).slice(2, 8)}`).current;

  const PAD = { top: 14, bottom: 12, left: 10, right: 10 };
  const markerScaleX = boxWidth > 0 ? CHART_W / boxWidth : 1;
  const inner = height - PAD.top - PAD.bottom;

  const geometry = useMemo(() => {
    if (data.length < 2) return null;
    const values = data.map((d) => d.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || Math.abs(max) * 0.15 || 1;
    const vMin = min - range * 0.25;
    const vMax = max + range * 0.25;
    const coords = data.map((d, i) => {
      const x = PAD.left + (i / (data.length - 1)) * (CHART_W - PAD.left - PAD.right);
      const y = PAD.top + (1 - (d.value - vMin) / (vMax - vMin)) * inner;
      return [x, y] as const;
    });
    const line = smoothPath(coords);
    const last = coords[coords.length - 1]!;
    const first = coords[0]!;
    const base = height - PAD.bottom;
    const area = `${line} L${last[0].toFixed(1)},${base.toFixed(1)} L${first[0].toFixed(1)},${base.toFixed(1)} Z`;
    return { coords, line, area };
  }, [data, height, inner, PAD.bottom, PAD.left, PAD.right, PAD.top]);

  if (!geometry) return null;

  return (
    <View
      style={[styles.chartWrap, style]}
      onLayout={(e) => setBoxWidth(e.nativeEvent?.layout.width ?? 0)}
    >
      <FadeInView style={styles.chartWrap}>
        <Svg viewBox={`0 0 ${CHART_W} ${height}`} width="100%" height={height} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.primary} stopOpacity={0.32} />
              <Stop offset="0.55" stopColor={colors.primary} stopOpacity={0.1} />
              <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
            </LinearGradient>
          </Defs>

          {[0.33, 0.66].map((f) => (
            <Line
              key={f}
              x1={PAD.left}
              x2={CHART_W - PAD.right}
              y1={PAD.top + f * inner}
              y2={PAD.top + f * inner}
              stroke={colors.borderSoft}
              strokeWidth={1}
              strokeDasharray={GRID_DASH}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          <Path d={geometry.area} fill={`url(#${gradientId})`} />
          <Path
            d={geometry.line}
            fill="none"
            stroke={colors.primary}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />

          {geometry.coords.slice(0, -1).map(([x, y], i) => (
            <Circle key={i} cx={x} cy={y} r={2.4 * markerScaleX} fill={colors.primaryDim} opacity={0.9} />
          ))}
          {/* Laatste punt: gevulde stip met een ring in de kaartkleur, zodat hij loskomt van de lijn. */}
          <Circle
            cx={geometry.coords[geometry.coords.length - 1]![0]}
            cy={geometry.coords[geometry.coords.length - 1]![1]}
            r={4.2 * markerScaleX}
            fill={colors.primary}
            stroke={colors.surface}
            strokeWidth={2}
          />
        </Svg>
        <View style={styles.axisRow}>
          <Text style={styles.axisLabel} numberOfLines={1}>
            {data[0]!.label}
          </Text>
          <Text style={[styles.axisLabel, styles.axisLabelStrong]} numberOfLines={1}>
            {data[data.length - 1]!.label}
          </Text>
        </View>
      </FadeInView>
    </View>
  );
}

// ── SpeedChart ───────────────────────────────────────────────
/** Lijngrafiek van snelheid over tijd: gradient-vulling, minimale gridlines, fade-in. */
export function SpeedChart({
  points,
  height = 150,
  style,
}: {
  points: { t_ms: number; speed_kmh: number }[];
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const gradientId = useRef(`speed-${Math.random().toString(36).slice(2, 8)}`).current;
  // Zelfde aanpak als de simulatorgrafiek: breed canvas plus non-scaling-stroke,
  // zodat de lijndikte niet vervormt wanneer de kaart breder wordt.
  const PAD = { top: 12, bottom: 10, left: 6, right: 6 };
  const inner = height - PAD.top - PAD.bottom;

  const { linePath, areaPath, maxT } = useMemo(() => {
    const maxT = Math.max(...points.map((p) => p.t_ms), 1);
    const maxS = Math.max(...points.map((p) => p.speed_kmh), 10);
    const coords = points.map((p) => {
      const x = PAD.left + (p.t_ms / maxT) * (CHART_W - PAD.left - PAD.right);
      const y = PAD.top + (1 - p.speed_kmh / maxS) * inner;
      return [x, y] as const;
    });
    const line = smoothPath(coords);
    const first = coords[0];
    const last = coords.length > 1 ? coords[coords.length - 1] : undefined;
    const base = height - PAD.bottom;
    const area =
      first && last
        ? `${line} L${last[0].toFixed(1)},${base.toFixed(1)} L${first[0].toFixed(1)},${base.toFixed(1)} Z`
        : '';
    return { linePath: line, areaPath: area, maxT };
  }, [points, height, inner, PAD.bottom, PAD.left, PAD.right, PAD.top]);

  return (
    <FadeInView style={[styles.chartWrap, style]}>
      <Svg viewBox={`0 0 ${CHART_W} ${height}`} width="100%" height={height} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.3} />
            <Stop offset="0.6" stopColor={colors.primary} stopOpacity={0.08} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </LinearGradient>
        </Defs>

        {/* Minimale gridlines: dun en gedempt, geen as-frame */}
        {[0.25, 0.5, 0.75].map((f) => (
          <Line
            key={f}
            x1={PAD.left}
            x2={CHART_W - PAD.right}
            y1={PAD.top + (1 - f) * inner}
            y2={PAD.top + (1 - f) * inner}
            stroke={colors.borderSoft}
            strokeWidth={1}
            strokeDasharray={GRID_DASH}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <Line
          x1={PAD.left}
          x2={CHART_W - PAD.right}
          y1={height - PAD.bottom}
          y2={height - PAD.bottom}
          stroke={colors.borderSoft}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />

        {areaPath ? <Path d={areaPath} fill={`url(#${gradientId})`} /> : null}
        <Path
          d={linePath}
          fill="none"
          stroke={colors.primary}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </Svg>

      <View style={styles.axisRow}>
        <Text style={styles.axisLabel}>0 s</Text>
        <Text style={[styles.axisLabel, styles.axisLabelStrong]}>{(maxT / 1000).toFixed(1)} s</Text>
      </View>
    </FadeInView>
  );
}

// ── MultiLineChart ───────────────────────────────────────────
/**
 * Meerdere voorspellingslijnen in één grafiek, met optionele onzekerheidsband.
 * Voorspellingen horen gestreept te zijn; echte metingen doorgetrokken.
 */
export function MultiLineChart({
  series,
  band,
  height = 180,
  xMax = 110,
  yMax = 12000,
  xUnit = 'km/u',
  yUnit = 'rpm',
}: {
  series: {
    label: string;
    color: string;
    dashed?: boolean;
    dash?: string;
    /** 1 = volle nadruk; lager dimt de lijn (bijv. niet-geselecteerde scenario's). */
    opacity?: number;
    width?: number;
    points: { x: number; y: number }[];
  }[];
  band?: { points: { x: number; yLow: number; yHigh: number }[]; color: string };
  height?: number;
  xMax?: number;
  yMax?: number;
  xUnit?: string;
  yUnit?: string;
}) {
  // Breed canvas dat met preserveAspectRatio="none" altijd de volle kaartbreedte vult.
  // De lijnen gebruiken non-scaling-stroke, zodat ze op elk scherm even dik blijven.
  const PAD = { top: 14, bottom: 20, left: 30, right: 14 };
  const innerW = CHART_W - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const px = (x: number) => PAD.left + (Math.min(Math.max(x, 0), xMax) / xMax) * innerW;
  const py = (y: number) => PAD.top + (1 - Math.min(Math.max(y, 0), yMax) / yMax) * innerH;
  const baseline = height - PAD.bottom;

  const bandPoints = band
    ? [
        ...band.points.map((p) => `${px(p.x).toFixed(1)},${py(p.yHigh).toFixed(1)}`),
        ...[...band.points].reverse().map((p) => `${px(p.x).toFixed(1)},${py(p.yLow).toFixed(1)}`),
      ].join(' ')
    : '';

  return (
    <View style={{ alignSelf: 'stretch' }}>
      <Svg viewBox={`0 0 ${CHART_W} ${height}`} width="100%" height={height} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => (
          <Line
            key={f}
            x1={PAD.left}
            x2={CHART_W - PAD.right}
            y1={PAD.top + (1 - f) * innerH}
            y2={PAD.top + (1 - f) * innerH}
            stroke={colors.borderSoft}
            strokeWidth={1}
            strokeDasharray={GRID_DASH}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <Line
          x1={PAD.left}
          x2={CHART_W - PAD.right}
          y1={baseline}
          y2={baseline}
          stroke={colors.borderSoft}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />

        {band && bandPoints ? <Polyline points={bandPoints} fill={band.color} opacity={0.18} /> : null}

        {series.map((s) => (
          <Path
            key={s.label}
            d={smoothPath(s.points.map((p) => [px(p.x), py(p.y)] as const))}
            fill="none"
            stroke={s.color}
            opacity={s.opacity ?? 1}
            strokeWidth={s.width ?? 2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={s.dash ?? (s.dashed ? '6 6' : undefined)}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </Svg>
      <View style={styles.axisRow}>
        <Text style={styles.axisLabel}>0 {xUnit}</Text>
        <Text style={styles.axisLabel}>
          {xMax} {xUnit}
        </Text>
      </View>
      <Text style={styles.axisNote}>verticale as: 0 – {yMax.toLocaleString('nl-NL')} {yUnit}</Text>
      <View style={styles.legendRow}>
        {series.map((s) => (
          <View key={s.label} style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                { backgroundColor: s.color },
                s.dashed ? styles.legendDashed : null,
              ]}
            />
            <Text style={styles.legendText} numberOfLines={1}>
              {s.label}
            </Text>
          </View>
        ))}
        {band ? (
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, styles.legendBand, { backgroundColor: band.color }]} />
            <Text style={styles.legendText}>onzekerheid</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = createThemedStyles((colors) => ({
  chartRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.s },
  barCol: { flex: 1, alignItems: 'center', gap: spacing.s },
  /** Fijne track achter elke balk: geeft ritme zonder als data te lezen. */
  barTrack: {
    alignSelf: 'stretch',
    justifyContent: 'flex-end',
    borderRadius: 999,
    backgroundColor: colors.surfaceHigh,
    overflow: 'hidden',
  },
  barGrow: { alignSelf: 'stretch' },
  bar: { alignSelf: 'stretch', borderRadius: 999 },
  barLabel: {
    color: colors.textSubtle,
    fontFamily: fonts.body,
    fontSize: 11.5,
    letterSpacing: 0.1,
  },
  barLabelStrong: { color: colors.text, fontFamily: fonts.bodySemiBold },
  chartWrap: { alignSelf: 'stretch' },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  axisLabel: { color: colors.textSubtle, fontFamily: fonts.body, fontSize: 12 },
  axisLabelStrong: { color: colors.textMuted, fontFamily: fonts.bodyMedium },
  axisNote: { color: colors.textSubtle, fontFamily: fonts.body, fontSize: 10.5, marginTop: 1 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.m },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  legendSwatch: { width: 12, height: 3, borderRadius: 2 },
  legendDashed: { opacity: 0.7 },
  legendBand: { height: 8, borderRadius: 2, opacity: 0.35 },
  legendText: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 11.5 },
}));
