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
 let generation=0;
 function state(configured,connected){
  $('connect').hidden=!configured||connected;
  $('refresh').hidden=!connected;
  $('disconnect').hidden=!connected;
  $('status').textContent=connected?'Connected':configured?'Ready to connect':'Coming Soon';
 }
 function reset(){
  generation++;
  state(false,false);
  $('message').textContent='';
  $('data').replaceChildren();
  $('data').hidden=true;
 }
 async function request(action,method,owner){
  const session=await getClient().auth.getSession();
  if(getUser()?.id!==owner||!session.data.session?.access_token)throw Error('Sign in again to manage WHOOP.');
  const response=await fetch('/api/whoop/'+action,{method,cache:'no-store',headers:{Authorization:'Bearer '+session.data.session.access_token}});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'WHOOP is unavailable. Try again later.');
  return data;
 }
 async function load(){
  const owner=getUser()?.id,revision=++generation;
  if(!owner){reset();return;}
  try{
   const {configured,connected}=await request('status','GET',owner);
   if(revision!==generation||getUser()?.id!==owner)return;
   state(configured,connected);
   if(!connected){$('data').replaceChildren();$('data').hidden=true;}
   $('message').textContent=configured?'':'WHOOP developer setup is pending for this app.';
  }catch(error){if(revision===generation&&getUser()?.id===owner)$('message').textContent=error.message;}
 }
 function render(data){
  const content=$('data');
  content.replaceChildren();
  const add=(parent,tag,text)=>{
   const node=document.createElement(tag);
   node.textContent=text;
   parent.append(node);
   return node;
  };
  const unavailable=new Set(data.unavailable);
  const {recovery,sleep,activities}=data;
  add(content,'h3','Recovery');
  add(content,'p',unavailable.has('recovery')?'Unavailable right now.':recovery?
   number(recovery.score,'%')+' recovery · '+number(recovery.hrv,' ms')+' HRV · '+number(recovery.restingHr,' bpm')+' resting HR'+(recovery.updated?' · Updated '+date(recovery.updated):''):'No recovery recorded in the last seven days.');
  add(content,'h3','Sleep');
  add(content,'p',unavailable.has('sleep')?'Unavailable right now.':sleep?
   (sleep.duration==null?'Duration pending':elapsed(sleep.duration))+' asleep · '+number(sleep.score,'%')+' performance · Ended '+date(sleep.end):'No main sleep recorded in the last seven days.');
  add(content,'h3','Recent WHOOP workouts');
  if(unavailable.has('workouts'))add(content,'p','Unavailable right now.');
  else if(!activities.length)add(content,'p','No workouts recorded in the last seven days.');
  else{
   const list=add(content,'ul','');
   for(const activity of activities){
    const metrics=[date(activity.start),elapsed(Date.parse(activity.end)-Date.parse(activity.start)),
     activity.strain==null?'':number(activity.strain,' strain'),activity.averageHr==null?'':number(activity.averageHr,' bpm average HR')].filter(Boolean);
    add(list,'li',activity.sport.replaceAll('_',' ')+' · '+metrics.join(' · '));
   }
   if(activities.length===25)add(content,'p','Showing up to 25 recent workouts.');
  }
  content.hidden=false;
 }
 function on(action,button,perform){
  button.onclick=async()=>{
   if(!needUser())return;
   if(action==='disconnect'&&!window.confirm('Disconnect this app from WHOOP?'))return;
   const owner=getUser().id;
   await busy(button,async()=>{
    try{
     const data=await request(action,'POST',owner);
     if(getUser()?.id===owner)perform(data);
    }catch(error){if(getUser()?.id===owner)$('message').textContent=error.message;}
   });
  };
 }
 on('start',$('connect'),data=>location.assign(data.url));
 on('snapshot',$('refresh'),data=>{render(data);$('message').textContent='WHOOP data loaded.';});
 on('disconnect',$('disconnect'),()=>{reset();state(true,false);$('message').textContent='WHOOP disconnected.';});
 return {load,reset};
}

export const whoopResultMessage=result=>({
 connected:'WHOOP connected. Choose Load WHOOP data in Connections.',
 denied:'WHOOP permission was declined.',
 expired:'The WHOOP sign-in link expired. Start again from Connections.',
})[result]||'WHOOP could not connect. Start again from Connections.';
