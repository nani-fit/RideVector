import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderGoogleHealthOverview,summarizeGoogleHealth} from '../public/google-health-overview.js';
import {createGoogleHealthUI} from '../public/google-health-ui.js';

test('Google Health charts combine rides and workouts within seven local days and preserve missing distance',()=>{
 const now=new Date(2026,11,3,14);
 const workout=(name,day,hour,duration,source='google_health',distance=null)=>({
  name,source,started_at:new Date(2026,11,day,hour).toISOString(),duration_s:duration,distance_m:distance,
 });
 const ride=workout('Ride',3,8,3600,'google_health',0);
 const run=workout('Run',-3,0,1800);
 const yoga=workout('Yoga',3,9,1800);
 const rides=[ride,workout('Strava',3,7,3600,'strava',5000)];
 const workouts=[run,yoga,workout('Too old',-4,23,1800),workout('Future',3,15,1800)];
 const result=summarizeGoogleHealth(rides,workouts,now);
 assert.deepEqual(result.recent.map(row=>row.name),['Yoga','Ride','Run']);
 assert.equal(result.activeDays,2);
 assert.equal(result.seconds,7200);
 assert.equal(result.cyclingShare,50);
 assert.equal(result.recordedDistance,0);
 assert.equal(summarizeGoogleHealth([], [run], now).recordedDistance,null);
});

test('Google Health Overview requires an invitation and connection, and clears on account change',async t=>{
 const nodes=new Map();
 const get=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:true,textContent:'',children:[],
   append(node){this.children.push(node);},
   replaceChildren(){this.children=[];this.textContent='';},
  });
  return nodes.get(id);
 };
 get('google-health-panel').querySelector=get;
 const originalDocument=globalThis.document;
 globalThis.document={getElementById:get,createElement:get};
 t.after(()=>{globalThis.document=originalDocument;});

 let user={id:'rider'},status={},finish,hold=false,historyReads=0;
 t.mock.method(globalThis,'fetch',async()=>{
  if(hold)return new Promise(resolve=>{finish=resolve;});
  return Response.json(status);
 });
 const ui=createGoogleHealthUI({
  getUser:()=>user,getClient:()=>({auth:{getSession:async()=>({data:{session:{user,access_token:'fixture'}}})}}),
  getHistory:()=>{historyReads++;return null;},
 });
 const overview=get('dashboard-google-health');
 for(const state of [{},{configured:true,invited:true},{configured:true,connected:true}]){
  status=state;
  await ui.load();
  assert.equal(overview.hidden,true);
 }
 assert.equal(historyReads,0);
 status={configured:true,connected:true,invited:true};
 await ui.load();
 assert.equal(overview.hidden,false);
 assert.equal(historyReads,1);
 hold=true;
 const pending=ui.load();
 await Promise.resolve();
 assert.ok(finish);
 user={id:'new-rider'};
 ui.reset();
 finish(Response.json(status));
 await pending;
 assert.equal(overview.hidden,true);
 assert.equal(get('google-health-overview-data').textContent,'');
 assert.equal(historyReads,1);
});

test('Google Health card renders both meters and labels average heart rate only when recorded',t=>{
 const node=tag=>({tag,textContent:'',children:[],attributes:{},style:{setProperty(){}},
  append(...children){this.children.push(...children);},
  replaceChildren(){this.children=[];},
  setAttribute(key,value){this.attributes[key]=value;},
 });
 const originalDocument=globalThis.document;
 globalThis.document={createElement:node};
 t.after(()=>{globalThis.document=originalDocument;});

 const container=node('div'),record={source:'google_health',started_at:new Date().toISOString(),duration_s:1200};
 renderGoogleHealthOverview(container,{
  rides:[{...record,name:'Ride',average_hr:143,distance_m:8000}],
  workouts:[{...record,name:'Yoga',sport:'yoga',average_hr:null}],
 });
 const [metrics,recent]=container.children;
 assert.deepEqual(metrics.children.map(group=>group.children[0].attributes['aria-label']),['Active days','Cycling time share']);
 const [ride,yoga]=recent.children.find(child=>child.tag==='ul').children;
 assert.match(ride.children[1].textContent,/143 bpm average HR/);
 assert.doesNotMatch(yoga.children[1].textContent,/bpm/);
});
