import {openProviderSetup} from './provider-setup.js';
import {renderGoogleHealthOverview} from './google-health-overview.js';

export const googleHealthResultMessage=result=>({
 connected:'Google Health connected. Choose Import recent workouts in Connections.',
 denied:'Google Health permission was declined. Confirm this Google account is on the pilot test-user list.',
 not_invited:'Your TrainingVector account is no longer invited to this pilot.',
 expired:'This Google Health sign-in expired. Start again in Connections.',
 permission:'Allow read access to Google Health activity and fitness to import workouts.',
 different:'Choose the same Google Health account, or disconnect and remove its imports before switching.',
})[result]||'Google Health could not connect. Start again from Connections.';

export function googleHealthImportMessage(result){
 const reasons={missing_details:'missing workout type or recording ID',invalid_time:'missing or invalid workout times',invalid_duration:'invalid active duration',outside_window:'outside the 90-day import window',duplicate:'repeated entries in this batch'};
 const details=Object.entries(result.skipReasons||{}).filter(([key,count])=>reasons[key]&&Number.isInteger(count)&&count>0).map(([key,count])=>count+' '+reasons[key]);
 return `${result.imported} workouts saved or updated.`+
  (result.skipped?` ${result.skipped} entries skipped${details.length?': '+details.join('; '):'; no detailed reason was returned'}.`:'')+
  (result.withoutDistance?` ${result.withoutDistance} cycling workouts had no recorded distance; their time was kept.`:'');
}

export function createGoogleHealthUI({getClient,getUser,loadRides,busy,getHistory,openConnections}){
 const panel=document.getElementById('google-health-panel');
 const find=name=>panel.querySelector('[data-google-health="'+name+'"]');
 const message=find('message');
 const overview=document.getElementById('dashboard-google-health');
 const overviewData=document.getElementById('google-health-overview-data');
 const overviewStatus=document.getElementById('google-health-overview-status');
 document.getElementById('google-health-overview-manage').onclick=openConnections;
 let revision=0,actionRevision=0,overviewOwner=null,overviewError='';

 function refreshOverview(){
  overview.hidden=!overviewOwner||overviewOwner!==getUser()?.id;
  overviewStatus.hidden=overview.hidden||!overviewError;overviewStatus.textContent=overviewError;
  if(overview.hidden){overviewData.replaceChildren();return;}
  const history=getHistory();
  if(history)renderGoogleHealthOverview(overviewData,history);
  else overviewData.textContent='Loading imported workouts…';
 }

 function render({configured,invited,connected,hasMore,lastSynced}){
  overviewError='';overviewOwner=configured&&invited&&connected?getUser()?.id:null;
  refreshOverview();
  panel.hidden=!configured;
  find('status').textContent=!invited&&connected?'Pilot access ended':connected?'Connected':'Invite-only pilot';
  find('start').hidden=!invited;
  find('start').textContent=connected?'Reconnect Google Health':'Connect Google Health';
  find('import').hidden=!invited||!connected;
  find('older').hidden=!invited||!connected||!hasMore;
  find('disconnect').hidden=!connected;
  message.textContent=connected&&lastSynced?'Last imported '+new Date(lastSynced).toLocaleString():'';
 }

 function reset(){
  revision++;actionRevision++;
  render({});
 }

 async function request(action,method,owner){
  const {data}=await getClient().auth.getSession();
  if(getUser()?.id!==owner||data.session?.user?.id!==owner||!data.session?.access_token){
   throw Error('Sign in again to manage Google Health.');
  }
  const response=await fetch('/api/google-health/'+action,{
   method,cache:'no-store',headers:{Authorization:'Bearer '+data.session.access_token},
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Google Health is unavailable.');
  return result;
 }

 async function load(){
  const owner=getUser()?.id,current=++revision;
  if(!owner){reset();return;}
  try{
   const result=await request('status','GET',owner);
   if(current===revision&&getUser()?.id===owner)render(result);
  }catch{
   if(current===revision&&getUser()?.id===owner){
    overviewError='Could not refresh Google Health connection status. Open Connections to retry.';
    message.textContent=overviewError;refreshOverview();
   }
  }
 }

 for(const action of ['start','import','older','disconnect']){
  const button=find(action);
  button.onclick=()=>busy(button,async()=>{
   const owner=getUser()?.id;
   if(!owner||(action==='start'&&openProviderSetup()))return;
   if(action==='disconnect'&&!confirm('Disconnect Google Health and delete workouts imported from it?'))return;
   const currentAction=++actionRevision;
   try{
    const result=await request(action,'POST',owner);
    if(getUser()?.id!==owner||currentAction!==actionRevision)return;
    if(action==='start'){location.assign(result.url);return;}
    revision++;
    if(action==='disconnect'){
     render({configured:result.invited,invited:result.invited});
    }else{
     // A successful import proves this account is connected and invited, even
     // when it imported zero rows or an earlier status request failed.
     render({configured:true,invited:true,connected:true,hasMore:result.hasMore,lastSynced:result.lastSynced});
    }
    await loadRides();
    if(getUser()?.id!==owner||currentAction!==actionRevision)return;
    if(action==='disconnect'){
     message.textContent='Google Health disconnected and its imports removed.';
     return;
    }
    find('older').hidden=!result.hasMore;
    message.textContent=googleHealthImportMessage(result);
   }catch(error){
    if(getUser()?.id===owner&&currentAction===actionRevision)message.textContent=error.message;
   }
  });
 }
 return {load,reset,refreshOverview};
}
