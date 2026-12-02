import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../worker/index.mjs';
import {digest,dayStart} from '../worker/logic.mjs';

function setup(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 const dir=new URL('../worker/migrations/',import.meta.url);
 for(const name of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL(name,dir),'utf8'));
 const adapt={prepare(sql){return make(sql,[]);},async batch(stmts){db.exec('BEGIN');try{const out=stmts.map(s=>s.exec());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
 function make(sql,params){return {bind(...p){return make(sql,p);},async first(){return db.prepare(sql).get(...params)||null;},async all(){return {results:db.prepare(sql).all(...params)};},async run(){return {meta:{changes:Number(db.prepare(sql).run(...params).changes)}};},exec(){const stmt=db.prepare(sql);if(/^\s*(SELECT|WITH)\b/i.test(sql)||/\bRETURNING\b/i.test(sql))return {results:stmt.all(...params)};return {results:[],meta:{changes:Number(stmt.run(...params).changes)}};}};}
 const env={DB:adapt,SPT_ENCRYPTION_KEY:'aa'.repeat(32)};
 return {db,env};
}
const mut=()=>crypto.randomUUID();
test('feedback binds member and device, validates content and returns an idempotent database receipt',async()=>{
 const {db,env}=setup();
 const token=mut().replaceAll('-','')+mut().replaceAll('-','');
 db.prepare("UPDATE app_members SET token_hash=?,nickname='测试成员' WHERE id='m1'").run(await digest(token));
 const base={id:'1234567890abcdef',memberId:'m1',installationId:mut(),occurredAt:Date.now(),appVersion:'0.1.10'};
 const send=(body,authenticated=true)=>worker.fetch(new Request('https://example.test/api/feedback',{
  method:'POST',headers:authenticated?{Authorization:'Bearer '+token}:{},body:JSON.stringify(body)}),env,{});
 const suggestion={...base,kind:'suggestion',message:'  提醒可以提前五分钟吗？  ',nickname:'错误署名'};
 try {
  assert.equal((await send(suggestion,false)).status,401);
  assert.equal((await send({...suggestion,memberId:'m2'})).status,403);
  assert.equal((await send({...suggestion,message:'  '})).status,400);
  assert.equal((await send({...suggestion,message:'a'.repeat(1001)})).status,400);
  assert.equal((await send({...suggestion,message:'a'.repeat(9000)})).status,413);
  const created=await send(suggestion);
  assert.equal(created.status,201);assert.deepEqual(await created.json(),{id:base.id});
  assert.equal((await send({...suggestion,message:'重复提交'})).status,200);
  const error={...base,id:'2234567890abcdef',installationId:mut(),kind:'error',operation:'check_update',
    reason:'release_http',httpStatus:503,upstreamStatus:403,elapsedMs:1200};
  assert.equal((await send({...error,reason:'unbounded detail'})).status,400);
  assert.equal((await send({...error,message:'sensitive input'})).status,201);
  const rows=db.prepare('SELECT * FROM app_feedback ORDER BY id').all();
  assert.equal(rows.length,2); assert.equal(rows[0].message,'提醒可以提前五分钟吗？');
  assert.equal(rows[0].member_id,'m1');assert.equal(rows[0].member_nickname,'测试成员');
  assert.equal(rows[1].message,null);assert.equal(rows[1].upstream_status,403);
  assert.notEqual(rows[0].installation_id,rows[1].installation_id);
 } finally {db.close();}
});
test('three-member activation, authenticated state, invitations, outbox, reservations and weekly schedule',async()=>{
 const {db,env}=setup();const originalFetch=globalThis.fetch;let upstream=0;
 globalThis.fetch=async(url,opts)=>{assert.equal(url,'https://wxpusher.zjiecode.com/api/send/message/simple-push');assert.equal(JSON.parse(opts.body).spt,'SPT_test_member_two_only');upstream++;return Response.json({code:1000,success:true});};
 const tokens={};
 async function req(path,who,body){
  const pending=[];const res=await worker.fetch(new Request('https://qidongapp.example'+path,{method:body===undefined?'GET':'POST',headers:{...(who?{Authorization:'Bearer '+tokens[who]}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env,{waitUntil(p){pending.push(p);}});
  const data=await res.json();await Promise.all(pending);return {status:res.status,data};
 }
 try{
  assert.equal((await req('/api/state')).status,401);
  for(const id of ['m1','m2','m3']){
   const code=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
   db.prepare('UPDATE app_members SET activation_hash=? WHERE id=?').run(await digest(code),id);
   assert.equal((await req('/api/activate',null,{code,memberId:id==='m1'?'m2':'m1'})).status,401);
   const activated=await req('/api/activate',null,id==='m3'?{code}:{code,memberId:id});assert.equal(activated.status,200);assert.equal(activated.data.member.id,id);tokens[id]=activated.data.token;
   assert.equal((await req('/api/activate',null,{code})).status,401);
  }
  assert.equal((await req('/api/push/bind','m2',{spt:'SPT_test_member_two_only',member_id:'m1'})).status,200);
  assert.equal((await req('/api/push','m1')).data.bound,false);
  const p=await req('/api/push','m2');assert.equal(p.data.bound,true);assert.ok(!JSON.stringify(p).includes('SPT_test'));
  assert.notEqual(db.prepare('SELECT spt_cipher FROM app_push_bindings WHERE member_id=?').get('m2').spt_cipher,'SPT_test_member_two_only');
  const i={game:'apex',mutation:mut()};const first=await req('/api/invites','m1',i);assert.equal(first.status,201);const inv=first.data.invite;assert.equal((await req('/api/invites','m1',i)).data.invite.id,inv.id);
  assert.equal(db.prepare('SELECT count(*) AS n FROM app_messages WHERE kind=?').get('invite').n,2);assert.equal(upstream,1);
  const r2=await req('/api/invites/'+inv.id+'/reply','m2',{reply:'ready',revision:1,mutation:mut(),memberId:'m3'});assert.equal(r2.status,200);assert.equal(r2.data.invite.r2,'ready');assert.equal(r2.data.invite.r3,'pending');
  assert.equal((await req('/api/invites/'+inv.id+'/reply','m3',{reply:'ready',revision:1,mutation:mut()})).status,409);
  const r3=await req('/api/invites/'+inv.id+'/reply','m3',{reply:'ready',revision:2,mutation:mut()});assert.equal(r3.data.invite.status,'assembled');
  const slot=Math.ceil(Date.now()/1800000)+3,book={game:'gta',from:slot,to:slot+2,mutation:mut()};
  const booked=await req('/api/reservations','m1',book);assert.equal(booked.status,201);const id=booked.data.reservation.id;
  assert.equal((await req('/api/reservations','m2',{...book,mutation:mut()})).status,409);
  assert.equal((await req('/api/reservations/'+id+'/confirm','m2',{revision:1})).status,200);
  const confirmed=await req('/api/reservations/'+id+'/confirm','m3',{revision:2});assert.equal(confirmed.data.reservation.state,'confirmed');
  assert.equal(db.prepare("SELECT count(*) AS n FROM app_push_jobs WHERE kind='reminder' AND status='queued'").get().n,3);
  const cancelled=await req('/api/reservations/'+id+'/cancel','m1',{revision:3});assert.equal(cancelled.data.reservation.state,'cancelled');assert.equal(db.prepare("SELECT count(*) AS n FROM app_push_jobs WHERE kind='reminder' AND status='queued'").get().n,0);
  const day=dayStart(Date.now()),dow=new Date(day*1800000+28800000).getUTCDay();
  assert.equal((await req('/api/schedule/template','m1',{revision:0,mutation:mut(),template:[{day:dow,from:20,to:24}]})).status,200);
  let s=await req('/api/state','m1');assert.deepEqual(s.data.members[0].schedule,[{from:day+20,to:day+24}]);assert.equal(s.data.members[1].template,undefined);assert.equal(s.data.members[1].scheduleStatus,'unanswered');
  const saveInput = {revision:1,mutation:mut(),picks:[],unavailable:true};
  const saved = await req('/api/schedule','m1',saveInput);
  assert.equal(saved.status,200);
  assert.equal(saved.data.schedule_revision,2);
  assert.equal(saved.data.scheduleStatus,'unavailable');
  assert.deepEqual(saved.data.schedule,[]);
  assert.equal(saved.data.overrideDays.length,7);
  assert.deepEqual((await req('/api/schedule','m1',saveInput)).data,saved.data);
  assert.equal((await req('/api/schedule','m1',{...saveInput,mutation:mut()})).status,409);
  s=await req('/api/state','m1');assert.deepEqual(s.data.members[0].schedule,[]);assert.equal(s.data.members[0].scheduleStatus,'unavailable');
  assert.equal((await req('/api/schedule/reset-day','m1',{revision:2,mutation:mut(),day})).status,200);
  s=await req('/api/state','m1');assert.deepEqual(s.data.members[0].schedule,[{from:day+20,to:day+24}]);
  const msg=s.data.messages[0];assert.ok(msg);assert.equal((await req('/api/messages/read','m2',{id:msg.id})).status,200);assert.equal(db.prepare('SELECT read_at FROM app_messages WHERE id=?').get(msg.id).read_at,null);
 }finally{globalThis.fetch=originalFetch;db.close();}
});

test('web entry points and cookie authentication are disabled',async()=>{
 const {db,env}=setup(),origin='https://qidongapp.example';
 const code=crypto.randomUUID().replaceAll('-','');
 db.prepare('UPDATE app_members SET activation_hash=? WHERE id=?').run(await digest(code),'m1');
 const call=(path,init={})=>worker.fetch(new Request(origin+path,init),env,{waitUntil(){}});
 try{
  const login=await call('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({memberId:'m1',password:code})});
  assert.equal(login.status,200);
  const {token}=await login.json();
  assert.equal(login.headers.get('Set-Cookie'),null);
  assert.equal((await call('/api/state',{headers:{Cookie:'__Secure-qidong_session='+token}})).status,401);
  assert.equal((await call('/api/state',{headers:{Authorization:'Bearer '+token}})).status,200);
  for(const path of ['/app/','/app/sw.js','/api/web/session','/api/web/login','/api/web/activate'])assert.equal((await call(path)).status,404);
  // Model a member who previously used a web session but has logged into APK with the same password.
  db.prepare("UPDATE app_sessions SET kind='web'").run();
  const next=await call('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({memberId:'m1',password:code})});
  assert.equal(next.status,200);
  const android=(await next.json()).token;
  assert.equal((await call('/api/state',{headers:{Authorization:'Bearer '+token}})).status,401);
  assert.equal((await call('/api/state',{headers:{Authorization:'Bearer '+android}})).status,200);
  db.exec(readFileSync(new URL('../worker/migrations/0007_remove_web_sessions.sql',import.meta.url),'utf8'));
  assert.equal(db.prepare("SELECT count(*) AS n FROM app_sessions WHERE kind='web'").get().n,0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM app_sessions WHERE kind='android'").get().n,1);
  assert.equal((await call('/api/state',{headers:{Authorization:'Bearer '+android}})).status,200);
 }finally{db.close();}
});

test('reusable login, legacy setup, sessions and credential rotation',async()=>{
 const {db,env}=setup(),origin='https://qidongapp.example';
 const old=crypto.randomUUID().replaceAll('-',''),p1='long-test-password-one-123',p2='long-test-password-two-456';
 db.prepare('UPDATE app_members SET activation_hash=? WHERE id=?').run(await digest(old),'m1');
 const call=async(path,body,token,cookie,otherOrigin)=>{const r=await worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{...(body!==undefined?{'Content-Type':'application/json',Origin:otherOrigin||origin}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env,{waitUntil(){}});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 try{
  const first=await call('/api/login',{memberId:'m1',password:old});assert.equal(first.status,200);
  const second=await call('/api/login',{memberId:'m1',password:old});assert.equal(second.status,200);assert.ok(second.data.token);assert.notEqual(second.data.token,first.data.token);
  assert.equal((await call('/api/state',undefined,first.data.token)).status,200);
  assert.equal((await call('/api/state',undefined,second.data.token)).status,200);
  const acc=await call('/api/account',undefined,first.data.token);assert.equal(acc.data.sessions.length,2);
  assert.equal((await call('/api/account/revoke',{id:acc.data.sessions.find(x=>x.id!==acc.data.currentSession).id},first.data.token)).status,200);
  assert.equal((await call('/api/state',undefined,second.data.token)).status,401);
  const change=await call('/api/account/password',{currentPassword:old,password:p1},first.data.token);assert.equal(change.status,200);
  assert.equal((await call('/api/state',undefined,first.data.token)).status,401);
  assert.equal((await call('/api/login',{memberId:'m1',password:old})).status,401);
  const fresh=await call('/api/login',{memberId:'m1',password:p1});assert.equal(fresh.status,200);
  assert.equal((await call('/api/login',{memberId:'m2',password:p1})).status,401);
  const other=await call('/api/web/login',{memberId:'m1',password:p1});assert.equal(other.status,404);
  const legacy=crypto.randomUUID().replaceAll('-','');db.prepare('UPDATE app_members SET activation_hash=? WHERE id=?').run(await digest(legacy),'m2');
  const l=await call('/api/activate',{memberId:'m2',code:legacy});assert.equal(l.status,200);
  const init=await call('/api/account/password',{password:p2},l.data.token);assert.equal(init.status,200);
  assert.equal((await call('/api/state',undefined,l.data.token)).status,401);
  const login2=await call('/api/login',{memberId:'m2',password:p2});assert.equal(login2.status,200);
  assert.equal((await call('/api/account/revoke',{id:(await call('/api/account',undefined,fresh.data.token)).data.currentSession},login2.data.token)).status,200);
  assert.equal((await call('/api/state',undefined,fresh.data.token)).status,200);
  assert.equal((await call('/api/account/logout',{},login2.data.token)).status,200);
  assert.equal((await call('/api/state',undefined,login2.data.token)).status,401);
  for(let i=0;i<12;i++){const r=await call('/api/login',{memberId:'m3',password:p1});if(i===11)assert.equal(r.status,429);}
 }finally{db.close();}
});

test('availability and arrival promises persist without duplicate notifications',async()=>{
 const {db,env}=setup(),tokens={m1:'a'.repeat(40),m2:'b'.repeat(40),m3:'c'.repeat(40)};
 try{
  for(const id of ['m1','m2','m3'])db.prepare('UPDATE app_members SET token_hash=? WHERE id=?').run(await digest(tokens[id]),id);
  async function req(path,who,input){
   const pending=[];const res=await worker.fetch(new Request('https://qidongapp.example'+path,{method:input===undefined?'GET':'POST',headers:{Authorization:'Bearer '+tokens[who],...(input===undefined?{}:{'Content-Type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})}),env,{waitUntil(p){pending.push(p);}});
   const data=await res.json();await Promise.all(pending);return {status:res.status,data};
  }
  const av={choice:'1h',revision:0,mutation:mut(),memberId:'m3'};
  const first=await req('/api/availability','m2',av);assert.equal(first.status,200);assert.equal(first.data.available_until,first.data.now+3600000);
  assert.equal((await req('/api/availability','m2',av)).data.available_until,first.data.available_until);
  const state=await req('/api/state','m1');assert.equal(state.data.members[1].available_until,first.data.available_until);assert.equal(state.data.members[2].available_until,null);
  assert.equal(db.prepare('SELECT count(*) AS n FROM app_push_jobs').get().n,0);
  assert.equal((await req('/api/availability','m2',{...av,mutation:mut()})).status,409);
  const extend=await req('/api/availability','m2',{choice:'2h',revision:1,mutation:mut()});assert.equal(extend.data.available_until,first.data.available_until+7200000);
  assert.equal((await req('/api/availability','m2',{choice:'end',revision:2,mutation:mut()})).data.available_until,null);
  db.prepare('UPDATE app_members SET available_until=? WHERE id=?').run(Date.now()-1000,'m2');
  assert.equal((await req('/api/state','m3')).data.members[1].available_until,null);
  assert.equal((await req('/api/state','m1')).data.features.rebook,false);
  env.ENABLE_REBOOKING='true';assert.equal((await req('/api/state','m1')).data.features.rebook,true);
  const inv=(await req('/api/invites','m1',{game:'apex',mutation:mut()})).data.invite;
  const path='/api/invites/'+inv.id+'/reply',reply={reply:'10',revision:1,mutation:mut()};
  const before=Date.now(),wait=await req(path,'m2',reply);assert.equal(wait.status,200);
  const eta=wait.data.invite.r2_eta;assert.ok(eta>=before+600000&&eta<=Date.now()+600000);
  assert.equal((await req(path,'m2',reply)).data.invite.r2_eta,eta);
  assert.equal((await req('/api/state','m3')).data.invites[0].r2_eta,eta);
  const jobs=()=>db.prepare("SELECT member_id,status,due_at FROM app_push_jobs WHERE kind='arrival' ORDER BY due_at DESC").all();
  assert.deepEqual(jobs().map(x=>[x.member_id,x.status,x.due_at]),[['m2','queued',eta]]);
  const next=await req(path,'m2',{reply:'5',revision:2,mutation:mut()});assert.equal(next.status,200);assert.equal(jobs().filter(x=>x.status==='queued').length,1);assert.equal(jobs().filter(x=>x.status==='expired').length,1);
  const ready=await req(path,'m2',{reply:'ready',revision:3,mutation:mut()});assert.equal(ready.data.invite.r2_eta,null);assert.equal(jobs().filter(x=>x.status==='queued').length,0);
  const tooLate=await req(path,'m3',{reply:'30',revision:4,mutation:mut()});assert.equal(tooLate.status,200);assert.ok(tooLate.data.invite.r3_eta>=inv.expires_at);assert.equal(jobs().filter(x=>x.status==='queued').length,0);
  db.prepare("UPDATE app_invites SET r3_eta=NULL WHERE id=?").run(inv.id);
  assert.equal((await req('/api/state','m1')).data.invites[0].r3,'30');assert.equal((await req('/api/state','m1')).data.invites[0].r3_eta,null);
 }finally{db.close();}
});

const scheduleBeforeSix=Date.parse('2026-11-29T05:59:59+08:00');
const scheduleAfterSix=Date.parse('2026-11-29T06:00:01+08:00');
const oldScheduleWindow=dayStart(scheduleBeforeSix), newScheduleWindow=dayStart(scheduleAfterSix);
const incomingSaturday=oldScheduleWindow+336;
const oldSaturdayTemplate={from:oldScheduleWindow+30,to:oldScheduleWindow+34};
const newSaturdayTemplate={from:incomingSaturday+30,to:incomingSaturday+34};
const oldSunday={from:newScheduleWindow+28,to:newScheduleWindow+30};
const newSunday={from:newScheduleWindow+30,to:newScheduleWindow+32};
const saturdayTemplate=[{day:6,from:30,to:34}];

async function boundaryScheduleFixture(oldFirstHasTime){
 const {db,env}=setup();
 const token=mut().replaceAll('-','')+mut().replaceAll('-','');
 db.prepare("UPDATE app_members SET token_hash=? WHERE id='m1'").run(await digest(token));
 const request=async(path,input)=>{
  const response=await worker.fetch(new Request('https://fixture.invalid'+path,{
   method:input?'POST':'GET',
   headers:{Authorization:'Bearer '+token},
   ...(input?{body:JSON.stringify(input)}:{}),
  }),env,{waitUntil(){throw Error('No notifications expected from a schedule save');}});
  return {status:response.status,data:await response.json()};
 };
 const rows=()=>({
  members:db.prepare('SELECT id,schedule_revision,schedule_mutation,schedule_json FROM app_members ORDER BY id').all(),
  weekly:db.prepare('SELECT member_id,template_json,override_days_json FROM app_weekly ORDER BY member_id').all(),
 });
 try{
  assert.equal((await request('/api/schedule/template',{template:saturdayTemplate,revision:0,mutation:mut()})).status,200);
  // A marker-omitting APK must still be able to save in its current window.
  const saved=await request('/api/schedule',{revision:1,mutation:mut(),unavailable:false,
   picks:oldFirstHasTime?[oldSaturdayTemplate,oldSunday]:[oldSunday]});
  assert.equal(saved.status,200);
  assert.equal(saved.data.schedule_revision,2);
  assert.equal(saved.data.overrideDays.includes(oldScheduleWindow),!oldFirstHasTime);
  return {db,request,rows};
 }catch(e){db.close();throw e;}
}

for(const oldFirstHasTime of [false,true])for(const unavailable of [false,true]){
 test(`expired seven-day replacement is read-only (old first day has time: ${oldFirstHasTime}; all unavailable: ${unavailable})`,async()=>{
  const realNow=Date.now;
  let db,clock=scheduleBeforeSix;
  Date.now=()=>clock;
  try{
   const fx=await boundaryScheduleFixture(oldFirstHasTime);db=fx.db;
   const before=fx.rows();
   const input={revision:2,mutation:mut(),unavailable,windowStart:oldScheduleWindow,picks:[
    ...(oldFirstHasTime?[oldSaturdayTemplate]:[]),...(!unavailable?[newSunday]:[]),
   ]};
   clock=scheduleAfterSix;
   assert.deepEqual(await fx.request('/api/schedule',input),{status:409,data:{error:'schedule_window_conflict'}});
   assert.deepEqual(fx.rows(),before);
   const fresh=(await fx.request('/api/state')).data.members.find(m=>m.id==='m1');
   assert.equal(fresh.schedule_revision,2);
   assert.deepEqual(fresh.schedule,[oldSunday,newSaturdayTemplate]);
   assert(fresh.overrideDays.includes(incomingSaturday)===false);
   // Only a new operation, explicitly bound to the reviewed dates, may change them.
   const accepted=await fx.request('/api/schedule',{revision:2,mutation:mut(),unavailable,windowStart:newScheduleWindow,
    picks:unavailable?[]:[newSunday,newSaturdayTemplate]});
   assert.equal(accepted.status,200);
   assert.equal(accepted.data.schedule_revision,3);
   assert.deepEqual(accepted.data.template,saturdayTemplate);
   assert.deepEqual(accepted.data.schedule,unavailable?[]:[newSunday,newSaturdayTemplate]);
   assert.equal(accepted.data.overrideDays.includes(incomingSaturday),unavailable);
   assert.deepEqual(fx.rows().members.slice(1),before.members.slice(1));
  }finally{Date.now=realNow;db?.close();}
 });
}

test('old-window accepted mutation retains its existing replay, but new mutations still need revision and range',async()=>{
 const realNow=Date.now;
 let db,clock=scheduleBeforeSix;
 Date.now=()=>clock;
 try{
  const fx=await boundaryScheduleFixture(false);db=fx.db;
  assert.deepEqual(await fx.request('/api/schedule',{revision:2,mutation:mut(),picks:[newSunday],windowStart:'not-a-slot'}),
   {status:400,data:{error:'invalid_schedule'}});
  const input={revision:2,mutation:mut(),picks:[newSunday],unavailable:false,windowStart:oldScheduleWindow};
  const first=await fx.request('/api/schedule',input);
  assert.equal(first.status,200);assert.equal(first.data.schedule_revision,3);
  const before=fx.rows();
  clock=scheduleAfterSix;
  const receipt=await fx.request('/api/schedule',input);
  assert.equal(receipt.status,200);
  assert.equal(receipt.data.schedule_revision,3);
  assert.deepEqual(receipt.data.schedule,[newSunday,newSaturdayTemplate]);
  assert.deepEqual(fx.rows(),before);
  assert.deepEqual(await fx.request('/api/schedule',{...input,mutation:mut(),windowStart:newScheduleWindow}),
   {status:409,data:{error:'revision_conflict'}});
  assert.deepEqual(fx.rows(),before);
 }finally{Date.now=realNow;db?.close();}
});

// Exercise the authenticated API as an APK sees it through its normal gateway.
test('app-api/version keeps old downloads compatible and opts new APKs into the first-party mirror', async () => {
  const {default: entry} = await import('../worker/api-entry.mjs');
  const {UPDATE_ORIGIN} = await import('../worker/version.mjs');
  const {db, env} = setup();
  const token = mut().replaceAll('-', '') + mut().replaceAll('-', '');
  db.prepare("UPDATE app_members SET token_hash=? WHERE id='m1'").run(await digest(token));
  const originalFetch = globalThis.fetch;
  let calls = 0, offline = false;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, UPDATE_ORIGIN + '/latest.json');
    assert.equal(new Headers(init.headers).get('Authorization'), null);
    calls++;
    return offline ? new Response(null, {status: 404}) :
      Response.json({schema:1, version:'0.2.2', versionCode:2002, size:3900000, sha256:'1a'.repeat(32)});
  };
  const query = (suffix, auth = true) => entry.fetch(new Request('https://qidong.apexdaishi.xyz/app-api/version' + suffix, {
    headers: auth ? {Authorization: 'Bearer ' + token} : {},
  }), {APP: {fetch: req => worker.fetch(req, env, {})}});
  try {
    assert.equal((await query('?source=mirror', false)).status, 401);
    assert.equal(calls, 0);
    for (const [suffix, base] of [['', 'https://github.com/rainy256/qidongapp/releases/download'],
      ['?source=unknown', 'https://github.com/rainy256/qidongapp/releases/download'], ['?source=mirror', UPDATE_ORIGIN + '/releases']]) {
      const r = await query(suffix);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await r.json(), {available:true, version:'0.2.2', versionCode:2002, url:base + '/v0.2.2/qidongapp.apk'});
    }
    offline = true;
    const r = await query('?source=mirror');
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), {error:'version_unavailable', reason:'release_http', upstreamStatus:404});
    assert.equal(calls, 4);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});
