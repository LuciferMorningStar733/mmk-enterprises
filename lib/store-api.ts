import { env } from 'cloudflare:workers';
import fallbackCatalogue from '../catalogue.json';
import fallbackBusiness from '../business.json';
import { securityHeaders } from './security';
import { browserSession } from './session.mjs';
import {ownerIdentity,resolveAdmin,requireAdminCapability,requireAdminCsrf,handleAdminAuth,auditAdmin,trustedAdminIp} from './admin-auth.mjs';
import {catalogueDocuments,publicCatalogueDocuments,handleCatalogues,builtInCatalogueUrl} from './catalogue-docs.mjs';
import {presentationDefaults,cleanPresentation,aiEditorStatus,createEditorPlan} from './website-editor.mjs';
import { sanitizeImage } from './image-validation.mjs';
import { hasCustomerKey, sealCustomer, openCustomer, protectEnquiry, revealEnquiry, protectQuote, revealQuote, isProtectedRecord, enquiryId, validEnquiryPhone } from './customer-vault.mjs';
import { InputError, normalizeCart, cartAmount, validateCustomer, verifyHmac, digest, paymentMatches } from './payment-core.mjs';
const settings = () => env as any;
function response(value: any, status = 200, extra: Record<string, string> = {}) { return Response.json(value, { status, headers: { ...securityHeaders, 'Cache-Control': 'no-store', ...extra } }); }
async function body(req: Request, max = 16384) { const length = Number(req.headers.get('content-length') || 0); if (length > max)
    throw new InputError('Request too large.', 413); if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
    throw new InputError('JSON required.', 415); const reader = req.body?.getReader(); if (!reader)
    throw new InputError('Body required.'); let size = 0, chunks = []; for (;;) {
    const { done, value } = await reader.read();
    if (done)
        break;
    size += value.length;
    if (size > max) {
        await reader.cancel();
        throw new InputError('Request too large.', 413);
    }
    chunks.push(value);
} const all = new Uint8Array(size); let offset = 0; for (const c of chunks) {
    all.set(c, offset);
    offset += c.length;
} const raw = new TextDecoder().decode(all); try {
    const data = JSON.parse(raw, (k, v) => {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype')
            throw new InputError('Invalid property name.');
        return v;
    });
    if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new Error();
    return { data, raw };
}
catch {
    throw new InputError('A JSON object is required.');
} }
function db() { if (!settings().DB)
    throw new InputError('Store temporarily unavailable.', 503); return settings().DB as D1Database; }
const session = (req: Request, reset = false) => browserSession(req, db(), reset);
export function isOwner(req:Request){return ownerIdentity(req,settings())}
function normalizeCategory(raw: any): string {
    const s = String(raw || '').replace(/^\d+\+\d+\.\s*/i, '').replace(/\s+/g, ' ').trim();
    if (!s) return 'Electricals';
    const low = s.toLowerCase();
    if (low === 'door bell' || low === 'door bells' || low === 'doorbells') return 'Doorbells';
    if (low.includes('spike guard') || low.includes('power strip')) return 'Extension & Spike Guards';
    if (low === '16a 3 pin adaptor' || low === '3 pin multi-plug' || low === '16a travel adaptor') return 'Adaptors & Multi-plugs';
    if (low === 'fan' || low === 'ceiling fans') return 'Ceiling fans';
    return s === s.toUpperCase() && s.length > 4 ? s.charAt(0) + s.slice(1).toLowerCase() : s;
}
function normalizeBrand(raw: any): string {
    const s = String(raw || '').trim();
    if (!s) return 'MMK Enterprises';
    const up = s.toUpperCase();
    if (up === 'GM' || up.startsWith('GM MODULAR')) return 'GM Modular';
    if (up === 'HAVELLS') return 'Havells';
    if (up === 'CROMPTON') return 'Crompton';
    if (up === 'ANCHOR' || up.startsWith('ANCHOR BY PANASONIC')) return 'Anchor by Panasonic';
    return s;
}
const BROKEN_MEDIA_FALLBACK: Record<string, string> = {
    '/media/d7b279cc-ffc1-455f-b51b-1a2f1d3fc378.jpg': '/assets/gm-fans/gm-cosmos-ceiling-fan-copper.webp',
    '/media/70445f12-5177-48dc-a447-9a8b962c48af.png': '/assets/p3.jpg',
    '/media/a1192717-6b3e-4e39-abb6-bde7c181fb6c.jpg': '/assets/gmagic/gm-3013.webp',
};
export async function storeState() {
    const [rows, setting, inventory] = await Promise.all([db().prepare('SELECT id,data,revision FROM product_records').all<any>(), db().prepare("SELECT data,revision FROM store_settings WHERE id='store'").first<any>(), db().prepare('SELECT id,available,version FROM inventory').all<any>()]);
    const map = new Map<number, any>((fallbackCatalogue as any[]).map(p => [p.id, { ...p, revision: 'base', persisted: false }]));
    for (const row of rows.results)
        map.set(row.id, { ...JSON.parse(row.data), revision: row.revision, persisted: true });
    const business = { ...fallbackBusiness, ...presentationDefaults, ...(setting ? JSON.parse(setting.data) : {}), revision: setting?.revision || 'base' };
    const invMap = new Map<number, any>(inventory.results.map((i: any) => [i.id, i]));
    let seenAirmatePro = false;
    const allProducts = [...map.values()].map(p => {
        const i = invMap.get(p.id);
        const pending = p.pricePending === true || !validPrice(p.price);
        const img = BROKEN_MEDIA_FALLBACK[p.image] || p.image;
        const images = Array.isArray(p.images) ? p.images.map((u: string) => BROKEN_MEDIA_FALLBACK[u] || u) : (img ? [img] : []);
        const isDupAirmate = p.persisted && /airmate pro/i.test(p.name || '') && (seenAirmatePro ? true : ((seenAirmatePro = true), false));
        return { ...p, brand: normalizeBrand(p.brand), category: normalizeCategory(p.category), image: img, images, archived: p.archived || isDupAirmate, pricePending: pending, approvedForSale: p.approvedForSale === true && !p.draft && !pending, stock: p.stockConfirmed ? (i?.available ?? 0) : (Number.isInteger(p.stock) ? p.stock : 0), inventoryVersion: i?.version ?? 0 };
    });
    return { catalogue: allProducts.filter(p => !p.archived&&!p.draft), allProducts, business };
}
function safeImage(value: any) { return typeof value === 'string' && !value.includes('..') && (/^\/assets\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/.test(value) || /^\/media\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:jpg|png|webp)$/.test(value)); }
function validPrice(value: any, minimum = 1) { return Number.isFinite(value) && value >= minimum && value <= 1000000 && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001; }
function safeSource(value: any) { if (!value)
    return true; if (typeof value !== 'string' || value.length > 1000 || /[\x00-\x20]/.test(value))
    return false; try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password;
}
catch {
    return false;
} }
function richProduct(p:any){
 const out:any={};for(const [key,max]of Object.entries({sellingPoint:160,longDescription:4000,buyingNotes:1200,catalogueLabel:100}))if(p[key]!==undefined){if(typeof p[key]!=='string'||p[key].length>max)throw new InputError('Check product '+key+'.');out[key]=p[key]}
 if(p.features!==undefined){if(!Array.isArray(p.features)||p.features.length>8||p.features.some((v:any)=>typeof v!=='string'||!v.trim()||v.length>200))throw new InputError('Use up to eight short product features.');out.features=p.features.map((v:string)=>v.trim())}
 if(p.priceRange!=null){if(!validPrice(p.priceRange.min)||!validPrice(p.priceRange.max)||p.priceRange.min>p.priceRange.max)throw new InputError('Invalid reference MRP range.');out.priceRange={min:p.priceRange.min,max:p.priceRange.max}}
 if(Number.isInteger(p.originalSourcePage)&&p.originalSourcePage>=1&&p.originalSourcePage<=2000)out.originalSourcePage=p.originalSourcePage;
 return out;
}
function cleanProduct(p: any, id: number) { if (!p || typeof p !== 'object')
    throw new InputError('Invalid product.'); for (const key of ['name', 'brand', 'category', 'slug'])
    if (typeof p[key] !== 'string' || ((!p.draft||['name','slug'].includes(key))&&!p[key].trim()) || p[key].length > 180)
        throw new InputError('Check product ' + key + '.'); if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug))
    throw new InputError('Use a lowercase URL slug.'); if (!validPrice(p.price, p.pricePending === true||p.draft===true ? 0 : 1) || !Number.isInteger(p.stock) || p.stock < 0 || p.stock > 10000)
    throw new InputError('Check price and stock.'); if (!Array.isArray(p.images) || p.images.length < (p.draft===true?0:1) || p.images.length > 8 || !p.images.every(safeImage))
    throw new InputError('Use uploaded product images.'); if (!safeSource(p.url))
    throw new InputError('Source must be HTTPS.'); if (!Array.isArray(p.variants) || p.variants.length > 12)
    throw new InputError('Invalid variants.'); if(!p.variants.length)p.variants=[{id:'standard',label:'Standard',price:p.price}]; const variantIds = new Set(); const variants = p.variants.map((v: any) => { if (typeof v.id !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(v.id) || variantIds.has(v.id) || typeof v.label !== 'string' || v.label.length > 100 || !validPrice(v.price, p.pricePending === true||p.draft===true ? 0 : 1) || v.image && !safeImage(v.image))
    throw new InputError('Check variant details.'); variantIds.add(v.id); return { id: v.id, label: v.label, price: v.price, sku: String(v.sku || v.id).slice(0, 50), description: String(v.description || '').slice(0, 1000), ...(v.image ? { image: v.image } : {}) }; }); const specs = Object.entries(p.specs || {}); if (specs.length > 20 || specs.some(([k, v]) => k.length > 80 || typeof v !== 'string' || v.length > 300))
    throw new InputError('Invalid specifications.'); const hasPrice = Number(p.price) > 0; const isPending = p.pricePending === true || !hasPrice; return { ...richProduct(p), id, name: p.name.trim(), brand: p.brand.trim(), category: p.category.trim(), slug: p.slug, price: p.price, stock: p.stock, stockConfirmed: p.stockConfirmed === true, approvedForSale: !p.draft && p.approvedForSale === true && hasPrice && !isPending, pricePending: isPending, priceType: p.priceType === 'catalogue-mrp' ? 'catalogue-mrp' : 'sample', range: String(p.range || '').slice(0, 100), catalogueCode: String(p.catalogueCode || '').slice(0, 100), catalogueId:String(p.catalogueId||'').slice(0,50),sourcePdf: builtInCatalogueUrl(p.sourcePdf)||/^\/catalogues\/[a-f0-9-]{36}\.pdf$/.test(p.sourcePdf||'') ? p.sourcePdf : '', sourcePage: Number.isInteger(p.sourcePage) && p.sourcePage >= 1 && p.sourcePage <= 2000 ? p.sourcePage : null, imageNote: String(p.imageNote || '').slice(0, 300), draft:p.draft===true,archived: p.archived === true, image: p.images[0]||'', images: p.images, variants, specs: Object.fromEntries(specs), description: String(p.description || '').slice(0, 2000), url: String(p.url || '').slice(0, 1000), sourceNote: String(p.sourceNote || '').slice(0, 400) }; }
