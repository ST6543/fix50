/**
 * PhotoCropModal — foto verschuiven en zoomen vóór de upload, zodat de scooter
 * mooi in de hero staat.
 *
 * Werking: de foto vult het kader altijd volledig (cover). De gebruiker schuift
 * hem met de vinger/muis en zoomt met de slider; bij opslaan rekenen we de
 * zichtbare rechthoek terug naar pixelcoördinaten van het origineel en maken we
 * die crop met expo-image-manipulator. Lukt dat niet (bijv. op een platform
 * zonder die module), dan uploaden we de originele foto in plaats van te falen.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, PanResponder, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Button, Slider } from '@/components/ui';
import { createThemedStyles, colors, fonts, layout, radii, spacing } from '@/theme';
import { showAlert } from '@/lib/alert';

/** Breedte/hoogte van de hero-foto: volle kaartbreedte, 240 px hoog. */
export const HERO_PHOTO_ASPECT = 3 / 2;

/** Gekozen foto (van expo-image-picker) vóór het bijsnijden. */
export interface CropSource {
  uri: string;
  width: number;
  height: number;
  base64?: string | null;
  mime?: string | null;
}

export interface CropPayload {
  base64: string;
  mime: string;
}

/**
 * Welk deel van de originele foto zichtbaar is, in originele beeldpunten.
 * `zoom` 1 = foto vult het kader precies; hoger = verder ingezoomd.
 */
export function computeCropRect({
  image,
  viewport,
  zoom,
  offset,
}: {
  image: { width: number; height: number };
  viewport: { width: number; height: number };
  zoom: number;
  offset: { x: number; y: number };
}): { originX: number; originY: number; width: number; height: number } {
  const baseScale = Math.max(viewport.width / image.width, viewport.height / image.height);
  const scale = baseScale * Math.max(1, zoom);
  const width = viewport.width / scale;
  const height = viewport.height / scale;
  const maxX = Math.max(0, image.width - width);
  const maxY = Math.max(0, image.height - height);
  const originX = Math.min(maxX, Math.max(0, -offset.x / scale));
  const originY = Math.min(maxY, Math.max(0, -offset.y / scale));
  return { originX, originY, width, height };
}

