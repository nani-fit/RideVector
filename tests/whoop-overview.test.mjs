import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWhoopUI} from '../public/whoop-ui.js';

function fixture(t){
 const element=()=>({
  hidden:true,textContent:'',children:[],
  append(...children){this.children.push(...children);},
  replaceChildren(...children){this.children=children;},
 });
 const nodes=new Map();
 const get=id=>{
  if(!nodes.has(id))nodes.set(id,element());
  return nodes.get(id);
 };
 get('whoop-panel').querySelector=selector=>get(selector.slice(1));
 const oldDocument=globalThis.document;
 globalThis.document={getElementById:get,createElement:element};
 t.after(()=>{globalThis.document=oldDocument;});

 let user=null,connected=false,finishSnapshot;
 const calls=[];
 t.mock.method(globalThis,'fetch',async path=>{
  calls.push(path);
  if(path.endsWith('/status'))return Response.json({configured:true,connected});
  if(path.endsWith('/snapshot'))return new Promise(resolve=>{finishSnapshot=resolve;});
  throw Error('Unexpected WHOOP request: '+path);
 });
 const ui=createWhoopUI({getUser:()=>user,getClient:()=>({auth:{getSession:async()=>({
  data:{session:user?{access_token:'fixture',user}:null},
 })}}),needUser:()=>Boolean(user),busy:(_button,run)=>run()});
 const complete=()=>finishSnapshot(Response.json({activities:[],sleep:null,recovery:{score:77},unavailable:[]}));
 const waitForSnapshot=async()=>{
  for(let i=0;i<20&&!finishSnapshot;i++)await Promise.resolve();
  assert.ok(finishSnapshot,'the overview requested its snapshot');
 };
 return {ui,get,calls,complete,waitForSnapshot,setUser:id=>{user=id?{id}:null;},setConnected:value=>{connected=value;}};
}

test('Overview requests WHOOP data only for connected riders and keeps it in that session',async t=>{
 const f=fixture(t);
 await f.ui.load({overview:true});
 assert.equal(f.get('dashboard-whoop').hidden,true);
 assert.deepEqual(f.calls,[]);

 f.setUser('rider');
 await f.ui.load({overview:true});
 assert.equal(f.get('dashboard-whoop').hidden,true);
 assert.deepEqual(f.calls,['/api/whoop/status']);

 f.setConnected(true);
 const load=f.ui.load({overview:true});
 await f.waitForSnapshot();
 assert.equal(f.get('dashboard-whoop').hidden,false);
 f.complete();
 await load;
 const data=f.get('whoop-overview-data');
 assert.equal(data.hidden,false);
 assert.match(data.children[0].children[1].textContent,/77% recovery/);
 await f.ui.load({overview:true});
 assert.equal(f.calls.filter(path=>path.endsWith('/snapshot')).length,1);

 f.setConnected(false);
 await f.ui.load({overview:true});
 assert.equal(f.get('dashboard-whoop').hidden,true);
 assert.deepEqual(data.children,[]);
});

test('an in-flight WHOOP request cannot restore the card after sign-out',async t=>{
 const f=fixture(t);
 f.setUser('rider');
 f.setConnected(true);
 const load=f.ui.load({overview:true});
 await f.waitForSnapshot();
 f.setUser(null);
 f.ui.reset();
 f.complete();
 await load;
 assert.equal(f.get('dashboard-whoop').hidden,true);
 assert.deepEqual(f.get('whoop-overview-data').children,[]);
});
