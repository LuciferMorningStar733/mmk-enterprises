'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=rupees=>'₹'+Number(rupees||0).toLocaleString('en-IN',{minimumFractionDigits:Number(rupees)%1?2:0,maximumFractionDigits:2});
let auth=null,products=[],documents=[],settings=null,payments={enabled:false,mode:'disabled'},accounts=[],currentSection='overview',pageSize=40,editor=null,photos=[],variants=[],specs=[],baseline='',uploading=false,saving=false,slugEdited=false,settingsBaseline='',orderEpoch=0,leaving=false,lastActivity=Date.now(),toastTimer;
const labels={overview:'Your store, at a glance.',products:'A considered collection.',catalogues:'Supplier catalogues.',orders:'Your orders.',leads:'Customer leads.',quotes:'Custom quotations.',editor:'Your website, your words.',settings:'Your shop details.',team:'Team & security.',account:'Your account.',help:'The everyday quick guide.'};
function toast(text){$('#managerToast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#managerToast').textContent='',5000)}
function expire(){leaving=true;$('#ordersList').replaceChildren();$('#leadsList')?.replaceChildren();$('#quotesList')?.replaceChildren();$('#actionDialog').replaceChildren();$$('input[type=password]').forEach(el=>el.value='');location.replace('/admin/login?expired=1')}
async function api(path,{method='GET',body,headers={},timeout=20000}={}){let response;try{response=await fetch(path,{method,body,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',...(auth?.csrfToken?{'X-MMK-CSRF':auth.csrfToken}:{}),...headers},signal:AbortSignal.timeout(timeout)})}catch(error){throw Error(error.name==='TimeoutError'?'Connection took too long. Retry to check the current saved state.':'Connection interrupted. Please try again.')}let result;try{result=await response.json()}catch{throw Error('The store is temporarily unavailable. Try again.')}if(leaving)throw Error('This page has closed.');if(response.status===401){expire();throw Error('Your session ended.')}if(!response.ok){const error=Error(result.error||'Please try again.');error.status=response.status;throw error}return result}
const post=(path,value)=>api(path,{method:'POST',body:JSON.stringify(value)});
const isListed=p=>!p.draft&&!p.archived;
const state=p=>p.archived?'hidden':p.draft?'draft':'listed';
const badge=p=>`<span class="badge ${state(p)==='listed'?'':state(p)}">${state(p)==='listed'?'Listed':state(p)==='draft'?'Draft':'Hidden'}</span>`;
const thumbnail=p=>p.image?`<img class="thumb" src="${E(p.image)}" alt="" loading="lazy" width="46" height="46">`:'<span class="thumb thumb-placeholder" aria-hidden="true">MK</span>';
function sessionDirty(){if(currentSection==='editor')return window.MMKWebsiteEditor?.dirty()||false;if(currentSection==='quotes'&&quoteBaseline)return JSON.stringify(collectQuotePayload())!==quoteBaseline;return currentSection==='settings'&&settingsBaseline&&JSON.stringify(readSettings())!==settingsBaseline}
function productDirty(){return $('#productDialog').open&&baseline&&JSON.stringify(collectProduct(editor?.draft===true))!==baseline}
function dialogClose(){const dialog=$('#actionDialog');if(dialog.dataset.busy==='true')return;dialog.close('cancel')}
$('#actionDialog').addEventListener('cancel',event=>{if($('#actionDialog').dataset.busy==='true')event.preventDefault();else $('#actionDialog').returnValue='cancel'});
function confirmAction(title,text,button='Continue'){const dialog=$('#actionDialog');return new Promise(resolve=>{dialog.innerHTML=`<button class="close-button" data-close-action aria-label="Cancel">×</button><h2 id="actionTitle">${E(title)}</h2><p>${E(text)}</p><form method="dialog"><div class="button-row"><button class="secondary" value="cancel">Keep it as it is</button><button class="primary" value="confirm">${E(button)}</button></div></form>`;dialog.addEventListener('close',()=>{const accepted=dialog.returnValue==='confirm';dialog.replaceChildren();resolve(accepted)},{once:true});dialog.returnValue='';dialog.showModal()})}
function formAction(title,html,button,handler){const dialog=$('#actionDialog');return new Promise(resolve=>{let result=null;dialog.innerHTML=`<button class="close-button" data-close-action aria-label="Close dialog">×</button><h2 id="actionTitle">${E(title)}</h2><form id="actionForm">${html}<p class="form-message" role="status"></p><div class="button-row"><button type="button" class="secondary" data-close-action>Cancel</button><button class="primary" type="submit">${E(button)}</button></div></form>`;const form=$('#actionForm');form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity())return;const submit=form.querySelector('[type=submit]');submit.disabled=true;dialog.dataset.busy='true';form.querySelector('.form-message').textContent='Saving…';try{result=await handler(new FormData(form));dialog.dataset.busy='false';dialog.close('saved')}catch(error){form.querySelector('.form-message').textContent=error.message}finally{submit.disabled=false;dialog.dataset.busy='false'}};dialog.addEventListener('close',()=>{dialog.replaceChildren();resolve(result)},{once:true});dialog.returnValue='';dialog.showModal();form.querySelector('input,select,textarea')?.focus()})}
function showSetup(result){const dialog=$('#actionDialog');dialog.innerHTML='<button class="close-button" data-close-action aria-label="Close setup link">×</button><p class="overline">ONE-TIME ACCOUNT SETUP</p><h2 id="actionTitle">Ready for the right hands.</h2><p>Share this link directly with the intended manager. They choose their own password. The link works once and expires in 24 hours.</p><label>Private setup link<input id="setupLink" class="setup-link" readonly aria-label="Private one-time setup link"></label><div class="button-row"><button id="copySetup" class="primary">Copy setup link</button><button class="secondary" data-close-action>Done</button></div><p class="form-message" id="setupMessage" role="status"></p><p class="small-copy">The link is shown only here. If it is lost, choose Reset access for this account to create a fresh one.</p>';$('#setupLink').value=new URL(result.setupPath,location.origin).href;dialog.addEventListener('close',()=>dialog.replaceChildren(),{once:true});dialog.returnValue='';dialog.showModal();$('#copySetup').onclick=async()=>{try{await navigator.clipboard.writeText($('#setupLink').value);$('#setupMessage').textContent='Setup link copied. Share it privately with the manager.'}catch{$('#setupLink').select();$('#setupMessage').textContent='Select and copy the link above.'}}}
async function showSection(name,{initial=false}={}){if(!labels[name])name='overview';if(['orders','quotes','leads','settings','team'].includes(name)){const cap=(name==='quotes'||name==='leads')?'orders':name;if(!auth?.capabilities[cap]){toast('Your account does not have access to that section.');return}}if(!initial&&name!==currentSection&&sessionDirty()&&!await confirmAction('Leave without saving?','You have unsaved changes (or an unsaved quote).','Discard changes'))return;if(name!==currentSection){orderEpoch++;$('#ordersList').replaceChildren()}currentSection=name;for(const panel of $$('[data-panel]'))panel.hidden=panel.dataset.panel!==name;for(const button of $$('#sidebar [data-section]')){if(button.dataset.section===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')}$('#sectionTitle').textContent=labels[name];$('#sidebar').classList.remove('open');$('#sidebarToggle').setAttribute('aria-expanded','false');history.replaceState(null,'','#'+name);if(!initial)$('#workspace').focus({preventScroll:true});if(name==='orders')loadOrders();if(name==='leads')loadLeads();if(name==='quotes')loadQuotes();if(name==='team')loadTeam();if(name==='account'){$('#accountHeading').textContent=auth.user.name;$('#accountDescription').textContent=auth.user.role==='catalogue'?'Catalogue editor · products and supplier PDFs':auth.user.role==='manager'?'Store manager · products, catalogues, settings and orders':'Owner · team, recovery and store management';$('#passwordForm').hidden=auth.user.mode!=='password';$('#ownerAccountNote').hidden=auth.user.mode!=='owner'}}
function renderOverview(){const listed=products.filter(isListed).length,drafts=products.filter(p=>p.draft&&!p.archived).length,checked=products.filter(p=>isListed(p)&&p.approvedForSale&&p.stockConfirmed).length;$('#navProductCount').textContent=products.length;$('#statsGrid').innerHTML=[[listed,'Listed products','Visible in the shop'],[drafts,'Product drafts','Ready when you are'],[documents.filter(d=>d.published).length,'Published catalogues','Supplier PDFs'],[checked,'Prices & stock checked','Reviewed for sale']].map(([value,title,note])=>`<div class="stat-card"><span>${title}</span><b>${value}</b><small>${note}</small></div>`).join('');$('#recentProducts').innerHTML=[...products.filter(p=>p.draft&&!p.archived),...products.filter(p=>!p.draft&&!p.archived)].slice(0,5).map(p=>`<button class="recent-row" data-edit="${p.id}">${thumbnail(p)}<span><strong>${E(p.name)}</strong><small>${E(p.brand||'Brand to add')} · ${money(p.price)}</small></span>${badge(p)}</button>`).join('')||'<p>No products yet. Start your first listing above.</p>';$('#launchNotice').textContent=payments.enabled?(payments.mode==='test'?'Razorpay test mode is configured. Test orders are not fulfilment orders.':'Payment processing is configured. Check verified payment status before fulfilment.'):'Online payments are off. Customers can build a bag and prepare an enquiry. Publishing a product does not turn on payments.';$('#paymentStatus').textContent=payments.enabled?payments.mode==='test'?'Test payments':'Payments configured':'Payments off'}
function renderOptions(){const brandList=[...new Set(products.map(p=>p.brand).filter(Boolean))].sort(),categories=[...new Set(products.map(p=>p.category).filter(Boolean))].sort();$('#brandOptions').innerHTML=brandList.map(s=>`<option value="${E(s)}"></option>`).join('');$('#categoryOptions').innerHTML=categories.map(s=>`<option value="${E(s)}"></option>`).join('');const selected=$('#productCategoryFilter').value;$('#productCategoryFilter').innerHTML='<option value="all">All categories</option>'+categories.map(s=>`<option value="${E(s)}">${E(s)}</option>`).join('');if(categories.includes(selected))$('#productCategoryFilter').value=selected;$('#pCatalogue').innerHTML='<option value="">No catalogue reference</option>'+documents.map(d=>`<option value="${E(d.id)}">${E(d.title)}${d.published?'':' · draft PDF'}</option>`).join('')}
function renderProducts(append=false){if(!append)pageSize=40;else pageSize+=40;const term=$('#productSearch').value.trim().toLowerCase(),status=$('#productStatusFilter').value,category=$('#productCategoryFilter').value,sortBy=$('#productSortFilter')?.value||'relevant';const filtered=products.filter(p=>(category==='all'||p.category===category)&&(status==='all'&&!p.archived||status==='needs-check'&&(!p.approvedForSale||!p.stockConfirmed)||state(p)===status)&&(!term||[p.name,p.brand,p.category,p.catalogueCode,...(p.variants||[]).map(v=>v.sku+' '+v.id+' '+v.label)].join(' ').toLowerCase().includes(term)));filtered.sort((a,b)=>{if(sortBy==='newest')return(Number(b.record_updated_at)||b.id||0)-(Number(a.record_updated_at)||a.id||0);if(sortBy==='price-asc')return(Number(a.price)||0)-(Number(b.price)||0);if(sortBy==='price-desc')return(Number(b.price)||0)-(Number(a.price)||0);const score=p=>(p.persisted?20:0)+(p.stock>0?10:0)+(p.price>0?5:0)+(term&&p.name?.toLowerCase().includes(term)?15:0);return score(b)-score(a)});$('#productResultCount').textContent=filtered.length+' products';$('#productRows').innerHTML=filtered.slice(0,pageSize).map(p=>`<tr><td><div class="table-product">${thumbnail(p)}<span><b>${E(p.name)}</b><small>${E(p.brand||'Brand to add')}${p.catalogueCode?' · '+E(p.catalogueCode):''}</small></span></div></td><td><div class="inline-quick-cell"><input class="quick-num" type="number" min="0" step="0.01" data-qp="${p.id}" value="${p.pricePending?0:Number(p.price)||0}" aria-label="Quick price"><button type="button" class="quick-pill${p.pricePending?' active':''}" data-quick-pending="${p.id}" title="Toggle Call for Price">${p.pricePending?'Call':'₹'}</button></div>${p.variants?.length>1?'<span class="stock-line">'+p.variants.length+' selections</span>':''}</td><td><input class="quick-num" type="number" min="0" max="10000" step="1" data-qs="${p.id}" value="${Number(p.stock)||0}" aria-label="Quick stock"></td><td>${badge(p)}</td><td><div class="quick-row-btns"><button type="button" class="edit-button" data-quick-photo="${p.id}" title="Change product photo">Photo</button><button type="button" class="edit-button" data-quick-save="${p.id}">Save</button><button class="edit-button" data-edit="${p.id}" aria-label="Edit ${E(p.name)}">Edit</button><button type="button" class="edit-button danger-text" data-quick-delete="${p.id}" aria-label="Delete ${E(p.name)}">Delete</button></div></td></tr>`).join('');$('#productEmpty').hidden=filtered.length>0;$('.product-table').hidden=!filtered.length;$('#moreProducts').hidden=pageSize>=filtered.length;$('#productPageStatus').textContent=filtered.length?'Showing '+Math.min(pageSize,filtered.length)+' of '+filtered.length:''}
function slugify(value){return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,175).replace(/-$/,'')}
function syncVariants(){variants=variants.map((v,i)=>({...v,label:$(`[data-variant-label="${i}"]`)?.value??v.label,sku:$(`[data-variant-sku="${i}"]`)?.value??v.sku??'',price:Number($(`[data-variant-price="${i}"]`)?.value??v.price)}))}
function syncSpecs(){specs=specs.map((v,i)=>({key:$(`[data-spec-key="${i}"]`)?.value??v.key,value:$(`[data-spec-value="${i}"]`)?.value??v.value}))}
function renderVariants(){$('#variantList').innerHTML=variants.map((v,i)=>`<div class="variant-row"><label>Selection<input data-variant-label="${i}" value="${E(v.label)}" maxlength="100" required></label><label>SKU / code<input data-variant-sku="${i}" value="${E(v.sku||'')}" maxlength="50" placeholder="Optional"></label><label>Price (₹)<input data-variant-price="${i}" value="${Number(v.price)||0}" type="number" min="${$('#pPricePending').checked?0:1}" max="1000000" step=".01" required></label><button type="button" data-variant-remove="${i}" aria-label="Remove selection ${i+1}">×</button></div>`).join('');$('#pPrice').readOnly=variants.length>1;$('#pPrice').title=variants.length>1?'Edit the individual selection prices below.':'';if(variants.length>1)$('#variantsDetails').open=true}
function renderSpecs(){$('#specList').innerHTML=specs.map((v,i)=>`<div class="spec-row"><label>Specification<input data-spec-key="${i}" value="${E(v.key)}" maxlength="80" placeholder="For example: Voltage"></label><label>Value<input data-spec-value="${i}" value="${E(v.value)}" maxlength="300" placeholder="For example: 230 V"></label><button type="button" data-spec-remove="${i}" aria-label="Remove specification ${i+1}">×</button></div>`).join('')}
const photoDims=new Map();
function renderPhotos(){$('#photoList').innerHTML=photos.map((src,i)=>`<div class="photo-cell"><img src="${E(src)}" alt="Product photo ${i+1}" width="100" height="87"><small>${i?'Photo '+(i+1):'MAIN PHOTO'}</small><small data-dim style="color:#437b78;font-weight:600">${E(photoDims.get(src)||'')}</small><div class="photo-actions"><button type="button" data-photo-up="${i}" ${i===0?'disabled':''} aria-label="Move photo ${i+1} earlier">←</button><button type="button" data-photo-down="${i}" ${i===photos.length-1?'disabled':''} aria-label="Move photo ${i+1} later">→</button><button type="button" data-photo-remove="${i}" aria-label="Remove photo ${i+1}">×</button></div></div>`).join('');updatePreview()}
$('#photoList').addEventListener('load',event=>{const img=event.target;if(img?.tagName==='IMG'&&img.naturalWidth){const d=img.naturalWidth+'×'+img.naturalHeight;photoDims.set(img.getAttribute('src')||'',d);const el=img.parentElement?.querySelector('[data-dim]');if(el)el.textContent=d}},true);
function setProductMode(mode){$('#productForm').dataset.mode=mode;$('#modeSimple').setAttribute('aria-pressed',String(mode==='simple'));$('#modeAdvanced').setAttribute('aria-pressed',String(mode==='advanced'))}
function updatePreview(){$('#miniName').textContent=$('#pName').value.trim()||'Your next great product.';$('#miniBrand').textContent=$('#pBrand').value.trim()||'YOUR BRAND';$('#miniPrice').textContent=Number($('#pPrice').value)>0?money($('#pPrice').value):'Price to add';$('#miniStock').textContent=$('#pStockConfirmed').checked?Number($('#pStock').value||0)+' available':'Stock to confirm';$('#miniPhoto').innerHTML=photos[0]?`<img src="${E(photos[0])}" alt="">`:'MK'}
function collectProduct(draft){syncVariants();syncSpecs();const selections=variants.length?variants:[{id:'standard',label:'Standard',sku:'',price:Number($('#pPrice').value)||0}];const unitPrice=selections[0]?.price??(Number($('#pPrice').value)||0);return{...(editor||{}),id:editor?.id??null,draft,pricePending:$('#pPricePending').checked,name:$('#pName').value.trim(),brand:$('#pBrand').value.trim(),category:$('#pCategory').value.trim(),slug:$('#pSlug').value||'product-'+crypto.randomUUID().slice(0,8),price:unitPrice,stock:Number($('#pStock').value)||0,stockConfirmed:$('#pStockConfirmed').checked,approvedForSale:!draft&&$('#pApproved').checked&&!$('#pPricePending').checked,archived:editor?.archived||false,images:[...photos],variants:selections,description:$('#pDescription').value,sellingPoint:$('#pSellingPoint').value,features:$('#pFeatures').value.split('\n').map(s=>s.trim()).filter(Boolean),longDescription:$('#pLongDescription').value,buyingNotes:$('#pBuyingNotes').value,specs:Object.fromEntries(specs.filter(s=>s.key.trim()).map(s=>[s.key.trim(),s.value.trim()])),catalogueId:$('#pCatalogue').value,sourcePage:$('#pSourcePage').value?Number($('#pSourcePage').value):null,catalogueCode:$('#pCode').value,url:$('#pSource').value}}
async function openProduct(id=null,{copy=false}={}){if(uploading||saving){toast('Wait for the current upload or save to finish.');return}if(productDirty()&&!await confirmAction('Discard unsaved product changes?','Your latest edits have not been saved.','Discard changes'))return;const original=id===null?null:products.find(p=>p.id===id);editor=original?structuredClone(original):null;if(copy&&editor){editor={...editor,id:null,revision:undefined,inventoryVersion:undefined,persisted:false,draft:true,archived:false,approvedForSale:false,stockConfirmed:false,stock:0,name:editor.name+' — copy',slug:editor.slug+'-copy-'+crypto.randomUUID().slice(0,4)}}photos=[...(editor?.images||[])];variants=structuredClone(editor?.variants||[{id:'standard',label:'Standard',sku:'',price:0}]);specs=Object.entries(editor?.specs||{}).map(([key,value])=>({key,value}));slugEdited=editor?.id!=null;$('#productForm').reset();$('#pName').value=editor?.name||'';$('#pBrand').value=editor?.brand||'';$('#pCategory').value=editor?.category||'';$('#pPrice').value=editor?.price??'';$('#pStock').value=editor?.stock??0;$('#pApproved').checked=editor?!!editor.approvedForSale:false;$('#pPricePending').checked=!!editor?.pricePending;$('#pPrice').min=editor?.pricePending?'0':'1';$('#pStockConfirmed').checked=!!editor?.stockConfirmed;$('#pDescription').value=editor?.description||'';$('#pSellingPoint').value=editor?.sellingPoint||'';$('#pFeatures').value=(editor?.features||[]).join('\n');$('#pLongDescription').value=editor?.longDescription||'';$('#pBuyingNotes').value=editor?.buyingNotes||'';$('#pSlug').value=editor?.slug||'product-'+crypto.randomUUID().slice(0,8);$('#pCode').value=editor?.catalogueCode||'';$('#pSource').value=editor?.url||'';$('#pCatalogue').value=editor?.catalogueId||(editor?.sourcePdf?documents.find(d=>d.url===editor.sourcePdf)?.id||'':'');$('#pSourcePage').value=editor?.sourcePage||'';$('#editorTitle').textContent=editor?.id!=null?'Edit product.':copy?'Create a copy.':'Add a product.';$('#editorEyebrow').textContent=editor?.id!=null?'YOUR COLLECTION':'NEW LISTING';$('#editorSubtitle').textContent=editor?.archived?'This product is hidden from the shop.':editor?.draft||!editor?'Keep it as a draft until it is ready.':'Changes are reflected in the shop after saving.';$('#saveDraft').hidden=!!editor&&editor.id!=null&&!editor.draft;$('#saveProduct').textContent=editor&&editor.id!=null&&!editor.draft?'Save changes →':'Publish product →';$('#archiveProduct').hidden=editor?.id==null;$('#archiveProduct').textContent=editor?.archived?'Restore product':'Hide from shop';$('#duplicateProduct').hidden=editor?.id==null;$('#viewProductLink').hidden=!editor||!isListed(editor);if(editor?.slug)$('#viewProductLink').href='/products/'+editor.slug;$('#photoMessage').textContent='';$('#productMessage').textContent='';$('#variantsDetails').open=variants.length>1;setProductMode(variants.length>1||specs.length?'advanced':'simple');renderVariants();renderSpecs();renderPhotos();baseline=JSON.stringify(collectProduct(editor?.draft===true));if(!$('#productDialog').open)$('#productDialog').showModal();$('.editor-body').scrollTop=0;$('#pName').focus()}
async function closeProduct(){if(uploading||saving){toast('Wait for the current upload or save to finish.');return}if(productDirty()&&!await confirmAction('Discard unsaved product changes?','Your latest edits have not been saved.','Discard changes'))return;baseline='';$('#productDialog').close()}
async function preparePhoto(file){
  if(file.size<=350*1024&&typeof createImageBitmap!=='function')return file;
  try{
    const bmp=await createImageBitmap(file);
    const scale=Math.min(1,1600/Math.max(bmp.width,bmp.height));
    const w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));
    const c=document.createElement('canvas');c.width=w;c.height=h;
    c.getContext('2d').drawImage(bmp,0,0,w,h);bmp.close();
    const blob=await new Promise(r=>c.toBlob(r,'image/webp',0.85))||await new Promise(r=>c.toBlob(r,'image/jpeg',0.86));
    return blob&&blob.size<file.size?new File([blob],file.name.replace(/\.[^.]+$/,'.webp'),{type:blob.type}):file;
  }catch{return file}
}
async function uploadPhotos(files){if(uploading||saving)return;if(files.length+photos.length>8){$('#photoMessage').textContent='Use up to eight photos per product.';return}uploading=true;$('#photoUpload').disabled=true;$('#saveProduct').disabled=$('#saveDraft').disabled=true;try{for(const raw of files){if(!['image/jpeg','image/png','image/webp'].includes(raw.type)||raw.size>5*1024*1024)throw Error('Choose JPEG, PNG or WebP photos of 5 MB or smaller.');$('#photoMessage').textContent='Optimizing & uploading '+raw.name+'…';const file=await preparePhoto(raw);const result=await api('/api/admin/media',{method:'POST',headers:{'Content-Type':file.type},body:file,timeout:45000});if(result.width&&result.height)photoDims.set(result.url,result.width+'×'+result.height);photos.push(result.url);renderPhotos()}$('#photoMessage').textContent='Photos uploaded. Save the product to use them.'}catch(error){$('#photoMessage').textContent=error.message}finally{uploading=false;$('#photoUpload').disabled=false;$('#photoUpload').value='';$('#saveProduct').disabled=$('#saveDraft').disabled=false}}
async function refreshProducts(){products=(await api('/api/admin/products')).products;renderOptions();renderOverview();renderProducts()}
$('#productForm').addEventListener('submit',async event=>{event.preventDefault();if(saving||uploading)return;const draft=event.submitter?.value==='draft';if(!$('#pName').value.trim()){$('#productMessage').textContent='Add a product name first.';$('#pName').focus();return}if(!draft&&!event.currentTarget.reportValidity())return;if(!draft&&!photos.length){$('#productMessage').textContent='Add at least one product photo before publishing.';$('#photoUpload').focus();return}const product=collectProduct(draft);if(editor?.draft&&!draft)product.archived=false;saving=true;$('#saveProduct').disabled=$('#saveDraft').disabled=true;$('#productMessage').textContent=draft?'Saving your draft…':'Saving product…';try{await post('/api/admin/products',product);baseline='';$('#productDialog').close();await refreshProducts();toast(draft?'Draft saved. It is hidden from the shop.':product.archived?'Changes saved. Product stays hidden.':'Product saved to the shop.')}catch(error){$('#productMessage').textContent=error.message}finally{saving=false;$('#saveProduct').disabled=$('#saveDraft').disabled=false}});
async function archiveProduct(){if(!editor||editor.id==null||saving||uploading)return;if(productDirty()){toast('Save or discard your edits before changing visibility.');return}const restore=editor.archived;if(!await confirmAction(restore?'Restore this product?':'Hide this product?',restore?'The product will return to its previous draft or listed state.':'It will leave the shop but remain in management. You can restore it later.',restore?'Restore product':'Hide from shop'))return;saving=true;try{await post('/api/admin/products',{...editor,archived:!restore});baseline='';$('#productDialog').close();await refreshProducts();toast(restore?'Product restored.':'Product hidden. You can restore it from Hidden products.')}catch(error){$('#productMessage').textContent=error.message}finally{saving=false}}
function renderCatalogues(){$('#catalogueCards').innerHTML=documents.map(doc=>`<article class="catalogue-card"><div class="catalogue-icon">PDF</div><span class="badge ${doc.published?'':'draft'}">${doc.published?'Published':'Draft'}</span><h3>${E(doc.title)}</h3><p>${E(doc.brand||'Brand to add')}${doc.builtIn?' · Original supplier catalogue':''}</p>${doc.availability==='unavailable'?'<p class="small-copy">File missing · hidden from the public catalogue until re-uploaded.</p>':doc.availability==='official-viewer'?'<p class="small-copy">Original PDF missing · manufacturer viewer available.</p>':''}<div class="button-row"><button class="secondary" data-edit-catalogue="${E(doc.id)}">Edit details</button>${doc.availability==='unavailable'?'':doc.availability==='official-viewer'?(doc.published?`<a class="text-button" href="${E(doc.url)}" target="_blank" rel="noopener noreferrer">Open manufacturer viewer ↗</a>`:''):`<a class="text-button" href="/api/admin/catalogues/${E(doc.id)}/download" target="_blank" rel="noopener noreferrer">Preview PDF ↗</a>`}</div></article>`).join('')||'<div class="surface empty-state"><h3>Your next catalogue starts here.</h3><p>Choose Upload PDF to add a supplier document.</p></div>'}
async function editCatalogue(id){const doc=documents.find(d=>d.id===id);if(!doc)return;const result=await formAction('Catalogue details.',`<p class="small-copy">Review the supplier source before publishing it to the shop.</p>${doc.availability==='unavailable'?'<p class="small-copy">File missing · hidden from the public catalogue until re-uploaded.</p>':doc.availability==='official-viewer'?'<p class="small-copy">Original PDF missing · manufacturer viewer available.</p>':''}<label>Catalogue title<input name="title" value="${E(doc.title)}" minlength="2" maxlength="120" required></label><label>Brand<input name="brand" value="${E(doc.brand)}" maxlength="100"></label><label class="check-label"><input name="published" type="checkbox" ${doc.published?'checked':''}>Show this PDF in the shop’s catalogue page</label>${doc.availability==='unavailable'?'':doc.availability==='official-viewer'?(doc.published?`<a class="text-button" href="${E(doc.url)}" target="_blank" rel="noopener noreferrer">Open manufacturer viewer ↗</a>`:''):`<a class="text-button" href="/api/admin/catalogues/${E(doc.id)}/download" target="_blank" rel="noopener noreferrer">Preview PDF ↗</a>`}`,'Save catalogue',data=>post('/api/admin/catalogues',{id:doc.id,revision:doc.revision,title:data.get('title'),brand:data.get('brand'),published:data.get('published')==='on'}));if(result){documents=(await api('/api/admin/catalogues')).catalogues;renderCatalogues();renderOverview();renderOptions();toast(result.catalogue.published?'Catalogue published.':'Catalogue draft saved.')}}
$('#catalogueUpload').addEventListener('change',async event=>{const file=event.target.files[0];if(!file)return;event.target.disabled=true;$('#catalogueUploadStatus').textContent='Uploading '+file.name+'…';try{if(file.type!=='application/pdf'||file.size>15*1024*1024)throw Error('Choose a PDF of 15 MB or smaller.');const result=await api('/api/admin/catalogues/upload',{method:'POST',headers:{'Content-Type':'application/pdf'},body:file,timeout:60000});documents.unshift(result.catalogue);renderCatalogues();renderOptions();renderOverview();$('#catalogueUploadStatus').textContent='PDF uploaded as a draft. Add its title and choose when to publish.';await editCatalogue(result.catalogue.id)}catch(error){$('#catalogueUploadStatus').textContent=error.message}finally{event.target.disabled=false;event.target.value=''}});
async function loadOrders(){const epoch=++orderEpoch;$('#ordersList').innerHTML='<p>Loading orders…</p>';try{const result=await api('/api/admin/orders');if(epoch!==orderEpoch||currentSection!=='orders')return;$('#ordersList').replaceChildren();if(!result.orders.length){$('#ordersList').innerHTML='<div class="surface empty-state"><span>◷</span><h3>No orders yet.</h3><p>Orders appear here once payment checkout is configured and used.</p></div>';return}for(const order of result.orders){const box=document.createElement('article');box.className='order-card';const heading=document.createElement('h3');heading.textContent=order.id+' · '+order.status+' · '+order.mode;const description=document.createElement('p');description.textContent=money(order.amount/100)+' · '+new Date(order.created_at).toLocaleString('en-IN');const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='View order & delivery details →';const text=document.createElement('pre'),customer=JSON.parse(order.customer),items=JSON.parse(order.items);text.textContent=customer.name+' · '+customer.phone+'\n'+customer.address+' — '+customer.pin+'\n\n'+items.map(item=>item.name+' ('+item.variantLabel+') × '+item.quantity).join('\n')+'\n\nGateway order: '+(order.gateway_id||'Not confirmed')+'\nPayment: '+(order.payment_id||'Not captured');details.append(summary,text);box.append(heading,description,details);$('#ordersList').append(box)}}catch(error){if(epoch===orderEpoch)$('#ordersList').textContent=error.message}}
function fillSettings(){if(!settings)return;const form=$('#settingsForm');for(const field of form.elements){if(!field.name)continue;if(field.type==='checkbox')field.checked=!!settings[field.name];else if(field.name==='shippingRupees')field.value=(settings.shippingPaise||0)/100;else if(field.name==='taxPercent')field.value=(settings.taxRateBps||0)/100;else if(field.name==='deliveryPincodes')field.value=(settings.deliveryPincodes||[]).join(', ');else field.value=settings[field.name]||''}settingsBaseline=JSON.stringify(readSettings())}
function readSettings(){const form=$('#settingsForm'),data={revision:settings?.revision};for(const field of form.elements){if(!field.name)continue;if(field.type==='checkbox')data[field.name]=field.checked;else if(field.name==='deliveryPincodes')data.deliveryPincodes=field.value.split(/[\s,]+/).filter(Boolean);else if(field.name==='shippingRupees')data.shippingPaise=Math.round(Number(field.value||0)*100);else if(field.name==='taxPercent')data.taxRateBps=Math.round(Number(field.value||0)*100);else data[field.name]=field.value}return data}
$('#settingsForm').addEventListener('submit',async event=>{event.preventDefault();if(!event.currentTarget.reportValidity())return;const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;$('#settingsMessage').textContent='Saving shop settings…';try{const result=await post('/api/admin/settings',readSettings());settings=result.business;settingsBaseline=JSON.stringify(readSettings());settingsBaseline=JSON.stringify({...readSettings(),revision:settings.revision});payments=(await api('/api/admin/settings')).payments;fillSettings();renderOverview();$('#settingsMessage').textContent='Settings saved.';$('#settingsMessage').classList.add('success')}catch(error){$('#settingsMessage').textContent=error.message;$('#settingsMessage').classList.remove('success')}finally{button.disabled=false}});
async function loadTeam(){try{const result=await api('/api/admin/accounts');if(currentSection!=='team')return;accounts=result.accounts;$('#accountList').innerHTML=accounts.length?accounts.map(account=>`<article class="account-card"><div><h3>${E(account.name)}</h3><p>${E(account.username)} · ${account.role==='catalogue'?'Catalogue editor':'Store manager'} · <span class="badge ${account.status==='active'?'':'draft'}">${E(account.status)}</span><br>${account.lastLogin?'Last sign-in: '+E(new Date(account.lastLogin).toLocaleString('en-IN')):'Not signed in yet'}</p></div><div class="button-row"><button class="secondary compact" data-reset-account="${E(account.id)}">${account.status==='pending'?'New setup link':'Reset access'}</button><button class="secondary compact" data-role-account="${E(account.id)}">Change role</button>${account.status!=='disabled'?`<button class="danger-text" data-disable-account="${E(account.id)}">Disable</button>`:''}</div></article>`).join(''):'<div class="surface empty-state"><h3>Ready for your first manager.</h3><p>Create your dad’s account, then share its private setup link with him.</p><button class="primary" id="firstAccount">Add manager +</button></div>';loadActivity()}catch(error){toast(error.message)}}
async function loadActivity(){try{const result=await api('/api/admin/activity');if(currentSection!=='team')return;$('#activityList').innerHTML=result.activity.length?result.activity.map(event=>`<div class="activity-row"><span><b>${E(event.actor_name)}</b> · ${E(event.action)}${event.resource?' <small>('+E(event.resource)+')</small>':''}</span><small>${E(new Date(event.created_at).toLocaleString('en-IN'))}</small></div>`).join(''):'<p class="small-copy">Saved management actions will appear here.</p>'}catch(error){$('#activityList').textContent=error.message}}
async function newAccount(){const result=await formAction('A new pair of hands.',`<label>Manager’s display name<input name="name" required minlength="2" maxlength="80" placeholder="For example: Store manager"></label><label>Sign-in username<input name="username" required pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{2,39}" minlength="3" maxlength="40" autocapitalize="none" spellcheck="false" placeholder="For example: mmk-store"></label><label>Access<select name="role"><option value="catalogue">Catalogue editor · products & PDFs</option><option value="manager">Store manager · products, settings & orders</option></select></label><p class="small-copy">A store manager can view customer delivery details in Orders. Only the site owner can manage accounts or download a full store backup.</p>`,'Create setup link',data=>post('/api/admin/accounts',{name:data.get('name'),username:data.get('username'),role:data.get('role')}));if(result){await loadTeam();showSetup(result)}}
async function accountAction(id,action){const account=accounts.find(item=>item.id===id);if(!account)return;if(action==='role'){const result=await formAction('Change account access.',`<p>${E(account.name)} will need to sign in again.</p><label>Access<select name="role"><option value="catalogue" ${account.role==='catalogue'?'selected':''}>Catalogue editor · products & PDFs</option><option value="manager" ${account.role==='manager'?'selected':''}>Store manager · includes settings & orders</option></select></label>`,'Change access',data=>post('/api/admin/accounts/'+account.id,{version:account.version,action:'role',role:data.get('role')}));if(result){await loadTeam();toast('Access updated. Previous sessions were revoked.')}return}const reset=action==='reset';if(!await confirmAction(reset?'Create a new setup link?':'Disable this account?',reset?'The old password and all sessions will stop working. The manager chooses a fresh password using the new link.':'The manager will lose access immediately. Their product edits will remain saved.',reset?'Reset access':'Disable account'))return;try{const result=await post('/api/admin/accounts/'+account.id,{version:account.version,action});await loadTeam();if(reset)showSetup(result);else toast('Account disabled and sessions revoked.')}catch(error){toast(error.message)}}
$('#passwordForm').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;if(!form.reportValidity())return;const data=new FormData(form);if(data.get('newPassword')!==data.get('confirmPassword')){$('#passwordMessage').textContent='The new passwords do not match.';return}const button=form.querySelector('[type=submit]');button.disabled=true;$('#passwordMessage').textContent='Updating your password…';try{await post('/api/admin/auth/password',{currentPassword:data.get('currentPassword'),newPassword:data.get('newPassword')});auth=await api('/api/admin/auth/me');form.reset();$('#passwordMessage').textContent='Password changed. Other devices have been signed out.';$('#passwordMessage').classList.add('success')}catch(error){$('#passwordMessage').textContent=error.message;$('#passwordMessage').classList.remove('success')}finally{button.disabled=false}});
function downloadProductList(){const cell=value=>{let text=String(value??'');if(/^[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'};const rows=[['Product','Brand','Category','Model code','Price INR','Quantity','Stock confirmed','Status'],...products.map(p=>[p.name,p.brand,p.category,p.catalogueCode,p.price,p.stock,p.stockConfirmed?'Yes':'No',state(p)])];const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='mmk-product-list.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function logout(){if(uploading||saving){toast('Wait for the current save or upload to finish.');return}if((productDirty()||sessionDirty())&&!await confirmAction('Sign out without saving?','Your latest unsaved edits will be discarded.','Sign out'))return;try{const result=await post('/api/admin/auth/logout',{});leaving=true;$('#ordersList').replaceChildren();$('#actionDialog').replaceChildren();if(result.ownerSignOut)location.assign(result.ownerSignOut);else location.replace('/admin/login')}catch(error){toast(error.message)}}
document.addEventListener('click',event=>{const button=event.target.closest('button,a');if(!button)return;if(button.id==='ownerLogout'&&(productDirty()||sessionDirty()||uploading||saving)){event.preventDefault();toast('Save or discard your current edits before signing out.');return}if(button.hasAttribute('data-close-action')){event.preventDefault();dialogClose();return}if(button.dataset.section){event.preventDefault();showSection(button.dataset.section);return}if(button.hasAttribute('data-new-product')){event.preventDefault();openProduct();return}if(button.dataset.edit!==undefined){openProduct(Number(button.dataset.edit));return}if(button.dataset.editCatalogue){editCatalogue(button.dataset.editCatalogue);return}if(button.dataset.resetAccount){accountAction(button.dataset.resetAccount,'reset');return}if(button.dataset.disableAccount){accountAction(button.dataset.disableAccount,'disable');return}if(button.dataset.roleAccount){accountAction(button.dataset.roleAccount,'role');return}for(const [attribute,delta]of [['photoUp',-1],['photoDown',1]])if(button.dataset[attribute]!==undefined){const i=Number(button.dataset[attribute]),other=i+delta;[photos[i],photos[other]]=[photos[other],photos[i]];renderPhotos();return}if(button.dataset.photoRemove!==undefined){photos.splice(Number(button.dataset.photoRemove),1);renderPhotos();return}if(button.dataset.variantRemove!==undefined){syncVariants();variants.splice(Number(button.dataset.variantRemove),1);renderVariants();updatePreview();return}if(button.dataset.specRemove!==undefined){syncSpecs();specs.splice(Number(button.dataset.specRemove),1);renderSpecs();return}if(button.dataset.quoteOpen){openQuote(button.dataset.quoteOpen);return}if(button.dataset.leadQuote){convertLeadToQuote(button.dataset.leadQuote);return}if(button.dataset.leadArchive){archiveLead(button.dataset.leadArchive);return}if(button.dataset.leadDelete){deleteLead(button.dataset.leadDelete);return}if(button.id==='protectLegacyLeads'){protectLegacyLeads(button);return}if(button.dataset.qfilter){quoteFilter=button.dataset.qfilter;for(const b of $$('[data-qfilter]'))b.setAttribute('aria-pressed',String(b.dataset.qfilter===quoteFilter));renderQuotesList();return}if(button.dataset.qstage){setQuoteStage(button.dataset.qstage);return}if(button.dataset.starToggle!==undefined){toggleDadStar(Number(button.dataset.starToggle));return}if(button.dataset.quickPending!==undefined){const id=Number(button.dataset.quickPending),p=products.find(x=>x.id===id);if(p){p.pricePending=!p.pricePending;button.classList.toggle('active',p.pricePending);button.textContent=p.pricePending?'Call':'₹'}return}if(button.dataset.quickSave!==undefined){quickSaveProduct(Number(button.dataset.quickSave),button);return}if(button.dataset.quickPhoto!==undefined){quickChangePhoto(Number(button.dataset.quickPhoto),button);return}if(button.dataset.quickDelete!==undefined){quickDeleteProduct(Number(button.dataset.quickDelete),button);return}if(button.dataset.pickBrand){const b=button.dataset.pickBrand;if(b==='__custom__'){$('#pBrand').value='';$('#pBrand').placeholder='Type any unlisted/custom brand name...';$('#pBrand').focus()}else{$('#pBrand').value=b;updatePreview()}return}if(button.dataset.pickCat){const c=button.dataset.pickCat;if(c==='__custom__'){$('#pCategory').value='';$('#pCategory').placeholder='Type any custom category...';$('#pCategory').focus()}else{$('#pCategory').value=c;updatePreview()}return}if(button.dataset.quoteDel!==undefined){quoteItems.splice(Number(button.dataset.quoteDel),1);renderQuoteItems();return}if(button.dataset.quoteDisc!==undefined){const [idx,pct]=button.dataset.quoteDisc.split(':').map(Number);const item=quoteItems[idx];if(item&&item.mrpPaise>0){item.ratePaise=Math.round(item.mrpPaise*(100-pct)/100);renderQuoteItems()}return}if(button.dataset.catPick!==undefined){addQuoteProduct(Number(button.dataset.catPick));return}switch(button.id){case 'modeSimple':setProductMode('simple');break;case 'modeAdvanced':setProductMode('advanced');break;case 'closeEditor':closeProduct();break;case 'archiveProduct':archiveProduct();break;case 'duplicateProduct':openProduct(editor?.id,{copy:true});break;case 'addVariant':syncVariants();if(variants.length>=12){toast('Use up to 12 selections per product.');break}variants.push({id:'v-'+crypto.randomUUID().replaceAll('-','').slice(0,16),label:'',sku:'',price:Number($('#pPrice').value)||0});renderVariants();break;case 'addSpec':syncSpecs();if(specs.length>=20){toast('Use up to 20 specifications.');break}specs.push({key:'',value:''});renderSpecs();break;case 'moreProducts':renderProducts(true);break;case 'resetProductFilters':$('#productSearch').value='';$('#productStatusFilter').value=$('#productCategoryFilter').value='all';renderProducts();break;case 'refreshOrders':loadOrders();break;case 'refreshLeads':loadLeads();break;case 'refreshQuotes':loadQuotes(activeQuote?.id);break;case 'newQuote':newQuoteDraft();break;case 'qRepeatBtn':repeatLastOrderForClient();break;case 'qDuplicateBtn':duplicateQuoteDraft();break;case 'qAddCustomBtn':addCustomQuoteItem();break;case 'qSaveBtn':case 'qBottomSaveBtn':saveQuote();break;case 'qReviseBtn':reviseQuote();break;case 'qCopyWaBtn':copyQuoteWhatsApp();break;case 'qSendWaBtn':case 'qBottomWaBtn':sendQuoteWhatsApp();break;case 'qWaUpdateBtn':sendQuoteWhatsAppUpdate();break;case 'qRound100Btn':roundQuoteTo100();break;case 'qApplyTargetBtn':applyQuoteTargetTotal();break;case 'qApplyBulkDiscBtn':applyQuoteBulkDiscount();break;case 'importProductsCsv':importProductsFromCsv();break;case 'qDeliverySlipBtn':printQuote({deliveryOnly:true});break;case 'qDownloadPdfBtn':case 'qBottomPdfBtn':downloadQuotePdf({deliveryOnly:false});break;case 'qSharePdfBtn':case 'qBottomSharePdfBtn':shareQuotePdf();break;case 'qPrintBtn':printQuote({deliveryOnly:false});break;case 'newAccount':case 'firstAccount':newAccount();break;case 'refreshActivity':loadActivity();break;case 'downloadProducts':downloadProductList();break;case 'logoutButton':logout();break;case 'sidebarToggle':const open=$('#sidebar').classList.toggle('open');button.setAttribute('aria-expanded',String(open));break;case 'printGuide':document.body.classList.remove('printing-quote');window.print();break;case 'retryLoad':init();break}});
$('#productForm').addEventListener('input',event=>{if(event.target.id==='pName'&&!slugEdited)$('#pSlug').value=slugify(event.target.value)||'product-'+crypto.randomUUID().slice(0,8);if(event.target.id==='pSlug')slugEdited=true;if(event.target.id==='pPrice'&&variants.length<=1){if(variants[0])variants[0].price=Number(event.target.value)||0;renderVariants()}if(event.target.dataset.variantPrice==='0')$('#pPrice').value=event.target.value;updatePreview()});
$('#pPricePending').addEventListener('change',()=>{$('#pPrice').min=$('#pPricePending').checked?'0':'1';if($('#pPricePending').checked&&!$('#pPrice').value)$('#pPrice').value='0';syncVariants();renderVariants();if($('#pPricePending').checked)$('#pApproved').checked=false});
$('#pPrice').addEventListener('input',()=>{if(editor&&Number($('#pPrice').value)!==editor.price)$('#pApproved').checked=false});
$('#productSearch').addEventListener('input',()=>renderProducts());$('#productStatusFilter').addEventListener('change',()=>renderProducts());$('#productCategoryFilter').addEventListener('change',()=>renderProducts());$('#productSortFilter')?.addEventListener('change',()=>renderProducts());$('#photoUpload').addEventListener('change',event=>uploadPhotos([...event.target.files]));
for(const name of ['dragenter','dragover'])$('#photoDrop').addEventListener(name,event=>{event.preventDefault();$('#photoDrop').classList.add('dragging')});for(const name of ['dragleave','drop'])$('#photoDrop').addEventListener(name,event=>{event.preventDefault();$('#photoDrop').classList.remove('dragging');if(name==='drop')uploadPhotos([...event.dataTransfer.files])});
$('#productDialog').addEventListener('cancel',event=>{event.preventDefault();closeProduct()});$('#productDialog').addEventListener('close',()=>{$('#productForm').reset();photos=[];variants=[];specs=[];editor=null;baseline='';$('#photoList').replaceChildren()});
addEventListener('beforeunload',event=>{if(!leaving&&(productDirty()||sessionDirty()||uploading||saving)){event.preventDefault();event.returnValue=''}});
for(const type of ['pointerdown','keydown','input','scroll'])addEventListener(type,()=>lastActivity=Date.now(),{passive:true,capture:true});
const heartbeat=setInterval(async()=>{if(leaving||!auth)return;if(Date.now()-lastActivity>30*60000){expire();return}if(document.visibilityState==='visible'&&Date.now()-lastActivity<60000)try{await api('/api/admin/auth/me')}catch{}},120000);
addEventListener('keydown',event=>{if(event.key==='Escape'&&$('#sidebar').classList.contains('open')){$('#sidebar').classList.remove('open');$('#sidebarToggle').setAttribute('aria-expanded','false');$('#sidebarToggle').focus()}});
addEventListener('pagehide',()=>{leaving=true;orderEpoch++;clearInterval(heartbeat);$('#ordersList').replaceChildren();$('#actionDialog').replaceChildren();$$('input[type=password]').forEach(field=>field.value='')});addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
async function init(){leaving=false;$('#loadingState').hidden=false;$('#loadError').hidden=true;$('#workspaceContent').hidden=true;try{auth=await api('/api/admin/auth/me');$('#ownerLogout').hidden=auth.user.mode!=='owner';$('#logoutButton').hidden=auth.user.mode==='owner';for(const el of $$('[data-capability]'))el.hidden=!auth.capabilities[el.dataset.capability];$('#signedInName').textContent=auth.user.name;const [catalogue,docs,shop]=await Promise.all([api('/api/admin/products'),api('/api/admin/catalogues'),api(auth.capabilities.settings?'/api/admin/settings':'/api/config')]);products=catalogue.products;documents=docs.catalogues;settings=shop.business;payments=shop.payments;window.MMKWebsiteEditor?.init({api,auth,products,settings,onSettingsSaved:business=>{settings=business;fillSettings();renderOverview()},onProductSaved:product=>{products=products.map(p=>p.id===product.id?product:p);renderOptions();renderProducts();renderOverview()}});renderOptions();renderOverview();renderProducts();renderCatalogues();if(auth.capabilities.settings)fillSettings();if(auth.capabilities.orders)loadLeads();$('#workspaceContent').hidden=false;$('#loadingState').hidden=true;const section=location.hash.slice(1);await showSection(labels[section]?section:'overview',{initial:true})}catch(error){if(leaving)return;$('#loadingState').hidden=true;$('#loadErrorText').textContent=error.message;$('#loadError').hidden=false}}init();

/* Industry-Grade Custom Quote Maker */
let quotesCache=[],activeQuote=null,quoteItems=[],quoteBaseline='',quoteFilter='all',leadsCache=[];
const STAR_KEY='mmk-dad-stars';
function getDadStars(){try{const raw=JSON.parse(localStorage.getItem(STAR_KEY)||'null');if(Array.isArray(raw))return raw.map(Number)}catch{}return []}
function toggleDadStar(id){const cur=new Set(getDadStars());if(cur.has(id))cur.delete(id);else cur.add(id);try{localStorage.setItem(STAR_KEY,JSON.stringify([...cur].slice(0,12)))}catch{}renderFrequentItems();$('#qCatSearch')?.dispatchEvent(new Event('input'));toast(cur.has(id)?'Added to Dad’s 1-Tap Top Items ★':'Removed from Top Items')}
async function quickSaveProduct(id,btn){
  const priceEl=$(`[data-qp="${id}"]`),stockEl=$(`[data-qs="${id}"]`),p=products.find(x=>x.id===id);
  if(!p||!priceEl||!stockEl)return;
  btn.disabled=true;btn.textContent='…';
  try{
    const nextPrice=Math.max(0,Number(priceEl.value)||0);
    const res=await post(`/api/admin/products/${id}/quick`,{revision:p.revision,inventoryVersion:p.inventoryVersion,price:nextPrice,stock:Math.max(0,Math.trunc(Number(stockEl.value)||0)),pricePending:Boolean(p.pricePending)});
    products=products.map(x=>x.id===id?res.product:x);
    renderOverview();toast(`Saved ${res.product.name} (₹${res.product.price}, Stock: ${res.product.stock}).`);
  }catch(e){toast(e.message)}finally{btn.disabled=false;btn.textContent='Save'}
}
async function loadLeads(){
  try{
    const res=await api('/api/admin/enquiries');
    leadsCache=res.enquiries||[];
    const fresh=leadsCache.filter(l=>l.status==='new').length;
    const badgeEl=$('#navLeadCount');if(badgeEl)badgeEl.textContent=fresh?String(fresh):'';
    const box=$('#leadsList');if(!box)return;
    box.innerHTML=(auth?.capabilities?.export?'<p class="notice">Owner controls: review retention, archive completed enquiries and permanently delete only when appropriate. <button type="button" class="secondary compact" id="protectLegacyLeads">Protect legacy customer records</button></p>':'')+(leadsCache.length?leadsCache.map(l=>`<article class="lead-card"><div class="lead-head"><div><strong>${E(l.customer_name)}</strong><span>${E(l.customer_phone)} · ${new Date(l.created_at).toLocaleString('en-IN')}</span></div><span class="quote-pill ${l.status==='new'?'sent':'approved'}">${E(l.status)}</span></div>${l.notes?`<p class="lead-note">${E(l.notes)}</p>`:''}<ul class="lead-items">${(l.items||[]).map(it=>`<li>${E(it.name)} × <b>${Number(it.qty)||1}</b> (MRP ₹${paiseToRupees(it.mrpPaise)})</li>`).join('')}</ul><div class="button-row"><button type="button" class="primary compact" data-lead-quote="${E(l.id)}">Make Quote →</button>${l.status!=='archived'?`<button class="secondary compact" data-lead-archive="${E(l.id)}">Archive</button>`:auth?.capabilities?.export?`<button class="secondary compact" data-lead-delete="${E(l.id)}">Delete archived record</button>`:''}</div></article>`).join(''):'<div class="notice">No website customer leads yet. When customers request a quote from mmkenterprises.in, they appear here automatically.</div>');
  }catch(e){toast(e.message)}
}
async function archiveLead(id){
 if(!await confirmAction('Archive this enquiry?','It will still be available for retention review.','Archive'))return;
 try{await post('/api/admin/enquiries/'+encodeURIComponent(id),{status:'archived'});await loadLeads()}catch(e){toast(e.message)}
}
async function deleteLead(id){
 if(!await confirmAction('Permanently delete this archived enquiry?','Only delete after verifying your business retention obligations and any linked quote. This cannot be undone.','Delete enquiry'))return;
 try{await post('/api/admin/enquiries/'+encodeURIComponent(id)+'/delete',{confirm:id});await loadLeads();toast('Archived enquiry deleted.')}catch(e){toast(e.message)}
}
async function protectLegacyLeads(btn){
 if(!await confirmAction('Protect older customer records?','Ensure the encryption key has been safely backed up before migration. The older version of this app cannot read encrypted enquiry and quotation records.','Protect legacy records'))return;
 btn.disabled=true;
 try{const res=await post('/api/admin/enquiries/protect-legacy',{});await loadLeads();toast('Protected '+res.migrated+' record(s).'+(res.remainingPossible?' Run again to continue.':''))}catch(e){toast(e.message)}finally{btn.disabled=false}
}
let pendingLeadId=null;
async function convertLeadToQuote(id){
  const lead=leadsCache.find(x=>x.id===id);if(!lead)return;
  await showSection('quotes');
  activeQuote=null;pendingLeadId=id;
  quoteItems=(lead.items||[]).map(it=>({section:'General',name:it.name||'Item',sku:it.sku||'',unit:'Nos',qty:Math.max(1,Number(it.qty)||1),mrpPaise:Math.max(0,Number(it.mrpPaise)||0),ratePaise:Math.max(0,Number(it.mrpPaise)||0),image:it.image||''}));
  $('#qBadgeNumber').textContent='New Draft';$('#qBadgeVersion').textContent='v1';$('#qReviseBtn').hidden=true;$('#qDuplicateBtn').hidden=true;
  $('#qCustomerName').value=lead.customer_name||'';$('#qCustomerPhone').value=lead.customer_phone||'';$('#qProjectName').value='Website Enquiry';
  $('#qValidUntil').value=defaultValidUntil();$('#qStatus').value='draft';
  $('#qGstMode').value='none';$('#qGstPct').value='18';$('#qDelivery').value='0';$('#qExtraDiscount').value='0';$('#qTargetTotal').value='';$('#qShowMrp').checked=true;
  $('#qNotes').value=lead.notes||'';$('#qTerms').value='Prices valid until expiry date. Goods supplied against confirmed advance.';
  renderQuotesList();renderQuoteItems();
  quoteBaseline=JSON.stringify(collectQuotePayload());
  // Opening an unsaved quotation does not change the lead status.
  toast(`Loaded ${lead.customer_name}'s enquiry into Quote Maker!`);
}
const defaultValidUntil=()=>{const d=new Date(Date.now()+14*864e5);return d.toISOString().slice(0,10)};
const paiseToRupees=p=>Math.round(Number(p||0))/100;
const rupeesToPaise=r=>Math.max(0,Math.round((Number(r)||0)*100));
function quoteTotals(){
  const subtotalPaise=quoteItems.reduce((s,it)=>s+Math.round(Math.max(0,Number(it.qty)||0)*Math.max(0,Number(it.ratePaise)||0)),0);
  const mrpTotalPaise=quoteItems.reduce((s,it)=>s+Math.round(Math.max(0,Number(it.qty)||0)*Math.max(0,Number(it.mrpPaise||it.ratePaise)||0)),0);
  const gstMode=$('#qGstMode')?.value==='add'?'add':$('#qGstMode')?.value==='inclusive'?'inclusive':'none';
  const gstBps=gstMode==='add'?Math.round(Math.max(0,Math.min(28,Number($('#qGstPct')?.value||0)))*100):0;
  const deliveryPaise=rupeesToPaise($('#qDelivery')?.value||0);
  const taxPaise=gstMode==='add'?Math.round(subtotalPaise*gstBps/10000):0;
  const grossPaise=subtotalPaise+taxPaise+deliveryPaise;
  const extraDiscountPaise=Math.min(grossPaise,rupeesToPaise($('#qExtraDiscount')?.value||0));
  const totalPaise=grossPaise-extraDiscountPaise;
  const savingsPaise=Math.max(0,mrpTotalPaise-subtotalPaise)+extraDiscountPaise;
  return {subtotalPaise,mrpTotalPaise,gstMode,gstBps,deliveryPaise,taxPaise,grossPaise,extraDiscountPaise,totalPaise,savingsPaise};
}
let quoteStage='pending';
function setQuoteStage(stage){
  quoteStage=['pending','packed','dispatched','settled'].includes(stage)?stage:'pending';
  for(const b of $$('[data-qstage]'))b.setAttribute('aria-pressed',String(b.dataset.qstage===quoteStage));
  if(quoteStage==='settled'){const t=quoteTotals();if(rupeesToPaise($('#qPaid')?.value||0)===0&&t.totalPaise>0)$('#qPaid').value=String(paiseToRupees(t.totalPaise))}
  updateBalanceBadge();
}
function updateBalanceBadge(){
  const t=quoteTotals(),paidPaise=rupeesToPaise($('#qPaid')?.value||0),bal=Math.max(0,t.totalPaise-paidPaise);
  const el=$('#qBalanceBadge');if(!el)return;
  el.textContent=bal>0?`Balance: ${money(paiseToRupees(bal))}`:(t.totalPaise>0?'Settled ✓':'Balance: ₹0');
  el.classList.toggle('settled',bal===0&&t.totalPaise>0);
}
function renderQuoteSummary(){
  const t=quoteTotals();
  const rows=[`<div class="quote-summary-row"><span>Items subtotal (${quoteItems.length})</span><strong>${money(paiseToRupees(t.subtotalPaise))}</strong></div>`];
  if($('#qShowMrp')?.checked&&t.savingsPaise>0)rows.push(`<div class="quote-summary-row"><span>Total client savings</span><strong>−${money(paiseToRupees(t.savingsPaise))}</strong></div>`);
  if(t.gstMode==='add')rows.push(`<div class="quote-summary-row"><span>GST (${(t.gstBps/100).toFixed(t.gstBps%100?1:0)}%)</span><strong>${money(paiseToRupees(t.taxPaise))}</strong></div>`);else if(t.gstMode==='inclusive')rows.push(`<div class="quote-summary-row"><span>GST</span><span>Included in rates</span></div>`);
  if(t.deliveryPaise>0)rows.push(`<div class="quote-summary-row"><span>Delivery / Freight</span><strong>${money(paiseToRupees(t.deliveryPaise))}</strong></div>`);
  if(t.extraDiscountPaise>0)rows.push(`<div class="quote-summary-row"><span>Trade Discount / Round-off</span><strong>−${money(paiseToRupees(t.extraDiscountPaise))}</strong></div>`);
  rows.push(`<div class="quote-summary-row total"><span>Estimated Total</span><span>${money(paiseToRupees(t.totalPaise))}</span></div>`);
  $('#qTotalsSummary').innerHTML=rows.join('');
  updateBalanceBadge();
}
function roundQuoteTo100(){
  $('#qExtraDiscount').value='0';
  const t=quoteTotals();
  const remainder=t.grossPaise%10000;
  if(remainder>0)$('#qExtraDiscount').value=String(paiseToRupees(remainder));
  $('#qTargetTotal').value='';
  renderQuoteSummary();
}
function applyQuoteTargetTotal(){
  const target=rupeesToPaise($('#qTargetTotal')?.value||0);
  if(!target)return;
  $('#qExtraDiscount').value='0';
  const t=quoteTotals();
  const disc=Math.max(0,t.grossPaise-target);
  $('#qExtraDiscount').value=String(paiseToRupees(disc));
  renderQuoteSummary();
}
function renderFrequentItems(){
  const bar=$('#qFrequentBar');if(!bar)return;
  const stars=getDadStars();
  const starred=stars.map(id=>products.find(p=>p.id===id)).filter(Boolean);
  const picks=starred.length?starred:products.filter(p=>isListed(p)&&!p.pricePending).slice(0,8);
  bar.innerHTML=picks.map(p=>`<button type="button" class="quote-freq-chip" data-cat-pick="${p.id}">+ ${E((p.catalogueCode||p.name).slice(0,26))}</button>`).join('');
}
function renderSavedClients(){
  const dl=$('#qClientList');if(!dl)return;
  const seen=new Map();
  for(const q of quotesCache){const name=(q.customer_name||'').trim();if(name&&!seen.has(name.toLowerCase()))seen.set(name.toLowerCase(),{name,phone:q.customer_phone||''})}
  dl.innerHTML=[...seen.values()].map(c=>`<option value="${E(c.name)}">${c.phone?E(c.phone):''}</option>`).join('');
}
function renderQuoteItems(){
  const units=['Nos','Box','Coil','Set','Meter'];
  if(!quoteItems.length){$('#qItemsBody').innerHTML='<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--muted)">Search catalogue above or click "+ Custom item" to start building this quote.</td></tr>';renderQuoteSummary();return}
  $('#qItemsBody').innerHTML=quoteItems.map((it,i)=>{
    const linePaise=Math.round(Math.max(0,Number(it.qty)||0)*Math.max(0,Number(it.ratePaise)||0));
    const mrp=paiseToRupees(it.mrpPaise);
    const disc=it.mrpPaise>0?`<div class="quote-disc-row"><button type="button" data-quote-disc="${i}:10">-10%</button><button type="button" data-quote-disc="${i}:15">-15%</button><button type="button" data-quote-disc="${i}:20">-20%</button></div>`:'';
    return `<tr data-qrow="${i}"><td><input data-qf="section" value="${E(it.section||'')}" placeholder="General / Room"></td><td><input data-qf="name" value="${E(it.name||'')}" placeholder="Item name"><input data-qf="sku" value="${E(it.sku||'')}" placeholder="SKU / spec (optional)" style="margin-top:4px;font-size:11px"></td><td style="width:74px"><input data-qf="qty" type="number" min="0.01" step="0.01" value="${Number(it.qty)||1}"></td><td style="width:88px"><select data-qf="unit">${units.map(u=>`<option value="${u}"${it.unit===u?' selected':''}>${u}</option>`).join('')}</select></td><td style="width:105px"><input data-qf="mrp" type="number" min="0" step="0.01" value="${mrp}">${disc}</td><td style="width:110px"><input data-qf="rate" type="number" min="0" step="0.01" value="${paiseToRupees(it.ratePaise)}"></td><td style="white-space:nowrap;font-weight:600;padding-top:12px">${money(paiseToRupees(linePaise))}</td><td><button type="button" class="quote-remove-btn" data-quote-del="${i}" aria-label="Remove item">×</button></td></tr>`;
  }).join('');
  renderQuoteSummary();
}
function addQuoteProduct(productId){
  const p=products.find(x=>x.id===productId);if(!p)return;
  const v=p.variants?.[0];
  const mrpPaise=rupeesToPaise(v?.price??p.price??0);
  quoteItems.push({section:'General',name:p.name+(v?.label&&p.variants?.length>1?' — '+v.label:''),sku:v?.sku||p.catalogueCode||'',unit:'Nos',qty:1,mrpPaise,ratePaise:mrpPaise,image:p.image||''});
  $('#qCatSearch').value='';$('#qCatResults').hidden=true;
  renderQuoteItems();
}
function addCustomQuoteItem(){
  quoteItems.push({section:'General',name:'',sku:'',unit:'Nos',qty:1,mrpPaise:0,ratePaise:0,image:''});
  renderQuoteItems();
  $(`#qItemsBody [data-qrow="${quoteItems.length-1}"] [data-qf="name"]`)?.focus();
}
function newQuoteDraft(){
  pendingLeadId=null;activeQuote=null;quoteItems=[];
  $('#qBadgeNumber').textContent='New Draft';$('#qBadgeVersion').textContent='v1';$('#qReviseBtn').hidden=true;$('#qDuplicateBtn').hidden=true;$('#qRepeatBtn').hidden=true;
  $('#qCustomerName').value='';$('#qCustomerPhone').value='';$('#qPartyArea').value='';$('#qTransportNote').value='';$('#qProjectName').value='';
  $('#qValidUntil').value=defaultValidUntil();$('#qStatus').value='draft';
  $('#qGstMode').value='none';$('#qGstPct').value='18';$('#qDelivery').value='0';$('#qExtraDiscount').value='0';$('#qTargetTotal').value='';$('#qPaid').value='0';$('#qDueDate').value='';$('#qShowMrp').checked=true;
  $('#qNotes').value='';$('#qTerms').value='Prices valid until expiry date. Goods supplied against confirmed advance.';
  setQuoteStage('pending');
  renderQuotesList();renderQuoteItems();
  quoteBaseline=JSON.stringify(collectQuotePayload());
}
async function repeatLastOrderForClient(){
  const name=$('#qCustomerName').value.trim().toLowerCase();if(!name)return;
  const hit=quotesCache.find(q=>(q.customer_name||'').trim().toLowerCase()===name);if(!hit)return;
  try{
    const res=await api('/api/admin/quotes/'+encodeURIComponent(hit.id));
    const d=res.quote.data||{};
    activeQuote=null;
    quoteItems=Array.isArray(d.items)?d.items.map(it=>({...it})):[];
    $('#qBadgeNumber').textContent='New Draft';$('#qBadgeVersion').textContent='v1';$('#qReviseBtn').hidden=true;$('#qDuplicateBtn').hidden=true;
    $('#qStatus').value='draft';$('#qValidUntil').value=defaultValidUntil();$('#qPaid').value='0';$('#qDueDate').value='';
    setQuoteStage('pending');renderQuotesList();renderQuoteItems();
    quoteBaseline='';
    toast(`Loaded ${hit.customer_name}'s last order (${quoteItems.length} items) — adjust today's rates!`);
  }catch(e){toast(e.message)}
}
function duplicateQuoteDraft(){
  activeQuote=null;
  $('#qBadgeNumber').textContent='New Draft';$('#qBadgeVersion').textContent='v1';$('#qReviseBtn').hidden=true;$('#qDuplicateBtn').hidden=true;$('#qRepeatBtn').hidden=true;
  $('#qCustomerName').value='';$('#qCustomerPhone').value='';$('#qPartyArea').value='';$('#qTransportNote').value='';$('#qStatus').value='draft';$('#qValidUntil').value=defaultValidUntil();$('#qPaid').value='0';$('#qDueDate').value='';
  setQuoteStage('pending');renderQuotesList();renderQuoteItems();
  quoteBaseline='';
  toast('Copied items into a fresh draft — enter the new client name.');
  $('#qCustomerName')?.focus();
}
function renderQuotesList(){
  const box=$('#quotesList');if(!box)return;
  const term=($('#qSearchInput')?.value||'').trim().toLowerCase();
  const filtered=quotesCache.filter(q=>{
    if(quoteFilter==='pending'&&!['draft','sent'].includes(q.status))return false;
    if(quoteFilter==='approved'&&q.status!=='approved')return false;
    if(quoteFilter==='unsettled'&&q.status==='expired')return false;
    if(term&&![q.quote_number,q.customer_name,q.customer_phone,q.project_name].join(' ').toLowerCase().includes(term))return false;
    return true;
  });
  if(!filtered.length){box.innerHTML='<p style="font-size:13px;color:var(--muted);margin:0">No matching quotations found.</p>';return}
  box.innerHTML=filtered.map(q=>`<button type="button" class="quote-list-item" data-quote-open="${E(q.id)}"${activeQuote?.id===q.id?' aria-current="true"':''}><strong><span>${E(q.quote_number)}</span><span class="quote-pill ${E(q.status)}">${E(q.status)}</span></strong><span>${E(q.customer_name||'Unnamed client')}${q.project_name?' · '+E(q.project_name):''}</span><small><span>v${Number(q.version||1)}</span><b>${money(paiseToRupees(q.total_paise))}</b></small></button>`).join('');
}
let quoteStorageEnabled=false;
function setQuoteStorage(enabled){
 quoteStorageEnabled=enabled===true;
 const save=$('#qSaveBtn'),bottom=$('#qBottomSaveBtn');
 for(const btn of [save,bottom])if(btn){btn.disabled=!quoteStorageEnabled;btn.title=quoteStorageEnabled?'Save to secure storage':'Secure storage unavailable. Draft and PDF remain available.'}
 const old=$('#quoteStorageNotice');
 if(!quoteStorageEnabled&&!old&&save){const warning=document.createElement('p');warning.id='quoteStorageNotice';warning.className='notice';warning.textContent='Secure quotation storage is unavailable. You may still build a local draft, copy text or download a PDF. Nothing is saved to the shop until secure storage is configured.';save.parentElement.prepend(warning)}else if(quoteStorageEnabled)old?.remove();
}
async function loadQuotes(selectId){
  try{
    renderFrequentItems();
    const res=await api('/api/admin/quotes');
    setQuoteStorage(res.storageEnabled);
    quotesCache=res.quotes||[];
    renderQuotesList();renderSavedClients();
    if(selectId)await openQuote(selectId);
    else if(!activeQuote&&quotesCache.length)await openQuote(quotesCache[0].id);
    else if(!activeQuote)newQuoteDraft();
  }catch(e){setQuoteStorage(false);if(!activeQuote)newQuoteDraft();toast(e.message)}
}
async function openQuote(id){
  pendingLeadId=null;
  try{
    const res=await api('/api/admin/quotes/'+encodeURIComponent(id));
    const q=res.quote,d=q.data||{};
    activeQuote=q;
    quoteItems=Array.isArray(d.items)?d.items.map(it=>({...it})):[];
    $('#qBadgeNumber').textContent=q.quote_number;$('#qBadgeVersion').textContent='v'+Number(q.version||1);$('#qReviseBtn').hidden=false;$('#qDuplicateBtn').hidden=false;$('#qRepeatBtn').hidden=false;
    $('#qCustomerName').value=q.customer_name||'';$('#qCustomerPhone').value=q.customer_phone||'';$('#qPartyArea').value=d.partyArea||'';$('#qTransportNote').value=d.transportNote||'';$('#qProjectName').value=q.project_name||'';
    $('#qValidUntil').value=q.valid_until||defaultValidUntil();$('#qStatus').value=q.status||'draft';
    $('#qGstMode').value=d.gstMode==='add'?'add':d.gstMode==='inclusive'?'inclusive':'none';$('#qGstPct').value=d.gstBps?String(d.gstBps/100):'18';
    $('#qDelivery').value=String(paiseToRupees(d.deliveryPaise||0));$('#qExtraDiscount').value=String(paiseToRupees(d.extraDiscountPaise||0));$('#qTargetTotal').value='';$('#qPaid').value=String(paiseToRupees(d.paidPaise||0));$('#qDueDate').value=d.dueDate||'';$('#qShowMrp').checked=d.showMrp!==false;
    $('#qNotes').value=d.notes||'';$('#qTerms').value=d.terms||'';
    setQuoteStage(d.dispatchStage||'pending');
    renderQuotesList();renderQuoteItems();
    quoteBaseline=JSON.stringify(collectQuotePayload());
  }catch(e){toast(e.message)}
}
function collectQuotePayload(){
  const t=quoteTotals();
  return {
    id:activeQuote?.id,
    revision:activeQuote?.revision,
    customerName:$('#qCustomerName').value.trim(),
    customerPhone:$('#qCustomerPhone').value.trim(),
    partyArea:$('#qPartyArea')?.value.trim()||'',
    transportNote:$('#qTransportNote')?.value.trim()||'',
    dispatchStage:quoteStage,
    paidPaise:rupeesToPaise($('#qPaid')?.value||0),
    dueDate:$('#qDueDate')?.value||'',
    projectName:$('#qProjectName').value.trim(),
    validUntil:$('#qValidUntil').value,
    status:$('#qStatus').value,
    showMrp:$('#qShowMrp').checked,
    gstMode:t.gstMode,
    gstBps:t.gstBps,
    deliveryPaise:t.deliveryPaise,
    extraDiscountPaise:t.extraDiscountPaise,
    notes:$('#qNotes').value.trim(),
    terms:$('#qTerms').value.trim(),
    items:quoteItems.filter(it=>it.name.trim()||it.ratePaise>0).map(it=>({section:it.section||'General',name:it.name.trim()||'Custom item',sku:it.sku||'',unit:it.unit||'Nos',qty:Math.max(0.01,Number(it.qty)||1),mrpPaise:Math.max(0,Number(it.mrpPaise)||0),ratePaise:Math.max(0,Number(it.ratePaise)||0),image:it.image||''}))
  };
}
async function saveQuote(){
  if(!quoteStorageEnabled){toast('Secure storage unavailable. Download or copy the local draft instead.');return}
  const payload=collectQuotePayload();
  if(!payload.items.length){toast('Add at least one item before saving.');return}
  try{
    $('#qSaveBtn').disabled=true;
    const res=await post('/api/admin/quotes',payload);
    activeQuote=res.quote;
    quoteBaseline=JSON.stringify(collectQuotePayload());
    toast(`Saved ${res.quote.quote_number}.`);
    if(pendingLeadId){
      const leadId=pendingLeadId;pendingLeadId=null;
      try{await post('/api/admin/enquiries/'+encodeURIComponent(leadId),{status:'quoted',quoteId:res.quote.id})}catch{toast('Quotation saved. Enquiry status could not be updated; review it in Customer leads.')}
    }
    if($('#qAutoPdf')?.checked)downloadQuotePdf({deliveryOnly:false});
    await loadQuotes(res.quote.id);
  }catch(e){toast(e.message)}finally{$('#qSaveBtn').disabled=false}
}
async function reviseQuote(){
  if(!activeQuote?.id||!quoteStorageEnabled)return;
  try{
    $('#qReviseBtn').disabled=true;
    const res=await post(`/api/admin/quotes/${encodeURIComponent(activeQuote.id)}/revise`,{});
    toast(`Created revision ${res.quote.quote_number}.`);
    await loadQuotes(res.quote.id);
  }catch(e){toast(e.message)}finally{$('#qReviseBtn').disabled=false}
}
function buildQuoteWhatsAppText(){
  const t=quoteTotals(),cust=$('#qCustomerName').value.trim()||'Client',proj=$('#qProjectName').value.trim(),num=activeQuote?.quote_number||'Draft Quote';
  const lines=[`*MMK ENTERPRISES — ${num}*`,cust+(proj?` (${proj})`:''),'',...quoteItems.map((it,i)=>`${i+1}. ${it.name||'Item'} — ${it.qty} ${it.unit} × ${money(paiseToRupees(it.ratePaise))} = ${money(paiseToRupees(Math.round(it.qty*it.ratePaise)))}`),''];
  if(t.extraDiscountPaise>0)lines.push(`Special Trade Discount: −${money(paiseToRupees(t.extraDiscountPaise))}`);
  lines.push(`Estimated Total: *${money(paiseToRupees(t.totalPaise))}*${t.gstMode==='add'?' (incl. GST)':t.gstMode==='inclusive'?' (rates incl. GST)':''}`);
  if($('#qValidUntil').value)lines.push(`Valid until: ${$('#qValidUntil').value}`);
  return lines.join('\n');
}
async function copyQuoteWhatsApp(){
  try{await navigator.clipboard.writeText(buildQuoteWhatsAppText());toast('WhatsApp quote summary copied.')}catch{toast('Could not copy automatically.')}
}
function sendQuoteWhatsApp(){
  if(!quoteItems.length){toast('Add at least one item first.');return}
  let digits=($('#qCustomerPhone')?.value||'').replace(/\D/g,'');
  if(!digits){toast('Enter client phone number first (or use Copy Text).');return}
  if(digits.length===10)digits='91'+digits;
  const url=`https://wa.me/${digits}?text=${encodeURIComponent(buildQuoteWhatsAppText())}`;
  window.open(url,'_blank','noopener,noreferrer');
}
function sendQuoteWhatsAppUpdate(){
  const cust=$('#qCustomerName').value.trim()||'Sir/Madam',num=activeQuote?.quote_number||'your order',tr=$('#qTransportNote')?.value.trim();
  const t=quoteTotals(),bal=Math.max(0,t.totalPaise-rupeesToPaise($('#qPaid')?.value||0));
  const msg=quoteStage==='packed'?`Namaste ${cust}! Your MMK Enterprises order *${num}* (${quoteItems.length} items) is packed and ready for dispatch.`
    :quoteStage==='dispatched'?`Namaste ${cust}! Your MMK Enterprises order *${num}* has been dispatched${tr?' via '+tr:''}. Please confirm once received.`
    :bal>0&&quoteStage==='settled'?`Namaste ${cust}! Thank you for your business with MMK Enterprises (*${num}*).`
    :`Namaste ${cust}! Gentle follow-up on your MMK Enterprises estimate *${num}* (${money(paiseToRupees(t.totalPaise))}). Let us know when to confirm dispatch.`;
  let digits=($('#qCustomerPhone')?.value||'').replace(/\D/g,'');if(digits.length===10)digits='91'+digits;
  window.open(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`,'_blank','noopener,noreferrer');
}
function renderQuotePrintSheet({deliveryOnly=false}={}){
  const t=quoteTotals(),showMrp=!deliveryOnly&&$('#qShowMrp').checked,biz=settings||{};
  const num=activeQuote?.quote_number||'DRAFT QUOTE',ver='v'+Number(activeQuote?.version||1);
  const area=$('#qPartyArea')?.value.trim(),tr=$('#qTransportNote')?.value.trim();
  const groups=[];for(const it of quoteItems){const sec=(it.section||'General').trim()||'General';let g=groups.find(x=>x.sec===sec);if(!g){g={sec,rows:[]};groups.push(g)}g.rows.push(it)}
  const rowsHtml=groups.map(g=>`<tr class="qp-sec-row"><td colspan="${deliveryOnly?3:(showMrp?6:5)}">${E(g.sec)}</td></tr>`+g.rows.map((it,idx)=>{
    const linePaise=Math.round(Math.max(0,Number(it.qty)||0)*Math.max(0,Number(it.ratePaise)||0));
    if(deliveryOnly)return `<tr><td>${idx+1}</td><td><strong>${E(it.name||'Item')}</strong>${it.sku?`<br><small style="color:#6e6e73">${E(it.sku)}</small>`:''}</td><td class="qp-num"><strong>${Number(it.qty)||1} ${E(it.unit||'Nos')}</strong></td></tr>`;
    return `<tr><td>${idx+1}</td><td><strong>${E(it.name||'Item')}</strong>${it.sku?`<br><small style="color:#6e6e73">${E(it.sku)}</small>`:''}</td><td class="qp-num">${Number(it.qty)||1} ${E(it.unit||'Nos')}</td>${showMrp?`<td class="qp-num" style="color:#6e6e73">${it.mrpPaise>0?money(paiseToRupees(it.mrpPaise)):'—'}</td>`:''}<td class="qp-num">${money(paiseToRupees(it.ratePaise))}</td><td class="qp-num"><strong>${money(paiseToRupees(linePaise))}</strong></td></tr>`;
  }).join('')).join('');
  $('#quotePrintSheet').innerHTML=`<div class="qp-head"><div class="qp-brand"><svg viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="14" fill="#0a0b0e"/><path d="M11 49V15h7.5L28 31.5 37.5 15H45v15.5l-6 5.5V26.2L29.5 41h-3L17 26.2V49H11Z" fill="#fff"/><path d="M39 36.5 46.2 49H53L43.5 32.5 39 36.5Z" fill="#fff" fill-opacity=".88"/><path d="M26 45.5 47.5 24l-4.5-1.4L55 15l-4.2 13.8-2.4-4-20.4 23.2-2-2.5Z" fill="#0071e3"/></svg><div><h1>MMK ENTERPRISES</h1><small>${E(biz.tagline||'ARCHITECTURAL ELECTRICALS & LIGHTING')}</small><p style="margin:4px 0 0;font-size:9px;color:#555">${E([biz.address,biz.phone,biz.email].filter(Boolean).join(' · '))}</p></div></div><div class="qp-doc-meta"><span class="qp-doc-tag">${deliveryOnly?'DELIVERY / DISPATCH SLIP — NOT A TAX INVOICE':'ESTIMATED QUOTATION — NOT A TAX INVOICE'}</span><h2>${E(num)} · ${E(ver)}</h2><p>Date: ${new Date().toLocaleDateString('en-IN')}</p>${deliveryOnly?(tr?`<p>Transport: ${E(tr)}</p>`:''):`<p>Valid Until: ${E($('#qValidUntil').value||'—')}</p>`}</div></div><div class="qp-client-grid"><div><h4>${deliveryOnly?'Deliver To':'Prepared For'}</h4><p><strong>${E($('#qCustomerName').value||'Valued Client')}</strong></p><p>${E([$('#qCustomerPhone').value,area].filter(Boolean).join(' · '))}</p></div><div><h4>${deliveryOnly?'Dispatch Reference':'Project / Site Reference'}</h4><p><strong>${E($('#qProjectName').value||'Custom Electrical & Lighting Supply')}</strong></p><p>${tr?'Transport: '+E(tr):'Status: '+E($('#qStatus').value.toUpperCase())}</p></div></div><table class="qp-table"><thead><tr><th style="width:28px">#</th><th>Description &amp; Specification</th><th class="qp-num">Qty</th>${deliveryOnly?'':`${showMrp?'<th class="qp-num">Ref. MRP</th>':''}<th class="qp-num">Quoted Rate</th><th class="qp-num">Amount</th>`}</tr></thead><tbody>${rowsHtml}</tbody></table><div class="qp-foot-grid"><div class="qp-notes">${$('#qNotes').value.trim()?`<h4>Project Notes</h4><p>${E($('#qNotes').value)}</p>`:''}${!deliveryOnly&&$('#qTerms').value.trim()?`<h4>Terms &amp; Conditions</h4><p>${E($('#qTerms').value)}</p>`:''}</div>${deliveryOnly?`<div class="qp-totals"><div class="qp-tot-row grand"><span>Total Line Items</span><span>${quoteItems.length}</span></div></div>`:`<div class="qp-totals"><div class="qp-tot-row"><span>Items Subtotal</span><span>${money(paiseToRupees(t.subtotalPaise))}</span></div><div class="qp-tot-row"><span>GST</span><span>${t.gstMode==='add'?money(paiseToRupees(t.taxPaise))+' ('+(t.gstBps/100)+'%)':'Included'}</span></div>${t.deliveryPaise>0?`<div class="qp-tot-row"><span>Delivery / Freight</span><span>${money(paiseToRupees(t.deliveryPaise))}</span></div>`:''}${t.extraDiscountPaise>0?`<div class="qp-tot-row"><span>Trade Discount / Round-off</span><span>−${money(paiseToRupees(t.extraDiscountPaise))}</span></div>`:''}<div class="qp-tot-row grand"><span>Estimated Total</span><span>${money(paiseToRupees(t.totalPaise))}</span></div>${showMrp&&t.savingsPaise>0?`<div class="qp-savings"><span>Total Client Savings</span><span>${money(paiseToRupees(t.savingsPaise))}</span></div>`:''}</div>`}</div><div class="qp-sign"><span>Prepared by MMK Enterprises</span><span>${deliveryOnly?'Receiver Stamp &amp; Signature':'Authorized Signatory'}</span></div>`;
}
function downloadQuotePdf({deliveryOnly=false}={}){
  if(!quoteItems.length){toast('Add at least one item first.');return}
  if(!window.MMKQuotePDF){toast('PDF generator is still loading.');return}
  const biz=settings||{};
  window.MMKQuotePDF.download({
    quoteNumber:activeQuote?.quote_number||'DRAFT-QUOTE',
    version:'v'+Number(activeQuote?.version||1),
    date:new Date().toLocaleDateString('en-IN'),
    validUntil:$('#qValidUntil')?.value||'',
    status:($('#qStatus')?.value||'draft').toUpperCase(),
    customerName:$('#qCustomerName')?.value.trim()||'Valued Client',
    customerPhone:$('#qCustomerPhone')?.value.trim()||'',
    partyArea:$('#qPartyArea')?.value.trim()||'',
    transportNote:$('#qTransportNote')?.value.trim()||'',
    projectName:$('#qProjectName')?.value.trim()||'Electrical & Lighting Supply',
    tagline:biz.tagline||'ARCHITECTURAL ELECTRICALS & LIGHTING',
    shopContact:[biz.address,biz.phone,biz.email].filter(Boolean).join(' | '),
    showMrp:Boolean($('#qShowMrp')?.checked),
    deliveryOnly,
    items:quoteItems,
    totals:quoteTotals(),
    notes:$('#qNotes')?.value.trim()||'',
    terms:$('#qTerms')?.value.trim()||''
  });
  toast('PDF downloaded.');
}
function printQuote(opts={deliveryOnly:false}){
  if(!quoteItems.length){toast('Add at least one item before printing.');return}
  renderQuotePrintSheet(opts);
  document.body.classList.add('printing-quote');
  window.print();
  setTimeout(()=>document.body.classList.remove('printing-quote'),500);
}
$('#qCatSearch')?.addEventListener('input',event=>{
  const term=event.target.value.trim().toLowerCase(),box=$('#qCatResults'),stars=new Set(getDadStars());
  if(!term){box.hidden=true;box.replaceChildren();return}
  const words=term.split(/\s+/).filter(Boolean);
  const matches=products.filter(p=>{const hay=[p.name,p.brand,p.category,p.catalogueCode,...(p.variants||[]).map(v=>(v.sku||'')+' '+(v.label||''))].join(' ').toLowerCase();return words.every(w=>hay.includes(w))}).slice(0,12);
  box.innerHTML=matches.length?matches.map(p=>`<div class="quote-cat-item"><button type="button" class="quote-cat-row" data-cat-pick="${p.id}"><span><strong>${E(p.name)}</strong><small>${E(p.brand||'MMK')}${p.catalogueCode?' · '+E(p.catalogueCode):''}</small></span><b>${money(p.variants?.[0]?.price??p.price??0)}</b></button><button type="button" class="star-btn${stars.has(p.id)?' active':''}" data-star-toggle="${p.id}" title="Pin to Dad's 1-Tap Top Items">${stars.has(p.id)?'★':'☆'}</button></div>`).join(''):'<div style="padding:10px 13px;font-size:12px;color:var(--muted)">No catalogue match — use "+ Custom item".</div>';
  box.hidden=false;
});
$('#qSearchInput')?.addEventListener('input',renderQuotesList);
$('#qCatSearch')?.addEventListener('keydown',event=>{
  if(event.key!=='Enter')return;
  event.preventDefault();
  const first=$('#qCatResults [data-cat-pick]');
  if(first)addQuoteProduct(Number(first.dataset.catPick));
});
$('#qCustomerName')?.addEventListener('input',event=>{
  const val=event.target.value.trim().toLowerCase();
  const hit=val?quotesCache.find(q=>(q.customer_name||'').trim().toLowerCase()===val):null;
  $('#qRepeatBtn').hidden=!hit;
  if(hit&&hit.customer_phone&&!$('#qCustomerPhone').value.trim())$('#qCustomerPhone').value=hit.customer_phone;
});
$('#qItemsBody')?.addEventListener('input',event=>{
  const row=event.target.closest('tr[data-qrow]');if(!row)return;
  const it=quoteItems[Number(row.dataset.qrow)],f=event.target.dataset.qf;if(!it||!f)return;
  if(f==='section'||f==='name'||f==='sku'||f==='unit')it[f]=event.target.value;
  else if(f==='qty')it.qty=Math.max(0,Number(event.target.value)||0);
  else if(f==='mrp')it.mrpPaise=rupeesToPaise(event.target.value);
  else if(f==='rate')it.ratePaise=rupeesToPaise(event.target.value);
  const lineCell=row.children[6];
  if(lineCell)lineCell.textContent=money(paiseToRupees(Math.round(Math.max(0,it.qty)*Math.max(0,it.ratePaise))));
  renderQuoteSummary();
});
$('#qItemsBody')?.addEventListener('change',event=>{if(event.target.dataset.qf==='unit'){const row=event.target.closest('tr[data-qrow]');if(row&&quoteItems[Number(row.dataset.qrow)])quoteItems[Number(row.dataset.qrow)].unit=event.target.value}});
for(const id of ['#qGstMode','#qGstPct','#qDelivery','#qExtraDiscount','#qShowMrp'])$(id)?.addEventListener('input',renderQuoteSummary);
$('#qPaid')?.addEventListener('input',updateBalanceBadge);

async function quickChangePhoto(id,btn){const p=products.find(x=>x.id===id);if(!p)return;const inp=document.createElement('input');inp.type='file';inp.accept='image/jpeg,image/png,image/webp,image/*';inp.onchange=async()=>{const file=inp.files?.[0];if(!file)return;if(btn){btn.disabled=true;btn.textContent='...'}try{const ready=await preparePhoto(file);const res=await fetch('/api/admin/upload',{method:'POST',headers:{'content-type':ready.type,'x-mmk-csrf':csrf()},body:ready});const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not upload photo.');const saved=await post(`/api/admin/products/${id}/quick`,{image:data.url,revision:p.revision,inventoryVersion:p.inventoryVersion});const idx=products.findIndex(x=>x.id===id);if(idx>=0&&saved.product)products[idx]=saved.product;renderProducts();toast('Photo updated!')}catch(e){toast(e.message||'Could not update photo.')}finally{if(btn){btn.disabled=false;btn.textContent='Photo'}}};inp.click()}

async function quickDeleteProduct(id,btn){const p=products.find(x=>x.id===id);if(!p)return;if(!await confirmAction('Delete this product?','Remove "'+p.name+'" permanently?','Delete product'))return;if(btn){btn.disabled=true;btn.textContent='...'}try{await post(`/api/admin/products/${id}/delete`,{});products=products.filter(x=>x.id!==id);renderProducts();toast('Product deleted.')}catch(e){toast(e.message||'Could not delete product.')}finally{if(btn){btn.disabled=false;btn.textContent='Delete'}}}

function applyQuoteBulkDiscount(){const pct=Number($('#qBulkDiscPct')?.value);if(!Number.isFinite(pct)||pct<0||pct>90){toast('Enter a discount between 0% and 90%.');return}if(!quoteItems.length){toast('Add items to the quote first.');return}for(const it of quoteItems){if(it.mrpPaise>0)it.ratePaise=Math.round(it.mrpPaise*(100-pct)/100)}renderQuoteItems();toast(`Applied ${pct}% off MRP across ${quoteItems.length} item(s).`)}
function importProductsFromCsv(){const inp=document.createElement('input');inp.type='file';inp.accept='.csv,text/csv';inp.onchange=async()=>{const file=inp.files?.[0];if(!file)return;const text=await file.text();const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);let updated=0,skipped=0;for(const line of lines){const parts=line.split(',').map(s=>s.trim().replace(/^"|"$/g,''));if(parts.length<2)continue;const key=parts[0].toLowerCase();if(key==='sku'||key==='code'||key==='id')continue;const p=products.find(x=>String(x.id)===key||String(x.catalogueCode||'').toLowerCase()===key||(x.variants||[]).some(v=>String(v.sku||'').toLowerCase()===key));if(!p){skipped++;continue}const price=Number(parts[1]),stock=parts[2]!==undefined?Math.trunc(Number(parts[2])):Number(p.stock)||0;if(!Number.isFinite(price)||price<0){skipped++;continue}try{const res=await post(`/api/admin/products/${p.id}/quick`,{revision:p.revision,inventoryVersion:p.inventoryVersion,price,stock:Math.max(0,stock),pricePending:p.pricePending});const idx=products.findIndex(x=>x.id===p.id);if(idx>=0&&res.product)products[idx]=res.product;updated++}catch{skipped++}}renderProducts();toast(`CSV import done: ${updated} updated, ${skipped} skipped.`)};inp.click()}

async function shareQuotePdf(){if(!quoteItems.length){toast('Add at least one item first.');return}if(!window.MMKQuotePDF){toast('PDF generator is still loading.');return}const biz=settings||{};const qNum=activeQuote?.quote_number||'MMK-Quote';const cfg={quoteNumber:qNum,version:'v'+Number(activeQuote?.version||1),date:new Date().toLocaleDateString('en-IN'),validUntil:$('#qValidUntil')?.value||'',status:($('#qStatus')?.value||'draft').toUpperCase(),customerName:$('#qCustomerName')?.value.trim()||'Valued Client',customerPhone:$('#qCustomerPhone')?.value.trim()||'',partyArea:$('#qPartyArea')?.value.trim()||'',transportNote:$('#qTransportNote')?.value.trim()||'',projectName:$('#qProjectName')?.value.trim()||'Electrical & Lighting Supply',tagline:biz.tagline||'ARCHITECTURAL ELECTRICALS & LIGHTING',shopContact:[biz.address,biz.phone,biz.email].filter(Boolean).join(' | '),showMrp:Boolean($('#qShowMrp')?.checked),deliveryOnly:false,items:quoteItems,totals:quoteTotals(),notes:$('#qNotes')?.value.trim()||'',terms:$('#qTerms')?.value.trim()||''};const blob=window.MMKQuotePDF.blob?window.MMKQuotePDF.blob(cfg):null;const fname=String(qNum).replace(/[^a-zA-Z0-9_-]+/g,'-')+'.pdf';const file=blob?new File([blob],fname,{type:'application/pdf'}):null;if(file&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({title:'MMK Quote '+qNum,files:[file]});return}catch(e){if(e?.name==='AbortError')return}}downloadQuotePdf({deliveryOnly:false})}
