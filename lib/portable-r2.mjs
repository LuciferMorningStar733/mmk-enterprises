/**
 * Lightweight S3v4 R2 bucket adapter using Web Crypto (zero aws-sdk dependency).
 * Implements the subset of Cloudflare R2Bucket used by MMK: get(key) and put(key, bytes, opts).
 */

const enc = new TextEncoder();

async function sha256Hex(data) {
  const buf = typeof data === 'string' ? enc.encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmac(keyBytes, message) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

async function signingKey(secret, dateStamp, region, service) {
  const kDate = await hmac(enc.encode('AWS4' + secret), dateStamp);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

export function createS3R2Adapter({ endpoint, bucket, accessKeyId, secretAccessKey, region = 'auto' }) {
  const baseUrl = endpoint.replace(/\/$/, '');

  async function signedFetch(method, key, body = null, contentType = null) {
    const cleanKey = encodeURIComponent(key).replace(/%2F/g, '/');
    const url = new URL(`${baseUrl}/${bucket}/${cleanKey}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = await sha256Hex(body || new Uint8Array(0));

    const headers = {
      host: url.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (contentType) headers['content-type'] = contentType;

    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');
    const canonicalRequest = [method, url.pathname, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, await sha256Hex(canonicalRequest)].join('\n');

    const kSigning = await signingKey(secretAccessKey, dateStamp, region, 's3');
    const sigBytes = await hmac(kSigning, stringToSign);
    const signature = [...sigBytes].map((b) => b.toString(16).padStart(2, '0')).join('');

    headers.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    return fetch(url.toString(), { method, headers, body });
  }

  return {
    async get(key) {
      const res = await signedFetch('GET', key);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`R2 GET failed (${res.status})`);
      return {
        body: res.body,
        httpMetadata: {
          contentType: res.headers.get('content-type') || undefined,
        },
      };
    },
    async put(key, bytes, opts = {}) {
      const res = await signedFetch('PUT', key, bytes, opts?.httpMetadata?.contentType || 'application/octet-stream');
      if (!res.ok) throw new Error(`R2 PUT failed (${res.status})`);
    },
  };
}
