/**
 * Applies all Drizzle SQL migrations (drizzle/meta/_journal.json) to Turso in order.
 * Usage:
 *   TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... node scripts/apply-turso-migrations.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTursoD1Adapter } from '../lib/portable-db.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const url = process.env.TURSO_DATABASE_URL;
const token = process.env.TURSO_AUTH_TOKEN;

if (!url || !token) {
  console.error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before running migrations.');
  process.exit(1);
}

const db = createTursoD1Adapter(url, token);
const journal = JSON.parse(readFileSync(path.join(root, 'drizzle', 'meta', '_journal.json'), 'utf8'));

for (const entry of journal.entries) {
  const sqlPath = path.join(root, 'drizzle', `${entry.tag}.sql`);
  const rawSql = readFileSync(sqlPath, 'utf8');
  const statements = rawSql
    .split(/--> statement-breakpoint\s*/g)
    .map((s) => s.trim())
    .filter(Boolean);

  console.log(`Applying ${entry.tag}.sql (${statements.length} statements)...`);
  for (const sql of statements) {
    try {
      await db.prepare(sql).run();
    } catch (err) {
      if (/already exists/i.test(err.message)) {
        continue;
      }
      throw err;
    }
  }
}

console.log('All Turso migrations applied.');
