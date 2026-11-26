import {pageResponse} from '../../lib/page-shell';
export const dynamic='force-dynamic';
export function GET(request:Request){return pageResponse(request,new URL(request.url).pathname.slice(1))}
