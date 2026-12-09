import {workoutNameButton,workoutDetailHTML,mountWorkoutRecordings} from './workout-details.js';
import {cleanupRideMap,routeCoordinates} from './details.js';
import {seriesPoints} from './telemetry.js';
import {sports,validateWorkout,trainingHistory,trainingScope,dashboardAvailability} from './workouts.js';
import {trainingDashboardMarkup} from './training-dashboard.js';
import {readRideFiles} from './imports.js';
import {miles} from './units.js';
import {formatRidingTime} from './riding-time.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=sport=>sport==='cycling'?'Cycling':sports[sport];
export function createWorkouts({getClient,getUser,getRides,getHistoryStatus,needUser,notify,saveRides,openRide,onChange=()=>{}}){
  const panel=document.getElementById('workouts-panel');
  let mode='overview',period='week';
  const isRun=()=>mode==='run'||mode==='runs';
  const isJournal=()=>mode==='runs'||mode==='activities';
  let workouts=[],owner=null,message='',selectedWorkout=null,recording={},recordingStatus='',detailRevision=0;
  const detail=document.getElementById('workout-detail'),dialog=document.getElementById('workout-detail-dialog');
  function refreshDetail(){
    if(!dialog.open)return;
    const selected=trainingHistory([],workouts).find(w=>w.id===selectedWorkout);
    if(!getUser()||!selected){dialog.close();return;}
    cleanupRideMap();
    detail.innerHTML=workoutDetailHTML(selected,recording,recordingStatus);
    mountWorkoutRecordings(detail,recording);
  }
  async function loadRecording(workout,account){
    if(workout.source==='fit'){
      const {data,error}=await getClient().from('training_workouts').select('detail_payload').eq('id',workout.id).eq('user_id',account).maybeSingle();
      if(error)throw error;
      return data?.detail_payload;
    }
    const session=await getClient().auth.getSession();
    const token=session.data.session?.access_token;
    if(!token||getUser()?.id!==account)return null;
    const response=await fetch('/api/'+workout.source+'/detail?workout='+encodeURIComponent(workout.id),{headers:{Authorization:'Bearer '+token}});
    const payload=await response.json();
    if(!response.ok)throw Error(payload.error||'Detailed recordings could not be loaded.');
    return payload;
  }
  async function openDetails(selected,account){
    const revision=++detailRevision,copies=(selected._copies||[selected]).filter(w=>['fit','strava','wahoo'].includes(w.source));
    selectedWorkout=selected.id;recording={};recordingStatus=copies.length?'Loading the detailed recording…':'';
    detail.innerHTML=workoutDetailHTML(selected,recording,recordingStatus);
    dialog.showModal();
    let fallback=null,error='';
    const active=()=>dialog.open&&detailRevision===revision&&getUser()?.id===account;
    for(const copy of copies){
      try{
        const payload=await loadRecording(copy,account);
        if(!active())return;
        if(!payload)continue;
        fallback??=payload;
        const hasSeries=Object.keys(payload.streams||{}).some(key=>key!=='time'&&seriesPoints(payload.streams,key).length>1);
        if(hasSeries||routeCoordinates(payload).length>1){fallback=payload;break;}
      }catch(e){if(!active())return;error=e.message;}
    }
    if(!active())return;
    recording=fallback||{};recordingStatus=fallback?'':error;
    refreshDetail();
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-workout]'),account=getUser()?.id;
    if(!button||!account)return;
    const selected=trainingHistory([],workouts).find(w=>w.id===button.dataset.workout);
    if(selected)openDetails(selected,account);
  });
  dialog.addEventListener('close',()=>{if(!dialog.open){detailRevision++;cleanupRideMap();selectedWorkout=null;detail.innerHTML='';}});
  const sportOptions=Object.entries(sports).map(([key,value])=>`<option value="${key}">${esc(value)}</option>`).join('');
  panel.innerHTML=`<div class="card-head"><div><h2 id="workout-heading">Activity history</h2><p id="workout-description">Your rides, runs, and other recorded workouts.</p></div><input id="workout-search" class="search" type="search" aria-label="Search workouts" placeholder="Search workouts…" hidden><button type="button" class="secondary" id="workout-add-ride">Add a ride</button></div>
    <div class="planner-controls"><label id="workout-sport-label">Sport <select id="workout-sport"><option value="">All sports</option><option value="cycling">Cycling</option>${sportOptions}</select></label><label id="workout-all-label"><input id="workout-all" type="checkbox"> All workout history</label></div>
    <p id="workout-status" role="status" aria-live="polite"></p><div id="workout-list"></div>
    <details id="workout-log"><summary id="workout-log-label">Log workout</summary><form id="workout-form" class="workout-form"><label>Name<input name="name" required maxlength="160"></label><label>Sport<select name="sport">${Object.entries(sports).map(([key,value])=>`<option value="${key}">${value}</option>`).join('')}</select></label><label>Start time<input type="datetime-local" name="started_at" required></label><label>Duration (minutes)<input type="number" name="minutes" min="0.02" max="10080" step="any" required></label><label>Distance (km, optional)<input type="number" name="distance" min="0" max="10000" step="any"></label><label>Average heart rate (bpm, optional)<input type="number" name="heart_rate" min="0" max="300" step="any"></label><label>Calories (kcal, optional)<input type="number" name="calories" min="0" max="100000" step="any"></label><button class="primary">Save workout</button></form></details>
    <label class="workout-upload">Import FIT files (up to 20)<input id="workout-files" type="file" accept=".fit" multiple></label><p class="muted">Open a workout to see available routes and sensor charts. Reimport a FIT file to add details to an older import. Cycling recordings also appear in Ride.</p>`;
  const $=id=>panel.querySelector('#'+id);
  const dashboard=document.getElementById('training-dashboard');
  function render(){
    const running=isRun(),journal=isJournal();
    const all=trainingHistory(getRides(),workouts);
    const sport=running?'':$('workout-sport').value;
    const scope=trainingScope(all,{mode:running?'run':'activity',period,all:journal||$('workout-all').checked,sport});
    const query=journal?$('workout-search').value.trim().toLowerCase():'';
    const rows=query?scope.rows.filter(row=>(row.name||'').toLowerCase().includes(query)):scope.rows;
    const problem=getHistoryStatus()||message;
    const status=problem||(!getUser()?'Sign in to save and import your training.':'');
    $('workout-status').textContent=status;
    const availability=!getUser()?'signed-out':dashboardAvailability(problem);
    dashboard.hidden=journal||mode==='overview'||availability==='signed-out';
    if(dashboard.hidden)dashboard.replaceChildren();
    else if(availability==='ready')dashboard.innerHTML=trainingDashboardMarkup(scope,{mode:running?'run':'activity'});
    else if(dashboard.textContent!==status)dashboard.innerHTML='<p class="muted">'+esc(status)+'</p>';
    if(getUser()&&problem){$('workout-list').replaceChildren();return;}
    $('workout-list').innerHTML=rows.length?`<div class="scroll-table"><table class="ride-table"><thead><tr><th>WORKOUT</th><th>TIME</th><th>DISTANCE</th><th>HEART RATE</th><th>CALORIES</th><th>SOURCE</th><th></th></tr></thead><tbody>${rows.map(w=>`<tr><td>${workoutNameButton(w)}<small class="workout-meta">${esc(label(w.sport))} · ${esc(new Date(w.started_at).toLocaleString())}</small></td><td>${esc(formatRidingTime(w.duration_s))}</td><td>${w.distance_m==null?'—':esc(miles(w.distance_m).toLocaleString(undefined,{maximumFractionDigits:2}))+' mi'}</td><td>${w.average_hr==null?'—':esc(w.average_hr)+' bpm'}</td><td>${w.calories==null?'—':esc(w.calories)+' kcal'}</td><td>${esc(w.source)}${w._copies?.length>1?' · '+w._copies.length+' copies':''}</td><td>${w.sport==='cycling'?`<button class="text-button" data-ride="${esc(w.id)}">Details</button>`:getUser()?`<button class="text-button" data-delete-workout="${esc(w.id)}">Remove source</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty-state">'+(query?'No workouts match your search.':'No workouts in this selection. Import recordings or log your next session.')+'</p>';
  }
  function reset(){dialog.close();selectedWorkout=null;detail.innerHTML='';workouts=[];owner=null;message='';$('workout-form').reset();$('workout-files').value='';$('workout-search').value='';render();onChange();}
  async function load(){const account=getUser()?.id;if(!account){reset();return;}owner=account;try{const all=[];for(let offset=0;;offset+=500){const {data,error}=await getClient().from('training_workouts').select('id,name,sport,started_at,duration_s,distance_m,average_hr,calories,source,source_id').order('started_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);if(error)throw error;if(getUser()?.id!==account||owner!==account)return;all.push(...data);if(data.length<500)break;}workouts=all;message='';}catch{if(getUser()?.id===account&&owner===account)message='Workout history could not load. Please try again later.';}if(getUser()?.id===account&&owner===account){render();refreshDetail();onChange();}}
  async function save(rows,{refresh=true}={}){const account=getUser()?.id;if(!account)throw Error('Sign in to save workouts.');const body=rows.map(({_sessionIndex,...w})=>({...validateWorkout(w),user_id:account}));for(let offset=0;offset<body.length;offset+=5){
      if(getUser()?.id!==account)throw Error('Your account changed. Please retry.');
      const {error}=await getClient().from('training_workouts').upsert(body.slice(offset,offset+5),{onConflict:'user_id,source,source_id',ignoreDuplicates:body[0].source!=='fit'});
      if(error)throw Error('Could not save workouts. Please try again later.');
    }if(getUser()?.id!==account)return;if(refresh){await load();notify(rows.length+' workouts saved or already imported.');}}
  function setMode(next){
    if(mode!==next)$('workout-search').value='';
    mode=next;
    const running=isRun(),journal=isJournal();
    $('workout-search').hidden=!journal;
    $('workout-search').placeholder=running?'Search runs…':'Search activities…';
    $('workout-search').setAttribute('aria-label',running?'Search runs':'Search activities');
    $('workout-all-label').hidden=journal;
    $('workout-heading').textContent=running?'Run history':'Activity history';
    $('workout-description').textContent=running?'Distance, time, and pace from your recorded runs.':'Your rides, runs, and other recorded workouts.';
    $('workout-add-ride').hidden=running;
    $('workout-sport-label').hidden=running;
    $('workout-log-label').textContent=running?'Log a run':'Log workout';
    if(running)$('workout-form').elements.sport.value='running';
    $('workout-form').elements.sport.closest('label').hidden=running;
    render();
  }
  $('workout-add-ride').onclick=openRide;
  $('workout-log').addEventListener('toggle',()=>{
    const start=$('workout-form').elements.started_at;
    if(!$('workout-log').open||start.value)return;
    const now=new Date();
    start.value=new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
  });
  $('workout-search').oninput=render;
  $('workout-sport').onchange=render;
  $('workout-all').onchange=render;
  function setPeriod(next){
    period=next;
    $('workout-all').checked=false;
  }
  $('workout-form').onsubmit=async event=>{event.preventDefault();if(!needUser())return;const button=event.target.querySelector('button');button.disabled=true;try{const values=Object.fromEntries(new FormData(event.target)),optional=v=>v===''?null:Number(v);await save([{name:values.name,sport:values.sport,started_at:new Date(values.started_at).toISOString(),duration_s:Number(values.minutes)*60,distance_m:values.distance===''?null:Number(values.distance)*1000,average_hr:optional(values.heart_rate),calories:optional(values.calories),source:'manual',source_id:crypto.randomUUID()}]);event.target.reset();$('workout-log').open=false;}catch(e){notify(e.message,true);}finally{button.disabled=false;}};
  $('workout-files').onchange=async event=>{
    const input=event.target;
    if(!needUser()){input.value='';return;}
    const account=getUser().id;
    const files=Array.from(input.files);
    if(!files.length)return;
    input.disabled=true;
    try{
      if(files.length>20)throw Error('Choose up to 20 FIT files at a time.');
      const {items,workouts,failures}=await readRideFiles(files,undefined,{allSports:true});
      if(getUser()?.id!==account)throw Error('Your account changed. Please retry.');
      if(workouts.length)await save(workouts,{refresh:false});
      if(getUser()?.id!==account)return;
      if(items.length)await saveRides(items);
      else if(workouts.length)await load();
      if(getUser()?.id!==account)return;
      const count=items.length+workouts.length;
      const status=count?count+' FIT sessions saved or already imported.':'No FIT sessions were imported.';
      notify(status+(failures.length?' '+failures.map(file=>file.name+': '+file.message).join(' · '):''),Boolean(failures.length));
    }catch(error){
      if(getUser()?.id===account){
        await load();
        notify(error.message+' Previously saved files are safe to retry.',true);
      }
    }finally{input.disabled=false;input.value='';}
  };
  panel.addEventListener('click',async event=>{const button=event.target.closest('[data-delete-workout]');if(!button||!needUser()||!confirm('Remove this workout source copy? Other source recordings will stay.'))return;button.disabled=true;try{const {error}=await getClient().from('training_workouts').delete().eq('user_id',getUser().id).eq('id',button.dataset.deleteWorkout);if(error)throw error;await load();}catch(e){notify(e.message,true);button.disabled=false;}});
  return {render,load,reset,setMode,setPeriod,getWorkouts:()=>workouts,getStatus:()=>message};
}