function cleanBusiness(b: any) { const out: any = {}; for (const k of ['name', 'city', 'address', 'phone', 'whatsapp', 'email', 'shippingPolicy', 'returnsPolicy', 'privacyContact', 'about', 'terms', 'retentionPolicy']) {
    if (b[k] !== undefined) {
        if (typeof b[k] !== 'string' || b[k].length > 5000)
            throw new InputError('Invalid store setting.');
        out[k] = b[k].trim();
    }
} if (out.whatsapp && !/^91[6-9]\d{9}$/.test(out.whatsapp))
    throw new InputError('WhatsApp must be 91 plus a valid 10-digit mobile number.'); for (const k of ['shippingPaise', 'taxRateBps'])
    if (b[k] !== undefined) {
        if (!Number.isInteger(b[k]) || b[k] < 0 || b[k] > (k === 'taxRateBps' ? 2800 : 1000000))
            throw new InputError('Invalid delivery/tax amount.');
        out[k] = b[k];
    } for (const k of ['readyForSales', 'shippingConfigured', 'taxConfirmed', 'pricesIncludeTax'])
    if (b[k] !== undefined)
        out[k] = b[k] === true; if (b.deliveryPincodes !== undefined) {
    if (!Array.isArray(b.deliveryPincodes) || b.deliveryPincodes.length > 500 || b.deliveryPincodes.some((p: any) => typeof p !== 'string' || !/^([1-9]\d{5})$/.test(p)))
        throw new InputError('Invalid delivery PIN list.');
    out.deliveryPincodes = b.deliveryPincodes;
} return {...out,...cleanPresentation(Object.fromEntries(Object.keys(presentationDefaults).filter(key=>Object.hasOwn(b,key)).map(key=>[key,b[key]])))}; }
function quote(items: any[], business: any, pin: string) { const subtotal = cartAmount(items), tax = business.pricesIncludeTax ? 0 : Math.round(subtotal * (business.taxRateBps || 0) / 10000), deliveryAvailable = business.deliveryPincodes.includes(pin), configured = business.shippingConfigured && business.taxConfirmed; return { subtotal, tax: business.taxConfirmed ? tax : null, shipping: configured && deliveryAvailable ? business.shippingPaise : null, total: configured && deliveryAvailable ? subtotal + tax + business.shippingPaise : null, deliveryAvailable, taxIncluded: business.pricesIncludeTax, reason: !configured ? 'Delivery and tax terms await shop confirmation.' : !deliveryAvailable ? 'Delivery is not configured for this PIN code.' : '' }; }
function ready(catalogue: any[], business: any) { const e = settings(), key = e.RAZORPAY_KEY_ID || '', mode = key.startsWith('rzp_live_') ? 'live' : key.startsWith('rzp_test_') ? 'test' : 'disabled'; const connected = mode !== 'disabled' && Boolean(e.RAZORPAY_KEY_SECRET) && hasCustomerKey(e.STORE_DATA_ENCRYPTION_KEY); const ownerConfigured = e.STORE_HOSTED_AUTH === 'chatgpt' ? Boolean(e.STORE_OWNER_USER_ID || e.STORE_OWNER_EMAIL) : true; const liveReady = connected && mode === 'live' && e.STORE_LIVE_ENABLED === 'true' && Boolean(e.RAZORPAY_WEBHOOK_SECRET) && ownerConfigured && business.readyForSales && business.shippingConfigured && business.taxConfirmed && Boolean(business.address && business.phone && business.email && business.returnsPolicy && business.shippingPolicy && business.privacyContact && business.terms && business.retentionPolicy) && business.deliveryPincodes.length > 0 && catalogue.every(p => p.approvedForSale && p.stockConfirmed && !p.pricePending); return { mode, enabled: mode === 'test' ? connected : liveReady, liveReady }; }
async function rate(req: Request, scope: string, limit: number) { const clientIp = trustedAdminIp(req,settings()); const ip = clientIp + ':' + (settings().STORE_HOSTED_AUTH === 'chatgpt' ? (req.headers.get('oai-authenticated-user-id') || 'guest') : 'guest'), bucket = Math.floor(Date.now() / 60000), id = await digest(scope + ':' + ip + ':' + bucket); const result = await db().prepare('INSERT INTO limits(id,count,expires) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count').bind(id, Date.now() + 120000).first<any>(); if (result.count > limit)
    throw new InputError('Too many requests. Please wait a minute.', 429); if (Math.random() < .02)
    await db().batch([db().prepare('DELETE FROM limits WHERE expires<?').bind(Date.now()), db().prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now())]); }
async function razor(path: string, method = 'GET', data?: any) { const e = settings(); let r; try {
    r = await fetch('https://api.razorpay.com/v1/' + path, { method, headers: { Authorization: 'Basic ' + btoa(e.RAZORPAY_KEY_ID + ':' + e.RAZORPAY_KEY_SECRET), 'Content-Type': 'application/json' }, ...(data ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(12000) });
}
catch {
    throw new InputError('Payment provider did not respond. Retry this same order.', 503);
} if (!r.ok)
    throw new InputError('Payment provider is unavailable. Please retry this same order.', 502); return r.json() as Promise<any>; }
function publicOrder(order: any) { return { id: order.id, status: order.status, amount: order.amount, currency: order.currency, items: JSON.parse(order.items), mode: order.mode, createdAt: order.created_at }; }
async function confirm(order: any, payment: any) {
    if (!paymentMatches(payment, order) || typeof payment.id !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(payment.id))
        return false;
    await db().prepare("UPDATE orders SET status='paid',payment_id=? WHERE id=? AND status IN ('created','pending','paid') AND (payment_id IS NULL OR payment_id=?)").bind(payment.id, order.id, payment.id).run();
    const saved = await db().prepare('SELECT status,payment_id FROM orders WHERE id=?').bind(order.id).first<any>();
    return saved?.status === 'paid' && saved.payment_id === payment.id;
}
async function reviewFingerprint(sessionId:string,items:any[],customer:any,q:any,payments:any,business:any,reviewedAt:number){
 const secret=settings().STORE_DATA_ENCRYPTION_KEY;
 if(!hasCustomerKey(secret))return null;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const payload=JSON.stringify({purpose:'mmk-reviewed-checkout-v2',sessionId,items,customer,quote:q,mode:payments.mode,enabled:payments.enabled,termsRevision:business.revision,reviewedAt});
 return [...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload)))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function revealOrders(rows:any[]){const result=[];for(const order of rows)result.push({...order,customer:JSON.stringify(await openCustomer(order.customer,order.id,settings().STORE_DATA_ENCRYPTION_KEY))});return result}
