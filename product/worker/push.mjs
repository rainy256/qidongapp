import {decryptSpt} from './spt.mjs';
import {MEMBER_IDS,replyColumn} from './logic.mjs';
export class WxPusherProvider{
 constructor(fetcher=(...args)=>globalThis.fetch(...args)){this.fetcher=fetcher;}
 async send(spt,content,url){
  try{const res=await this.fetcher('https://wxpusher.zjiecode.com/api/send/message/simple-push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({spt,content,summary:'启动！',contentType:1,...(url?{url}:{})}),signal:AbortSignal.timeout(10000)});
   if(res.status===429)return {status:'retry',http:429,code:null};
   if(!res.ok)return {status:'unknown',http:res.status,code:null};
   const j=await res.json();const code=Number.isInteger(j?.code)?j.code:null;
   return {status:code===1000&&j.success!==false&&(!Array.isArray(j.data)||j.data.every(x=>x.code===1000))?'accepted':code===null?'unknown':'rejected',http:res.status,code};
  }catch{return {status:'unknown',http:null,code:null};}
 }
}
export function quietNow(start,end,now){if(start==null||end==null)return false;const m=Math.floor((now+28800000)/60000)%1440;return start<end?m>=start&&m<end:m>=start||m<end;}
export async function arrivalCurrent(env,job,now){
 if(job.kind!=='arrival')return true;
 const n=job.member_id;
 if(!MEMBER_IDS.includes(n))return false;
 const col=replyColumn(n);
 const row=await env.DB.prepare('SELECT '+col+' AS reply,'+col+'_eta AS eta,'+n+'_mut AS mutation,expires_at FROM app_invites WHERE id=?').bind(job.invite_id).first();
 return !!row&&row.expires_at>now&&['5','10','30'].includes(row.reply)&&row.eta===job.due_at&&job.id==='eta:'+job.invite_id+':'+n+':'+row.mutation;
}
// Triggers can invalidate queued jobs, but not a claim already in progress.
// Check the live source immediately before dispatch; an in-flight provider
// request cannot be recalled.
async function jobStillApplies(env,job){
 if(job.kind==='nudge'){
  if(!MEMBER_IDS.includes(job.member_id))return false;
  const col=replyColumn(job.member_id);
  const invite=await env.DB.prepare('SELECT '+col+' AS reply,expires_at FROM app_invites WHERE id=?').bind(job.invite_id).first();
  return !!invite&&invite.expires_at>Date.now()&&!['ready','no'].includes(invite.reply);
 }
 if(job.kind==='reminder'){
  // The outbox trigger records the reservation revision in this stable ID.
  // due_at is mutable (429 retries), so it is not a version marker.
  const parts=/^reservation:(.+):([1-9]\d*):(m[123])$/.exec(job.id);
  if(!parts||parts[3]!==job.member_id)return false;
  const reservation=await env.DB.prepare("SELECT revision FROM app_reservations WHERE id=? AND state='confirmed'").bind(parts[1]).first();
  return !!reservation&&String(reservation.revision)===parts[2];
 }
 return arrivalCurrent(env,job,Date.now());
}
export async function drainPush(env,now=Date.now()){
 await env.DB.prepare("UPDATE app_push_jobs SET status='expired' WHERE status='queued' AND expires_at<=?").bind(now).run();
 await env.DB.prepare("UPDATE app_push_jobs SET status='unknown',finished_at=? WHERE status='sending' AND claimed_at<?").bind(now,now-120000).run();
 const jobs=await env.DB.prepare("SELECT id FROM app_push_jobs WHERE status='queued' AND due_at<=? AND expires_at>? ORDER BY due_at LIMIT 12").bind(now,now).all();
 for(const j of jobs.results){
  const at=Date.now();
  const job=await env.DB.prepare("UPDATE app_push_jobs SET status='sending',attempts=attempts+1,claimed_at=? WHERE id=? AND status='queued' AND due_at<=? AND expires_at>? AND NOT EXISTS(SELECT 1 FROM app_push_jobs q WHERE q.member_id=app_push_jobs.member_id AND q.id<>app_push_jobs.id AND q.status IN ('sending','accepted','confirmed','unknown','rejected') AND q.claimed_at>?) RETURNING *").bind(at,j.id,at,at,at-15000).first();
  if(!job)continue;
  let result={status:'unknown',http:null,code:null};
  try{
   const pref=await env.DB.prepare('SELECT quiet_start,quiet_end FROM app_push_preferences WHERE member_id=?').bind(job.member_id).first();
   const binding=await env.DB.prepare('SELECT spt_cipher FROM app_push_bindings WHERE member_id=?').bind(job.member_id).first();
   if(job.expires_at<=Date.now())result.status='expired';
   else {
    const suppressed=job.kind!=='test'&&quietNow(pref?.quiet_start,pref?.quiet_end,Date.now())?'muted':!binding?'unbound':null;
    const spt=suppressed?null:await decryptSpt(env,job.member_id,binding.spt_cipher);
    if(!await jobStillApplies(env,job)||job.expires_at<=Date.now())result.status='expired';
    else if(suppressed)result.status=suppressed;
    else {
     const url=job.invite_id?'https://qidongapp.apexdaishi.xyz/game/'+job.invite_id:'https://qidongapp.apexdaishi.xyz/open/'+(['reservation','reminder'].includes(job.kind)?'schedule':'me');
     result=await new WxPusherProvider().send(spt,job.content,url);
    }
   }
  }catch{result.status='unknown';}
  if(job.kind!=='arrival'&&result.status==='retry'&&job.attempts<3&&Date.now()+60000<job.expires_at){
   await env.DB.prepare("UPDATE app_push_jobs SET status='queued',due_at=?,provider_http=?,provider_code=? WHERE id=? AND status='sending'").bind(Date.now()+60000*job.attempts,result.http,result.code,job.id).run();
  }else{
   await env.DB.prepare("UPDATE app_push_jobs SET status=?,finished_at=?,provider_http=?,provider_code=? WHERE id=? AND status='sending'").bind(result.status==='retry'?'rejected':result.status,Date.now(),result.http,result.code,job.id).run();
  }
 }
}
