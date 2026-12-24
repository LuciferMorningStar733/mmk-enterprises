import {InputError} from './payment-core.mjs';
import {auditAdmin} from './admin-auth.mjs';
export const BUILTIN_CATALOGUE={id:'gmagic-oct-2026',title:'G-Magic · October 2026',brand:'GM Modular',url:'/catalogues/gmagic-oct-2026.pdf',published:true,revision:'base',builtIn:true,createdAt:0};
export const BUILTIN_CATALOGUES=[BUILTIN_CATALOGUE,...[
 ['signature','Signature fans & air care',1,17],['ceiling','Ceiling fans',18,44],['ventilation','Ventilation & exhaust',45,59],['pedestal-wall-table','Pedestal, wall & table fans',60,80],['personal-industrial','Personal & industrial fans',81,87],['appliances','Irons & water heaters',88,103],['reference','Specifications & previews',104,118]
].map(([part,section,first,last])=>({id:'gm-fans-aug-2026-'+part,title:'GM Fans & Appliances · '+section+' · August 2026',section,collection:'gm-fans-2026',brand:'GM Modular',url:'/catalogues/gm-fans-aug-2026-'+part+'.pdf',published:true,revision:'base',builtIn:true,createdAt:0,originalFirstPage:first,originalLastPage:last}))];
export const builtInCatalogueUrl=value=>BUILTIN_CATALOGUES.some(doc=>doc.url===value);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export async function catalogueDocuments(db){
 const rows=await db.prepare('SELECT * FROM catalogue_documents ORDER BY created_at DESC').all(),docs=new Map(BUILTIN_CATALOGUES.map(doc=>[doc.id,doc]));
 for(const row of rows.results)docs.set(row.id,{...(docs.get(row.id)||{}),id:row.id,title:row.title,brand:row.brand,url:row.r2_key?'/catalogues/'+row.r2_key:(docs.get(row.id)?.url||''),published:Boolean(row.published),revision:row.revision,builtIn:!row.r2_key&&BUILTIN_CATALOGUES.some(doc=>doc.id===row.id),createdAt:row.created_at});
 return [...docs.values()];
}
// Verified on the manufacturer's public catalogue directory, 2026-12-25:
// https://www.gmmodular.com/catalogues links to this exact FOUR FIVE May 2026 viewer.
// This is a reference to the official catalogue, not a claim that our missing
// original PDF is identical or has been recovered.
const FOUR_FIVE_VIEWER='https://online.fliphtml5.com/klky/FOURFIVE-Price-List-May-2026/';
const officialViewer=doc=>/^(gm|gm modular)$/i.test(String(doc.brand||'').trim())&&/^four[ -]?five$/i.test(String(doc.title||'').trim())?FOUR_FIVE_VIEWER:null;
function uploadedKey(doc){
 const key=doc.url.split('/').at(-1);
 return key&&key.endsWith('.pdf')&&uuid.test(key.slice(0,-4))?key:null;
}
const availabilityCache=new WeakMap();
async function catalogueAvailability(db,env,doc){
 if(doc.builtIn)return 'file';
 const key=uploadedKey(doc);if(!key)return 'unavailable';
 let cache=availabilityCache.get(db);if(!cache){cache=new Map();availabilityCache.set(db,cache)}
 const cached=cache.get(key);if(cached&&cached.expires>Date.now())return cached.exists?'file':officialViewer(doc)?'official-viewer':'unavailable';
 let exists=false;
 try{
  const bucket=env.BUCKET;
  if(bucket?.head){exists=Boolean(await bucket.head(key))}
  else if(bucket?.get){const object=await bucket.get(key);exists=Boolean(object);await object?.body?.cancel?.()}
 }catch{ return officialViewer(doc)?'official-viewer':'unavailable' }
 const status=exists?'file':officialViewer(doc)?'official-viewer':'unavailable';
 if(cache.size>=128)cache.clear();cache.set(key,{exists,expires:Date.now()+60000});
 return status;
}
export async function publicCatalogueDocuments(db,env){
 const docs=(await catalogueDocuments(db)).filter(doc=>doc.published);
 const checked=await Promise.all(docs.map(async doc=>({...doc,availability:await catalogueAvailability(db,env,doc)})));
 return checked.filter(doc=>doc.availability!=='unavailable').map(doc=>doc.availability==='official-viewer'?{...doc,title:doc.title+' · Manufacturer viewer'}:doc);
}
async function bytes(req,max){if(Number(req.headers.get('content-length')||0)>max)throw new InputError('Use a PDF of 15 MB or smaller.',413);const reader=req.body?.getReader();if(!reader)throw new InputError('Choose a PDF.');const chunks=[];let size=0;for(;;){const{done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw new InputError('Use a PDF of 15 MB or smaller.',413)}chunks.push(value)}const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length}return result}
export function validateCataloguePdf(data){
 // Downloads are attachments under a restrictive policy. This bounded format
 // screen rejects obvious active features; it is not an antivirus/PDF decoder.
 const head=new TextDecoder('latin1').decode(data.slice(0,16)),tail=new TextDecoder('latin1').decode(data.slice(-2048));
 if(data.length<50||!/^%PDF-(?:1\.[0-7]|2\.0)/.test(head)||!tail.includes('%%EOF'))throw new InputError('Choose a complete, unencrypted supplier PDF.');
 const raw=new TextDecoder('latin1').decode(data);if(/\/(?:JavaScript|JS|Launch|OpenAction|AA|EmbeddedFiles?|RichMedia|XFA|Encrypt)\b/.test(raw))throw new InputError('Use a plain supplier PDF without embedded files, encryption or automatic actions.');
 return data;
}
export async function catalogueDownload(req,env,db,{admin=false,id=null}={}){
 const path=new URL(req.url).pathname,key=path.split('/').at(-1)||'';
 const docs=await catalogueDocuments(db),doc=id?docs.find(doc=>doc.id===id):docs.find(doc=>doc.url==='/catalogues/'+key);
 if(!doc||!admin&&!doc.published)return new Response('Catalogue not found',{status:404});
 if(doc.builtIn){if(admin)return Response.redirect(new URL(doc.url,req.url),303);return new Response('Catalogue file unavailable. Return to /catalogues for other documents.',{status:404,headers:{'Cache-Control':'no-store'}})}
 const r2key=uploadedKey(doc);if(!r2key)return new Response('Catalogue not found',{status:404});
 let object;try{object=await env.BUCKET?.get(r2key)}catch{if(!admin&&officialViewer(doc))return new Response(null,{status:303,headers:{Location:officialViewer(doc),'Cache-Control':'no-store'}});return new Response('Catalogue storage temporarily unavailable. Please try again.',{status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}})}
 if(!object){if(!admin&&officialViewer(doc))return new Response(null,{status:303,headers:{Location:officialViewer(doc),'Cache-Control':'no-store'}});return new Response('This supplier catalogue is currently unavailable. Return to /catalogues for other documents.',{status:404,headers:{'Cache-Control':'no-store'}})}
 return new Response(object.body,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+(doc.title.replace(/[^a-zA-Z0-9 _-]/g,'').slice(0,80)||'catalogue')+'.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}});
}
export async function handleCatalogues(req,env,db,admin,allProducts,readBody,reply){
 const path=new URL(req.url).pathname;
 if(path==='/api/admin/catalogues'&&req.method==='GET'){const docs=await catalogueDocuments(db);return reply({catalogues:await Promise.all(docs.map(async doc=>({...doc,availability:await catalogueAvailability(db,env,doc)})))})}
 if(path==='/api/admin/catalogues/upload'&&req.method==='POST'){
  if(!env.BUCKET)throw new InputError('File storage is unavailable.',503);if(req.headers.get('content-type')?.split(';')[0]!=='application/pdf')throw new InputError('Upload a PDF.',415);
  const data=validateCataloguePdf(await bytes(req,15*1024*1024)),id=crypto.randomUUID(),key=id+'.pdf',now=Date.now(),revision=crypto.randomUUID();
  await env.BUCKET.put(key,data,{httpMetadata:{contentType:'application/pdf',cacheControl:'private, no-store'}});
  await db.prepare('INSERT INTO catalogue_documents(id,title,brand,r2_key,published,revision,created_at,updated_at) VALUES(?,?,?,?,0,?,?,?)').bind(id,'New supplier catalogue','',key,revision,now,now).run();
  await auditAdmin(db,admin,'Uploaded catalogue',id);return reply({catalogue:{id,title:'New supplier catalogue',brand:'',url:'/catalogues/'+key,published:false,revision,builtIn:false,createdAt:now}});
 }
 const download=path.match(/^\/api\/admin\/catalogues\/([a-z0-9-]+)\/download$/);if(download&&req.method==='GET')return catalogueDownload(req,env,db,{admin:true,id:download[1]});
 if(path==='/api/admin/catalogues'&&req.method==='POST'){
  const{data}=await readBody(req,4096),docs=await catalogueDocuments(db),current=docs.find(doc=>doc.id===data.id);if(!current)throw new InputError('Catalogue not found.',404);if(data.revision!==current.revision)throw new InputError('This catalogue changed. Refresh and try again.',409);
  if(typeof data.title!=='string'||data.title.trim().length<2||data.title.length>120||typeof data.brand!=='string'||data.brand.length>100)throw new InputError('Enter a catalogue title and check the brand.');
  const published=data.published===true;if(published&&await catalogueAvailability(db,env,{...current,title:data.title.trim(),brand:data.brand.trim()})==='unavailable')throw new InputError('The catalogue file is missing. Upload the supplier PDF before publishing.',409);if(!published&&current.published){const linked=allProducts.filter(p=>!p.draft&&!p.archived&&p.sourcePdf===current.url);if(linked.length)throw new InputError(linked.length+' listed products link to this catalogue. Update their catalogue links before hiding it.',409)}
  const revision=crypto.randomUUID(),now=Date.now();await db.prepare('INSERT INTO catalogue_documents(id,title,brand,r2_key,published,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,brand=excluded.brand,published=excluded.published,revision=excluded.revision,updated_at=excluded.updated_at WHERE catalogue_documents.revision=?').bind(current.id,data.title.trim(),data.brand.trim(),current.builtIn?null:current.url.split('/').at(-1),published?1:0,revision,current.createdAt||now,now,current.revision).run();
  const saved=await db.prepare('SELECT revision FROM catalogue_documents WHERE id=?').bind(current.id).first();if(saved?.revision!==revision)throw new InputError('This catalogue changed. Refresh and try again.',409);
  await auditAdmin(db,admin,published?'Published catalogue':'Saved catalogue draft',current.id);return reply({catalogue:{...current,title:data.title.trim(),brand:data.brand.trim(),published,revision}});
 }
 return null;
}
