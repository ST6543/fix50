/** Dialooglaag voor showAlert() — alleen op web nodig; native gebruikt Alert. */
import React, { useSyncExternalStore } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  answerAlert,
  dismissAlert,
  getAlertQueue,
  subscribeToAlerts,
  type AlertButton,
} from '@/lib/alert';
import { createThemedStyles, colors, fonts, radii, spacing } from '@/theme';
import { useTheme } from '@/theme/ThemeProvider';

function buttonColor(button: AlertButton): string {
  if (button.style === 'destructive') return colors.danger;
  if (button.style === 'cancel') return colors.textMuted;
  return colors.primary;
}

export default function AppDialogHost() {
  useTheme();
  const alerts = useSyncExternalStore(subscribeToAlerts, getAlertQueue, getAlertQueue);
  if (Platform.OS !== 'web') return null;

  const current = alerts[0];
  if (!current) return null;

  // Actie boven, annuleren onderaan — zoals een webdialoog leest.
  const order = current.buttons
    .map((button, index) => ({ button, index }))
    .sort((a, b) => Number(a.button.style === 'cancel') - Number(b.button.style === 'cancel'));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => dismissAlert(current.id)}>
      <View style={styles.backdrop} testID="app-dialog">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => dismissAlert(current.id)}
          accessibilityRole="button"
          accessibilityLabel="Melding sluiten"
        />
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            {current.title}
          </Text>
          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}
          <View style={styles.actions}>
            {order.map(({ button, index }) => (
              <Pressable
                key={`${current.id}-${index}`}
                accessibilityRole="button"
                accessibilityLabel={button.text ?? 'OK'}
                onPress={() => answerAlert(current.id, index)}
                style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
              >
                <Text style={[styles.buttonText, { color: buttonColor(button) }]}>
                  {button.text ?? 'OK'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = createThemedStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radii.l,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.l,
  },
  title: {
    color: colors.text,
    fontFamily: fonts.displayBold,
    fontWeight: '700',
    fontSize: 19,
    letterSpacing: -0.2,
  },
  message: {
    color: colors.textMuted,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    marginTop: spacing.s,
  },
  actions: { marginTop: spacing.l, gap: spacing.s },
  button: {
    minHeight: 46,
    borderRadius: radii.m,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.l,
  },
  buttonText: {
    fontFamily: fonts.display,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
}));
