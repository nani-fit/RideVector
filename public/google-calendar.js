const $=id=>document.getElementById(id);
export function createGoogleCalendar({getClient,getUser,needUser}){
 let state={configured:false,connected:false,lastSynced:null},loaded=false,busy=false,message='',generation=0;
 function render(){
  const panel=$('google-calendar-panel');if(!panel)return;
  panel.innerHTML='<div class="card-head"><div><h2>Google Calendar</h2><p>Connect with your Google account.</p></div><button type="button" class="secondary" id="google-calendar-connect">Sign in with Google</button></div><p>Create a dedicated RideVector training calendar for saved plans and races. Sync now sends saved plans and races as all-day events. To also send recorded rides and other workouts at their recorded start times, turn on Include recorded workouts in Calendar sync settings.</p><p>RideVector uses your Google email to identify the connection. Calendar access is limited to calendars RideVector creates. GPS, sensor data and personal notes stay in RideVector.</p><p id="google-calendar-account" hidden></p><p id="google-calendar-state" role="status" aria-live="polite"></p><div class="coach-actions"><button type="button" class="primary" id="google-calendar-sync">Sync now</button><a class="text-button" id="google-calendar-view" href="https://calendar.google.com/calendar/u/0/r" target="_blank" rel="noopener noreferrer">Open Google Calendar ↗</a><button type="button" class="secondary" id="google-calendar-confirm-account">Confirm Google account</button><button type="button" class="secondary" id="google-calendar-disconnect">Disconnect Google Calendar</button></div><p class="muted">Sync runs when you choose Sync now. Disconnect stops future sync and revokes this connection; existing Google calendar entries stay in Google. Reconnecting creates a new calendar on its first sync.</p>';
  const account=$('google-calendar-account'),email=state.connected?state.accountEmail:null;
  account.hidden=!email;
  account.textContent=email?'Connected as '+email:'';
  const confirmAccount=$('google-calendar-confirm-account');
  confirmAccount.hidden=!state.connected||Boolean(email);
  confirmAccount.disabled=busy;
  confirmAccount.onclick=()=>act('start');
  $('google-calendar-state').textContent=message||(busy?'Loading Google Calendar…':!getUser()?'Sign in to TrainingVector to connect Google Calendar.':!loaded?'Open Connections to check Google Calendar availability.':!state.configured?'Google Calendar setup is pending. The site owner needs to configure Google sign-in.':state.connected?'Connected.'+(state.lastSynced?' Last synced '+new Date(state.lastSynced).toLocaleString()+'.':' Choose Sync now to create your training calendar.'):'Ready to connect. Choose your Google account and allow Calendar access.');
  $('google-calendar-connect').hidden=state.connected;$('google-calendar-connect').disabled=busy||Boolean(getUser()&&loaded&&!state.configured);
  for(const id of ['google-calendar-sync','google-calendar-disconnect','google-calendar-view'])$(id).hidden=!state.connected;
  $('google-calendar-sync').disabled=busy;$('google-calendar-disconnect').disabled=busy;
  $('google-calendar-connect').onclick=()=>act('start');$('google-calendar-sync').onclick=()=>act('sync');
  $('google-calendar-disconnect').onclick=()=>{if(confirm('Disconnect Google Calendar? Its existing calendar and events will remain in Google.'))act('disconnect');};
 }
 async function request(action){const session=await getClient().auth.getSession(),token=session.data.session?.access_token;if(!token)throw Error('Sign in to connect Google Calendar.');const response=await fetch('/api/google-calendar/'+action,{method:action==='status'?'GET':'POST',headers:{Authorization:'Bearer '+token}});const result=await response.json();if(!response.ok)throw Error(result.error||'Google Calendar is unavailable.');return result;}
 async function act(action){
  if(!needUser()||busy)return;const owner=getUser().id,id=++generation;busy=true;message='';render();
  try{let result=await request(action);if(id!==generation||owner!==getUser()?.id)return;
   if(action==='start'){const target=new URL(result.url);if(target.origin!=='https://accounts.google.com'&&!['https://ridevector.app/#connections','https://train.nanisummit.app/#connections'].includes(target.href))throw Error('Google sign-in returned an invalid address.');location.assign(target.href);return;}
   if(action==='sync'){
    let writes=result.writes;
    while(result.hasMore&&result.writes>0){
     message=`Syncing Google Calendar… ${writes} entries updated. Keep RideVector open.`;render();
     result=await request('sync');if(id!==generation||owner!==getUser()?.id)return;
     writes+=result.writes;
    }
    message=result.hasMore?'Google Calendar sync paused. Choose Sync now to retry.':'Your training calendar is synced with Google Calendar.';
   }
   if(action==='disconnect')message=result.revocationPending?'Disconnected in RideVector. Google could not confirm revocation; remove RideVector access in your Google Account settings.':'Disconnected. Existing entries remain in Google Calendar.';
   const status=await request('status');if(id===generation&&owner===getUser()?.id){state=status;loaded=true;}
  }catch(e){if(id===generation)message=e.message;}finally{if(id===generation){busy=false;render();}}
 }
 async function load(){if(!getUser()){reset();return;}if(busy)return;const owner=getUser().id,id=++generation;busy=true;message='';render();try{const result=await request('status');if(id===generation&&owner===getUser()?.id){state=result;loaded=true;}}catch(e){if(id===generation)message=e.message;}finally{if(id===generation){busy=false;render();}}}
 function reset(){generation++;state={configured:false,connected:false,lastSynced:null};loaded=false;busy=false;message='';render();}
 return {load,reset,render};
}
