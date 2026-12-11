import {recordProviderSync} from './provider-sync-history.mjs';
import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {providerSignIn,providerCallbackOrigin,providerStateHash} from './provider-sign-in.mjs';
import {db,error,hash,identify,json,method,origin as productionOrigin,randomState,same,serviceKey,supabaseURL} from './server.mjs';
import {validateWorkout} from '../public/workouts.js';

const scope='https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly';
const callbackPath='/api/google-health/callback';
const cookieName='ridevector_google_health';
const source='google_health';
const dayMs=86_400_000;
const pageSize=25;
const indoorTypes=new Set(['STATIONARY_BIKE','SPINNING']);
const outdoorTypes=new Set(['BIKING','MOUNTAIN_BIKE','OUTDOOR_BIKE','ELECTRIC_BIKE']);
const sports=new Map([
 ['RUNNING','running'],['TREADMILL','running'],
 ['WALKING','walking'],['HIKING','walking'],['TREADMILL_WALK','walking'],['ELLIPTICAL','elliptical'],
 ['WEIGHTLIFTING','strength'],['FREE_WEIGHTS','strength'],['WEIGHTS','strength'],
 ['WEIGHT_MACHINES','strength'],['ROWING','rowing'],['ROWING_MACHINE','rowing'],
 ['SWIMMING','swimming'],['SWIMMING_POOL','swimming'],['SWIMMING_OPEN_WATER','swimming'],
 ['YOGA','yoga'],['PILATES','yoga'],
]);
const owner=user=>'user_id=eq.'+encodeURIComponent(user);
const connectionPath=user=>'google_health_connections?'+owner(user);
const cookie=(value,age)=>`${cookieName}=${value}; Path=${callbackPath}; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const optionalMeters=(value,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max*1000?value/1000:null;

// Google timestamps and durations can carry nanoseconds. Date.parse truncates
// timestamps to milliseconds, so compare full precision before rounding storage.
function timestampNanos(value){
 if(typeof value!=='string')return null;
 const parts=value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/);
 if(!parts)return null;const ms=Date.parse(parts[1]+parts[3]);
 return Number.isFinite(ms)?BigInt(ms)*1_000_000n+BigInt((parts[2]||'').padEnd(9,'0')):null;
}
function recordingResult(point,user){
 const reject=reason=>({item:null,reason}),workout=point?.exercise,type=workout?.exerciseType;
 const name=typeof workout?.displayName==='string'?workout.displayName.trim().slice(0,160):'';
 if(typeof type!=='string'||!type||type.length>100||typeof point?.name!=='string'||
   !/^users\/[^/]+\/dataTypes\/exercise\/dataPoints\/[^/]+$/.test(point.name)||point.name.length>400)return reject('missing_details');
 const start=timestampNanos(workout.interval?.startTime),end=timestampNanos(workout.interval?.endTime);
 if(start===null||end===null||end-start<1_000_000_000n)return reject('invalid_time');
 const elapsed=end-start;let active=elapsed;
 if(workout.activeDuration!=null){
  const parts=typeof workout.activeDuration==='string'&&workout.activeDuration.match(/^(\d{1,12})(?:\.(\d{1,9}))?s$/);
  if(!parts)return reject('invalid_duration');
  active=BigInt(parts[1])*1_000_000_000n+BigInt((parts[2]||'').padEnd(9,'0'));
 }
 if(active<1_000_000_000n||active>elapsed||active>604800_000_000_000n)return reject('invalid_duration');
 const distance=optionalMeters(workout.metricsSummary?.distanceMillimeters,10_000_000);
 const rate=workout.metricsSummary?.averageHeartRateBeatsPerMinute;
 const bpm=typeof rate==='number'||(typeof rate==='string'&&/^\d+$/.test(rate))?Number(rate):NaN;
 const averageHr=Number.isInteger(bpm)&&bpm>0&&bpm<=300?bpm:null;
 const record={user_id:user,name:name||'Google Health workout',started_at:new Date(workout.interval.startTime).toISOString(),
  duration_s:Math.round(Number(active)/1e9),distance_m:distance,average_hr:averageHr,source,source_id:hash(point.name)};
 const indoor=indoorTypes.has(type);
 if(indoor||outdoorTypes.has(type))return {item:{table:'rides',record:{...record,indoor,
  distance_m:indoor&&distance===0?null:distance,elevation_m:optionalMeters(workout.metricsSummary?.elevationGainMillimeters,100_000)??0}}};
 return {item:{table:'training_workouts',record:validateWorkout({...record,sport:sports.get(type)||'other',provider_type:type})}};
}
export function googleHealthRecording(point,user){return recordingResult(point,user).item??null;}

export function settings(){
 const base=process.env.GOOGLE_HEALTH_ORIGIN;
 let origin;
 try{const url=new URL(base);if(url.protocol==='https:'&&url.origin===base)origin=base;}catch{}
 const key=process.env.GOOGLE_HEALTH_TOKEN_KEY;
 if(!origin||(process.env.VERCEL_ENV==='production'&&origin!==productionOrigin)||
   !process.env.GOOGLE_HEALTH_CLIENT_ID||
   !process.env.GOOGLE_HEALTH_CLIENT_SECRET||!serviceKey()||!supabaseURL()||!/^[a-f0-9]{64}$/i.test(key||''))return null;
 return {origin,redirect:origin+callbackPath,key:Buffer.from(key,'hex'),
  clientId:process.env.GOOGLE_HEALTH_CLIENT_ID,clientSecret:process.env.GOOGLE_HEALTH_CLIENT_SECRET};
}

function seal(tokens,user,key){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('ridevector:google-health:'+user));
 return [iv,Buffer.concat([cipher.update(JSON.stringify(tokens)),cipher.final()]),cipher.getAuthTag()]
  .map(part=>part.toString('base64url')).join('.');
}

function unseal(value,user,key){
 try{
  const [iv,data,tag]=value.split('.').map(part=>Buffer.from(part,'base64url'));
  const cipher=createDecipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from('ridevector:google-health:'+user));
  cipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([cipher.update(data),cipher.final()]));
 }catch{throw error('Reconnect Google Health to renew access.',401);}
}

export function createGoogleHealthHandler({save=db,request=fetch,account=identify,config=settings}={}){
 async function invited(user){
  const rows=await save('google_health_invites?'+owner(user)+'&select=user_id');
  return Boolean(rows?.length);
 }
 async function requireInvite(user){
  if(!await invited(user))throw error('Google Health imports are available by invitation only.',403);
 }
 async function google(url,options={}){
  const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(7000),...options});
  if(response.status===429)throw error('Google Health is busy. Try again shortly.',429);
  if([400,401,403].includes(response.status))throw error('Google Health could not authorize this request. Reconnect and try again.',401);
  if(!response.ok)throw error('Google Health is temporarily unavailable.',502);
  return response;
 }
 const form=values=>({method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values)});
 async function token(config,fields){
  return (await google('https://oauth2.googleapis.com/token',form({client_id:config.clientId,client_secret:config.clientSecret,...fields}))).json();
 }
 async function health(path,access){
  return (await google('https://health.googleapis.com/v4/users/me/'+path,{headers:{Authorization:'Bearer '+access}})).json();
 }
 async function locked(user,run){
  const operation=randomUUID(),now=new Date();
  const [row]=await save(connectionPath(user)+'&or=(busy_until.is.null,busy_until.lt.'+encodeURIComponent(now.toISOString())+')',{
   method:'PATCH',body:{operation_id:operation,busy_until:new Date(now.getTime()+90_000).toISOString()},
  })||[];
  if(!row)throw error('Google Health is busy or disconnected. Try again shortly.',409);
  const path=connectionPath(user)+'&operation_id=eq.'+operation;
  const update=async body=>{
   const rows=await save(path,{method:'PATCH',body});
   if(!rows?.length)throw error('The Google Health connection changed. Try again.',409);
  };
  try{return await run(row,update,operation);}
  finally{await save(path,{method:'PATCH',prefer:'return=minimal',body:{operation_id:null,busy_until:null}}).catch(()=>{});}
 }

 async function start(user,configuration){
  const state=randomState(),stateHash=providerStateHash(configuration.origin,state),verifier=randomBytes(32).toString('base64url'),version=randomUUID();
  await save('google_health_connections?on_conflict=user_id',{method:'POST',prefer:'resolution=ignore-duplicates,return=minimal',body:{user_id:user}});
  await locked(user,async(row,update)=>{
   await update({oauth_version:version});
   await save('google_health_oauth_states?on_conflict=user_id',{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',
    body:{user_id:user,state_hash:stateHash,verifier,oauth_version:version,expires_at:new Date(Date.now()+600_000).toISOString()}});
  });
  const parameters=new URLSearchParams({client_id:configuration.clientId,redirect_uri:configuration.redirect,
   response_type:'code',scope,access_type:'offline',prompt:'consent select_account',state,
   code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
  return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+parameters,cookie:cookie(stateHash,600)};
 }

 async function callback(req,res,configuration){
  const finish=result=>res.redirect(303,configuration.origin+'/?googlehealth='+result+'#connections');
  res.setHeader('Referrer-Policy','no-referrer');
  const {state,code,error:denied}=req.query;
  const browser=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  if(typeof state!=='string'||!/^[a-f0-9]{64}$/.test(state)||!/^[a-f0-9]{64}$/.test(browser||''))return finish('expired');
  const stateHash=providerStateHash(configuration.origin,state);
  if(!same(stateHash,browser))return finish('expired');
  res.setHeader('Set-Cookie',cookie('',0));
  try{
   const [pending]=await save('google_health_oauth_states?state_hash=eq.'+stateHash+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString()),
    {method:'DELETE'})||[];
   if(!pending)return finish('expired');
   if(denied)return finish('denied');
   if(typeof code!=='string'||!code||code.length>2048)return finish('failed');
   const result=await locked(pending.user_id,async(row,update)=>{
    if(row.oauth_version!==pending.oauth_version)return 'expired';
    if(!await invited(pending.user_id))return 'not_invited';
    const grant=await token(configuration,{grant_type:'authorization_code',code,code_verifier:pending.verifier,redirect_uri:configuration.redirect});
    if(!grant.access_token||!grant.refresh_token||!String(grant.scope||'').split(/\s+/).includes(scope)||
      !Number.isFinite(grant.expires_in)||grant.expires_in<=0)return 'permission';
    const identity=await health('identity',grant.access_token);
    if(typeof identity.healthUserId!=='string'||!/^[-A-Za-z0-9]{1,63}$/.test(identity.healthUserId))return 'failed';
    const subject=hash(identity.healthUserId);
    if(row.subject&&row.subject!==subject)return 'different';
    if(!await invited(pending.user_id))return 'not_invited';
    const tokens={access:grant.access_token,refresh:grant.refresh_token};
    await update({subject,oauth_version:null,tokens:seal(tokens,pending.user_id,configuration.key),
     expires_at:new Date(Date.now()+grant.expires_in*1000).toISOString()});
    return 'connected';
   });
   return finish(result);
  }catch{return finish('failed');}
 }

 async function importPage(row,update,configuration,older){
  if(!row.tokens)throw error('Connect Google Health first.',409);
  if(older&&!row.page_token)throw error('There are no more workouts in the import window.',409);
  const tokens=unseal(row.tokens,row.user_id,configuration.key);
  if(Date.parse(row.expires_at)<=Date.now()+60_000){
   const grant=await token(configuration,{grant_type:'refresh_token',refresh_token:tokens.refresh});
   if(!grant.access_token||!Number.isFinite(grant.expires_in)||grant.expires_in<=0||
     (grant.scope&&!grant.scope.split(/\s+/).includes(scope)))throw error('Reconnect Google Health to renew access.',401);
   tokens.access=grant.access_token;
   tokens.refresh=grant.refresh_token||tokens.refresh;
   await update({tokens:seal(tokens,row.user_id,configuration.key),expires_at:new Date(Date.now()+grant.expires_in*1000).toISOString()});
  }
  const end=older?row.window_end:new Date().toISOString();
  const from=Date.parse(end)-90*dayMs;
  const through=Date.parse(end);
  // Google's exercise filter uses civil dates. Pad by a day for device time zones,
  // then enforce the exact time window after converting to UTC.
  const after=new Date(from-dayMs).toISOString().slice(0,10);
  const before=new Date(through+2*dayMs).toISOString().slice(0,10);
  const params=new URLSearchParams({pageSize:String(pageSize),
   filter:`exercise.interval.civil_start_time >= "${after}" AND exercise.interval.civil_start_time < "${before}"`,
   fields:'nextPageToken,dataPoints(name,exercise(exerciseType,displayName,activeDuration,interval(startTime,endTime),metricsSummary(distanceMillimeters,elevationGainMillimeters,averageHeartRateBeatsPerMinute)))'});
  if(older)params.set('pageToken',row.page_token);
  const page=await health('dataTypes/exercise/dataPoints?'+params,tokens.access);
  await requireInvite(row.user_id);
  const records=new Map(),skipReasons={};
  const skip=reason=>{skipReasons[reason]=(skipReasons[reason]||0)+1;};
  for(const point of page.dataPoints||[]){
   const {item,reason}=recordingResult(point,row.user_id);
   if(!item){skip(reason);continue;}
   const started=Date.parse(item.record.started_at);
   if(started<from||started>=through){skip('outside_window');continue;}
   if(records.has(item.record.source_id)){skip('duplicate');continue;}
   records.set(item.record.source_id,item);
  }
  for(const table of ['rides','training_workouts']){
   const batch=[...records.values()].filter(item=>item.table===table).map(item=>item.record);
   if(batch.length)await save(table+'?on_conflict=user_id,source,source_id',{method:'POST',body:batch,
    prefer:'resolution=merge-duplicates,return=minimal'});
  }
  const next=page.nextPageToken||null;
  const lastSynced=new Date().toISOString();
  await update({page_token:next,window_end:end,last_synced_at:lastSynced});
  return {imported:records.size,skipped:(page.dataPoints?.length||0)-records.size,skipReasons,hasMore:Boolean(next),lastSynced,
   withoutDistance:[...records.values()].filter(item=>item.table==='rides'&&item.record.distance_m==null).length};
 }

 return async(req,res)=>{
  const action=req.query?.googleHealthAction;
  if(!['status','start','callback','import','older','disconnect'].includes(action))throw error('Google Health endpoint not found.',404);
  method(req,action==='status'||action==='callback'?['GET']:['POST']);
  res.setHeader('Cache-Control','private, no-store');
  const configuration=config();
  if(action==='callback'){
   if(!configuration)throw error('The Google Health pilot is unavailable.',404);
   const origin=providerCallbackOrigin(req,configuration.origin);
   return callback(req,res,{...configuration,origin,redirect:origin+callbackPath});
  }
  if(!configuration){
   if(action==='status')return json(res,200,{configured:false});
   throw error('The Google Health pilot is unavailable.',404);
  }
  const user=await account(req);
  if(action==='status'){
   const [allowed,rows]=await Promise.all([invited(user),save(connectionPath(user)+'&select=subject,page_token,last_synced_at')]);
   const row=rows?.[0],connected=Boolean(row?.subject);
   return json(res,200,{configured:allowed||connected,invited:allowed,connected,
    hasMore:allowed&&Boolean(row?.page_token),lastSynced:row?.last_synced_at||null});
  }
  if(action!=='disconnect'){
   await requireInvite(user);
  }
  if(action==='start'){
   const setup=providerSignIn(req,'google-health',configuration.origin);
   if(setup.url)return json(res,200,setup);
   const result=await start(user,{...configuration,origin:setup.origin,redirect:setup.origin+callbackPath});
   res.setHeader('Set-Cookie',result.cookie);
   return json(res,200,{url:result.url});
  }
  if(action!=='disconnect'){
   const result=await recordProviderSync('googleHealth',user,()=>locked(user,(row,update)=>importPage(row,update,configuration,action==='older')));
   return json(res,200,result);
  }
  return locked(user,async(row,update,operation)=>{
   if(row.tokens){
    const tokens=unseal(row.tokens,user,configuration.key);
    try{await google('https://oauth2.googleapis.com/revoke',form({token:tokens.refresh}));}
    catch(problem){if(problem.status!==401)throw problem;}
   }
   await save('rpc/delete_google_health_imports',{method:'POST',body:{account_id:user,active_operation:operation}});
   return json(res,200,{connected:false,invited:await invited(user)});
  });
 };
}
