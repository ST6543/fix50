import React from 'react';
import { colors } from '@/theme';
/**
 * Scooter-illustratie uit het ontwerp (Home). Exact overgenomen uit
 * "FIX50 — Ontwerp.html", zodat het hero-vlak klopt met de ontwerpbestanden.
 */
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

export default function ScooterIllustration({ height = 150 }: { height?: number }) {
  return (
    <Svg width={(height * 330) / 192} height={height} viewBox="0 0 330 192" accessibilityLabel="Scooter">
      <Defs>
        <LinearGradient id="bd" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.primaryLight} stopOpacity={1} />
          <Stop offset="0.55" stopColor={colors.primary} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.primaryDeep} stopOpacity={1} />
        </LinearGradient>
        <LinearGradient id="rm" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={colors.surfaceHigh} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.textMuted} stopOpacity={1} />
        </LinearGradient>
        <LinearGradient id="ex" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.textMuted} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.surfaceAlt} stopOpacity={1} />
        </LinearGradient>
        <RadialGradient id="hl">
          <Stop offset="0" stopColor={colors.warning} stopOpacity={0.9} />
          <Stop offset="1" stopColor={colors.warning} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="170" cy="180" rx="150" ry="8" fill={colors.background} opacity={0.25} />
      <Circle cx="276" cy="54" r="34" fill="url(#hl)" />
      <Rect x="8" y="138" width="68" height="14" rx="7" fill="url(#ex)" />
      <Path
        d="M46 128C44 96 72 74 116 72L198 72C210 72 218 78 224 90L240 122L270 126L270 136L52 136Z"
        fill="url(#bd)"
      />
      <Path
        d="M70 92C88 80 110 76 134 76"
        fill="none"
        stroke={colors.textMuted}
        strokeOpacity={0.3}
        strokeWidth={3}
        strokeLinecap="round"
      />
      <Path d="M96 70C102 52 158 48 200 58L202 72L98 74Z" fill={colors.cardBottom} />
      <Path d="M104 62C130 56 170 55 196 60" fill="none" stroke={colors.textSubtle} strokeWidth={2} />
      <Path d="M226 40L272 126L294 126L252 34Z" fill="url(#bd)" />
      <Path d="M240 36L262 28" stroke={colors.textMuted} strokeWidth={6} strokeLinecap="round" />
      <Path d="M262 28L270 20" stroke={colors.border} strokeWidth={6} strokeLinecap="round" />
      <Circle cx="272" cy="56" r="10" fill={colors.warningSubtle} />
      <Rect x="42" y="94" width="8" height="14" rx="3" fill={colors.danger} />
      <Path d="M272 70L288 146" stroke={colors.textMuted} strokeWidth={6} strokeLinecap="round" />

      {/* Voorwiel */}
      <Circle cx="84" cy="146" r="33" fill={colors.surfaceAlt} stroke={colors.border} strokeWidth={3} />
      <Circle cx="84" cy="146" r="27" fill="none" stroke={colors.surfaceHigh} strokeWidth={2} />
      <Circle cx="84" cy="146" r="20" fill="url(#rm)" />
      <Circle cx="84" cy="146" r="15" fill={colors.surface} />
      <G stroke={colors.textMuted} strokeWidth={2.5} strokeLinecap="round">
        <Line x1="89" y1="146" x2="98" y2="146" />
        <Line x1="86.5" y1="150.3" x2="91" y2="158.1" />
        <Line x1="81.5" y1="150.3" x2="77" y2="158.1" />
        <Line x1="79" y1="146" x2="70" y2="146" />
        <Line x1="81.5" y1="141.7" x2="77" y2="133.9" />
        <Line x1="86.5" y1="141.7" x2="91" y2="133.9" />
      </G>
      <Circle cx="84" cy="146" r="5" fill={colors.textMuted} />

      {/* Achterwiel */}
      <Circle cx="288" cy="146" r="33" fill={colors.surfaceAlt} stroke={colors.border} strokeWidth={3} />
      <Circle cx="288" cy="146" r="27" fill="none" stroke={colors.surfaceHigh} strokeWidth={2} />
      <Circle cx="288" cy="146" r="20" fill="url(#rm)" />
      <Circle cx="288" cy="146" r="15" fill={colors.surface} />
      <G stroke={colors.textMuted} strokeWidth={2.5} strokeLinecap="round">
        <Line x1="293" y1="146" x2="302" y2="146" />
        <Line x1="290.5" y1="150.3" x2="295" y2="158.1" />
        <Line x1="285.5" y1="150.3" x2="281" y2="158.1" />
        <Line x1="283" y1="146" x2="274" y2="146" />
        <Line x1="285.5" y1="141.7" x2="281" y2="133.9" />
        <Line x1="290.5" y1="141.7" x2="295" y2="133.9" />
      </G>
      <Circle cx="288" cy="146" r="5" fill={colors.textMuted} />
      <Path d="M250 142A40 40 0 0 1 326 142" fill="none" stroke="url(#bd)" strokeWidth={7} strokeLinecap="round" />
    </Svg>
  );
}
