import {workoutNameButton,workoutDetailHTML,mountWorkoutRecordings} from './workout-details.js';
import {cleanupRideMap,routeCoordinates} from './details.js';
import {seriesPoints} from './telemetry.js';
import {sports,validateWorkout,trainingHistory} from './workouts.js';
import {parseFIT} from './fit.js';
import {formatRidingTime} from './riding-time.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=sport=>sport==='cycling'?'Cycling':sports[sport];
export function createWorkouts({getClient,getUser,getRides,needUser,notify,onChange=()=>{}}){
  const panel=document.getElementById('workouts-panel');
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
  panel.innerHTML=`<div class="card-head"><div><h2>All your training</h2><p>Rides, runs, strength, elliptical, and more.</p></div></div>
    <p>Connect Strava or Wahoo in Connections, import Garmin and other exported FIT recordings here, or log a workout. Direct Garmin sync is not available yet.</p>
    <div class="planner-controls"><label>Sport <select id="workout-sport"><option value="">All sports</option><option value="cycling">Cycling</option>${Object.entries(sports).map(([key,value])=>`<option value="${key}">${value}</option>`).join('')}</select></label><label>Period <select id="workout-period"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="all">All history</option></select></label></div>
    <p id="workout-status" role="status" aria-live="polite"></p><div id="workout-summary"></div><div id="workout-list"></div>
    <details><summary>Log a non-cycling workout</summary><form id="workout-form" class="workout-form"><label>Name<input name="name" required maxlength="160"></label><label>Sport<select name="sport">${Object.entries(sports).map(([key,value])=>`<option value="${key}">${value}</option>`).join('')}</select></label><label>Start time<input type="datetime-local" name="started_at" required></label><label>Duration (minutes)<input type="number" name="minutes" min="0.02" max="10080" step="any" required></label><label>Distance (km, optional)<input type="number" name="distance" min="0" max="10000" step="any"></label><label>Average heart rate (bpm, optional)<input type="number" name="heart_rate" min="0" max="300" step="any"></label><label>Calories (kcal, optional)<input type="number" name="calories" min="0" max="100000" step="any"></label><button class="primary">Save workout</button></form></details>
    <label class="workout-upload">Import non-cycling FIT files (up to 20)<input id="workout-files" type="file" accept=".fit" multiple></label><p class="muted">Open a workout to see available routes and sensor charts. Reimport a FIT file to add details to an older import. Cycling files use Add a ride.</p>`;
  const $=id=>panel.querySelector('#'+id);
  function render(){
    const now=new Date(),start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-Number($('workout-period').value)+1);const end=new Date(now);end.setHours(24,0,0,0);
    const rows=trainingHistory(getRides(),workouts).filter(w=>(!$('workout-sport').value||w.sport===$('workout-sport').value)&&($('workout-period').value==='all'||new Date(w.started_at)>=start&&new Date(w.started_at)<end));
    $('workout-status').textContent=message||(!getUser()?'Sign in to save and import your training.':'');
    $('workout-summary').textContent=`${rows.length} workouts · ${formatRidingTime(rows.reduce((n,w)=>n+Number(w.duration_s),0))} recorded time`;
    $('workout-list').innerHTML=rows.length?`<div class="scroll-table"><table class="ride-table"><thead><tr><th>WORKOUT</th><th>TIME</th><th>DISTANCE</th><th>HEART RATE</th><th>CALORIES</th><th>SOURCE</th><th></th></tr></thead><tbody>${rows.map(w=>`<tr><td>${workoutNameButton(w)}<small class="workout-meta">${esc(label(w.sport))} · ${esc(new Date(w.started_at).toLocaleString())}</small></td><td>${esc(formatRidingTime(w.duration_s))}</td><td>${w.distance_m==null?'—':esc((w.distance_m/1000).toLocaleString(undefined,{maximumFractionDigits:2}))+' km'}</td><td>${w.average_hr==null?'—':esc(w.average_hr)+' bpm'}</td><td>${w.calories==null?'—':esc(w.calories)+' kcal'}</td><td>${esc(w.source)}${w._copies?.length>1?' · '+w._copies.length+' copies':''}</td><td>${w.sport==='cycling'?`<button class="text-button" data-ride="${esc(w.id)}">Details</button>`:getUser()?`<button class="text-button" data-delete-workout="${esc(w.id)}">Remove source</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty-state">No workouts in this selection. Import recordings or log your next session.</p>';
  }
  function reset(){dialog.close();selectedWorkout=null;detail.innerHTML='';workouts=[];owner=null;message='';$('workout-form').reset();$('workout-files').value='';render();onChange();}
  async function load(){const account=getUser()?.id;if(!account){reset();return;}owner=account;try{const all=[];for(let offset=0;;offset+=500){const {data,error}=await getClient().from('training_workouts').select('id,name,sport,started_at,duration_s,distance_m,average_hr,calories,source,source_id').order('started_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);if(error)throw error;if(getUser()?.id!==account||owner!==account)return;all.push(...data);if(data.length<500)break;}workouts=all;message='';}catch{if(getUser()?.id===account&&owner===account)message='Workout history could not load. Please try again later.';}if(getUser()?.id===account&&owner===account){render();refreshDetail();onChange();}}
  async function save(rows){const account=getUser()?.id;if(!account)throw Error('Sign in to save workouts.');const body=rows.map(({_sessionIndex,...w})=>({...validateWorkout(w),user_id:account}));for(let offset=0;offset<body.length;offset+=5){
      if(getUser()?.id!==account)throw Error('Your account changed. Please retry.');
      const {error}=await getClient().from('training_workouts').upsert(body.slice(offset,offset+5),{onConflict:'user_id,source,source_id',ignoreDuplicates:body[0].source!=='fit'});
      if(error)throw Error('Could not save workouts. Please try again later.');
    }if(getUser()?.id!==account)return;await load();notify(rows.length+' workouts saved or already imported.');}
  $('workout-sport').onchange=render;$('workout-period').onchange=render;
  $('workout-form').onsubmit=async event=>{event.preventDefault();if(!needUser())return;const button=event.target.querySelector('button');button.disabled=true;try{const values=Object.fromEntries(new FormData(event.target)),optional=v=>v===''?null:Number(v);await save([{name:values.name,sport:values.sport,started_at:new Date(values.started_at).toISOString(),duration_s:Number(values.minutes)*60,distance_m:values.distance===''?null:Number(values.distance)*1000,average_hr:optional(values.heart_rate),calories:optional(values.calories),source:'manual',source_id:crypto.randomUUID()}]);event.target.reset();}catch(e){notify(e.message,true);}finally{button.disabled=false;}};
  $('workout-files').onchange=async event=>{if(!needUser()){event.target.value='';return;}const account=getUser().id,files=Array.from(event.target.files);event.target.disabled=true;try{if(files.length>20||files.reduce((n,f)=>n+f.size,0)>50*1024*1024)throw Error('Import up to 20 FIT files, totaling less than 50 MB.');for(const file of files){const buffer=await file.arrayBuffer(),rows=parseFIT(buffer,file.name,{training:true}),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('');if(getUser()?.id!==account)throw Error('Your account changed. Please retry.');await save(rows.map(w=>({...w,source_id:hash+':'+w._sessionIndex})));}notify('FIT training import finished.');}catch(e){notify(e.message+' Previously saved files are safe to retry.',true);}finally{event.target.disabled=false;event.target.value='';}};
  panel.addEventListener('click',async event=>{const button=event.target.closest('[data-delete-workout]');if(!button||!needUser()||!confirm('Remove this workout source copy? Other source recordings will stay.'))return;button.disabled=true;try{const {error}=await getClient().from('training_workouts').delete().eq('user_id',getUser().id).eq('id',button.dataset.deleteWorkout);if(error)throw error;await load();}catch(e){notify(e.message,true);button.disabled=false;}});
  return {render,load,reset,getWorkouts:()=>workouts,getStatus:()=>message};
}
