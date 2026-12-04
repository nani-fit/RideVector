# Optional browser regression using synthetic accounts and local API fixtures only.
import json,re,http.server,threading,functools,os
from pathlib import Path
from playwright.sync_api import sync_playwright
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1]/'public')));threading.Thread(target=server.serve_forever,daemon=True).start();base='http://127.0.0.1:'+str(server.server_port)
stub='''
window.fixtureUser={id:'google-health-fixture',email:'fixture@example.invalid'};window.fixtureRides=[];window.failSettings=true;
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:window.fixtureUser,access_token:'synthetic'}}}),onAuthStateChange:fn=>{window.fixtureAuth=fn;}},from(table){const q={select(){return this;},eq(){return this;},order(){return this;},in(){return this;},range:async()=>({data:table==='rides'&&window.fixtureUser.id==='google-health-fixture'?window.fixtureRides:[],error:null}),maybeSingle:async()=>table==='workspace_preferences'?{data:{onboarding_seen:true,section_order:{}}}:table==='rider_settings'&&window.failSettings?{error:{message:'Fixture settings unavailable'}}:{data:null},upsert:async()=>({})};return q;}})};
'''
state={'failStatus':False,'invited':True};calls=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('RIDEVECTOR_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':1100});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script(stub);page.route(re.compile('.*supabase-js.*'),lambda r:r.abort())
 def api(route):
  url=route.request.url;calls.append(url)
  if '/api/google-health/status' in url:
   if state['failStatus']:route.fulfill(status=503,content_type='application/json',body=json.dumps({'error':'Fixture status unavailable'}));return
   result={'configured':state['invited'],'invited':state['invited'],'connected':state['invited']}
  elif '/api/google-health/import' in url:
   page.evaluate("window.fixtureRides=[1,2].map((n)=>({id:'health-'+n,user_id:window.fixtureUser.id,source:'google_health',source_id:'health-'+n,name:'Google cycling '+n,started_at:new Date(Date.now()-n*3600000).toISOString(),duration_s:1800,distance_m:null,elevation_m:0,indoor:false,average_hr:n===1?140:null}));")
   result={'imported':2,'skipped':1,'skipReasons':{'outside_window':1},'withoutDistance':2,'hasMore':False,'lastSynced':'2026-12-04T01:00:00Z'}
  else:result={'configured':False,'connected':False}
  route.fulfill(content_type='application/json',body=json.dumps(result))
 page.route('**/api/**',api);page.goto(base+'/',wait_until='networkidle')
 assert page.locator('#dashboard-google-health').is_visible()
 assert 'history could not load' in page.locator('#google-health-overview-data').inner_text()
 assert any('/api/google-health/status' in call for call in calls)
 page.locator('#google-health-overview-manage').click();page.locator('[data-google-health=import]').click()
 page.wait_for_function("document.querySelector('[data-google-health=message]').textContent.includes('2 workouts saved')")
 assert 'outside the 90-day' in page.locator('[data-google-health=message]').inner_text()
 assert 'time was kept' in page.locator('[data-google-health=message]').inner_text()
 page.locator('.nav[data-view=overview]').first.click()
 assert page.locator('#dashboard-google-health').is_visible();assert '2 workouts' in page.locator('#google-health-overview-data').inner_text()
 assert '140 bpm' in page.locator('#google-health-overview-data').inner_text()
 assert page.locator('#distance-stat').inner_text()=='0 mi';assert page.locator('#rides-stat').inner_text()=='2'
 assert page.locator('#time-stat').inner_text()=='1 hr'
 state['failStatus']=True;page.locator('.nav[data-view=connections]').first.click();page.locator('.nav[data-view=overview]').first.click()
 page.wait_for_function("document.querySelector('#google-health-overview-status').textContent.includes('Could not refresh')")
 assert page.locator('#dashboard-google-health').is_visible();assert '2 workouts' in page.locator('#google-health-overview-data').inner_text()
 for width in [390,768]:
  page.set_viewport_size({'width':width,'height':950});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.locator('#theme-toggle').click();assert page.locator('#dashboard-google-health').is_visible()
 # A new uninvited account cannot inherit the connected card or private history.
 state['failStatus']=False;state['invited']=False
 page.evaluate("window.failSettings=false;window.fixtureUser={id:'different-fixture',email:'other@example.invalid'};window.fixtureAuth('SIGNED_IN',{user:window.fixtureUser,access_token:'synthetic'});")
 page.wait_for_function("document.querySelector('#account-name').textContent==='other@example.invalid'")
 assert page.locator('#dashboard-google-health').is_hidden();assert page.locator('#google-health-overview-data').inner_text()==''
 assert not errors,errors
 print(json.dumps({'card_independent_of_profile_load':True,'no_distance_cycling_time_and_count_kept':True,'specific_skip_reasons':True,'transient_status_keeps_card':True,'mobile_tablet_dark':True,'account_isolation':True,'errors':errors}))
 b.close()
server.shutdown()
