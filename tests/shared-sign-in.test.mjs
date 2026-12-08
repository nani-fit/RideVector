import assert from 'node:assert/strict';
import test from 'node:test';
import {activityVectorCallback,validateActivityVectorRequest} from '../public/oauth/request.js';
import {identify} from '../lib/server.mjs';

const callback='https://wvflydwnfpfeqotfnenr.supabase.co/auth/v1/callback';
test('sign-in consent accepts only the configured ActivityVector callback and identity scopes',()=>{
 const request={authorization_id:'fixture',client:{name:'ActivityVector'},scope:'openid email',redirect_uri:callback};
 assert.doesNotThrow(()=>validateActivityVectorRequest(request,'fixture'));
 assert.equal(activityVectorCallback(callback+'?code=fixture&state=state'),callback+'?code=fixture&state=state');
 for(const value of ['https://example.invalid/auth/v1/callback',callback+'/extra',callback+'#fragment']){
  assert.throws(()=>activityVectorCallback(value),/not for ActivityVector/);
 }
 for(const value of [{scope:'openid email workout:read'},{client:{name:'Another client'}},{redirect_uri:callback+'?next=other'}]){
  assert.throws(()=>validateActivityVectorRequest({...request,...value},'fixture'),/not for ActivityVector/);
 }
});
test('a client OAuth token cannot enter direct RideVector account APIs', async()=>{
 const token='header.'+Buffer.from(JSON.stringify({client_id:'fixture'})).toString('base64url')+'.signature';
 await assert.rejects(()=>identify({headers:{authorization:'Bearer '+token}}),error=>error.status===401);
});
