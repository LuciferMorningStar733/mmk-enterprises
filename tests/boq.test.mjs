import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {normalizeCart, cartAmount} from '../lib/payment-core.mjs';
const catalogue=JSON.parse(readFileSync(new URL('../catalogue.json',import.meta.url)));
const source=readFileSync(new URL('../public/store.js',import.meta.url),'utf8');
const context=vm.createContext({money:n=>'₹'+(n/100).toFixed(2)});
vm.runInContext(source.slice(source.indexOf('const BOQ_PRESETS='),source.indexOf('function renderBoq(){')),context);
const {makeBoqSelections,boqQuantity,boqLines,mergeBoqIntoBag,boqEnquiryText,BOQ_PRESETS}=vm.runInContext('({makeBoqSelections,boqQuantity,boqLines,mergeBoqIntoBag,boqEnquiryText,BOQ_PRESETS})',context);
const selections=makeBoqSelections(catalogue),lines=boqLines(selections,BOQ_PRESETS['2BHK']);
test('2BHK priced selections merge all four lines in one server-valid bag and preserve existing items',()=>{
 const unrelated=catalogue.find(p=>p.price>0&&p.stock>0&&!selections.some(row=>row.p.id===p.id));
 const existing=[{id:unrelated.id,variantId:unrelated.variants[0].id,quantity:1}];
 const before=structuredClone(existing),merged=mergeBoqIntoBag(existing,lines,catalogue);
 assert.equal(merged.length,5);assert.equal(normalizeCart(merged,catalogue).length,5);
 assert.equal(merged.reduce((n,row)=>n+row.quantity,0),30);
 assert.deepEqual(existing,before);
 assert.equal(cartAmount(normalizeCart(merged,catalogue)),lines.reduce((sum,row)=>sum+row.unit*row.quantity,0)+Math.round(unrelated.variants[0].price*100));
});
test('3BHK and office keep complete quote quantities and do not modify the bag',()=>{
 for(const key of ['3BHK','Office']){
  const rows=boqLines(selections,BOQ_PRESETS[key]),existing=[];
  assert.throws(()=>mergeBoqIntoBag(existing,rows,catalogue),/quantity|retail limit/);
  assert.equal(existing.length,0);
  const text=boqEnquiryText(rows);
  assert.match(text,new RegExp('× '+BOQ_PRESETS[key].switches));
  for(const row of rows)assert.ok(text.includes(row.label));
 }
});
test('existing bag quantity, pending/zero pricing, missing categories and stock shortage are not silently ignored',()=>{
 const exact=lines.find(row=>row.key==='switches');
 const existing=[{id:exact.p.id,variantId:exact.variantId,quantity:3}];
 assert.throws(()=>mergeBoqIntoBag(existing,lines,catalogue),/retail limit/);
 assert.equal(existing[0].quantity,3);
 const withoutBatten=catalogue.filter(p=>!['LED battens','LED bulbs','Lighting'].includes(p.category)),missing=boqLines(makeBoqSelections(withoutBatten),BOQ_PRESETS['2BHK']);
 assert.equal(missing.find(it=>it.key==='battens').p,null);assert.throws(()=>mergeBoqIntoBag([],missing,withoutBatten),/quotation/);assert.match(boqEnquiryText(missing),/Product selection requested × 6 — Price on request/);
 const pending=structuredClone(lines);pending[0].unit=null;assert.throws(()=>mergeBoqIntoBag([],pending,catalogue),/quotation/);
 const shortage=catalogue.map(p=>p.id===lines[0].p.id?{...p,stock:2}:p);assert.throws(()=>mergeBoqIntoBag([],lines,shortage),/quantity/);
});
test('quantity bounds enforce 0–500 and price totals use the selected variant',()=>{
 assert.equal(boqQuantity(-9),0);assert.equal(boqQuantity(900),500);assert.equal(boqQuantity(12.9),12);
 const row=boqLines([{key:'one',label:'One',p:{id:1,price:10,variants:[{id:'actual',price:20}]}}],{one:2})[0];
 assert.equal(row.unit,2000);assert.equal(row.variantId,'actual');
});
test('BOQ UI issues exactly one PUT via shared bag saver and binds PDF printing without inline script',async()=>{
 const calls=[],messages=[],dummy={hidden:true},nodes={};
 const env=vm.createContext({
  busy:false,cartReady:true,checkoutKey:'old',checkoutReview:{},cart:[],products:catalogue,currentProduct:null,
  $:s=>s==='#cartOverlay'?dummy:nodes[s]??null,$$:()=>[],
  api:async(path,opt)=>{calls.push([path,opt]);const {items}=JSON.parse(opt.body);return {items:normalizeCart(items,catalogue)}},
  updateCount:()=>{},renderCart:()=>{},toast:m=>messages.push(m)
 });
 vm.runInContext(source.slice(source.indexOf('async function saveCartItems('),source.indexOf('async function changeCart(')),env);
 const saver=vm.runInContext('saveCartItems',env);
 const rows=mergeBoqIntoBag([],lines,catalogue);
 await saver(rows,'complete');
 assert.equal(calls.length,1);assert.equal(calls[0][0],'/api/cart');assert.equal(calls[0][1].method,'PUT');assert.equal(JSON.parse(calls[0][1].body).items.length,4);
 assert.deepEqual(messages,['complete']);assert.equal(env.cart.length,4);assert.equal(env.checkoutKey,null);
 const ui=source.slice(source.indexOf('function renderBoq(){'),source.indexOf("document.addEventListener('click',e=>{const w="));
 assert.match(ui,/await saveCartItems\(merged,/);assert.doesNotMatch(ui,/changeCart\(/);assert.match(ui,/\$\('#boqPrint'\)\.onclick=.*window\.print\(\)/);assert.doesNotMatch(ui,/onclick="/);assert.match(ui,/Nothing has been uploaded/);
});
