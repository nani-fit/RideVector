import assert from 'node:assert/strict';
import test from 'node:test';
import {createGoogleHealthHandler,googleHealthRecording} from '../lib/google-health.mjs';
import {calendarEntries} from '../lib/calendar-entries.mjs';
import {hash} from '../lib/server.mjs';

const scope='https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly';
const origin='https://ridevector-preview.example';
const config={origin,redirect:origin+'/api/google-health/callback',key:Buffer.alloc(32,5),clientId:'pilot',clientSecret:'fake-secret'};
const owner='owner';
const startTime=new Date(Date.now()-86_400_000);
function exercise(type,id,summary={}){
 return {name:'users/person-1/dataTypes/exercise/dataPoints/'+id,exercise:{exerciseType:type,
  interval:{startTime:startTime.toISOString(),endTime:new Date(+startTime+3600_000).toISOString()},
  activeDuration:'2700s',displayName:'Test '+type,metricsSummary:summary}};
}

test('normalizes documented exercise types and keeps missing metrics distinct',()=>{
 const ride=googleHealthRecording(exercise('OUTDOOR_BIKE','ride',{distanceMillimeters:22_500_000,elevationGainMillimeters:150_000,averageHeartRateBeatsPerMinute:"148"}),owner);
 assert.equal(ride.table,'rides');
 assert.equal(ride.record.distance_m,22500);
 assert.equal(ride.record.elevation_m,150);
 assert.equal(ride.record.duration_s,2700);
 assert.equal(ride.record.average_hr,148);
 const withoutDistance=googleHealthRecording(exercise('OUTDOOR_BIKE','missing'),owner);
 assert.equal(withoutDistance.table,'rides');assert.equal(withoutDistance.record.distance_m,null);assert.equal(withoutDistance.record.indoor,false);assert.equal(withoutDistance.record.duration_s,2700);
 const spin=googleHealthRecording(exercise('SPINNING','spin'),owner);
 assert.equal(spin.record.indoor,true);
 assert.equal(spin.record.distance_m,null);
 const swim=googleHealthRecording(exercise('SWIMMING_POOL','swim',{averageHeartRateBeatsPerMinute:'invalid'}),owner);
 assert.equal(swim.table,'training_workouts');
 assert.equal(swim.record.sport,'swimming');
 assert.equal(swim.record.distance_m,null);
 assert.equal(swim.record.average_hr,null);
 const bogus=exercise('RUNNING','bogus');
 bogus.exercise.activeDuration='4000s';
 assert.equal(googleHealthRecording(bogus,owner),null);
 assert.equal(googleHealthRecording({...bogus,name:'unexpected'},owner),null);
});

test('Google Health imports are excluded from calendar exports',()=>{
 const base={name:'Recorded ride',started_at:startTime.toISOString(),duration_s:120,distance_m:300};
 const out=calendarEntries({rides:[{...base,id:'google',source:'google_health'},{...base,id:'upload',source:'fit'}]});
 assert.equal(out.length,1);
 assert.equal(out[0].id,'upload');
});

