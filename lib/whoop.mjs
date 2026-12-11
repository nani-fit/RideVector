import {recordProviderSync} from './provider-sync-history.mjs';
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes,randomUUID} from 'node:crypto';
import {providerSignIn,providerCallbackOrigin,providerStateHash} from './provider-sign-in.mjs';
import {db,error,identify,json,method,origin,randomState,serviceKey,supabaseURL} from './server.mjs';

const host='https://api.prod.whoop.com';
const scope='read:workout read:recovery read:sleep offline';
const callbackPath='/api/whoop/callback';

const cookieName='vector_whoop_state';
const statePattern=/^[A-Za-z0-9_-]{8}$/;
const browserSecretPattern=/^[a-f0-9]{64}$/;
const browserBoundState=(callbackOrigin,state,secret)=>providerStateHash(callbackOrigin,state+':'+secret);
const leaseSeconds=60;
const authCookie=(value,seconds)=>cookieName+'='+value+'; Path='+callbackPath+'; Max-Age='+seconds+'; HttpOnly; Secure; SameSite=Lax';
const ownerPath=user=>'whoop_connections?user_id=eq.'+encodeURIComponent(user);
const leasePath=row=>ownerPath(row.user_id)+'&operation_id=eq.'+row.operation_id;
export const configured=()=>Boolean(serviceKey()&&supabaseURL()&&process.env.WHOOP_CLIENT_ID&&process.env.WHOOP_CLIENT_SECRET);
const validNumber=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:null;

function encryptionKey(){
 // The legacy origin is part of the v1 key derivation for stored connections.
 return hkdfSync('sha256',process.env.WHOOP_CLIENT_SECRET,'vector-whoop-tokens-v1',origin,32);
}
export function sealWhoopTokens(tokens,user){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv,{authTagLength:16});
 cipher.setAAD(Buffer.from(user));
 return [iv,Buffer.concat([cipher.update(JSON.stringify(tokens),'utf8'),cipher.final()]),cipher.getAuthTag()]
  .map(buffer=>buffer.toString('base64url')).join('.');
}
export function unsealWhoopTokens(value,user){
 try{
  const parts=value.split('.');
  if(parts.length!==3)throw Error('Invalid token envelope');
  const [iv,encrypted,tag]=parts.map(part=>Buffer.from(part,'base64url'));
  if(iv.length!==12||tag.length!==16)throw Error('Invalid token envelope');
  const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),iv,{authTagLength:16});
  decipher.setAAD(Buffer.from(user));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(encrypted),decipher.final()]).toString('utf8'));
 }catch{throw error('WHOOP credentials changed. Disconnect and reconnect your account.',401);}
}

function tokenFields(data,scopeFallback){
 const granted=typeof data?.scope==='string'?data.scope:scopeFallback;
 if(!['read:workout','read:recovery','read:sleep'].every(p=>granted?.split(/\s+/).includes(p))||
   typeof data?.access_token!=='string'||!data.access_token||typeof data?.refresh_token!=='string'||!data.refresh_token||
   !Number.isFinite(data?.expires_in)||data.expires_in<=0)throw error('WHOOP did not grant the required read permissions. Reconnect to try again.',401);
 return {access:data.access_token,refresh:data.refresh_token,scope:granted,expires:Date.now()+data.expires_in*1000};
}

