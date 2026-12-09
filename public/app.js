import {openProviderSetup} from './provider-setup.js';
import {createRideVectorAuthClient} from './ridevector-auth.js';
import {createWorkspace} from './workspace-ui.js';
import {isDashboardView} from './workspace-model.js';
import {createWorkouts} from './workouts-ui.js';
import {formatRidingTime,ridingTimeBreakdown} from './riding-time.js';
import {createCalendarSync} from './calendar-sync.js';
import {createZones} from './zones-ui.js';
import {createCoach} from './coach-ui.js';
import {createPlanner} from './planner-ui.js';
import {createWhoopUI,whoopResultMessage} from './whoop-ui.js';
import {createGoogleHealthUI,googleHealthResultMessage} from './google-health-ui.js';
import {createWahooUI,wahooResultMessage} from './wahoo-ui.js';
import {stravaResultMessage} from './strava-errors.js';
import {validateRide,manualRide,monday,weekStats} from './rides.js';
import {readRideFiles} from './imports.js';
import {uniqueRecordings} from './duplicates.js';
import {dashboardRange,inRange,rangeStats,chartBuckets} from './ranges.js';
import {miles,feet,metersFromMiles,metersFromFeet} from './units.js';
import {renderRideDetails,cleanupRideMap} from './details.js';
import {renderTrainingChart} from './training.js';
import {renderRaces,validateRace} from './races.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>Number(n).toLocaleString(undefined,{maximumFractionDigits:d});const dateLabel=d=>new Date(d).toLocaleDateString(undefined,{month:'short',day:'numeric'});const hours=s=>s>=3600?fmt(s/3600,1)+' hrs':fmt(s/60)+' min';
let recoveryFlow=new URLSearchParams(location.hash.slice(1)).get('type')==='recovery'||new URLSearchParams(location.search).get('type')==='recovery';
const requestedView=location.hash.slice(1);
const summitRideHost=location.hostname==='ride.nanisummit.app';
let rawRides=[],groupCopies=true,historyOwner=null,historyProblem=false;
let client,user=null,rides=[],goal=62.14,mode='signin',selected=null,loaded=0,hasMore=false,view='overview',demo=true,connection=null,rangeKey='week';
let races=[],raceHistory=false,editingRace=null;
const demoRides=(()=>{const now=new Date(),start=monday(now),out=[];for(let w=0;w<8;w++){const count=w===0?3:3+w%3;for(let i=0;i<count;i++){const d=new Date(start);d.setDate(d.getDate()-w*7+Math.min(i*2,(now.getDay()+6)%7));d.setHours(8+i,30);out.push({id:'demo-'+w+'-'+i,name:['The coffee loop','A little higher','Sunday, the scenic way','Golden hour gravel','Finding the quiet roads'][i],started_at:d.toISOString(),distance_m:(27+w*3+i*8)*1000,elevation_m:210+i*183+w*31,duration_s:4000+i*1800,source:i===1?'strava':'gpx'});}}return out.sort((a,b)=>new Date(b.started_at)-new Date(a.started_at));})();
let coach=null,selectedPayload=null,workoutsUI=null,workspaceUI=null;
const calendarSync=createCalendarSync({getClient:()=>client,getUser:()=>user,needUser});
const zones=createZones({getClient:()=>client,getUser:()=>user,needUser,onChange:()=>{coach?.render();if(selected&&selectedPayload&&$('#detail-dialog').open)renderRideDetails($('#ride-detail'),selected,selectedPayload,zones.getSettings());}});
const planner=createPlanner({getWorkouts:()=>workoutsUI?.getWorkouts()||[],getWorkoutStatus:()=>workoutsUI?.getStatus()||'',onChange:()=>{coach?.render();coach?.scheduleAdapt();},getClient:()=>client,getUser:()=>user,getRides:()=>demo?demoRides:rides,getRaces:()=>races,needUser,notify,openTraining:openTrainingCalendar,openRaces:()=>showView('races')});
coach=createCoach({getZones:()=>zones.getSettings(),getClient:()=>client,getUser:()=>user,getRides:()=>demo?demoRides:rides,getRaces:()=>races,getSessions:()=>planner.getSessions(),needUser,notify,refreshCalendar:()=>planner.load(),openTraining:openTrainingCalendar,openRaces:()=>showView('races'),openCoach:()=>showView('coach')});
workoutsUI=createWorkouts({onChange:()=>{planner.render();googleHealthUI.refreshOverview();},
 getClient:()=>client,getUser:()=>user,getRides:()=>demo?demoRides:rides,
 getHistoryStatus:()=>user&&historyOwner!==user.id?(historyProblem?'Workout history could not load. Reload to try again.':'Loading your workouts…'):'',
 needUser,notify,saveRides,openRide:uploadOpen});
