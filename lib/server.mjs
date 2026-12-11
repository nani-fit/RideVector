import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
export const origin='https://ridevector.app';
// Keep the existing Strava webhook subscription stable while browser callbacks use the custom domain.
const webhookOrigin='https://cyclingdata.vercel.app';
export const configured=()=>Boolean(process.env.STRAVA_CLIENT_ID&&process.env.STRAVA_CLIENT_SECRET);
export const supabaseURL=()=>process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
export const serviceKey=()=>process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
export function error(message,status=400){return Object.assign(new Error(message),{status});}
export function json(res,status,data){res.setHeader('Cache-Control','no-store');res.status(status).json(data);}
export function method(req,allowed){if(!allowed.includes(req.method))throw error('Method not allowed.',405);}
function isOAuthClientToken(token){
 try{
  const claims=JSON.parse(Buffer.from(token.split('.')[1]||'','base64url').toString('utf8'));
  return claims&&Object.hasOwn(claims,'client_id');
 }catch{return false;}
}
export async function identify(req){const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];if(!token||isOAuthClientToken(token))throw error('Sign in directly to RideVector to manage your activities.',401);const r=await fetch(supabaseURL()+'/auth/v1/user',{headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});if(!r.ok)throw error('Your session expired. Please sign in again.',401);return (await r.json()).id;}
export async function db(path,{method='GET',body,prefer='return=representation',timeoutMs=10000}={}){if(!supabaseURL()||!serviceKey())throw error('The database connection is not configured.',503);const key=serviceKey(),headers={apikey:key,'Content-Type':'application/json',Prefer:prefer};if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;const r=await fetch(supabaseURL()+'/rest/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs)});if(!r.ok){console.error('Database request failed',r.status,path.split('?')[0]);throw error('Could not save your ride data. Please retry.',502);}return r.status===204||r.headers.get('content-length')==='0'?null:await r.json();}
export const hash=s=>createHash('sha256').update(s).digest('hex');
export const randomState=()=>randomBytes(32).toString('hex');
export function same(a,b){return typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
export function stateCookie(req){return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('cyclingdata_oauth='))?.slice('cyclingdata_oauth='.length);}
export const cookie=(value,maxAge)=>'cyclingdata_oauth='+value+'; Path=/api/strava/callback; HttpOnly; Secure; SameSite=Lax; Max-Age='+maxAge;
export async function tokenRequest(fields){const r=await fetch('https://www.strava.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:process.env.STRAVA_CLIENT_ID,client_secret:process.env.STRAVA_CLIENT_SECRET,...fields}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw error('Strava authorization could not be completed. Please reconnect.',r.status===400||r.status===401?401:502);return r.json();}
export async function connection(userId){return (await db('strava_connections?user_id=eq.'+encodeURIComponent(userId)+'&select=*'))?.[0];}
export async function access(c){if(c.expires_at>Date.now()/1000+90)return c.access_token;const fresh=await tokenRequest({grant_type:'refresh_token',refresh_token:c.refresh_token});await db('strava_connections?user_id=eq.'+c.user_id,{method:'PATCH',body:{access_token:fresh.access_token,refresh_token:fresh.refresh_token,expires_at:fresh.expires_at}});return fresh.access_token;}
export async function strava(path,token){const r=await fetch('https://www.strava.com/api/v3/'+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});if(!r.ok)throw error(r.status===429?'Strava’s rate limit was reached. Please try again later.':r.status===401?'Strava authorization expired. Disconnect and reconnect.':'Strava could not load your activities.',r.status===404?404:r.status===401?401:502);return r.json();}
const cyclingTypes=new Set(['Ride','VirtualRide','MountainBikeRide','GravelRide','EBikeRide','EMountainBikeRide','Handcycle','Velomobile']);
export function rideFromActivity(a,userId){
 if(!cyclingTypes.has(a.sport_type||a.type))return null;
 const indoor=a.trainer===true||(a.sport_type||a.type)==='VirtualRide';
 const optional=(value,max)=>value==null?null:Number.isFinite(value)&&value>=0&&value<=max?value:NaN;
 let distance=optional(a.distance,10000000),elevation=optional(a.total_elevation_gain,100000);
 const duration=indoor&&!(a.moving_time>0)?a.elapsed_time:a.moving_time;
 if(indoor&&distance===0)distance=null;
 if(Number.isNaN(distance)||(!indoor&&distance===null)||Number.isNaN(elevation)||(!indoor&&elevation===null)||!Number.isFinite(duration)||duration<0||duration>604800||(indoor&&Math.round(duration)<1)||!Number.isFinite(Date.parse(a.start_date))||!Number.isSafeInteger(a.id)||a.id<=0)return null;
 return {user_id:userId,name:String(a.name||'Strava ride').slice(0,160),started_at:a.start_date,indoor,distance_m:distance,elevation_m:elevation??0,duration_s:Math.round(duration),source:'strava',source_id:String(a.id)};
}
export async function removeConnection(userId){await db('training_workouts?user_id=eq.'+userId+'&source=eq.strava',{method:'DELETE'});await db('rides?user_id=eq.'+userId+'&source=eq.strava',{method:'DELETE'});await db('strava_connections?user_id=eq.'+userId,{method:'DELETE'});}
export const verifyToken=()=>hash('cyclingdata-webhook:'+process.env.STRAVA_CLIENT_SECRET);
export async function ensureWebhook(){const query=new URLSearchParams({client_id:process.env.STRAVA_CLIENT_ID,client_secret:process.env.STRAVA_CLIENT_SECRET});const r=await fetch('https://www.strava.com/api/v3/push_subscriptions?'+query,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw error('Could not verify the Strava webhook configuration.',502);const existing=await r.json();const callback=webhookOrigin+'/api/strava/webhook';let subscription=existing.find(s=>s.callback_url===callback);if(!subscription){if(existing.length)throw error('This Strava API app has a webhook for another website. Use a dedicated RideVector Strava app.',409);const created=await fetch('https://www.strava.com/api/v3/push_subscriptions',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:process.env.STRAVA_CLIENT_ID,client_secret:process.env.STRAVA_CLIENT_SECRET,callback_url:callback,verify_token:verifyToken()}),signal:AbortSignal.timeout(15000)});if(!created.ok)throw error('Could not register Strava notifications. Please retry connecting.',502);subscription=await created.json();}await db('strava_app_state?on_conflict=id',{method:'POST',body:{id:1,subscription_id:subscription.id},prefer:'resolution=merge-duplicates,return=representation'});}
export function route(fn){return async(req,res)=>{try{await fn(req,res);}catch(e){console.error('RideVector request error',e.status||500,e.name);json(res,e.status||500,{error:e.status?e.message:'Something went wrong. Please retry.'});}};}

