import {createBuilderCatalogue,initialBuilderState,builderSelection,chooseBuilderSwitch,chooseBuilderPlate,stepBuilderPlate} from './switch-builder-model.js';
export {mergePairIntoCart} from './switch-builder-model.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=paise=>'₹'+(paise/100).toLocaleString('en-IN',{maximumFractionDigits:2});
export function mountSwitchBuilder(root,products,{onAddPair,onEnquire}){
 const catalogue=createBuilderCatalogue(products);let saved={};
 try{saved=JSON.parse(localStorage.getItem('mmk-switch-builder')||'{}')||{}}catch{}
 const params=new URLSearchParams(location.search);const requested={...saved,...(params.get('switch')?{switchSku:params.get('switch')}:{}) ,...(params.get('plate')?{plateSku:params.get('plate')}:{})};if(params.get('plate')&&!params.get('switch'))delete requested.switchSku;let state=initialBuilderState(catalogue,requested);
 const q=s=>root.querySelector(s);let renderedFamily=null,previousSwitch=null,previousPlate=null,pointer=null,dragged=false,railTimer,userScrolling=false,adding=false;
 const reduced=()=>document.body.classList.contains('reduce-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches;
 const models=[...new Map(catalogue.switches.map(s=>[s.product.id,s])).values()];
 q('#builderSwitch').innerHTML=['g1','g3'].map(family=>`<optgroup label="${family==='g1'?'10AX switches · G1 plates':'16AX switches · G3 plates'}">${models.filter(s=>s.family===family).map(s=>`<option value="${s.product.id}">${escape(s.name)} · ${escape(s.product.catalogueCode)}</option>`).join('')}</optgroup>`).join('');
 function save(){try{localStorage.setItem('mmk-switch-builder',JSON.stringify(state))}catch{}}
 function plates(){return catalogue.plates.filter(p=>p.family===builderSelection(catalogue,state).switch.family)}
 function scrollToSelected(behavior='smooth'){
  const rail=q('#plateRail'),tile=rail.querySelector(`[data-plate-sku="${state.plateSku}"]`);if(!tile)return;
  userScrolling=false;rail.scrollTo({left:rail.scrollLeft+tile.getBoundingClientRect().left-rail.getBoundingClientRect().left-(rail.clientWidth-tile.offsetWidth)/2,behavior:reduced()?'auto':behavior});
 }
 function renderRail(){
  q('#plateRail').innerHTML=plates().map(p=>`<button class="plate-tile" data-plate-sku="${p.sku}" aria-label="${escape(p.finish.name)} plate, ${escape(p.product.catalogueCode)}" aria-pressed="false" tabindex="-1" style="--plate-color:${p.finish.color};--plate-edge:${p.finish.edge};--plate-shine:${p.finish.shine}" data-pattern="${p.finish.pattern||'solid'}"><span class="plate-mini" aria-hidden="true"><i></i></span><span>${escape(p.finish.name)}</span><small>${money(Math.round(p.variant.price*100))} MRP</small></button>`).join('');
 }
 function paint({announce=true,center=false}={}){
  const selection=builderSelection(catalogue,state),s=selection.switch,p=selection.plate,frame=q('#assemblyFrame'),assembly=q('#builderAssembly');
  if(renderedFamily!==s.family){renderedFamily=s.family;renderRail();center=true}
  if(previousPlate!==p.sku){
   for(const [name,value]of Object.entries({color:p.finish.color,edge:p.finish.edge,shine:p.finish.shine}))frame.style.setProperty('--plate-'+name,value);
   frame.dataset.pattern=p.finish.pattern||'solid';frame.dataset.plateSku=p.sku;
   frame.classList.remove('plate-arrives');void frame.offsetWidth;frame.classList.add('plate-arrives');
  }
  assembly.dataset.family=s.family;assembly.dataset.lit=String(state.lit);q('#builderView').dataset.lit=String(state.lit);
  // The module is never replaced or animated when only the plate changes.
  if(previousSwitch!==s.sku){q('#assemblyModule').dataset.finish=s.white?'white':'graphite';q('#assemblyModule').dataset.switchSku=s.sku;q('#builderSwitch').value=String(s.product.id);q('#builderModuleCode').textContent=s.product.catalogueCode;q('#builderSwitchSymbol').textContent=s.product.catalogueCode==='GM 1003'?'BELL':'I';}
  q('#builderRocker').setAttribute('aria-pressed',String(state.lit));q('#builderRocker').setAttribute('aria-label','Toggle illustrative '+s.name+' light');
  q('#builderLight').textContent=state.lit?'Light on':'Light off';q('#builderLight').setAttribute('aria-pressed',String(state.lit));
  q('#builderSwitchName').textContent=s.name+' · '+s.finish;
  q('#builderSwitchCode').textContent=s.sku;q('#builderPlateName').textContent=p.finish.name;q('#builderPlateCode').textContent=p.product.catalogueCode+' · '+p.sku;
  q('#builderFamily').textContent=s.family.toUpperCase()+' plates · '+(s.family==='g1'?'10AX':'16AX')+' switch family';
  const sameModel=catalogue.switches.filter(option=>option.product.id===s.product.id);
  if(q('#builderFinish').dataset.model!==String(s.product.id)){q('#builderFinish').dataset.model=String(s.product.id);q('#builderFinish').innerHTML=sameModel.map(option=>`<button class="switch-finish" data-switch-sku="${option.sku}" aria-pressed="${option.sku===s.sku}"><span class="switch-finish-dot ${option.white?'white':'graphite'}" aria-hidden="true"></span>${escape(option.finish)}</button>`).join('');}else for(const button of q('#builderFinish').querySelectorAll('[data-switch-sku]'))button.setAttribute('aria-pressed',String(button.dataset.switchSku===s.sku));
  for(const tile of q('#plateRail').querySelectorAll('[data-plate-sku]')){const selected=tile.dataset.plateSku===p.sku;tile.setAttribute('aria-pressed',String(selected));tile.tabIndex=selected?0:-1;}
  const list=plates(),index=list.findIndex(plate=>plate.sku===p.sku);q('#builderPlatePosition').textContent=String(index+1).padStart(2,'0')+' / '+list.length+' finishes';
  q('#builderPriceLabel').textContent=selection.priceLabel;q('#builderAmount').textContent=selection.available?money(selection.amount):'Confirm availability';q('#builderParts').textContent=money(Math.round(s.variant.price*100))+' switch + '+money(Math.round(p.variant.price*100))+' plate';
  q('#builderAdd').disabled=!selection.available||adding;
  q('#builderSwitchLink').href='/products/'+s.product.slug;q('#builderPlateLink').href='/products/'+p.product.slug;
  q('#builderSource').href='/catalogues/gmagic-oct-2026.pdf#page='+(s.family==='g1'?10:11);
  if(announce)q('#builderStatus').textContent=p.finish.name+' plate selected. '+s.name+', '+s.finish+', stays selected.';
  previousSwitch=s.sku;previousPlate=p.sku;save();if(center)requestAnimationFrame(()=>scrollToSelected());
 }
 function changePlate(sku,center=true){try{state=chooseBuilderPlate(catalogue,state,sku);paint({center})}catch(error){q('#builderStatus').textContent=error.message}}
 function step(direction){state=stepBuilderPlate(catalogue,state,direction);paint({center:true})}
 q('#builderSwitch').addEventListener('change',event=>{
  const current=builderSelection(catalogue,state).switch;const options=catalogue.switches.filter(s=>String(s.product.id)===event.target.value);const next=options.find(s=>s.finish===current.finish)||options[0];
  if(next){state=chooseBuilderSwitch(catalogue,state,next.sku);paint({center:true})}
 });
 q('#builderFinish').addEventListener('click',event=>{const button=event.target.closest('[data-switch-sku]');if(button){state=chooseBuilderSwitch(catalogue,state,button.dataset.switchSku);paint()}});
 const toggleLight=()=>{state={...state,lit:!state.lit};paint({announce:false});q('#builderStatus').textContent='Illustrative light '+(state.lit?'on':'off')+'. Your switch and plate choices are unchanged.'};
 q('#builderRocker').addEventListener('click',event=>{if(dragged){event.preventDefault();return}toggleLight()});q('#builderLight').addEventListener('click',toggleLight);
 q('#platePrevious').addEventListener('click',()=>step(-1));q('#plateNext').addEventListener('click',()=>step(1));
 q('#plateRail').addEventListener('click',event=>{const button=event.target.closest('[data-plate-sku]');if(button)changePlate(button.dataset.plateSku)});
 q('#plateRail').addEventListener('pointerdown',()=>userScrolling=true,{passive:true});q('#plateRail').addEventListener('wheel',()=>userScrolling=true,{passive:true});
 q('#plateRail').addEventListener('scroll',()=>{clearTimeout(railTimer);railTimer=setTimeout(()=>{if(!userScrolling)return;const rail=q('#plateRail'),center=rail.getBoundingClientRect().left+rail.clientWidth/2;const tiles=[...rail.querySelectorAll('[data-plate-sku]')];const nearest=tiles.reduce((best,tile)=>Math.abs(tile.getBoundingClientRect().left+tile.offsetWidth/2-center)<Math.abs(best.getBoundingClientRect().left+best.offsetWidth/2-center)?tile:best,tiles[0]);if(nearest)changePlate(nearest.dataset.plateSku,false)},160)},{passive:true});
 function arrowKeys(event){if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const list=plates();if(event.key==='Home')changePlate(list[0].sku);else if(event.key==='End')changePlate(list.at(-1).sku);else step(event.key==='ArrowLeft'?-1:1);if(event.currentTarget===q('#plateRail'))q(`[data-plate-sku="${state.plateSku}"]`)?.focus({preventScroll:true});}
 q('#plateRail').addEventListener('keydown',arrowKeys);q('#builderView').addEventListener('keydown',event=>{if(event.target===event.currentTarget)arrowKeys(event)});
 const view=q('#builderView');
 view.addEventListener('pointerdown',event=>{dragged=false;pointer={id:event.pointerId,x:event.clientX,y:event.clientY,active:false,cancel:false}});
 view.addEventListener('pointermove',event=>{if(!pointer||pointer.id!==event.pointerId)return;const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;if(!pointer.active&&Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>10){pointer.cancel=true;return}if(!pointer.cancel&&!pointer.active&&Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.2){pointer.active=true;view.setPointerCapture(event.pointerId)}});
 view.addEventListener('pointerup',event=>{if(!pointer||pointer.id!==event.pointerId)return;const dx=event.clientX-pointer.x;if(pointer.active&&!pointer.cancel&&Math.abs(dx)>35){dragged=true;step(dx<0?1:-1);setTimeout(()=>dragged=false,0)}pointer=null});view.addEventListener('pointercancel',()=>pointer=null);
 q('#builderAdd').addEventListener('click',async()=>{if(adding)return;const selected=builderSelection(catalogue,state);adding=true;q('#builderAdd').disabled=true;q('#builderStatus').textContent='Adding both selected parts…';try{await onAddPair(selected.items);q('#builderStatus').textContent='Selected switch and plate added to your bag.'}catch(error){q('#builderStatus').textContent=error.message}finally{adding=false;q('#builderAdd').disabled=!builderSelection(catalogue,state).available}});
 q('#builderEnquire').addEventListener('click',()=>{const selected=builderSelection(catalogue,state);onEnquire('Please confirm this switch and plate combination.\nSwitch: '+selected.switch.product.catalogueCode+' — '+selected.switch.name+' — '+selected.switch.finish+'\nSwitch SKU: '+selected.switch.sku+'\nPlate: '+selected.plate.product.catalogueCode+' — '+selected.plate.finish.name+'\nPlate SKU: '+selected.plate.sku+'\n'+selected.priceLabel+': '+money(selected.amount)+'\nPlease confirm the physical fit, actual finish, stock and MMK selling price.');});
 paint({announce:false,center:true});
 root.dataset.ready='true';
 window.addEventListener('pagehide',()=>clearTimeout(railTimer),{once:true});
}
