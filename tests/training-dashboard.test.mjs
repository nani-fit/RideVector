import assert from 'node:assert/strict';
import {trainingHistory} from '../public/workouts.js';
import {trainingScope,dashboardAvailability,activeDays} from '../public/workouts.js';
import {trainingDashboardMarkup} from '../public/training-dashboard.js';
import {chartBuckets,dashboardRange} from '../public/ranges.js';
const now=new Date(2026,11,9,15);
const at=(day,hour)=>new Date(2026,11,day,hour).toISOString();
const run=(id,day,hour,distance)=>({id,name:id,sport:'running',started_at:at(day,hour),duration_s:1800,distance_m:distance,source:'manual',source_id:id});
const ride={id:'ride',name:'Loop',sport:'cycling',started_at:at(8,8),duration_s:3600,distance_m:20000,source:'gpx'};
const rows=[run('measured',8,9,8000),{...run('free',8,18,null),duration_s:2400},{...run('earlier',1,9,5000),duration_s:900},{id:'lift',name:'Lift',sport:'strength',started_at:at(8,12),duration_s:2400,distance_m:null,source:'manual'},ride];

const week=trainingScope(rows,{mode:'run',period:'week',now});
assert.equal(week.rows.length,2);
assert.equal(week.rows.some(row=>row.id==='earlier'),false);
assert.equal(week.totals.distance,8000);
assert.equal(week.totals.duration,4200);
assert.ok(week.pace>0);
assert.equal(week.unmeasured,1);
assert.equal(week.records.longestDistance.id,'measured');
assert.equal(week.records.longestTime.id,'free');
assert.equal(week.buckets.reduce((sum,bucket)=>sum+bucket.value,0),8);

const boundary=dashboardRange('week',now);
const edge=trainingScope([
  {...run('start',1,0,1000),started_at:boundary.start.toISOString()},
  {...run('end',1,0,1000),started_at:boundary.end.toISOString()},
  {...run('before',1,0,1000),started_at:new Date(boundary.start-1).toISOString()}
],{mode:'run',period:'week',now});
assert.deepEqual(edge.rows.map(row=>row.id),['start']);

const activity=trainingScope(rows,{mode:'activity',period:'week',now});
assert.equal(activity.rows.length,4);
assert.deepEqual(activity.sports.map(entry=>entry.sport),['running','cycling','strength']);
assert.equal(activity.typeCount,3);
assert.equal(activity.activeDays,1);
assert.equal(activity.buckets.reduce((sum,bucket)=>sum+bucket.value,0),(3600+1800+2400+2400)/60);

const filtered=trainingScope(rows,{mode:'activity',period:'week',sport:'running',now});
assert.equal(filtered.rows.length,2);
assert.equal(filtered.typeCount,1);

const shared=trainingHistory([ride],[run('measured',8,9,8000)]);
assert.equal(trainingScope(shared,{mode:'run',period:'week',now}).rows.filter(row=>row.id==='measured').length,1);
assert.equal(trainingScope(shared,{mode:'activity',period:'week',now}).rows.filter(row=>row.id==='measured').length,1);
assert.equal(shared.filter(row=>row.id==='measured').length,1);

assert.equal(activeDays([{started_at:new Date(2026,5,15,9).toISOString()},{started_at:new Date(2026,5,15,21).toISOString()}]),1);
assert.equal(activeDays([{started_at:new Date(2026,5,15,21).toISOString()},{started_at:new Date(2026,5,16,0,5).toISOString()}]),2);
assert.equal(chartBuckets([],dashboardRange('week',now),'duration').length,7);
assert.throws(()=>chartBuckets([],dashboardRange('week',now),'pace'));

const markup=trainingDashboardMarkup(week,{mode:'run'});
assert.match(markup,/data-workout="measured"/);
assert.match(markup,/data-workout="free"/);
assert.match(markup,/1 run without recorded distance/);
assert.match(markup,/<small>mi<\/small>/);
assert.match(trainingDashboardMarkup(trainingScope([],{mode:'run',period:'week',now}),{mode:'run'}),/No longest run/);
assert.equal(dashboardAvailability(''),'ready');
assert.equal(dashboardAvailability('Loading your workouts…'),'loading');
assert.equal(dashboardAvailability('Workout history could not load. Please try again later.'),'unavailable');
console.log('Run and Activity scope, boundaries, shared runs, and dashboard markup passed.');
