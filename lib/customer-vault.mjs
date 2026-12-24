import { InputError } from './payment-core.mjs';

const prefix='mmk-v1.';
export function hasCustomerKey(secret){
 try{return typeof secret==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(secret)&&atob(secret).length===32}catch{return false}
}
const encode=bytes=>{let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.slice(i,i+0x8000));return btoa(binary)};
const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
async function key(secret){
 if(!hasCustomerKey(secret))throw new InputError('Protected order storage is not configured. Contact the shop.',503);
 return crypto.subtle.importKey('raw',decode(secret),'AES-GCM',false,['encrypt','decrypt']);
}
export async function sealCustomer(customer,orderId,secret){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('mmk-customer:'+orderId),tagLength:128},await key(secret),new TextEncoder().encode(JSON.stringify(customer)));
 return prefix+encode(iv)+'.'+encode(new Uint8Array(bytes));
}
export async function openCustomer(value,orderId,secret){
 // Historical plaintext records remain readable only inside existing owner /
 // session authorization. Every newly created order uses authenticated encryption.
 if(!value.startsWith(prefix))return JSON.parse(value);
 const parts=value.slice(prefix.length).split('.');
 if(parts.length!==2)throw new InputError('Order details require shop reconciliation.',503);
 try{
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(parts[0]),additionalData:new TextEncoder().encode('mmk-customer:'+orderId),tagLength:128},await key(secret),decode(parts[1]));
  return JSON.parse(new TextDecoder().decode(raw));
 }catch{throw new InputError('Order details require shop reconciliation.',503)}
}

// Quote/lead private payloads reuse the authenticated storage format with a
// distinct record type and record ID. Legacy rows remain readable by staff.
export async function protectEnquiry(row,secret){
 const {customer_name,customer_phone,notes,items,...meta}=row;
 const payload={customer_name,customer_phone,notes,items:typeof items==='string'?JSON.parse(items):items};
 return {...meta,customer_name:'',customer_phone:'',notes:'',items:await sealCustomer(payload,'enquiry:'+row.id,secret)};
}
export async function revealEnquiry(row,secret){
 if(!row.items.startsWith(prefix))return {...row,items:JSON.parse(row.items||'[]')};
 return {...row,...await openCustomer(row.items,'enquiry:'+row.id,secret)};
}
export async function protectQuote(row,secret){
 const {customer_name,customer_phone,project_name,data,...meta}=row;
 const payload={customer_name,customer_phone,project_name,data:typeof data==='string'?JSON.parse(data):data};
 return {...meta,customer_name:'',customer_phone:'',project_name:'',data:await sealCustomer(payload,'quotation:'+row.id,secret)};
}
export async function revealQuote(row,secret){
 if(!row.data.startsWith(prefix))return {...row,data:JSON.parse(row.data)};
 return {...row,...await openCustomer(row.data,'quotation:'+row.id,secret)};
}
export const isProtectedRecord=value=>typeof value==='string'&&value.startsWith(prefix);

// Normalize before signing to make an identical retry idempotent within the
// same UTC hour. UUID shape preserves the existing lead URL format. HMAC
// prevents enumerating names/telephone numbers from the stored key.
export async function enquiryId(payload,secret,now=Date.now()){
 if(!hasCustomerKey(secret))throw new InputError('Secure web enquiry storage is unavailable. Copy your request and contact the shop directly.',503);
 const k=await crypto.subtle.importKey('raw',decode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const hash=new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode('mmk-enquiry-v1:'+Math.floor(now/3600000)+':'+JSON.stringify(payload))));
 hash[6]=(hash[6]&15)|64;hash[8]=(hash[8]&63)|128;
 const hex=Array.from(hash.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
 return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}
export function validEnquiryPhone(value){
 if(typeof value!=='string'||value.length>24||!/^[+\d\-\s()]+$/.test(value))return null;
 const normalized=value.replace(/[\s()+-]/g,'');
 if(!/^(91)?[6-9]\d{9}$/.test(normalized))return null;
 return normalized.slice(-10);
}
