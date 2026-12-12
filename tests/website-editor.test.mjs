import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {presentationDefaults,cleanPresentation,editorContext,normalizeEditorPlan,createEditorPlan,aiEditorStatus,buildGeminiRequest} from '../lib/website-editor.mjs';
const product={id:7,name:'Fictional test lamp',brand:'Test brand',category:'Lighting',description:'A test item.',price:100,stock:3,variants:[{id:'one',price:100}],revision:'product-r1',inventoryVersion:2,customer:'PRIVATE',password:'PRIVATE'};
const business={...presentationDefaults,about:'Shop description.',revision:'shop-r1',email:'PRIVATE',phone:'PRIVATE',readyForSales:false};
const admin={id:'test-editor',capabilities:{products:true,settings:true}};
const plan=changes=>({summary:'Proposed edit',note:'',changes});

test('editor rejects code, unsafe CSS, invalid values and fields outside its scope',()=>{
 for(const input of [{heroTitle:'<script>alert(1)</script>'},{heroAccent:' '},{themePreset:'url(https://evil.example)'},{glowStrength:'unsafe'},{heroDescription:'a'.repeat(401)},{accentColor:'red'},{accentColor:'#123'},{ambientEffect:'confetti'}])assert.throws(()=>cleanPresentation(input));
 assert.deepEqual(cleanPresentation({accentColor:'#DC143C',ambientEffect:'snow'}),{accentColor:'#dc143c',ambientEffect:'snow'});
 assert.deepEqual(cleanPresentation({themePreset:'crimson',ambientEffect:'diyas'}),{themePreset:'crimson',ambientEffect:'diyas'});
 assert.deepEqual(cleanPresentation({themePreset:'ivory-noir',ambientEffect:'aurora-drift'}),{themePreset:'ivory-noir',ambientEffect:'aurora-drift'});
 assert.deepEqual(cleanPresentation({heroTitle:'Hello\nHyderabad',OPENAI_API_KEY:'ignored',readyForSales:true}),{heroTitle:'Hello\nHyderabad'});
 for(const changes of [[{field:'readyForSales',value:'true'}],[{field:'__proto__',value:'bad'}],[{field:'heroTitle',value:'One'},{field:'heroTitle',value:'Two'}]])assert.throws(()=>normalizeEditorPlan(plan(changes),'shop',null,business));
 for(const price of ['NaN','-1','1.001','1000001','Infinity','1e3'])assert.throws(()=>normalizeEditorPlan(plan([{field:'price',value:price}]),'product',product,business));
 assert.throws(()=>normalizeEditorPlan(plan([{field:'stock',value:'1.5'}]),'product',product,business));
 assert.throws(()=>normalizeEditorPlan(plan([{field:'price',value:'125'}]),'product',{...product,variants:[{},{}]},business),/several selection prices/);
 const normalized=normalizeEditorPlan(plan([{field:'price',value:'125.50'}]),'product',product,business);assert.equal(normalized.patch.price,125.5);assert.equal(normalized.patch.variants[0].price,125.5);assert.equal(normalized.revision,'product-r1');assert.equal(normalized.inventoryVersion,2);
});

