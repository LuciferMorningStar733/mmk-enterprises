import { InputError } from './payment-core.mjs';

const prefix='mmk-v1.';
export function hasCustomerKey(secret){
 try{return typeof secret==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(secret)&&atob(secret).length===32}catch{return false}
}
const encode=bytes=>btoa(String.fromCharCode(...bytes));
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
