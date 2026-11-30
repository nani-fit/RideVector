import assert from 'node:assert/strict';
import {test} from 'node:test';
import sync from '../api/strava/sync.mjs';
import detail from '../api/strava/detail.mjs';
import webhook from '../api/strava/webhook.mjs';
import {removeConnection} from '../lib/server.mjs';
const res=()=>({setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;}});
const activity={id:42,sport_type:'WeightTraining',name:'Strength',start_date:'2026-11-27T12:00:00Z',elapsed_time:1800,moving_time:0};
test('Strava sync, activity reclassification, deletion and disconnect maintain private workout records',async()=>{
 const previousFetch=global.fetch,previousURL=process.env.SUPABASE_URL,previousKey=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://test.invalid';process.env.SUPABASE_SECRET_KEY='sb_secret_test';
 const calls=[];let missing=false,current=activity,athlete=123;
 global.fetch=async(url,options={})=>{
  const u=new URL(url);const body=options.body?JSON.parse(options.body):null;calls.push({url:u,options,body});
  let data=[];
  if(u.pathname==='/auth/v1/user')data={id:'owner'};
  else if(u.pathname.endsWith('/strava_connections')&&options.method!=='DELETE')data=[{user_id:'owner',athlete_id:123,expires_at:Date.now()/1000+3600,access_token:'test'}];
  else if(u.pathname.endsWith('/strava_app_state'))data=[{subscription_id:77}];
  else if(u.pathname.endsWith('/athlete/activities'))data=[current];
  else if(u.pathname.endsWith('/activities/42')){if(missing)return new Response('{}',{status:404});data={...current,athlete:{id:athlete}};}
  else if(u.pathname.endsWith('/activities/42/streams'))data={time:{data:[0,30]},heartrate:{data:[120,132]}};
  else if(u.pathname.endsWith('/training_workouts')&&u.searchParams.has('id')&&u.searchParams.get('user_id')==='eq.owner')data=[{source:'strava',source_id:'42'}];
  else if(u.pathname.endsWith('/rides')&&options.method==='POST')data=[{...body,id:'saved'}];
  return new Response(JSON.stringify(data),{status:200});
 };
 try{
  let response=res();await sync({method:'POST',headers:{authorization:'Bearer user-session'}},response);assert.equal(response.code,200);assert.equal(response.data.workoutsImported,1);assert.equal(response.data.imported,0);
  const save=calls.find(c=>c.url.pathname.endsWith('/training_workouts')&&c.options.method==='POST');assert.equal(save.body[0].user_id,'owner');assert.equal(save.body[0].sport,'strength');
  assert.ok(calls.some(c=>c.url.pathname.endsWith('/rides')&&c.options.method==='DELETE'&&c.url.searchParams.get('user_id')==='eq.owner'));
  const workoutRequest={method:'GET',headers:{authorization:'Bearer user-session'},query:{workout:'00000000-0000-4000-a000-000000000001'}};
  calls.length=0;response=res();await detail(workoutRequest,response);
  assert.equal(response.code,200);assert.deepEqual(response.data.streams.heartrate,[120,132]);
  assert.ok(calls.every(c=>c.options.method!=='POST'));
  athlete=456;calls.length=0;response=res();await detail(workoutRequest,response);
  assert.equal(response.code,403);assert.ok(calls.every(c=>!c.url.pathname.endsWith('/streams')));
  athlete=123;
  calls.length=0;const event={method:'POST',body:{owner_id:123,subscription_id:77,object_type:'activity',object_id:42}};
  await webhook(event,res());assert.ok(calls.some(c=>c.url.pathname.endsWith('/training_workouts')&&c.options.method==='POST'&&c.body.source_id==='42'));
  current={...activity,sport_type:'Ride',moving_time:1800,distance:15000,total_elevation_gain:120};calls.length=0;
  await webhook(event,res());assert.ok(calls.some(c=>c.url.pathname.endsWith('/training_workouts')&&c.options.method==='DELETE'));assert.ok(calls.some(c=>c.url.pathname.endsWith('/rides')&&c.options.method==='POST'));
  missing=true;calls.length=0;await webhook(event,res());for(const table of ['rides','training_workouts'])assert.ok(calls.some(c=>c.url.pathname.endsWith('/'+table)&&c.options.method==='DELETE'&&c.url.searchParams.get('user_id')==='eq.owner'&&c.url.searchParams.get('source_id')==='eq.42'));
  calls.length=0;await removeConnection('owner');for(const table of ['rides','training_workouts','strava_connections'])assert.ok(calls.some(c=>c.url.pathname.endsWith('/'+table)&&c.options.method==='DELETE'&&c.url.searchParams.get('user_id')==='eq.owner'));
 }finally{global.fetch=previousFetch;if(previousURL===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=previousURL;if(previousKey===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=previousKey;}
});
