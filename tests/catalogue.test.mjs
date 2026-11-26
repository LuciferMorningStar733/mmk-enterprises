import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {normalizeCart,cartAmount} from '../lib/payment-core.mjs';
const products=JSON.parse(readFileSync(new URL('../catalogue.json',import.meta.url)));
const rows=JSON.parse(readFileSync(new URL('../data/gmagic-source-rows.json',import.meta.url)));
const imported=products.filter(p=>p.sourcePdf==='/catalogues/gmagic-oct-2026.pdf');
test('all 560 source SKUs are represented once in 392 model groups with exact MRPs',()=>{
 assert.equal(rows.length,560);assert.equal(imported.length,392);assert.equal(products.length,556);
 const source=new Map(rows.map(r=>[r.newCode,r]));const seen=new Set();
 for(const p of imported){
  assert.equal(p.approvedForSale,false);assert.equal(p.stockConfirmed,false);
  assert.equal(p.priceType,'catalogue-mrp');assert.ok(p.category);assert.ok(p.range);
  assert.ok(existsSync(new URL('../public'+p.image,import.meta.url)));
  assert.ok(p.sourcePage>=8&&p.sourcePage<=31);
  for(const variant of p.variants){
   assert.equal(seen.has(variant.id),false,variant.id);seen.add(variant.id);
   const row=source.get(variant.id);assert.ok(row,variant.id);assert.equal(p.catalogueCode,row.code);
   if(row.price===null){assert.equal(p.pricePending,true);assert.equal(row.rawPrice,'112100');}
   else assert.equal(variant.price,row.price,variant.id);
   assert.equal(variant.description,row.description);
  }
 }
 assert.equal(seen.size,560);assert.equal(imported.filter(p=>p.pricePending).length,1);
 assert.equal(new Set(products.map(p=>p.id)).size,556);assert.equal(new Set(products.map(p=>p.slug)).size,556);
});
test('catalogue variants use their own server-owned price and reject unknown selections',()=>{
 const product=imported.find(p=>p.catalogueCode==='GM 3261');
 const items=normalizeCart([{id:product.id,variantId:product.variants[0].id,quantity:1,price:1},{id:product.id,variantId:product.variants[1].id,quantity:2,price:1}],products);
 assert.equal(cartAmount(items),360600);
 assert.throws(()=>normalizeCart([{id:product.id,variantId:'forged-sku',quantity:1}],products),/Variant/);
});
test('storefront paginates and finds models by category, collection and complete SKU',()=>{
 const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:'',hidden:false,checked:false});return nodes.get(id)};
 for(const id of ['#brandFilter','#rangeFilter','#categorySelect'])node(id).value='All';node('#sort').value='featured';
 const context=vm.createContext({products,icons:{},visibleCount:24,category:'All',$:node,E:v=>String(v??'').replace(/[&<>"']/g,''),money:n=>'₹'+n/100});
 const source=readFileSync(new URL('../public/store.js',import.meta.url),'utf8');
 vm.runInContext(source.slice(source.indexOf('Object.assign(icons'),source.indexOf('\nfunction gallery(')),context);
 vm.runInContext('renderProducts()',context);assert.equal((node('#productGrid').innerHTML.match(/<article /g)||[]).length,24);assert.equal(node('#loadMore').hidden,false);assert.match(node('#paginationStatus').textContent,/24 of 556/);
 vm.runInContext('renderProducts(true)',context);assert.equal((node('#productGrid').innerHTML.match(/<article /g)||[]).length,48);
 node('#search').value='10GM1001XSWABFT';vm.runInContext('renderProducts()',context);assert.equal(node('#resultCount').textContent,'1 products');assert.match(node('#productGrid').innerHTML,/gm-1001/);
 node('#search').value='';vm.runInContext("setCategory('Doorbells')",context);assert.equal(node('#resultCount').textContent,'43 products');
 vm.runInContext("setCategory('All')",context);node('#rangeFilter').value='G-Magic';vm.runInContext('renderProducts()',context);assert.equal(node('#resultCount').textContent,imported.filter(p=>p.range==='G-Magic').length+' products');
 node('#rangeFilter').value='All';node('#search').value='GM8059';vm.runInContext('renderProducts()',context);assert.match(node('#productGrid').innerHTML,/On request/);assert.doesNotMatch(node('#productGrid').innerHTML,/₹0/);
});
