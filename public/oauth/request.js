const callback = 'https://wvflydwnfpfeqotfnenr.supabase.co/auth/v1/callback';

export function isAuthorizationId(value) {
 return typeof value==='string'&&/^[A-Za-z0-9]{32}$/.test(value);
}

export function activityVectorCallback(value, allowResponseParams=true) {
 const url=new URL(value);
 if(url.origin+url.pathname!==callback||url.username||url.password||url.hash||
    (!allowResponseParams&&url.search)){
  throw Error('This sign-in request is not for ActivityVector.');
 }
 return url.href;
}

export function validateActivityVectorRequest(data,id) {
 const scopes=new Set(String(data.scope||'').split(/\s+/).filter(Boolean));
 if(data.authorization_id!==id||data.client?.name!=='ActivityVector'||
    !scopes.has('openid')||!scopes.has('email')||[...scopes].some(scope=>!['openid','email','profile'].includes(scope))){
  throw Error('This sign-in request is not for ActivityVector.');
 }
 activityVectorCallback(data.redirect_uri,false);
}
