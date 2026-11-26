import {env} from 'cloudflare:workers';
import {catalogueDownload} from '../../../lib/catalogue-docs.mjs';
export const dynamic='force-dynamic';
export async function GET(req:Request){return catalogueDownload(req,env,(env as any).DB)}
