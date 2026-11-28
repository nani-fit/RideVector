import {orderedKeys,moveKey,cleanPreferences,tourSteps,startingPaths,tourPractice} from './workspace-model.js';

export function createWorkspace({getClient,getUser,getView,showView,needUser,canOfferTour=()=>true}){
  const $=id=>document.getElementById(id),groups=[],defaults={};
  let owner=null,generation=0,preferences={section_order:{},onboarding_seen:false},editing=false,loaded=false,step=0,tourOwner=null,saveQueue=Promise.resolve(),revision=0,drag=null,guideActive=false,practicing=false,startingView='overview';
  const status=$('workspace-status'),dialog=$('welcome-dialog');
  const taskbar=document.createElement('section');taskbar.id='welcome-taskbar';taskbar.className='welcome-taskbar';taskbar.hidden=true;taskbar.setAttribute('aria-label','Guided practice');taskbar.innerHTML='<div><span class="eyebrow" id="welcome-task-progress"></span><p id="welcome-task-text" role="status"></p></div><div class="welcome-task-actions"><button type="button" class="text-button" id="welcome-task-back">Back to guide</button><button type="button" class="primary" id="welcome-task-next">Continue guide →</button><button type="button" class="text-button" id="welcome-task-skip">Finish later</button></div>';$('workspace-controls').after(taskbar);
  // Individual chart cards can move anywhere on Overview. Keep their default
  // column widths and preserve every existing card node and event listener.
  const overview=$('overview-view');overview.classList.add('arrange-overview');
  const stats=overview.querySelector(':scope > .stats'),statLabel=overview.querySelector(':scope > .section-label');
  const statSection=document.createElement('div');statSection.className='layout-stat-section';overview.insertBefore(statSection,stats);if(statLabel)statSection.append(statLabel);statSection.append(stats);
  const charts=overview.querySelector(':scope > .chart-grid');
  for(const card of [...charts.children]){card.classList.add(card.classList.contains('progress-card')?'layout-chart-wide':'layout-chart-narrow');overview.insertBefore(card,charts);}charts.remove();
  const recent=overview.querySelector(':scope > .recent'),duplicateNote=$('duplicate-note');
  const recentSection=document.createElement('div');recentSection.className='layout-recent-section';overview.insertBefore(recentSection,recent);recentSection.append(recent,duplicateNote);
  function group(id,root,nodes,names,view){
    const items=nodes.map((node,index)=>{const key=id+'-'+(node.id||(names[index]||'section-'+index).toLowerCase().replace(/[^a-z0-9]+/g,'-'));node.dataset.layoutKey=key;node.dataset.layoutGroup=id;node.classList.add('layout-section');return {key,node,name:names[index]||'Section'};});
    const value={id,root,items,view};groups.push(value);defaults[id]=items.map(item=>item.key);return value;
  }
  group('overview',overview,[...overview.children].filter(node=>!node.classList.contains('range-toolbar')),['Your riding numbers','Race coach','Weekly training recap','Distance chart','Weekly goal','Fitness and fatigue','Your races','Personal records','Training shortcut','Recent rides','Connections and privacy'],'overview');
  group('stats',stats,[...stats.children],['Distance','Climbing','Riding time','Ride count'],'overview');
  const footer=overview.querySelector('.bottom-grid');group('footer',footer,[...footer.children],['Bring your rides','Your privacy'],'overview');
  for(const [view,names] of [['training',['All your training','Calendar sync','Power and heart-rate zones','Training calendar','Weekly training recap','Personal records']],['connections',['Wahoo connection','Strava connection','File imports']]]){
    const root=$(view+'-view');group(view,root,[...root.children],names,view);
  }
  function currentKeys(g){return [...g.root.children].map(node=>node.dataset.layoutKey).filter(key=>g.items.some(item=>item.key===key));}
  function apply(){for(const g of groups)for(const key of orderedKeys(preferences.section_order[g.id],defaults[g.id]))g.root.append(g.items.find(item=>item.key===key).node);decorate();}
  function say(text){status.textContent=text;}
  function decorate(){
    const order=currentKeys(groups[0]),wide=overview.querySelector('.layout-chart-wide'),narrow=overview.querySelector('.layout-chart-narrow');
    const wideIndex=order.indexOf(wide.dataset.layoutKey),narrowIndex=order.indexOf(narrow.dataset.layoutKey);
    overview.classList.toggle('layout-charts-paired',Math.abs(wideIndex-narrowIndex)===1);overview.classList.toggle('layout-charts-reversed',narrowIndex<wideIndex);
    for(const g of groups){const keys=currentKeys(g);for(const item of g.items){
      let tools=item.node.querySelector(':scope > [data-layout-tools]');
      if(!editing){tools?.remove();continue;}
      if(!tools){tools=document.createElement('div');tools.className='layout-tools';tools.dataset.layoutTools='';
        const handle=document.createElement('button');handle.type='button';handle.className='layout-handle';handle.dataset.layoutHandle=item.key;handle.textContent='⠿ '+item.name;handle.setAttribute('aria-label','Move '+item.name+'. Drag, or use arrow keys, Home and End.');
        tools.append(handle);
        for(const [direction,text] of [[-1,'↑'],[1,'↓']]){const button=document.createElement('button');button.type='button';button.dataset.layoutMove=String(direction);button.textContent=text;button.setAttribute('aria-label','Move '+item.name+(direction<0?' earlier':' later'));tools.append(button);}
        item.node.prepend(tools);
      }
      const index=keys.indexOf(item.key);tools.querySelector('[data-layout-move="-1"]').disabled=index===0;tools.querySelector('[data-layout-move="1"]').disabled=index===keys.length-1;
    }}
    $('arrange-sections').setAttribute('aria-pressed',String(editing));const arrangeLabel=editing?'Done arranging':'Arrange sections';if($('arrange-sections').textContent!==arrangeLabel)$('arrange-sections').textContent=arrangeLabel;$('restore-sections').hidden=!editing||!groups.some(g=>g.view===getView());
    document.body.classList.toggle('arranging-sections',editing);
  }
  function queueSave(){
    if(!owner||!loaded)return;
    const account=owner,token=generation,version=++revision;
    const row={user_id:account,section_order:JSON.parse(JSON.stringify(preferences.section_order)),onboarding_seen:preferences.onboarding_seen};
    say('Saving your workspace…');$('retry-workspace-save').hidden=true;
    saveQueue=saveQueue.catch(()=>{}).then(async()=>{
      if(owner!==account||generation!==token)return;
      try{const {error}=await getClient().from('workspace_preferences').upsert(row,{onConflict:'user_id'});if(error)throw error;
        if(owner===account&&generation===token&&revision===version){say('Workspace saved to your account.');$('retry-workspace-save').hidden=true;}
      }catch{if(owner===account&&generation===token&&revision===version){say('Could not save your workspace. Your changes are still here; retry to save them.');$('retry-workspace-save').hidden=false;}}
    });
  }
  function remember(g){preferences.section_order[g.id]=currentKeys(g);queueSave();decorate();}
  function move(g,key,index){const keys=currentKeys(g),next=moveKey(keys,key,index);for(const value of next)g.root.append(g.items.find(item=>item.key===value).node);remember(g);return next.indexOf(key)+1;}
  function cancelDrag(){if(drag){drag.node.classList.remove('layout-dragging');drag=null;}document.body.classList.remove('layout-drag-active');}
  function setEditing(value){cancelDrag();editing=value;decorate();if(editing)say('Drag a section by its handle, or use the arrow buttons. Tiles move within their row.');}
  $('arrange-sections').onclick=()=>{if(!needUser())return;if(!loaded){say('Your workspace preferences are still loading. Please retry.');return;}setEditing(!editing);};
  $('restore-sections').onclick=()=>{if(!owner)return;preferences.section_order={};apply();queueSave();};
  $('retry-workspace-save').onclick=()=>loaded?queueSave():load().then(offerTour);
  document.addEventListener('click',event=>{const button=event.target.closest('[data-layout-move]');if(!editing||!button)return;const node=button.closest('[data-layout-key]'),g=groups.find(value=>value.id===node.dataset.layoutGroup);const position=move(g,node.dataset.layoutKey,currentKeys(g).indexOf(node.dataset.layoutKey)+Number(button.dataset.layoutMove));node.querySelector('[data-layout-handle]').focus();$('layout-announcement').textContent=node.querySelector('[data-layout-handle]').textContent+' moved to position '+position;});
  document.addEventListener('keydown',event=>{const handle=event.target.closest('[data-layout-handle]');if(!editing||!handle)return;const node=handle.closest('[data-layout-key]'),g=groups.find(value=>value.id===node.dataset.layoutGroup),index=currentKeys(g).indexOf(node.dataset.layoutKey);const destination={ArrowUp:index-1,ArrowLeft:index-1,ArrowDown:index+1,ArrowRight:index+1,Home:0,End:g.items.length-1}[event.key];if(destination===undefined)return;event.preventDefault();const position=move(g,node.dataset.layoutKey,destination);handle.focus();$('layout-announcement').textContent=handle.textContent+' moved to position '+position;});
  document.addEventListener('pointerdown',event=>{const handle=event.target.closest('[data-layout-handle]');if(!editing||!handle||event.button!==0)return;const node=handle.closest('[data-layout-key]');drag={handle,node,g:groups.find(value=>value.id===node.dataset.layoutGroup),x:event.clientX,y:event.clientY,moved:false,pointer:event.pointerId};handle.setPointerCapture(event.pointerId);});
  document.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.pointer)return;
    if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6)return;
    event.preventDefault();drag.moved=true;drag.node.classList.add('layout-dragging');document.body.classList.add('layout-drag-active');
    const candidates=drag.g.items.filter(item=>item.node!==drag.node).map(item=>({item,rect:item.node.getBoundingClientRect()}));
    const target=candidates.find(({rect})=>event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom);
    if(target){const rect=target.rect,own=drag.node.getBoundingClientRect(),sameRow=Math.abs(own.top-rect.top)<20;const before=sameRow?event.clientX<rect.left+rect.width/2:event.clientY<rect.top+rect.height/2;drag.g.root.insertBefore(drag.node,before?target.item.node:target.item.node.nextSibling);drag.handle.setPointerCapture(event.pointerId);}
    if(event.clientY<70)window.scrollBy(0,-18);else if(event.clientY>window.innerHeight-70)window.scrollBy(0,18);
  },{passive:false});
  function endDrag(event){if(!drag||event.pointerId!==drag.pointer)return;const current=drag;cancelDrag();if(current.moved){remember(current.g);current.handle.focus();$('layout-announcement').textContent=current.handle.textContent+' moved to position '+(currentKeys(current.g).indexOf(current.node.dataset.layoutKey)+1);}}
  document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag);
  // Other features replace card contents when data loads. Restore controls without
  // replacing or intercepting their own event handlers.
  new MutationObserver(records=>{if(records.some(record=>record.target instanceof Element&&record.target.hasAttribute('data-layout-key')))decorate();}).observe($('main'),{childList:true,subtree:true});
  function clearPractice(){document.querySelectorAll('.welcome-target').forEach(node=>node.classList.remove('welcome-target'));taskbar.hidden=true;practicing=false;}
  function tourRender(){
    clearPractice();const value=tourSteps[step];showView(value.view);$('welcome-title').textContent=value.title;$('welcome-text').textContent=value.text;$('welcome-progress').textContent='Step '+(step+1)+' of '+tourSteps.length;$('welcome-progressbar').value=step+1;$('welcome-back').disabled=step===0;
    $('welcome-next').textContent=step===tourSteps.length-1?(startingView==='training'?'Open Training':startingView==='races'?'Open My Races':'Start exploring'):'Next';
    const host=$('welcome-interactive');host.replaceChildren();
    if(step===0){
      const choices=document.createElement('fieldset');choices.className='welcome-paths';const legend=document.createElement('legend');legend.textContent='Where would you like to start?';choices.append(legend);
      for(const path of startingPaths){const label=document.createElement('label'),input=document.createElement('input'),copy=document.createElement('span'),title=document.createElement('strong'),text=document.createElement('small');input.type='radio';input.name='welcome-start';input.value=path.view;input.checked=startingView===path.view;title.textContent=path.title;text.textContent=path.text;copy.append(title,text);label.append(input,copy);input.onchange=()=>{startingView=path.view;};choices.append(label);}host.append(choices);
    }else{
      const practice=tourPractice[step],button=document.createElement('button'),note=document.createElement('p');button.type='button';button.className='secondary welcome-try';button.textContent=practice.label;button.onclick=practiceStep;note.className='welcome-practice-note';note.textContent='Try it in your workspace, then return to the guide. You can also choose Next.';host.append(button,note);
    }
    $('welcome-title').focus();
  }
  function startTour(){if(dialog.open)return;clearPractice();setEditing(false);guideActive=true;step=0;tourOwner=owner;tourRender();dialog.showModal();$('welcome-title').focus();}
  function finishTour(openStart=false){
    guideActive=false;clearPractice();setEditing(false);if(tourOwner&&tourOwner===owner){preferences.onboarding_seen=true;queueSave();}tourOwner=null;dialog.close();if(openStart)showView(startingView);$('how-to-use').focus();
  }
  function resumeTour(advance=false){
    if(!guideActive)return;clearPractice();setEditing(false);if(advance&&step===tourSteps.length-1){finishTour(true);return;}if(advance)step++;tourRender();dialog.showModal();$('welcome-title').focus();
  }
  function practiceStep(){
    if(!guideActive||step===0)return;const action=tourPractice[step];practicing=true;dialog.close();taskbar.hidden=false;$('welcome-task-progress').textContent='Step '+(step+1)+' of '+tourSteps.length+' · Try it';$('welcome-task-text').textContent=action.task;$('welcome-task-next').textContent=step===tourSteps.length-1?'Finish guide':'Continue guide →';
    showView(tourSteps[step].view);const target=document.querySelector(action.selector);target?.classList.add('welcome-target');
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;target?.scrollIntoView({behavior:reduced?'instant':'smooth',block:'center'});
    if(action.click)document.querySelector(action.click)?.click();else if(action.focus)document.querySelector(action.focus)?.focus();else $('welcome-task-next').focus({preventScroll:true});
  }
  $('how-to-use').onclick=startTour;$('welcome-skip').onclick=()=>finishTour();$('welcome-back').onclick=()=>{if(step>0){step--;tourRender();}};$('welcome-next').onclick=()=>{if(step<tourSteps.length-1){step++;tourRender();}else finishTour(true);};
  $('welcome-task-back').onclick=()=>resumeTour();$('welcome-task-next').onclick=()=>resumeTour(true);$('welcome-task-skip').onclick=()=>finishTour();
  dialog.addEventListener('cancel',event=>{event.preventDefault();finishTour();});
  dialog.addEventListener('close',()=>{if(practicing)return;if(tourOwner&&tourOwner===owner){preferences.onboarding_seen=true;queueSave();}tourOwner=null;guideActive=false;});
  function offerTour(){setTimeout(()=>{if(!guideActive&&canOfferTour()&&loaded&&owner===getUser()?.id&&!preferences.onboarding_seen&&!document.querySelector('dialog[open]'))startTour();},0);}
  document.addEventListener('close',event=>{if(event.target!==dialog)offerTour();},true);
  function reset(){generation++;guideActive=false;startingView='overview';clearPractice();tourOwner=null;dialog.close();owner=null;loaded=false;$('arrange-sections').disabled=false;preferences={section_order:{},onboarding_seen:false};$('retry-workspace-save').hidden=true;setEditing(false);apply();say('');}
  async function load(){reset();const account=getUser()?.id;if(!account)return;owner=account;$('arrange-sections').disabled=true;const token=generation;try{
    const {data,error}=await getClient().from('workspace_preferences').select('section_order,onboarding_seen').eq('user_id',account).maybeSingle();if(error)throw error;if(owner!==account||generation!==token||getUser()?.id!==account)return;
    preferences=cleanPreferences(data,defaults);loaded=true;$('arrange-sections').disabled=false;apply();say('');
  }catch{if(owner===account&&generation===token){loaded=true;preferences=cleanPreferences(null,defaults);say('Could not load your saved workspace. Retry before changing your layout.');$('retry-workspace-save').hidden=false;$('arrange-sections').disabled=true;loaded=false;}}}
  function viewChanged(){cancelDrag();const available=groups.some(g=>g.view===getView());$('arrange-sections').hidden=!available&&!editing;$('restore-sections').hidden=!editing||!available;}
  apply();viewChanged();
  return {load,reset,offerTour,viewChanged,pauseTour:()=>{guideActive=false;clearPractice();setEditing(false);tourOwner=null;dialog.close();}};
}
