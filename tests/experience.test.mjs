import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pageSections,safeSection,sectionForCard,refreshedCopy} from '../public/experience-model.js';
const node=(key,id='',classes=[])=>({dataset:{layoutKey:key},id,classList:{contains:name=>classes.includes(name)}});
test('all primary pages have focused sections and invalid selections fall back safely',()=>{
 assert.deepEqual(Object.keys(pageSections).sort(),['coach','connections','overview','races','rides','training']);
 for(const [view,sections] of Object.entries(pageSections)){assert.ok(refreshedCopy[view]);assert.equal(safeSection(view,'invalid'),sections[0][0]);for(const [key] of sections)assert.equal(safeSection(view,key),key);}
 assert.equal(safeSection('unknown','bad'),undefined);
});
test('focused pages keep settings and historical detail out of the primary reading path',()=>{
 assert.equal(sectionForCard('overview',node('overview-your-riding-numbers')),'now');
 assert.equal(sectionForCard('overview',node('overview-dashboard-records','dashboard-records')),'trends');
 assert.equal(sectionForCard('overview',node('overview-recent-rides')),'journal');
 assert.equal(sectionForCard('training',node('','workouts-panel')),'history');
 assert.equal(sectionForCard('training',node('','', ['calendar-card'])),'calendar');
 assert.equal(sectionForCard('training',node('','training-recap')),'insights');
 assert.equal(sectionForCard('training',node('','zones-panel')),'settings');
 assert.equal(sectionForCard('connections',node('','',['upload-info'])),'files');
 assert.equal(sectionForCard('connections',node('','',['connection-card'])),'providers');
});
