import {createRideVectorAuthClient} from '../ridevector-auth.js';
import {validateActivityVectorRequest, activityVectorCallback} from './request.js';

const authorizationId = new URLSearchParams(location.search).get('authorization_id');
const status = document.getElementById('consent-status');
const form = document.getElementById('consent-sign-in');
const decision = document.getElementById('consent-decision');
const approve = document.getElementById('approve-consent');
const deny = document.getElementById('deny-consent');
const returnLink = document.getElementById('return-to-activity');
let client;
let handling = false;

function fail(message) {
 status.textContent=message;
 form.hidden=true;
 decision.hidden=true;
 returnLink.hidden=false;
}

async function showRequest(account) {
 const {data,error} = await client.auth.oauth.getAuthorizationDetails(authorizationId);
 if(error||!data)throw Error('This sign-in request expired. Start again from ActivityVector.');
 if(data.redirect_url){
  location.replace(activityVectorCallback(data.redirect_url));
  return;
 }
 validateActivityVectorRequest(data,authorizationId);
 status.textContent='';
 form.hidden=true;
 returnLink.hidden=true;
 document.getElementById('consent-email').textContent='Continue as '+account.email;
 decision.hidden=false;
}

async function load() {
 if(!authorizationId||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(authorizationId)){
  fail('This sign-in link is missing or invalid.');
  return;
 }
 if(!window.supabase){
  fail('RideVector sign-in could not load. Try again from ActivityVector.');
  return;
 }
 client=createRideVectorAuthClient();
 const {data,error}=await client.auth.getUser();
 if(!error&&data.user){
  await showRequest(data.user);
 }else{
  status.textContent='';
  form.hidden=false;
  returnLink.hidden=false;
 }
}

form.addEventListener('submit',async event=>{
 event.preventDefault();
 const button=form.querySelector('button');
 if(handling)return;
 handling=true;
 button.disabled=true;
 status.textContent='Signing in…';
 try{
  const fields=new FormData(form);
  const {data,error}=await client.auth.signInWithPassword({email:fields.get('email'),password:fields.get('password')});
  if(error||!data.user){
   status.textContent='Could not sign in. Check your email and password, or reset your password in RideVector.';
   return;
  }
  form.reset();
  try{await showRequest(data.user);}catch(error){fail(error.message);}
 }catch{
  status.textContent='Sign-in could not finish. Please try again.';
 }finally{
  handling=false;
  button.disabled=false;
 }
});

async function answer(allow) {
 if(handling||decision.hidden)return;
 handling=true;
 approve.disabled=deny.disabled=true;
 try{
  const action=allow?'approveAuthorization':'denyAuthorization';
  const {data,error}=await client.auth.oauth[action](authorizationId,{skipBrowserRedirect:true});
  if(error||!data?.redirect_url)throw Error('This sign-in request expired. Start again from ActivityVector.');
  location.replace(activityVectorCallback(data.redirect_url));
 }catch(error){
  fail(error.message);
 }finally{
  handling=false;
  approve.disabled=deny.disabled=false;
 }
}

approve.onclick=()=>answer(true);
deny.onclick=()=>answer(false);
load().catch(error=>fail(error.message));
