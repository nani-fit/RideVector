import {sports} from './workouts.js';
import {formatRidingTime} from './riding-time.js';
import {miles} from './units.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(value,digits=0)=>Number(value).toLocaleString(undefined,{maximumFractionDigits:digits});
const source=value=>({manual:'Manual entry',fit:'FIT file',strava:'Strava',wahoo:'Wahoo'})[value]||String(value||'Unknown source');

export function workoutNameButton(workout){
  const attribute=workout.sport==='cycling'?'data-ride':'data-workout';
  return `<button type="button" class="ride-row-button workout-row-button" ${attribute}="${esc(workout.id)}" aria-label="View ${workout.sport==='cycling'?'ride':'workout'}: ${esc(workout.name)}"><strong>${esc(workout.name)}</strong></button>`;
}

export function workoutDetailHTML(workout){
  const metric=(label,value,unit='')=>`<div class="ride-metric"><span>${label}</span><strong>${value}${unit?' <small>'+unit+'</small>':''}</strong></div>`;
  const copies=workout._copies?.length?workout._copies:[workout];
  return `<div class="eyebrow">${esc(sports[workout.sport]||'Workout')}</div><div class="ride-detail-title"><h2 id="workout-detail-title">${esc(workout.name)}</h2></div><p class="workout-detail-date">${esc(new Date(workout.started_at).toLocaleString(undefined,{dateStyle:'full',timeStyle:'short'}))}</p>
    <div class="workout-detail-metrics">${metric('Recorded duration',formatRidingTime(workout.duration_s))}${metric('Distance',workout.distance_m==null?'Not recorded':fmt(miles(workout.distance_m),2),workout.distance_m==null?'':'mi')}${metric('Average heart rate',workout.average_hr==null?'Not recorded':fmt(workout.average_hr,1),workout.average_hr==null?'':'bpm')}${metric('Calories',workout.calories==null?'Not recorded':fmt(workout.calories),workout.calories==null?'':'kcal')}</div>
    <section class="workout-detail-sources"><h3>${copies.length>1?'Recording sources':'Recording source'}</h3><ul>${copies.map(copy=>`<li>${esc(source(copy.source))}${copies.length>1?' · '+esc(copy.name):''}</li>`).join('')}</ul>${copies.length>1?'<p>These matching recordings count once in Training. Original source copies are retained.</p>':''}</section>
    <p class="detail-footnote">This workout contains the recorded summary above. Routes, sensor graphs, exercise sets, reps and weights are not stored for non-cycling workouts. Missing metrics are not estimated.</p>`;
}
