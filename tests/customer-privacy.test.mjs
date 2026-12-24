import test from 'node:test';
import assert from 'node:assert/strict';
import { protectEnquiry,revealEnquiry,protectQuote,revealQuote,enquiryId,validEnquiryPhone } from '../lib/customer-vault.mjs';
const key=Buffer.alloc(32,7).toString('base64');
const lead={id:'lead-id',customer_name:'Sample name',customer_phone:'9000000000',notes:'Private note',items:[{name:'Test item',qty:3}],status:'new'};
test('new enquiry payload is encrypted and record-bound; legacy rows remain readable',async()=>{
 const sealed=await protectEnquiry(lead,key);
 assert.equal(sealed.customer_name,'');assert.equal(sealed.customer_phone,'');assert.equal(sealed.notes,'');
 assert.deepEqual(await revealEnquiry(sealed,key),lead);
 await assert.rejects(revealEnquiry({...sealed,id:'different-id'},key));
 await assert.rejects(protectEnquiry(lead,undefined));
 assert.deepEqual(await revealEnquiry({...lead,items:JSON.stringify(lead.items)},undefined),lead);
});
test('quotation data and identifying columns are protected and can be revised with a fresh record ID',async()=>{
 const quote={id:'quote-a',customer_name:'Sample name',customer_phone:'9000000000',project_name:'Sample project',data:{items:[{name:'Test item',qty:3}],notes:'Private note'},status:'draft'};
 const sealed=await protectQuote(quote,key);
 assert.equal(sealed.customer_name,'');assert.equal(sealed.customer_phone,'');assert.equal(sealed.project_name,'');
 assert.deepEqual(await revealQuote(sealed,key),quote);
 await assert.rejects(revealQuote({...sealed,id:'quote-b'},key));
 const revision={...quote,id:'quote-b'};
 assert.deepEqual(await revealQuote(await protectQuote(revision,key),key),revision);
 await assert.rejects(protectQuote(quote,undefined));
 assert.deepEqual(await revealQuote({...quote,data:JSON.stringify(quote.data)},undefined),quote);
});
test('enquiry phone validation and keyed idempotency reject malformed input',async()=>{
 assert.equal(validEnquiryPhone('+91 (90000) 00000'),'9000000000');
 for(const input of ['1234567890','90000000000','90000abc00000',null])assert.equal(validEnquiryPhone(input),null);
 const n=await enquiryId(lead,key,1234);
 assert.match(n,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
 assert.equal(n,await enquiryId(lead,key,1235));
 assert.notEqual(n,await enquiryId({...lead,notes:'Changed'},key,1234));
 assert.notEqual(n,await enquiryId(lead,key,3600001));
 await assert.rejects(enquiryId(lead,undefined,1234));
});
