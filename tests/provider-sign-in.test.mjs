import assert from 'node:assert/strict';
import {test} from 'node:test';
import {origin,hash} from '../lib/server.mjs';
import {providerSignIn,providerCallbackOrigin,providerStateHash,trainingOrigin} from '../lib/provider-sign-in.mjs';

const request=value=>({headers:{host:new URL(value).host}});

test('rollout selects individual providers without changing preview or existing callbacks',t=>{
 const previous=process.env.TRAININGVECTOR_OAUTH_PROVIDERS;
 t.after(()=>{
  if(previous===undefined)delete process.env.TRAININGVECTOR_OAUTH_PROVIDERS;
  else process.env.TRAININGVECTOR_OAUTH_PROVIDERS=previous;
 });
 delete process.env.TRAININGVECTOR_OAUTH_PROVIDERS;
 assert.deepEqual(providerSignIn(request(trainingOrigin),'whoop'),{url:origin+'/#connections'});
 process.env.TRAININGVECTOR_OAUTH_PROVIDERS='whoop, google-health';
 assert.deepEqual(providerSignIn(request(trainingOrigin),'whoop'),{origin:trainingOrigin});
 assert.deepEqual(providerSignIn(request(origin),'whoop'),{url:trainingOrigin+'/#connections'});
 assert.deepEqual(providerSignIn(request(origin),'wahoo'),{origin});
 const preview='https://preview.example';
 assert.deepEqual(providerSignIn(request(preview),'google-health',preview),{origin:preview});
 assert.equal(providerCallbackOrigin(request(preview),preview),preview);
 assert.equal(providerCallbackOrigin(request(origin)),origin);
 delete process.env.TRAININGVECTOR_OAUTH_PROVIDERS;
 assert.equal(providerCallbackOrigin(request(trainingOrigin)),trainingOrigin);
 assert.throws(()=>providerCallbackOrigin({headers:{host:'train.nanisummit.app.evil.example','x-forwarded-host':'train.nanisummit.app'}}),{status:400});
});

test('new OAuth state is host-bound and the stored legacy digest is preserved',()=>{
 const state='fixture-state';
 assert.equal(providerStateHash(origin,state),hash(state));
 assert.notEqual(providerStateHash(trainingOrigin,state),hash(state));
 assert.equal(providerStateHash(trainingOrigin,state),hash(trainingOrigin+':'+state));
});
