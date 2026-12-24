import { env } from 'cloudflare:workers';
import { pageResponse } from '../lib/page-shell';
import { hardenResponse } from '../lib/security';
import { productionHttpsRedirect } from '../lib/public-page-seo.mjs';
import { adminPage } from '../lib/admin-pages';
import { handle } from '../lib/store-api';
import { catalogueDownload, builtInCatalogueUrl } from '../lib/catalogue-docs.mjs';
import { GET as getProduct } from '../app/products/[slug]/route';
import { GET as getMedia } from '../app/media/[key]/route';
import { GET as getRobots } from '../app/robots.txt/route';
import { GET as getSitemap } from '../app/sitemap.xml/route';

const SECONDARY_PAGES = new Set([
  'catalogues',
  'about',
  'boq',
  'contact',
  'orders',
  'delivery',
  'returns',
  'privacy',
  'terms',
  'preview-info',
]);

async function routeRequest(req: Request, cfEnv: Record<string, any>): Promise<Response> {
  const httpsRedirect = productionHttpsRedirect(req);
  if (httpsRedirect) return httpsRedirect;
  const url = new URL(req.url);
  const path = url.pathname;

  if (path === '/') return pageResponse(req, 'home');
  if (path === '/robots.txt') return getRobots(req);
  if (path === '/sitemap.xml') return getSitemap(req);

  if (path === '/admin') return adminPage(req, 'dashboard');
  if (path === '/admin/login') return adminPage(req, 'login');
  if (path === '/admin/activate') return adminPage(req, 'activate');
  if (path === '/admin/bootstrap') return adminPage(req, 'bootstrap');

  if (path.startsWith('/api/')) return handle(req);
  if (path.startsWith('/products/')) return getProduct(req);
  if (path.startsWith('/media/')) return getMedia(req);

  if (path.startsWith('/catalogues/')) {
    if (builtInCatalogueUrl(path) && cfEnv?.ASSETS?.fetch) return cfEnv.ASSETS.fetch(req);
    const db = (env as any).DB;
    if (!db) return new Response('Catalogue storage is unavailable.', { status: 503 });
    return catalogueDownload(req, env, db, { admin: false });
  }

  const slug = path.slice(1);
  if (SECONDARY_PAGES.has(slug)) {
    return pageResponse(req, slug);
  }

  if (cfEnv?.ASSETS && typeof cfEnv.ASSETS.fetch === 'function') {
    const assetRes = await cfEnv.ASSETS.fetch(req);
    if (assetRes.status !== 404) return assetRes;
  }

  return new Response('Not found', { status: 404 });
}

export default {
  async fetch(req: Request, cfEnv: Record<string, any>) {
    (globalThis as any).__mmkCfEnv = cfEnv;
    const res = await routeRequest(req, cfEnv);
    return hardenResponse(req, res);
  },
};
