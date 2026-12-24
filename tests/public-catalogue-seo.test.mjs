import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import ts from 'typescript';
import {catalogueDownload,publicCatalogueDocuments,BUILTIN_CATALOGUES} from '../lib/catalogue-docs.mjs';
import {productStructuredData,serializeJsonLd,productionHttpsRedirect} from '../lib/public-page-seo.mjs';

const product={name:'Verified fan',slug:'verified-fan',brand:'Example',price:799,stock:4,approvedForSale:true,stockConfirmed:true,pricePending:false};
function structured(p){return productStructuredData(p,'https://store.example/fan.png','Example description','https://store.example/products/verified-fan')}

test('product Offer metadata uses only confirmed approved price and stock; no bogus ₹0/InStock',()=>{
 const offer=structured(product).offers;assert.equal(offer.price,799);assert.equal(offer.availability,'https://schema.org/InStock');
 assert.equal(structured({...product,stock:0}).offers.availability,'https://schema.org/OutOfStock');
 for(const patch of [{price:0},{price:NaN},{price:Infinity},{pricePending:true},{approvedForSale:false},{stockConfirmed:false},{stock:NaN},{stock:-1},{stock:1.5},{archived:true},{draft:true},{variants:[{price:599},{price:799}]}]){
  assert.equal(structured({...product,...patch}).offers,undefined,JSON.stringify(patch));
 }
 assert.equal(structured({...product,variants:[{price:799},{price:799}]}).offers.price,799);
});

test('JSON-LD escapes script delimiters and preserves all original fields',()=>{
 const payload={...product,name:'</script><img src=x onerror=alert(1)> & $\u2028'};
 const ld=serializeJsonLd(structured(payload));assert.doesNotMatch(ld,/<\/script|<img|&|\u2028/i);
 assert.equal(JSON.parse(ld).name,payload.name);
});

async function compileFixture(filename,edit){
 const file=new URL('../'+filename,import.meta.url);
 const source=edit(readFileSync(file,'utf8'));
 mkdirSync(new URL('../outputs',import.meta.url),{recursive:true});
 const out=new URL('../outputs/seo-test-'+filename.replaceAll('/','-')+'.mjs',import.meta.url);
 writeFileSync(out,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
 return import(out.href);
}

test('actual product HTML cannot be escaped by metadata and pending ranges are formatted correctly',async()=>{
 const {pageResponse}=await compileFixture('lib/page-shell.ts',s=>
  s.replace("import html from '../app/store.html?raw';","const html="+JSON.stringify(readFileSync(new URL('../app/store.html',import.meta.url),'utf8'))+";")
   .replace("import {baseSecurityHeaders, isPrivateOrNoindexPath} from './security';","const baseSecurityHeaders={'Content-Security-Policy':\"default-src 'self'\"};const isPrivateOrNoindexPath=()=>false;")
   .replace("'./public-page-seo.mjs'",JSON.stringify(new URL('../lib/public-page-seo.mjs',import.meta.url).href)));
 const name="</script><img src=x onerror=alert(1)> $' $` $&";
 const p={...product,name,description:name,pricePending:true,priceRange:{min:799,max:999}};
 const html=await pageResponse(new Request('https://store.example/products/verified-fan'),'product',200,p).text();
 const data=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
 const found=data.find(d=>d['@type']==='Product');assert.ok(found);assert.equal(found.name,name);assert.equal(found.offers,undefined);
 assert.doesNotMatch(html,/<img src=x onerror=alert\(1\)>/);
 assert.match(html,/Reference MRP ₹799–₹999/);assert.doesNotMatch(html,/\[object Object\]/);
 assert.equal((html.match(/<!doctype html>/gi)||[]).length,1);
});

test('HTTPS redirect preserves production path and query, while local and preview HTTP still work',()=>{
 for(const host of ['mmkenterprises.in','www.mmkenterprises.in']){
  const r=productionHttpsRedirect(new Request('http://'+host+'/boq?utm_source=test'));
  assert.equal(r.status,308);assert.equal(r.headers.get('location'),'https://'+host+'/boq?utm_source=test');
 }
 for(const href of ['http://localhost:8888/boq','http://mmkenterprises.in.example.com/','https://mmkenterprises.in/'])
  assert.equal(productionHttpsRedirect(new Request(href)),null);
});

test('sitemap includes BOQ and retains dynamic product URLs; DB failure is retryable, not a truncated sitemap',async()=>{
 const {GET}=await compileFixture('app/sitemap.xml/route.ts',s=>s.replace("import { storeState } from '../../lib/store-api';","const storeState=async()=>{if(globalThis.mmkSitemapTestFailure)throw Error('test');return {catalogue:[{slug:'real-product'},{slug:'hidden-product',archived:true}]}};"));
 const r=await GET(new Request('https://store.example/sitemap.xml'));assert.equal(r.status,200);const xml=await r.text();
 assert.match(xml,/<loc>https:\/\/store.example\/boq<\/loc>/);assert.match(xml,/\/products\/real-product/);assert.doesNotMatch(xml,/hidden-product/);
 globalThis.mmkSitemapTestFailure=true;try{const failed=await GET(new Request('https://store.example/sitemap.xml'));assert.equal(failed.status,503);assert.equal(failed.headers.get('cache-control'),'no-store')}finally{delete globalThis.mmkSitemapTestFailure}
});

test('catalogue storage checks hide missing PDFs, retain real uploads and offer only the verified manufacturer fallback',async()=>{
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const row=(n,title,brand,published=1)=>({id:id(n),title,brand,r2_key:id(n)+'.pdf',published,revision:'a',created_at:0});
 const rows=[row(1,'FOUR FIVE','GM'),row(2,'Roma','Anchor'),row(3,'Missing other','GM'),row(4,'Draft','GM',0),row(5,'FOUR FIVE','Unrelated supplier')];
 const db={prepare:()=>({all:async()=>({results:rows})})};
 let heads=0;
 const env={BUCKET:{head:async key=>{heads++;return key===rows[1].r2_key?{size:80}:null},get:async key=>key===rows[1].r2_key?{body:new Uint8Array([37,80,68,70])}:null}};
 const first=await publicCatalogueDocuments(db,env);assert.equal(first.length,BUILTIN_CATALOGUES.length+2);
 assert.match(first.find(d=>d.id===id(1)).title,/Manufacturer viewer/);assert.equal(first.find(d=>d.id===id(2)).title,'Roma');
 assert.equal(first.some(d=>[id(3),id(4),id(5)].includes(d.id)),false);
 await publicCatalogueDocuments(db,env);assert.equal(heads,4,'availability checks cached, drafts not queried');
 const req=n=>new Request('https://store.example/catalogues/'+id(n)+'.pdf');
 const fallback=await catalogueDownload(req(1),env,db);assert.equal(fallback.status,303);assert.equal(fallback.headers.get('location'),'https://online.fliphtml5.com/klky/FOURFIVE-Price-List-May-2026/');
 const real=await catalogueDownload(req(2),env,db);assert.equal(real.status,200);assert.equal(real.headers.get('content-type'),'application/pdf');
 for(const n of [3,4,5])assert.equal((await catalogueDownload(req(n),env,db)).status,404);
 assert.equal((await catalogueDownload(req(1),env,db,{admin:true,id:id(1)})).status,404,'do not label fallback as recovered PDF in admin');
});
