import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validateWorkout,trainingHistory,workoutTotals} from '../public/workouts.js';
import {workoutFromStrava,workoutFromWahoo} from '../lib/workouts.mjs';
import {workoutsFromFITMessages} from '../public/fit.js';
import {createSync,defaults} from '../lib/wahoo-routes.mjs';
const workout={name:'Lunch run',sport:'running',started_at:'2026-11-27T12:00:00Z',duration_s:1800,distance_m:5000,average_hr:null,calories:null,source:'strava',source_id:'42',user_id:'owner',id:'run'};
test('duration-only strength is valid; invalid dates, metrics and types are rejected',()=>{
 assert.equal(validateWorkout({...workout,sport:'strength',distance_m:null}).distance_m,null);
 for(const change of [{duration_s:0},{duration_s:null},{duration_s:Infinity},{duration_s:604801},{sport:'ride'},{started_at:'invalid'},{average_hr:301},{distance_m:-1},{calories:NaN}])assert.throws(()=>validateWorkout({...workout,...change}));
});
test('Strava maps requested sports without misclassifying rides or inventing missing metrics',()=>{
 const a={id:1,start_date:workout.started_at,name:'Workout',elapsed_time:2700,moving_time:0};
 for(const [type,sport] of [['Run','running'],['TrailRun','running'],['VirtualRun','running'],['WeightTraining','strength'],['Crossfit','strength'],['Elliptical','elliptical'],['Swim','swimming'],['Rowing','rowing'],['Yoga','yoga'],['Hike','walking'],['Workout','other']]){
  const w=workoutFromStrava({...a,sport_type:type},'owner');assert.equal(w.sport,sport);assert.equal(w.duration_s,2700);assert.equal(w.distance_m,null);assert.equal(w.average_hr,null);assert.equal(w.user_id,'owner');
 }
 assert.equal(workoutFromStrava({...a,sport_type:'Ride'},'owner'),null);
 assert.equal(workoutFromStrava({...a,sport_type:'Run',id:-1},'owner'),null);
});
test('Wahoo uses documented types and completed summaries; generic workout is not strength',()=>{
 const a={id:1,starts:workout.started_at,workout_summary:{duration_active_accum:'1800',heart_rate_avg:'145'}};
 for(const [id,sport] of [[1,'running'],[20,'elliptical'],[22,'rowing'],[42,'other']]){const w=workoutFromWahoo({...a,workout_type_id:id},'owner');assert.equal(w.sport,sport);assert.equal(w.distance_m,null);assert.equal(w.average_hr,145);}
 for(const id of [17,62,63,255,999])assert.equal(workoutFromWahoo({...a,workout_type_id:id},'owner'),null);
 assert.equal(workoutFromWahoo({...a,workout_type_id:20,workout_summary:null},'owner'),null);
});
test('FIT imports Garmin strength, elliptical, runs and mobility with stable original session indexes',()=>{
 const base={startTime:workout.started_at,totalTimerTime:1800};
 const data={fileIdMesgs:[{type:'activity'}],sessionMesgs:[{...base,sport:'cycling',totalDistance:10000},{...base,sport:'training',subSport:'strength_training'},{...base,sport:4,subSport:15},{...base,sport:1,totalDistance:5000},{...base,sport:10,subSport:43}]};
 const rows=workoutsFromFITMessages(data,'Garmin.fit');assert.deepEqual(rows.map(w=>w.sport),['strength','elliptical','running','yoga']);assert.deepEqual(rows.map(w=>w._sessionIndex),[1,2,3,4]);assert.equal(rows[0].distance_m,null);assert.equal(rows[2].distance_m,5000);
 const [run]=workoutsFromFITMessages({...data,sessionMesgs:[data.sessionMesgs[3]],recordMesgs:[
  {timestamp:'2026-11-27T12:00:00Z',heartRate:122,positionLat:40,positionLong:-73},
  {timestamp:'2026-11-27T12:01:00Z',heartRate:140,positionLat:40.01,positionLong:-73.01},
  {timestamp:'2026-11-27T13:00:00Z',heartRate:999}
 ]});
 assert.deepEqual(run.detail_payload.streams.heartrate,[122,140]);
 assert.deepEqual(run.detail_payload.streams.latlng,[[40,-73],[40.01,-73.01]]);
 assert.throws(()=>workoutsFromFITMessages({...data,fileIdMesgs:[{type:'workout'}]}));
 assert.throws(()=>workoutsFromFITMessages({...data,sessionMesgs:[{...base,totalTimerTime:0}]}));
});
test('multisport history preserves cycling and conservatively groups same-sport distance recordings',()=>{
 const copy={...workout,id:'fit',source:'fit',source_id:'hash'};
 assert.equal(trainingHistory([], [workout,copy]).length,1);
 assert.equal(trainingHistory([], [workout,{...copy,sport:'walking'}]).length,2);
 assert.equal(trainingHistory([], [workout,{...copy,source:'strava'}]).length,2);
 assert.equal(trainingHistory([], [workout,{...copy,user_id:'someone-else'}]).length,2);
 assert.equal(trainingHistory([], [workout,{...copy,source:'manual'}]).length,2);
 assert.equal(trainingHistory([], [workout,copy].map(w=>({...w,distance_m:null}))).length,2);
 assert.equal(trainingHistory([], [workout,copy].map(w=>({...w,sport:'other'}))).length,2);
 const rows=trainingHistory([{...workout,id:'ride'}],[copy]);assert.equal(rows.length,2);assert.ok(rows.some(w=>w.sport==='cycling'));
});
test('Wahoo sync hydrates and persists non-cycling workouts with authenticated ownership',async()=>{
 const calls=[],w={id:20,starts:workout.started_at,workout_type_id:20},c={user_id:'owner'};
 const d={...defaults,identify:async()=>c.user_id,connection:async()=>c,acquire:async()=>c,access:async()=>'',release:async()=>{},wahoo:async path=>path.startsWith('workouts?')?{workouts:[w],total:1}:{...w,workout_summary:{duration_active_accum:'1200'}},db:async(path,options)=>{calls.push({path,options});return [c];}};
 const res={setHeader(){},status(){return this;},json(data){this.data=data;}};
 await createSync(d)({method:'POST',query:{}},res);assert.equal(res.data.workoutsImported,1);assert.equal(res.data.imported,0);assert.deepEqual(res.data.skipped,{});
 const saved=calls.find(c=>c.path.startsWith('training_workouts?')).options.body;assert.equal(saved[0].user_id,'owner');assert.equal(saved[0].sport,'elliptical');assert.ok(!calls.some(c=>c.path.startsWith('rides?')));
});