function fixture({pagePoints,configuration=config}={}){
 let row,state,allowed=true;
 const actions=[],writes=new Map();
 const save=async(path,options={})=>{
  const {method='GET',body}=options;
  const [table,query='']=path.split('?');
  const params=new URLSearchParams(query);
  if(table==='google_health_invites'){
   assert.equal(params.get('user_id'),'eq.'+owner);
   return allowed?[{user_id:owner}]:[];
  }
  if(table==='google_health_connections'){
   if(method==='POST'){row??={user_id:body.user_id};return;}
   assert.equal(params.get('user_id'),'eq.'+owner);
   if(!row)return [];
   if(params.has('operation_id')&&params.get('operation_id')!=='eq.'+row.operation_id)return [];
   if(method==='PATCH')Object.assign(row,body);
   return [{...row}];
  }
  if(table==='google_health_oauth_states'){
   if(method==='POST'){state=body;return;}
   if(!state||params.get('state_hash')!=='eq.'+state.state_hash)return [];
   const matched=state;
   state=null;
   return [matched];
  }
  if(table==='rpc/delete_google_health_imports'){
   assert.equal(body.account_id,owner);
   assert.equal(body.active_operation,row.operation_id);
   row=null;
   writes.clear();
   return;
  }
  assert.equal(params.get('on_conflict'),'user_id,source,source_id');
  for(const recording of body)writes.set(table+'/'+recording.source_id,recording);
 };
 const request=async(url,options)=>{
  const parsed=new URL(url);
  actions.push({parsed,options});
  if(parsed.pathname==='/token')return Response.json({access_token:'fake-access',refresh_token:'fake-refresh',expires_in:3600,scope});
  if(parsed.pathname.endsWith('/identity'))return Response.json({healthUserId:'person-1'});
  if(parsed.pathname==='/revoke')return new Response(null,{status:200});
  assert.equal(parsed.pathname,'/v4/users/me/dataTypes/exercise/dataPoints');
  assert.equal(options.headers.Authorization,'Bearer fake-access');
  assert.match(parsed.searchParams.get('filter'),/exercise\.interval\.civil_start_time/);
  assert.match(parsed.searchParams.get('fields'),/averageHeartRateBeatsPerMinute/);
  const summary={averageHeartRateBeatsPerMinute:'127'};
  const point=parsed.searchParams.has('pageToken')?exercise('RUNNING','run',summary):exercise('SPINNING','spin',summary);
  return Response.json({dataPoints:pagePoints||[point],nextPageToken:parsed.searchParams.has('pageToken')?'':'next'});
 };
 const handler=createGoogleHealthHandler({save,request,account:async()=>owner,config:()=>configuration});
 return {handler,actions,writes,removeInvite:()=>{allowed=false;}};
}

async function invoke(handler,action,{query={},cookie,host=new URL(origin).host}={}){
 const headers={};
 const response={headers,setHeader:(key,value)=>{headers[key]=value;},status(code){this.code=code;return this;},
  json(body){this.body=body;},redirect(code,location){this.code=code;this.location=location;}};
 await handler({method:['status','callback'].includes(action)?'GET':'POST',query:{googleHealthAction:action,...query},
  headers:{host,...(cookie?{cookie}:{})}},response);
 return response;
}

test('requires a valid single-use browser state, imports and pages safely, and deletes pilot records',async()=>{
 const {handler,actions,writes,removeInvite}=fixture();
 const start=await invoke(handler,'start');
 const consent=new URL(start.body.url);
 const state=consent.searchParams.get('state');
 const cookie=start.headers['Set-Cookie'].split(';')[0];
 assert.equal(consent.searchParams.get('scope'),scope);
 assert.equal(consent.searchParams.get('code_challenge_method'),'S256');
 assert.match(cookie,new RegExp(hash(state)+'$'));
 assert.match((await invoke(handler,'callback',{query:{state,code:'fake'}})).location,/expired/);
 const connected=await invoke(handler,'callback',{query:{state,code:'fake'},cookie});
 assert.match(connected.location,/connected/);
 assert.match((await invoke(handler,'callback',{query:{state,code:'fake'},cookie})).location,/expired/);
 assert.equal((await invoke(handler,'status')).body.connected,true);
 assert.equal((await invoke(handler,'import')).body.hasMore,true);
 assert.equal((await invoke(handler,'older')).body.hasMore,false);
 await invoke(handler,'import');
 assert.equal(writes.size,2);
 assert.ok([...writes.values()].every(record=>record.user_id===owner&&record.source==='google_health'&&record.average_hr===127));
 removeInvite();
 const removed=await invoke(handler,'status');
 assert.equal(removed.body.connected,true);
 assert.equal(removed.body.invited,false);
 await assert.rejects(invoke(handler,'import'),{status:403});
 await assert.rejects(invoke(handler,'older'),{status:403});
 assert.equal((await invoke(handler,'disconnect')).body.connected,false);
 assert.equal(writes.size,0);
 assert.equal(actions.at(-1).parsed.pathname,'/revoke');
});

test('unconfigured pilot status is hidden and actions fail closed',async()=>{
 const handler=createGoogleHealthHandler({config:()=>null,account:()=>assert.fail('No account lookup needed')});
 assert.deepEqual((await invoke(handler,'status')).body,{configured:false});
 await assert.rejects(invoke(handler,'start'),{status:404});
});

