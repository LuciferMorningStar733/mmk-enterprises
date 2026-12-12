'use strict';
(()=>{
 const $=s=>document.querySelector(s),E=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const form=$('#websiteAppearanceForm'),prompt=$('#aiPrompt'),fields=['heroTitle','heroAccent','heroDescription','themePreset','glowStrength','accentColor','surfaceTint','heroGradientFrom','heroGradientTo','ambientEffect'];
 const defaults={heroTitle:'Power your\neveryday.',heroAccent:'Beautifully.',heroDescription:'Fans, lighting, switches, and the little things that make a space feel complete. Thoughtfully connected. Beautifully considered.',themePreset:'dusk',glowStrength:'standard',accentColor:'',surfaceTint:'',heroGradientFrom:'',heroGradientTo:'',ambientEffect:'none'};
 const labels={heroTitle:'Welcome headline',heroAccent:'Highlighted phrase',heroDescription:'Welcome description',themePreset:'Colour palette',glowStrength:'Headline glow',accentColor:'Accent colour',surfaceTint:'Surface tint',heroGradientFrom:'Hero gradient start',heroGradientTo:'Hero gradient end',ambientEffect:'Ambient effect',about:'About the shop',name:'Product name',brand:'Brand',category:'Category',description:'Product description',price:'Price (₹)',stock:'Stock quantity'};
 let context=null,shop=null,items=[],baseline='',plan=null,busy=false,connected=false,requestEpoch=0;
 const isHex=v=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v.trim());
 const readAppearance=()=>Object.fromEntries(fields.map(key=>[key,form.elements.namedItem(key).value]));
 function applyPreviewStyles(values){
  const el=$('#editorShopPreview');if(!el)return;
  el.dataset.theme=values.themePreset||'dusk';
  el.dataset.glow=values.glowStrength||'standard';
  el.dataset.ambient=values.ambientEffect||'none';
  if(el.style){
   el.style.setProperty('--preview-accent',isHex(values.accentColor)?values.accentColor.trim():'');
   el.style.setProperty('--preview-from',isHex(values.heroGradientFrom)?values.heroGradientFrom.trim():'');
   el.style.setProperty('--preview-to',isHex(values.heroGradientTo)?values.heroGradientTo.trim():'');
   el.style.setProperty('--preview-surface',isHex(values.surfaceTint)?values.surfaceTint.trim():'');
  }
 }
 function preview(){const values=readAppearance();$('#previewHeroTitle').textContent=values.heroTitle;$('#previewHeroAccent').textContent=values.heroAccent;$('#previewHeroDescription').textContent=values.heroDescription;applyPreviewStyles(values)}
 function fill(){for(const key of fields)form.elements.namedItem(key).value=shop[key]??defaults[key];baseline=JSON.stringify(readAppearance());preview()}
 function dirty(){return !!context&&(busy||!!plan?.changes.length||context.auth.capabilities.settings&&JSON.stringify(readAppearance())!==baseline)}
 function setBusy(value){busy=value;$('#aiGenerate').disabled=value||!connected;$('#aiApply').disabled=value;$('#aiDiscard').disabled=value;$('#saveAppearance').disabled=value;for(const el of $('#aiEditorForm').elements)if(el.id!=='aiGenerate')el.disabled=value;for(const el of form.elements)el.disabled=value}
  function discard(){plan=null;$('#aiEmptyPreview').hidden=false;$('#aiPlanPreview').hidden=true;$('#aiChanges').replaceChildren();$('#aiPlanSummary').textContent='';$('#aiPlanNote').textContent='';if(shop)preview()}
 function productOptions(){const query=$('#aiProductSearch').value.trim().toLowerCase(),previous=$('#aiProduct').value;const matches=items.filter(p=>[p.name,p.brand,p.catalogueCode,...(p.variants||[]).map(v=>v.sku)].join(' ').toLowerCase().includes(query));const shown=matches.slice(0,50);$('#aiProduct').innerHTML='<option value="">Choose a product</option>'+shown.map(p=>`<option value="${p.id}">${E(p.name)}${p.catalogueCode?' · '+E(p.catalogueCode):''}</option>`).join('');if(shown.some(p=>String(p.id)===previous))$('#aiProduct').value=previous;$('#aiProductHint').textContent=matches.length>50?'Showing 50 matches. Type a name or model to narrow the list.':matches.length+' matching products.'}
 function targetChanged(){discard();$('#aiProductPicker').hidden=$('#aiTarget').value!=='product';document.querySelectorAll('[data-editor-example]').forEach(button=>button.hidden=$('#aiTarget').value==='product');prompt.placeholder=$('#aiTarget').value==='shop'?'For example: Use the midnight theme and a vivid glow.':'For example: Set this product’s quantity to 20.'}
 function renderDiffValue(value){const text=value||'(default)';const swatch=isHex(value)?`<span class="editor-swatch" style="background:${E(value.trim())}" aria-hidden="true"></span>`:'';return `${swatch}${E(text)}`}
 function showPlan(value){plan=value;$('#aiEmptyPreview').hidden=true;$('#aiPlanPreview').hidden=false;$('#aiPlanSummary').textContent=value.summary;$('#aiPlanNote').textContent=value.note;$('#aiPlanNote').hidden=!value.note;$('#aiChanges').innerHTML=value.changes.map(change=>`<article class="editor-change"><h4>${E(labels[change.field]||change.field)}</h4><div class="editor-diff"><div><span>Current</span><p>${renderDiffValue(change.before)}</p></div><div><span>Suggested</span><p>${renderDiffValue(change.after)}</p></div></div></article>`).join('');if(value.target==='shop'&&value.patch){const merged={...readAppearance(),...value.patch};$('#previewHeroTitle').textContent=merged.heroTitle;$('#previewHeroAccent').textContent=merged.heroAccent;$('#previewHeroDescription').textContent=merged.heroDescription;applyPreviewStyles(merged)}$('#aiApply').hidden=!value.changes.length;$('#aiPlanPreview').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'})}
 $('#aiTarget').addEventListener('change',targetChanged);$('#aiProductSearch').addEventListener('input',()=>{discard();productOptions()});$('#aiProduct').addEventListener('change',discard);prompt.addEventListener('input',discard);form.addEventListener('input',preview);
 document.querySelectorAll('[data-editor-example]').forEach(button=>button.addEventListener('click',()=>{if(busy)return;discard();prompt.value=button.dataset.editorExample;prompt.focus()}));
 $('#aiDiscard').addEventListener('click',()=>{discard();$('#aiEditorMessage').textContent='Preview discarded. Nothing was saved.'});
 $('#aiEditorForm').addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!context)return;if(!connected){$('#aiEditorMessage').textContent='AI is awaiting a secure provider connection.';return}if(!event.currentTarget.reportValidity())return;
  if(context.auth.capabilities.settings&&JSON.stringify(readAppearance())!==baseline){$('#aiEditorMessage').textContent='Save your manual website edits before preparing an AI preview.';return}
  const target=$('#aiTarget').value,id=Number($('#aiProduct').value);if(target==='product'&&!$('#aiProduct').value){$('#aiEditorMessage').textContent='Choose the exact product first.';$('#aiProduct').focus();return}
  discard();setBusy(true);$('#aiEditorMessage').textContent='Preparing a preview. Your shop is unchanged…';const epoch=++requestEpoch;
  try{const result=await context.api('/api/admin/website-editor/plan',{method:'POST',body:JSON.stringify({target,id,prompt:prompt.value}),timeout:30000});if(epoch!==requestEpoch)return;showPlan(result);$('#aiEditorMessage').textContent=result.changes.length?'Preview ready. Review every suggested value before applying.':'No changes proposed. See the editor’s note.'}
  catch(error){if(epoch===requestEpoch)$('#aiEditorMessage').textContent=error.message}finally{if(epoch===requestEpoch)setBusy(false)}
 });
 $('#aiApply').addEventListener('click',async()=>{
  if(busy||!plan?.changes.length)return;
  if(context.auth.capabilities.settings&&JSON.stringify(readAppearance())!==baseline){$('#aiEditorMessage').textContent='Your manual edits changed. Save them, discard this preview and ask again.';return}
  const selected=plan;setBusy(true);$('#aiEditorMessage').textContent='Applying your reviewed changes…';
  try{const path=selected.target==='shop'?'/api/admin/settings':'/api/admin/products',data={...selected.patch,revision:selected.revision,...(selected.target==='product'?{id:selected.id,inventoryVersion:selected.inventoryVersion}:{})};const result=await context.api(path,{method:'POST',body:JSON.stringify(data)});if(selected.target==='shop'){shop=result.business;fill();context.onSettingsSaved(result.business)}else{items=items.map(p=>p.id===result.product.id?result.product:p);productOptions();context.onProductSaved(result.product)}discard();prompt.value='';$('#aiConsent').checked=false;$('#aiEditorMessage').textContent='Changes saved to your shop.'}
  catch(error){if(error.status===409)discard();$('#aiEditorMessage').textContent=error.message}finally{setBusy(false)}
 });
 form.addEventListener('submit',async event=>{event.preventDefault();if(busy||!context||!form.reportValidity())return;setBusy(true);$('#appearanceMessage').textContent='Saving website changes…';try{const result=await context.api('/api/admin/settings',{method:'POST',body:JSON.stringify({...readAppearance(),revision:shop.revision})});shop=result.business;fill();discard();context.onSettingsSaved(shop);$('#appearanceMessage').textContent='Website changes saved. Open the showroom to see them.'}catch(error){$('#appearanceMessage').textContent=error.message}finally{setBusy(false)}});
 window.MMKWebsiteEditor={dirty,async init(value){context=value;shop=value.settings;items=value.products;discard();fill();productOptions();$('#aiTarget').querySelector('[value=shop]').hidden=!value.auth.capabilities.settings;$('#aiTarget').value=value.auth.capabilities.settings?'shop':'product';targetChanged();const epoch=++requestEpoch;try{const status=await value.api('/api/admin/website-editor');if(epoch!==requestEpoch)return;connected=status.enabled;$('#aiConnectionStatus').textContent=connected?'AI connected · review before applying':'AI connection pending';$('#aiSetupNotice').hidden=connected;$('#aiGenerate').disabled=!connected;$('#aiEditorMessage').textContent=connected?'Up to '+status.dailyLimit+' previews per store per day.':''}catch(error){connected=false;$('#aiConnectionStatus').textContent='AI temporarily unavailable';$('#aiSetupNotice').hidden=false;$('#aiEditorMessage').textContent=error.message}}};
 addEventListener('pagehide',()=>{requestEpoch++;context=null;items=[];shop=null;plan=null;prompt.value='';$('#aiConsent').checked=false;discard()});
})();
