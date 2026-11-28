import assert from 'node:assert/strict';
import {test} from 'node:test';
import {orderedKeys,moveKey,cleanPreferences,tourSteps} from '../public/workspace-model.js';
test('saved orders ignore duplicate, removed, invalid and selector-like keys; new sections remain visible',()=>{
 const defaults=['recap','rides','training'];assert.deepEqual(orderedKeys(['training','training','#account',null,'removed','rides'],defaults),['training','rides','recap']);
 for(const value of [null,{},'training',7])assert.deepEqual(orderedKeys(value,defaults),defaults);
});
test('moving handles boundaries without losing sections or mutating saved input',()=>{
 const order=['a','b','c'];assert.deepEqual(moveKey(order,'b',0),['b','a','c']);assert.deepEqual(moveKey(order,'a',99),['b','c','a']);assert.deepEqual(moveKey(order,'c',-10),['c','a','b']);assert.deepEqual(moveKey(order,'missing',1),order);assert.deepEqual(order,['a','b','c']);
});
test('preferences are projected into known groups and onboarding uses a strict boolean',()=>{
 const groups={overview:['a','b'],training:['c','d']};const value=cleanPreferences({section_order:{overview:['b','bad'],training:['d'],unknown:['x']},onboarding_seen:'true'},groups);
 assert.deepEqual(value,{section_order:{overview:['b','a'],training:['d','c']},onboarding_seen:false});assert.equal(cleanPreferences({onboarding_seen:true},groups).onboarding_seen,true);
});
test('tour covers existing workflows without claiming Garmin direct sync or unrecorded metrics',()=>{
 assert.equal(tourSteps.length,6);for(const step of tourSteps){assert.ok(['overview','connections','training','races','coach'].includes(step.view));assert.ok(step.title&&step.text);}
 assert.ok(tourSteps.some(step=>step.text.includes('Strava is optional')));assert.ok(tourSteps.some(step=>step.text.includes('direct Garmin sync is not available')));assert.ok(tourSteps.some(step=>step.text.includes('Restore default order')));
});
