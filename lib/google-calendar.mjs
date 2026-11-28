import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {db,error,origin,hash,randomState,same} from './server.mjs';

export const scope='https://www.googleapis.com/auth/calendar.app.created';
export function settings(){
 const base=process.env.GOOGLE_CALENDAR_ORIGIN||origin,parsed=new URL(base);
 if(parsed.protocol!=='https:'||parsed.origin!==base)throw error('Google Calendar callback configuration is invalid.',503);
 return {origin:base,redirect:base+'/api/google-calendar/callback'};
}
export const configured=()=>Boolean(process.env.GOOGLE_CALENDAR_CLIENT_ID&&process.env.GOOGLE_CALENDAR_CLIENT_SECRET&&/^[a-f0-9]{64}$/i.test(process.env.GOOGLE_CALENDAR_TOKEN_KEY||''));
export const cookie=(value,age)=>`ridevector_google_calendar=${value}; Path=/api/google-calendar/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
export const stateCookie=req=>req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith('ridevector_google_calendar='))?.split('=')[1];
export const challenge=value=>createHash('sha256').update(value).digest('base64url');
export function seal(value,user){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(process.env.GOOGLE_CALENDAR_TOKEN_KEY,'hex'),iv);cipher.setAAD(Buffer.from('ridevector:google:'+user));
 return ['v1',iv.toString('base64url'),Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]).toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.');
}
export function unseal(value,user){
 const [version,iv,data,tag]=value.split('.');if(version!=='v1')throw error('Reconnect Google Calendar.',401);
 const cipher=createDecipheriv('aes-256-gcm',Buffer.from(process.env.GOOGLE_CALENDAR_TOKEN_KEY,'hex'),Buffer.from(iv,'base64url'));cipher.setAAD(Buffer.from('ridevector:google:'+user));cipher.setAuthTag(Buffer.from(tag,'base64url'));
 return JSON.parse(Buffer.concat([cipher.update(Buffer.from(data,'base64url')),cipher.final()]).toString());
}
export const connection=async user=>(await db('google_calendar_connections?user_id=eq.'+encodeURIComponent(user)+'&select=*'))?.[0];
async function tokenRequest(fields){
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:process.env.GOOGLE_CALENDAR_CLIENT_ID,client_secret:process.env.GOOGLE_CALENDAR_CLIENT_SECRET,...fields}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw error('Google authorization expired or could not be completed. Reconnect Google Calendar.',r.status===400||r.status===401?401:502);
 return r.json();
}
async function google(path,token,{method='GET',body}={}){
 const r=await fetch('https://www.googleapis.com/calendar/v3/'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok){const e=error(r.status===429?'Google Calendar is busy. Wait a moment and try again.':r.status===401?'Reconnect Google Calendar to renew access.':r.status===404?'The RideVector Google calendar was removed. Disconnect and reconnect to create a new one.':'Google Calendar could not finish this request. Please retry.',r.status===429?429:r.status===401?401:502);e.googleStatus=r.status;throw e;}
 return r.status===204?null:r.json();
}
// All mutations, token refreshes and reconnects share one per-account lease.
export async function locked(user,fn){
 const operation=randomUUID(),now=new Date().toISOString();
 const rows=await db('google_calendar_connections?user_id=eq.'+user+'&or=(busy_until.is.null,busy_until.lt.'+now+')',{method:'PATCH',body:{operation_id:operation,busy_until:new Date(Date.now()+90000).toISOString()}});
 if(!rows?.length)throw error('Another Google Calendar operation is running. Please retry shortly.',409);
 const c=rows[0],save=async values=>{const saved=await db('google_calendar_connections?user_id=eq.'+user+'&operation_id=eq.'+operation,{method:'PATCH',body:values});if(!saved?.length)throw error('Google Calendar connection changed. Please retry.',409);Object.assign(c,values);};
 try{return await fn(c,save);}finally{await db('google_calendar_connections?user_id=eq.'+user+'&operation_id=eq.'+operation,{method:'PATCH',body:{operation_id:null,busy_until:null}});}
}
export async function start(user){
 if(!configured())throw error('Google Calendar setup is pending. The site owner must configure the Google OAuth client.',503);
 const state=randomState(),verifier=randomBytes(32).toString('base64url'),version=randomUUID();
 await db('google_calendar_connections?on_conflict=user_id',{method:'POST',body:{user_id:user},prefer:'resolution=ignore-duplicates,return=representation'});
 await locked(user,async(c,save)=>{await save({oauth_version:version});
 await db('google_calendar_oauth_states?expires_at=lt.'+encodeURIComponent(new Date().toISOString()),{method:'DELETE'});
 await db('google_calendar_oauth_states',{method:'POST',body:{user_id:user,state_hash:hash(state),code_verifier:verifier,oauth_version:version,expires_at:new Date(Date.now()+600000).toISOString()}});});
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');url.search=new URLSearchParams({client_id:process.env.GOOGLE_CALENDAR_CLIENT_ID,redirect_uri:settings().redirect,response_type:'code',scope,access_type:'offline',prompt:'consent select_account',state,code_challenge:challenge(verifier),code_challenge_method:'S256'}).toString();
 return {url:url.toString(),cookie:cookie(hash(state),600)};
}
export async function callback(req){
 const {state,code,error:denied}=req.query;
 if(!configured()||typeof state!=='string'||!/^[a-f0-9]{64}$/.test(state)||!same(hash(state),stateCookie(req)))throw error('Google sign-in expired. Start again in RideVector.',401);
 const rows=await db('google_calendar_oauth_states?state_hash=eq.'+hash(state)+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString()),{method:'DELETE'}),entry=rows?.[0];
 if(!entry)throw error('Google sign-in expired. Start again in RideVector.',401);
 if(denied)return 'denied';if(typeof code!=='string'||!code)throw error('Google did not return an authorization code.',401);
 // Code exchange is serialized with sync/disconnect so a reconnect cannot replace
 // credentials while another request is writing to the previous Google account.
 await locked(entry.user_id,async(c,save)=>{
  if(c.oauth_version!==entry.oauth_version)throw error('This Google sign-in was replaced or disconnected. Start again.',401);
  const token=await tokenRequest({grant_type:'authorization_code',code,code_verifier:entry.code_verifier,redirect_uri:settings().redirect});
  if(!token.access_token||!token.refresh_token||(!Number.isFinite(token.expires_in)||token.expires_in<=0)||!String(token.scope||'').split(' ').includes(scope))throw error('Google did not grant Calendar access. Start again and allow the requested permission.',401);
  // Every new authorization creates a new app-owned calendar on first Sync now.
  // This also safely handles choosing a different Google account on reconnect.
  await save({tokens:seal({access:token.access_token,refresh:token.refresh_token},entry.user_id),expires_at:Math.floor(Date.now()/1000)+token.expires_in,calendar_id:null,last_synced_at:null,oauth_version:null});
 });return 'connected';
}
async function access(c,save){
 if(!c.tokens)throw error('Connect Google Calendar first.',409);let tokens=unseal(c.tokens,c.user_id);
 if(c.expires_at<Date.now()/1000+90){const fresh=await tokenRequest({grant_type:'refresh_token',refresh_token:tokens.refresh});if(!fresh.access_token||(!Number.isFinite(fresh.expires_in)||fresh.expires_in<=0))throw error('Reconnect Google Calendar.',401);tokens={access:fresh.access_token,refresh:fresh.refresh_token||tokens.refresh};await save({tokens:seal(tokens,c.user_id),expires_at:Math.floor(Date.now()/1000)+fresh.expires_in});}
 return tokens.access;
}
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const nextDay=value=>{const d=new Date(value+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
export function calendarEvents(user,sessions,races){
 const owner=hash(user),events=[];
 function add(kind,row,title,start,end,description){if(!validDate(start)||!validDate(end)||end<start)return;events.push({id:hash('rv:'+user+':'+kind+':'+row.id),summary:String(title).slice(0,1024),start:{date:start},end:{date:nextDay(end)},description,status:'confirmed',visibility:'private',transparency:'transparent',extendedProperties:{private:{rvOwner:owner,rvSource:kind+':'+row.id}}});}
 for(const s of sessions.filter(s=>!s.archived&&s.status!=='skipped'))add('session',s,(s.status==='completed'?'Completed · ':'')+s.title,s.session_date,s.session_date,[s.session_type==='rest'?'Rest / recovery day':'Training plan',s.duration_min?s.duration_min+' min target':'','Status: '+s.status,'Edit in RideVector.'].filter(Boolean).join('\n'));
 for(const r of races.filter(r=>!r.archived))add('race',r,r.name,r.race_date,r.race_end_date||r.race_date,'Race on your RideVector calendar. Edit in RideVector.');
 return events;
}
const comparable=e=>JSON.stringify([e.status||'confirmed',e.summary,e.start?.date,e.end?.date,e.description,e.visibility,e.transparency,e.extendedProperties?.private?.rvSource]);
export async function sync(user){return locked(user,async(c,save)=>{
 const token=await access(c,save),deadline=Date.now()+40000;
 if(!c.calendar_id){const calendar=await google('calendars',token,{method:'POST',body:{summary:'RideVector training',description:'Plans and races from RideVector. Edit them in RideVector.'}});if(!calendar?.id)throw error('Google did not create the calendar. Please retry.',502);await save({calendar_id:calendar.id});}
 const root='calendars/'+encodeURIComponent(c.calendar_id)+'/events';
 async function rows(table,order){const result=[];for(let offset=0;;offset+=500){const page=await db(table+'?user_id=eq.'+user+'&select=*&order='+order+'&limit=500&offset='+offset);result.push(...page);if(page.length<500)break;if(offset>=9500)throw error('Too many calendar entries to sync in one request.',413);}return result;}
 const [sessions,races]=await Promise.all([rows('training_sessions','session_date,id'),rows('races','race_date,id')]),wanted=calendarEvents(user,sessions,races),existing=[];
 let pageToken;do{if(Date.now()>deadline)throw error('Google Calendar took too long. Retry Sync now.',503);const query=new URLSearchParams({maxResults:'2500',privateExtendedProperty:'rvOwner='+hash(user)});if(pageToken)query.set('pageToken',pageToken);const page=await google(root+'?'+query,token);existing.push(...(page.items||[]));pageToken=page.nextPageToken;}while(pageToken);
 const byId=new Map(existing.map(e=>[e.id,e])),wantedIds=new Set(wanted.map(e=>e.id));let writes=0;
 // Deterministic IDs make retries safe after partial sync or network failures.
 for(const event of wanted){const prior=byId.get(event.id);if(prior&&comparable(prior)===comparable(event))continue;if(writes>=60||Date.now()>deadline)return {hasMore:true,writes};
  if(prior)await google(root+'/'+event.id,token,{method:'PUT',body:event});
  else try{await google(root,token,{method:'POST',body:event});}catch(e){if(e.googleStatus!==409)throw e;const found=await google(root+'/'+event.id,token);if(found.extendedProperties?.private?.rvOwner!==hash(user)&&!(found.status==='cancelled'&&found.id===event.id))throw error('Calendar event ownership did not match.',409);await google(root+'/'+event.id,token,{method:'PUT',body:event});}
  writes++;
 }
 for(const event of existing){if(wantedIds.has(event.id)||event.extendedProperties?.private?.rvOwner!==hash(user))continue;if(writes>=60||Date.now()>deadline)return {hasMore:true,writes};await google(root+'/'+event.id,token,{method:'DELETE'});writes++;}
 const at=new Date().toISOString();await save({last_synced_at:at});return {hasMore:false,writes,lastSynced:at};
 });}
export async function disconnect(user){return locked(user,async(c,save)=>{
 let revocationPending=false;
 if(c.tokens){const tokens=unseal(c.tokens,user);try{const r=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:tokens.refresh}),signal:AbortSignal.timeout(10000)});revocationPending=!r.ok&&r.status!==400;}catch{revocationPending=true;}}
 await save({tokens:null,expires_at:null,calendar_id:null,last_synced_at:null,oauth_version:null});
 await db('google_calendar_oauth_states?user_id=eq.'+user,{method:'DELETE'});
 return {disconnected:true,revocationPending};
 });}
