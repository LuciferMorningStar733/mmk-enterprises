/**
 * Runtime shim for `cloudflare:workers` when running inside Netlify Functions or Node.
 * Provides `env.DB` (via Turso HTTP) and `env.BUCKET` (via @netlify/blobs when available).
 */
import { createTursoD1Adapter } from './portable-db.mjs';

function getEnvVar(name) {
  const netlifyEnv = globalThis.Netlify?.env;
  if (netlifyEnv && typeof netlifyEnv.get === 'function') {
    const val = netlifyEnv.get(name);
    if (val !== undefined) return val;
  }
  return process.env[name];
}

let cachedDb = null;
let cachedDbKey = '';

function getDbBinding() {
  const url = getEnvVar('TURSO_DATABASE_URL');
  const token = getEnvVar('TURSO_AUTH_TOKEN');
  if (!url || !token) return undefined;
  const key = `${url}:${token.slice(0, 8)}`;
  if (!cachedDb || cachedDbKey !== key) {
    cachedDb = createTursoD1Adapter(url, token);
    cachedDbKey = key;
  }
  return cachedDb;
}

function getBucketBinding() {
  // Lazy-load @netlify/blobs only when running inside Netlify Functions
  return {
    async head(key) {
      const { getStore } = await import('@netlify/blobs');
      return getStore('mmk-uploads').getMetadata(key);
    },
    async get(key) {
      try {
        const { getStore } = await import('@netlify/blobs');
        const store = getStore('mmk-uploads');
        const res = await store.getWithMetadata(key, { type: 'stream' });
        if (!res) return null;
        return {
          body: res.data,
          httpMetadata: {
            contentType: res.metadata?.contentType || undefined,
          },
        };
      } catch {
        return null;
      }
    },
    async put(key, bytes, opts = {}) {
      const { getStore } = await import('@netlify/blobs');
      const store = getStore('mmk-uploads');
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(await new Response(bytes).arrayBuffer());
      await store.set(key, data, {
        metadata: {
          contentType: opts?.httpMetadata?.contentType || 'application/octet-stream',
        },
      });
    },
  };
}

export const env = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === 'DB') return getDbBinding();
      if (prop === 'BUCKET') return getBucketBinding();
      if (typeof prop === 'string') return getEnvVar(prop);
      return undefined;
    },
  }
);
