import assert from 'node:assert/strict';
import {dayEvents,dateKey} from '../public/planner.js';
import {sports,trainingHistory} from '../public/workouts.js';

// Calendar dates follow the viewer's local day, including a UTC date rollover.
process.env.TZ='America/Los_Angeles';
const timestamp='2026-11-28T01:00:00Z';
assert.equal(dateKey(timestamp),'2026-11-27');
const workouts=Object.keys(sports).map((sport,i)=>({id:sport,sport,name:sport,started_at:timestamp,duration_s:1800,distance_m:null,source:'manual',source_id:String(i)}));
const rides=[{id:'ride',started_at:timestamp,duration_s:3600,distance_m:10000}];
const sessions=[{id:'rest',title:'Rest',session_date:'2026-11-27',session_type:'rest',status:'planned'},{id:'archived',title:'Old plan',session_date:'2026-11-27',archived:true}];
const races=[{id:'stage',race_date:'2026-11-26',race_end_date:'2026-11-28'}];
const history=trainingHistory([],workouts);
const events=dayEvents('2026-11-27',rides,races,sessions,false,history);
assert.deepEqual(new Set(events.workouts.map(w=>w.sport)),new Set(Object.keys(sports)));
assert.equal(events.rides.length,1);assert.equal(events.sessions.length,1);assert.equal(events.races.length,1);
assert.equal(dayEvents('2026-11-28',rides,[],[],false,history).workouts.length,0);
assert.equal(dayEvents('2026-11-27',rides,[],sessions,true,history).sessions.length,2);
assert.equal(dayEvents('2026-11-27',[],[],[]).workouts.length,0);
assert.equal(dayEvents('2026-11-27',[],[],[],false,[{...workouts[0],sport:'cycling'}]).workouts.length,0);
// Distance-based provider copies count once; distinct time-only strength sessions remain.
const run={...workouts[0],source:'strava',source_id:'s',distance_m:5000};
const copies=trainingHistory([],[run,{...run,id:'wahoo-run',source:'wahoo',source_id:'w'},workouts[1],{...workouts[1],id:'second-strength',source_id:'second'}]);
assert.equal(dayEvents('2026-11-27',[],[],[],false,copies).workouts.length,3);
console.log('All sports, local midnight, calendar categories, archive behavior and source-copy grouping passed.');
