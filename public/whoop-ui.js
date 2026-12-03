const date=value=>value?new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'';
const number=(value,unit)=>value==null?'Pending':Math.round(value*10)/10+unit;
const elapsed=milliseconds=>{
 const minutes=Math.round(milliseconds/60000),hours=Math.floor(minutes/60);
 return hours?hours+' hr '+minutes%60+' min':minutes+' min';
};

export function createWhoopUI({getClient,getUser,needUser,busy}){
 const panel=document.getElementById('whoop-panel');
 panel.innerHTML='<div class="card-head"><div><h2>WHOOP</h2><p>View recent WHOOP workouts, recovery, and sleep.</p></div><span class="pill" id="whoop-status">Coming Soon</span></div><p>Load the last seven days on demand. This view reads WHOOP data live. WHOOP currently limits this connection to 10 members.</p><div class="connection-actions"><button class="secondary" id="whoop-connect" hidden>Connect WHOOP</button><button class="primary" id="whoop-refresh" hidden>Load WHOOP data</button><button class="secondary" id="whoop-disconnect" hidden>Disconnect WHOOP</button></div><p role="status" id="whoop-message"></p><div id="whoop-data" hidden></div>';
 const $=id=>panel.querySelector('#whoop-'+id);
 const overview=document.getElementById('dashboard-whoop');
 const overviewData=document.getElementById('whoop-overview-data');
 const overviewStatus=document.getElementById('whoop-overview-status');
 const overviewRefresh=document.getElementById('whoop-overview-refresh');
 let generation=0,statusPending=null,snapshotPending=null,overviewLoaded=false;
 const isCurrent=(owner,revision)=>generation===revision&&getUser()?.id===owner;
 function state(configured,connected){
  overview.hidden=!connected;
  $('connect').hidden=!configured||connected;
  $('refresh').hidden=!connected;
  $('disconnect').hidden=!connected;
  $('status').textContent=connected?'Connected':configured?'Ready to connect':'Coming Soon';
 }
 function reset(){
  generation++;
  statusPending=null;
  snapshotPending=null;
  overviewLoaded=false;
  overviewStatus.textContent='';
  overviewData.replaceChildren();
  overviewData.hidden=true;
  state(false,false);
  $('message').textContent='';
  $('data').replaceChildren();
  $('data').hidden=true;
 }
 async function request(action,method,owner){
  const session=await getClient().auth.getSession();
  if(getUser()?.id!==owner||session.data.session?.user?.id!==owner||!session.data.session?.access_token)throw Error('Sign in again to manage WHOOP.');
  const response=await fetch('/api/whoop/'+action,{method,cache:'no-store',headers:{Authorization:'Bearer '+session.data.session.access_token}});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'WHOOP is unavailable. Try again later.');
  return data;
 }
 function connectionStatus(owner){
  if(!statusPending){
   const pending=request('status','GET',owner).finally(()=>{if(statusPending===pending)statusPending=null;});
   statusPending=pending;
  }
  return statusPending;
 }
 function readSnapshot(owner){
  if(!snapshotPending){
   const pending=request('snapshot','POST',owner).finally(()=>{if(snapshotPending===pending)snapshotPending=null;});
   snapshotPending=pending;
  }
  return snapshotPending;
 }
 async function refreshOverview(owner){
  const revision=generation;
  overviewStatus.textContent='Loading WHOOP data…';
  try{
   const data=await readSnapshot(owner);
   if(!isCurrent(owner,revision))return;
   render(overviewData,data,{showRings:true});
   overviewLoaded=true;
   overviewStatus.textContent='WHOOP data updated.';
  }catch(error){
   if(isCurrent(owner,revision))overviewStatus.textContent=error.message;
  }
 }
 async function load({overview:showOverview=false}={}){
  const owner=getUser()?.id,revision=generation;
  if(!owner){reset();return;}
  try{
   const {configured,connected}=await connectionStatus(owner);
   if(!isCurrent(owner,revision))return;
   if(!connected)reset();
   state(configured,connected);
   $('message').textContent=configured?'':'WHOOP developer setup is pending for this app.';
   if(showOverview&&connected&&!overviewLoaded)await refreshOverview(owner);
  }catch(error){
   if(isCurrent(owner,revision)){reset();$('message').textContent=error.message;}
  }
 }
 function render(content,data,{showRings=false}={}){
  content.replaceChildren();
  const add=(parent,tag,text)=>{
   const node=document.createElement(tag);
   node.textContent=text;
   parent.append(node);
   return node;
  };
  const ring=(parent,{label,value,max=100,unit='%',color})=>{
   const chart=add(parent,'div','');
   chart.className='whoop-ring'+(color?' whoop-ring--'+color:'');
   const scored=Number.isFinite(value);
   const display=scored?number(value,unit):'—';
   if(scored){
    const position=Math.min(max,Math.max(0,value));
    chart.style.setProperty('--whoop-progress',position/max*100+'%');
    chart.setAttribute('role','meter');
    chart.setAttribute('aria-label',label);
    chart.setAttribute('aria-valuemin','0');
    chart.setAttribute('aria-valuemax',String(max));
    chart.setAttribute('aria-valuenow',String(position));
    chart.setAttribute('aria-valuetext',unit?display:display+' out of '+max);
   }
   const face=add(chart,'div','');
   face.className='whoop-ring-face';
   if(scored)face.setAttribute('aria-hidden','true');
   add(face,'strong',display);
   add(face,'span',scored?label:label+' pending');
  };
  const unavailable=new Set(data.unavailable);
  const {recovery,sleep,activities}=data;
  const recoverySection=add(content,'section','');
  add(recoverySection,'h3','Recovery');
  if(unavailable.has('recovery'))add(recoverySection,'p','Unavailable right now.');
  else if(!recovery)add(recoverySection,'p','No recovery recorded in the last seven days.');
  else{
   const details=number(recovery.hrv,' ms')+' HRV · '+number(recovery.restingHr,' bpm')+' resting HR';
   const updated=recovery.updated?'Updated '+date(recovery.updated):'';
   if(showRings){
    const color=recovery.score==null?null:recovery.score>=67?'green':recovery.score>=34?'yellow':'red';
    ring(recoverySection,{label:'Recovery score',value:recovery.score,color});
    add(recoverySection,'p',details);
    if(updated)add(recoverySection,'p',updated);
   }else add(recoverySection,'p',number(recovery.score,'%')+' recovery · '+details+(updated?' · '+updated:''));
  }
  const sleepSection=add(content,'section','');
  add(sleepSection,'h3','Sleep');
  if(unavailable.has('sleep'))add(sleepSection,'p','Unavailable right now.');
  else if(!sleep)add(sleepSection,'p','No main sleep recorded in the last seven days.');
  else{
   const duration=sleep.duration==null?'Duration pending':elapsed(sleep.duration)+' asleep';
   const ended='Ended '+date(sleep.end);
   if(showRings){
    ring(sleepSection,{label:'Sleep performance',value:sleep.score,color:'sleep'});
    add(sleepSection,'p',duration);
    add(sleepSection,'p',ended);
   }else add(sleepSection,'p',duration+' · '+number(sleep.score,'%')+' performance · '+ended);
  }
  const workoutSection=add(content,'section','');
  add(workoutSection,'h3','Recent WHOOP workouts');
  if(unavailable.has('workouts'))add(workoutSection,'p','Unavailable right now.');
  else if(!activities.length)add(workoutSection,'p','No workouts recorded in the last seven days.');
  else{
   const list=add(workoutSection,'ul','');
   if(showRings){list.className='whoop-workouts';list.setAttribute('role','list');}
   for(const activity of activities){
    const sport=activity.sport.replaceAll('_',' ');
    const metrics=[date(activity.start),elapsed(Date.parse(activity.end)-Date.parse(activity.start)),
     showRings||activity.strain==null?'':number(activity.strain,' strain'),
     activity.averageHr==null?'':number(activity.averageHr,' bpm average HR')].filter(Boolean);
    if(showRings){
     const row=add(list,'li','');
     const details=add(row,'div','');
     add(details,'strong',sport);
     add(details,'p',metrics.join(' · '));
     ring(row,{label:'Strain',value:activity.strain,max:21,unit:'',color:'strain'});
    }else add(list,'li',sport+' · '+metrics.join(' · '));
   }
   if(activities.length===25)add(workoutSection,'p','Showing up to 25 recent workouts.');
  }
  content.hidden=false;
 }
 function on(action,button,perform){
  button.onclick=async()=>{
   if(!needUser())return;
   if(action==='disconnect'&&!window.confirm('Disconnect this app from WHOOP?'))return;
   const owner=getUser().id,revision=generation;
   await busy(button,async()=>{
    try{
     const data=action==='snapshot'?await readSnapshot(owner):await request(action,'POST',owner);
     if(isCurrent(owner,revision))perform(data);
    }catch(error){if(isCurrent(owner,revision))$('message').textContent=error.message;}
   });
  };
 }
 on('start',$('connect'),data=>location.assign(data.url));
 on('snapshot',$('refresh'),data=>{render($('data'),data);$('message').textContent='WHOOP data loaded.';});
 on('disconnect',$('disconnect'),()=>{reset();state(true,false);$('message').textContent='WHOOP disconnected.';});
 overviewRefresh.onclick=()=>{const owner=getUser()?.id;if(owner&&!overview.hidden)return busy(overviewRefresh,()=>refreshOverview(owner));};
 return {load,reset};
}

export const whoopResultMessage=result=>({
 connected:'WHOOP connected. Choose Load WHOOP data in Connections.',
 denied:'WHOOP permission was declined.',
 expired:'The WHOOP sign-in link expired. Start again from Connections.',
})[result]||'WHOOP could not connect. Start again from Connections.';
