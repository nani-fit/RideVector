import {workoutNameButton} from './workout-details.js';
import {sports,trainingHistory} from './workouts.js';
import {formatRidingTime} from './riding-time.js';
import {miles} from './units.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(value,digits=0)=>Number(value).toLocaleString(undefined,{maximumFractionDigits:digits});

// Use the cycling recap's exact local-calendar bounds, including partial weeks.
// Group copies before clipping so the recap agrees with All your training.
export function workoutRecap(workouts,{start,end}){
  const rows=trainingHistory([],workouts).filter(w=>{const date=new Date(w.started_at);return date>=start&&date<end;});
  const days=new Set(),bySport=new Map();
  let duration=0,calories=0,calorieCount=0;
  for(const w of rows){
    const date=new Date(w.started_at);days.add(`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`);
    duration+=Number(w.duration_s)||0;
    if(w.calories!=null){calories+=Number(w.calories);calorieCount++;}
    const group=bySport.get(w.sport)||{sport:w.sport,count:0,duration:0};
    group.count++;group.duration+=Number(w.duration_s)||0;bySport.set(w.sport,group);
  }
  return {rows,count:rows.length,days:days.size,duration,calories:calorieCount?calories:null,calorieCount,bySport:[...bySport.values()]};
}

export function renderWorkoutRecap(workouts,range,status=''){
  const recap=workoutRecap(workouts,range);
  const heading='<section class="recap-workouts" aria-label="Training workouts"><div class="recap-workouts-heading"><h3>Training workouts</h3><p>Non-cycling workouts for the same recap period.</p></div>';
  if(status)return heading+`<p class="recap-workouts-note" role="status">${esc(status)}</p></section>`;
  if(!recap.count)return heading+'<p class="recap-workouts-note">No non-cycling workouts recorded for this week. Import or log workouts in Training to include them here.</p></section>';
  return heading+`<div class="recap-stats"><div><span>Workouts</span><strong>${recap.count}</strong></div><div><span>Workout time</span><strong>${formatRidingTime(recap.duration)}</strong></div><div><span>Training days</span><strong>${recap.days}</strong></div><div><span>Recorded calories</span><strong>${recap.calories==null?'—':fmt(recap.calories)+' <small>kcal</small>'}</strong><small>${recap.calorieCount} of ${recap.count} workouts recorded calories</small></div></div>
    <ul class="recap-sports">${recap.bySport.map(g=>`<li><strong>${esc(sports[g.sport])}</strong><span>${g.count} ${g.count===1?'workout':'workouts'} · ${formatRidingTime(g.duration)}</span></li>`).join('')}</ul>
    <div class="scroll-table recap-workout-table" tabindex="0" role="region" aria-label="Weekly workout details"><table class="ride-table"><caption class="sr-only">Non-cycling workout details for the selected recap period</caption><thead><tr><th scope="col">WORKOUT</th><th scope="col">TIME</th><th scope="col">DISTANCE</th><th scope="col">HEART RATE</th><th scope="col">CALORIES</th><th scope="col">SOURCE</th></tr></thead><tbody>${recap.rows.map(w=>`<tr><td>${workoutNameButton(w)}<small class="workout-meta">${esc(sports[w.sport])} · ${esc(new Date(w.started_at).toLocaleString())}</small></td><td>${formatRidingTime(w.duration_s)}</td><td>${w.distance_m==null?'—':fmt(miles(w.distance_m),2)+' mi'}</td><td>${w.average_hr==null?'—':fmt(w.average_hr,1)+' bpm'}</td><td>${w.calories==null?'—':fmt(w.calories)+' kcal'}</td><td>${esc(w.source)}${w._copies?.length>1?' · '+w._copies.length+' copies':''}</td></tr>`).join('')}</tbody></table></div>
    <p class="recap-workouts-note">Missing metrics stay unrecorded. Matching source copies count once using the same rules as Training. Cycling totals above remain separate.</p></section>`;
}