test('provider gets only a selected public context, with no tools, no storage and bounded output',async()=>{
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('CREATE TABLE limits(id TEXT PRIMARY KEY,count INTEGER,expires INTEGER)');
 const db={prepare(sql){return{bind(...args){return{first:async()=>sqlite.prepare(sql).get(...args)}}}}};
 let calls=0,payload;
 const fetcher=async(url,options)=>{calls++;assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.redirect,'error');payload=JSON.parse(options.body);return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(plan([{field:'heroTitle',value:'Welcome to MMK'}]))}]}]})};
 const options={data:{target:'shop',prompt:'Change headline to Welcome to MMK'},admin,db,products:[product],business,fetcher};
 try{
  assert.equal(aiEditorStatus({}).enabled,false);
  await assert.rejects(createEditorPlan({...options,env:{}}),/secure provider connection/);assert.equal(calls,0);
  const env={STORE_AI_ENABLED:'true',OPENAI_API_KEY:'test-placeholder-only'};
  await assert.rejects(createEditorPlan({...options,env,admin:{...admin,capabilities:{settings:false}}}),/cannot edit/);assert.equal(calls,0);
  const result=await createEditorPlan({...options,env});assert.equal(result.patch.heroTitle,'Welcome to MMK');assert.equal(business.heroTitle,presentationDefaults.heroTitle);assert.equal(result.revision,'shop-r1');
  assert.equal(payload.store,false);assert.equal(payload.max_output_tokens,1800);assert.equal(payload.tools,undefined);assert.equal(payload.previous_response_id,undefined);assert.equal(JSON.stringify(payload).includes('PRIVATE'),false);assert.equal(JSON.stringify(payload).includes('test-placeholder-only'),false);
  assert.deepEqual(Object.keys(editorContext('product',product,business)).sort(),['brand','category','description','name','price','stock']);
  const failure=async()=>Response.json({error:{message:'private upstream diagnostics'}},{status:401});await assert.rejects(createEditorPlan({...options,env,fetcher:failure}),error=>!error.message.includes('diagnostics')&&error.status===502);
  await createEditorPlan({...options,env});await createEditorPlan({...options,env});await assert.rejects(createEditorPlan({...options,env}),error=>error.status===429);
  sqlite.prepare('DELETE FROM limits').run();
  // Global daily ceiling also applies when requests come from different staff accounts.
  const now=Date.now(),{digest}=await import('../lib/payment-core.mjs');sqlite.prepare('INSERT INTO limits VALUES(?,?,?)').run(await digest('mmk-ai-editor:daily:store:'+Math.floor(now/86400000)),30,now+86400000);
  await assert.rejects(createEditorPlan({...options,env,admin:{...admin,id:'other-staff'}}),/daily AI limit/);
  assert.equal(calls,3);
 }finally{sqlite.close()}
});

