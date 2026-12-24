import test from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {hashAdminPassword,verifyAdminPassword,adminPasswordNeedsUpgrade,handleAdminAuth,trustedAdminIp} from '../lib/admin-auth.mjs';
import {DatabaseSync} from 'node:sqlite';

// Synthetic fixtures only; none of these are user credentials.
test('password hashes match independent native PBKDF2 at 100,000 iterations',async()=>{
 for(const password of ['test-only Maple river 49!', 'test-only cafe\u0301 river 🌿 49!']){
  const encoded=await hashAdminPassword(password),[scheme,cost,salt,key]=encoded.split('$');
  assert.equal(scheme,'pbkdf2-sha256');assert.equal(cost,'100000');
  const expected=pbkdf2Sync(password.normalize('NFC'),Buffer.from(salt,'base64'),100000,32,'sha256');
  assert.equal(Buffer.from(key,'base64').toString('hex'),expected.toString('hex'));
  const legacySalt=Buffer.alloc(16,7),legacyKey=pbkdf2Sync(password.normalize('NFC'),legacySalt,600000,32,'sha256');
  const legacy=`pbkdf2-sha256$600000$${legacySalt.toString('base64')}$${legacyKey.toString('base64')}`;
  assert.equal(await verifyAdminPassword(password,legacy),true);
 }
});

test('strong-password policy preserves existing 100k credentials and supports staged rehash',async()=>{
 const legacyPassword='Old test 42!',legacySalt=Buffer.alloc(16,4),legacyKey=pbkdf2Sync(legacyPassword,legacySalt,100000,32,'sha256');
 const legacy=`pbkdf2-sha256$100000$${legacySalt.toString('base64')}$${legacyKey.toString('base64')}`;
 assert.equal(await verifyAdminPassword(legacyPassword,legacy),true);
 await assert.rejects(hashAdminPassword(legacyPassword),/15–128/);
 const env={STORE_ADMIN_KDF_ITERATIONS:'600000',STORE_ADMIN_TRUSTED_PROXY:'cloudflare'};
 assert.equal(adminPasswordNeedsUpgrade(legacy,env),true);
 assert.equal(adminPasswordNeedsUpgrade(legacy,{}),false);
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('CREATE TABLE limits(id TEXT PRIMARY KEY,count INTEGER,expires INTEGER)');
 try{
  sqlite.exec(readFileSync(new URL('../drizzle/0005_silly_shape.sql',import.meta.url),'utf8'));
  sqlite.prepare("INSERT INTO admin_users(id,username,display_name,role,password_hash,created_at) VALUES('synthetic','test-admin','Synthetic','manager',?,?)").run(legacy,Date.now());
  const db={prepare(sql){return{bind(...args){return{first:async()=>sqlite.prepare(sql).get(...args),run:async()=>sqlite.prepare(sql).run(...args)}}}}};
  const req=new Request('https://store.example/api/admin/auth/login',{method:'POST',headers:{'cf-connecting-ip':'192.0.2.1'}});
  const result=await handleAdminAuth(req,env,db,async()=>({data:{username:'test-admin',password:legacyPassword}}),(data,status,headers)=>Response.json(data,{status,headers}));
  assert.equal(result.status,200);assert.match(result.headers.get('set-cookie'),/__Host-mmk_admin=/);
  const upgraded=sqlite.prepare("SELECT password_hash,version FROM admin_users WHERE id='synthetic'").get();
  assert.match(upgraded.password_hash,/^pbkdf2-sha256\$600000\$/);
  assert.equal(upgraded.version,1);
  assert.equal(await verifyAdminPassword(legacyPassword,upgraded.password_hash),true);
  assert.equal(await verifyAdminPassword('wrong legacy password',upgraded.password_hash),false);
  assert.equal(adminPasswordNeedsUpgrade(upgraded.password_hash,env),false);
 }finally{sqlite.close()}
});

