import {uniqueRecordings} from '../public/duplicates.js';
import {sports,trainingHistory} from '../public/workouts.js';

function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const parsed=new Date(value+'T00:00:00Z');
 return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===value?parsed:null;
}

export function calendarEntries({sessions=[],races=[],rides=[],workouts=[]}){
 // The Google Health pilot's consent covers the private training history only.
 rides=rides.filter(ride=>ride.source!=='google_health');
 workouts=workouts.filter(workout=>workout.source!=='google_health');
 const entries=[];
 function allDay(kind,id,title,start,lastDay,description){
  const end=date(lastDay);
  if(!date(start)||!end||lastDay<start)return;
  end.setUTCDate(end.getUTCDate()+1);
  entries.push({kind,id,title,start,end:end.toISOString().slice(0,10),description,allDay:true});
 }
 for(const s of sessions){
  if(s.archived||s.status==='skipped')continue;
  const title=(s.status==='completed'?'Completed · ':'')+s.title;
  const description=[s.session_type==='rest'?'Rest / recovery day':sports[s.session_type]?sports[s.session_type]+' plan':'Training plan',s.duration_min?s.duration_min+' min target':'','Status: '+s.status,'Edit in RideVector.'].filter(Boolean).join('\n');
  allDay('session',s.id,title,s.session_date,s.session_date,description);
 }
 for(const r of races){
  if(!r.archived)allDay('race',r.id,r.name,r.race_date,r.race_end_date||r.race_date,'Race on your RideVector calendar. Edit in RideVector.');
 }
 const validStart=row=>Number.isFinite(Date.parse(row.started_at));
 const history=trainingHistory(uniqueRecordings(rides.filter(validStart)),workouts.filter(validStart));
 for(const row of history){
  const start=Date.parse(row.started_at),seconds=row.duration_s;
  if(!Number.isFinite(seconds)||seconds<0)continue;
  const cycling=row.sport==='cycling';
  const sport=cycling?(row.indoor?'Indoor cycling':'Cycling'):sports[row.sport];
  const title=row.name;
  // Older ride sources may record a start with zero elapsed time.
  const end=new Date(start+Math.max(1,seconds)*1000);
  if(!Number.isFinite(+end))continue;
  const duration=seconds>=60?`${Math.round(seconds/60)} min recorded`:seconds>0?`${seconds} sec recorded`:'';
  const description=[`Recorded workout · ${sport}`,duration,'View in RideVector.'].filter(Boolean).join('\n');
  entries.push({kind:cycling?'ride':'workout',id:row.id,title,start:new Date(start).toISOString(),end:end.toISOString(),description,allDay:false});
 }
 return entries;
}
