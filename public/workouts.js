import {sameRecording,uniqueRecordings} from './duplicates.js';
import {dashboardRange,inRange,chartBuckets} from './ranges.js';
import {miles} from './units.js';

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

export function activeDays(rows){
  const days=new Set();
  for(const row of rows){
    const time=Date.parse(row.started_at);
    if(!Number.isFinite(time))continue;
    const date=new Date(time);
    days.add(date.getFullYear()+'-'+date.getMonth()+'-'+date.getDate());
  }
  return days.size;
}

export function sportBreakdown(rows){
  const totals=new Map();
  for(const row of rows){
    const sport=row.sport||'other';
    const entry=totals.get(sport)||{sport,duration:0,count:0};
    entry.duration+=Number(row.duration_s)||0;
    entry.count+=1;
    totals.set(sport,entry);
  }
  return [...totals.values()].sort((a,b)=>b.duration-a.duration||a.sport.localeCompare(b.sport));
}

export function runRecords(rows){
  let longestDistance=null,longestTime=null;
  for(const row of rows){
    if(row.distance_m>0&&(!longestDistance||row.distance_m>longestDistance.distance_m))longestDistance=row;
    if(Number(row.duration_s)>0&&(!longestTime||row.duration_s>longestTime.duration_s))longestTime=row;
  }
  return {longestDistance,longestTime};
}

export function averagePace(totals){
  return totals.distance>0?totals.pacedDuration/miles(totals.distance):null;
}

function allHistoryRange(rows,now){
  const times=rows.map(row=>Date.parse(row.started_at)).filter(Number.isFinite);
  if(!times.length)return {...dashboardRange('week',now),label:'All history',comparison:null};
  const start=new Date(Math.min(...times));
  start.setHours(0,0,0,0);
  const end=new Date(Math.max(...times));
  end.setHours(0,0,0,0);
  end.setDate(end.getDate()+1);
  const days=(end-start)/86400000;
  return {key:'all',label:'All history',start,end,previousStart:null,previousEnd:null,comparison:null,grouping:days<=14?'daily':days<=120?'weekly':'monthly'};
}

// One selected scope drives the cards, trend, records, and history.
export function trainingScope(rows,{mode='activity',period='week',all=false,sport='',now=new Date()}={}){
  const range=all?allHistoryRange(rows,now):dashboardRange(period,now);
  const selectedSport=mode==='run'?'running':sport;
  const select=list=>selectedSport?list.filter(row=>row.sport===selectedSport):list;
  const scoped=select(all?rows.filter(row=>Number.isFinite(Date.parse(row.started_at))):inRange(rows,range.start,range.end));
  const totals=workoutTotals(scoped);
  let previous=null;
  if(!all){
    const earlier=select(inRange(rows,range.previousStart,range.previousEnd));
    const earlierTotals=workoutTotals(earlier);
    previous={...earlierTotals,count:earlier.length,activeDays:activeDays(earlier),pace:averagePace(earlierTotals)};
  }
  return {range,rows:scoped,totals,pace:averagePace(totals),previous,activeDays:activeDays(scoped),sports:sportBreakdown(scoped),typeCount:new Set(scoped.map(row=>row.sport)).size,unmeasured:scoped.filter(row=>!(row.distance_m>0)).length,records:runRecords(scoped),buckets:chartBuckets(scoped,range,mode==='run'?'distance':'duration')};
}

export function dashboardAvailability(status){
  if(!status)return 'ready';
  if(/could not load/i.test(status))return 'unavailable';
  if(/^Loading/i.test(status))return 'loading';
  return 'unavailable';
}
