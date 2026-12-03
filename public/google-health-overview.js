import {metricRing} from './metric-ring.js';
import {formatRidingTime} from './riding-time.js';
import {miles} from './units.js';
import {sports} from './workouts.js';

export function summarizeGoogleHealth(rides,workouts,now=new Date()){
 const first=new Date(now);
 first.setHours(0,0,0,0);
 first.setDate(first.getDate()-6);
 const recent=[...rides.filter(ride=>ride.source==='google_health').map(ride=>({...ride,sport:'cycling'})),
  ...workouts.filter(workout=>workout.source==='google_health')].filter(workout=>{
  const start=Date.parse(workout.started_at);
  return start>=+first&&start<=+now;
 }).sort((a,b)=>Date.parse(b.started_at)-Date.parse(a.started_at));
 const days=new Set();
 let seconds=0,cyclingSeconds=0,recordedDistance=null;
 for(const workout of recent){
  days.add(new Date(workout.started_at).toDateString());
  seconds+=workout.duration_s;
  if(workout.sport==='cycling')cyclingSeconds+=workout.duration_s;
  if(workout.distance_m!=null)recordedDistance=(recordedDistance??0)+workout.distance_m;
 }
 return {recent,activeDays:days.size,seconds,cyclingShare:seconds?Math.round(cyclingSeconds/seconds*100):null,recordedDistance};
}

export function renderGoogleHealthOverview(container,{rides,workouts,error}){
 const add=(parent,tag,text='')=>{
  const node=document.createElement(tag);
  node.textContent=text;
  parent.append(node);
  return node;
 };
 container.replaceChildren();
 if(error){add(container,'p','Google Health workout history could not load.');return;}
 const {recent,activeDays,seconds,cyclingShare,recordedDistance}=summarizeGoogleHealth(rides,workouts);
 if(!recent.length){add(container,'p','No Google Health workouts imported for the last seven days. Import workouts from Connections.');return;}

 const metrics=add(container,'div');
 metrics.className='google-health-metrics';
 const days=add(metrics,'div');
 days.append(metricRing({label:'Active days',value:activeDays,max:7,unit:'',displayValue:activeDays+'/7',color:'green'}));
 add(days,'p',recent.length+(recent.length===1?' workout':' workouts'));
 const share=add(metrics,'div');
 share.append(metricRing({label:'Cycling time share',value:cyclingShare,color:'strain'}));
 add(share,'p',formatRidingTime(seconds)+' total workout time');

 const distance=meters=>miles(meters).toLocaleString(undefined,{maximumFractionDigits:2})+' mi';
 const history=add(container,'section');
 history.className='google-health-recent';
 add(history,'h3','Recent Google Health workouts');
 if(recordedDistance!=null)add(history,'p',distance(recordedDistance)+' recorded distance');
 const list=add(history,'ul');
 list.setAttribute('role','list');
 for(const workout of recent.slice(0,5)){
  const item=add(list,'li');
  add(item,'strong',workout.name);
  const date=new Date(workout.started_at).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  add(item,'p',[date,workout.sport==='cycling'?'Cycling':sports[workout.sport]||sports.other,formatRidingTime(workout.duration_s),
   workout.distance_m==null?'':distance(workout.distance_m),
   workout.average_hr==null?'':workout.average_hr+' bpm average HR'].filter(Boolean).join(' · '));
 }
 if(recent.length>5)add(history,'p','Showing the 5 most recent workouts.');
}
