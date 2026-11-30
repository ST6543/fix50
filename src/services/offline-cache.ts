/**
 * Offline-laag op SQLite: cache van belangrijke data + sync-queue.
 * Conflict-beleid: last-write-wins per veld-groep met merge op setups;
 * server blijft source of truth bij gelijktijdige wijzigingen.
 *
 * De wachtrij onthoudt schrijfacties die door een netwerkstoring niet naar de
 * server konden. Ze blijven staan tot de flush slaagt — een rij die de server
 * weigert telt als "nog niet verzonden" en blijft zichtbaar, nooit stil als
 * mislukt of als verzonden.
 *
 * Web: expo-sqlite (wasm) kan traag/hangend zijn in dev — daar bewaren we de
 * cache én de wachtrij in localStorage, zodat het laden nooit blokkeert.
 */
import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { supabase } from '@/lib/supabase';
import { logAppError } from '@/lib/error-log';
import { isOfflineError } from './api';

const isWeb = Platform.OS === 'web';

// ── Web-fallback: localStorage-KV (synchron, betrouwbaar) ────
const WEB_PREFIX = 'fix50.kv.';

const webKv = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(WEB_PREFIX + key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(WEB_PREFIX + key, value);
    } catch {
      // Quota vol / private mode — cache is niet kritiek, negeren.
    }
  },
  delete(key: string): void {
    try {
      localStorage.removeItem(WEB_PREFIX + key);
    } catch {
      // negeren
    }
  },
};

/** Tabellen die de wachtrij mag afspelen; de server valideert verder via RLS. */
export const SYNC_QUEUE_TABLES = [
  'scooters',
  'scooter_setups',
  'maintenance_records',
  'fuel_logs',
  'tuning_changes',
  'performance_runs',
] as const;

export type SyncQueueTable = (typeof SYNC_QUEUE_TABLES)[number];

export interface QueuedRow {
  id: number;
  table_name: string;
  row_id: string;
  payload: string;
  created_at: number;
}

export interface SyncQueueSummary {
  /** Aantal rijden dat nog niet naar de server is geschreven. */
  pending: number;
  /** Moment (ms) van de oudste wachtende rij; null als de wachtrij leeg is. */
  oldestAt: number | null;
}

export interface SyncFlushResult {
  /** Rijen die nu naar de server zijn geschreven en uit de wachtrij zijn. */
  synced: number;
  /** Rijen die bleven staan (netwerk of door de server geweigerd). */
  failed: number;
  /** Nog openstaand na deze poging. */
  pending: number;
}

const WEB_QUEUE_KEY = 'sync_queue';

// ── Meldingen: schermen horen meteen dat de wachtrij veranderde ──
const listeners = new Set<() => void>();

function notifyQueueChanged(): void {
  for (const listener of listeners) listener();
}

/** Abonneer je op wijzigingen in de wachtrij; geeft een opruimfunctie. */
export function subscribeSyncQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ── Opslag ───────────────────────────────────────────────────
let db: SQLite.SQLiteDatabase | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!db) {
    db = await SQLite.openDatabaseAsync('fix50.db');
    await db.execAsync(`
      pragma journal_mode = WAL;
      create table if not exists cache_kv (
        key text primary key,
        value text not null,
        updated_at integer not null
      );
      create table if not exists sync_queue (
        id integer primary key autoincrement,
        table_name text not null,
        row_id text not null,
        payload text not null,
        created_at integer not null
      );
    `);
  }
  return db;
}