export function whoopSnapshot({workouts,recovery,sleep}){
 const rows=Array.isArray(workouts?.records)?workouts.records:[];
 const activities=rows.slice(0,25).filter(row=>validDate(row?.start)&&validDate(row?.end)&&Date.parse(row.end)>=Date.parse(row.start)).map(row=>{
  const score=row.score_state==='SCORED'?row.score:null;
  return {sport:typeof row.sport_name==='string'?row.sport_name.slice(0,90):'activity',start:row.start,end:row.end,
   strain:validNumber(score?.strain),averageHr:validNumber(score?.average_heart_rate)};
 });
 const recentRecovery=Array.isArray(recovery?.records)?recovery.records[0]:null;
 const recentSleep=Array.isArray(sleep?.records)?sleep.records.find(row=>row?.nap===false&&validDate(row.end)):null;
 const r=recentRecovery?.score_state==='SCORED'?recentRecovery.score:null;
 const s=recentSleep?.score_state==='SCORED'?recentSleep.score:null;
 const stages=['light','slow_wave','rem'].map(stage=>validNumber(s?.stage_summary?.['total_'+stage+'_sleep_time_milli']));
 return {
  activities,
  recovery:recentRecovery?{updated:validDate(recentRecovery.updated_at),score:validNumber(r?.recovery_score),hrv:validNumber(r?.hrv_rmssd_milli),restingHr:validNumber(r?.resting_heart_rate)}:null,
  sleep:recentSleep?{end:recentSleep.end,score:validNumber(s?.sleep_performance_percentage),duration:stages.every(value=>value!==null)?stages.reduce((a,b)=>a+b,0):null}:null,
 };
}