const googleHealthUI=createGoogleHealthUI({getClient:()=>client,getUser:()=>user,loadRides,busy,openConnections:()=>showView('connections'),
 getHistory:()=>user&&historyProblem?{rides:[],workouts:[],error:true}:historyOwner&&historyOwner===user?.id?{rides:rawRides,workouts:workoutsUI.getWorkouts(),error:workoutsUI.getStatus()}:null});
const whoopUI=createWhoopUI({getClient:()=>client,getUser:()=>user,needUser,busy});
const wahooUI=createWahooUI({needUser,notify,loadRides,getUser:()=>user,getClient:()=>client,busy});
workspaceUI=createWorkspace({getClient:()=>client,getUser:()=>user,getView:()=>view,showView,needUser,canOfferTour:()=>!recoveryFlow});
function notify(text,error=false){$('#notice').textContent=text;$('#notice').classList.toggle('error',error);$('#notice').hidden=!text;}
function authOpen(newMode='signin'){mode=newMode;$('#auth-dialog').showModal();renderAuth();}
function renderAuth(){const create=mode==='signup',reset=mode==='reset',recover=mode==='recover';$('#auth-title').textContent=create?'Start your riding story.':reset?'Set a new password.':recover?'Back on the road.':'Welcome back.';$('#auth-description').textContent=create?'Create your private TrainingVector account. No Strava account or subscription is needed. Import FIT files or log workouts yourself.':reset?'Choose a new password for your account.':recover?'We’ll email you a password reset link.':'Sign in to your personal ride dashboard.';$('#auth-submit').textContent=create?'Create account':reset?'Save password':recover?'Send reset link':'Sign in';$('#auth-toggle').textContent=create?'Already have an account? Sign in':'Create an account';$('#auth-form input[name=email]').required=!reset;$('#auth-form input[name=email]').closest('label').hidden=reset;$('#password-label').hidden=recover;$('#auth-form input[name=password]').required=!recover;$('#auth-form input[name=password]').autocomplete=create||reset?'new-password':'current-password';$('#auth-message').textContent='';$('.auth-links').hidden=reset;}
function needUser(){if(user)return true;authOpen();return false;}
function localDate(d){const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,16);}
function uploadOpen(){if(!needUser())return;$('#ride-form').reset();indoorEntry();$('#ride-form [name=date]').value=localDate(new Date());$('#ride-file').value='';$('#file-message').textContent='';$('#ride-message').textContent='';$('#upload-dialog').showModal();}
function revealSection(selector){
 const section=$(selector);
 section.scrollIntoView({block:'start'});
 section.focus({preventScroll:true});
}
function openTrainingCalendar(){
 if(!isDashboardView(view))showView('training');
 revealSection('#training-calendar');
}
function showView(next){
 if(summitRideHost&&next==='connections'){location.assign('https://ridevector.app/#connections');return;}
 const wasDashboard=isDashboardView(view),dashboard=isDashboardView(next);
 const workoutJournal=next==='runs'||next==='activities';
 view=next;
 $('#dashboard-scope').hidden=!dashboard;
 $('#overview-view').hidden=!dashboard;
 const trainingView=$('#training-view');
 trainingView.hidden=!dashboard&&!workoutJournal;
 trainingView.classList.toggle('workout-journal-view',workoutJournal);
 for(const page of ['rides','connections','races','coach'])$('#'+page+'-view').hidden=page!==next;
 if(dashboard||workoutJournal)workoutsUI.setMode(next);
 workspaceUI?.viewChanged();
 history.replaceState(null,'',location.pathname+location.search+'#'+next);
 $('#mobile-more').classList.toggle('active',['rides','runs','activities','races','connections'].includes(next));
 $$('.nav[data-view]').forEach(button=>{
  const active=button.dataset.view===next;
  button.setAttribute('aria-current',active?'page':'false');
  button.classList.toggle('active',active);
 });
 const content={
  overview:['Ride','Your cycling dashboard','Distance, climbing, time, and progress from your rides.'],
  run:['Run','Your running dashboard','Distance, pace, and progress from your runs.'],
  training:['Activity','Your activity dashboard','Time, trends, and history across your sports.'],
  coach:['Coach','Your race coach','Weekly targets and practical sessions built around your race.'],
  rides:['My Rides','Your ride journal','Search and revisit your recorded rides.'],
  runs:['My Runs','Your running journal','Search and revisit all your recorded runs.'],
  activities:['My Activities','Your activity journal','Search and revisit your workout history across sports.'],
  connections:['Connections','Your connections','Manage the services that bring your training together.'],
  races:['My Races','Your race calendar','Your upcoming races, goals, and preparation.']
 }[next];
 $('#breadcrumb').textContent=content[0];
 $('#page-title').innerHTML=content[1]+'<span>.</span>';
 $('#page-subtitle').textContent=content[2];
 $('#open-workout-history').hidden=!dashboard;
 $('#upload-button').hidden=!dashboard&&next!=='rides'&&next!=='connections';
 if(!user)return;
 if(next==='connections'){loadConnection();calendarSync.load();}
 if(dashboard&&!wasDashboard)loadOverviewConnections();
}

