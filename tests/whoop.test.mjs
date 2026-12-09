import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWhoopHandler,sealWhoopTokens,unsealWhoopTokens,whoopSnapshot} from '../lib/whoop.mjs';
import {origin,route} from '../lib/server.mjs';
process.env.WHOOP_CLIENT_ID='example-client';
process.env.WHOOP_CLIENT_SECRET='example-secret-for-tests';
const owner='6d98cf2e-efba-46a0-8d58-c134c2ecaed2';
const scope='read:workout read:recovery read:sleep offline';
const tokens={access:'initial-access',refresh:'initial-refresh',scope,expires:Date.now()+3600000};
const fixtureTimestamp='2026-11-30T01:00:00Z';

test('WHOOP snapshots preserve pending data and exclude member IDs, tokens and naps',()=>{
 const snapshots=whoopSnapshot({
  workouts:{records:[{user_id:100,sport_name:'running',start:fixtureTimestamp,end:fixtureTimestamp,score_state:'PENDING_SCORE',score:{strain:12}}, {start:'invalid'}]},
  recovery:{records:[{updated_at:fixtureTimestamp,score_state:'SCORED',score:{recovery_score:0,hrv_rmssd_milli:41,resting_heart_rate:55}}]},
  sleep:{records:[{nap:true,end:fixtureTimestamp},{nap:false,end:fixtureTimestamp,score_state:'SCORED',score:{sleep_performance_percentage:80,stage_summary:{total_light_sleep_time_milli:200,total_slow_wave_sleep_time_milli:300,total_rem_sleep_time_milli:400,total_in_bed_time_milli:1500}}}]}
 });
 assert.deepEqual(snapshots.activities,[{sport:'running',start:fixtureTimestamp,end:fixtureTimestamp,strain:null,averageHr:null}]);
 assert.equal(snapshots.recovery.score,0);
 assert.equal(snapshots.sleep.duration,900);
});
test('encrypted tokens are bound to the account and reject tampering',()=>{
 const cipher=sealWhoopTokens(tokens,owner);
 assert(!cipher.includes(tokens.access));
 assert.deepEqual(unsealWhoopTokens(cipher,owner),tokens);
 assert.throws(()=>unsealWhoopTokens(cipher,'some-other-owner'),/Disconnect/);
 assert.throws(()=>unsealWhoopTokens(cipher.slice(0,-1),owner),/Disconnect/);
});
test('WHOOP authorizes on TrainingVector, refreshes existing tokens and revokes on disconnect',async t=>{
 process.env.TRAININGVECTOR_OAUTH_PROVIDERS='whoop';
 t.after(()=>delete process.env.TRAININGVECTOR_OAUTH_PROVIDERS);
 let state,connection,provider=[],storage=[];
 const save=async(path,options={})=>{
  storage.push([path,options]);
  if(path.startsWith('whoop_oauth_states?')){
   if(options.method==='POST')state=options.body;
   if(options.method==='DELETE'&&path.includes('state_hash=eq.')&&state&&path.includes(state.state_hash)){
    const value=state;state=null;return [value];
   }
   return [];
  }
  if(options.method==='POST'){connection=options.body;return [];}
  if(options.method==='DELETE'){connection=null;return [];}
  if(options.method==='PATCH'){
   if(!connection||path.includes('&operation_id=eq.')&&!path.endsWith(connection.operation_id))return [];
   connection={...connection,...options.body};
  }
  return connection?[connection]:[];
 };
 const request=async(url,{method,body,headers})=>{
  provider.push({url,method,body,headers});
  if(url.endsWith('/token'))return Response.json({access_token:'fresh-token',refresh_token:'fresh-refresh',expires_in:3600,scope});
  if(method==='DELETE')return new Response(null,{status:204});
  return Response.json({records:[]});
 };
 const handler=route(createWhoopHandler({save,request,isConfigured:()=>true,account:async req=>{
  if(!req.headers.authorization)throw Object.assign(Error('Sign in'),{status:401});
  return owner;
 }}));
 const run=async(action,verb,extraQuery={},headers={authorization:'Bearer fixture'})=>{
  const res={code:0,headers:{},setHeader(name,value){this.headers[name]=value;},status(code){this.code=code;return this;},json(data){this.data=data;},redirect(code,url){this.code=code;this.url=url;}};
  await handler({method:verb,query:{whoopAction:action,...extraQuery},headers:{host:'train.nanisummit.app',...headers}},res);return res;
 };
 assert.equal((await run('status','GET',{},{})).code,401);
 assert.equal((await run('start','GET')).code,405);
 const start=await run('start','POST');
 const url=new URL(start.data.url),authState=url.searchParams.get('state'),cookie=start.headers['Set-Cookie'].split(';')[0];
 assert.equal(url.searchParams.get('redirect_uri'),'https://train.nanisummit.app/api/whoop/callback');
 assert.match((await run('callback','GET',{state:authState,code:'code'},{cookie,host:new URL(origin).host})).url,/whoop=expired/);
 assert.match(start.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
 assert.match((await run('callback','GET',{state:authState,code:'code'},{})).url,/whoop=expired/);
 assert.match((await run('callback','GET',{state:authState,code:'code'},{cookie})).url,/whoop=connected/);
 assert.match((await run('callback','GET',{state:authState,code:'code'},{cookie})).url,/whoop=expired/);
 assert.equal((await run('status','GET')).data.connected,true);
 connection.token_ciphertext=sealWhoopTokens({...tokens,expires:0},owner);
 const snapshot=await run('snapshot','POST');
 assert.equal(snapshot.headers['Cache-Control'],'no-store');
 assert.deepEqual(snapshot.data,{activities:[],sleep:null,recovery:null,unavailable:[]});
 const refresh=provider.find(p=>p.body?.get('grant_type')==='refresh_token');
 assert.equal(refresh.body.get('scope'),'offline');
 assert(storage.some(([path,entry])=>path.includes('operation_id=eq.')&&entry.body?.token_ciphertext));
 assert.equal(connection.operation_id,null);
 assert.equal((await run('disconnect','POST')).data.connected,false);
 assert.equal(provider.at(-1).url,'https://api.prod.whoop.com/developer/v2/user/access');
 assert.equal(connection,null);
});
