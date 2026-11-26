/**
 * Imports live product overrides & inventory from a private mmk-store-export.json
 * or MMK_PUBLIC_MIGRATION_DATA_2026-11-26.json into Turso (or prints SQL for local D1).
 *
 * Usage:
 *   node scripts/import-live-overrides.mjs <path-to-json> --sql-out outputs/import.sql
 *   TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... node scripts/import-live-overrides.mjs <path-to-json> --apply-turso
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createTursoD1Adapter } from '../lib/portable-db.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: node scripts/import-live-overrides.mjs <export-or-migration.json> [--sql-out path] [--apply-turso]');
  process.exit(1);
}

const raw = JSON.parse(readFileSync(file, 'utf8'));
const products = raw.product_records_public_overrides || raw.products || [];
const inventory = raw.inventory || [];
const catalogues = raw.catalogue_documents || [];

const sqlEscape = (v) => `'${String(v).replace(/'/g, "''")}'`;
const statements = [];

for (const item of products) {
  const id = Number(item.id);
  if (!Number.isInteger(id)) continue;
  const data = item.data ? item.data : item;
  const revision = item.revision || crypto.randomUUID();
  const updatedAt = Number(item.updated_at || Date.now());
  statements.push({
    sql: 'INSERT INTO product_records(id, data, updated_at, revision) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, revision=excluded.revision',
    args: [id, JSON.stringify(data), updatedAt, revision],
  });
}

for (const inv of inventory) {
  const id = Number(inv.id);
  if (!Number.isInteger(id)) continue;
  statements.push({
    sql: 'INSERT INTO inventory(id, available, version) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET available=excluded.available, version=excluded.version',
    args: [id, Number(inv.available || 0), Number(inv.version || 1)],
  });
}

for (const doc of catalogues) {
  if (!doc.id || !doc.r2_key) continue;
  statements.push({
    sql: 'INSERT INTO catalogue_documents(id, title, brand, r2_key, published, revision, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, brand=excluded.brand, r2_key=excluded.r2_key, published=excluded.published, revision=excluded.revision, updated_at=excluded.updated_at',
    args: [doc.id, doc.title || 'Supplier catalogue', doc.brand || '', doc.r2_key, doc.published ? 1 : 0, doc.revision || crypto.randomUUID(), Number(doc.created_at || Date.now()), Number(doc.updated_at || Date.now())],
  });
}

const sqlIdx = args.indexOf('--sql-out');
if (sqlIdx !== -1 && args[sqlIdx + 1]) {
  const outPath = args[sqlIdx + 1];
  mkdirSync(path.dirname(outPath), { recursive: true });
  const sqlText = statements
    .map((s) => {
      let i = 0;
      return s.sql.replace(/\?/g, () => {
        const val = s.args[i++];
        return typeof val === 'number' ? String(val) : sqlEscape(val);
      }) + ';';
    })
    .join('\n');
  writeFileSync(outPath, sqlText, 'utf8');
  console.log(`Wrote ${statements.length} SQL statements to ${outPath}`);
}

if (args.includes('--apply-turso')) {
  const url = process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_AUTH_TOKEN;
  if (!url || !token) {
    console.error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN to apply to Turso.');
    process.exit(1);
  }
  const db = createTursoD1Adapter(url, token);
  await db.batch(statements);
  console.log(`Applied ${statements.length} statements to Turso.`);
}
