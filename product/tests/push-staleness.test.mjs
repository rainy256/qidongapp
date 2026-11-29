import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../worker/index.mjs';
import {encryptSpt} from '../worker/spt.mjs';

async function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON');
 const migrations=new URL('../worker/migrations/',import.meta.url);
 for(const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort()){
  db.exec(readFileSync(new URL(file,migrations),'utf8'));
 }
 const dbAdapter={prepare(sql){
  const statement=db.prepare(sql);
  const bind=(...args)=>({
   bind,
   async first(){return statement.get(...args)??null;},
   async all(){return {results:statement.all(...args)};},
   async run(){return {meta:{changes:statement.run(...args).changes}};}
  });
  return bind();
 }};
 const env={DB:dbAdapter,SPT_ENCRYPTION_KEY:'aa'.repeat(32)};
 const base=Date.parse('2026-11-26T19:55:00+08:00');
 let now=base;t.mock.method(Date,'now',()=>now);
 const spt='SPT_fixture_member_two_only';
 db.prepare('INSERT INTO app_push_bindings VALUES(?,?,?)').run('m2',await encryptSpt(env,'m2',spt),now);
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  calls.push({url,body:JSON.parse(init.body)});
  return Response.json({code:1000,success:true});
 });
 function just(id){db.prepare('DELETE FROM app_push_jobs WHERE id<>?').run(id);}
 function nudge(reply='pending'){
  db.prepare(`INSERT INTO app_invites(id,creator,mutation,game,title,created_at,expires_at,r1,r2,r3)
   VALUES('invite1','m1','create','apex','Apex',?,?,'ready',?,'pending')`).run(now-1000,now+600000,reply);
  db.prepare("INSERT INTO app_nudges VALUES('nudge1','invite1','m1','m2',?)").run(now);
  just('nudge1');return 'nudge1';
 }
 function reminder(){
  const slot=Math.ceil(now/1800000);
  db.prepare(`INSERT INTO app_reservations(id,creator,mutation,game,title,from_slot,to_slot,r1,created_at,updated_at)
   VALUES('booking','m1','create','gta','GTA',?,?,1,?,?)`).run(slot,slot+2,now-3000,now-3000);
  db.prepare("UPDATE app_reservations SET r2=1,revision=2,updated_at=? WHERE id='booking'").run(now-2000);
  db.prepare("UPDATE app_reservations SET r3=1,state='confirmed',revision=3,updated_at=? WHERE id='booking'").run(now-1000);
  const id='reservation:booking:3:m2';just(id);return id;
 }
 const status=id=>db.prepare('SELECT status FROM app_push_jobs WHERE id=?').get(id)?.status;
 // Place a state change after the claim, as the last asynchronous credential
 // operation completes but before the provider is called. No timers or network.
 function afterClaim(id,change){
  const decrypt=crypto.subtle.decrypt.bind(crypto.subtle);
  t.mock.method(crypto.subtle,'decrypt',async(...args)=>{
   const value=await decrypt(...args);
   assert.equal(status(id),'sending');
   change();
   return value;
  },{times:1});
 }
 async function dispatch(){
  const work=[];await worker.scheduled({},env,{waitUntil:p=>work.push(p)});
  assert.equal(work.length,1);await work[0];
 }
 return {db,now,nudge,reminder,status,afterClaim,dispatch,calls,spt,advance:ms=>{now+=ms;}};
}

for(const reply of ['ready','no']){
 test('a nudge is not sent once the recipient replies '+reply,async t=>{
  const f=await fixture(t),id=f.nudge();
  const respond=()=>f.db.prepare("UPDATE app_invites SET r2=?,revision=revision+1 WHERE id='invite1'").run(reply);
  if(reply==='ready')respond();else f.afterClaim(id,respond);
  await f.dispatch();
  assert.equal(f.status(id),'expired');assert.equal(f.calls.length,0);
 });
}

for(const reply of ['pending','10']){
 test('a nudge still reaches its eligible '+reply+' recipient',async t=>{
  const f=await fixture(t),id=f.nudge(reply);
  await f.dispatch();
  assert.equal(f.status(id),'accepted');assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].body.spt,f.spt);assert.equal(f.calls[0].body.url,'https://qidongapp.apexdaishi.xyz/game/invite1');
 });
}

for(const change of ['cancel','reschedule and reconfirm']){
 test('a claimed reminder expires on '+change,async t=>{
  const f=await fixture(t),id=f.reminder();
  f.afterClaim(id,()=>{
   if(change==='cancel'){
    f.db.exec("UPDATE app_reservations SET state='cancelled',revision=revision+1 WHERE id='booking'");
   }else{
    f.db.exec(`UPDATE app_reservations SET from_slot=from_slot+1,to_slot=to_slot+1,state='pending',r2=0,r3=0,revision=revision+1 WHERE id='booking';
     UPDATE app_reservations SET r2=1,revision=revision+1 WHERE id='booking';
     UPDATE app_reservations SET state='confirmed',r3=1,revision=revision+1 WHERE id='booking';`);
   }
  });
  await f.dispatch();
  assert.equal(f.status(id),'expired');assert.equal(f.calls.length,0);
 });
}

test('a current confirmed reservation reminder is delivered to the provider',async t=>{
 const f=await fixture(t),id=f.reminder();
 await f.dispatch();
 assert.equal(f.status(id),'accepted');assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].body.spt,f.spt);assert.equal(f.calls[0].body.url,'https://qidongapp.apexdaishi.xyz/open/schedule');
});

test('a reminder that expires during claim processing is never sent',async t=>{
 const f=await fixture(t),id=f.reminder();
 f.afterClaim(id,()=>f.advance(10*60000)); // 20:00 start plus the five-minute expiry
 await f.dispatch();
 assert.equal(f.status(id),'expired');assert.equal(f.calls.length,0);
});
