import {sameRecording,uniqueRecordings} from './duplicates.js';

export const sports={running:'Running',strength:'Functional strength',elliptical:'Elliptical',walking:'Walking & hiking',swimming:'Swimming',rowing:'Rowing',yoga:'Yoga & mobility',other:'Other workout'};
export function validateWorkout(value){
  const w={...value,name:String(value.name||'').trim()};
  if(!w.name||w.name.length>160||!sports[w.sport]||!Number.isFinite(Date.parse(w.started_at)))throw Error('Choose a workout type, name, and valid start time.');
  if(!Number.isFinite(w.duration_s)||Math.round(w.duration_s)<1||w.duration_s>604800)throw Error('Enter a duration between one second and seven days.');
  for(const [key,max] of [['distance_m',10000000],['average_hr',300],['calories',100000]])if(w[key]!=null&&(!Number.isFinite(w[key])||w[key]<0||w[key]>max))throw Error('Workout metrics are outside the supported range.');
  w.duration_s=Math.round(w.duration_s);return w;
}
// Fuzzy matching needs measured distance and the same sport. Time alone is too
// ambiguous for circuits, sets, and repeated gym sessions. Originals are kept.
export function trainingHistory(rides,workouts){
  const output=rides.map(r=>({...r,sport:'cycling'}));
  for(const sport of Object.keys(sports)){
    const group=workouts.filter(w=>w.sport===sport);
    const measured=group.filter(w=>w.distance_m>0),unmeasured=group.filter(w=>!(w.distance_m>0));
    // Unknown provider classifications must not be merged speculatively.
    output.push(...(sport==='other'?group:[...uniqueRecordings(measured,(a,b)=>a.sport===b.sport&&(a.source!==b.source||a.source_id===b.source_id)&&sameRecording(a,b)),...unmeasured]));
  }
  return output.sort((a,b)=>Date.parse(b.started_at)-Date.parse(a.started_at));
}

export function workoutTotals(rows){
  return rows.reduce((totals,row)=>{
    totals.duration+=Number(row.duration_s)||0;
    if(row.distance_m>0){
      totals.distance+=Number(row.distance_m);
      totals.pacedDuration+=Number(row.duration_s)||0;
    }
    return totals;
  },{duration:0,distance:0,pacedDuration:0});
}
