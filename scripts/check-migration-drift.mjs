#!/usr/bin/env node
/**
 * Controleert of elke toegepaste Supabase-migratie met dezelfde versie (en naam)
 * in supabase/migrations staat. Zo valt drift op: een migratie die via het
 * dashboard of een MCP-tool is toegepast maar nooit is gecommit, of een
 * versienummer dat in de repo bij een ander bestand hoort.
 *
 * Lokaal:
 *   psql "$SUPABASE_DB_URL" -At -c "select version || ' ' || name \
 *     from supabase_migrations.schema_migrations order by version" \
 *     | node scripts/check-migration-drift.mjs
 *
 * In CI: .github/workflows/ci.yml haalt dezelfde lijst op met psql.
 *
 * Gebruik: node scripts/check-migration-drift.mjs [bestand] [--dir <pad>]
 * Zonder bestand leest het script de lijst van stdin. Elke regel is
 * "<versie> <naam>", precies wat de query hierboven oplevert.
 *
 * Exit 1 bij drift:
 *  - een toegepaste migratie zonder bestand in de repo;
 *  - een versie die in de repo onder een andere naam staat;
 *  - twee bestanden met dezelfde versie.
 * Een migratie die alleen lokaal bestaat is geen fout (die moet nog gepusht
 * worden), maar wordt wel gemeld zodat je hem niet vergeet.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIR = join(resolve(HERE, '..'), 'supabase', 'migrations');
const FILE_PATTERN = /^(\d{14})_(.+)\.sql$/;

/** Leest supabase/migrations en groepeert op versie. */
export function readLocalMigrations(dir = DEFAULT_DIR) {
  const byVersion = new Map();
  const duplicates = [];
  for (const file of readdirSync(dir).sort()) {
    const match = FILE_PATTERN.exec(file);
    if (!match) continue;
    const version = match[1];
    const name = match[2];
    const existing = byVersion.get(version);
    if (existing) duplicates.push({ version, first: existing.file, second: file });
    else byVersion.set(version, { version, name, file });
  }
  return { byVersion, duplicates };
}

/** Zet de psql-uitvoer ("<versie> <naam>") om naar rijen. */
export function parseRemote(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('version'))
    .map((line) => {
      const [version = '', ...rest] = line.split(/\s+/);
      return { version, name: rest.join(' ') };
    })
    .filter((row) => /^\d{14}$/.test(row.version));
}

/** Vergelijkt de toegepaste migraties met wat er in de repo staat. */
export function compare(remoteRows, local) {
  const missing = [];
  const renamed = [];
  const localOnly = [];
  const applied = new Set();

  for (const row of remoteRows) {
    applied.add(row.version);
    const entry = local.byVersion.get(row.version);
    if (!entry) missing.push(row);
    else if (entry.name !== row.name) {
      renamed.push({ version: row.version, remoteName: row.name, fileName: entry.file });
    }
  }

  for (const entry of local.byVersion.values()) {
    if (!applied.has(entry.version)) localOnly.push(entry);
  }

  return { missing, renamed, localOnly, duplicates: local.duplicates };
}

function main(argv) {
  let remotePath = null;
  let dir = DEFAULT_DIR;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dir') {
      dir = resolve(argv[i + 1] ?? '');
      i += 1;
    } else if (!argv[i].startsWith('--')) {
      remotePath = argv[i];
    }
  }

  const raw = remotePath ? readFileSync(remotePath, 'utf8') : readFileSync(0, 'utf8');
  const remoteRows = parseRemote(raw);
  const local = readLocalMigrations(dir);
  const result = compare(remoteRows, local);

  console.log(
    `Repo: ${local.byVersion.size} migratiebestanden · database: ${remoteRows.length} toegepaste migraties`,
  );

  if (remoteRows.length === 0) {
    console.error(
      'Geen toegepaste migraties gelezen. Klopt SUPABASE_DB_URL, en is de uitvoer van psql niet leeg?',
    );
    return 1;
  }

  for (const entry of result.localOnly) {
    console.log(`· nog niet toegepast: ${entry.version} (${entry.name})`);
  }

  let failed = false;

  for (const row of result.missing) {
    failed = true;
    console.error(
      `✗ toegepast maar niet in de repo: ${row.version} (${row.name}) — commit het migratiebestand.`,
    );
  }

  for (const row of result.renamed) {
    failed = true;
    console.error(
      `✗ versie ${row.version} heet in de database "${row.remoteName}" maar in de repo "${row.fileName}".`,
    );
  }

  for (const dup of result.duplicates) {
    failed = true;
    console.error(`✗ versie ${dup.version} komt twee keer voor: ${dup.first} en ${dup.second}.`);
  }

  if (failed) {
    console.error('Migratie-drift gevonden: repo en database lopen uit elkaar.');
    return 1;
  }

  console.log('✓ Elke toegepaste migratie staat met dezelfde versie in de repo.');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
