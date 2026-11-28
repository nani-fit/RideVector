import assert from 'node:assert/strict';
import {test} from 'node:test';
import {workoutRecap,renderWorkoutRecap} from '../public/workout-recap.js';
import {weeklyRecap} from '../public/planner.js';
const now=new Date(2026,10,25,12),range=weeklyRecap([],[],now,now);
const workout=(id,date,sport='strength',extra={})=>({id,source_id:id,source:'manual',sport,name:'Strength',started_at:new Date(2026,10,date,12).toISOString(),duration_s:1800,distance_m:null,average_hr:null,calories:null,...extra});
test('workouts follow exact cycling recap bounds, including current-week cutoff and historical weeks',()=>{
 const rows=[workout('previous',22),workout('monday',23),workout('today',25),workout('future',26),workout('nextweek',30)];
 let recap=workoutRecap(rows,range);assert.equal(recap.count,2);assert.equal(recap.days,2);assert.equal(recap.duration,3600);
 const past=weeklyRecap([],[],new Date(2026,10,16),now);recap=workoutRecap(rows,past);assert.deepEqual(recap.rows.map(w=>w.id),['previous']);
 const end=workout('at-end',26,'strength',{started_at:range.end.toISOString()});assert.equal(workoutRecap([end],range).count,0);
});
test('recap retains all recorded metrics, totals available calories and separates sports',()=>{
 const rows=[workout('gym',23,'strength',{calories:0,average_hr:132}),workout('run',23,'running',{distance_m:5000,calories:300}),workout('elliptical',25,'elliptical')];
 const r=workoutRecap(rows,range);assert.equal(r.count,3);assert.equal(r.days,2);assert.equal(r.calories,300);assert.equal(r.calorieCount,2);assert.equal(r.bySport.length,3);assert.equal(r.rows.find(w=>w.id==='run').distance_m,5000);
 assert.equal(workoutRecap([rows[2]],range).calories,null);
 const html=renderWorkoutRecap(rows,range);for(const value of ['Functional strength','Running','Elliptical','132 bpm','300 kcal','0 kcal','3.11 mi','2 of 3 workouts recorded calories'])assert.ok(html.includes(value),value);
});
test('recap counts confident source copies once but preserves time-only workouts',()=>{
 const run=workout('run',23,'running',{source:'strava',distance_m:5000});
 const copy={...run,id:'fit',source_id:'hash',source:'fit'};
 assert.equal(workoutRecap([run,copy],range).count,1);
 assert.equal(workoutRecap([run,copy].map(w=>({...w,distance_m:null})),range).count,2);
 assert.equal(workoutRecap([run,{...copy,sport:'walking'}],range).count,2);
});
test('recap handles empty and failed loads honestly, escapes names and never changes cycling totals',()=>{
 const ride={...workout('ride',23),distance_m:40000,elevation_m:300};const cycling=weeklyRecap([ride],[],now,now);
 const bad=workout('unsafe',23,'strength',{name:'<img src=x onerror=alert(1)>',source:'<script>'});
 const html=renderWorkoutRecap([bad],cycling);assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;script&gt;'));
 assert.equal(cycling.current.distance,40000);assert.equal(cycling.current.count,1);
 assert.ok(renderWorkoutRecap([],range).includes('No non-cycling workouts recorded'));
 const failed=renderWorkoutRecap([],range,'Workout history could not load.');assert.ok(failed.includes('role="status"'));assert.ok(!failed.includes('No non-cycling workouts recorded'));
});
test('local calendar boundaries hold across daylight-saving and year changes',()=>{
 for(const date of [new Date(2026,2,8,12),new Date(2026,10,1,12),new Date(2027,0,1,12)]){
  const r=weeklyRecap([],[],date,date),inside={...workout('inside',23),started_at:date.toISOString()},outside={...inside,started_at:r.end.toISOString()};
  assert.equal(workoutRecap([inside,outside],r).count,1);
 }
});
