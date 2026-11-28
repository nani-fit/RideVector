// Saved layout keys are allowlisted against the current DOM, never selectors.
export function orderedKeys(saved,defaults){
  const known=new Set(defaults),seen=new Set();
  return [...(Array.isArray(saved)?saved:[]),...defaults].filter(key=>typeof key==='string'&&known.has(key)&&!seen.has(key)&&seen.add(key));
}
export function moveKey(keys,key,destination){
  const next=[...keys],index=next.indexOf(key);
  if(index<0)return next;
  next.splice(index,1);next.splice(Math.max(0,Math.min(next.length,destination)),0,key);return next;
}
export function cleanPreferences(value,groups){
  const orders=value?.section_order;
  return {section_order:Object.fromEntries(Object.entries(groups).map(([key,defaults])=>[key,orderedKeys(orders?.[key],defaults)])),onboarding_seen:value?.onboarding_seen===true};
}
export const tourSteps=[
  {view:'overview',title:'Welcome to RideVector',text:'Your private home for rides and training. This quick tour shows you where to start. You can skip it now and reopen How to use anytime.'},
  {view:'connections',title:'Bring your history together',text:'Connect Strava or Wahoo, upload FIT, GPX, TCX or CSV ride files, or add a ride manually. Strava is optional. Garmin workouts can come from exported FIT files; direct Garmin sync is not available yet.'},
  {view:'overview',title:'Read your riding week',text:'Choose a date range to explore distance, climbing, riding time and trends. Weekly training recap keeps cycling totals together and shows other training workouts below them. Click a ride or workout name to see its details.'},
  {view:'training',title:'Make room for every workout',text:'All your training brings rides, runs, strength, elliptical and other workouts together. Filter by sport or period, import non-cycling FIT files, or log a workout. Use the calendar to plan sessions and rest days.'},
  {view:'races',title:'Plan your next start line',text:'Save your events in My Races. Coach can help build a practical riding plan around a race and your available time. Completed plans are check-ins; they do not add recorded miles.'},
  {view:'overview',title:'Make it your workspace',text:'Choose Arrange sections, then drag a section by its handle or use the earlier/later buttons. You can also reorder tiles within rows. Your account remembers the order. Restore default order whenever you want.'}
];

export const startingPaths=[
 {view:'overview',title:'Bring my rides',text:'Start with imports, riding numbers and your history.'},
 {view:'training',title:'Train across sports',text:'Find runs, strength, elliptical and your training calendar.'},
 {view:'races',title:'Plan an event',text:'Keep a race in sight and explore the coach.'}
];
// These actions open existing controls; they never save a sample recording.
export const tourPractice=[null,
 {label:'Explore connection options',selector:'#connections-view .connection-card',task:'Take a look at Wahoo, Strava and file imports. Connecting a provider is optional.'},
 {label:'Try a different date range',selector:'.layout-stat-section',click:'[data-range="month"]',task:'We switched to Last month. Try another date range and see your riding numbers change.'},
 {label:'Try a sport filter',selector:'#workouts-panel',focus:'#workout-sport',task:'Choose a sport or period in All your training. These filters do not change or remove your recordings.'},
 {label:'Try adding a race',selector:'#races-view .races-card',click:'#add-race-tab',task:'Explore the race form. Save a real event if you want, or close it to continue. Nothing is saved until you choose Save race.'},
 {label:'Try rearranging a section',selector:'.layout-stat-section',click:'#arrange-sections',task:'Use a handle to drag a section, or try its arrow buttons. Actual moves are saved to your account; Restore default order is available.'}
];
