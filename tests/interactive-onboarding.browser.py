import re,json
from playwright.sync_api import sync_playwright
# Optional browser regression suite: synthetic data only, no live accounts.
import functools,http.server,threading,os
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'public'
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(server.server_port)
stub="window.activeUser={id:'test-owner',email:'test@example.invalid'};window.savedPreferenceRows=[];\nconst now=new Date(),mon=new Date(now);mon.setDate(mon.getDate()-((mon.getDay()+6)%7));mon.setHours(9,0,0,0);\nconst prior=new Date(mon);prior.setDate(prior.getDate()-7);\nwindow.testWorkouts=[{id:'gym',source_id:'gym',name:'Functional strength',sport:'strength',started_at:mon.toISOString(),duration_s:2700,distance_m:null,average_hr:130,calories:220,source:'manual'}, {id:'run',source_id:'run',name:'<b>Morning run</b>',sport:'running',started_at:mon.toISOString(),duration_s:1800,distance_m:5000,average_hr:145,calories:300,source:'strava'}, {id:'elliptical',source_id:'elliptical',name:'Elliptical',sport:'elliptical',started_at:mon.toISOString(),duration_s:1200,distance_m:null,average_hr:null,calories:null,source:'wahoo'}, {id:'prior',source_id:'prior',name:'Last week yoga',sport:'yoga',started_at:prior.toISOString(),duration_s:600,distance_m:null,average_hr:null,calories:0,source:'fit'}].map(w=>({...w,user_id:'test-owner'}));\nwindow.testRides=[{id:'ride',user_id:'test-owner',source:'manual',source_id:'ride',name:'Cycling unchanged',started_at:mon.toISOString(),distance_m:40000,elevation_m:300,duration_s:3600}];\nwindow.failWorkouts=false;\nwindow.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:window.activeUser,access_token:'synthetic'}}}),onAuthStateChange:callback=>{window.authChanged=callback},signOut:async()=>({})},from(table){if(table==='workspace_preferences'){let account=window.activeUser?.id;return {select(){return this},eq(key,value){if(key==='user_id')account=value;return this},maybeSingle:async()=>({data:JSON.parse(localStorage.getItem('fixture-prefs-'+account)||'null'),error:localStorage.getItem('fixture-load-error')?{message:'Offline'}:null}),upsert:async row=>{if(window.failPreferenceSave)return {error:{message:'Offline'}};window.savedPreferenceRows.push(row);localStorage.setItem('fixture-prefs-'+row.user_id,JSON.stringify(row));return {};}};}let action='',rows=[],filters={};const data=()=>table==='training_workouts'?window.testWorkouts:table==='rides'?window.testRides:[];const result=()=>{if(action==='delete'&&table==='training_workouts')window.testWorkouts=window.testWorkouts.filter(w=>w.id!==filters.id);return {data:data(),error:null};};const query={select(){return this},order(){return this},eq(k,v){filters[k]=v;return this},in(){return this},range:async()=>({...result(),error:table==='training_workouts'&&window.failWorkouts?{message:'Offline'}:null}),maybeSingle:async()=>({data:null}),upsert(values){action='upsert';if(table==='training_workouts')window.testWorkouts.push(...values.map((w,i)=>({...w,id:'new-'+i})));return this},delete(){action='delete';return this},then(resolve,reject){return Promise.resolve(result()).then(resolve,reject)}};return query;}})};\n"
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('RIDEVECTOR_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1440,'height':1000},timezone_id='America/New_York');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script(stub);page.route(re.compile('.*supabase-js.*'),lambda r:r.abort());page.route('**/api/**',lambda r:r.fulfill(content_type='application/json',body='{}'))
 page.goto(base+'/',wait_until='networkidle');page.locator('#welcome-dialog').wait_for()
 page.locator('input[name=welcome-start][value=training]').check()
 page.locator('#welcome-next').click();page.get_by_role('button',name='Explore connection options',exact=True).click()
 assert page.locator('#welcome-dialog').is_hidden();assert page.locator('#welcome-taskbar').is_visible();assert page.locator('#connections-view').is_visible()
 assert page.evaluate('window.savedPreferenceRows.length')==0
 page.locator('#welcome-task-back').click();assert page.locator('#welcome-title').inner_text()=='Bring your history together'
 page.get_by_role('button',name='Explore connection options',exact=True).click();page.locator('#welcome-task-next').click()
 page.get_by_role('button',name='Try a different date range',exact=True).click()
 assert page.locator('[data-range=month]').get_attribute('aria-pressed')=='true'
 page.locator('#welcome-task-next').click();page.get_by_role('button',name='Try a sport filter',exact=True).click()
 page.select_option('#workout-sport','strength');assert page.locator('#workout-list tbody tr').count()==1
 assert page.locator('#welcome-dialog').is_hidden();assert page.evaluate('window.savedPreferenceRows.length')==0
 page.locator('#welcome-task-next').click();page.get_by_role('button',name='Try adding a race',exact=True).click()
 assert page.locator('#race-dialog').is_visible();page.keyboard.press('Escape');assert page.locator('#welcome-dialog').is_hidden();assert page.locator('#welcome-taskbar').is_visible()
 page.locator('#welcome-task-next').click();page.get_by_role('button',name='Try rearranging a section',exact=True).click()
 assert page.locator('body').evaluate("el=>el.classList.contains('arranging-sections')")
 page.locator('#dashboard-recap > [data-layout-tools] [data-layout-handle]').press('Home')
 page.wait_for_function("JSON.parse(localStorage.getItem('fixture-prefs-test-owner')).section_order.overview[0]==='overview-dashboard-recap'")
 assert not page.evaluate("JSON.parse(localStorage.getItem('fixture-prefs-test-owner')).onboarding_seen")
 page.locator('#welcome-task-next').click();assert page.locator('#training-view').is_visible()
 page.wait_for_function("JSON.parse(localStorage.getItem('fixture-prefs-test-owner')).onboarding_seen")
 assert page.locator('#welcome-taskbar').is_hidden();assert page.locator('.welcome-target').count()==0
 assert not page.locator('body').evaluate("el=>el.classList.contains('arranging-sections')")
 # Finishing later remains skippable and never claims an exercise was saved.
 page.locator('#how-to-use').click();page.locator('#welcome-next').click();page.locator('.welcome-try').click();page.locator('#welcome-task-skip').click();assert page.locator('#welcome-taskbar').is_hidden()
 # Account changes remove the old practice context and choices.
 page.locator('#how-to-use').click();page.locator('#welcome-next').click();page.locator('.welcome-try').click()
 page.evaluate("window.activeUser={id:'test-other',email:'other@example.invalid'};window.authChanged('SIGNED_IN',{user:window.activeUser,access_token:'synthetic'});")
 page.wait_for_function("document.getElementById('welcome-dialog').open&&document.getElementById('welcome-progress').textContent==='Step 1 of 6'")
 assert page.locator('#welcome-taskbar').is_hidden();assert page.locator('.welcome-target').count()==0
 assert page.locator('input[name=welcome-start][value=overview]').is_checked()
 page.locator('#welcome-skip').click()
 # Signup UI exercises only a local auth stub: no real messages or accounts.
 signup=b.new_page(viewport={'width':390,'height':844});signup.on('pageerror',lambda e:errors.append(str(e)))
 signup.add_init_script("window.signupCalls=[];window.failSignup=true;window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{},signUp:async values=>{window.signupCalls.push(values);if(window.holdSignup)await new Promise(resolve=>window.releaseSignup=resolve);return window.failSignup?{error:{message:'Fixture signup error'}}:{data:{session:null},error:null}}}})};")
 signup.route(re.compile('.*supabase-js.*'),lambda r:r.abort())
 signup.goto(base+'/',wait_until='networkidle');signup.locator('#get-started').click()
 assert signup.locator('#signup-progress').get_attribute('aria-valuenow')=='1'
 assert signup.locator('#password-label').is_hidden()
 signup.locator('#signup-email-next').click();assert signup.locator('#password-label').is_hidden()
 signup.locator('#auth-form [name=email]').fill('invalid');signup.locator('#signup-email-next').click();assert signup.locator('#password-label').is_hidden()
 signup.locator('#auth-form [name=email]').fill('onboarding-fixture@example.invalid');signup.locator('#auth-form [name=email]').press('Enter')
 assert signup.locator('#signup-progress').get_attribute('aria-valuenow')=='2';assert signup.evaluate('window.signupCalls.length')==0
 signup.locator('#signup-show-password').click();assert signup.locator('#auth-form [name=password]').get_attribute('type')=='text'
 signup.locator('#auth-form [name=password]').fill('short');signup.locator('#auth-submit').click();assert signup.evaluate('window.signupCalls.length')==0
 signup.locator('#signup-back').click();assert signup.locator('#auth-form [name=email]').input_value()=='onboarding-fixture@example.invalid'
 signup.locator('#signup-email-next').click();assert signup.locator('#auth-form [name=password]').get_attribute('type')=='password'
 signup.locator('#auth-form [name=password]').fill('fixture-only-password');signup.locator('#auth-submit').click()
 signup.wait_for_function("document.getElementById('auth-message').textContent==='Fixture signup error'");assert signup.locator('#signup-progress').get_attribute('aria-valuenow')=='2'
 signup.evaluate('window.failSignup=false');signup.locator('#auth-submit').click()
 signup.wait_for_function("document.getElementById('signup-progress').getAttribute('aria-valuenow')==='3'")
 assert signup.locator('#auth-form').is_hidden();assert signup.locator('#auth-form [name=password]').input_value()==''
 signup.locator('#signup-edit-email').click();assert signup.locator('#signup-progress').get_attribute('aria-valuenow')=='1'
 signup.locator('#signup-email-next').click();signup.locator('#auth-form [name=password]').fill('pending-fixture-password');signup.evaluate('window.holdSignup=true');signup.locator('#auth-submit').click();signup.wait_for_function('Boolean(window.releaseSignup)');assert signup.locator('#signup-back').is_disabled();assert signup.locator('#signup-show-password').is_disabled();signup.keyboard.press('Escape');signup.locator('#auth-button').click();signup.evaluate('window.releaseSignup()');signup.wait_for_function('!document.getElementById("auth-submit").disabled');assert signup.locator('#auth-title').inner_text()=='Welcome back.';assert signup.locator('#auth-submit').inner_text()=='Sign in';assert signup.locator('#auth-message').inner_text()=='';assert signup.locator('#password-label').is_visible();assert signup.locator('#signup-progress').is_hidden()
 signup.locator('#forgot-password').click();assert signup.locator('#password-label').is_hidden();assert signup.locator('#signup-controls').is_hidden()
 # Both guide and practice stay inside the mobile viewport, including dark/reduced motion.
 for width in [390,768]:
  page.set_viewport_size({'width':width,'height':900});page.locator('#how-to-use').click();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.locator('#welcome-next').click();page.locator('.welcome-try').click();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.locator('#welcome-task-skip').click()
 page.emulate_media(reduced_motion='reduce');page.locator('#theme-toggle').click();page.locator('#how-to-use').click();page.locator('#welcome-next').click();page.locator('.welcome-try').click()
 assert page.locator('.welcome-target').evaluate("el=>getComputedStyle(el).animationName")=='none';page.locator('#welcome-task-skip').click()
 assert not errors,errors
 print(json.dumps({'hands_on_actions':True,'no_sample_writes':True,'saved_rearrangement':True,'starting_path':True,'resume_skip_account_reset':True,'signup_validation_back_show_password_error_confirmation':True,'signin_recovery_unchanged':True,'mobile_dark_reduced_motion':True,'errors':errors}))
 b.close()
server.shutdown()
