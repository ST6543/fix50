/**
 * Meldingen en bevestigingen die overal werken.
 *
 * Alert.alert() van react-native-web doet niets, waardoor uitloggen, account
 * verwijderen en km-bevestigingen op de desktop stil bleven hangen. Op web
 * tonen we ze in AppDialogHost; op iOS/Android blijft het de gewone Alert.
 */
import { Alert, Platform } from 'react-native';

export type AlertButtonStyle = 'default' | 'cancel' | 'destructive';

export type AlertButton = {
  text?: string;
  style?: AlertButtonStyle;
  onPress?: () => void | Promise<void>;
};

export type AppAlert = {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
};

let queue: AppAlert[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeToAlerts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAlertQueue(): AppAlert[] {
  return queue;
}

/** Sluit de dialoog met dit id en voer de gekozen knop uit. */
export function answerAlert(id: number, buttonIndex: number): void {
  const current = queue[0];
  if (!current || current.id !== id) return;
  const button = current.buttons[buttonIndex] ?? current.buttons[0];
  queue = queue.slice(1);
  emit();
  void button?.onPress?.();
}

/** Annuleren via Escape, Android-terug of een klik naast de kaart. */
export function dismissAlert(id: number): void {
  const current = queue[0];
  if (!current || current.id !== id) return;
  const cancelIndex = current.buttons.findIndex((button) => button.style === 'cancel');
  answerAlert(id, cancelIndex === -1 ? 0 : cancelIndex);
}

/**
 * Vervangt Alert.alert(): zelfde titel, tekst en knoppen, maar op web een
 * echte dialoog in plaats van een stille no-op.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  const normalized: AlertButton[] = buttons && buttons.length ? buttons : [{ text: 'OK' }];
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, normalized);
    return;
  }
  queue = [...queue, { id: nextId++, title, message, buttons: normalized }];
  emit();
}
