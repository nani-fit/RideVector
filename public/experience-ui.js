import {pageSections,refreshedCopy,safeSection,sectionForCard} from './experience-model.js';

export function createExperience({getView,showView,needUser}){
  const $=id=>document.getElementById(id),root=document.documentElement;
  let mode=root.dataset.experience||'classic',pending=false,applying=false,wrappers=[],selected={},fullMetrics={rides:false,training:false};
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const switcher=document.createElement('button');switcher.type='button';switcher.id='experience-switch';switcher.className='experience-switch';$('auth-button').before(switcher);
  const controls=document.createElement('div');controls.id='focus-controls';controls.dataset.designOnly='';
  const customize=document.createElement('details');customize.className='focus-utilities';customize.innerHTML='<summary>Help & customize <span aria-hidden="true">⌄</span></summary><div class="focus-menu"><button type="button" data-focus-action="tour">How to use RideVector</button><button type="button" data-focus-action="arrange">Arrange sections</button><button type="button" data-focus-action="restore">Restore default section order</button><button type="button" data-focus-action="theme">Switch light / dark theme</button><a href="/install">Install RideVector</a><a href="/releases">What’s new</a><a href="/privacy">Privacy</a><button type="button" data-focus-action="classic">Return to Classic</button></div>';
  const navHost=document.createElement('div');navHost.className='focus-nav-host';controls.append(navHost,customize);$('workspace-controls').after(controls);
  const feedback=document.createElement('div');feedback.className='focus-feedback';feedback.dataset.designOnly='';feedback.innerHTML='<span role="status" aria-live="polite"></span><button type="button" class="text-button" hidden>Retry</button>';controls.after(feedback);feedback.querySelector('button').onclick=()=>$('retry-workspace-save').click();
  const records=document.createElement('article');records.id='ride-records-panel';records.className='card focus-records';records.dataset.designOnly='';$('rides-view').append(records);
  const coachNote=document.createElement('p');coachNote.className='focus-coach-note';coachNote.dataset.designOnly='';coachNote.textContent='Set up your coach and choose a race to see the reasoning behind your weekly plan.';
  function animate(node,delay=0){if(mode!=='refreshed'||reduce.matches||!node?.isConnected||!node.getBoundingClientRect().height)return;node.animate?.([{opacity:.35,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,delay,easing:'cubic-bezier(.2,.7,.2,1)'});}
  function wrap(nodes,title,key){
    nodes=nodes.filter(node=>node?.isConnected&&!node.closest('[data-focus-disclosure]'));
    if(!nodes.length)return null;
    const details=document.createElement('details');details.className='focus-disclosure';details.dataset.focusDisclosure=key;
    const summary=document.createElement('summary');summary.textContent=title;details.append(summary);
    const parent=nodes[0].parentNode;parent.insertBefore(details,nodes[0]);const entries=[];
    for(const node of nodes){const marker=document.createComment('classic-position');node.before(marker);entries.push({node,marker});details.append(node);}
    wrappers.push({details,entries});return details;
  }
  function unwrapAll(){for(const {details,entries} of wrappers){for(const {node,marker} of entries)if(marker.isConnected&&node.isConnected){marker.parentNode.insertBefore(node,marker);marker.remove();}details.remove();}wrappers=[];}
  function panes(){
    const view=getView(),active=safeSection(view,selected[view]);selected[view]=active;
    const signature=view+':'+active;
    if(navHost.dataset.signature!==signature){navHost.dataset.signature=signature;const nav=document.createElement('nav');nav.className='focus-nav';nav.setAttribute('aria-label',view+' sections');
      for(const [key,name] of pageSections[view]||[]){const button=document.createElement('button');button.type='button';button.textContent=name;button.dataset.focusPane=key;button.setAttribute('aria-pressed',String(key===active));nav.append(button);}navHost.replaceChildren(nav);
    }
    const editing=document.body.classList.contains('arranging-sections');controls.classList.toggle('focus-arranging',editing);
    for(const page of ['overview','training','connections'])for(const node of $(page+'-view').querySelectorAll(':scope > [data-layout-key]')){
      const hide=!editing&&sectionForCard(page,node)!==safeSection(page,selected[page]);node.toggleAttribute('data-refreshed-hidden',hide);
    }
    const journal=$('rides-view').querySelector(':scope > .card:not(#ride-records-panel)');journal.toggleAttribute('data-refreshed-hidden',selected.rides==='records');records.toggleAttribute('data-refreshed-hidden',selected.rides!=='records');
    for(const node of $('coach-panel').children){if(node.hasAttribute('data-focus-disclosure'))continue;const context=node.matches('.coach-adaptation,.coach-evidence,.coach-explanation,.training-method');const common=node.matches('.card-head,.coach-error,.notice');node.toggleAttribute('data-refreshed-hidden',!common&&(selected.coach==='context'?!context:context));}
    coachNote.toggleAttribute('data-refreshed-hidden',selected.coach!=='context'||Boolean($('coach-panel').querySelector('.coach-evidence')));if(!coachNote.isConnected)$('coach-panel').after(coachNote);
    if(view==='races'){
      const toggle=$('race-history-tab'),wanted=selected.races==='past';if((toggle.getAttribute('aria-pressed')==='true')!==wanted)toggle.click();
    }
    const arrangeAction=customize.querySelector('[data-focus-action="arrange"]');arrangeAction.hidden=!['overview','training','connections'].includes(view);customize.querySelector('[data-focus-action="restore"]').hidden=arrangeAction.hidden;
    for(const page of ['rides','training'])$(page+'-view').classList.toggle('focus-full-metrics',fullMetrics[page]);
  }
  function details(){
    wrappers=wrappers.filter(entry=>entry.details.isConnected);
    for(const id of ['dashboard-recap','training-recap']){const card=$(id);wrap([...card.children].filter(node=>node.matches('.recap-insight,.recap-workouts')),'Weekly comparison & other training',id);}
    for(const id of ['dashboard-records','training-records']){const card=$(id);wrap([...card.children].filter(node=>node.matches('.record-grid,.planner-footnote')),'Explore your personal records',id);}
    const trainingCard=document.querySelector('#overview-view>.training-card');if(trainingCard)wrap([...trainingCard.children].filter(node=>node.matches('.training-explainer,.training-method')),'About fitness and fatigue','fitness-method');
    for(const card of document.querySelectorAll('#connections-view>.connection-card')){
      const body=card.lastElementChild;if(!body)continue;
      wrap([...body.querySelectorAll(':scope > p.muted,:scope > #strava-permissions'),...body.querySelectorAll('#older-wahoo,#disconnect-wahoo,#disconnect-strava')],'Access details & advanced actions','provider');
    }
    const imports=document.querySelector('#connections-view>.upload-info');if(imports)wrap([...imports.children].filter(node=>node.matches('.duplicate-control,p.muted')),'Recording-copy matching','imports');
    const panel=$('workouts-panel');
    wrap([...panel.children].filter(node=>node.matches('details:not([data-focus-disclosure]),.workout-upload,p.muted')),'Add or import a workout','workout-tools');
    const header=panel.querySelector('.card-head');if(header&&!header.querySelector('.focus-workout-actions')){const actions=document.createElement('div');actions.className='focus-workout-actions';actions.innerHTML='<button type="button" class="primary" data-focus-action="log">Log workout</button><button type="button" class="secondary" data-focus-action="fit">Import FIT</button>';header.append(actions);}
    for(const button of panel.querySelectorAll('[data-delete-workout]'))if(!button.closest('.focus-row-menu'))wrap([button],'•••','row-actions')?.classList.add('focus-row-menu');
    for(const page of ['rides','training']){
      const target=page==='rides'?$('rides-view').querySelector(':scope > .card:not(#ride-records-panel) .card-head'):panel.querySelector('.planner-controls');
      if(target&&!target.querySelector('[data-focus-metrics]')){const button=document.createElement('button');button.type='button';button.className='text-button focus-density';button.dataset.focusMetrics=page;target.append(button);}
      const button=target?.querySelector('[data-focus-metrics]');if(button){const label=fullMetrics[page]?'Compact list':'Show all metrics';if(button.textContent!==label)button.textContent=label;button.setAttribute('aria-pressed',String(fullMetrics[page]));}
    }
    const source=$('dashboard-records'),clone=source.cloneNode(true);clone.querySelectorAll('[data-layout-tools]').forEach(node=>node.remove());const html=clone.innerHTML;
    if(records.innerHTML!==html)records.innerHTML=html;
    const message=$('workspace-status').textContent;if(feedback.querySelector('span').textContent!==message)feedback.querySelector('span').textContent=message;feedback.querySelector('button').hidden=$('retry-workspace-save').hidden;feedback.hidden=!message;
  }
  function refresh(){pending=false;if(mode!=='refreshed'||applying)return;applying=true;try{details();panes();const copy=refreshedCopy[getView()];if(copy){$('page-title').textContent=copy[0];$('page-subtitle').textContent=copy[1];}}finally{applying=false;}}
  function schedule(){if(mode!=='refreshed'||pending)return;pending=true;queueMicrotask(refresh);}
  function setMode(next){
    mode=next==='refreshed'?'refreshed':'classic';root.dataset.experience=mode;
    try{localStorage.setItem('ridevector-experience',mode);const url=new URL(location.href);if(url.searchParams.has('experience')){url.searchParams.set('experience',mode);history.replaceState(null,'',url.pathname+url.search+url.hash);}}catch{}
    switcher.textContent=mode==='refreshed'?'Use Classic':'Try Refreshed';switcher.setAttribute('aria-label',mode==='refreshed'?'Return to the Classic interface':'Try the Refreshed interface');
    if(mode==='classic'){
      unwrapAll();document.querySelectorAll('[data-refreshed-hidden]').forEach(node=>node.removeAttribute('data-refreshed-hidden'));document.querySelectorAll('.focus-workout-actions,[data-focus-metrics]').forEach(node=>node.remove());records.replaceChildren();
    }
    showView(getView());refresh();animate($(getView()+'-view'));
  }
  switcher.onclick=()=>setMode(mode==='classic'?'refreshed':'classic');
  controls.addEventListener('click',event=>{
    const pane=event.target.closest('[data-focus-pane]');if(pane){selected[getView()]=safeSection(getView(),pane.dataset.focusPane);refresh();for(const [index,node] of [...$(getView()+'-view').children].filter(node=>!node.hasAttribute('data-refreshed-hidden')).entries())animate(node,Math.min(index*25,100));return;}
  });
  document.addEventListener('click',event=>{
    const density=event.target.closest('[data-focus-metrics]');if(density){fullMetrics[density.dataset.focusMetrics]=!fullMetrics[density.dataset.focusMetrics];refresh();return;}
    const action=event.target.closest('[data-focus-action]')?.dataset.focusAction;if(!action)return;customize.open=false;
    const targets={tour:'how-to-use',arrange:'arrange-sections',restore:'restore-sections',theme:'theme-toggle'};if(targets[action])$(targets[action]).click();
    if(action==='classic')setMode('classic');
    if(action==='log'&&needUser()){const tools=$('workouts-panel').querySelector('[data-focus-disclosure="workout-tools"]');if(tools)tools.open=true;const form=$('workout-form');form.closest('details').open=true;form.querySelector('input').focus();}
    if(action==='fit'&&needUser())$('workout-files').click();
  });
  controls.addEventListener('keydown',event=>{const button=event.target.closest('[data-focus-pane]');if(!button)return;const buttons=[...navHost.querySelectorAll('button')],index=buttons.indexOf(button);const next={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:buttons.length-1}[event.key];if(next===undefined)return;event.preventDefault();const target=buttons[(next+buttons.length)%buttons.length];target.click();navHost.querySelector('[aria-pressed="true"]').focus();});
  document.addEventListener('toggle',event=>{if(event.target.matches?.('details[open]'))animate(event.target);},true);
  document.addEventListener('click',event=>{if(event.target.closest('[data-range]'))animate($('weekly-chart'));});
  for(const type of ['click','keydown'])document.addEventListener(type,event=>{
    if(mode!=='refreshed'||reduce.matches||!event.target.closest('[data-layout-move],[data-layout-handle]'))return;
    const positions=[...document.querySelectorAll('[data-layout-key]')].filter(node=>node.getBoundingClientRect().height).map(node=>[node,node.getBoundingClientRect()]);
    requestAnimationFrame(()=>{for(const [node,before] of positions){const after=node.getBoundingClientRect(),x=before.x-after.x,y=before.y-after.y;if(x||y)node.animate([{transform:`translate(${x}px,${y}px)`},{transform:'translate(0,0)'}],{duration:220,easing:'ease-out'});}});
  },true);
  new MutationObserver(records=>{
    if(mode!=='refreshed')return;
    if(records.some(record=>{const node=record.target;return node instanceof Element&&!node.closest('#focus-controls,#ride-records-panel,.focus-feedback')&&(node.matches('[data-layout-key],#coach-panel,#workout-list,#workspace-status,#workouts-panel')||record.type==='attributes'&&node===document.body);}))schedule();
  }).observe($('main'),{childList:true,subtree:true});
  new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
  document.addEventListener('close',()=>{if(mode==='refreshed')refresh();},true);
  for(const view of Object.keys(pageSections))selected[view]=pageSections[view][0][0];
  setMode(mode);
  return {viewChanged:()=>{refresh();animate($(getView()+'-view'));},resetAccount:()=>{records.replaceChildren();for(const view of Object.keys(pageSections))selected[view]=pageSections[view][0][0];schedule();}};
}
