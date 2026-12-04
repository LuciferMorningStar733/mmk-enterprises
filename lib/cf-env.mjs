/**
 * Runtime shim for `cloudflare:workers` on Cloudflare Workers Free tier (no R2/card required).
 * Reads per-request Worker bindings from `globalThis.__mmkCfEnv`, connects `DB` to Turso,
 * and stores uploaded `/media/*` blobs in Turso's `media_blobs` table.
 */
import { createTursoD1Adapter } from './portable-db.mjs';

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(str) {
  const binary = atob(str);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

let cachedDb = null;
let cachedDbKey = '';

function getCfEnv() {
  return globalThis.__mmkCfEnv || {};
}

function getDbBinding() {
  const cf = getCfEnv();
  if (cf.DB) return cf.DB;
  const url = cf.TURSO_DATABASE_URL;
  const token = cf.TURSO_AUTH_TOKEN;
  if (!url || !token) return undefined;
  const key = `${url}:${String(token).slice(0, 8)}`;
  if (!cachedDb || cachedDbKey !== key) {
    cachedDb = createTursoD1Adapter(url, token);
    cachedDbKey = key;
  }
  return cachedDb;
}

function getBucketBinding() {
  const cf = getCfEnv();
  if (cf.BUCKET) return cf.BUCKET;
  return {
    async get(key) {
      const db = getDbBinding();
      if (!db) return null;
      const row = await db
        .prepare('SELECT content_type, data_base64 FROM media_blobs WHERE key = ?')
        .bind(key)
        .first();
      if (!row || !row.data_base64) return null;
      return {
        body: fromBase64(row.data_base64),
        httpMetadata: {
          contentType: row.content_type || 'application/octet-stream',
        },
      };
    },
    async put(key, bytes, opts = {}) {
      const db = getDbBinding();
      if (!db) throw new Error('Database storage unavailable for media upload.');
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(await new Response(bytes).arrayBuffer());
      const contentType = opts?.httpMetadata?.contentType || 'application/octet-stream';
      await db
        .prepare(
          'INSERT OR REPLACE INTO media_blobs (key, content_type, data_base64, size_bytes, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .bind(key, contentType, toBase64(data), data.byteLength, Date.now())
        .run();
    },
  };
}

export const env = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === 'DB') return getDbBinding();
      if (prop === 'BUCKET') return getBucketBinding();
      const cf = getCfEnv();
      if (typeof prop === 'string' && prop in cf) return cf[prop];
      return undefined;
    },
  }
);