export async function handle(req: Request) {
    const url = new URL(req.url), path = url.pathname;
    try {
        if (path === '/api/payments/webhook' && req.method === 'POST') {
            const secret = settings().RAZORPAY_WEBHOOK_SECRET;
            if (!secret)
                return response({ error: 'Webhook is not configured.' }, 503);
            const { data, raw } = await body(req, 65536);
            if (!await verifyHmac(secret, raw, req.headers.get('x-razorpay-signature')))
                return response({ error: 'Invalid signature.' }, 401);
            const id = req.headers.get('x-razorpay-event-id');
            if (!id || id.length > 200)
                return response({ error: 'Event ID required.' }, 400);
            if (await db().prepare('SELECT id FROM webhook_events WHERE id=?').bind(id).first())
                return response({ received: true });
            if (data.event === 'payment.captured' || data.event === 'order.paid') {
                const p = data.payload?.payment?.entity;
                if (!p?.order_id || typeof p.id !== 'string')
                    throw new InputError('Invalid payment payload.');
                const order = await db().prepare('SELECT * FROM orders WHERE gateway_id=?').bind(p.order_id).first<any>();
                if (!order)
                    return response({ error: 'Order mapping not available yet. Retry.' }, 503);
                const payment = await razor('payments/' + encodeURIComponent(p.id));
                if(payment.id!==p.id)return response({error:'Payment identity mismatch.'},409);
                if (!await confirm(order, payment))
                    return response({ error: 'Payment mismatch.' }, 409);
            }
            await db().prepare('INSERT OR IGNORE INTO webhook_events(id,created_at) VALUES(?,?)').bind(id, Date.now()).run();
            return response({ received: true });
        }
        if (!['GET', 'POST', 'PUT'].includes(req.method))
            return response({ error: 'Method not allowed.' }, 405);
        if (req.method !== 'GET') {
            if (req.headers.get('origin') !== url.origin)
                return response({ error: 'Request origin rejected.' }, 403);
            const referer = req.headers.get('referer');
            if (referer) {
                try {
                    if (new URL(referer).origin !== url.origin)
                        return response({ error: 'Request referer rejected.' }, 403);
                } catch {
                    return response({ error: 'Request referer rejected.' }, 403);
                }
            }
            if (req.headers.get('sec-fetch-site') === 'cross-site')
                return response({ error: 'Cross-site request rejected.' }, 403);
        }
        let admin:any=null;
        if(path.startsWith('/api/admin/')){
            const authReply=await handleAdminAuth(req,settings(),db(),body,response);
            if(authReply)return authReply;
            admin=await resolveAdmin(req,settings(),db());
            if(!admin)return response({error:'Sign in to store management.'},403);
            const capability=path.startsWith('/api/admin/settings')?'settings':(path.startsWith('/api/admin/orders')||path.startsWith('/api/admin/quotes')||path.startsWith('/api/admin/enquiries'))?'orders':path.startsWith('/api/admin/export')?'export':path.startsWith('/api/admin/catalogues')?'catalogues':'products';
            requireAdminCapability(admin,capability);requireAdminCsrf(req,admin);
        }
        await rate(req,path.startsWith('/api/admin/')?'admin':'store',path.startsWith('/api/admin/')?120:90);
        const { catalogue, allProducts, business } = await storeState();
        if(path==='/api/admin/website-editor'&&req.method==='GET')return response({...aiEditorStatus(settings()),canEditWebsite:admin.capabilities.settings});
        if(path==='/api/admin/website-editor/plan'&&req.method==='POST'){
            const {data}=await body(req,12000);
            return response(await createEditorPlan({data,admin,env:settings(),db:db(),products:allProducts,business}));
        }
        if(path.startsWith('/api/admin/catalogues')){const result=await handleCatalogues(req,settings(),db(),admin,allProducts,body,response);if(result)return result}
        if (path === '/api/config' && req.method === 'GET') {
            const publicDocs=await publicCatalogueDocuments(db(),settings()),sourceUrls=new Set(publicDocs.map(doc=>doc.url));
            return response({enquiryStorageEnabled:hasCustomerKey(settings().STORE_DATA_ENCRYPTION_KEY),catalogues:publicDocs.map((doc:any)=>({id:doc.id,title:doc.title,brand:doc.brand,url:doc.url,...(doc.collection?{section:doc.section,collection:doc.collection,originalFirstPage:doc.originalFirstPage,originalLastPage:doc.originalLastPage}:{})})), business: { ...Object.fromEntries(Object.keys(presentationDefaults).map(key=>[key,business[key]])), name: business.name, city: business.city, address: business.address, phone: business.phone, whatsapp: business.whatsapp, email: business.email, shippingPolicy: business.shippingPolicy, returnsPolicy: business.returnsPolicy, privacyContact: business.privacyContact, about: business.about, terms: business.terms, retentionPolicy: business.retentionPolicy }, payments: ready(catalogue, business), products: catalogue.map(({ revision, inventoryVersion, persisted, ...p }) => ({ ...p, sourcePdf:sourceUrls.has(p.sourcePdf)?p.sourcePdf:'', image: p.image.startsWith('/') ? p.image : '/' + p.image })), shippingPaise: business.shippingPaise, shippingConfigured: business.shippingConfigured, taxConfirmed: business.taxConfirmed, pricesIncludeTax: business.pricesIncludeTax, pricesConfirmed: catalogue.every(p => p.approvedForSale) });
        }
        if (path === '/api/admin/products' && req.method === 'GET')
            return response({ products: allProducts });
        if (path === '/api/admin/products' && req.method === 'POST') {
            const { data } = await body(req, 60000), isNew = data.id === null || data.id === undefined;
            const id = isNew ? Math.max(-1, ...allProducts.map(p => p.id)) + 1 : data.id;
            if (!Number.isInteger(id) || id < 0 || id > 100000)
                throw new InputError('Invalid product ID.');
            const previous = allProducts.find(p => p.id === id);
            if (!isNew && (!previous || data.revision !== previous.revision || data.inventoryVersion !== previous.inventoryVersion))
                throw new InputError('This product or stock changed. Reload the product before saving.', 409);
            const selectedCatalogue=data.catalogueId??previous?.catalogueId,sourcePdf=data.sourcePdf??previous?.sourcePdf; if(selectedCatalogue||sourcePdf&&data.catalogueId!==''){const doc=(await catalogueDocuments(db())).find(doc=>selectedCatalogue?doc.id===selectedCatalogue:doc.url===sourcePdf);if(!doc)throw new InputError('Choose an existing catalogue.');if(!(data.draft??previous?.draft)&&!doc.published)throw new InputError('Publish the selected catalogue before publishing its product.');data.catalogueId=doc.id;data.sourcePdf=doc.url;data.sourcePage=data.sourcePage||previous?.sourcePage||1}else if(data.catalogueId===''){data.sourcePdf='';data.sourcePage=null}
            const p = cleanProduct({ ...previous, ...data }, id), revision = crypto.randomUUID();
            if (allProducts.some(x => x.slug === p.slug && x.id !== id))
                throw new InputError('That product URL is already in use.');
            const stockVersion = previous?.inventoryVersion ?? 0;
            const write = previous?.persisted ?
                db().prepare('UPDATE product_records SET data=?,updated_at=?,revision=? WHERE id=? AND revision=? AND COALESCE((SELECT version FROM inventory WHERE id=?),0)=?').bind(JSON.stringify(p), Date.now(), revision, id, previous.revision, id, stockVersion) :
                db().prepare('INSERT INTO product_records(id,data,updated_at,revision) SELECT ?,?,?,? WHERE COALESCE((SELECT version FROM inventory WHERE id=?),0)=? ON CONFLICT(id) DO NOTHING').bind(id, JSON.stringify(p), Date.now(), revision, id, stockVersion);
            try {
                await db().batch([write, db().prepare('INSERT INTO inventory(id,available,version) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM product_records WHERE id=? AND revision=?) ON CONFLICT(id) DO UPDATE SET available=excluded.available,version=inventory.version+1').bind(id, p.stock, stockVersion + 1, id, revision)]);
            }
            catch {
                throw new InputError('This product changed. Reload before saving.', 409);
            }
            const saved = await db().prepare('SELECT revision FROM product_records WHERE id=?').bind(id).first<any>();
            if (saved?.revision !== revision)
                throw new InputError('This product or stock changed. Reload before saving.', 409);
            await auditAdmin(db(),admin,isNew?'Created product':p.archived?'Hid product':p.draft?'Saved product draft':'Updated product',id);
            return response({ product: { ...p, revision, persisted: true, inventoryVersion: stockVersion + 1 } });
        }
        if (path === '/api/admin/settings' && req.method === 'GET')
            return response({ business, payments: ready(catalogue, business) });
        if (path === '/api/admin/settings' && req.method === 'POST') {
            const { data } = await body(req, 40000);
            if (data.revision !== business.revision)
                throw new InputError('Store settings changed. Reload before saving.', 409);
            const b = { ...business, ...cleanBusiness(data) }, revision = crypto.randomUUID();
            delete b.revision;
            await db().prepare("INSERT INTO store_settings(id,data,updated_at,revision) VALUES('store',?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at,revision=excluded.revision WHERE store_settings.revision=?").bind(JSON.stringify(b), Date.now(), revision, data.revision).run();
            const saved = await db().prepare("SELECT revision FROM store_settings WHERE id='store'").first<any>();
            if (saved?.revision !== revision)
                throw new InputError('Store settings changed. Reload before saving.', 409);
            await auditAdmin(db(),admin,'Updated shop settings');
            return response({ business: { ...b, revision } });
        }
        if (path === '/api/admin/export' && req.method === 'GET') {
            await db().prepare('CREATE TABLE IF NOT EXISTS enquiries (id TEXT PRIMARY KEY NOT NULL, customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL, notes TEXT NOT NULL DEFAULT \'\', items TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'new\', quote_id TEXT NOT NULL DEFAULT \'\', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)').run();
            await db().prepare('CREATE TABLE IF NOT EXISTS quotations (id TEXT PRIMARY KEY NOT NULL, quote_number TEXT NOT NULL UNIQUE, version INTEGER NOT NULL DEFAULT 1, revision TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'draft\', customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL DEFAULT \'\', project_name TEXT NOT NULL DEFAULT \'\', valid_until TEXT NOT NULL DEFAULT \'\', data TEXT NOT NULL, total_paise INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)').run();
            const key = settings().STORE_DATA_ENCRYPTION_KEY;
            const orders = (await db().prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 5000').all<any>()).results;
            const enquiries = (await db().prepare('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 5000').all<any>()).results;
            const quotations = (await db().prepare('SELECT * FROM quotations ORDER BY created_at DESC LIMIT 5000').all<any>()).results;
            // Exports retain ciphertext; encrypt legacy PII in the export without modifying source rows.
            const protectedOrders = await Promise.all(orders.map(async (o:any)=>({...o,customer:isProtectedRecord(o.customer)?o.customer:await sealCustomer(JSON.parse(o.customer),o.id,key)})));
            const protectedEnquiries = await Promise.all(enquiries.map((r:any)=>isProtectedRecord(r.items)?r:protectEnquiry(r,key)));
            const protectedQuotes = await Promise.all(quotations.map((r:any)=>isProtectedRecord(r.data)?r:protectQuote(r,key)));
            await auditAdmin(db(),admin,'Exported protected store backup');
            return response({ exportedAt: new Date().toISOString(), format: 'mmk-protected-backup-v1', perTableLimit:5000, products: allProducts, business, orders: protectedOrders, enquiries: protectedEnquiries, quotations: protectedQuotes, inventory: (await db().prepare('SELECT * FROM inventory').all()).results }, 200, { 'Content-Disposition': 'attachment; filename="mmk-store-export.json"' });
        }
        if (path === '/api/admin/media' && req.method === 'POST') {
            if (!settings().BUCKET)
                throw new InputError('Photo storage is unavailable.', 503);
            if (Number(req.headers.get('content-length') || 0) > 5242880)
                throw new InputError('Images must be 5 MB or smaller.', 413);
            const reader = req.body?.getReader();
            if (!reader)
                throw new InputError('Image required.');
            let size = 0;
            const chunks = [];
            for (;;) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                size += value.length;
                if (size > 5242880) {
                    await reader.cancel();
                    throw new InputError('Image is too large.', 413);
                }
                chunks.push(value);
            }
            const bytes = new Uint8Array(size);
            let offset = 0;
            for (const c of chunks) {
                bytes.set(c, offset);
                offset += c.length;
            }
            const photo = sanitizeImage(bytes, req.headers.get('content-type'));
            if (!photo)
                throw new InputError('Use a complete, non-animated JPEG, PNG or WebP photo.');
            const key = crypto.randomUUID() + '.' + photo.ext;
            await settings().BUCKET.put(key, photo.bytes, { httpMetadata: { contentType: photo.type, cacheControl: 'private, no-store' } });
            return response({ url: '/media/' + key, width: photo.width, height: photo.height });
        }
        if (path === '/api/admin/inventory' && req.method === 'GET') {
            return response({ items: (await db().prepare('SELECT id,available,version FROM inventory').all()).results });
        }
        if (path === '/api/admin/inventory' && req.method === 'POST') {
            const {data}=await body(req);
            if(!Array.isArray(data.items)||data.items.length!==1)throw new InputError('Update one stock item at a time.');
            const item=data.items[0];
            if(!item||!catalogue.some(p=>p.id===item.id)||!Number.isInteger(item.available)||item.available<0||item.available>10000||!Number.isInteger(item.version)||item.version<0)throw new InputError('Invalid inventory.');
            const current=await db().prepare('SELECT version FROM inventory WHERE id=?').bind(item.id).first<any>();
            if((current?.version??0)!==item.version)throw new InputError('Stock changed. Reload before saving.',409);
            const result=await db().prepare('INSERT INTO inventory(id,available,version) VALUES(?,?,1) ON CONFLICT(id) DO UPDATE SET available=excluded.available,version=inventory.version+1 WHERE inventory.version=?').bind(item.id,item.available,item.version).run();
            if((result.meta?.changes??(result as any).changes)!==1)throw new InputError('Stock changed. Reload before saving.',409);
            return response({updated:true,version:item.version+1});
        }
        const quickProdMatch = path.match(/^\/api\/admin\/products\/(\d+)\/quick$/);
        if (quickProdMatch && req.method === 'POST') {
            const id = Number(quickProdMatch[1]);
            const existing = allProducts.find(p => p.id === id);
            if (!existing) return response({ error: 'Product not found.' }, 404);
            const { data: q } = await body(req, 4000);
            if (q.revision !== existing.revision || q.inventoryVersion !== existing.inventoryVersion)
                throw new InputError('This product or stock changed. Reload before saving.',409);
            const nextPrice = q.price === undefined ? existing.price : q.price;
            const nextStock = q.stock === undefined ? existing.stock : q.stock;
            const pricePending = q.pricePending === undefined ? existing.pricePending : q.pricePending === true;
            if (!validPrice(nextPrice, pricePending ? 0 : 1)) throw new InputError('Check selling price.');
            if (!Number.isInteger(nextStock) || nextStock < 0 || nextStock > 10000) throw new InputError('Check available quantity.');
            if (q.image !== undefined && !safeImage(q.image)) throw new InputError('Invalid product image.');
            const changedPrice = nextPrice !== existing.price || pricePending !== existing.pricePending;
            const approved = !pricePending && nextPrice > 0 && (q.approvedForSale === undefined ? (!changedPrice && existing.approvedForSale === true) : q.approvedForSale === true);
            const merged = cleanProduct({...existing, ...(q.image ? {image:q.image,images:[q.image,...(existing.images||[]).filter((x:string)=>x!==q.image)].slice(0,8)} : {}),price:nextPrice,stock:nextStock,pricePending,stockConfirmed:q.stockConfirmed === undefined ? existing.stockConfirmed : q.stockConfirmed === true,approvedForSale:approved,variants:(existing.variants||[]).map((v:any,idx:number)=>idx===0?{...v,price:nextPrice}:v)},id);
            const now = Date.now(), rev = crypto.randomUUID(), version=existing.inventoryVersion;
            const write=existing.persisted
                ? db().prepare('UPDATE product_records SET data=?,updated_at=?,revision=? WHERE id=? AND revision=? AND COALESCE((SELECT version FROM inventory WHERE id=?),0)=?').bind(JSON.stringify(merged),now,rev,id,existing.revision,id,version)
                : db().prepare('INSERT INTO product_records(id,data,updated_at,revision) SELECT ?,?,?,? WHERE COALESCE((SELECT version FROM inventory WHERE id=?),0)=? ON CONFLICT(id) DO NOTHING').bind(id,JSON.stringify(merged),now,rev,id,version);
            await db().batch([write,db().prepare('INSERT INTO inventory(id,available,version) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM product_records WHERE id=? AND revision=?) ON CONFLICT(id) DO UPDATE SET available=excluded.available,version=inventory.version+1').bind(id,nextStock,version+1,id,rev)]);
            const saved=await db().prepare('SELECT revision FROM product_records WHERE id=?').bind(id).first<any>();
            if(saved?.revision!==rev)throw new InputError('This product or stock changed. Reload before saving.',409);
            await auditAdmin(db(), admin, 'Quick updated product', merged.name);
            return response({ product: { ...merged, revision: rev, inventoryVersion:version+1,persisted:true } });
        }
        if (path.startsWith('/api/admin/products/') && path.endsWith('/delete') && req.method === 'POST') {
            const id = Number(path.slice('/api/admin/products/'.length, -'/delete'.length));
            const existing = allProducts.find(p => p.id === id);
            if (!existing) return response({ error: 'Product not found.' }, 404);
            if (id >= 20000) {
                await db().batch([
                    db().prepare('DELETE FROM product_records WHERE id=?').bind(id),
                    db().prepare('DELETE FROM inventory WHERE id=?').bind(id),
                ]);
            } else {
                const now = Date.now(), rev = crypto.randomUUID();
                await db().prepare('INSERT INTO product_records(id,data,updated_at,revision) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at,revision=excluded.revision')
                    .bind(id, JSON.stringify({ ...existing, archived: true, stock: undefined, revision: undefined, inventoryVersion: undefined, persisted: undefined }), now, rev).run();
            }
            await auditAdmin(db(), admin, 'Deleted product', existing.name);
            return response({ deleted: true, id });
        }
        if (path === '/api/admin/orders' && req.method === 'GET') {
            const rows = await db().prepare('SELECT id,amount,currency,status,items,customer,mode,gateway_id,payment_id,created_at FROM orders ORDER BY created_at DESC LIMIT 100').all();
            return response({ orders: await revealOrders(rows.results) });
        }
        if (path === '/api/admin/enquiries' && req.method === 'GET') {
            await db().prepare('CREATE TABLE IF NOT EXISTS enquiries (id TEXT PRIMARY KEY NOT NULL, customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL, notes TEXT NOT NULL DEFAULT \'\', items TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'new\', quote_id TEXT NOT NULL DEFAULT \'\', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)').run();
            const rows = await db().prepare('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 100').all<any>();
            return response({ enquiries: await Promise.all(rows.results.map((r:any)=>revealEnquiry(r,settings().STORE_DATA_ENCRYPTION_KEY))) });
        }
        const deleteEnquiry = path.match(/^\/api\/admin\/enquiries\/([a-f0-9-]{36})\/delete$/);
        if (deleteEnquiry && req.method === 'POST') {
            requireAdminCapability(admin,'export');
            const {data}=await body(req,512);
            if(data.confirm!==deleteEnquiry[1])throw new InputError('Explicit enquiry deletion confirmation required.');
            const result=await db().prepare("DELETE FROM enquiries WHERE id=? AND status='archived'").bind(deleteEnquiry[1]).run();
            if((result.meta?.changes??(result as any).changes)!==1)throw new InputError('Archive the enquiry before deletion, or it was already removed.',409);
            await auditAdmin(db(),admin,'Deleted archived enquiry',deleteEnquiry[1]);
            return response({deleted:true});
        }
        if(path==='/api/admin/enquiries/protect-legacy' && req.method==='POST'){
            requireAdminCapability(admin,'export');
            const key=settings().STORE_DATA_ENCRYPTION_KEY;
            if(!hasCustomerKey(key))throw new InputError('Protected customer storage is not configured.',503);
            await db().prepare('CREATE TABLE IF NOT EXISTS enquiries (id TEXT PRIMARY KEY NOT NULL, customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL, notes TEXT NOT NULL DEFAULT \'\', items TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'new\', quote_id TEXT NOT NULL DEFAULT \'\', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)').run();
            await db().prepare('CREATE TABLE IF NOT EXISTS quotations (id TEXT PRIMARY KEY NOT NULL, quote_number TEXT NOT NULL UNIQUE, version INTEGER NOT NULL DEFAULT 1, revision TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'draft\', customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL DEFAULT \'\', project_name TEXT NOT NULL DEFAULT \'\', valid_until TEXT NOT NULL DEFAULT \'\', data TEXT NOT NULL, total_paise INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)').run();
            const enquiries=(await db().prepare("SELECT * FROM enquiries WHERE items NOT LIKE 'mmk-v1.%' LIMIT 25").all<any>()).results;
            const quotes=(await db().prepare("SELECT * FROM quotations WHERE data NOT LIKE 'mmk-v1.%' LIMIT 25").all<any>()).results;
            let migrated=0;
            for(const r of enquiries){
                const sealed=await protectEnquiry(r,key);
                const result=await db().prepare("UPDATE enquiries SET customer_name='',customer_phone='',notes='',items=? WHERE id=? AND items=?").bind(sealed.items,r.id,r.items).run();
                migrated+=Number(result.meta?.changes??(result as any).changes??0);
            }
            for(const r of quotes){
                const sealed=await protectQuote(r,key);
                const result=await db().prepare("UPDATE quotations SET customer_name='',customer_phone='',project_name='',data=? WHERE id=? AND revision=? AND data=?").bind(sealed.data,r.id,r.revision,r.data).run();
                migrated+=Number(result.meta?.changes??(result as any).changes??0);
            }
            await auditAdmin(db(),admin,'Protected legacy lead and quotation records',String(migrated));
            return response({migrated,remainingPossible:enquiries.length===25||quotes.length===25});
        }
        const enqMatch = path.match(/^\/api\/admin\/enquiries\/([a-f0-9-]{36})$/);
        if (enqMatch && req.method === 'POST') {
            const { data: q } = await body(req, 4000);
            if(!['new','quoted','archived'].includes(q.status))throw new InputError('Invalid enquiry status.');
            const status=q.status;
            const quoteId = typeof q.quoteId === 'string' ? q.quoteId.slice(0, 40) : '';
            await db().prepare('UPDATE enquiries SET status=?, quote_id=?, updated_at=? WHERE id=?').bind(status, quoteId, Date.now(), enqMatch[1]).run();
            return response({ updated: true });
        }
        if (path.startsWith('/api/admin/quotes')) {
            await db().prepare('CREATE TABLE IF NOT EXISTS quotations (id TEXT PRIMARY KEY NOT NULL, quote_number TEXT NOT NULL UNIQUE, version INTEGER NOT NULL DEFAULT 1, revision TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'draft\', customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL DEFAULT \'\', project_name TEXT NOT NULL DEFAULT \'\', valid_until TEXT NOT NULL DEFAULT \'\', data TEXT NOT NULL, total_paise INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)').run();
        }
        if (path === '/api/admin/quotes' && req.method === 'GET') {
            const rows = await db().prepare('SELECT * FROM quotations ORDER BY updated_at DESC LIMIT 100').all<any>();
            return response({ storageEnabled:hasCustomerKey(settings().STORE_DATA_ENCRYPTION_KEY), quotes: await Promise.all(rows.results.map(async (r:any)=>{ const {data,...summary}=await revealQuote(r,settings().STORE_DATA_ENCRYPTION_KEY); return summary; })) });
        }
        const quoteMatch = path.match(/^\/api\/admin\/quotes\/([a-f0-9-]{36})(\/revise)?$/);
        if (quoteMatch && req.method === 'GET' && !quoteMatch[2]) {
            const row = await db().prepare('SELECT * FROM quotations WHERE id=?').bind(quoteMatch[1]).first<any>();
            if (!row) return response({ error: 'Quotation not found.' }, 404);
            return response({ quote: await revealQuote(row,settings().STORE_DATA_ENCRYPTION_KEY) });
        }
        if (quoteMatch && quoteMatch[2] === '/revise' && req.method === 'POST') {
            const stored = await db().prepare('SELECT * FROM quotations WHERE id=?').bind(quoteMatch[1]).first<any>();
            if (!stored) return response({ error: 'Quotation not found.' }, 404);
            const existing = await revealQuote(stored,settings().STORE_DATA_ENCRYPTION_KEY);
            const baseNum = existing.quote_number.replace(/-v\d+$/, '');
            const maxRow = await db().prepare('SELECT MAX(version) AS max_v FROM quotations WHERE quote_number=? OR quote_number LIKE ?').bind(baseNum, baseNum + '-v%').first<any>();
            const nextVer = (maxRow?.max_v ?? existing.version ?? 1) + 1;
            const id = crypto.randomUUID(), revision = crypto.randomUUID(), now = Date.now();
            const quoteNumber = `${baseNum}-v${nextVer}`;
            const protectedQuote=await protectQuote({...existing,id},settings().STORE_DATA_ENCRYPTION_KEY);
            await db().prepare('INSERT INTO quotations(id,quote_number,version,revision,status,customer_name,customer_phone,project_name,valid_until,data,total_paise,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
                .bind(id, quoteNumber, nextVer, revision, 'draft', protectedQuote.customer_name, protectedQuote.customer_phone, protectedQuote.project_name, existing.valid_until, protectedQuote.data, existing.total_paise, admin.name || admin.username || 'manager', now, now).run();
            await auditAdmin(db(), admin, 'Revised quotation', quoteNumber);
            return response({ quote: { id, quote_number: quoteNumber, version: nextVer, revision, status: 'draft', customer_name: existing.customer_name, customer_phone: existing.customer_phone, project_name: existing.project_name, valid_until: existing.valid_until, data: existing.data, total_paise: existing.total_paise, created_at: now, updated_at: now } });
        }
        if (path === '/api/admin/quotes' && req.method === 'POST') {
            const { data: q } = await body(req, 60000);
            const encryptionKey=settings().STORE_DATA_ENCRYPTION_KEY;
            if(!hasCustomerKey(encryptionKey))throw new InputError('Protected quotation storage is not configured. Contact the owner to configure storage before saving.',503);
            const customerName = typeof q.customerName === 'string' ? q.customerName.trim() : '';
            if (customerName.length < 2 || customerName.length > 140) throw new InputError('Enter a customer or company name (2–140 characters).');
            const customerPhone = typeof q.customerPhone === 'string' ? q.customerPhone.trim().slice(0, 30) : '';
            const projectName = typeof q.projectName === 'string' ? q.projectName.trim().slice(0, 180) : '';
            const validUntil = typeof q.validUntil === 'string' ? q.validUntil.trim().slice(0, 20) : '';
            const status = ['draft', 'sent', 'approved', 'expired'].includes(q.status) ? q.status : 'draft';
            if (!Array.isArray(q.items) || q.items.length < 1 || q.items.length > 100) throw new InputError('Add 1 to 100 line items to the quotation.');
            const cleanItems = q.items.map((it: any) => {
                const name = typeof it.name === 'string' ? it.name.trim().slice(0, 180) : '';
                if (!name) throw new InputError('Each quotation item needs a name.');
                const qty = Number(it.qty);
                if (!Number.isFinite(qty) || qty <= 0 || qty > 100000) throw new InputError('Check item quantities.');
                const ratePaise = Math.round(Number(it.ratePaise));
                if (!Number.isInteger(ratePaise) || ratePaise < 0 || ratePaise > 1000000000) throw new InputError('Check quoted item rates.');
                const mrpPaise = Number.isInteger(Number(it.mrpPaise)) && Number(it.mrpPaise) >= 0 ? Math.round(Number(it.mrpPaise)) : 0;
                const unit = ['Nos', 'Box', 'Coil', 'Set', 'Meter'].includes(it.unit) ? it.unit : 'Nos';
                const section = typeof it.section === 'string' ? it.section.trim().slice(0, 60) || 'General' : 'General';
                const sku = typeof it.sku === 'string' ? it.sku.trim().slice(0, 80) : '';
                const image = safeImage(it.image) ? it.image : '';
                return { name, sku, section, unit, qty, mrpPaise, ratePaise, image };
            });
            const deliveryPaise = Number.isInteger(Number(q.deliveryPaise)) && Number(q.deliveryPaise) >= 0 && Number(q.deliveryPaise) <= 100000000 ? Math.round(Number(q.deliveryPaise)) : 0;
            const gstMode = q.gstMode === 'add' ? 'add' : q.gstMode === 'inclusive' ? 'inclusive' : 'none';
            const gstBps = gstMode === 'add' && Number.isInteger(Number(q.gstBps)) && Number(q.gstBps) >= 0 && Number(q.gstBps) <= 2800 ? Number(q.gstBps) : 0;
            const showMrp = q.showMrp === true;
            const partyArea = typeof q.partyArea === 'string' ? q.partyArea.trim().slice(0, 120) : '';
            const transportNote = typeof q.transportNote === 'string' ? q.transportNote.trim().slice(0, 120) : '';
            const dispatchStage = ['pending', 'packed', 'dispatched', 'settled'].includes(q.dispatchStage) ? q.dispatchStage : 'pending';
            const paidPaise = Number.isInteger(Number(q.paidPaise)) && Number(q.paidPaise) >= 0 && Number(q.paidPaise) <= 1000000000 ? Math.round(Number(q.paidPaise)) : 0;
            const dueDate = typeof q.dueDate === 'string' ? q.dueDate.trim().slice(0, 20) : '';
            const notes = typeof q.notes === 'string' ? q.notes.trim().slice(0, 1500) : '';
            const terms = typeof q.terms === 'string' ? q.terms.trim().slice(0, 1500) : '';
            const subtotalPaise = cleanItems.reduce((sum: number, it: any) => sum + Math.round(it.ratePaise * it.qty), 0);
            const taxPaise = gstMode === 'add' ? Math.round(subtotalPaise * gstBps / 10000) : 0;
            const grossPaise = subtotalPaise + taxPaise + deliveryPaise;
            const rawExtra = Number.isInteger(Number(q.extraDiscountPaise)) && Number(q.extraDiscountPaise) >= 0 ? Math.round(Number(q.extraDiscountPaise)) : 0;
            const extraDiscountPaise = Math.min(rawExtra, grossPaise);
            const totalPaise = grossPaise - extraDiscountPaise;
            const payload = { items: cleanItems, showMrp, partyArea, transportNote, dispatchStage, paidPaise, dueDate, gstMode, gstBps, deliveryPaise, extraDiscountPaise, subtotalPaise, taxPaise, totalPaise, notes, terms };
            const now = Date.now(), revision = crypto.randomUUID();
            const isNew = !q.id;
            if (isNew) {
                const id = crypto.randomUUID();
                const year = new Date().getFullYear();
                const countRow = await db().prepare('SELECT count(*) AS n FROM quotations').first<any>();
                const seq = String((countRow?.n ?? 0) + 1).padStart(4, '0');
                const quoteNumber = `MMK-QT-${year}-${seq}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
                const protectedQuote=await protectQuote({id,customer_name:customerName,customer_phone:customerPhone,project_name:projectName,data:payload},encryptionKey);
                await db().prepare('INSERT INTO quotations(id,quote_number,version,revision,status,customer_name,customer_phone,project_name,valid_until,data,total_paise,created_by,created_at,updated_at) VALUES(?,?,1,?,?,?,?,?,?,?,?,?,?,?)')
                    .bind(id, quoteNumber, revision, status, protectedQuote.customer_name, protectedQuote.customer_phone, protectedQuote.project_name, validUntil, protectedQuote.data, totalPaise, admin.name || admin.username || 'manager', now, now).run();
                await auditAdmin(db(), admin, 'Created quotation', quoteNumber);
                return response({ quote: { id, quote_number: quoteNumber, version: 1, revision, status, customer_name: customerName, customer_phone: customerPhone, project_name: projectName, valid_until: validUntil, data: payload, total_paise: totalPaise, created_at: now, updated_at: now } });
            } else {
                const existing = await db().prepare('SELECT * FROM quotations WHERE id=?').bind(q.id).first<any>();
                if (!existing) return response({ error: 'Quotation not found.' }, 404);
                if (q.revision !== existing.revision) throw new InputError('This quotation changed. Reload before saving.', 409);
                const protectedQuote=await protectQuote({id:q.id,customer_name:customerName,customer_phone:customerPhone,project_name:projectName,data:payload},encryptionKey);
                const updated = await db().prepare('UPDATE quotations SET revision=?,status=?,customer_name=?,customer_phone=?,project_name=?,valid_until=?,data=?,total_paise=?,updated_at=? WHERE id=? AND revision=?')
                    .bind(revision, status, protectedQuote.customer_name, protectedQuote.customer_phone, protectedQuote.project_name, validUntil, protectedQuote.data, totalPaise, now, q.id, existing.revision).run();
                if ((updated.meta?.changes ?? (updated as any).changes) !== 1) throw new InputError('This quotation changed. Reload before saving.', 409);
                await auditAdmin(db(), admin, 'Updated quotation', existing.quote_number);
                return response({ quote: { ...existing, revision, status, customer_name: customerName, customer_phone: customerPhone, project_name: projectName, valid_until: validUntil, data: payload, total_paise: totalPaise, updated_at: now } });
            }
        }
        if (path === '/api/enquiries' && req.method === 'POST') {
            await rate(req, 'enquiries', 5);
            const { data: q } = await body(req, 20000);
            if(q.consent!==true)throw new InputError('Please consent to MMK storing this request and contacting you.');
            const encryptionKey=settings().STORE_DATA_ENCRYPTION_KEY;
            if(!hasCustomerKey(encryptionKey))throw new InputError('Secure web enquiry storage is unavailable. Copy your request and contact MMK directly.',503);
            const customerName=typeof q.customerName==='string'?q.customerName.trim():'';
            const customerPhone=validEnquiryPhone(q.customerPhone);
            if(customerName.length<2||customerName.length>120||/[\x00-\x1f\x7f]/.test(customerName)||!customerPhone)throw new InputError('Enter your name and a valid Indian mobile number.');
            if (!Array.isArray(q.items) || q.items.length < 1 || q.items.length > 50) throw new InputError('Add at least one item to request a quote.');
            const seen=new Set<string>();
            const cleanItems = q.items.map((it: any) => {
                if(!it||typeof it!=='object'||!Number.isInteger(it.id))throw new InputError('Invalid catalogue product.');
                const p = catalogue.find(x => x.id === Number(it.id));
                if (!p) throw new InputError('Unknown catalogue product.');
                const variants=p.variants||[];
                const v=variants.find((x:any)=>x.id===it.variantId);
                if(variants.length&&!v)throw new InputError('Unknown catalogue variant.');
                if(!variants.length&&it.variantId!==undefined&&it.variantId!=='default')throw new InputError('Unknown catalogue variant.');
                const itemKey=p.id+':'+(v?.id||'default');
                if(seen.has(itemKey))throw new InputError('Combine duplicate enquiry items before submitting.');
                seen.add(itemKey);
                const rawQty = Number(it.quantity);
                if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 999) throw new InputError('Invalid quantity.');
                const qty = rawQty;
                const price = Number(v?.price ?? p.price ?? 0);
                return { id: p.id, name: p.name + (v?.label && p.variants?.length > 1 ? ' — ' + v.label : ''), sku: v?.sku || p.catalogueCode || '', qty, mrpPaise: Math.round(price * 100), image: p.image || '' };
            });
            const notes = typeof q.notes === 'string' ? q.notes.trim().slice(0, 600) : '';
            const now=Date.now();
            const lead={customer_name:customerName,customer_phone:customerPhone,notes,items:cleanItems};
            const id=await enquiryId(lead,encryptionKey,now);
            await db().prepare('CREATE TABLE IF NOT EXISTS enquiries (id TEXT PRIMARY KEY NOT NULL, customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL, notes TEXT NOT NULL DEFAULT \'\', items TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'new\', quote_id TEXT NOT NULL DEFAULT \'\', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)').run();
            if(await db().prepare('SELECT id FROM enquiries WHERE id=?').bind(id).first())return response({saved:true,id});
            const protectedLead=await protectEnquiry({id,...lead},encryptionKey);
            // Bound anonymous storage growth globally as well as per source.
            const inserted=await db().prepare("INSERT INTO enquiries(id,customer_name,customer_phone,notes,items,status,quote_id,created_at,updated_at) SELECT ?,?,?,?,?,'new','',?,? WHERE (SELECT COUNT(*) FROM enquiries WHERE status='new')<10000 ON CONFLICT(id) DO NOTHING").bind(id,protectedLead.customer_name,protectedLead.customer_phone,protectedLead.notes,protectedLead.items,now,now).run();
            if((inserted.meta?.changes??(inserted as any).changes)!==1 && !await db().prepare('SELECT id FROM enquiries WHERE id=?').bind(id).first())throw new InputError('Web enquiries are temporarily busy. Copy your request and contact MMK directly.',503);
            return response({ saved: true, id });
        }
        if (path === '/api/missed-searches' && req.method === 'POST') {
            return response({ logged: false });
        }
        if (path === '/api/session/reset' && req.method === 'POST') {
            const fresh=await session(req,true);
            return response({reset:true},200,fresh.headers as Record<string,string>);
        }
        const s = await session(req);
        const reply = (v: any, status = 200) => response(v, status, s.headers as Record<string, string>);
        if (path === '/api/cart' && req.method === 'GET') {
            const stored = JSON.parse(s.row.cart), safe: any[] = [], counts = new Map();
            for (const item of stored) {
                const p = catalogue.find(p => p.id === item.id);
                if (!p || p.stock <= 0 || p.pricePending)
                    continue;
                const v = p.variants?.find((v: any) => v.id === (item.variantId || p.variants[0].id));
                if (p.variants?.length && !v)
                    continue;
                const quantity = Math.min(item.quantity, p.stock - (counts.get(p.id) || 0));
                if (quantity > 0) {
                    safe.push({ ...item, quantity });
                    counts.set(p.id, (counts.get(p.id) || 0) + quantity);
                }
            }
            if (JSON.stringify(safe) !== JSON.stringify(stored))
                await db().prepare('UPDATE sessions SET cart=? WHERE id=?').bind(JSON.stringify(safe), s.row.id).run();
            return reply({ items: normalizeCart(safe, catalogue) });
        }
        ;
        if (path === '/api/cart' && req.method === 'PUT') {
            const { data } = await body(req);
            const items = normalizeCart(data.items, catalogue);
            await db().prepare('UPDATE sessions SET cart=? WHERE id=?').bind(JSON.stringify(items.map((p: any) => ({ id: p.id, quantity: p.quantity, variantId: p.variantId }))), s.row.id).run();
            return reply({ items, amount: cartAmount(items) });
        }
        if (path === '/api/quote' && req.method === 'POST') {
            const { data } = await body(req);
            if (typeof data?.pin !== 'string' || !/^([1-9]\d{5})$/.test(data.pin))
                throw new InputError('Enter a valid 6-digit PIN code.');
            const items = normalizeCart(JSON.parse(s.row.cart), catalogue);
            if (!items.length)
                throw new InputError('Your bag is empty.');
            return reply(quote(items, business, data.pin));
        }
        if (path === '/api/checkout/review' && req.method === 'POST') {
            const { data } = await body(req);
            const customer = validateCustomer(data?.customer);
            if (data?.consent !== true)
                throw new InputError('Please review and accept the order terms.');
            const items = normalizeCart(JSON.parse(s.row.cart), catalogue);
            if (!items.length)
                throw new InputError('Your bag is empty.');
            const q=quote(items,business,customer.pin),payments=ready(catalogue,business),reviewedAt=Date.now();
            return reply({customer,items,quote:q,payments,reviewedAt,reviewToken:await reviewFingerprint(s.row.id,items,customer,q,payments,business,reviewedAt),pricesConfirmed:items.every(item=>catalogue.find(p=>p.id===item.id)?.approvedForSale===true)});
        }
        if (path === '/api/orders' && req.method === 'GET') {
            const rows = await db().prepare('SELECT * FROM orders WHERE session_id=? ORDER BY created_at DESC LIMIT 100').bind(s.row.id).all<any>();
            return reply({ orders: rows.results.map(publicOrder) });
        }
        if (path === '/api/orders' && req.method === 'POST') {
            await rate(req, 'checkout', 10);
            const state = ready(catalogue, business);
            if (!state.enabled)
                return reply({ error: 'Online payment is not activated yet. Your bag is saved; request a quote instead.' }, 503);
            const { data } = await body(req);
            if (typeof data.idempotencyKey !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.idempotencyKey))
                throw new InputError('Valid checkout key required.');
            const existing = await db().prepare('SELECT * FROM orders WHERE idempotency_key=?').bind(data.idempotencyKey).first<any>();
            if (existing) {
                const customer = validateCustomer(data.customer), saved = JSON.parse(existing.items), raw = JSON.parse(s.row.cart);
                const sameCart = raw.length === saved.length && raw.every((i: any) => saved.some((j: any) => j.id === i.id && j.variantId === (i.variantId || 'default') && j.quantity === i.quantity));
                if (existing.session_id !== s.row.id || !sameCart || JSON.stringify(customer) !== JSON.stringify(await openCustomer(existing.customer,existing.id,settings().STORE_DATA_ENCRYPTION_KEY)))
                    throw new InputError('Checkout details changed. Start a new checkout.', 409);
                if (existing.mode !== state.mode || !existing.gateway_id)
                    throw new InputError('This order requires shop reconciliation.', 409);
                if (existing.status === 'paid')
                    return reply({ order: publicOrder(existing), paid: true });
                return reply({ order: publicOrder(existing), razorpayOrderId: existing.gateway_id, keyId: settings().RAZORPAY_KEY_ID, prefill: customer });
            }
            const items = normalizeCart(JSON.parse(s.row.cart), catalogue);
            if (!items.length)
                throw new InputError('Your bag is empty.');
            const customer: any = validateCustomer(data.customer);
            if (data.consent !== true)
                throw new InputError('Please accept the order terms.');
            if (state.mode === 'live' && !business.deliveryPincodes.includes(customer.pin as never))
                throw new InputError('Delivery is not currently available for that PIN code.');
            const q = quote(items, business, customer.pin);
            if(!Number.isSafeInteger(data.reviewedAt)||data.reviewedAt>Date.now()+2000||Date.now()-data.reviewedAt>15*60000||typeof data.reviewToken!=='string'||data.reviewToken!==await reviewFingerprint(s.row.id,items,customer,q,state,business,data.reviewedAt))throw new InputError('Your bag, prices or delivery terms changed, or the review expired. Review the order again before paying.',409);
            if (state.mode === 'live' && q.total === null)
                throw new InputError(q.reason);
            const amount = q.total ?? cartAmount(items);
            if (!Number.isSafeInteger(amount) || amount < 100 || amount > 100000000)
                throw new InputError('Order amount is out of range.');
            const fingerprint = await digest(JSON.stringify({ items, customer, amount }));
            const unresolved = await db().prepare("SELECT id FROM orders WHERE session_id=? AND fingerprint=? AND mode=? AND status IN ('creating','reconcile_required','created','pending') LIMIT 1").bind(s.row.id, fingerprint, state.mode).first<any>();
            if (unresolved)
                throw new InputError('An order already exists for these details. Check reference ' + unresolved.id + ' before starting another checkout.', 409);
            let order = await db().prepare('SELECT * FROM orders WHERE idempotency_key=?').bind(data.idempotencyKey).first<any>();
            if (order && (order.session_id !== s.row.id || order.fingerprint !== fingerprint))
                throw new InputError('Checkout details changed. Start a new checkout.', 409);
            if (!order) {
                const id = 'MMK-' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
                const insert = db().prepare("INSERT INTO orders(id,session_id,idempotency_key,fingerprint,amount,currency,items,customer,status,mode,created_at) VALUES(?,?,?,?,?,'INR',?,?,'creating',?,?)").bind(id, s.row.id, data.idempotencyKey, fingerprint, amount, JSON.stringify(items), await sealCustomer(customer,id,settings().STORE_DATA_ENCRYPTION_KEY), state.mode, Date.now());
                if (state.mode === 'live') {
                    // D1 batch and the portable adapter execute this as a single transaction.
                    // Guard the order insert against aggregate stock, then reserve only if inserted.
                    const quantities = new Map<number,number>();
                    for(const item of items) quantities.set(item.id,(quantities.get(item.id)||0)+item.quantity);
                    const reservations=[...quantities.entries()];
                    const conditions=reservations.map(()=> 'EXISTS(SELECT 1 FROM inventory WHERE id=? AND available>=?)').join(' AND ');
                    const guarded=db().prepare("INSERT INTO orders(id,session_id,idempotency_key,fingerprint,amount,currency,items,customer,status,mode,created_at) SELECT ?,?,?,?,?,'INR',?,?,'creating',?,? WHERE "+conditions).bind(id,s.row.id,data.idempotencyKey,fingerprint,amount,JSON.stringify(items),await sealCustomer(customer,id,settings().STORE_DATA_ENCRYPTION_KEY),state.mode,Date.now(),...reservations.flat());
                    try {
                        const results=await db().batch([guarded,...reservations.map(([productId,quantity])=>db().prepare('UPDATE inventory SET available=available-?,version=version+1 WHERE id=? AND EXISTS(SELECT 1 FROM orders WHERE id=?)').bind(quantity,productId,id))]);
                        const inserted=results[0]?.meta?.changes??(results[0] as any)?.changes;
                        if(inserted!==1)throw new InputError('Stock changed. Please contact the shop for availability.',409);
                    } catch {
                        throw new InputError('Stock or checkout changed. Refresh your bag before retrying.',409);
                    }
                }
                else {
                    try {
                        await insert.run();
                    }
                    catch {
                        throw new InputError('This checkout is already being prepared. Retry the same checkout.', 409);
                    }
                }
                order = await db().prepare('SELECT * FROM orders WHERE idempotency_key=?').bind(data.idempotencyKey).first<any>();
                if (order.id !== id)
                    throw new InputError('Checkout is already being prepared. Please retry.', 409);
                try {
                    const gateway = await razor('orders', 'POST', { amount, currency: 'INR', receipt: id, notes: { mmk_order_id: id } });
                    if (!gateway.id || gateway.amount !== amount || gateway.currency !== 'INR')
                        throw new Error('Invalid provider order');
                    await db().prepare("UPDATE orders SET gateway_id=?,status='created' WHERE id=?").bind(gateway.id, id).run();
                    order.gateway_id = gateway.id;
                    order.status = 'created';
                }
                catch {
                    await db().prepare("UPDATE orders SET status='reconcile_required' WHERE id=?").bind(id).run();
                    throw new InputError('Order creation is unconfirmed. Do not retry with a new checkout. Contact the shop with reference ' + id + '.', 503);
                }
            }
            if (order.mode !== state.mode)
                throw new InputError('Payment mode changed. Contact the shop.', 409);
            if (!order.gateway_id)
                throw new InputError('This order requires shop reconciliation before another payment attempt.', 409);
            if (order.status === 'paid')
                return reply({ order: publicOrder(order), paid: true });
            return reply({ order: publicOrder(order), razorpayOrderId: order.gateway_id, keyId: settings().RAZORPAY_KEY_ID, prefill: customer });
        }
        const match = path.match(/^\/api\/orders\/(MMK-[a-f0-9]{24})(\/(?:verify|resume))?$/);
        if (match) {
            const order = await db().prepare('SELECT * FROM orders WHERE id=? AND session_id=?').bind(match[1], s.row.id).first<any>();
            if (!order)
                return reply({ error: 'Order not found.' }, 404);
            if (match[2] === '/resume' && req.method === 'POST') {
                const state = ready(catalogue, business);
                if (!state.enabled || state.mode !== order.mode)
                    throw new InputError('This payment cannot currently be resumed. Contact the shop.', 409);
                if (order.status === 'paid')
                    return reply({ order: publicOrder(order), paid: true });
                if (!order.gateway_id || !['created', 'pending'].includes(order.status))
                    throw new InputError('This order requires shop reconciliation.', 409);
                return reply({ order: publicOrder(order), razorpayOrderId: order.gateway_id, keyId: settings().RAZORPAY_KEY_ID, prefill: await openCustomer(order.customer,order.id,settings().STORE_DATA_ENCRYPTION_KEY) });
            }
            if (match[2] === '/verify' && req.method === 'POST') {
                const state = ready(catalogue, business);
                if (!state.enabled || state.mode !== order.mode)
                    throw new InputError('Payment mode is unavailable. Contact the shop.', 409);
                const { data } = await body(req);
                if (data.razorpay_order_id !== order.gateway_id || typeof data.razorpay_payment_id !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(data.razorpay_payment_id) || !await verifyHmac(settings().RAZORPAY_KEY_SECRET, order.gateway_id + '|' + data.razorpay_payment_id, data.razorpay_signature))
                    return reply({ error: 'Payment signature verification failed.' }, 400);
                const payment = await razor('payments/' + encodeURIComponent(data.razorpay_payment_id));
                if(payment.id!==data.razorpay_payment_id)return reply({error:'Payment identity mismatch.'},409);
                if (!await confirm(order, payment)) {
                    if(payment.status==='captured'||payment.id!==data.razorpay_payment_id)return reply({error:'Captured payment requires shop reconciliation.'},409);
                    if (payment.order_id !== order.gateway_id || payment.amount !== order.amount || payment.currency !== order.currency)
                        return reply({ error: 'Payment details did not match this order.' }, 409);
                    await db().prepare("UPDATE orders SET status='pending' WHERE id=? AND status='created'").bind(order.id).run();
                    return reply({ order: { ...publicOrder(order), status: 'pending' } }, 202);
                }
                order.status = 'paid';
                return reply({ order: publicOrder(order) });
            }
            if (!match[2] && req.method === 'GET') {
                if (order.gateway_id && ['created', 'pending'].includes(order.status) && ready(catalogue,business).enabled && ready(catalogue,business).mode===order.mode) {
                    const p = await razor('orders/' + encodeURIComponent(order.gateway_id) + '/payments');
                    for (const payment of p.items || [])
                        if (await confirm(order, payment)) {
                            order.status = 'paid';
                            break;
                        }
                }
                return reply({ order: publicOrder(order) });
            }
        }
        return reply({ error: 'Not found.' }, 404);
    }
    catch (e: any) {
        if (e instanceof InputError)
            return response({ error: e.message }, e.status, e.status === 429 ? { 'Retry-After': '60' } : {});
        console.error('Store request failed', { path, errorType: e?.name || 'Error' });
        return response({ error: path.startsWith('/api/admin/') ? 'Store management is temporarily unavailable. Please try again.' : 'Something went wrong. Your bag is saved. Please try again.' }, 500);
    }
}
