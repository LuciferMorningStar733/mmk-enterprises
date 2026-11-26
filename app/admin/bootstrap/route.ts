import {adminPage} from '../../../lib/admin-pages';
export const dynamic='force-dynamic';
export function GET(req:Request){return adminPage(req,'bootstrap')}