function webQueueRead(): QueuedRow[] {
  const raw = webKv.get(WEB_QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as QueuedRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function webQueueWrite(rows: QueuedRow[]): void {
  webKv.set(WEB_QUEUE_KEY, JSON.stringify(rows));
}

async function readQueue(): Promise<QueuedRow[]> {
  if (isWeb) return webQueueRead();
  const d = await getDb();
  return d.getAllAsync<QueuedRow>('select * from sync_queue order by created_at asc');
}

async function removeQueuedRow(id: number): Promise<void> {
  if (isWeb) {
    webQueueWrite(webQueueRead().filter((row) => row.id !== id));
    return;
  }
  const d = await getDb();
  await d.runAsync('delete from sync_queue where id = ?', id);
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  if (isWeb) {
    webKv.set(key, JSON.stringify(value));
    return;
  }
  const d = await getDb();
  await d.runAsync(
    'insert into cache_kv (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at',
    key,
    JSON.stringify(value),
    Date.now(),
  );
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (isWeb) {
    const raw = webKv.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  const d = await getDb();
  const row = await d.getFirstAsync<{ value: string }>('select value from cache_kv where key = ?', [key]);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export async function cacheDelete(key: string): Promise<void> {
  if (isWeb) {
    webKv.delete(key);
    return;
  }
  const d = await getDb();
  await d.runAsync('delete from cache_kv where key = ?', key);
}

// ── Uitgestelde koppelingen: meting ↔ sproeierwissel ─────────
/**
 * Een meting die offline bewaard is, bestaat nog niet op de server. De
 * koppeling met de gekozen sproeierwissel kan dus pas bij de verzending worden
 * gelegd; hier wachten we erop in plaats van hem stil te verliezen.
 */
export interface PendingRunLink {
  runId: string;
  changeIds: string[];
  createdAt: number;
}

const RUN_LINKS_KEY = 'pending_run_links';

/** Ruim een koppeling op als hij na een week nog steeds niet gelegd kon worden. */
const RUN_LINK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Onthoudt dat een later verzonden meting nog aan deze wissel gekoppeld moet worden. */
export async function queueRunLink(runId: string, changeIds: string[]): Promise<void> {
  if (changeIds.length === 0) return;
  const existing = (await cacheGet<PendingRunLink[]>(RUN_LINKS_KEY)) ?? [];
  const rest = existing.filter((link) => link.runId !== runId);
  await cacheSet(RUN_LINKS_KEY, [...rest, { runId, changeIds, createdAt: Date.now() }]);
}

/**
 * Legt alle wachtende koppelingen alsnog en geeft het aantal gelegde
 * koppelingen terug. Zolang de wissel zelf nog in de wachtrij staat, levert de
 * update geen rijen op; de koppeling blijft dan staan voor een volgende poging.
 */
export async function flushRunLinks(): Promise<number> {
  const links = (await cacheGet<PendingRunLink[]>(RUN_LINKS_KEY)) ?? [];
  if (links.length === 0) return 0;

  const remaining: PendingRunLink[] = [];
  const now = Date.now();
  let linked = 0;

  for (const link of links) {
    if (now - link.createdAt > RUN_LINK_MAX_AGE_MS) continue;
    try {
      const { data, error } = await supabase
        .from('tuning_changes')
        .update({ run_id: link.runId })
        .in('id', link.changeIds)
        .select('id');
      if (error || !data || data.length === 0) {
        remaining.push(link);
        continue;
      }
      linked += 1;
    } catch (err) {
      // Offline is verwacht: de koppeling wacht gewoon op de volgende poging.
      // Een echte fout (rechten, ongeldige data) moet wél zichtbaar worden.
      if (!isOfflineError(err)) {
        logAppError(err, 'Syncwachtrij', 'koppeling meting ↔ sproeierwissel');
      }
      remaining.push(link);
    }
  }

  if (remaining.length === 0) await cacheDelete(RUN_LINKS_KEY);
  else await cacheSet(RUN_LINKS_KEY, remaining);
  return linked;
}

/**
 * Staat er nog een wachtrij-rij met dit id? Bijvoorbeeld een sproeierwissel die
 * offline gelogd is: die bestaat lokaal al, maar nog niet op de server.
 */
export async function isQueuedRowId(id: string): Promise<boolean> {
  const rows = await readQueue();
  return rows.some((row) => row.row_id === id || row.payload.includes(`"${id}"`));
}

/**
 * Zet een schrijfactie in de wachtrij. `rowId` is het id van de rij (of het
 * groeps-id bij meerdere regels); `payload` is precies wat er verstuurd moet
 * worden, dus een object of een array.
 */
export async function queueSync(
  table: SyncQueueTable,
  rowId: string,
  payload: unknown,
): Promise<void> {
  const createdAt = Date.now();
  if (isWeb) {
    const rows = webQueueRead();
    webQueueWrite([
      ...rows,
      { id: createdAt + rows.length, table_name: table, row_id: rowId, payload: JSON.stringify(payload), created_at: createdAt },
    ]);
    notifyQueueChanged();
    return;
  }
  const d = await getDb();
  await d.runAsync(
    'insert into sync_queue (table_name, row_id, payload, created_at) values (?, ?, ?, ?)',
    table,
    rowId,
    JSON.stringify(payload),
    createdAt,
  );
  notifyQueueChanged();
}

/** Hoeveel schrijfacties wachten nog, en sinds wanneer. */
export async function syncQueueSummary(): Promise<SyncQueueSummary> {
  const rows = await readQueue();
  return {
    pending: rows.length,
    oldestAt: rows.length > 0 ? (rows[0]?.created_at ?? null) : null,
  };
}

export async function pendingSyncCount(): Promise<number> {
  return (await syncQueueSummary()).pending;
}

/**
 * Schrijft één wachtrij-rij naar de server. Supabase meldt fouten via `error`
 * in plaats van te gooien; die controleren we hier expliciet, zodat een
 * geweigerde rij niet als verzonden telt.
 */
async function sendQueuedRow(row: QueuedRow, payload: unknown): Promise<void> {
  const assertNoError = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };

  switch (row.table_name) {
    case 'scooters': {
      const { error } = await supabase
        .from('scooters')
        .update(payload as Record<string, unknown>)
        .eq('id', row.row_id);
      assertNoError(error);
      return;
    }
    case 'scooter_setups': {
      const { error } = await supabase
        .from('scooter_setups')
        .upsert({ id: row.row_id, ...(payload as Record<string, unknown>) });
      assertNoError(error);
      return;
    }
    case 'maintenance_records':
    case 'fuel_logs':
    case 'tuning_changes':
    case 'performance_runs': {
      const { error } = await supabase.from(row.table_name).insert(payload as never);
      assertNoError(error);
      return;
    }
    default:
      throw new Error(`Onbekende tabel in de wachtrij: ${row.table_name}`);
  }
}

/**
 * Voert de sync-queue uit zodra er weer internet is. Rijen die niet lukken
 * blijven staan en worden als `pending` teruggegeven — nooit stil weggegooid.
 */
export async function flushSyncQueue(): Promise<SyncFlushResult> {
  const rows = await readQueue();
  let synced = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      const payload = JSON.parse(row.payload) as unknown;
      await sendQueuedRow(row, payload);
      await removeQueuedRow(row.id);
      synced += 1;
    } catch (err) {
      failed += 1;
      // Een rij die offline blijft staan is normaal; een rij die de server
      // weigert (RLS, validatie, onbekende tabel) is een echte fout.
      if (!isOfflineError(err)) {
        logAppError(err, 'Syncwachtrij', `rij ${row.row_id} (${row.table_name})`);
      }
    }
  }

  // Een meting die nu op de server staat, kan alsnog aan de gekozen
  // sproeierwissel gekoppeld worden. Lukt dat niet, dan blijft de koppeling
  // staan voor een volgende poging.
  try {
    await flushRunLinks();
  } catch {
    // De koppeling blijft bewaard; de volgende flush probeert het opnieuw.
  }

  const pending = await pendingSyncCount();
  if (synced > 0) notifyQueueChanged();
  return { synced, failed, pending };
}

/** Verwijdert de lokale cache (o.a. bij accountverwijdering of uitloggen). */
export async function clearCache(): Promise<void> {
  if (isWeb) {
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(WEB_PREFIX)) keys.push(k);
      }
      keys.forEach((k) => localStorage.removeItem(k));
    } catch {
      // negeren
    }
    notifyQueueChanged();
    return;
  }
  const d = await getDb();
  await d.execAsync('delete from cache_kv; delete from sync_queue;');
  notifyQueueChanged();
}
