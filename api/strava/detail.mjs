import {route,method,identify,db,connection,access,strava,error,json} from '../../lib/server.mjs';
import {normalizeStreams,summaryFromActivity} from '../../public/telemetry.js';

export default route(async(req,res)=>{
 method(req,['GET']);
 const user=await identify(req),isWorkout=req.query.workout!==undefined;
 const id=isWorkout?req.query.workout:req.query.ride;
 const table=isWorkout?'training_workouts':'rides',label=isWorkout?'workout':'ride';
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw error('Invalid '+label+'.',400);
 const rowPath=table+'?id=eq.'+id+'&user_id=eq.'+user;
 const row=(await db(rowPath+'&select=id,source,source_id'))?.[0];
 if(!row)throw error('Recorded activity not found.',404);
 if(row.source!=='strava')throw error('This '+label+' is not a Strava activity.',400);
 const c=await connection(user);
 if(!c)throw error('Reconnect Strava to load this '+label+'’s recordings.',409);
 if(!isWorkout){
  const cached=(await db('ride_details?ride_id=eq.'+id+'&select=payload,updated_at'))?.[0];
  if(cached&&Date.now()-Date.parse(cached.updated_at)<86400000){json(res,200,cached.payload);return;}
 }
 const token=await access(c),path='activities/'+encodeURIComponent(row.source_id);
 let activity;
 try{activity=await strava(path,token);}
 catch(e){
  if(e.status!==404)throw e;
  if(!isWorkout)await db(rowPath,{method:'DELETE'});
  throw error('This activity is no longer available on Strava.',404);
 }
 if(String(activity.athlete?.id)!==String(c.athlete_id))throw error('Activity ownership could not be verified.',403);
 let raw={},streamsUnavailable=false;
 try{raw=await strava(path+'/streams?keys=time,distance,latlng,altitude,velocity_smooth,heartrate,watts,cadence,moving&key_by_type=true',token);}
 catch(e){if(e.status===404)streamsUnavailable=true;else throw e;}
 const summary=summaryFromActivity(activity);
 if(isWorkout){
  summary.elevation_m=activity.total_elevation_gain;
  summary.calories=activity.calories;
 }
 const payload={summary,streams:normalizeStreams(raw),streams_unavailable:streamsUnavailable,source:'strava'};
 if(!isWorkout)await db('ride_details?on_conflict=ride_id',{method:'POST',body:{ride_id:id,payload,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=representation'});
 json(res,200,payload);
});
