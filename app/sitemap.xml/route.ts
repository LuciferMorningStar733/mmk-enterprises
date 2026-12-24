import { storeState } from '../../lib/store-api';

export const dynamic = 'force-dynamic';

const STATIC_PATHS = [
  '/',
  '/catalogues',
  '/boq',
  '/about',
  '/contact',
  '/delivery',
  '/returns',
  '/privacy',
  '/terms',
];

const escapeXml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  let productUrls: string[] = [];
  try {
    const { catalogue } = await storeState();
    productUrls = catalogue
      .filter((p: any) => p.slug && !p.draft && !p.archived)
      .map((p: any) => `/products/${encodeURIComponent(p.slug)}`);
  } catch {
    return new Response('Sitemap temporarily unavailable. Please try again.', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } });
  }

  const urls = [...STATIC_PATHS, ...productUrls];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((p) => `  <url><loc>${escapeXml(origin + p)}</loc></url>`),
    '</urlset>',
  ].join('\n');

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