export function PhotoCropModal({
  visible,
  source,
  busy,
  onCancel,
  onDone,
}: {
  visible: boolean;
  source: CropSource | null;
  /** Upload van een vorige stap loopt nog — houdt de knop op "bezig". */
  busy?: boolean;
  onCancel: () => void;
  onDone: (payload: CropPayload) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);

  const viewportWidth = Math.min(windowWidth - layout.screenPadding * 2, 420);
  const viewportHeight = Math.round(viewportWidth / HERO_PHOTO_ASPECT);

  const image = useMemo(
    () => ({ width: Math.max(1, source?.width ?? 1), height: Math.max(1, source?.height ?? 1) }),
    [source?.width, source?.height],
  );

  const baseScale = Math.max(viewportWidth / image.width, viewportHeight / image.height);
  const scale = baseScale * zoom;
  const displayWidth = image.width * scale;
  const displayHeight = image.height * scale;

  /** Houd de foto altijd randvullend: geen lege stroken in het kader. */
  const clampToBounds = useCallback(
    (x: number, y: number, activeScale: number) => {
      const w = image.width * activeScale;
      const h = image.height * activeScale;
      return {
        x: Math.min(0, Math.max(viewportWidth - w, x)),
        y: Math.min(0, Math.max(viewportHeight - h, y)),
      };
    },
    [image.width, image.height, viewportWidth, viewportHeight],
  );

  // Nieuwe foto of opnieuw openen: netjes gecentreerd beginnen.
  useEffect(() => {
    if (!visible || !source) return;
    const startScale = Math.max(viewportWidth / image.width, viewportHeight / image.height);
    setZoom(1);
    setOffset({
      x: (viewportWidth - image.width * startScale) / 2,
      y: (viewportHeight - image.height * startScale) / 2,
    });
  }, [visible, source, viewportWidth, viewportHeight, image.width, image.height]);

  // PanResponder werkt met refs, anders blijft hij de eerste offset vasthouden.
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const clampRef = useRef(clampToBounds);
  clampRef.current = clampToBounds;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const dragStart = useRef({ x: 0, y: 0 });

  const panHandlers = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragStart.current = offsetRef.current;
        },
        onPanResponderMove: (_event, gesture) => {
          setOffset(
            clampRef.current(dragStart.current.x + gesture.dx, dragStart.current.y + gesture.dy, scaleRef.current),
          );
        },
      }).panHandlers,
    [],
  );

  /** Zoomen rond het midden van het kader, zodat het beeld niet wegspringt. */
  function changeZoom(next: number) {
    const previousScale = baseScale * zoom;
    const nextScale = baseScale * next;
    const centerX = (viewportWidth / 2 - offset.x) / previousScale;
    const centerY = (viewportHeight / 2 - offset.y) / previousScale;
    setZoom(next);
    setOffset(
      clampToBounds(
        viewportWidth / 2 - centerX * nextScale,
        viewportHeight / 2 - centerY * nextScale,
        nextScale,
      ),
    );
  }

  async function save() {
    if (!source) return;
    setSaving(true);
    try {
      const rect = computeCropRect({
        image,
        viewport: { width: viewportWidth, height: viewportHeight },
        zoom,
        offset,
      });
      const crop = {
        originX: Math.max(0, Math.round(rect.originX)),
        originY: Math.max(0, Math.round(rect.originY)),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
      };
      // Pas bij gebruik laden: het is een native module die niet overal bestaat.
      const ImageManipulator = await import('expo-image-manipulator');
      let context = ImageManipulator.ImageManipulator.manipulate(source.uri).crop(crop);
      if (crop.width > 1600) context = context.resize({ width: 1600 });
      const rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({
        compress: 0.82,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });
      if (!saved.base64) throw new Error('Bijsnijden gaf geen afbeelding terug.');
      onDone({ base64: saved.base64, mime: 'image/jpeg' });
    } catch (err) {
      console.log('[hero-foto] bijsnijden mislukt:', err instanceof Error ? err.message : err);
      if (source.base64) {
        showAlert('Bijsnijden lukte niet', 'De foto wordt ongewijzigd opgeslagen.');
        onDone({ base64: source.base64, mime: source.mime ?? 'image/jpeg' });
      } else {
        showAlert('Bijsnijden mislukt', 'Kies een andere foto en probeer het opnieuw.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Foto bijsnijden</Text>
          <Text style={styles.subtitle}>Sleep om de scooter in beeld te zetten, zoom met de slider.</Text>

          <View style={{ width: viewportWidth, height: viewportHeight, borderRadius: radii.m, overflow: 'hidden' }}>
            <View
              style={[styles.viewport, { width: viewportWidth, height: viewportHeight }]}
              {...panHandlers}
            >
              {source ? (
                <Image
                  source={{ uri: source.uri }}
                  style={{
                    position: 'absolute',
                    left: offset.x,
                    top: offset.y,
                    width: displayWidth,
                    height: displayHeight,
                  }}
                />
              ) : null}

              {/* Hulplijnen (derden) om de scooter recht in beeld te zetten. */}
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <View style={[styles.guideV, { left: viewportWidth / 3 }]} />
                <View style={[styles.guideV, { left: (viewportWidth / 3) * 2 }]} />
                <View style={[styles.guideH, { top: viewportHeight / 3 }]} />
                <View style={[styles.guideH, { top: (viewportHeight / 3) * 2 }]} />
              </View>
            </View>
          </View>

          <View style={styles.zoomWrap}>
            <Slider
              label="Zoomen"
              value={zoom}
              min={1}
              max={3}
              step={0.1}
              format={(v) => `${v.toFixed(1)}×`}
              onChange={changeZoom}
            />
          </View>

          <View style={styles.actions}>
            <Button label="Annuleren" variant="secondary" onPress={onCancel} style={styles.actionButton} />
            <Button
              label="Gebruik foto"
              onPress={() => void save()}
              loading={saving || busy}
              style={styles.actionButton}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = createThemedStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,7,9,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: layout.screenPadding,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.l,
    gap: spacing.m,
    alignItems: 'center',
  },
  title: { fontFamily: fonts.displayBold, fontSize: 20, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  subtitle: { fontFamily: fonts.body, fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  // Het bijsnijvlak blijft donker, ook in licht thema, zodat de witte hulplijnen zichtbaar zijn.
  viewport: { backgroundColor: colors.backgroundTop },
  guideV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.22)' },
  guideH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.22)' },
  zoomWrap: { alignSelf: 'stretch' },
  actions: { flexDirection: 'row', gap: spacing.s, alignSelf: 'stretch', marginTop: spacing.xs },
  actionButton: { flex: 1 },
}));
