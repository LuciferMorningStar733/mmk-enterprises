// Catalogue-backed pairings. G1 suitability: PDF p10; G3 suitability: PDF p11.
const SWITCHES=[
 {code:'GM 1001',family:'g1',name:'10AX one-way switch'},
 {code:'GM 1002',family:'g1',name:'10AX two-way switch'},
 {code:'GM 1003',family:'g1',name:'10AX bell push'},
 {code:'GM 1044',family:'g3',name:'16AX one-way switch'},
 {code:'GM 1045',family:'g3',name:'16AX two-way switch'}
];
export const FINISHES=[
 {key:'glass-green',name:'Glass Green',suffix:'GBFT',group:'platinum',color:'#b9d6cb',edge:'#719e91',shine:'#edf9f4'},
 {key:'ivory-gold',name:'Ivory Gold',suffix:'MRFT',group:'platinum',color:'#d7c99e',edge:'#93815a',shine:'#fff3d0'},
 {key:'sand-grey',name:'Sand Grey',suffix:'EDFT',group:'platinum',color:'#a9b0b7',edge:'#707c8c',shine:'#e6ecf4'},
 {key:'copper',name:'Copper',suffix:'MUFT',group:'silcol',color:'#b77c64',edge:'#704635',shine:'#f5c8b0'},
 {key:'golden-olive',name:'Golden Olive',suffix:'MTFT',group:'silcol',color:'#aaa46e',edge:'#716b42',shine:'#e9e0ae'},
 {key:'peacock-green',name:'Peacock Green',suffix:'GDFT',group:'silcol',color:'#42766a',edge:'#214c43',shine:'#8db8a8'},
 {key:'pearl',name:'Pearl',suffix:'AQFT',group:'silcol',color:'#e4e0d6',edge:'#a3a49c',shine:'#fffef0'},
 {key:'pearl-gold',name:'Pearl Gold',suffix:'MSFT',group:'silcol',color:'#cebb8c',edge:'#947f50',shine:'#f6e7c3'},
 {key:'pearl-green',name:'Pearl Green',suffix:'GEFT',group:'silcol',color:'#a9c3b6',edge:'#638575',shine:'#e3f3ec'},
 {key:'sage-green',name:'Sage Green',suffix:'GIFT',group:'silcol',color:'#91a38e',edge:'#536b53',shine:'#d5e2cc'},
 {key:'silver-hue',name:'Silver Hue',suffix:'MKFT',group:'silcol',color:'#aeb9c8',edge:'#6d7d95',shine:'#f0f4fc'},
 {key:'turquoise-blue',name:'Turquoise Blue',suffix:'LGFT',group:'silcol',color:'#57a1aa',edge:'#2a6c7a',shine:'#bde9f2'},
 {key:'aqua-blue',name:'Aqua Blue Double Colour',suffix:'LFFT',group:'soft',color:'#a5d0e1',edge:'#527f98',shine:'#e9f8ff',pattern:'duo'},
 {key:'burgundy',name:'Burgundy Double Colour',suffix:'REFT',group:'soft',color:'#84455e',edge:'#452a3b',shine:'#dca2ba',pattern:'duo'},
 {key:'french-wood',name:'French Wood',suffix:'WKFT',group:'soft',color:'#a37d61',edge:'#5f4231',shine:'#d9b18b',pattern:'wood'},
 {key:'sea-green',name:'Sea Green',suffix:'GFFT',group:'soft',color:'#83b2a0',edge:'#3d7763',shine:'#cceddd'}
];
const PLATE_CODES={g1:{platinum:'GM 1056',silcol:'GM 1057',soft:'GM 1058'},g3:{platinum:'GM 1066',silcol:'GM 1067',soft:'GM 1068'}};
export function createBuilderCatalogue(products){
 const active=products.filter(p=>!p.archived);
 const switches=SWITCHES.flatMap(spec=>{const product=active.find(p=>p.catalogueCode===spec.code);if(!product)return[];return(product.variants||[]).filter(v=>/graphite grey|snow white/i.test(v.label)).map(variant=>({sku:variant.id,product,variant,family:spec.family,name:spec.name,finish:/snow white/i.test(variant.label)?'Snow White':'Graphite Grey',white:/snow white/i.test(variant.label)}))});
 const plates=Object.entries(PLATE_CODES).flatMap(([family,codes])=>FINISHES.flatMap(finish=>{const product=active.find(p=>p.catalogueCode===codes[finish.group]);const variant=product?.variants?.find(v=>v.id.endsWith('XPL'+finish.suffix));return product&&variant?[{sku:variant.id,product,variant,family,finish}]:[]}));
 return {switches:switches.filter(s=>plates.some(p=>p.family===s.family)),plates};
}
export function initialBuilderState(catalogue,requested={}){
 const requestedPlate=catalogue.plates.find(p=>p.sku===requested.plateSku);
 const selectedSwitch=catalogue.switches.find(s=>s.sku===requested.switchSku)||catalogue.switches.find(s=>s.family===requestedPlate?.family)||catalogue.switches[0];
 if(!selectedSwitch)throw Error('No supported switch and plate combinations are currently listed.');
 const available=catalogue.plates.filter(p=>p.family===selectedSwitch.family);
 const plate=available.find(p=>p.sku===requested.plateSku)||available.find(p=>p.finish.key==='copper')||available[0];
 if(!plate)throw Error('Matching plates are not currently listed.');
 return {switchSku:selectedSwitch.sku,plateSku:plate.sku,lit:requested.lit!==false};
}
export function builderSelection(catalogue,state){
 const selectedSwitch=catalogue.switches.find(s=>s.sku===state.switchSku);
 const plate=catalogue.plates.find(p=>p.sku===state.plateSku);
 if(!selectedSwitch||!plate||selectedSwitch.family!==plate.family)throw Error('Choose a switch and its matching catalogue plate family.');
 const parts=[selectedSwitch,plate];const amount=parts.reduce((n,p)=>n+Math.round(p.variant.price*100),0);
 const available=parts.every(p=>!p.product.pricePending&&p.product.stock>0&&Number.isFinite(p.variant.price)&&p.variant.price>0);
 return {switch:selectedSwitch,plate,amount,available,priceLabel:parts.every(p=>p.product.priceType==='catalogue-mrp'&&!p.product.approvedForSale)?'Combined catalogue MRP':'Combined listed price',items:parts.map(p=>({id:p.product.id,variantId:p.variant.id,quantity:1}))};
}
export function chooseBuilderSwitch(catalogue,state,sku){
 const selected=catalogue.switches.find(s=>s.sku===sku);if(!selected)throw Error('This switch is no longer listed.');
 const old=builderSelection(catalogue,state);const plate=catalogue.plates.find(p=>p.family===selected.family&&p.finish.key===old.plate.finish.key)||catalogue.plates.find(p=>p.family===selected.family);
 if(!plate)throw Error('No matching plate family is currently listed.');
 return {...state,switchSku:sku,plateSku:plate.sku};
}
export function chooseBuilderPlate(catalogue,state,sku){
 const current=builderSelection(catalogue,state);const plate=catalogue.plates.find(p=>p.sku===sku);
 if(!plate||plate.family!==current.switch.family)throw Error('This plate belongs to a different catalogue switch family.');
 return {...state,plateSku:sku};
}
export function stepBuilderPlate(catalogue,state,direction){
 const current=builderSelection(catalogue,state),plates=catalogue.plates.filter(p=>p.family===current.switch.family),index=plates.findIndex(p=>p.sku===state.plateSku);
 return chooseBuilderPlate(catalogue,state,plates[(index+direction%plates.length+plates.length)%plates.length].sku);
}
export function mergePairIntoCart(cart,pair){
 if(!Array.isArray(pair)||pair.length!==2)throw Error('Select one switch and one plate.');
 const next=cart.map(row=>({...row}));
 for(const part of pair){if(!Number.isInteger(part.id)||typeof part.variantId!=='string')throw Error('Invalid combination.');const row=next.find(x=>x.id===part.id&&x.variantId===part.variantId);if(row)row.quantity++;else next.push({id:part.id,variantId:part.variantId,quantity:1})}
 return next;
}
