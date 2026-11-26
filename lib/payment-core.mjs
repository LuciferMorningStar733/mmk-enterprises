export class InputError extends Error {
    constructor(message, status = 400) { super(message); this.status = status; }
}
export function pricePaise(value) { const amount = Math.round(value * 100); if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(amount) || amount > 100000000 || Math.abs(value * 100 - amount) > 0.000001)
    throw new InputError('Product price requires shop confirmation.', 409); return amount; }
export function normalizeCart(input, catalogue) {
    if (!Array.isArray(input) || input.length > 30)
        throw new InputError('Invalid cart.');
    const seen = new Set(), counts = new Map();
    return input.map(row => { if (!row || !Number.isInteger(row.id) || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 20)
        throw new InputError('Invalid product quantity.'); const p = catalogue.find(p => p.id === row.id); if (!p)
        throw new InputError('Product not found.'); if (p.pricePending)
        throw new InputError('This catalogue price needs confirmation. Prepare a product enquiry instead.', 409); const v = p.variants?.length ? p.variants.find(v => v.id === (row.variantId || p.variants[0].id)) : null; if (p.variants?.length && !v)
        throw new InputError('Variant not found.'); const variantId = v?.id || 'default', key = row.id + ':' + variantId; if (seen.has(key))
        throw new InputError('Duplicate cart item.'); seen.add(key); const qty = (counts.get(p.id) || 0) + row.quantity; counts.set(p.id, qty); if (qty > p.stock)
        throw new InputError('Requested quantity is unavailable.', 409); return { id: p.id, variantId, key, variantLabel: v?.label || 'Standard', quantity: row.quantity, name: p.name, unitAmount: pricePaise(v?.price ?? p.price), image: v?.image || p.image }; });
}
export function cartAmount(items) { const amount = items.reduce((n, p) => n + p.unitAmount * p.quantity, 0); if (!Number.isSafeInteger(amount) || amount < 0 || amount > 100000000)
    throw new InputError('Order amount is out of range.'); return amount; }
export function validateCustomer(value) { if (!value || typeof value !== 'object')
    throw new InputError('Delivery details are required.'); const limits = { name: [2, 100], phone: [10, 16], address: [8, 500], pin: [6, 6] }; const out = { name: '', phone: '', address: '', pin: '' }; for (const [key, [min, max]] of Object.entries(limits)) {
    let v = value[key]; if(key==='address'&&typeof v==='string'&&v.length<=max)v=v.replace(/[ \t\r\n]+/g,' ');
    if (typeof v !== 'string' || v.trim().length < min || v.length > max || /[\x00-\x1f]/.test(v))
        throw new InputError('Please check your ' + key + '.');
    out[key] = v.trim();
} out.phone = out.phone.replace(/[ +()-]/g, ''); if (!/^(91)?[6-9]\d{9}$/.test(out.phone))
    throw new InputError('Enter a valid Indian mobile number.'); if (!/^[1-9]\d{5}$/.test(out.pin))
    throw new InputError('Enter a valid PIN code.'); return out; }
export async function verifyHmac(secret, message, signature) { if (typeof secret !== 'string' || !secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature))
    return false; const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']); return crypto.subtle.verify('HMAC', key, Uint8Array.from(signature.match(/../g), x => parseInt(x, 16)), new TextEncoder().encode(message)); }
export async function digest(value) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(x => x.toString(16).padStart(2, '0')).join(''); }
export function paymentMatches(payment, order) { return Boolean(payment && payment.order_id === order.gateway_id && payment.amount === order.amount && payment.currency === order.currency && payment.status === 'captured' && payment.captured === true); }
