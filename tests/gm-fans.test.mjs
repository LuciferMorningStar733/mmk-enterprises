import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {BUILTIN_CATALOGUES} from '../lib/catalogue-docs.mjs';
import {normalizeCart,cartAmount} from '../lib/payment-core.mjs';
const models=JSON.parse(readFileSync(new URL('../data/gm-fans-2026/products.json',import.meta.url))),all=JSON.parse(readFileSync(new URL('../catalogue.json',import.meta.url)));

test('150 enriched ranges have unique identities, genuine local images, features and exact catalogue pointers',()=>{
 assert.equal(models.length,150);assert.equal(all.length,556);assert.equal(new Set(all.map(p=>p.id)).size,556);assert.equal(new Set(all.map(p=>p.slug)).size,556);
 for(const p of models){
  assert.ok(all.some(x=>x.id===p.id&&x.slug===p.slug));assert.equal(p.approvedForSale,false);assert.equal(p.stockConfirmed,false);assert.ok(p.sellingPoint.length>15);assert.ok(p.description.includes(p.catalogueCode));assert.ok(p.features.every(f=>p.description.toLowerCase().includes(f.toLowerCase())));assert.ok(p.longDescription.length>150);assert.equal(p.features.length,3);
  assert.ok(!/authorised dealer|kills.*virus|guaranteed savings|free installation/i.test(p.description+' '+p.longDescription+' '+p.features.join(' ')));
  for(const image of p.images)assert.ok(existsSync(new URL('../public'+image,import.meta.url)),p.name+' '+image);
  const doc=BUILTIN_CATALOGUES.find(d=>d.id===p.catalogueId);assert.ok(doc);assert.equal(doc.url,p.sourcePdf);assert.equal(doc.originalFirstPage+p.sourcePage-1,p.originalSourcePage);assert.ok(p.originalSourcePage<=doc.originalLastPage);
  if(p.pricePending){assert.equal(p.price,0);assert.throws(()=>normalizeCart([{id:p.id,variantId:p.variants[0].id,quantity:1}],all));}else{assert.ok(p.price>0);assert.equal(p.variants[0].price,p.price)}
 }
 assert.equal(models.filter(p=>p.pricePending&&!p.priceRange).length,5);
 assert.equal(models.find(p=>p.catalogueCode==='Premio Smart').price,21000);assert.equal(models.find(p=>p.catalogueCode==='Fantasy').price,7199);assert.equal(models.find(p=>p.catalogueCode==='Ferro').price,1990);
 assert.ok(!models.some(p=>/Teuer|Horus|Glimmer|Radian/i.test(p.catalogueCode)),'Coming-soon advertisements must not become orderable products');
});

test('seven downloadable sections preserve all 118 pages and fit the asset size limit',()=>{
 const integrity=JSON.parse(readFileSync(new URL('../data/gm-fans-2026/pdf-integrity.json',import.meta.url)));const docs=BUILTIN_CATALOGUES.filter(d=>d.collection==='gm-fans-2026');assert.equal(docs.length,7);let page=1;
 for(const doc of docs){assert.equal(doc.originalFirstPage,page);assert.ok(doc.originalLastPage>=page);const file=new URL('../public'+doc.url,import.meta.url);assert.ok(statSync(file).size<25*1024*1024);assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),integrity[doc.url].sha256);assert.equal(integrity[doc.url].pageCount,doc.originalLastPage-doc.originalFirstPage+1);page=doc.originalLastPage+1}
 assert.equal(page,119);
});

test('known single-reference models use server prices while variable-selection models need a quote',()=>{
 const p=models.find(p=>p.catalogueCode==='Euphony');const items=normalizeCart([{id:p.id,variantId:p.variants[0].id,quantity:2,price:1}],all);assert.equal(cartAmount(items),1100000);
 const varied=models.find(p=>p.catalogueCode==='Aero 360 Plus');assert.deepEqual(varied.priceRange,{min:6699,max:9099});assert.throws(()=>normalizeCart([{id:varied.id,variantId:varied.variants[0].id,quantity:1}],all),/price|confirm/i);
});
