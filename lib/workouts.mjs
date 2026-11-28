import {validateWorkout} from '../public/workouts.js';
const cycling=new Set(['Ride','VirtualRide','MountainBikeRide','GravelRide','EBikeRide','EMountainBikeRide','Handcycle','Velomobile']);
const number=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max?v:null;
export function workoutFromStrava(a,user){
  const type=a.sport_type||a.type;if(cycling.has(type))return null;
  if(!Number.isSafeInteger(a.id)||a.id<=0||typeof type!=='string')return null;
  const sport=/Run$/.test(type)?'running':['WeightTraining','Crossfit'].includes(type)?'strength':type==='Elliptical'?'elliptical':['Walk','Hike'].includes(type)?'walking':type==='Swim'?'swimming':['Rowing','VirtualRow'].includes(type)?'rowing':['Yoga','Pilates'].includes(type)?'yoga':'other';
  try{return validateWorkout({user_id:user,name:String(a.name||'Strava workout').slice(0,160),sport,provider_type:type.slice(0,100),started_at:a.start_date,duration_s:a.moving_time>0?a.moving_time:a.elapsed_time,distance_m:number(a.distance,10000000),average_hr:number(a.average_heartrate,300),calories:number(a.calories,100000),source:'strava',source_id:String(a.id)});}catch{return null;}
}
// Wahoo Cloud API workout-type reference. Generic WORKOUT stays Other; it does
// not identify strength exercises. Motorcycling, transitions and unknown IDs
// are excluded rather than guessed. https://cloud-api.wahooligan.com/
const wahooSports={1:'running',3:'running',4:'running',5:'running',19:'running',67:'running',71:'running',6:'walking',7:'walking',8:'walking',9:'walking',10:'walking',56:'walking',20:'elliptical',22:'rowing',39:'rowing',25:'swimming',26:'swimming',66:'yoga',2:'other',18:'other',23:'other',27:'other',28:'other',29:'other',30:'other',31:'other',32:'other',33:'other',34:'other',35:'other',36:'other',37:'other',38:'other',40:'other',41:'other',42:'other',43:'other',44:'other',45:'other',46:'other',47:'other',65:'other',69:'other'};
export const isWahooTraining=workout=>Boolean(wahooSports[workout?.workout_type_id]);
export function workoutFromWahoo(a,user){
  const s=a?.workout_summary;if(!s||!isWahooTraining(a)||!Number.isSafeInteger(a.id)||a.id<=0)return null;
  const decimal=(v,max)=>v==null||v===''?null:number(Number(v),max);
  try{return validateWorkout({user_id:user,name:String(s.name||a.name||'Wahoo workout').slice(0,160),sport:wahooSports[a.workout_type_id],provider_type:String(a.workout_type_id),started_at:a.starts,duration_s:decimal(s.duration_active_accum,604800),distance_m:decimal(s.distance_accum,10000000),average_hr:decimal(s.heart_rate_avg,300),calories:decimal(s.calories_accum,100000),source:'wahoo',source_id:String(a.id)});}catch{return null;}
}