test('only invited riders can start OAuth and an invite withdrawn before callback blocks consent',async()=>{
 const {handler,actions,removeInvite}=fixture();
 const start=await invoke(handler,'start');
 const state=new URL(start.body.url).searchParams.get('state');
 const cookie=start.headers['Set-Cookie'].split(';')[0];
 removeInvite();
 assert.equal((await invoke(handler,'status')).body.configured,false);
 await assert.rejects(invoke(handler,'start'),{status:403});
 assert.match((await invoke(handler,'callback',{query:{state,code:'fake'},cookie})).location,/not_invited/);
 assert.equal(actions.length,0);
});

test('nanosecond precision does not reject valid active duration or accept duration beyond the interval',()=>{
 const point=exercise('OUTDOOR_BIKE','precise');
 point.exercise.interval={startTime:'2026-12-03T08:00:00.123456789Z',endTime:'2026-12-03T09:00:00.987654321Z'};
 point.exercise.activeDuration='3600.864197532s';
 assert.equal(googleHealthRecording(point,owner).record.duration_s,3601);
 point.exercise.activeDuration='3600.864197533s';assert.equal(googleHealthRecording(point,owner),null);
 point.exercise.activeDuration='invalid';assert.equal(googleHealthRecording(point,owner),null);
});

test('imports cycling without distance and reports separate skip reasons without exposing recordings',async()=>{
 const ride=exercise('OUTDOOR_BIKE','no-distance'),invalidTime=exercise('BIKING','bad-time'),invalidDuration=exercise('BIKING','bad-duration');
 invalidTime.exercise.interval.endTime='not a timestamp';invalidDuration.exercise.activeDuration='4000s';
 const old=exercise('BIKING','old');old.exercise.interval={startTime:new Date(Date.now()-100*86400000).toISOString(),endTime:new Date(Date.now()-100*86400000+3600000).toISOString()};
 const missing={...ride,name:'invalid-resource-name'};
 const {handler,writes}=fixture({pagePoints:[ride,ride,invalidTime,invalidDuration,old,missing]});
 const start=await invoke(handler,'start'),state=new URL(start.body.url).searchParams.get('state');
 await invoke(handler,'callback',{query:{state,code:'fake'},cookie:start.headers['Set-Cookie'].split(';')[0]});
 const result=(await invoke(handler,'import')).body;
 assert.equal(result.imported,1);assert.equal(result.withoutDistance,1);assert.equal(result.skipped,5);
 assert.deepEqual(result.skipReasons,{duplicate:1,invalid_time:1,invalid_duration:1,outside_window:1,missing_details:1});
 assert.equal(writes.size,1);const saved=[...writes.values()][0];assert.equal(saved.distance_m,null);assert.equal(saved.indoor,false);
 assert(!JSON.stringify(result).includes('no-distance'));assert(!JSON.stringify(result).includes(owner));
});

test('Google Health exchanges a TrainingVector callback with its exact registered URL',async t=>{
 process.env.TRAININGVECTOR_OAUTH_PROVIDERS='google-health';
 t.after(()=>delete process.env.TRAININGVECTOR_OAUTH_PROVIDERS);
 const host='train.nanisummit.app',redirect='https://'+host+'/api/google-health/callback';
 const {handler,actions}=fixture({configuration:{...config,origin:'https://ridevector.app'}});
 const start=await invoke(handler,'start',{host});
 const consent=new URL(start.body.url),state=consent.searchParams.get('state');
 const cookie=start.headers['Set-Cookie'].split(';')[0];
 assert.equal(consent.searchParams.get('redirect_uri'),redirect);
 assert.match((await invoke(handler,'callback',{query:{state,code:'fake'},cookie,host:'ridevector.app'})).location,/expired/);
 const done=await invoke(handler,'callback',{query:{state,code:'fake'},cookie,host});
 assert.equal(done.location,'https://'+host+'/?googlehealth=connected#connections');
 assert.equal(new URLSearchParams(actions.find(action=>action.parsed.pathname==='/token').options.body).get('redirect_uri'),redirect);
});
