import assert from 'node:assert/strict';
import {buildCalendarICS,foldICS} from '../lib/calendar-ics.mjs';
import {validCalendarSignature} from '../lib/calendar.mjs';
import link from '../api/calendar/link.mjs';
import feed from '../api/calendar/feed.mjs';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const process=globalThis.process||(globalThis.process={env:{}});
const previousFetch=globalThis.fetch,env={SUPABASE_URL:process.env.SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:process.env.SUPABASE_SERVICE_ROLE_KEY,SUPABASE_SECRET_KEY:process.env.SUPABASE_SECRET_KEY,SUPABASE_PUBLISHABLE_KEY:process.env.SUPABASE_PUBLISHABLE_KEY};
process.env.SUPABASE_URL='https://calendar-test.invalid';process.env.SUPABASE_SECRET_KEY='sb_secret_calendar_test';process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_calendar_test';
let record={id:owner,app_metadata:{providers:['email']},user_metadata:{ridevector_calendar:{enabled:true,nonce:'0'.repeat(64)}}},writes=0,reads=[],paginateRides=false;
const session={id:'s1',title:'Ride, recover; repeat\nBEGIN:BAD',session_date:'2026-10-28',session_type:'easy',duration_min:45,status:'planned',notes:'PRIVATE HEALTH NOTE'};
const race={id:'r1',name:'Two day race',race_date:'2027-05-14',race_end_date:'2027-05-15'};
const started_at='2026-10-28T21:40:00-04:00';
const ride={id:'ride-1',name:'Evening ride',started_at,duration_s:3600,indoor:false,distance_m:20000,source:'fit',source_id:'ride-fit',gps:'PRIVATE GPS'};
const workout={id:'workout-1',name:'Functional strength',sport:'strength',started_at,duration_s:900,source:'manual',notes:'PRIVATE WORKOUT NOTE',average_hr:123};
globalThis.fetch=async(url,opts={})=>{
 if(String(url).endsWith('/auth/v1/user'))return Response.json({id:owner});
 if(String(url).includes('/auth/v1/admin/users/')){assert(String(url).endsWith(owner));if(opts.method==='PUT'){writes++;record.app_metadata={...record.app_metadata,...JSON.parse(opts.body).app_metadata};}return Response.json(record);}
 if(String(url).includes('/rest/v1/')){
  const query=new URL(url);
  assert.equal(query.searchParams.get('user_id'),'eq.'+owner);
  assert(!query.searchParams.get('select').includes('*'));
  assert.doesNotMatch(query.searchParams.get('select'),/notes|gps|average_hr/);
  reads.push(query.pathname);
  const table=query.pathname.split('/').at(-1);
  if(table==='rides'&&paginateRides){
   assert.equal(query.searchParams.get('order'),'started_at,id');
   const offset=query.searchParams.get('offset');
   if(offset==='0')return Response.json(Array.from({length:500},(_,i)=>({...ride,id:'page-'+i,source:'manual'})));
   assert.equal(offset,'500');
   return Response.json([{...ride,id:'older',started_at:'2019-08-08T13:45:00Z',source:'manual'}]);
  }
  return Response.json({training_sessions:[session],races:[race],rides:[ride,{...ride,id:'ride-2',source:'strava',source_id:'ride-strava'}],training_workouts:[workout]}[table]);
 }
 throw Error('Unexpected fetch destination');
};
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v},status(s){this.code=s;return this},json(v){this.body=v},send(v){this.body=v}});
const call=async(handler,req)=>{const res=response();await handler({query:{},headers:{},...req},res);return res;};
try{
 assert.equal((await call(link,{method:'GET'})).code,401);
 const auth={authorization:'Bearer test-session'};
 let result=await call(link,{method:'GET',headers:auth});assert.equal(result.body.enabled,false);assert.equal(writes,0);
 result=await call(link,{method:'POST',headers:auth,body:{action:'enable'}});assert.equal(result.code,200);assert.equal(record.app_metadata.providers[0],'email');
 const first=new URL(result.body.url),query=Object.fromEntries(first.searchParams);
 assert(validCalendarSignature(query.u,query.v,query.s));assert(!validCalendarSignature(other,query.v,query.s));assert(!validCalendarSignature(owner,query.v,'0'.repeat(64)));
 assert.equal((await call(feed,{method:'GET',query:{...query,u:other}})).code,404);
 result=await call(feed,{method:'GET',query});assert.equal(result.code,200);assert.equal(result.headers['Cache-Control'],'private, no-store');assert.equal(reads.length,2);
 assert(result.body.includes('DTEND;VALUE=DATE:20270516'));assert(result.body.includes('UID:session-s1@ridevector.app'));assert(!result.body.includes('PRIVATE HEALTH NOTE'));
 assert(!result.body.includes('\r\nBEGIN:BAD'));assert(result.body.includes('SUMMARY:Ride\\, recover\\; repeat\\nBEGIN:BAD'));
 assert.equal((await call(link,{method:'POST',headers:auth,body:{action:'workouts',includeWorkouts:'true'}})).code,400);
 result=await call(link,{method:'POST',headers:auth,body:{action:'workouts',includeWorkouts:true}});
 assert.equal(result.body.includeWorkouts,true);
 assert.equal(result.body.url,first.toString());
 result=await call(feed,{method:'GET',query});
 assert.equal((result.body.match(/BEGIN:VEVENT/g)||[]).length,4);
 assert.match(result.body,/UID:ride-ride-1@ridevector.app/);
 assert.match(result.body,/UID:workout-workout-1@ridevector.app/);
 assert.match(result.body,/DTSTART:20261029T014000Z\r\nDTEND:20261029T015500Z/);
 assert.doesNotMatch(result.body,/PRIVATE GPS|PRIVATE WORKOUT NOTE|ride-ride-2/);
 paginateRides=true;
 result=await call(feed,{method:'GET',query});
 assert.match(result.body,/UID:ride-older@ridevector.app\r\nDTSTAMP:[^\r]+\r\nDTSTART:20190808T134500Z/);
 paginateRides=false;
 await call(link,{method:'POST',headers:auth,body:{action:'workouts',includeWorkouts:false}});
 result=await call(feed,{method:'GET',query});
 assert.doesNotMatch(result.body,/UID:(ride|workout)-/);
 result=await call(link,{method:'POST',headers:auth,body:{action:'rotate'}});assert.notEqual(result.body.url,first.toString());
 assert.equal((await call(feed,{method:'GET',query})).code,404);
 const next=Object.fromEntries(new URL(result.body.url).searchParams);
 await call(link,{method:'POST',headers:auth,body:{action:'disable'}});
 assert.equal((await call(feed,{method:'GET',query:next})).code,404);
 assert.equal((await call(link,{method:'POST',headers:auth,body:{action:'unexpected'}})).code,400);
 const folded=foldICS('SUMMARY:'+('🚴é'.repeat(100)));assert(folded.split('\r\n').every(line=>Buffer.byteLength(line)<=75));assert.equal(folded.replace(/\r\n /g,''),'SUMMARY:'+('🚴é'.repeat(100)));
 const ics=buildCalendarICS({sessions:[session,{...session,id:'s2',archived:true},{...session,id:'s3',status:'skipped'}],races:[race],now:new Date('2026-10-26T12:00:00Z')});
 assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,2);assert(ics.endsWith('\r\n'));
 console.log('Calendar auth, owner scoping, token rotation/revocation, private fields, multiday dates, stable IDs, injection escaping and UTF-8 folding passed.');
}finally{globalThis.fetch=previousFetch;for(const [k,v]of Object.entries(env))if(v===undefined)delete process.env[k];else process.env[k]=v;}