function changeText(current,previous,label,range){if(!previous)return current?'Your '+label+' in this period':'No '+label+' recorded in this period';const diff=(current-previous)/previous*100;return (diff>=0?'↗ ':'↘ ')+fmt(Math.abs(diff))+'% vs. '+range.comparison;}
function render(){workoutsUI.render();window.ridevectorCompanionAccountID=user?.id||'';const data=demo?demoRides:rides,range=dashboardRange(rangeKey),period=rangeStats(data,range.start,range.end),previous=rangeStats(data,range.previousStart,range.previousEnd),filtered=inRange(data,range.start,range.end);$('#demo-banner').hidden=!demo;$('#session-label').textContent=demo?'Demo preview':'Private dashboard';$('#auth-button').textContent=user?'Sign out':'Sign in';$('#account-name').textContent=user?user.email:'Your training starts here';$('#account-sub').textContent=user?'Your personal workspace':'Sign in to save your workouts';$('#avatar').textContent=user?user.email.slice(0,2).toUpperCase():'TV';$('#ride-count').textContent=demo?'–':fmt(rides.length)+(hasMore?'+':'');$$('[data-range]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.range===rangeKey)));$('#period-title').textContent='Cycling · '+range.label;$('#range-detail').textContent=rangeKey==='week'?'Trailing 7 days, including today':rangeKey==='month'?'Trailing 30 days, including today':rangeKey==='90days'?'Trailing 90 days, including today':rangeKey==='6months'?'Trailing 6 calendar months':'January 1 through today';$('#distance-stat').innerHTML=fmt(miles(period.distance),1)+' <small>mi</small>';$('#elevation-stat').innerHTML=fmt(feet(period.elevation))+' <small>ft</small>';$('#time-stat').textContent=formatRidingTime(period.duration);$('#time-breakdown').textContent=ridingTimeBreakdown(filtered).text;$('#rides-stat').textContent=fmt(period.count);$('#distance-change').textContent=changeText(period.distance,previous.distance,'distance',range)+(filtered.some(r=>r.distance_m==null)?' · '+filtered.filter(r=>r.distance_m==null).length+' rides without distance':'');$('#elevation-change').textContent=changeText(period.elevation,previous.elevation,'climbing',range);$('#time-change').textContent=changeText(period.duration,previous.duration,'riding time',range);$('#rides-change').textContent=period.count?period.count+' adventures in this period':'Your next adventure is waiting';const end=new Date(range.end);end.setDate(end.getDate()-1);$('#week-range').textContent=dateLabel(range.start)+' – '+dateLabel(end)+', '+end.getFullYear();const thisWeek=weekStats(data,monday(new Date())),pc=Math.round(miles(thisWeek.distance)/goal*100);$('#goal-percent').textContent=fmt(pc)+'%';$('#goal-distance').textContent=fmt(miles(thisWeek.distance),1);$('#goal-total').textContent=' / '+fmt(goal,2)+' mi';$('#ring-progress').style.strokeDashoffset=408.4*(1-Math.min(pc,100)/100);$('#goal-message').textContent=pc>=100?'You made it. Enjoy the momentum.':pc>0?fmt(Math.max(0,goal-miles(thisWeek.distance)),1)+' mi to your next milestone.':'A fresh week. A fresh start.';renderChart(data,range);renderTrainingChart($('#training-content'),data,range);renderRacePanel();renderRides($('#recent-rides'),filtered.slice(0,4),true);renderRides($('#all-rides-list'),data.filter(r=>r.name.toLowerCase().includes($('#ride-search').value.toLowerCase())));$('#load-more').hidden=!hasMore||demo;$('#duplicate-note').hidden=demo||loaded===rides.length;$('#duplicate-note').textContent=(loaded-rides.length)+' matching source copies counted once. Original recordings are retained. Manual rides and uncertain matches remain separate.';}
function renderChart(data,range){const buckets=chartBuckets(data,range).map(b=>({...b,value:miles(b.value*1000)})),grouping=range.grouping[0].toUpperCase()+range.grouping.slice(1),max=Math.max(10,Math.ceil(Math.max(...buckets.map(w=>w.value))/10)*10),height=178,spacing=590/buckets.length,width=Math.min(38,spacing*.65),labelStep=Math.max(1,Math.ceil(buckets.length/8));$('#chart-description').textContent='Distance · '+range.label.toLowerCase();$('#chart-grouping').textContent=grouping+' · mi';$('#chart-legend').innerHTML='<i></i> '+grouping+' distance';let svg='<svg viewBox="0 0 650 235" aria-hidden="true">';for(let i=0;i<5;i++){const y=15+i*height/4;svg+='<line x1="42" x2="639" y1="'+y+'" y2="'+y+'"/><text x="30" y="'+(y+4)+'" text-anchor="end">'+fmt(max*(1-i/4))+'</text>';}buckets.forEach((w,i)=>{const h=w.value/max*height,x=48+i*spacing+(spacing-width)/2;const label=range.grouping==='monthly'?w.date.toLocaleDateString(undefined,{month:'short'}):range.grouping==='daily'?w.date.toLocaleDateString(undefined,{weekday:'short'}):dateLabel(w.date);svg+='<rect class="bar '+(i===buckets.length-1?'current':'')+'" x="'+x+'" y="'+(193-h)+'" width="'+width+'" height="'+Math.max(1,h)+'" rx="4"><title>'+esc(dateLabel(w.date))+': '+fmt(w.value,1)+' mi</title></rect>';if(i%labelStep===0||i===buckets.length-1)svg+='<text x="'+(x+width/2)+'" y="219" text-anchor="middle">'+esc(label)+'</text>';});$('#weekly-chart').innerHTML=svg+'</svg>';$('#weekly-chart').setAttribute('aria-label',range.label+'. '+buckets.map(w=>dateLabel(w.date)+': '+fmt(w.value,1)+' miles').join('; '));}
function renderRides(target,data,periodOnly=false){if(!data.length){target.innerHTML=periodOnly?'<div class="empty-state"><h3>No rides in this period.</h3><p>Try a longer time range, or add your next ride.</p></div>':'<div class="empty-state"><h3>Your next adventure starts here.</h3><p>Add your first ride or import from Strava to see your progress.</p></div>';return;}target.innerHTML='<div class="scroll-table"><table class="ride-table"><thead><tr><th>RIDE</th><th>DISTANCE</th><th>ELEVATION</th><th>TIME</th><th>SOURCE</th></tr></thead><tbody>'+data.map(r=>'<tr><td><div class="ride-name"><span class="ride-symbol">↗</span><button class="ride-row-button" data-ride="'+esc(r.id)+'"><strong>'+esc(r.name)+'</strong><small>'+esc(new Date(r.started_at).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}))+(r.indoor?' · Indoor cycling':'')+'</small></button></div></td><td>'+(r.distance_m==null?'<span class="muted">Not recorded</span>':fmt(miles(r.distance_m),1)+' <small>mi</small>')+'</td><td>'+(r.indoor&&r.elevation_m===0?'—':fmt(feet(r.elevation_m))+' <small>ft</small>')+'</td><td>'+hours(r.duration_s)+'</td><td><span class="source '+(r.source==='strava'?'strava':'')+'">'+esc(r.source.replaceAll('_',' ').toUpperCase())+(r._copies?.length>1?' · '+r._copies.length+' copies':'')+'</span></td></tr>').join('')+'</tbody></table></div>';}
async function loadRides(){if(!user)return;const currentUser=user.id;let all=[];for(let offset=0;;offset+=500){const {data,error}=await client.from('rides').select('*').order('started_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);if(error)throw error;if(user?.id!==currentUser)return;all.push(...data);if(data.length<500)break;}rawRides=all;rides=groupCopies?uniqueRecordings(all):all;loaded=all.length;hasMore=false;await workoutsUI.load();if(user?.id!==currentUser)return;historyOwner=currentUser;historyProblem=false;googleHealthUI.refreshOverview();render();coach?.scheduleAdapt();}
async function loadUser(){whoopUI.reset();googleHealthUI.reset();historyOwner=null;historyProblem=false;workspaceUI.reset();demo=!user;rides=[];rawRides=[];races=[];raceHistory=false;selectedPayload=null;workoutsUI.reset();calendarSync.reset();zones.reset();coach.reset();planner.reset();render();if(!user){rides=[];goal=62.14;connection=null;wahooUI.reset();render();return;}const loadingOwner=user.id;notify('Loading your rides…');if(isDashboardView(view))loadOverviewConnections();try{await workspaceUI.load();const {data,error}=await client.from('rider_settings').select('weekly_goal_miles').maybeSingle();if(error)throw error;goal=data?.weekly_goal_miles||62.14;await loadRides();await loadRaces();await planner.load();await zones.load();await coach.load();notify('');if(view==='connections')await Promise.all([loadConnection(),calendarSync.load()]);}catch(e){if(user?.id!==loadingOwner)return;if(historyOwner!==loadingOwner){historyProblem=true;workoutsUI.render();googleHealthUI.refreshOverview();}notify(e.message,true);}workspaceUI.offerTour();}
async function api(path,method='GET'){const {data}=await client.auth.getSession();const r=await fetch('/api/strava/'+path,{method,headers:{Authorization:'Bearer '+data.session?.access_token}});const out=await r.json();if(!r.ok)throw Error(out.error||'Connection request failed.');return out;}
function loadOverviewConnections(){whoopUI.load({overview:true});googleHealthUI.load();}
async function loadConnection(){whoopUI.load();googleHealthUI.load();wahooUI.load();try{connection=await api('status');$('#strava-status').textContent=connection.connected?'Connected to Strava':connection.configured?'Ready to connect':'Setup required';$('#strava-permissions').textContent=connection.connected?(connection.activityAccess==='all'?'Activity access: includes private activities.':connection.activityAccess==='limited'?'Activity access: Everyone and Followers activities only. Private activities and privacy-zone data are excluded.':'Activity access is missing. Reconnect Strava to import rides.'):'Private-activity access is optional. Keep the basic activity permission checked to import your rides.';$('#connect-strava').hidden=connection.connected;$('#sync-strava').hidden=!connection.connected;$('#disconnect-strava').hidden=!connection.connected;$('#strava-message').textContent=connection.connected?(connection.lastSynced?'Last imported '+new Date(connection.lastSynced).toLocaleString():'Ready for your first import.'):connection.configured?'':'Strava connection is being configured. You can still upload files or log rides.';}catch(e){$('#strava-message').textContent=e.message;}}
async function stravaConnect(){if(!needUser()||openProviderSetup())return;try{const {url}=await api('start','POST');location.assign(url);}catch(e){notify(e.message,true);showView('connections');}}
async function saveRides(items){
 if(!user)throw Error('Sign in before importing rides.');
 const owner=user.id,validated=items.map(item=>{const {_details,...r}=validateRide(item);return {...r,user_id:owner};});
 // Collapse identical files within this batch before issuing an upsert.
 const unique=[...new Map(validated.map(r=>[r.source+':'+r.source_id,r])).values()];
 let inserted=0;
 for(let offset=0;offset<unique.length;offset+=100){
  if(user?.id!==owner)throw Error('Your account changed. Please import again.');
  const {data,error}=await client.from('rides').upsert(unique.slice(offset,offset+100),{onConflict:'user_id,source,source_id',ignoreDuplicates:true}).select('id,source,source_id');
  if(error)throw Error('Could not finish the import. Saved rides are safe to retry. '+error.message);
  inserted+=data?.length||0;
 }
 // Reimports can enrich older file summaries with newly recognized indoor metadata.
 for(const item of unique.filter(r=>r.indoor)){
  if(user?.id!==owner)throw Error('Your account changed. Please import again.');
  const result=await client.from('rides').update({indoor:true,distance_m:item.distance_m,duration_s:item.duration_s}).eq('user_id',owner).eq('source',item.source).eq('source_id',item.source_id);
  if(result.error)throw result.error;
 }
 for(const item of items){
  if(!item._details)continue;
  if(user?.id!==owner)throw Error('Your account changed. Please import again.');
  const existing=await client.from('rides').select('id').eq('user_id',owner).eq('source',item.source).eq('source_id',item.source_id).maybeSingle();
  if(existing.error)throw existing.error;
  if(existing.data){const saved=await client.from('ride_details').upsert({ride_id:existing.data.id,payload:item._details,updated_at:new Date().toISOString()});if(saved.error)throw Error('Ride summaries were saved, but recordings could not finish. Reimport these files to retry. '+saved.error.message);}
 }
 await loadRides();
 const message=inserted+' new source recordings saved. '+(unique.length-inserted)+' already imported. Matching rides from different sources count once.';
 notify(message);return message;
}
let activeTasks=0;async function busy(button,fn){button.disabled=true;document.documentElement.dataset.appBusy='true';activeTasks++;try{await fn();}finally{button.disabled=false;activeTasks--;document.documentElement.dataset.appBusy=String(activeTasks>0);}}
$('#group-copies').onchange=e=>{groupCopies=e.target.checked;rides=groupCopies?uniqueRecordings(rawRides):rawRides;render();coach?.scheduleAdapt();};
$$('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());$$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
$$('[data-range]').forEach(button=>button.onclick=()=>{rangeKey=button.dataset.range;workoutsUI.setPeriod(rangeKey);render();});
$('#open-workout-history').onclick=()=>revealSection('#workouts-panel');
$$('.nav').forEach(b=>b.onclick=()=>showView(b.dataset.view));$('#all-rides').onclick=()=>showView('rides');$('#ride-search').oninput=render;$('#get-started').onclick=()=>authOpen('signup');$('#continue-without-strava').onclick=()=>user?uploadOpen():authOpen('signup');$('#account-button').onclick=()=>user?showView('connections'):authOpen();$('#mobile-account').onclick=()=>{$('#mobile-more-dialog').close();$('#account-button').click();};$('#auth-button').onclick=async()=>{if(!user){authOpen();return;}const {error}=await client.auth.signOut();if(error)notify(error.message,true);};$('#auth-toggle').onclick=()=>{mode=mode==='signup'?'signin':'signup';renderAuth();};$('#forgot-password').onclick=()=>{mode='recover';renderAuth();};
$('#auth-form').onsubmit=async e=>{e.preventDefault();const form=new FormData(e.target),email=form.get('email'),password=form.get('password');await busy($('#auth-submit'),async()=>{try{let result;if(mode==='reset')result=await client.auth.updateUser({password});else if(mode==='recover')result=await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/'});else if(mode==='signup')result=await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin+'/'}});else result=await client.auth.signInWithPassword({email,password});if(result.error)throw result.error;if(mode==='recover'){$('#auth-message').textContent='Check your email for a reset link.';}else if(mode==='signup'&&!result.data.session){$('#auth-message').textContent='Check your email to confirm your account, then sign in.';}else{$('#auth-dialog').close();e.target.reset();notify(mode==='reset'?'Password updated.':'Welcome. Your next ride awaits.');if(mode==='reset'){recoveryFlow=false;workspaceUI.offerTour();}}}catch(err){$('#auth-message').textContent=err.message;}});};
function indoorEntry(){const indoor=$('#ride-form [name=kind]').value==='indoor';$('#indoor-entry-hint').hidden=!indoor;for(const key of ['distance','elevation']){$('#ride-form [name='+key+']').required=!indoor;}$('#ride-distance-label').textContent='Distance (miles'+(indoor?', optional':'')+')';$('#ride-elevation-label').textContent='Elevation gain (feet'+(indoor?', optional':'')+')';}
$('#ride-form [name=kind]').onchange=indoorEntry;
['#upload-button','#connections-upload'].forEach(s=>$(s).onclick=uploadOpen);$('#ride-form').onsubmit=async e=>{e.preventDefault();await busy(e.target.querySelector('button'),async()=>{try{const f=new FormData(e.target);await saveRides([manualRide({...Object.fromEntries(f),started_at:new Date(f.get('date')).toISOString(),source_id:crypto.randomUUID()})]);$('#upload-dialog').close();}catch(err){$('#ride-message').textContent=err.message;}});};
$('#ride-file').onchange=async e=>{
 const files=Array.from(e.target.files),owner=user?.id;if(!files.length)return;
 const button=$('#ride-form button');e.target.disabled=true;
 await busy(button,async()=>{try{
  const {items,failures}=await readRideFiles(files,(index,total,name)=>{$('#file-message').textContent='Reading '+index+' of '+total+': '+name;});
  if(!owner||user?.id!==owner)throw Error('Your account changed. Choose these files again to import.');
  let message=items.length?await saveRides(items):'No rides were imported.';
  if(failures.length)message+=' '+failures.length+' files need attention: '+failures.map(f=>f.name+': '+f.message).join(' · ');
  $('#file-message').textContent=message;
 }catch(err){$('#file-message').textContent=err.message;}finally{e.target.value='';e.target.disabled=false;}});
};
// The signed-in companion requests an explicit, foreground import; no token leaves this web view.
window.addEventListener('ridevector-health-import',async event=>{
 if(!window.webkit?.messageHandlers?.ridevectorHealth)return;
 try{
  if(!user)throw Error('Sign in to TrainingVector before importing Apple Health.');
  if(event.detail?.owner!==user.id)throw Error('Your account changed. Import Apple Health again.');
  const items=event.detail.items;
  if(!Array.isArray(items)||items.length>2000)throw Error('Import up to 2,000 Apple Health rides at a time.');
  const allowed=['name','started_at','distance_m','elevation_m','duration_s','source_id','_details'];
  const clean=items.map(item=>({...Object.fromEntries(allowed.filter(k=>k in item).map(k=>[k,item[k]])),source:'apple_health'}));
  if(clean.some(item=>typeof item.source_id!=='string'||!/^[0-9a-f-]{36}$/i.test(item.source_id)))throw Error('Apple Health recording identity is missing.');
  const message=await saveRides(clean);window.webkit.messageHandlers.ridevectorHealth.postMessage({ok:true,message});
 }catch(error){window.webkit.messageHandlers.ridevectorHealth.postMessage({ok:false,message:error.message});}
});
$('#edit-goal').onclick=()=>{if(!needUser())return;$('#goal-form [name=goal]').value=goal;$('#goal-error').textContent='';$('#goal-dialog').showModal();};$('#goal-form').onsubmit=async e=>{e.preventDefault();try{const next=Number(new FormData(e.target).get('goal'));const {error}=await client.from('rider_settings').upsert({user_id:user.id,weekly_goal_miles:next});if(error)throw error;goal=next;render();$('#goal-dialog').close();}catch(err){$('#goal-error').textContent=err.message;}};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-ride]');if(!b)return;selected=(demo?demoRides:rides).find(r=>r.id===b.dataset.ride);if(!selected)return;const activeRide=selected;selectedPayload=null;cleanupRideMap();$('#ride-detail').innerHTML='<div class="eyebrow">'+esc(activeRide.source)+' RIDE</div><h2>'+esc(activeRide.name)+'</h2><p>Loading your ride recordings…</p>';$('#delete-ride').hidden=demo;$('#delete-ride').textContent=activeRide._copies?.length>1?'Remove this source copy':'Remove ride';$('#detail-dialog').showModal();try{let payload;if(demo)payload={summary:{elapsed_s:activeRide.duration_s+300,moving_s:activeRide.duration_s},streams:{},source:'demo'};else if(activeRide.source==='strava')payload=await api('detail?ride='+encodeURIComponent(activeRide.id));else{const {data,error}=await client.from('ride_details').select('payload').eq('ride_id',activeRide.id).maybeSingle();if(error)throw error;payload=data?.payload||{summary:{elapsed_s:activeRide.duration_s,moving_s:null},streams:{},source:activeRide.source};}if(selected?.id!==activeRide.id||!$('#detail-dialog').open)return;selectedPayload=payload;coach.recordPayload(activeRide.id,payload);renderRideDetails($('#ride-detail'),activeRide,payload,zones.getSettings());}catch(err){if(selected?.id===activeRide.id)renderRideDetails($('#ride-detail'),activeRide,{summary:{elapsed_s:activeRide.source==='strava'?null:activeRide.duration_s,moving_s:activeRide.source==='strava'?activeRide.duration_s:null},streams:{},error:err.message},zones.getSettings());}});$('#detail-dialog').addEventListener('close',cleanupRideMap);
$('#delete-ride').onclick=async()=>{await busy($('#delete-ride'),async()=>{try{const {error}=await client.from('rides').delete().eq('id',selected.id);if(error)throw error;$('#detail-dialog').close();await loadRides();notify(selected._copies?.length>1?'Source copy removed. Other copies of this ride are still available.':'Ride removed.');}catch(err){notify(err.message,true);}});};
$('#load-more').onclick=async()=>{try{await busy($('#load-more'),()=>loadRides(true));}catch(e){notify(e.message,true);}};$('#quick-strava').onclick=summitRideHost?()=>showView('connections'):stravaConnect;$('#connect-strava').onclick=stravaConnect;$('#sync-strava').onclick=async()=>{await busy($('#sync-strava'),async()=>{try{const out=await api('sync','POST');notify(out.imported+' rides and '+(out.workoutsImported||0)+' other workouts imported since '+dateLabel(out.since)+', '+new Date(out.since).getFullYear()+'.'+(out.truncated?' Import reached the 500-activity limit. Older rides can be uploaded as files.':''));await loadRides();await loadConnection();}catch(e){notify(e.message,true);}});};$('#disconnect-strava').onclick=async()=>{if(!confirm('Disconnect Strava and remove its imported rides and workouts? Uploaded and manual rides will stay.'))return;await busy($('#disconnect-strava'),async()=>{try{await api('disconnect','POST');await loadConnection();await loadRides();notify('Strava disconnected and imported rides and workouts removed.');}catch(e){notify(e.message,true);}});};

function renderRacePanel(){planner.render();for(const target of ['#race-list','#race-tab-list'])renderRaces($(target),races,demo?[]:rides,{history:raceHistory});for(const id of ['#race-history','#race-history-tab']){$(id).textContent=raceHistory?'Show upcoming':'Past & archived';$(id).setAttribute('aria-pressed',String(raceHistory));}}
function raceStatus(text){for(const id of ['#race-status','#race-status-tab'])$(id).textContent=text;}
async function loadRaces(){if(!user)return;const owner=user.id;try{let all=[];for(let offset=0;;offset+=500){const {data,error}=await client.from('races').select('*').order('race_date').order('id').range(offset,offset+499);if(error)throw error;if(user?.id!==owner)return;all.push(...data);if(data.length<500)break;}races=all;raceStatus('');renderRacePanel();}catch(e){if(user?.id===owner)raceStatus('Could not load races: '+e.message);}}
function raceOpen(race=null){if(!needUser())return;editingRace=race?.id||null;const form=$('#race-form');form.reset();$('#race-dialog-title').textContent=race?'Edit your race':'Your next start line';$('#race-message').textContent='';form.elements.namedItem('race_end_date').min='2000-01-01';if(race){form.elements.namedItem('race_end_date').value=race.race_end_date||'';form.elements.namedItem('race_end_date').min=race.race_date;for(const key of ['name','race_date','race_type','goal','notes'])form.elements.namedItem(key).value=race[key];form.elements.namedItem('distance').value=race.distance_m==null?'':miles(race.distance_m).toFixed(2);form.elements.namedItem('elevation').value=race.elevation_m==null?'':Math.round(feet(race.elevation_m));}$('#race-dialog').showModal();}
$('#race-form [name=race_date]').onchange=e=>{$('#race-form [name=race_end_date]').min=e.target.value||'2000-01-01';};
['#add-race','#add-race-tab'].forEach(id=>$(id).onclick=()=>raceOpen());['#race-history','#race-history-tab'].forEach(id=>$(id).onclick=()=>{raceHistory=!raceHistory;renderRacePanel();});
$('#race-form').onsubmit=async e=>{e.preventDefault();if(!user)return;const owner=user.id,id=editingRace;await busy($('#save-race'),async()=>{try{const f=new FormData(e.target),distance=f.get('distance'),elevation=f.get('elevation');const entry=validateRace({name:f.get('name'),race_date:f.get('race_date'),race_end_date:f.get('race_end_date'),race_type:f.get('race_type'),goal:f.get('goal'),notes:f.get('notes'),distance_m:distance===''?null:metersFromMiles(distance),elevation_m:elevation===''?null:metersFromFeet(elevation)});const result=id?await client.from('races').update(entry).eq('id',id).eq('user_id',owner).select('id').single():await client.from('races').insert({...entry,user_id:owner}).select('id').single();if(result.error)throw result.error;if(user?.id!==owner)return;$('#race-dialog').close();await loadRaces();notify(id?'Race updated.':'Race saved. Your preparation tips are ready.');}catch(err){if(user?.id===owner)$('#race-message').textContent=err.message;}});};
document.addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-race]'),archive=e.target.closest('[data-archive-race]');if(edit){raceOpen(races.find(r=>r.id===edit.dataset.editRace));return;}if(!archive||!user)return;const race=races.find(r=>r.id===archive.dataset.archiveRace),owner=user.id;if(!race)return;await busy(archive,async()=>{try{const {error}=await client.from('races').update({archived:!race.archived}).eq('id',race.id).eq('user_id',owner).select('id').single();if(error)throw error;if(user?.id!==owner)return;await loadRaces();notify(race.archived?'Race restored.':'Race archived. You can restore it from Past & archived.');}catch(err){if(user?.id===owner)raceStatus(err.message);}});});

render();
try{if(!window.supabase)throw Error('Could not load the sign-in client. Please reload.');client=createRideVectorAuthClient();const {data,error}=await client.auth.getSession();if(error)throw error;user=data.session?.user||null;await loadUser();client.auth.onAuthStateChange((event,session)=>{const changed=user?.id!==session?.user?.id;user=session?.user||null;if(event==='PASSWORD_RECOVERY'){recoveryFlow=true;workspaceUI.pauseTour();setTimeout(()=>authOpen('reset'),0);}if(changed){whoopUI.reset();googleHealthUI.reset();workspaceUI.reset();rides=[];races=[];editingRace=null;selectedPayload=null;workoutsUI.reset();calendarSync.reset();zones.reset();coach.reset();planner.reset();$('#detail-dialog').close();$('#race-dialog').close();renderRacePanel();setTimeout(loadUser,0);}});const params=new URLSearchParams(location.search);if(!params.has('strava')&&!params.has('wahoo')&&!params.has('googlecalendar')&&['overview','rides','runs','activities','coach','training','run','races','connections'].includes(requestedView))showView(requestedView);
if(params.has('whoop')){
 const result=params.get('whoop');
 showView('connections');
 notify(whoopResultMessage(result),!['connected','denied'].includes(result));
 params.delete('whoop');
 history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+'#connections');
}
if(params.has('googlecalendar')){
 const result=params.get('googlecalendar');
 const messages={
  connected:'Google Calendar connected. Choose Sync now under Google Calendar.',
  account_confirmed:'Google account confirmed.',
  denied:'Google Calendar permission was declined. You can try again in Connections.',
  different_account:'Choose the Google account that manages your existing TrainingVector calendar, then try again.',
  account_unavailable:'Google did not share a verified email. Try Confirm Google account again and allow email access.'
 };
 showView('connections');
 notify(Object.hasOwn(messages,result)?messages[result]:'Google Calendar could not connect. Please start sign-in again from Connections.',!['connected','account_confirmed','denied'].includes(result));
 history.replaceState(null,'',location.pathname+'#connections');
}
if(params.has('googlehealth')){
 const result=params.get('googlehealth');
 showView('connections');
 notify(googleHealthResultMessage(result),!['connected','denied'].includes(result));
 params.delete('googlehealth');
 history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+'#connections');
}
if(params.has('strava')){const result=params.get('strava');showView('connections');notify(stravaResultMessage(result),!['connected','connected_limited','denied'].includes(result));history.replaceState(null,'','/#connections');}if(params.has('wahoo')){const result=params.get('wahoo');showView('connections');notify(wahooResultMessage(result),!['connected','denied'].includes(result));history.replaceState(null,'','/#connections');}}catch(e){notify(e.message,true);}


if(new URLSearchParams(location.search).get('shared-sign-in')==='account')authOpen('signup');
