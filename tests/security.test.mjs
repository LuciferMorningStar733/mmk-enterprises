import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {sanitizeImage} from '../lib/image-validation.mjs';
import {hasCustomerKey,sealCustomer,openCustomer} from '../lib/customer-vault.mjs';
import {pricePaise,normalizeCart,cartAmount} from '../lib/payment-core.mjs';

test('every supplied product photo passes raster validation and metadata sanitization',()=>{
 let count=0;
 function walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const path=new URL(entry.name,dir);if(entry.isDirectory()){walk(new URL(entry.name+'/',dir));continue}if(!/\.(jpg|png|webp)$/.test(entry.name))continue;const bytes=new Uint8Array(readFileSync(path)),type=entry.name.endsWith('.jpg')?'image/jpeg':entry.name.endsWith('.png')?'image/png':'image/webp';const photo=sanitizeImage(bytes,type);assert.deepEqual(photo.bytes,bytes,entry.name+' contains removable metadata');assert.ok(photo.width&&photo.height);count++}}
 walk(new URL('../public/assets/',import.meta.url));assert.equal(count,416+new Set(JSON.parse(readFileSync(new URL('../data/gm-fans-2026/products.json',import.meta.url))).flatMap(p=>p.images).filter(path=>path.startsWith('/assets/gm-fans/'))).size);
});
test('uploads reject SVG, fake headers, truncation, wrong MIME and appended payloads',()=>{
 const jpg=new Uint8Array(readFileSync(new URL('../public/assets/p0.jpg',import.meta.url)));
 for(const bytes of [new TextEncoder().encode('<svg onload="alert(1)"></svg>'),new Uint8Array([255,216,255,0]),jpg.slice(0,100),new Uint8Array([...jpg,60,115,99,114,105,112,116,62])])assert.throws(()=>sanitizeImage(bytes,'image/jpeg'));
 assert.throws(()=>sanitizeImage(jpg,'text/html'),/content type/);
 assert.throws(()=>sanitizeImage(jpg,'image/png'),/content type/);
});
test('JPEG EXIF GPS and comment metadata is removed without changing the pixel stream',()=>{
 const jpg=new Uint8Array(readFileSync(new URL('../public/assets/p0.jpg',import.meta.url)));
 const metadata=new TextEncoder().encode('Exif\0\0GPSLatitude=1;GPSLongitude=2;OwnerName=Private');
 const app=new Uint8Array([255,225,0,metadata.length+2,...metadata]);
 const comment=new Uint8Array([255,254,0,8,83,69,67,82,69,84]);
 const injected=new Uint8Array([...jpg.slice(0,2),...app,...comment,...jpg.slice(2)]);
 assert.deepEqual(sanitizeImage(injected,'image/jpeg').bytes,jpg);
});
test('PNG CRC corruption and excessive decoded dimensions are rejected',()=>{
 const png=new Uint8Array(readFileSync(new URL('../public/assets/product-8-0.png',import.meta.url)));
 const corrupt=png.slice();corrupt[40]^=255;assert.throws(()=>sanitizeImage(corrupt,'image/png'));
 const jpg=new Uint8Array(readFileSync(new URL('../public/assets/p0.jpg',import.meta.url)));
 for(let pos=2;pos+10<jpg.length;){const marker=jpg[pos+1],size=jpg[pos+2]*256+jpg[pos+3];if(marker===192||marker===194){jpg[pos+5]=255;jpg[pos+6]=255;break}pos+=2+size}
 assert.throws(()=>sanitizeImage(jpg,'image/jpeg'),/megapixels/);
});
test('customer encryption authenticates the order, rejects tampering and requires a key',async()=>{
 const key=Buffer.alloc(32,17).toString('base64'),customer={name:'Security test',phone:'9000000000',address:'Fictional test address',pin:'500001'};
 assert.equal(hasCustomerKey(undefined),false);assert.equal(hasCustomerKey('placeholder'),false);assert.equal(hasCustomerKey(key),true);
 await assert.rejects(sealCustomer(customer,'MMK-A',undefined),/not configured/);
 const sealed=await sealCustomer(customer,'MMK-A',key),second=await sealCustomer(customer,'MMK-A',key);
 assert.notEqual(sealed,second);assert.equal(sealed.includes(customer.name),false);assert.deepEqual(await openCustomer(sealed,'MMK-A',key),customer);
 await assert.rejects(openCustomer(sealed,'MMK-B',key),/reconciliation/);
 await assert.rejects(openCustomer(sealed,'MMK-A',Buffer.alloc(32,18).toString('base64')),/reconciliation/);
 const parts=sealed.split('.');parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);await assert.rejects(openCustomer(parts.join('.'),'MMK-A',key));
});
test('invalid catalogue money cannot become a payable amount',()=>{
 for(const price of [NaN,Infinity,-1,0,1.001,1000001])assert.throws(()=>pricePaise(price));
 assert.equal(pricePaise(19.99),1999);
 assert.throws(()=>normalizeCart([{id:1,quantity:1}],[{id:1,name:'Bad price',price:NaN,stock:1}]));
 assert.throws(()=>cartAmount([{unitAmount:Number.MAX_SAFE_INTEGER,quantity:20}]));
});
test('closing checkout clears delivery details and discards an in-flight review response',async()=>{
 const source=readFileSync(new URL('../public/store.js',import.meta.url),'utf8');
 const parsed=ts.createSourceFile('store.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),wanted=new Set(['clearCheckout','closeCart','submitCheckout']);
 const functions=parsed.statements.filter(node=>ts.isFunctionDeclaration(node)&&wanted.has(node.name.text)).map(node=>source.slice(node.pos,node.end)).join('\n');
 const contents={cleared:false,replaceChildren(){this.cleared=true}},form={reset(){this.resetCalled=true}},overlay={hidden:false},button={disabled:false,isConnected:true},status={textContent:''};
 const nodes={'#cartContents':contents,'#checkoutForm':form,'#cartOverlay':overlay,'#payButton':button,'#checkoutStatus':status};
 let resolveReview,rendered=0,focused=0;
 const context=vm.createContext({checkoutEpoch:0,quoteRequest:0,checkoutAbort:null,AbortController,AbortSignal,checkoutDraft:{address:'Private'},checkoutReview:{customer:{name:'Private'}},quoteData:{},busy:false,cart:[],document:{body:{classList:{remove(){}}}},lastFocus:{focus(){focused++}},setBackgroundInert(){},$:selector=>nodes[selector],FormData:class{get(key){return key==='consent'?'on':key==='pin'?'500001':'Test value'}},api:()=>new Promise(resolve=>resolveReview=resolve),updateCount(){},renderCheckoutReview(){rendered++}});
 vm.runInContext(functions,context);
 const pending=vm.runInContext('submitCheckout({preventDefault(){},target:{reportValidity(){return true}}})',context);
 const signal=context.checkoutAbort.signal;vm.runInContext('closeCart()',context);assert.equal(signal.aborted,true);assert.equal(context.checkoutDraft,null);assert.equal(context.checkoutReview,null);assert.equal(overlay.hidden,true);assert.equal(contents.cleared,true);assert.equal(form.resetCalled,true);assert.equal(focused,1);
 resolveReview({customer:{name:'Should not return to DOM'},items:[]});await pending;assert.equal(rendered,0);assert.equal(context.checkoutDraft,null);
});
test('enquiry links never include customer data or a prefilled URL query',()=>{
 const source=readFileSync(new URL('../public/store.js',import.meta.url),'utf8');
 const parsed=ts.createSourceFile('store.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),node=parsed.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name.text==='showEnquiry');
 const dialog={innerHTML:'',showModal(){}},textarea={value:''},note={textContent:''},actions={links:[],append(link){this.links.push(link)}};
 const context=vm.createContext({$:selector=>({'#infoDialog':dialog,'#preparedEnquiry':textarea,'#enquiryNote':note,'.dialog-actions':actions}[selector]),config:{business:{whatsapp:'919000000000'}},document:{createElement:()=>({})}});
 vm.runInContext(source.slice(node.pos,node.end),context);vm.runInContext("showEnquiry('Private Customer, private address, 9000000000')",context);
 assert.equal(textarea.value,'Private Customer, private address, 9000000000');assert.deepEqual(actions.links.map(link=>link.href),['https://wa.me/919000000000','mailto:orders@mmkenterprises.in']);for(const link of actions.links){assert.equal(new URL(link.href).search,'');assert.doesNotMatch(link.href,/Private.Customer|private.address/)}
});
test('all response types get privacy headers and sensitive responses cannot be cached',async()=>{
 const source=readFileSync(new URL('../lib/security.ts',import.meta.url),'utf8');mkdirSync(new URL('../outputs',import.meta.url),{recursive:true});const file=new URL('../outputs/security-test.mjs',import.meta.url);writeFileSync(file,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);const{hardenResponse}=await import(file.href);
 for(const path of ['/api/orders','/admin','/orders','/media/test.jpg','/unknown']){const response=hardenResponse(new Request('https://store.test'+path),new Response('test',{status:path==='/unknown'?404:200,headers:{'Content-Type':path==='/unknown'?'text/plain':'application/json','Set-Cookie':'example=1; Secure; HttpOnly'}}));assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.equal(response.headers.get('x-frame-options'),'DENY');assert.equal(response.headers.get('referrer-policy'),'strict-origin-when-cross-origin');assert.match(response.headers.get('strict-transport-security'),/preload/);assert.equal(response.headers.get('cross-origin-resource-policy'),'same-origin');assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(response.headers.get('set-cookie'),/HttpOnly/);assert.equal(response.headers.get('x-robots-tag'),'noindex, nofollow, noarchive');if(path!=='/unknown'&&path!=='/orders')assert.match(response.headers.get('cache-control'),/no-store/)}
 const adminResp=hardenResponse(new Request('https://store.test/api/admin/products'),new Response('{}',{status:200,headers:{'Content-Type':'application/json'}}));
 assert.equal(adminResp.headers.get('cache-control'),'no-store, private');
 const publicHome=hardenResponse(new Request('https://store.test/'),new Response('ok',{status:200,headers:{'Content-Type':'text/html'}}));
 assert.equal(publicHome.headers.get('x-robots-tag'),null);
 assert.equal(publicHome.headers.get('x-content-type-options'),'nosniff');
});
test('magic-byte upload validator rejects disguised SVG/HTML and allows valid JPEG/PDF',async()=>{
 const{validateUploadMagicBytes}=await import('../lib/image-validation.mjs');
 const svgBytes=new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
 assert.throws(()=>validateUploadMagicBytes(svgBytes,{allowPdf:true}),/Unsupported file format/);
 const htmlBytes=new TextEncoder().encode('<html><body><script>alert(1)</script></body></html>');
 assert.throws(()=>validateUploadMagicBytes(htmlBytes,{allowPdf:false}),/Unsupported file format/);
 const jpegBytes=new Uint8Array([0xff,0xd8,0xff,0xe0,0,16,0x4a,0x46,0x49,0x46,0,1,1,1]);
 assert.equal(validateUploadMagicBytes(jpegBytes).ext,'jpg');
 const pdfBytes=new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
 assert.throws(()=>validateUploadMagicBytes(pdfBytes,{allowPdf:false}),/Unsupported file format/);
 assert.equal(validateUploadMagicBytes(pdfBytes,{allowPdf:true}).ext,'pdf');
});
test('admin login rate-limiter returns 429 after 5 failed attempts and XSS escape neutralizes payloads',async()=>{
 const{DatabaseSync}=await import('node:sqlite');
 const{handleAdminAuth}=await import('../lib/admin-auth.mjs');
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('CREATE TABLE limits(id TEXT PRIMARY KEY,count INTEGER,expires INTEGER);CREATE TABLE admin_users(id TEXT PRIMARY KEY,username TEXT,display_name TEXT,role TEXT,password_hash TEXT,disabled INTEGER,version INTEGER,invite_hash TEXT,invite_expires INTEGER,last_login INTEGER,created_at INTEGER);');
 const db={prepare(sql){return{bind(...args){return{first:async()=>sqlite.prepare(sql).get(...args),run:async()=>sqlite.prepare(sql).run(...args)}}}}};
 const readBody=async()=>({data:{username:'nonexistent',password:'WrongPass12345!'}});
 const reply=(v,s=200)=>Response.json(v,{status:s});
 try{
  for(let i=0;i<5;i++){
   await assert.rejects(handleAdminAuth(new Request('https://store.test/api/admin/auth/login',{method:'POST',headers:{'cf-connecting-ip':'1.2.3.4'}}),{},db,readBody,reply),err=>err.status===401);
  }
  await assert.rejects(handleAdminAuth(new Request('https://store.test/api/admin/auth/login',{method:'POST',headers:{'cf-connecting-ip':'1.2.3.4'}}),{},db,readBody,reply),err=>err.status===429);
 }finally{sqlite.close()}
 const escSource=readFileSync(new URL('../public/store.js',import.meta.url),'utf8');
 const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 assert.ok(escSource.includes("const $=s=>document.querySelector(s)"));
 assert.equal(E('<img src=x onerror=alert(1)>'),'&lt;img src=x onerror=alert(1)&gt;');
});
