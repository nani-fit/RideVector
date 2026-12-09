import assert from 'node:assert/strict';
import {calendarEvents,seal,unseal,scope,challenge,configured} from '../lib/google-calendar.mjs';
import handler from '../api/google-calendar/[action].mjs';
import {createGoogleCalendar} from '../public/google-calendar.js';
const user='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const env={...process.env},originalFetch=globalThis.fetch;
Object.assign(process.env,{GOOGLE_CALENDAR_CLIENT_ID:'client',GOOGLE_CALENDAR_CLIENT_SECRET:'client-secret',GOOGLE_CALENDAR_TOKEN_KEY:'a'.repeat(64),SUPABASE_URL:'https://google-calendar-test.invalid',SUPABASE_SECRET_KEY:'sb_secret_test',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'});
let tombstones=new Map();
let connections=[],states=[],events=[],writes=[],exchanges=[],pages=0,refreshes=0,revoked=false,denyRevoke=false,allowScope=true,refreshToken=true,failWrite=false,includeWorkouts=false;
let grantEmail=false,emailVerified=true,calendarRole='owner';
const googleEmail='calendar-owner@example.test',googleEmailScope='https://www.googleapis.com/auth/userinfo.email';
let sessions=[{id:'plan',title:'Endurance <b>ride</b>',session_date:'2026-12-01',session_type:'endurance',status:'planned',duration_min:90,notes:'PRIVATE NOTE'}],races=[{id:'race',name:'Two-day race',race_date:'2027-01-01',race_end_date:'2027-01-02'}];
const rides=[{id:'ride',name:'Evening ride',started_at:'2026-12-01T22:15:00-05:00',duration_s:900,indoor:true,source:'manual',gps:'PRIVATE GPS'}];
let workouts=[{id:'strength',name:'Strength session',sport:'strength',started_at:'2019-08-08T18:00:00Z',duration_s:1800,source:'manual',notes:'PRIVATE NOTE'}];
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input),body=options.body?String(options.body):'',verb=options.method||'GET';
 if(url.hostname==='google-calendar-test.invalid'){
  if(url.pathname==='/auth/v1/user')return Response.json({id:user});
  if(url.pathname==='/auth/v1/admin/users/'+user)return Response.json({id:user,app_metadata:{ridevector_calendar_workouts:includeWorkouts}});
  const table=url.pathname.split('/').at(-1);
  const exports={training_sessions:sessions,races,rides,training_workouts:workouts};
  if(Object.hasOwn(exports,table)){
   assert.equal(url.searchParams.get('user_id'),'eq.'+user);
   assert.doesNotMatch(url.searchParams.get('select'),/\*|notes|gps|average_hr/);
   if(table==='rides'||table==='training_workouts')assert.equal(includeWorkouts,true);
   return Response.json(exports[table]);
  }
  const rows=table==='google_calendar_connections'?connections:states;
  const matched=rows.filter(row=>{for(const [key,value] of url.searchParams){if(['user_id','state_hash','operation_id'].includes(key)&&value.startsWith('eq.')&&row[key]!==value.slice(3))return false;if(key==='expires_at'&&value.startsWith('gt.')&&row.expires_at<=value.slice(3))return false;if(key==='expires_at'&&value.startsWith('lt.')&&row.expires_at>=value.slice(3))return false;}if(url.searchParams.has('or')&&row.busy_until&&Date.parse(row.busy_until)>Date.now())return false;return true;});
  if(verb==='POST'){const row=JSON.parse(body);if(table==='google_calendar_connections'){if(!connections.some(c=>c.user_id===row.user_id))connections.push(row);}else states.push(row);return Response.json([row]);}
  if(verb==='PATCH'){const values=JSON.parse(body);matched.forEach(row=>Object.assign(row,values));return Response.json(matched);}
  if(verb==='DELETE'){if(table==='google_calendar_oauth_states')states=states.filter(row=>!matched.includes(row));return Response.json(matched);}
  return Response.json(matched);
 }
 if(url.hostname==='oauth2.googleapis.com'){
  const fields=new URLSearchParams(body);if(url.pathname==='/revoke'){revoked=true;assert.equal(fields.get('token'),'refresh');return new Response('',{status:denyRevoke?503:200});}
  assert.equal(fields.get('client_secret'),'client-secret');exchanges.push(fields);
  if(fields.get('grant_type')==='refresh_token'){refreshes++;return Response.json({access_token:'fresh-access',expires_in:3600});}
  return Response.json({access_token:'access',...(refreshToken?{refresh_token:'refresh'}:{}),expires_in:3600,scope:allowScope?[scope,...(grantEmail?['openid',googleEmailScope]:[])].join(' '):'openid'});
 }
 if(url.hostname==='openidconnect.googleapis.com'){
  assert.equal(url.pathname,'/v1/userinfo');
  assert.equal(options.headers.Authorization,'Bearer access');
  return Response.json({email:googleEmail,email_verified:emailVerified,name:'Private profile data'});
 }
 assert.equal(url.hostname,'www.googleapis.com');assert.match(options.headers.Authorization,/^Bearer (access|fresh-access)$/);
 if(url.pathname==='/calendar/v3/calendars'){assert.equal(verb,'POST');writes.push('create-calendar');return Response.json({id:'app-calendar@google'});}
 assert.ok(url.pathname.startsWith('/calendar/v3/calendars/app-calendar%40google/events'));
 if(url.searchParams.get('fields')==='accessRole')return Response.json({accessRole:calendarRole});
 const id=url.pathname.split('/')[6];
 if(verb==='GET'&&!id){pages++;assert.equal(url.searchParams.get('privateExtendedProperty').startsWith('rvOwner='),true);if(!url.searchParams.has('pageToken'))return Response.json({items:events.slice(0,1),nextPageToken:'second'});return Response.json({items:events.slice(1)});}
 if(verb==='GET')return Response.json(events.find(e=>e.id===id)||tombstones.get(id));
 if(failWrite){failWrite=false;return Response.json({},{status:503});}
 if(verb==='DELETE'){writes.push('delete:'+id);tombstones.set(id,{id,status:'cancelled'});events=events.filter(e=>e.id!==id);return new Response(null,{status:204});}
 const event=JSON.parse(body);writes.push(verb+':'+event.id);assert(!body.includes('PRIVATE NOTE'));assert(!body.includes('GPS'));
 if(verb==='POST'&&(events.some(e=>e.id===event.id)||tombstones.has(event.id)))return Response.json({},{status:409});
 tombstones.delete(event.id);events=events.filter(e=>e.id!==event.id);events.push(event);return Response.json(event);
};
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;},redirect(n,url){this.code=n;this.location=url;}});
async function call(action,method=action==='status'||action==='callback'?'GET':'POST',query={},headers={authorization:'Bearer session'}){const res=response();await handler({method,query:{action,...query},headers:{host:new URL(process.env.GOOGLE_CALENDAR_ORIGIN||'https://ridevector.app').host,...headers}},res);return res;}
async function confirmAccount(){
 const started=await call('start');
 const state=new URL(started.body.url).searchParams.get('state');
 return call('callback','GET',{state,code:'confirm-account'},{cookie:started.headers['Set-Cookie'].split(';')[0]});
}
try{
 const encrypted=seal({access:'private'},user);assert(!encrypted.includes('private'));assert.deepEqual(unseal(encrypted,user),{access:'private'});assert.throws(()=>unseal(encrypted,other));
 const mapped=calendarEvents(user,[...sessions,{...sessions[0],id:'skip',status:'skipped'},{...sessions[0],id:'arch',archived:true},{...sessions[0],id:'bad',session_date:'2026-02-30'}],races);
 assert.equal(mapped.length,2);assert.equal(mapped[1].end.date,'2027-01-03');assert.equal(mapped[0].end.date,'2026-12-02');assert.equal(mapped[0].visibility,'private');assert(!JSON.stringify(mapped).includes('PRIVATE NOTE'));
 assert.notEqual(mapped[0].id,calendarEvents(other,sessions,[])[0].id);
 assert.equal((await call('start','POST',{},{})).code,401);
 delete process.env.GOOGLE_CALENDAR_CLIENT_ID;assert.equal(configured(),false);assert.deepEqual((await call('status')).body,{configured:false,connected:false});assert.equal((await call('start')).code,503);process.env.GOOGLE_CALENDAR_CLIENT_ID='client';
 let started=await call('start');assert.equal(started.code,200);const auth=new URL(started.body.url),state=auth.searchParams.get('state'),browserCookie=started.headers['Set-Cookie'].split(';')[0];
 assert.equal(auth.origin,'https://accounts.google.com');assert.equal(auth.searchParams.get('scope'),'openid email '+scope);assert.equal(auth.searchParams.get('access_type'),'offline');assert.equal(auth.searchParams.get('code_challenge'),challenge(states[0].code_verifier));assert(started.headers['Set-Cookie'].includes('HttpOnly; Secure; SameSite=Lax'));
 assert((await call('callback','GET',{state,code:'code'},{})).location.includes('failed'));assert.equal(exchanges.length,0);
 let connected=await call('callback','GET',{state,code:'code'},{cookie:browserCookie});const returnURL=new URL(connected.location);assert.equal(returnURL.searchParams.get('googlecalendar'),'connected');assert.equal(returnURL.hash,'#connections');assert.equal(exchanges[0].get('code_verifier').length,43);assert(!connections[0].tokens.includes('refresh'));
 assert((await call('callback','GET',{state,code:'code'},{cookie:browserCookie})).location.includes('failed'));assert.equal(exchanges.length,1);
 let status=(await call('status')).body;assert.equal(status.connected,true);assert.equal(status.accountEmail,null);assert(!JSON.stringify(status).includes('tokens'));
 assert.equal((await call('sync')).code,200);assert.equal(events.length,2);assert.equal(pages,2);assert.equal(writes.filter(w=>w==='create-calendar').length,1);
 writes=[];await call('sync');assert.deepEqual(writes,[]);
 const existingSync=connections[0].last_synced_at,legacyTokens=connections[0].tokens;
 grantEmail=true;emailVerified=false;
 assert.match((await confirmAccount()).location,/googlecalendar=account_unavailable/);
 assert.equal(connections[0].tokens,legacyTokens);
 emailVerified=true;calendarRole='writer';
 assert.match((await confirmAccount()).location,/googlecalendar=different_account/);
 assert.equal(connections[0].tokens,legacyTokens);
 calendarRole='owner';
 assert.match((await confirmAccount()).location,/googlecalendar=account_confirmed/);
 assert.equal(connections[0].calendar_id,'app-calendar@google');
 process.env.TRAININGVECTOR_OAUTH_PROVIDERS='google-calendar';
 const trainHost='train.nanisummit.app',trainCallback='https://'+trainHost+'/api/google-calendar/callback';
 const next=await call('start','POST',{},{host:trainHost,authorization:'Bearer session'});
 const nextAuth=new URL(next.body.url),nextState=nextAuth.searchParams.get('state'),nextCookie=next.headers['Set-Cookie'].split(';')[0];
 assert.equal(nextAuth.searchParams.get('redirect_uri'),trainCallback);
 assert.match((await call('callback','GET',{state:nextState,code:'wrong-origin'},{cookie:nextCookie})).location,/googlecalendar=failed/);
 const confirmed=await call('callback','GET',{state:nextState,code:'train-confirm'},{host:trainHost,cookie:nextCookie});
 assert.match(confirmed.location,new RegExp('^https://'+trainHost+'/'));
 assert.equal(exchanges.at(-1).get('redirect_uri'),trainCallback);
 assert.equal(connections[0].calendar_id,'app-calendar@google');
 delete process.env.TRAININGVECTOR_OAUTH_PROVIDERS;

 assert.equal(connections[0].last_synced_at,existingSync);
 assert.deepEqual(writes,[]);
 assert(!connections[0].tokens.includes(googleEmail));
 assert.equal((await call('status')).body.accountEmail,googleEmail);
 assert.equal((await call('status','GET',{},{})).code,401);
 includeWorkouts=true;
 assert.equal((await call('sync')).code,200);assert.equal(events.length,4);
 const recordedRide=events.find(e=>e.extendedProperties.private.rvSource==='ride:ride');
 assert.deepEqual(recordedRide.start,{dateTime:'2026-12-02T03:15:00.000Z'});
 assert.deepEqual(recordedRide.end,{dateTime:'2026-12-02T03:30:00.000Z'});
 assert.equal(recordedRide.visibility,'private');
 assert.match(recordedRide.description,/Indoor cycling/);
 assert.deepEqual(events.find(e=>e.extendedProperties.private.rvSource==='workout:strength').start,{dateTime:'2019-08-08T18:00:00.000Z'});
 // Google may return a different RFC3339 offset for the same instants.
 recordedRide.start.dateTime='2026-12-01T22:15:00-05:00';
 recordedRide.end.dateTime='2026-12-01T22:30:00-05:00';
 writes=[];await call('sync');assert.deepEqual(writes,[]);
 workouts=[];await call('sync');assert.equal(events.length,3);
 includeWorkouts=false;await call('sync');assert.equal(events.length,2);
 const foreign={id:'foreign',summary:'Unrelated Google event',extendedProperties:{private:{rvOwner:'different-owner'}}};events.push(foreign);
 sessions=[{...sessions[0],status:'completed'}];races=[{...races[0],archived:true}];await call('sync');assert.equal(events.length,2);assert.equal(events.find(e=>e.id===mapped[0].id).summary.startsWith('Completed'),true);assert(events.includes(foreign));
 races=[{...races[0],archived:false}];assert.equal((await call('sync')).code,200);assert.equal(events.length,3);assert.equal(events.find(e=>e.id===mapped[1].id).status,'confirmed');races=[{...races[0],archived:true}];await call('sync');
 connections[0].expires_at=0;await call('sync');assert.equal(refreshes,1);assert.equal(unseal(connections[0].tokens,user).refresh,'refresh');assert.equal((await call('status')).body.accountEmail,googleEmail);
 connections[0].busy_until=new Date(Date.now()+30000).toISOString();assert.equal((await call('sync')).code,409);connections[0].busy_until=null;
 sessions=[{...sessions[0],title:'Changed again'}];failWrite=true;assert.equal((await call('sync')).code,502);assert.equal(connections[0].busy_until,null);assert.equal((await call('sync')).code,200);
 // Large syncs are resumable without duplicate calendars or events.
 sessions=Array.from({length:65},(_,i)=>({...sessions[0],id:'bulk-'+i}));const partial=await call('sync');assert.equal(partial.body.hasMore,true);assert.equal(partial.body.writes,60);assert.equal((await call('sync')).body.hasMore,false);assert.equal(events.filter(e=>e.extendedProperties?.private?.rvOwner!=='different-owner').length,65);
 sessions=[];await call('sync');await call('sync');assert.equal(events.length,1);
 // An in-flight, consumed authorization cannot reconnect after disconnect.
 started=await call('start');const pending=states[0];denyRevoke=true;const disconnected=await call('disconnect');assert.equal(disconnected.body.revocationPending,true);assert.equal(revoked,true);assert.equal(connections[0].tokens,null);assert.equal((await call('status')).body.accountEmail,null);assert.equal(states.length,0);assert.equal(events.length,1);
 states.push(pending);const expiredReturn=await call('callback','GET',{state:new URL(started.body.url).searchParams.get('state'),code:'late'},{cookie:started.headers['Set-Cookie'].split(';')[0]});assert(expiredReturn.location.includes('failed'));assert.equal(connections[0].tokens,null);
 // Denial and incomplete permission/token grants never create a connection.
 for(const mode of ['denied','scope','refresh']){started=await call('start');const q={state:new URL(started.body.url).searchParams.get('state'),code:'code'};if(mode==='denied')q.error='access_denied';allowScope=mode!=='scope';refreshToken=mode!=='refresh';const result=await call('callback','GET',q,{cookie:started.headers['Set-Cookie'].split(';')[0]});assert(result.location.includes(mode==='denied'?'denied':'failed'));assert.equal(connections[0].tokens,null);}
 console.log('Google OAuth state/cookie/PKCE/replay, permissions, encryption/account binding, scoped sync, pagination, retry, refresh, leases, disconnect and stale callback tests passed.');
}finally{globalThis.fetch=originalFetch;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);}

const controls=new Map();
const previousDocument=globalThis.document;
globalThis.document={getElementById(id){if(!controls.has(id))controls.set(id,{});return controls.get(id);}};
try{
 const batches=[{hasMore:true,writes:60},{hasMore:true,writes:60},{hasMore:false,writes:3}];
 globalThis.fetch=async url=>Response.json(url.endsWith('/sync')?batches.shift():{configured:true,connected:true,accountEmail:googleEmail});
 const ui=createGoogleCalendar({getUser:()=>({id:user}),needUser:()=>true,getClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}})});
 await ui.load();
 assert.equal(controls.get('google-calendar-account').textContent,'Connected as '+googleEmail);
 assert.equal(controls.get('google-calendar-confirm-account').hidden,true);
 await controls.get('google-calendar-sync').onclick();
 assert.equal(batches.length,0);
 assert.match(controls.get('google-calendar-state').textContent,/is synced/);
}finally{globalThis.fetch=originalFetch;globalThis.document=previousDocument;}