test('public welcome content is rendered literally and palette names are whitelisted',()=>{
 const source=readFileSync(new URL('../public/store.js',import.meta.url),'utf8'),tree=ts.createSourceFile('store.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),node=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name.text==='applyShopAppearance');
 const nodes=new Map(['shopHeroTitle','shopHeroAccent','shopHeroReflection','shopHeroDescription'].map(id=>[id,{textContent:''}]));
 const document={body:{dataset:{}},getElementById:id=>nodes.get(id)};const context=vm.createContext({document});vm.runInContext(source.slice(node.pos,node.end),context);
 context.data={themePreset:'javascript:alert(1)',glowStrength:'bad',heroTitle:'<img src=x onerror=alert(1)>',heroAccent:'Hi',heroDescription:'Plain copy'};vm.runInContext('applyShopAppearance(data)',context);
 assert.equal(document.body.dataset.palette,'dusk');assert.equal(document.body.dataset.glow,'standard');assert.equal(nodes.get('shopHeroTitle').textContent,context.data.heroTitle);assert.equal(nodes.get('shopHeroReflection').textContent,'Hi');
});

test('editor UI requires explicit Apply, discards changed prompts and preserves preview revisions',async()=>{
 class Element{
  constructor(){this.value='';this.hidden=false;this.disabled=false;this.checked=false;this.textContent='';this.innerHTML='';this.dataset={};this.listeners={}}
  addEventListener(name,fn){this.listeners[name]=fn}async fire(name){await this.listeners[name]?.({preventDefault(){},currentTarget:this})}reportValidity(){return true}focus(){}scrollIntoView(){}replaceChildren(){this.innerHTML=''}querySelector(){return new Element()}
 }
 const nodes=new Map(),get=key=>{if(!nodes.has(key))nodes.set(key,new Element());return nodes.get(key)};
 const fields=['heroTitle','heroAccent','heroDescription','themePreset','glowStrength','accentColor','surfaceTint','heroGradientFrom','heroGradientTo','ambientEffect'];const elements=fields.map(key=>get('[name='+key+']'));elements.namedItem=key=>get('[name='+key+']');get('#websiteAppearanceForm').elements=elements;
 get('#aiEditorForm').elements=['#aiTarget','#aiProduct','#aiPrompt','#aiConsent','#aiGenerate'].map(get);
 const document={querySelector:get,querySelectorAll:()=>[]},window={};const runtime=vm.createContext({document,window,addEventListener(){},matchMedia:()=>({matches:true}),console});vm.runInContext(readFileSync(new URL('../public/website-editor.js',import.meta.url),'utf8'),runtime);
 const calls=[],saved=[];let enabled=true,rev='shop-r1';
 const api=async(path,options={})=>{calls.push({path,options});if(path==='/api/admin/website-editor')return{enabled,dailyLimit:30};const value=JSON.parse(options.body);if(path.endsWith('/plan'))return normalizeEditorPlan(plan([{field:'heroTitle',value:'A reviewed headline'}]),'shop',null,{...business,revision:rev});if(path==='/api/admin/settings')return{business:{...business,...value,revision:rev='shop-r2'}};throw Error('unexpected path')};
 const setup={api,auth:{capabilities:{settings:true}},settings:business,products:[product],onSettingsSaved:value=>saved.push(value),onProductSaved(){}};
 await window.MMKWebsiteEditor.init(setup);assert.equal(get('#aiGenerate').disabled,false);
 get('#aiTarget').value='shop';get('#aiPrompt').value='Change the headline';await get('#aiEditorForm').fire('submit');assert.equal(saved.length,0);assert.equal(calls.filter(c=>c.path==='/api/admin/settings').length,0);assert.equal(get('#aiPlanPreview').hidden,false);
 // Editing an instruction invalidates its earlier preview, so Apply cannot save it.
 get('#aiPrompt').value='Different instruction';await get('#aiPrompt').fire('input');await get('#aiApply').fire('click');assert.equal(saved.length,0);
 await get('#aiEditorForm').fire('submit');await get('#aiApply').fire('click');assert.equal(saved.length,1);assert.equal(saved[0].heroTitle,'A reviewed headline');const write=calls.find(c=>c.path==='/api/admin/settings');assert.equal(JSON.parse(write.options.body).revision,'shop-r1');assert.equal(get('#aiPrompt').value,'');assert.equal(get('#aiPlanPreview').hidden,true);
 // Manual controls work while the provider is disconnected.
 enabled=false;await window.MMKWebsiteEditor.init({...setup,settings:saved[0]});assert.equal(get('#aiGenerate').disabled,true);get('[name=themePreset]').value='aurora';assert.equal(window.MMKWebsiteEditor.dirty(),true);await get('#websiteAppearanceForm').fire('submit');assert.equal(saved.length,2);assert.equal(saved[1].themePreset,'aurora');assert.equal(window.MMKWebsiteEditor.dirty(),false);
});

test('Gemini provider builds 2.5-flash JSON request, falls back on 404, supports custom themes and surfaces actionable errors',async()=>{
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('CREATE TABLE limits(id TEXT PRIMARY KEY,count INTEGER,expires INTEGER)');
 const db={prepare(sql){return{bind(...args){return{first:async()=>sqlite.prepare(sql).get(...args)}}}}};
 const reqBody=buildGeminiRequest({instructions:'Test',input:'{}',fields:['accentColor','ambientEffect']});
 assert.equal(reqBody.generationConfig.responseMimeType,'application/json');
 assert.equal(reqBody.generationConfig.thinkingConfig.thinkingBudget,0);
 const options={data:{target:'shop',prompt:'Christmas themed animated red crimson theme'},admin,db,products:[product],business};
 try{
  await assert.rejects(createEditorPlan({...options,env:{STORE_AI_ENABLED:'true'}}),err=>err.status===503&&err.message.includes('npx wrangler secret put GEMINI_API_KEY'));
  const env={STORE_AI_ENABLED:'true',GEMINI_API_KEY:'AIzaFakeSecretKey123456'};
  const urls=[];
  const fetcher404=async(url)=>{
   urls.push(url);
   if(url.includes('gemini-2.5-flash:'))return new Response('not found',{status:404});
   return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(plan([{field:'accentColor',value:'#dc143c'},{field:'ambientEffect',value:'snow'}]))}]}}]});
  };
  const res=await createEditorPlan({...options,env,fetcher:fetcher404});
  assert.equal(urls.length,2);
  assert.ok(urls[0].includes('gemini-2.5-flash:generateContent'));
  assert.ok(urls[1].includes('gemini-2.5-flash-lite:generateContent'));
  assert.equal(res.patch.accentColor,'#dc143c');
  assert.equal(res.patch.ambientEffect,'snow');
  const fetcher401=async()=>Response.json({error:{message:'API key not valid for AIzaFakeSecretKey123456'}},{status:401});
  await assert.rejects(createEditorPlan({...options,env,fetcher:fetcher401}),err=>err.status===502&&err.message.includes('Gemini API error (401)')&&!err.message.includes('AIzaFakeSecretKey123456'));
  const fetcherBadJson=async()=>Response.json({candidates:[{content:{parts:[{text:'{not valid json'}]}}]});
  await assert.rejects(createEditorPlan({...options,env,fetcher:fetcherBadJson}),err=>err.status===502&&err.message.includes('malformed JSON'));
 }finally{sqlite.close()}
});