test('Wahoo detail uses the owned workout and ignores recording URLs outside the Wahoo CDN',async()=>{
 const {createWorkoutDetail}=await import('../lib/wahoo-workout-detail.mjs');
 const calls=[];
 const handler=createWorkoutDetail({
  method(){},identify:async()=>'owner',db:async path=>{
   assert.match(path,/user_id=eq\.owner/);
   return [{source:'wahoo',source_id:'42',started_at:workout.started_at}];
  },
  connection:async()=>true,acquire:async()=>({}),access:async()=>'token',
  wahoo:async(path,token)=>{
   assert.equal(path,'workouts/42/workout_summary');
   assert.equal(token,'token');
   return {duration_active_accum:'1800',heart_rate_avg:'143',file:{url:'https://external.invalid/file.fit'}};
  },
  release:async()=>calls.push('released'),download:async()=>calls.push('downloaded'),
  json:(res,code,data)=>Object.assign(res,{code,data})
 });
 const response={};
 await handler({query:{workout:'00000000-0000-4000-a000-000000000001'}},response);
 assert.equal(response.code,200);
 assert.equal(response.data.summary.average_hr,143);
 assert.deepEqual(response.data.streams,{});
 assert.deepEqual(calls,['released']);
});


test('running totals exclude rides and keep distance-free runs out of average pace',()=>{
 const rows=trainingHistory([{...workout,id:'ride',duration_s:7200}],[workout,{...workout,id:'run-no-distance',source_id:'43',duration_s:900,distance_m:null}]);
 assert.equal(rows.length,3);
 const runs=rows.filter(row=>row.sport==='running');
 assert.deepEqual(workoutTotals(runs),{duration:2700,distance:5000,pacedDuration:1800});
});
