/** Profiel — account (met profielfoto), snelkoppelingen, uitloggen. */
import React, { useEffect, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import type { AppNav } from '@/navigation/types';

import { Badge, Button, Card, PageHeadline, SectionTitle } from '@/components/ui';
import { BellIcon, CameraIcon, CheckIcon, ChevronRightIcon, GearIcon, LockIcon, MotoIcon, SlidersIcon, UserIcon } from '@/components/icons';
import { useAuth } from '@/hooks/useAuth';
import { useScooters } from '@/hooks/useScooters';
import * as scootersService from '@/services/scooters';
import { monthYearLabel } from '@/lib/format';
import { createThemedStyles, colors, fonts, radii, spacing, typography, type ThemePreference } from '@/theme';
import { themePreferenceLabel, useTheme } from '@/theme/ThemeProvider';
import type { Profile } from '@/types';
import { showAlert } from '@/lib/alert';

type Nav = AppNav;

/** "Lid sinds maart 2025" op basis van het echte aanmaakmoment van het profiel. */
function memberSince(profile: Profile | null): string | null {
  if (!profile?.created_at) return null;
  const d = new Date(profile.created_at);
  if (Number.isNaN(d.getTime())) return null;
  return `Lid sinds ${monthYearLabel(d)}`;
}

export default function ProfileScreen() {
  const navigation = useNavigation<Nav>();
  const { profile, session, signOut, refreshProfile } = useAuth();
  const { activeScooter, reload } = useScooters();
  const { preference, setPreference } = useTheme();
  const [themeOpen, setThemeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [avatarSrc, setAvatarSrc] = useState<string | null>(null);
  const [photoMessage, setPhotoMessage] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);

  /** De bucket is privé: per profielfoto-pad een tijdelijke signed URL tekenen. */
  useEffect(() => {
    let cancelled = false;
    const stored = profile?.avatar_url;
    if (!stored) {
      setAvatarSrc(null);
      return () => {
        cancelled = true;
      };
    }
    scootersService
      .photoUrl(stored)
      .then((url) => {
        if (!cancelled) setAvatarSrc(url);
      })
      .catch(() => {
        if (!cancelled) setAvatarSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.avatar_url]);

  /**
   * Melding na het wijzigen van de foto. Op web staat de tekst onder de foto
   * (rustiger dan een dialoog voor elke upload), native houdt de gewone Alert.
   */
  function notifyPhoto(title: string, body: string | undefined, tone: 'ok' | 'error' = 'ok') {
    if (Platform.OS === 'web') {
      setPhotoMessage({ text: body ? `${title}: ${body}` : title, tone });
      return;
    }
    showAlert(title, body);
  }

  /** Profielfoto wijzigen: gekoppelde scooterfoto (ook op de PDF's) of los. */
  async function changeAvatar(source: 'camera' | 'library') {
    setPhotoMessage(null);
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset?.base64) return;
    setPhotoBusy(true);
    try {
      const payload = { base64: asset.base64, mime: asset.mimeType ?? 'image/jpeg' };
      if (activeScooter) {
        await scootersService.uploadScooterPhoto(activeScooter.id, payload);
        await reload();
      } else {
        await scootersService.uploadProfilePhoto(payload);
      }
      await refreshProfile();
      notifyPhoto(
        'Profielfoto gewijzigd',
        activeScooter ? 'De foto staat ook op je onderhoudsboekje en tuningrapport.' : undefined,
      );
    } catch (err) {
      notifyPhoto('Uploaden mislukt', err instanceof Error ? err.message : 'Onbekende fout.', 'error');
    } finally {
      setPhotoBusy(false);
    }
  }

  function pickAvatarSource() {
    // Op de desktop is er geen camera: kies daar meteen de fotobibliotheek.
    if (Platform.OS === 'web') {
      void changeAvatar('library');
      return;
    }
    showAlert('Profielfoto', 'Maak een foto of kies één uit je bibliotheek.', [
      { text: 'Annuleren', style: 'cancel' },
      { text: 'Camera', onPress: () => void changeAvatar('camera') },
      { text: 'Kies foto', onPress: () => void changeAvatar('library') },
    ]);
  }

  function handleLogout() {
    showAlert('Uitloggen?', 'Je blijft uitgelogd tot je opnieuw inlogt.', [
      { text: 'Annuleren', style: 'cancel' },
      {
        text: 'Uitloggen',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          await signOut().catch(() => undefined);
          setBusy(false);
        },
      },
    ]);
  }

  const links: {
    label: string;
    sub: string;
    icon: (p: { size?: number; color?: string }) => React.ReactElement;
    route?: string;
    onPress?: () => void;
  }[] = [
    { label: 'Mijn scooters', sub: 'Voertuigen en kilometerstand', icon: MotoIcon, route: 'Scooters' },
    { label: 'Algemene instellingen', sub: 'App-voorkeuren', icon: GearIcon, route: 'Settings' },
    { label: 'Meldingen', sub: 'Herinneringen en updates', icon: BellIcon, route: 'Notifications' },
    { label: 'Thema', sub: themePreferenceLabel(preference), icon: SlidersIcon, onPress: () => setThemeOpen(true) },
    { label: 'Privacy & gegevens', sub: 'Je data beheren', icon: LockIcon, route: 'Privacy' },
  ];

  const themeOptions: { value: ThemePreference; label: string; sub: string }[] = [
    { value: 'auto', label: 'Automatisch', sub: 'Volgt donker of licht van je toestel.' },
    { value: 'dark', label: 'Donker', sub: 'Altijd het donkere thema.' },
    { value: 'light', label: 'Licht', sub: 'Altijd het lichte thema.' },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeadline eyebrow="Jouw account" title="Profiel" />

        {/* Persoonlijke kaart: foto, naam en de feiten die de app écht kent. */}
        <Card style={styles.profileCard}>
          <View style={styles.profileRow}>
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel="Profielfoto wijzigen"
              onPress={pickAvatarSource}
              disabled={photoBusy}
              style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
            >
              {avatarSrc ? (
                <Image source={{ uri: avatarSrc }} style={styles.avatarImage} resizeMode="cover" />
              ) : (
                <View style={styles.avatar}>
                  <UserIcon size={34} color={colors.textMuted} />
                </View>
              )}
              <View style={styles.avatarCam}>
                <CameraIcon size={13} color={colors.textMuted} />
              </View>
            </Pressable>
            <View style={styles.profileText}>
              <Text style={styles.name} numberOfLines={1}>
                {profile?.display_name ?? 'Scooterrijder'}
              </Text>
              <Text style={styles.email} numberOfLines={1}>
                {session?.user?.email ?? ''}
              </Text>
              <View style={styles.profileMeta}>
                {activeScooter ? (
                  <Badge label={activeScooter.name} tone="neutral" dot />
                ) : (
                  <Badge label="Nog geen scooter" tone="neutral" />
                )}
                {memberSince(profile) ? (
                  <Badge label={memberSince(profile) as string} tone="neutral" />
                ) : null}
              </View>
            </View>
          </View>
          {photoMessage ? (
            <Text style={[styles.photoMessage, photoMessage.tone === 'error' && styles.photoMessageError]}>
              {photoMessage.text}
            </Text>
          ) : null}
        </Card>

        <SectionTitle>Instellingen</SectionTitle>
        <Card style={styles.linksCard}>
          {links.map((link, i) => (
            <Pressable
              key={link.label}
              accessibilityRole="button"
              accessibilityLabel={link.label}
              onPress={() => (link.onPress ? link.onPress() : navigation.navigate(link.route as never))}
              style={({ pressed }) => [styles.linkRow, i > 0 && styles.linkDivider, pressed && { opacity: 0.7 }]}
            >
              <View style={styles.linkIcon}>{link.icon({ size: 18, color: colors.textMuted })}</View>
              <View style={styles.linkText}>
                <Text style={styles.linkLabel}>{link.label}</Text>
                <Text style={styles.linkSub}>{link.sub}</Text>
              </View>
              <ChevronRightIcon size={17} color={colors.textSubtle} />
            </Pressable>
          ))}
        </Card>

        <Button label="Uitloggen" variant="danger" onPress={handleLogout} loading={busy} style={{ marginTop: spacing.l }} />
      </ScrollView>

      <Modal
        visible={themeOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setThemeOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setThemeOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Themakeuze sluiten"
          />
          <View style={styles.sheet} accessibilityViewIsModal>
            <Text style={styles.sheetTitle}>Thema</Text>
            <Text style={styles.sheetSub}>Kies hoe FIX50 eruitziet.</Text>
            {themeOptions.map((opt) => {
              const active = preference === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="button"
                  accessibilityLabel={opt.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    void setPreference(opt.value);
                    setThemeOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.optionRow,
                    active && styles.optionRowActive,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionLabel}>{opt.label}</Text>
                    <Text style={styles.optionSub}>{opt.sub}</Text>
                  </View>
                  {active ? <CheckIcon size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
            <Button label="Sluiten" variant="ghost" onPress={() => setThemeOpen(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = createThemedStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.s,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  profileCard: { paddingVertical: spacing.l },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.l },
  profileText: { flex: 1 },
  avatarImage: {
    width: 76,
    height: 76,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  avatarCam: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.background,
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    color: colors.text,
    fontFamily: fonts.displayBold,
    fontWeight: '700',
    fontSize: 20,
    letterSpacing: -0.4,
  },
  email: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 13, marginTop: 3 },
  photoMessage: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: spacing.m,
  },
  photoMessageError: { color: colors.danger },
  profileMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.s,
    marginTop: spacing.m,
  },
  linksCard: { paddingVertical: spacing.xs, paddingHorizontal: 0, overflow: 'hidden' },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
  },
  linkDivider: { borderTopWidth: 1, borderTopColor: colors.borderSoft },
  linkIcon: {
    width: 34,
    height: 34,
    borderRadius: radii.s + 2,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: { flex: 1 },
  linkLabel: { ...typography.subheading, fontSize: 14.5 },
  linkSub: { color: colors.textMuted, fontFamily: fonts.body, fontSize: 12, marginTop: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.l,
  },
  sheetTitle: {
    color: colors.text,
    fontFamily: fonts.displayBold,
    fontWeight: '700',
    fontSize: 19,
    letterSpacing: -0.2,
  },
  sheetSub: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
    marginBottom: spacing.m,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.m,
    borderRadius: radii.m,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.surfaceAlt,
    marginBottom: spacing.s,
  },
  optionRowActive: {
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySubtle,
  },
  optionLabel: {
    color: colors.text,
    fontFamily: fonts.bodySemiBold,
    fontSize: 15,
    fontWeight: '600',
  },
  optionSub: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 2,
  },
}));
