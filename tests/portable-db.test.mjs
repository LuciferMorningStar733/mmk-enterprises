import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createTursoD1Adapter} from '../lib/portable-db.mjs';

// Protocol-faithful local mock: run conditional Hrana batch steps against SQLite,
// including failed INSERT and transaction rollbacks, without production credentials.
test('portable batch commits only successful transactions and rolls failures back', async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE inventory(id INTEGER PRIMARY KEY, available INTEGER CHECK(available>=0)); INSERT INTO inventory VALUES(1,2)');
 const original=globalThis.fetch;
 globalThis.fetch=async(_url,opts)=>{
   const {requests}=JSON.parse(opts.body);
   assert.equal(requests[0].type,'batch');
   const {steps}=requests[0].batch;
   const step_results=[],step_errors=[];
   const condition=c=>!c||c.type==='ok'&&!!step_results[c.step]||c.type==='not'&&!condition(c.cond)||c.type==='and'&&c.conds.every(condition);
   for(const {stmt,condition:cond} of steps){
     if(!condition(cond)){step_results.push(null);step_errors.push(null);continue;}
     try{
       const bind=(stmt.args||[]).map(v=>v.type==='integer'?Number(v.value):v.value??null);
       const r=sql.prepare(stmt.sql).run(...bind);
       step_results.push({cols:[],rows:[],affected_row_count:Number(r.changes)});step_errors.push(null);
     }catch(e){step_results.push(null);step_errors.push({message:e.message})}
   }
   return Response.json({results:[{type:'ok',response:{type:'batch',result:{step_results,step_errors}}},{type:'ok',response:{type:'close'}}]});
 };
 try{
  const db=createTursoD1Adapter('https://database.example','synthetic');
  await assert.rejects(db.batch([db.prepare('UPDATE inventory SET available=1 WHERE id=1'),db.prepare('UPDATE inventory SET available=-1 WHERE id=1')]),/transaction failed/);
  assert.equal(sql.prepare('SELECT available FROM inventory').get().available,2);
  const results=await db.batch([db.prepare('UPDATE inventory SET available=? WHERE id=?').bind(1,1)]);
  assert.equal(results[0].meta.changes,1);assert.equal(sql.prepare('SELECT available FROM inventory').get().available,1);
 }finally{globalThis.fetch=original;sql.close();}
});
