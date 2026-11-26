import {pageResponse} from '../../../lib/page-shell';
import {storeState} from '../../../lib/store-api';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const slug=new URL(request.url).pathname.split('/')[2];
 try{
  const {catalogue}=await storeState();
  const product=catalogue.find(p=>p.slug===slug);
  return pageResponse(request,'product',product?200:404,product);
 }
 catch{return new Response('The store is temporarily unavailable. Please try again.',{status:503,headers:{'Cache-Control':'no-store','Retry-After':'30'}})}
}
