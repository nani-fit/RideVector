import assert from 'node:assert/strict';
import {test} from 'node:test';
import {workoutNameButton,workoutDetailHTML} from '../public/workout-details.js';
const workout={id:'gym',name:'Lunch strength',sport:'strength',started_at:'2026-11-27T12:00:00Z',duration_s:2700,distance_m:null,average_hr:135,calories:220,source:'manual'};
test('workout names are keyboard-native buttons; cycling retains its ride action',()=>{
 assert.match(workoutNameButton(workout),/button type="button"/);assert.match(workoutNameButton(workout),/data-workout="gym"/);
 const ride=workoutNameButton({...workout,sport:'cycling'});assert.match(ride,/data-ride="gym"/);assert.ok(!ride.includes('data-workout'));
 assert.ok(workoutNameButton({...workout,name:'<img>',id:'" onclick="bad'}).includes('&lt;img&gt;'));assert.ok(!workoutNameButton({...workout,name:'<img>'}).includes('<img>'));
});
test('details show recorded metrics, distinguish absent data from zero and escape source copies',()=>{
 const html=workoutDetailHTML(workout);for(const text of ['Functional strength','Lunch strength','45 min','135','220','Manual entry','Not recorded'])assert.ok(html.includes(text),text);
 const zero=workoutDetailHTML({...workout,distance_m:0,average_hr:null,calories:0});assert.ok(zero.includes('0 <small>mi'));assert.ok(zero.includes('0 <small>kcal'));assert.ok(zero.includes('Not recorded'));
 const copies=workoutDetailHTML({...workout,_copies:[workout,{...workout,source:'strava',name:'<script>bad</script>'}]});assert.ok(copies.includes('Recording sources'));assert.ok(copies.includes('Strava'));assert.ok(copies.includes('&lt;script&gt;'));assert.ok(!copies.includes('<script>'));
 assert.match(html,/no route or chartable sensor samples/);
 const recording=workoutDetailHTML(workout,{source:'strava',summary:{max_hr:168},streams:{time:[0,10],heartrate:[120,138],latlng:[[40,-80],[41,-79]]}});
 assert.match(recording,/workout-route-map/);
 assert.match(recording,/workout-heartrate/);
 assert.match(recording,/Peak heart rate/);
 assert.match(recording,/168/);
 assert.doesNotMatch(recording,/workout-watts/);
});
