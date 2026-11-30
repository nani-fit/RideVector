import {parseFIT} from '../public/fit.js';
import {MAX_FILE_BYTES} from '../public/rides.js';
import {defaults} from './wahoo-routes.mjs';

const metric=value=>((typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(Number(value))&&Number(value)>=0)?Number(value):null;

export async function wahooFITDetails(value,startedAt,download=fetch){
 const url=typeof value==='string'?URL.parse(value):null;
 if(!url||url.origin!=='https://cdn.wahooligan.com'||url.username||url.password)return null;
 try{
  const response=await download(url.href,{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok||!response.body||Number(response.headers.get('content-length'))>MAX_FILE_BYTES){await response.body?.cancel();return null;}
  const reader=response.body.getReader(),chunks=[];
  let length=0;
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.byteLength;
   if(length>MAX_FILE_BYTES){await reader.cancel();return null;}
   chunks.push(value);
  }
  const bytes=new Uint8Array(length);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const sessions=parseFIT(bytes.buffer,'Wahoo workout.fit',{training:true});
  const selected=sessions.length===1?sessions[0]:sessions.find(session=>Date.parse(session.started_at)===Date.parse(startedAt));
  return selected?.detail_payload??null;
 }catch{return null;}
}

export function createWorkoutDetail(d=defaults){return async(req,res)=>{
 d.method(req,['GET']);const user=await d.identify(req),id=req.query.workout;
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw d.error('Invalid workout.',400);
 const row=(await d.db('training_workouts?id=eq.'+id+'&user_id=eq.'+user+'&select=source,source_id,started_at'))?.[0];
 if(row?.source!=='wahoo'||!/^\d+$/.test(row.source_id))throw d.error('Wahoo workout not found.',404);
 if(!await d.connection(user))throw d.error('Reconnect Wahoo to load this workout’s recording.',409);
 const c=await d.acquire(user);
 let summary;
 try{summary=await d.wahoo('workouts/'+row.source_id+'/workout_summary',await d.access(c));}
 finally{await d.release(c);}
 const fit=await wahooFITDetails(summary?.file?.url,row.started_at,d.download);
 const s=summary||{};
 d.json(res,200,{source:'wahoo',streams:fit?.streams||{},summary:{...fit?.summary,
  elapsed_s:metric(s.duration_total_accum)??fit?.summary.elapsed_s,
  timer_s:metric(s.duration_active_accum)??fit?.summary.timer_s,
  average_hr:metric(s.heart_rate_avg)??fit?.summary.average_hr,
  average_speed:metric(s.speed_avg)??fit?.summary.average_speed,
  average_watts:metric(s.power_avg)??fit?.summary.average_watts,
  average_cadence:metric(s.cadence_avg)??fit?.summary.average_cadence,
  elevation_m:metric(s.ascent_accum)??fit?.summary.elevation_m,
  calories:metric(s.calories_accum)
 }});
};}
