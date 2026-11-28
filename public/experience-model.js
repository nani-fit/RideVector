export const pageSections={
  overview:[['now','My week'],['trends','Trends & records'],['journal','Recent rides']],
  rides:[['journal','Ride journal'],['records','Personal records']],
  training:[['history','Workout history'],['calendar','Calendar'],['insights','Weekly insights'],['settings','Training settings']],
  coach:[['week','This week'],['context','Why this plan']],
  races:[['upcoming','Upcoming'],['past','Past & archived']],
  connections:[['providers','Connected services'],['files','File imports']]
};
export const refreshedCopy={
  overview:['Your week, at a glance','A little perspective. A clear next step.'],
  rides:['Your ride journal','Find a ride. Open its story.'],
  training:['Your training, together','One place for every workout and the weeks ahead.'],
  coach:['A plan for your next start line','Your week first. The reasoning when you need it.'],
  races:['Something to ride toward','Your events, goals and preparation in one place.'],
  connections:['Bring your history together','Choose a service or import your own files.']
};
export function safeSection(view,value){const sections=pageSections[view]||[];return sections.some(([key])=>key===value)?value:sections[0]?.[0];}
export function sectionForCard(view,node){
  const key=node.dataset?.layoutKey||'',id=node.id||'',classes=node.classList;
  if(view==='overview'){
    if(/personal-records|dashboard-records|fitness-and-fatigue|weekly-goal/.test(key)||classes.contains('training-card')||classes.contains('goal-card'))return 'trends';
    if(/recent-rides|connections-and-privacy|training-shortcut/.test(key))return 'journal';
    return 'now';
  }
  if(view==='training')return id==='workouts-panel'?'history':classes.contains('calendar-card')?'calendar':/recap|records/.test(id)?'insights':'settings';
  if(view==='connections')return classes.contains('upload-info')?'files':'providers';
  return null;
}