export function createWhoopHandler(deps={}){
 const {save=db,request=fetch,account=identify,isConfigured=configured}=deps;
 async function tokenRequest(fields){
  const result=await request(host+'/oauth/oauth2/token',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
   body:new URLSearchParams({client_id:process.env.WHOOP_CLIENT_ID,client_secret:process.env.WHOOP_CLIENT_SECRET,...fields}),
   signal:AbortSignal.timeout(8000)});
  if(!result.ok)throw error('WHOOP authorization could not be completed. Reconnect to try again.',[400,401,403].includes(result.status)?401:502);
  return result.json();
 }
 async function whoop(path,token,verb='GET'){
  const response=await request(host+'/developer/v2/'+path,{method:verb,redirect:'error',
   headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
  if(!response.ok){
   const status=response.status;
   if(status===429)throw error('WHOOP’s rate limit was reached. Wait a minute and try again.',429);
   if([401,403].includes(status))throw error('WHOOP access expired. Disconnect and reconnect.',401);
   throw error('WHOOP could not load the requested data. Try again later.',502);
  }
  return verb==='DELETE'?null:response.json();
 }
 async function lease(user){
  const filter=ownerPath(user)+'&or=(busy_until.is.null,busy_until.lt.'+encodeURIComponent(new Date().toISOString())+')';
  const rows=await save(filter,{method:'PATCH',body:{operation_id:randomUUID(),busy_until:new Date(Date.now()+leaseSeconds*1000).toISOString()}});
  if(!rows?.length)throw error('WHOOP is busy or disconnected. Wait a moment and try again.',409);
  return rows[0];
 }
 async function access(row){
  const tokens=unsealWhoopTokens(row.token_ciphertext,row.user_id);
  if(tokens.expires>Date.now()+90000)return tokens.access;
  const fresh=tokenFields(await tokenRequest({grant_type:'refresh_token',refresh_token:tokens.refresh,scope:'offline'}),tokens.scope);
  const saved=await save(leasePath(row),{method:'PATCH',body:{token_ciphertext:sealWhoopTokens(fresh,row.user_id)}});
  if(!saved?.length)throw error('The WHOOP connection changed. Try again.',409);
  return fresh.access;
 }
 async function callback(req,res){
  res.setHeader('Referrer-Policy','no-referrer');
  const callbackOrigin=providerCallbackOrigin(req);
  const finish=result=>res.redirect(303,callbackOrigin+'/?whoop='+result+'#connections');
  try{
   const {state,code,error:denied}=req.query;
   const browser=req.headers.cookie?.split(';').map(part=>part.trim()).find(part=>part.startsWith(cookieName+'='))?.slice(cookieName.length+1);
   if(typeof state!=='string'||!statePattern.test(state)||!browserSecretPattern.test(browser||''))return finish('expired');
   res.setHeader('Set-Cookie',authCookie('',0));
   const filter='whoop_oauth_states?state_hash=eq.'+browserBoundState(callbackOrigin,state,browser)+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString());
   const [entry]=await save(filter,{method:'DELETE'})||[];
   if(!entry)return finish('expired');
   if(denied)return finish('denied');
   if(!isConfigured()||typeof code!=='string'||!code||code.length>1500)return finish('failed');
   const tokens=tokenFields(await tokenRequest({grant_type:'authorization_code',code,redirect_uri:callbackOrigin+callbackPath}),scope);
   await save('whoop_connections?on_conflict=user_id',{method:'POST',prefer:'resolution=ignore-duplicates,return=minimal',
    body:{user_id:entry.user_id,token_ciphertext:sealWhoopTokens(tokens,entry.user_id)}});
   return finish('connected');
  }catch{return finish('failed');}
 }
 async function loadSnapshot(user){
  const row=await lease(user);
  try{
   const token=await access(row);
   const start=encodeURIComponent(new Date(Date.now()-7*86400000).toISOString());
   const requests={workouts:'activity/workout?limit=25&start='+start,recovery:'recovery?limit=1&start='+start,sleep:'activity/sleep?limit=10&start='+start};
   const sections=Object.keys(requests);
   const results=await Promise.allSettled(sections.map(key=>whoop(requests[key],token)));
   if(results.every(result=>result.status==='rejected'))throw results.find(result=>result.reason?.status===401)?.reason||results[0].reason;
   const data=Object.fromEntries(sections.map((key,index)=>[key,results[index].value]));
   return {...whoopSnapshot(data),unavailable:sections.filter((key,index)=>results[index].status==='rejected')};
  }finally{
   await save(leasePath(row),{method:'PATCH',body:{operation_id:null,busy_until:null},prefer:'return=minimal'}).catch(()=>{});
  }
 }
 return async(req,res)=>{
  const action=req.query?.whoopAction;
  if(!['status','start','callback','snapshot','disconnect'].includes(action))throw error('WHOOP endpoint not found.',404);
  method(req,action==='status'||action==='callback'?['GET']:['POST']);
  res.setHeader('Cache-Control','no-store');
  if(action==='callback')return callback(req,res);
  const user=await account(req);
  if(!isConfigured()){
   if(action==='status')return json(res,200,{configured:false,connected:false});
   throw error('WHOOP is waiting for developer credentials.',503);
  }
  if(action==='status'||action==='start'){
   const rows=await save(ownerPath(user)+'&select=user_id');
   const connected=Boolean(rows?.length);
   if(action==='status')return json(res,200,{configured:true,connected});
   const setup=providerSignIn(req,'whoop');
   if(setup.url)return json(res,200,setup);
   if(connected)throw error('Disconnect your current WHOOP account before connecting another.',409);
   // WHOOP requires exactly eight characters in the OAuth state parameter.
   // Bind it to an independent browser secret before storing the state hash.
   const state=randomBytes(6).toString('base64url'),browserSecret=randomState();
   await save('whoop_oauth_states?expires_at=lt.'+encodeURIComponent(new Date().toISOString()),{method:'DELETE',prefer:'return=minimal'});
   await save('whoop_oauth_states?on_conflict=user_id',{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',
    body:{user_id:user,state_hash:browserBoundState(setup.origin,state,browserSecret),expires_at:new Date(Date.now()+600000).toISOString()}});
   res.setHeader('Set-Cookie',authCookie(browserSecret,600));
   const url=new URL(host+'/oauth/oauth2/auth');
   url.search=new URLSearchParams({response_type:'code',client_id:process.env.WHOOP_CLIENT_ID,redirect_uri:setup.origin+callbackPath,scope,state});
   return json(res,200,{url:url.toString()});
  }
  if(action==='snapshot'){
   const result=await recordProviderSync('whoop',user,()=>loadSnapshot(user));
   return json(res,200,result);
  }
  const row=await lease(user);
  try{
   try{await whoop('user/access',await access(row),'DELETE');}
   catch(problem){if(problem.status!==401)throw problem;}
   await save(leasePath(row),{method:'DELETE',prefer:'return=minimal'});
   await save('whoop_oauth_states?user_id=eq.'+encodeURIComponent(user),{method:'DELETE',prefer:'return=minimal'});
   return json(res,200,{connected:false});
  }finally{
   await save(leasePath(row),{method:'PATCH',body:{operation_id:null,busy_until:null},prefer:'return=minimal'}).catch(()=>{});
  }
 };
}
