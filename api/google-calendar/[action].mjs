import {route,method,identify,json,error} from '../../lib/server.mjs';
import * as calendar from '../../lib/google-calendar.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');
 const action=req.query.action;
 if(action==='callback'){
  res.setHeader('Set-Cookie',calendar.cookie('',0));let result='failed';
  try{method(req,['GET']);result=await calendar.callback(req);}catch(e){console.error('Google Calendar callback failed',e.status||500);}
  res.redirect(303,calendar.settings().origin+'/?googlecalendar='+result+'#connections');return;
 }
 return route(async()=>{
  method(req,action==='status'?['GET']:['POST']);const user=await identify(req);
  if(!['status','start','sync','disconnect'].includes(action))throw error('Unknown calendar action.',404);
  if(action==='status'){if(!calendar.configured())return json(res,200,{configured:false,connected:false});const c=await calendar.connection(user);return json(res,200,{configured:true,connected:Boolean(c?.tokens),accountEmail:calendar.connectedEmail(c,user),lastSynced:c?.last_synced_at||null});}
  if(!calendar.configured())throw error('Google Calendar setup is pending. The site owner must configure the Google OAuth client.',503);
  if(action==='start'){const result=await calendar.start(user);res.setHeader('Set-Cookie',result.cookie);return json(res,200,{url:result.url});}
  if(action==='sync')return json(res,200,await calendar.sync(user));
  return json(res,200,await calendar.disconnect(user));
 })(req,res);
}