test('admin proxy configuration never trusts caller-supplied forwarding chains',()=>{
 const req=new Request('https://store.example/api/admin/auth/login',{headers:{'cf-connecting-ip':'192.0.2.2','x-nf-client-connection-ip':'203.0.113.3','x-forwarded-for':'198.51.100.4'}});
 assert.equal(trustedAdminIp(req,{STORE_ADMIN_TRUSTED_PROXY:'cloudflare'}),'192.0.2.2');
 assert.equal(trustedAdminIp(req,{STORE_ADMIN_TRUSTED_PROXY:'netlify'}),'203.0.113.3');
 const forged=new Request(req.url,{headers:{'x-forwarded-for':'198.51.100.4','x-nf-client-connection-ip':'203.0.113.3'}});
 assert.equal(trustedAdminIp(forged,{STORE_ADMIN_TRUSTED_PROXY:'cloudflare'}),'local');
 assert.equal(trustedAdminIp(new Request(req.url,{headers:{'x-forwarded-for':'198.51.100.4'}}),{}),'local');
});

test('Worker password setup and verification work with the production native iteration cap',async()=>{
 const require=createRequire(import.meta.resolve('wrangler'));
 const {build}=require('esbuild'),{Miniflare}=require('miniflare');
 const root=fileURLToPath(new URL('..',import.meta.url));
 const bundle=await build({absWorkingDir:root,bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022',stdin:{resolveDir:root,sourcefile:'password-runtime-worker.mjs',contents:`
  import {pbkdf2} from 'node:crypto';
  import {hashAdminPassword,verifyAdminPassword} from './lib/admin-auth.mjs';
  export default {async fetch(){
   const cap=await new Promise(resolve=>pbkdf2('synthetic-only',new Uint8Array(16),600000,32,'sha256',error=>resolve(error?.name)));
   const password='test-only Worker river 72!';
   const hash=await hashAdminPassword(password);
   return Response.json({cap,correct:await verifyAdminPassword(password,hash),incorrect:await verifyAdminPassword('test-only incorrect river 73!',hash),iterations:hash.split('$')[1]});
  }};`},plugins:[{name:'production-pbkdf2-cap',setup(builder){
  builder.onResolve({filter:/^node:crypto$/},args=>args.namespace==='production-crypto'?{path:'node:crypto',external:true}:{path:'node:crypto',namespace:'production-crypto'});
  builder.onLoad({filter:/.*/,namespace:'production-crypto'},()=>({loader:'js',contents:`
   import {pbkdf2 as nativePbkdf2,timingSafeEqual} from 'node:crypto';
   export {timingSafeEqual};
   export function pbkdf2(password,salt,iterations,length,digest,callback){
    if(iterations>100000){callback(new DOMException('iteration counts above 100000 are not supported','NotSupportedError'));return;}
    return nativePbkdf2(password,salt,iterations,length,digest,callback);
   }`}));
 }}]});
 const runtime=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat']});
 try{const response=await runtime.dispatchFetch('https://password-runtime.test/');assert.equal(response.status,200);assert.deepEqual(await response.json(),{cap:'NotSupportedError',correct:true,incorrect:false,iterations:'100000'})}finally{await runtime.dispose()}
});

test('leaving account setup clears passwords even when Show password is on',()=>{
 const source=readFileSync(new URL('../public/manager-auth.js',import.meta.url),'utf8'),tree=ts.createSourceFile('manager-auth.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 const statement=tree.statements.find(node=>ts.isExpressionStatement(node)&&ts.isCallExpression(node.expression)&&node.expression.expression.getText(tree)==='addEventListener'&&node.expression.arguments[0]?.text==='pagehide');
 const login={type:'text',value:'synthetic login only'},password={type:'text',value:'synthetic setup only'},confirm={type:'password',value:'synthetic setup only'};let handler;
 const forms={'#loginForm':{reset(){login.value=''}},'#activateForm':{reset(){password.value='';confirm.value=''}}};
 const context=vm.createContext({invitationToken:'synthetic token only',q:selector=>forms[selector],document:{querySelectorAll:()=>[login,password,confirm].filter(field=>field.type==='password')},addEventListener:(name,callback)=>{handler=callback}});
 vm.runInContext(statement.getText(tree),context);handler();assert.equal(context.invitationToken,'');assert.equal(login.value,'');assert.equal(password.value,'');assert.equal(confirm.value,'');
});
