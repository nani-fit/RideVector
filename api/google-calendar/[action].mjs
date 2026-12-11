import {recordProviderSync} from '../../lib/provider-sync-history.mjs';
import {route,method,identify,json,error} from '../../lib/server.mjs';
import {providerSignIn,providerCallbackOrigin} from '../../lib/provider-sign-in.mjs';
import * as calendar from '../../lib/google-calendar.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');
 const action=req.query.action;
 if(action==='callback'){
  let callbackOrigin;
  try{callbackOrigin=providerCallbackOrigin(req,calendar.settings().origin);}catch(e){return json(res,e.status||503,{error:'Google Calendar callback configuration is unavailable.'});}
  res.setHeader('Set-Cookie',calendar.cookie('',0));let result='failed';
  try{method(req,['GET']);result=await calendar.callback(req,callbackOrigin);}catch(e){console.error('Google Calendar callback failed',e.status||500);}
  res.redirect(303,callbackOrigin+'/?googlecalendar='+result+'#connections');return;
 }
 return route(async()=>{
  method(req,action==='status'?['GET']:['POST']);const user=await identify(req);
  if(!['status','start','sync','disconnect'].includes(action))throw error('Unknown calendar action.',404);
  if(action==='status'){if(!calendar.configured())return json(res,200,{configured:false,connected:false});const c=await calendar.connection(user);return json(res,200,{configured:true,connected:Boolean(c?.tokens),accountEmail:calendar.connectedEmail(c,user),lastSynced:c?.last_synced_at||null});}
  if(!calendar.configured())throw error('Google Calendar setup is pending. The site owner must configure the Google OAuth client.',503);
  if(action==='start'){const setup=providerSignIn(req,'google-calendar',calendar.settings().origin);if(setup.url)return json(res,200,setup);const result=await calendar.start(user,setup.origin);res.setHeader('Set-Cookie',result.cookie);return json(res,200,{url:result.url});}
  if(action==='sync')return json(res,200,await recordProviderSync('googleCalendar',user,()=>calendar.sync(user)));
  return json(res,200,await calendar.disconnect(user));
 })(req,res);
}
