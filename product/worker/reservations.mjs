import {MEMBER_IDS,GAMES,mutationValid,dayStart,replyColumn} from './logic.mjs';

const cols='id,creator,game,title,from_slot,to_slot,state,r1,r2,r3,revision,created_at,updated_at';
const rowJson='json_object('+cols.split(',').map(col=>"'"+col+"',"+col).join(',')+')';
const receiptKey='member_id=? AND mutation=?';
const bad=(error,status=400)=>({value:{error},status});
const saved=(reservation,changed,status=200)=>({value:{reservation},status,changed});
const unavailable=()=>bad('revision_conflict_or_unavailable',409);
const slotsOrdered=(from,to)=>Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&to>from;
const slotsInWindow=(from,to,now)=>from*1800000>now&&to<=dayStart(now)+336;

function planAction(id,action,actor,b,now){
 const current='id=? AND revision=? AND from_slot*1800000>?';
 const currentArgs=[id,b.revision,now];
 if(action==='confirm'){
  const col=replyColumn(actor),others=MEMBER_IDS.filter(x=>x!==actor).map(replyColumn);
  return {
   where:current+" AND state='pending' AND "+col+'=0',whereArgs:currentArgs,
   set:col+"=1,state=CASE WHEN "+others.map(x=>x+'=1').join(' AND ')+" THEN 'confirmed' ELSE 'pending' END",
   setArgs:[],changeArgs:[],
  };
 }
 if(action==='cancel'){
  return {where:current+" AND state<>'cancelled'",whereArgs:currentArgs,set:"state='cancelled'",setArgs:[],changeArgs:[]};
 }
 return {
  where:current+" AND state<>'cancelled' AND ((from_slot=? AND to_slot=?) OR NOT EXISTS(SELECT 1 FROM app_reservations other WHERE other.id<>app_reservations.id AND other.state<>'cancelled' AND other.from_slot<? AND other.to_slot>?))",
  whereArgs:[...currentArgs,b.from,b.to,b.to,b.from],
  set:"from_slot=?,to_slot=?,state='pending',r1=?,r2=?,r3=?",
  setArgs:[b.from,b.to,...MEMBER_IDS.map(id=>id===actor?1:0)],
  changeArgs:[b.from,b.to],
 };
}

export async function reservationApi(env,me,path,b,now){
 const db=env.DB;
 if(path==='/api/reservations'){
  if(!mutationValid(b.mutation)||!Object.hasOwn(GAMES,b.game)||!slotsOrdered(b.from,b.to)||!slotsInWindow(b.from,b.to,now))return bad('invalid_reservation');
  const title=b.game==='custom'&&typeof b.title==='string'?b.title.trim():GAMES[b.game];if(!title||title.length>32)return bad('invalid_title');
  const prev=await db.prepare('SELECT '+cols+' FROM app_reservations WHERE creator=? AND mutation=?').bind(me.id,b.mutation).first();if(prev)return saved(prev,false);
  const flags=MEMBER_IDS.map(id=>id===me.id?1:0);
  const row=await db.prepare("INSERT INTO app_reservations(id,creator,mutation,game,title,from_slot,to_slot,r1,r2,r3,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM app_reservations WHERE state<>'cancelled' AND from_slot<? AND to_slot>?) ON CONFLICT(creator,mutation) DO NOTHING RETURNING "+cols).bind(crypto.randomUUID(),me.id,b.mutation,b.game,title,b.from,b.to,...flags,now,now,b.to,b.from).first();
  if(row)return saved(row,true,201);
  const retry=await db.prepare('SELECT '+cols+' FROM app_reservations WHERE creator=? AND mutation=?').bind(me.id,b.mutation).first();return retry?saved(retry,false):bad('reservation_conflict',409);
 }
 const m=path.match(/^\/api\/reservations\/([0-9a-f-]{36})\/(confirm|cancel|change)$/);if(!m)return bad('not_found',404);
 const [,id,action]=m;
 const isChange=action==='change';
 if(!Number.isSafeInteger(b.revision))return bad('invalid_revision');
 if(b.mutation!==undefined&&!mutationValid(b.mutation))return bad('invalid_mutation');
 if(isChange&&!slotsOrdered(b.from,b.to))return bad('invalid_reservation');
 const validWindow=!isChange||slotsInWindow(b.from,b.to,now);
 const plan=planAction(id,action,me.id,b,now);
 const update=(where,args,returnRow=false)=>db.prepare(
  'UPDATE app_reservations SET revision=revision+1,updated_at=?,'+plan.set+' WHERE '+where+
  (isChange?' AND (from_slot<>? OR to_slot<>?)':'')+(returnRow?' RETURNING '+cols:''),
 ).bind(now,...plan.setArgs,...args,...plan.changeArgs);

 if(b.mutation===undefined){
  // Original APKs may omit the mutation identifier.
  if(!validWindow)return bad('invalid_reservation');
  const write=update(plan.where,plan.whereArgs,true);
  if(!isChange){
   const row=await write.first();
   return row?saved(row,true):unavailable();
  }
  const [same,changed]=await db.batch([
   db.prepare('SELECT '+cols+' FROM app_reservations WHERE '+plan.where+' AND from_slot=? AND to_slot=?')
    .bind(...plan.whereArgs,b.from,b.to),
   write,
  ]);
  return changed.results[0]?saved(changed.results[0],true):same.results[0]?saved(same.results[0],false):unavailable();
 }

 const key=[me.id,b.mutation];
 const request=JSON.stringify([id,action,b.revision,...plan.changeArgs]);
 const read=db.prepare('SELECT request_json,response_json FROM app_reservation_receipts WHERE '+receiptKey).bind(...key);
 const fromReceipt=(row,changed=false)=>{
  if(!row)return null;
  if(row.request_json!==request)return bad('reservation_mutation_mismatch',409);
  if(row.response_json===null)throw Error('incomplete_reservation_receipt');
  return saved(JSON.parse(row.response_json),changed);
 };
 // Successful requests can be retried even when their requested slot is now past.
 if(!validWindow)return fromReceipt(await read.first())??bad('invalid_reservation');

 // Only the claim inserted by this batch can have a NULL response. D1 executes
 // the entire batch as one transaction, including reservation/outbox triggers.
 const pending='app_reservation_receipts WHERE '+receiptKey+' AND response_json IS NULL';
 const [,write,,receipts]=await db.batch([
  db.prepare('INSERT INTO app_reservation_receipts(member_id,mutation,reservation_id,request_json) SELECT ?,?,id,? FROM app_reservations WHERE '+plan.where+' ON CONFLICT(member_id,mutation) DO NOTHING')
   .bind(...key,request,...plan.whereArgs),
  update('id=? AND EXISTS(SELECT 1 FROM '+pending+' AND reservation_id=app_reservations.id)',[id,...key],true),
  db.prepare('UPDATE app_reservation_receipts SET response_json=(SELECT '+rowJson+' FROM app_reservations WHERE id=app_reservation_receipts.reservation_id) WHERE '+receiptKey+' AND response_json IS NULL')
   .bind(...key),
  read,
 ]);
 return fromReceipt(receipts.results[0],write.results.length>0)??unavailable();
}
