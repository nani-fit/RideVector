import {sports} from './workouts.js';
import {formatRidingTime} from './riding-time.js';
import {feet,miles,mph} from './units.js';
import {seriesPoints} from './telemetry.js';
import {card,graph,bindGraph,routeCoordinates,mountActivityMap} from './details.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(value,digits=0)=>Number(value).toLocaleString(undefined,{maximumFractionDigits:digits});
const source=value=>({manual:'Manual entry',fit:'FIT file',strava:'Strava',wahoo:'Wahoo',google_health:'Google Health'})[value]||String(value||'Unknown source');

export function workoutNameButton(workout){
  const attribute=workout.sport==='cycling'?'data-ride':'data-workout';
  return `<button type="button" class="ride-row-button workout-row-button" ${attribute}="${esc(workout.id)}" aria-label="View ${workout.sport==='cycling'?'ride':'workout'}: ${esc(workout.name)}"><strong>${esc(workout.name)}</strong></button>`;
}

function workoutCharts(streams){
 const modes=[
  ['Heart rate','heartrate','bpm','heart'],['Speed','velocity_smooth','mph','speed',mph],
  ['Elevation','altitude','ft','elevation',feet],['Distance over time','distance','mi','distance',miles],
  ['Cadence','cadence','rpm','power'],['Power','watts','W','power']
 ];
 return modes.map(([title,key,unit,color,convert])=>({title,id:'workout-'+key,unit,color,points:seriesPoints(streams,key,convert)})).filter(chart=>chart.points.length>1);
}

export function workoutDetailHTML(workout,payload={},status=''){
  const metric=(label,value,unit='')=>`<div class="ride-metric"><span>${label}</span><strong>${value}${unit?' <small>'+unit+'</small>':''}</strong></div>`;
  const measured=(label,value,unit,digits=0)=>Number.isFinite(value)?metric(label,fmt(value,digits),unit):'';
  const copies=workout._copies?.length?workout._copies:[workout];
  const summary=payload.summary||{},route=routeCoordinates(payload),charts=workoutCharts(payload.streams);
  const extra=[
    Number.isFinite(summary.elapsed_s)&&summary.elapsed_s!==workout.duration_s?metric('Elapsed time',formatRidingTime(summary.elapsed_s)):'',
    Number.isFinite(summary.moving_s)&&summary.moving_s!==workout.duration_s?metric('Moving time',formatRidingTime(summary.moving_s)):'',
    measured('Peak heart rate',summary.max_hr,'bpm'),measured('Average speed',mph(summary.average_speed??NaN),'mph',1),
    measured('Elevation gain',feet(summary.elevation_m??NaN),'ft'),measured('Average cadence',summary.average_cadence,'rpm'),
    measured(summary.device_watts===false?'Estimated average power':'Average power',summary.average_watts,'W')
  ].join('');
  const map=route.length>1?card('Your route','Start and finish of the recorded workout.','<div id="workout-route-map" class="route-map" aria-label="Map of the workout route"></div>',true):'';
  const graphics=charts.map(({title,id,points,unit,color})=>card(title,title==='Power'&&summary.device_watts===false?'Estimated watts over elapsed time.':'Samples over elapsed time.',graph(id,points,unit,color),charts.length===1)).join('');
  const heartRate=summary.average_hr??workout.average_hr,calories=summary.calories??workout.calories;
  return `<div class="eyebrow">${esc(sports[workout.sport]||'Workout')}</div><div class="ride-detail-title"><h2 id="workout-detail-title">${esc(workout.name)}</h2></div><p class="workout-detail-date">${esc(new Date(workout.started_at).toLocaleString(undefined,{dateStyle:'full',timeStyle:'short'}))}</p>
    <div class="workout-detail-metrics">${metric('Recorded duration',formatRidingTime(workout.duration_s))}${metric('Distance',workout.distance_m==null?'Not recorded':fmt(miles(workout.distance_m),2),workout.distance_m==null?'':'mi')}${metric('Average heart rate',Number.isFinite(heartRate)?fmt(heartRate,1):'Not recorded',Number.isFinite(heartRate)?'bpm':'')}${metric('Calories',Number.isFinite(calories)?fmt(calories):'Not recorded',Number.isFinite(calories)?'kcal':'')}${extra}</div>
    ${map||graphics?`<div class="ride-recordings">${map}${graphics}</div>`:''}
    <section class="workout-detail-sources"><h3>${copies.length>1?'Recording sources':'Recording source'}</h3><ul>${copies.map(copy=>`<li>${esc(source(copy.source))}${copies.length>1?' · '+esc(copy.name):''}</li>`).join('')}</ul>${copies.length>1?'<p>These matching recordings count once in Training. Original source copies are retained.</p>':''}</section>
    <p class="detail-footnote" role="status">${esc(status||(map||graphics?'Charts use the samples available from '+source(payload.source)+'.':'This workout has no route or chartable sensor samples available.'))}</p>`;
}

export function mountWorkoutRecordings(container,payload){
  for(const {id,points,unit} of workoutCharts(payload.streams))bindGraph(container,id,points,unit);
  const map=container.querySelector('#workout-route-map');
  if(map)mountActivityMap(map,routeCoordinates(payload));
}
