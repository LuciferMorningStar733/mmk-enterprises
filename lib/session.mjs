import { digest } from './payment-core.mjs';

export async function browserSession(request, database, reset = false) {
  const url = new URL(request.url);
  const local = url.protocol === 'http:' && ['terminal.local', 'localhost', '127.0.0.1'].includes(url.hostname);
  const name = local ? 'mmk_preview' : '__Host-mmk';
  const token = (request.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([a-f0-9]{64})(?:;|$)'))?.[1];
  // Hosted identity headers are supplied by the authenticated Sites dispatcher.
  // Never accept an actor supplied in a request body or a query parameter.
  const actor = await digest('mmk-actor-v2:' + (request.headers.get('oai-authenticated-user-id') || 'guest'));
  const id = token ? await digest('mmk-session-v2:' + token) : null;
  const existing = id ? await database.prepare('SELECT * FROM sessions WHERE id=? AND expires>?').bind(id, Date.now()).first() : null;
  if (existing?.actor_hash === actor && !reset) return {row:existing, headers:{}};
  let cart = '[]';
  if (token && !existing && !reset) {
    // Only migrate the non-sensitive bag from pre-hardening sessions. Old order
    // history is never reassigned to an unverified account during migration.
    const legacy = await database.prepare('SELECT cart FROM sessions WHERE id=? AND actor_hash IS NULL AND expires>?').bind(token, Date.now()).first();
    if (legacy) {
      cart = legacy.cart;
      await database.prepare('DELETE FROM sessions WHERE id=? AND actor_hash IS NULL').bind(token).run();
    }
  }
  if (existing && (reset || existing.actor_hash !== actor)) await database.prepare('DELETE FROM sessions WHERE id=?').bind(id).run();
  const freshToken = [...crypto.getRandomValues(new Uint8Array(32))].map(n => n.toString(16).padStart(2, '0')).join('');
  const row = {id:await digest('mmk-session-v2:' + freshToken), cart, expires:Date.now() + 30 * 86400000, actor_hash:actor};
  await database.prepare('INSERT INTO sessions(id,cart,expires,actor_hash) VALUES(?,?,?,?)').bind(row.id, row.cart, row.expires, actor).run();
  return {row, headers:{'Set-Cookie':`${name}=${freshToken}; Path=/; ${local ? '' : 'Secure; '}HttpOnly; SameSite=Lax; Max-Age=2592000`}};
}
