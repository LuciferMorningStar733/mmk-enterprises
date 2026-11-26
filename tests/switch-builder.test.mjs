import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBuilderCatalogue,initialBuilderState,builderSelection,chooseBuilderSwitch,chooseBuilderPlate,stepBuilderPlate,mergePairIntoCart} from '../public/switch-builder-model.js';
import {normalizeCart,cartAmount} from '../lib/payment-core.mjs';
const products=JSON.parse(readFileSync(new URL('../catalogue.json',import.meta.url)));
const catalogue=createBuilderCatalogue(products);
test('every plate swipe keeps the chosen switch, switch finish and on/off state',()=>{
 assert.equal(catalogue.switches.length,10);assert.equal(catalogue.plates.length,32);
 for(const selectedSwitch of catalogue.switches){
  let state=initialBuilderState(catalogue,{switchSku:selectedSwitch.sku,lit:false});const original={...state};
  const all=catalogue.plates.filter(p=>p.family===selectedSwitch.family);
  for(const plate of all){state=chooseBuilderPlate(catalogue,state,plate.sku);const selected=builderSelection(catalogue,state);assert.equal(selected.switch.sku,selectedSwitch.sku);assert.equal(state.lit,false);assert.equal(selected.plate.sku,plate.sku);assert.equal(selected.plate.family,selectedSwitch.family)}
  assert.equal(all.length,16);
  let loop=original;for(let n=0;n<16;n++)loop=stepBuilderPlate(catalogue,loop,1);assert.deepEqual(loop,original);
  assert.deepEqual(stepBuilderPlate(catalogue,stepBuilderPlate(catalogue,original,-1),1),original);
 }
});
test('changing switch rating retains the plate finish and uses the matching G1/G3 family',()=>{
 const copper=catalogue.plates.find(p=>p.family==='g1'&&p.finish.key==='copper');
 let state=initialBuilderState(catalogue,{plateSku:copper.sku,lit:false});
 const larger=catalogue.switches.find(s=>s.family==='g3'&&s.white);
 state=chooseBuilderSwitch(catalogue,state,larger.sku);let selection=builderSelection(catalogue,state);
 assert.equal(selection.plate.family,'g3');assert.equal(selection.plate.finish.key,'copper');assert.equal(selection.switch.finish,'Snow White');assert.equal(state.lit,false);
 assert.throws(()=>chooseBuilderPlate(catalogue,state,copper.sku),/different/);
 assert.equal(builderSelection(catalogue,initialBuilderState(catalogue,{plateSku:selection.plate.sku})).switch.family,'g3');
 assert.throws(()=>chooseBuilderSwitch(catalogue,state,'not-a-real-sku'),/no longer listed/);
});
test('adding a combination merges both real SKU lines and preserves existing cart items',()=>{
 const state=initialBuilderState(catalogue);const selection=builderSelection(catalogue,state);
 assert.equal(selection.switch.product.catalogueCode,'GM 1001');assert.equal(selection.plate.product.catalogueCode,'GM 1057');assert.equal(selection.amount,3900);assert.equal(selection.priceLabel,'Combined catalogue MRP');
 const existing=[{id:0,variantId:products[0].variants[0].id,quantity:1},{...selection.items[0],quantity:2}];const original=structuredClone(existing);
 const merged=mergePairIntoCart(existing,selection.items);assert.deepEqual(existing,original);assert.equal(merged.length,3);assert.equal(merged.find(p=>p.id===selection.switch.product.id).quantity,3);
 const onlyPair=normalizeCart(mergePairIntoCart([],selection.items),products);assert.equal(cartAmount(onlyPair),3900);assert.equal(onlyPair.length,2);
 assert.throws(()=>mergePairIntoCart([],[]),/one switch and one plate/);
});
test('archived, missing and unpriced components are handled without inventing a combination',()=>{
 assert.throws(()=>initialBuilderState(createBuilderCatalogue([])),/No supported/);
 const invalid=initialBuilderState(catalogue,{switchSku:'bad',plateSku:'bad'});assert.ok(builderSelection(catalogue,invalid));
 const altered=structuredClone(products);const plate=altered.find(p=>p.catalogueCode==='GM 1057');plate.pricePending=true;
 plate.approvedForSale=true;const changed=createBuilderCatalogue(altered);assert.equal(builderSelection(changed,initialBuilderState(changed)).priceLabel,'Combined listed price');assert.equal(builderSelection(changed,initialBuilderState(changed)).available,false);
 const removed=products.map(p=>p.catalogueCode==='GM 1001'?{...p,archived:true}:p);assert.equal(createBuilderCatalogue(removed).switches.some(s=>s.product.catalogueCode==='GM 1001'),false);
});
