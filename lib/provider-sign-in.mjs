import {error,hash,origin} from './server.mjs';

export const trainingOrigin='https://train.nanisummit.app';
const host=(req)=>req.headers?.host?.toLowerCase();

export function providerSignIn(req,provider,legacyOrigin=origin){
 const enabled=(process.env.TRAININGVECTOR_OAUTH_PROVIDERS||'').split(',').map(value=>value.trim());
 const target=legacyOrigin===origin&&enabled.includes(provider)?trainingOrigin:legacyOrigin;
 if(host(req)!==new URL(target).host)return {url:target+'/#connections'};
 return {origin:target};
}

export function providerCallbackOrigin(req,legacyOrigin=origin){
 if(host(req)===new URL(legacyOrigin).host)return legacyOrigin;
 if(legacyOrigin===origin&&host(req)===new URL(trainingOrigin).host)return trainingOrigin;
 throw error('This provider callback must use a registered TrainingVector host.',400);
}

// Preserve legacy in-flight state digests. New state is valid only at the new origin.
export function providerStateHash(callbackOrigin,value,digest=hash){
 return digest(callbackOrigin===trainingOrigin?callbackOrigin+':'+value:value);
}
