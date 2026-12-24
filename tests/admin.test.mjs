import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {hashAdminPassword,verifyAdminPassword,resolveAdmin} from '../lib/admin-auth.mjs';
import {catalogueDownload,validateCataloguePdf} from '../lib/catalogue-docs.mjs';
const PASSWORD='test-only River cypress 64!';
const ORIGIN='https://store.example';

test('manager passwords use unique salted verifiers and reject malformed/weak passwords',async()=>{
 const a=await hashAdminPassword(PASSWORD),b=await hashAdminPassword(PASSWORD);
 assert.match(a,/^pbkdf2-sha256\$100000\$/);assert.notEqual(a,b);assert.ok(!a.includes(PASSWORD));
 assert.equal(await verifyAdminPassword(PASSWORD,a),true);assert.equal(await verifyAdminPassword('incorrect but long password',a),false);assert.equal(await verifyAdminPassword(PASSWORD,'corrupt'),false);
 for(const weak of ['short','passwordpassword','aaaaaaaaaaaaaaaa','hello\nworld long enough'])await assert.rejects(hashAdminPassword(weak));
});

test('manual admin lifecycle enforces invitations, roles, CSRF, publishing, recovery and session revocation',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 for(const entry of JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries)sqlite.exec(readFileSync(new URL('../drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
 class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args}bind(...args){return new Statement(this.sql,args)}async first(){return sqlite.prepare(this.sql).get(...this.args)||null}async all(){return{results:sqlite.prepare(this.sql).all(...this.args)}}async run(){return sqlite.prepare(this.sql).run(...this.args)}}
 const db={prepare:sql=>new Statement(sql),batch:async list=>{sqlite.exec('BEGIN');try{const r=[];for(const s of list)r.push(await s.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
 const files=new Map(),env={DB:db,STORE_HOSTED_AUTH:'chatgpt',STORE_OWNER_USER_ID:'test-owner',STORE_LIVE_ENABLED:'false',BUCKET:{put:async(key,bytes)=>{files.set(key,bytes)},get:async key=>files.has(key)?{body:files.get(key)}:null}};
 globalThis.__mmkAdminEnv=env;globalThis.__mmkAdminCatalogue=JSON.parse(readFileSync(new URL('../catalogue.json',import.meta.url)));globalThis.__mmkAdminBusiness=JSON.parse(readFileSync(new URL('../business.json',import.meta.url)));
 let source=readFileSync(new URL('../lib/store-api.ts',import.meta.url),'utf8').replace("import { env } from 'cloudflare:workers';","const env=globalThis.__mmkAdminEnv;").replace("import fallbackCatalogue from '../catalogue.json';","const fallbackCatalogue=globalThis.__mmkAdminCatalogue;").replace("import fallbackBusiness from '../business.json';","const fallbackBusiness=globalThis.__mmkAdminBusiness;").replace("import { securityHeaders } from './security';","const securityHeaders={'X-Content-Type-Options':'nosniff'};").replace(/'\.\/(payment-core|session|image-validation|customer-vault|admin-auth|catalogue-docs|website-editor)\.mjs'/g,(_,name)=>JSON.stringify(new URL('../lib/'+name+'.mjs',import.meta.url).href));
 mkdirSync(new URL('../outputs',import.meta.url),{recursive:true});const generated=new URL('../outputs/admin-api-test.mjs',import.meta.url);writeFileSync(generated,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);const{handle}=await import(generated.href);
 const owner={'oai-authenticated-user-id':'test-owner'};
 function client(headers={}){return{cookie:'',csrf:'',headers}}
 const root=client(owner),editor=client(),manager=client(),anonymous=client();
 const call=async(who,path,method='GET',data,extra={},raw=false)=>{
  const r=await handle(new Request(ORIGIN+path,{method,headers:{...who.headers,Cookie:who.cookie,...(method==='GET'?{}:{Origin:ORIGIN,'Content-Type':'application/json',...(who.csrf?{'X-MMK-CSRF':who.csrf}:{})}),...extra},...(data!==undefined?{body:raw?data:JSON.stringify(data)}:{})}));
  const set=r.headers.get('set-cookie');if(set?.startsWith('__Host-mmk_admin='))who.cookie=set.split(';')[0];
  const type=r.headers.get('content-type');return{status:r.status,body:type?.includes('json')?await r.json():await r.text(),headers:r.headers};
 };
 async function refresh(who){const r=await call(who,'/api/admin/auth/me');who.csrf=r.body.csrfToken;return r}
 async function invite(username,role){const r=await call(root,'/api/admin/accounts','POST',{name:username,username,role});assert.equal(r.status,200);return{...r.body,token:r.body.setupPath.split('=')[1]}}
 async function activate(who,inv){const r=await call(who,'/api/admin/auth/activate','POST',{token:inv.token,password:PASSWORD});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/__Host-mmk_admin=.*; Path=\/; Secure; HttpOnly; SameSite=Strict/);await refresh(who);return r}
 try{
  assert.equal((await call(anonymous,'/api/admin/accounts')).status,401);
  assert.equal((await call(root,'/api/admin/accounts','POST',{name:'No origin',username:'noorigin',role:'manager'},{Origin:'https://evil.example'})).status,403);
  const inv=await invite('catalogue-dad','catalogue');
  const stored=sqlite.prepare('SELECT * FROM admin_users WHERE id=?').get(inv.account.id);assert.equal(stored.password_hash,null);assert.notEqual(stored.invite_hash,inv.token);
  assert.equal((await call(anonymous,'/api/admin/auth/invite','POST',{token:'x'.repeat(64)})).status,410);
  assert.equal((await call(anonymous,'/api/admin/auth/invite','POST',{token:inv.token})).body.username,'catalogue-dad');
  assert.equal((await call(anonymous,'/api/admin/auth/activate','POST',{token:inv.token,password:'short'})).status,400);
  await activate(editor,inv);
  assert.equal((await call(anonymous,'/api/admin/auth/activate','POST',{token:inv.token,password:PASSWORD})).status,410);
  const session=sqlite.prepare('SELECT * FROM admin_sessions WHERE user_id=?').get(inv.account.id);assert.notEqual(session.id,editor.cookie.split('=')[1]);
  assert.equal((await refresh(editor)).body.capabilities.orders,false);
  for(const path of ['/api/admin/settings','/api/admin/orders','/api/admin/export','/api/admin/accounts','/api/admin/activity'])assert.equal((await call(editor,path)).status,403,path);
  assert.equal((await call(editor,'/api/admin/products')).status,200);
  assert.equal((await call(client(),'/api/admin/website-editor')).status,403);
  assert.equal((await call(editor,'/api/admin/website-editor')).body.enabled,false);
  assert.equal((await call(editor,'/api/admin/website-editor/plan','POST',{target:'product',id:0,prompt:'Rewrite the description'},{'X-MMK-CSRF':'forged'})).status,403);
  assert.equal((await call(editor,'/api/admin/website-editor/plan','POST',{target:'product',id:0,prompt:'Rewrite the description'})).status,503);
  env.STORE_AI_ENABLED='true';env.OPENAI_API_KEY='test-placeholder-only';
  assert.equal((await call(editor,'/api/admin/website-editor/plan','POST',{target:'shop',prompt:'Make it darker'})).status,403);
  delete env.STORE_AI_ENABLED;delete env.OPENAI_API_KEY;
  const draft={id:null,name:'Test manual lamp',brand:'',category:'',slug:'test-manual-lamp',price:0,stock:0,variants:[],images:[],draft:true,url:'',specs:{},sellingPoint:'A useful test selling point',features:['Test feature'],longDescription:'A detailed product story for this test.',buyingNotes:'Confirm the exact selection.'};
  assert.equal((await call(editor,'/api/admin/products','POST',draft,{'X-MMK-CSRF':''})).status,403);
  assert.equal((await call(editor,'/api/admin/products','POST',draft,{'X-MMK-CSRF':'forged'})).status,403);
  let r=await call(editor,'/api/admin/products','POST',draft);assert.equal(r.status,200);let product=r.body.product;assert.equal(product.sellingPoint,draft.sellingPoint);assert.deepEqual(product.features,draft.features);assert.equal(product.longDescription,draft.longDescription);assert.equal((await call(editor,'/api/admin/products','POST',{...product,features:['x'.repeat(201)]})).status,400);
  assert.equal((await call(anonymous,'/api/config')).body.products.some(p=>p.id===product.id),false);
  assert.equal((await call(editor,'/api/admin/products','POST',{...product,draft:false})).status,400);
  r=await call(editor,'/api/admin/products','POST',{...product,draft:false,brand:'Test brand',category:'Lighting',price:199,variants:[],images:['/assets/p0.jpg']});assert.equal(r.status,200);product=r.body.product;assert.equal(product.variants.length,1);
  assert.equal((await call(anonymous,'/api/config')).body.products.find(p=>p.id===product.id).price,199);
  assert.equal((await call(editor,'/api/admin/products','POST',{...product,catalogueId:undefined,sourcePdf:'/catalogues/00000000-0000-4000-8000-000000000000.pdf'})).status,400);
  r=await call(editor,'/api/admin/products','POST',{...product,archived:true});assert.equal(r.status,200);const hidden=r.body.product;
  assert.equal((await call(editor,'/api/admin/products','POST',{...product,name:'Stale overwrite'})).status,409);
  assert.equal((await call(anonymous,'/api/config')).body.products.some(p=>p.id===product.id),false);
  r=await call(editor,'/api/admin/products','POST',{...hidden,archived:false});assert.equal(r.status,200);product=r.body.product;
  const pdf=new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< >>\n%%EOF\n');
  assert.equal((await call(editor,'/api/admin/catalogues/upload','POST',pdf,{'Content-Type':'text/html'},true)).status,415);
  assert.equal((await call(editor,'/api/admin/catalogues/upload','POST',pdf,{'Content-Type':'application/pdf','X-MMK-CSRF':''},true)).status,403);
  assert.throws(()=>validateCataloguePdf(new TextEncoder().encode('%PDF-1.7\n1 0 obj << /JavaScript (alert) >> endobj\n%%EOF\n')));
  r=await call(editor,'/api/admin/catalogues/upload','POST',pdf,{'Content-Type':'application/pdf'},true);assert.equal(r.status,200);let document=r.body.catalogue;
  assert.equal((await catalogueDownload(new Request(ORIGIN+document.url),env,db)).status,404);
  assert.equal((await call(editor,'/api/admin/catalogues/'+document.id+'/download')).status,200);
  assert.equal((await call(anonymous,'/api/config')).body.catalogues.some(d=>d.id===document.id),false);
  assert.equal((await call(editor,'/api/admin/products','POST',{...product,catalogueId:document.id})).status,400);
  r=await call(editor,'/api/admin/catalogues','POST',{...document,title:'Test supplier catalogue',brand:'Test brand',published:true});assert.equal(r.status,200);document=r.body.catalogue;
  assert.equal((await catalogueDownload(new Request(ORIGIN+document.url),env,db)).status,200);
  const publicDoc=(await call(anonymous,'/api/config')).body.catalogues.find(d=>d.id===document.id);assert.deepEqual(Object.keys(publicDoc).sort(),['brand','id','title','url']);
  assert.equal((await call(editor,'/api/admin/catalogues','POST',{...document,revision:'stale',title:'Lost change'})).status,409);
  r=await call(editor,'/api/admin/products','POST',{...product,catalogueId:document.id});assert.equal(r.status,200);product=r.body.product;
  assert.equal((await call(editor,'/api/admin/catalogues','POST',{...document,published:false})).status,409);
  const inv2=await invite('full-manager','manager');await activate(manager,inv2);
  assert.equal((await call(manager,'/api/admin/orders')).status,200);assert.equal((await call(manager,'/api/admin/settings')).status,200);assert.equal((await call(manager,'/api/admin/accounts')).status,403);assert.equal((await call(manager,'/api/admin/export')).status,403);
  const shopBefore=(await call(manager,'/api/admin/settings')).body.business;
  const appearance=await call(manager,'/api/admin/settings','POST',{revision:shopBefore.revision,heroTitle:'Welcome to our test shop',themePreset:'midnight',glowStrength:'vivid'});assert.equal(appearance.status,200);
  const shopPublic=(await call(client(),'/api/config')).body;assert.equal(shopPublic.business.heroTitle,'Welcome to our test shop');assert.equal(shopPublic.business.themePreset,'midnight');assert.equal(shopPublic.payments.enabled,false);assert.equal(shopPublic.business.revision,undefined);assert.equal(shopPublic.business.OPENAI_API_KEY,undefined);
  assert.equal((await call(manager,'/api/admin/settings','POST',{revision:shopBefore.revision,heroTitle:'Stale overwrite'})).status,409);
  assert.equal((await call(manager,'/api/admin/settings','POST',{revision:appearance.body.business.revision,themePreset:'url(https://evil.example)'})).status,400);
  const other=client();assert.equal((await call(other,'/api/admin/auth/login','POST',{username:'full-manager',password:'wrong password long'})).status,401);
  assert.equal((await call(other,'/api/admin/auth/login','POST',{username:'full-manager',password:PASSWORD})).status,200);await refresh(other);
  const oldCookie=other.cookie;
  r=await call(manager,'/api/admin/auth/password','POST',{currentPassword:PASSWORD,newPassword:'test-only New river mango 78!'});assert.equal(r.status,200);await refresh(manager);
  assert.equal((await call(other,'/api/admin/auth/me')).status,401);
  assert.equal((await call(anonymous,'/api/admin/auth/login','POST',{username:'full-manager',password:PASSWORD})).status,401);
  assert.equal((await call(anonymous,'/api/admin/auth/login','POST',{username:'full-manager',password:'test-only New river mango 78!'})).status,200);
  assert.notEqual(anonymous.cookie,oldCookie);
  // Last-seen and absolute lifetimes are enforced by the server, not the UI.
  sqlite.prepare('UPDATE admin_sessions SET expires_at=? WHERE user_id=?').run(Date.now()-1,inv.account.id);assert.equal((await call(editor,'/api/admin/auth/me')).status,401);
  assert.equal((await call(editor,'/api/admin/auth/login','POST',{username:'catalogue-dad',password:PASSWORD})).status,200);await refresh(editor);
  sqlite.prepare('UPDATE admin_sessions SET created_at=? WHERE user_id=?').run(Date.now()-8*3600000-1,inv.account.id);assert.equal((await call(editor,'/api/admin/auth/me')).status,401);
  const list=(await call(root,'/api/admin/accounts')).body.accounts;const account=list.find(a=>a.id===inv2.account.id);
  assert.equal((await call(root,'/api/admin/accounts/'+account.id,'POST',{version:account.version-1,action:'disable'})).status,409);
  assert.equal((await call(root,'/api/admin/accounts/'+account.id,'POST',{version:account.version,action:'disable'})).status,200);
  assert.equal((await call(manager,'/api/admin/auth/me')).status,401);
  assert.equal((await call(anonymous,'/api/admin/auth/login','POST',{username:'full-manager',password:'test-only New river mango 78!'})).status,401);
  let a=(await call(root,'/api/admin/accounts')).body.accounts.find(a=>a.id===account.id);
  const recovery=await call(root,'/api/admin/accounts/'+a.id,'POST',{version:a.version,action:'reset'});assert.equal(recovery.status,200);
  const reset={token:recovery.body.setupPath.split('=')[1]};await activate(manager,reset);
  assert.equal((await call(manager,'/api/admin/auth/logout','POST',{})).status,200);assert.match(manager.cookie,/__Host-mmk_admin=$/);assert.equal((await call(manager,'/api/admin/auth/me')).status,401);
  const expired=await invite('expired-account','catalogue');sqlite.prepare('UPDATE admin_users SET invite_expires=? WHERE id=?').run(Date.now()-1,expired.account.id);assert.equal((await call(anonymous,'/api/admin/auth/invite','POST',{token:expired.token})).status,410);
  // Limits are server-side, generic, and refuse attempts before another KDF.
  sqlite.prepare('DELETE FROM limits').run();let limited;for(let i=0;i<13;i++)limited=await call(client(),'\/api/admin/auth/login','POST',{username:'unknown',password:'wrong password long'});assert.equal(limited.status,429);
  assert.ok((await call(root,'/api/admin/activity')).body.activity.some(a=>a.action==='Account activated'));
  const dump=sqlite.prepare('SELECT * FROM admin_audit').all();assert.equal(JSON.stringify(dump).includes(PASSWORD),false);
 }finally{sqlite.close();delete globalThis.__mmkAdminEnv;delete globalThis.__mmkAdminCatalogue;delete globalThis.__mmkAdminBusiness}
});

test('Escape on a fresh confirmation cannot reuse a previous accepted dialog result',async()=>{
 const vm=await import('node:vm');const source=readFileSync(new URL('../public/manager.js',import.meta.url),'utf8');const tree=ts.createSourceFile('manager.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),node=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name.text==='confirmAction');
 const listeners=[];const dialog={returnValue:'confirm',innerHTML:'',addEventListener(name,fn){if(name==='close')listeners.push(fn)},showModal(){},replaceChildren(){},close(value){if(value!==undefined)this.returnValue=value;listeners.splice(0).forEach(fn=>fn())}};
 const context=vm.createContext({$:()=>dialog,E:value=>String(value)});vm.runInContext(source.slice(node.pos,node.end),context);
 const first=vm.runInContext("confirmAction('Hide product?','Review this change.','Hide')",context);assert.equal(dialog.returnValue,'');dialog.close('confirm');assert.equal(await first,true);
 const second=vm.runInContext("confirmAction('Disable account?','Review this change.','Disable')",context);assert.equal(dialog.returnValue,'');dialog.close();assert.equal(await second,false);
});

test('independent owner bootstrap rejects spoofed ChatGPT headers, enforces single owner, and blocks manager escalation',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 for(const entry of JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url))).entries)sqlite.exec(readFileSync(new URL('../drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
 class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args}bind(...args){return new Statement(this.sql,args)}async first(){return sqlite.prepare(this.sql).get(...this.args)||null}async all(){return{results:sqlite.prepare(this.sql).all(...this.args)}}async run(){return sqlite.prepare(this.sql).run(...this.args)}}
 const db={prepare:sql=>new Statement(sql),batch:async list=>{sqlite.exec('BEGIN');try{const r=[];for(const s of list)r.push(await s.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
 const secret='independent-bootstrap-secret-32chars-minimum';
 const env={DB:db,STORE_HOSTED_AUTH:'independent',STORE_OWNER_USER_ID:'spoofed-id',STORE_OWNER_EMAIL:'owner@example.test',STORE_OWNER_BOOTSTRAP_SECRET:secret,STORE_LIVE_ENABLED:'false',STORE_DATA_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64')};
 globalThis.__mmkAdminEnv=env;globalThis.__mmkAdminCatalogue=JSON.parse(readFileSync(new URL('../catalogue.json',import.meta.url)));globalThis.__mmkAdminBusiness=JSON.parse(readFileSync(new URL('../business.json',import.meta.url)));
 const generated=new URL('../outputs/admin-api-test.mjs',import.meta.url);
 const{handle}=await import(generated.href+'?independent='+Date.now());
 const call=async(who,path,method='GET',data,extra={})=>{
  const r=await handle(new Request(ORIGIN+path,{method,headers:{...(who.headers||{}),Cookie:who.cookie||'',...(method==='GET'?{}:{Origin:ORIGIN,'Content-Type':'application/json',...(who.csrf?{'X-MMK-CSRF':who.csrf}:{})}),...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})}));
  const set=r.headers.get('set-cookie');if(set?.startsWith('__Host-mmk_admin='))who.cookie=set.split(';')[0];
  const type=r.headers.get('content-type');return{status:r.status,body:type?.includes('json')?await r.json():await r.text(),headers:r.headers};
 };
 try{
  // Spoofed ChatGPT headers must be rejected on independent hosting even if STORE_OWNER_* are set.
  assert.equal((await call({headers:{'oai-authenticated-user-id':'spoofed-id','oai-authenticated-user-email':'owner@example.test'}},'/api/admin/accounts')).status,401);
  assert.equal((await call({headers:{'oai-authenticated-user-id':'spoofed-id','oai-authenticated-user-email':'owner@example.test'}},'/api/admin/orders')).status,403);
  // Wrong bootstrap secret rejected.
  assert.equal((await call({},'/api/admin/auth/bootstrap-owner','POST',{secret:'wrong-secret',name:'Owner',username:'mmk.owner',password:PASSWORD})).status,403);
  // Valid bootstrap creates the single owner and sets session cookie.
  const ownerClient={cookie:'',csrf:''};
  const boot=await call(ownerClient,'/api/admin/auth/bootstrap-owner','POST',{secret,name:'MMK Owner',username:'mmk.owner',password:PASSWORD});
  assert.equal(boot.status,200);
  const me=await call(ownerClient,'/api/admin/auth/me');ownerClient.csrf=me.body.csrfToken;
  assert.equal(me.body.user.role,'owner');assert.equal(me.body.user.mode,'password');assert.equal(me.body.capabilities.team,true);assert.equal(me.body.capabilities.export,true);
  // Second bootstrap attempt is permanently blocked (409) even with the valid secret.
  assert.equal((await call({},'/api/admin/auth/bootstrap-owner','POST',{secret,name:'Attacker',username:'attacker',password:PASSWORD})).status,409);
  // Owner can invite a manager, and manager cannot create an owner or modify/disable the owner account.
  const inv=await call(ownerClient,'/api/admin/accounts','POST',{name:'Dad',username:'amjad-9160',role:'manager'});assert.equal(inv.status,200);
  const token=inv.body.setupPath.split('=')[1];
  const dad={cookie:'',csrf:''};
  assert.equal((await call(dad,'/api/admin/auth/activate','POST',{token,password:PASSWORD})).status,200);
  const dadMe=await call(dad,'/api/admin/auth/me');dad.csrf=dadMe.body.csrfToken;
  assert.equal(dadMe.body.user.role,'manager');
  assert.equal((await call(dad,'/api/admin/accounts','POST',{name:'Rogue',username:'rogue',role:'owner'})).status,403);
  const ownerRow=sqlite.prepare("SELECT id,version FROM admin_users WHERE role='owner'").get();
  assert.equal((await call(ownerClient,'/api/admin/accounts/'+ownerRow.id,'POST',{version:ownerRow.version,action:'disable'})).status,403);
  // Manager (Dad) can create, update with optimistic revision, and revise custom quotes; catalogue role is blocked (403).
  const q1=await call(dad,'/api/admin/quotes','POST',{customerName:'Prestige Villa',customerPhone:'+91 9800000000',partyArea:'Troop Bazar',transportNote:'Auto Tempo',dispatchStage:'packed',paidPaise:40000,dueDate:'2026-12-20',projectName:'3BHK Wiring',validUntil:'2026-12-31',status:'draft',showMrp:true,gstMode:'add',gstBps:1800,deliveryPaise:50000,extraDiscountPaise:4400,items:[{section:'Living Room',name:'Legrand Switch 6A',sku:'LG-6A',unit:'Nos',qty:10,mrpPaise:10000,ratePaise:8000}]});
  assert.equal(q1.status,200);assert.equal(q1.body.quote.total_paise,140000);assert.equal(q1.body.quote.version,1);assert.equal(q1.body.quote.data.dispatchStage,'packed');assert.equal(q1.body.quote.data.paidPaise,40000);
  assert.equal((await call(dad,'/api/admin/quotes','POST',{id:q1.body.quote.id,revision:'stale-rev',customerName:'Prestige Villa',items:[{name:'X',qty:1,ratePaise:100}]})).status,409);
  const q2=await call(dad,'/api/admin/quotes/'+q1.body.quote.id+'/revise','POST',{});
  assert.equal(q2.status,200);assert.equal(q2.body.quote.version,2);assert.ok(q2.body.quote.quote_number.endsWith('-v2'));
  const catInv=await call(ownerClient,'/api/admin/accounts','POST',{name:'Cat',username:'cat-editor',role:'catalogue'});
  const cat={cookie:'',csrf:''};
  await call(cat,'/api/admin/auth/activate','POST',{token:catInv.body.setupPath.split('=')[1],password:PASSWORD});
  cat.csrf=(await call(cat,'/api/admin/auth/me')).body.csrfToken;
  assert.equal((await call(cat,'/api/admin/quotes')).status,403);
  assert.equal((await call(cat,'/api/admin/enquiries')).status,403);
  // Public storefront customer lead submission + Dad (manager) reads leads & inline quick-updates product.
  const firstProd=globalThis.__mmkAdminCatalogue.find(p=>p.id);
  const enquiryPayload={customerName:'Site Contractor',customerPhone:'9849012345',notes:'Urgent',items:[{id:firstProd.id,variantId:firstProd.variants?.[0]?.id||'default',quantity:3}]};
  assert.equal((await call({},'/api/enquiries','POST',enquiryPayload)).status,400);
  assert.equal((await call({},'/api/enquiries','POST',{...enquiryPayload,consent:true,customerPhone:'1234567890'})).status,400);
  assert.equal((await call({},'/api/enquiries','POST',{...enquiryPayload,consent:true,items:[{id:firstProd.id,variantId:'invalid-variant',quantity:1}]})).status,400);
  const enq=await call({},'/api/enquiries','POST',{...enquiryPayload,consent:true});
  const duplicate=await call({},'/api/enquiries','POST',{...enquiryPayload,consent:true});
  assert.equal(duplicate.body.id,enq.body.id);
  const storedLead=sqlite.prepare('SELECT * FROM enquiries WHERE id=?').get(enq.body.id);
  assert.equal(storedLead.customer_name,'');assert.equal(storedLead.customer_phone,'');assert.match(storedLead.items,/^mmk-v1\./);
  assert.ok(!storedLead.items.includes('Site Contractor'));
  const storedQuote=sqlite.prepare('SELECT * FROM quotations WHERE id=?').get(q1.body.quote.id);
  assert.equal(storedQuote.customer_name,'');assert.equal(storedQuote.customer_phone,'');assert.match(storedQuote.data,/^mmk-v1\./);
  assert.equal((await call(dad,'/api/admin/quotes/'+q2.body.quote.id)).body.quote.data.dispatchStage,'packed');
  assert.equal(enq.status,200);assert.equal(enq.body.saved,true);
  const leads=await call(dad,'/api/admin/enquiries');
  assert.equal(leads.status,200);assert.equal(leads.body.enquiries.length,1);assert.equal(leads.body.enquiries[0].customer_name,'Site Contractor');
  const productState=(await call(dad,'/api/admin/products')).body.products.find(p=>p.id===firstProd.id);
  const qk=await call(dad,'/api/admin/products/'+firstProd.id+'/quick','POST',{revision:productState.revision,inventoryVersion:productState.inventoryVersion,price:499,stock:12,pricePending:false});
  assert.equal(qk.status,200);assert.equal(qk.body.product.price,499);assert.equal(qk.body.product.stock,12);assert.equal(qk.body.product.approvedForSale,false);
  assert.equal((await call(dad,'/api/admin/products/'+firstProd.id+'/quick','POST',{revision:productState.revision,inventoryVersion:productState.inventoryVersion,price:1,stock:99})).status,409);
  // Owner can export and change own password in password mode.
  const backup=await call(ownerClient,'/api/admin/export');assert.equal(backup.status,200);
  assert.equal(backup.body.format,'mmk-protected-backup-v1');
  assert.match(backup.body.enquiries[0].items,/^mmk-v1\./);
  assert.ok(backup.body.quotations.every(q=>q.data.startsWith('mmk-v1.')&&!q.customer_name));
  assert.equal((await call(dad,'/api/admin/enquiries/'+enq.body.id+'/delete','POST',{confirm:enq.body.id})).status,403);
  assert.equal((await call(ownerClient,'/api/admin/enquiries/'+enq.body.id+'/delete','POST',{confirm:enq.body.id})).status,409);
  assert.equal((await call(ownerClient,'/api/admin/enquiries/'+enq.body.id,'POST',{status:'archived'})).status,200);
  assert.equal((await call(ownerClient,'/api/admin/enquiries/'+enq.body.id+'/delete','POST',{confirm:enq.body.id})).status,200);
  const newPass='test-only Independent owner 99!';
  assert.equal((await call(ownerClient,'/api/admin/auth/password','POST',{currentPassword:PASSWORD,newPassword:newPass})).status,200);
  ownerClient.csrf=(await call(ownerClient,'/api/admin/auth/me')).body.csrfToken;
  const out=await call(ownerClient,'/api/admin/auth/logout','POST',{});assert.equal(out.status,200);assert.equal(out.body.ownerSignOut,null);
 }finally{sqlite.close();delete globalThis.__mmkAdminEnv;delete globalThis.__mmkAdminCatalogue;delete globalThis.__mmkAdminBusiness}
});
