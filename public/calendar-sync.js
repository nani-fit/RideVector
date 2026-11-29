import {createGoogleCalendar} from './google-calendar.js';
const $=s=>document.querySelector(s);
export function createCalendarSync({getClient,getUser,needUser}){
 const google=createGoogleCalendar({getClient,getUser,needUser});
 let enabled=false,includeWorkouts=false,url='',error='',loading=false,generation=0;
 function render(workoutsPreference=includeWorkouts){
  google.render();
  $('#calendar-sync-state').textContent=error||(loading?'Loading calendar settings…':enabled?'Your private subscription link is enabled.':'Your Apple Calendar subscription is off.');
  $('#calendar-include-workouts').checked=workoutsPreference;
  $('#calendar-include-workouts').disabled=loading;
  $('#calendar-feed-url').value=url;
  $('#calendar-link-details').hidden=!enabled;
  $('#calendar-link-enable').hidden=enabled;
  $('#calendar-link-disable').hidden=!enabled;
  $('#calendar-link-rotate').hidden=!enabled;
  $('#calendar-subscribe').href=url?url.replace(/^https:/,'webcal:'):'#';
  for(const id of ['calendar-link-enable','calendar-link-disable','calendar-link-rotate'])$('#'+id).disabled=loading;
 }
 async function request(action,includeWorkouts){
  const session=await getClient().auth.getSession(),token=session.data.session?.access_token;if(!token)throw Error('Sign in to manage calendar sync.');
  const response=await fetch('/api/calendar/link',{method:action?'POST':'GET',headers:{Authorization:'Bearer '+token,...(action?{'Content-Type':'application/json'}:{})},body:action?JSON.stringify({action,includeWorkouts}):undefined});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Calendar sync is unavailable.');return result;
 }
 async function load(action,workoutsPreference){
  if(!action)google.load();
  if(!getUser()){reset();return;}const owner=getUser().id,token=++generation;loading=true;error='';render(workoutsPreference);
  try{const result=await request(action,workoutsPreference);if(token!==generation||getUser()?.id!==owner)return;enabled=result.enabled;includeWorkouts=result.includeWorkouts===true;url=result.url||'';}catch(e){if(token===generation)error=e.message;}finally{if(token===generation){loading=false;render();}}
 }
 function reset(){google.reset();generation++;enabled=false;includeWorkouts=false;url='';error='';loading=false;$('#calendar-sync-dialog').close();render();}
 $('#calendar-sync-open').onclick=()=>{if(!needUser())return;$('#calendar-sync-dialog').showModal();load();};
 $('#calendar-include-workouts').onchange=event=>load('workouts',event.currentTarget.checked);
 $('#calendar-link-enable').onclick=()=>load('enable');
 $('#calendar-link-disable').onclick=()=>load('disable');
 $('#calendar-link-rotate').onclick=()=>load('rotate');
 $('#calendar-link-copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);$('#calendar-sync-state').textContent='Subscription link copied. In Apple Calendar, choose New Calendar Subscription and paste it.';}catch{$('#calendar-feed-url').focus();$('#calendar-feed-url').select();$('#calendar-sync-state').textContent='Select and copy the subscription URL, then paste it into Apple Calendar.';}};
 render();return {load,reset};
}
