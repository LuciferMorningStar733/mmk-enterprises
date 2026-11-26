import {pageResponse} from '../../lib/page-shell';
export const dynamic='force-dynamic';
export function GET(req:Request){return pageResponse(req,'catalogues')}
