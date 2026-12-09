import {miles} from './units.js';
import {formatRidingTime} from './riding-time.js';
import {sports} from './workouts.js';
import {trendSvg} from './trend-chart.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sportName=sport=>sport==='cycling'?'Cycling':sports[sport]||'Workout';
const paceText=seconds=>{const rounded=Math.round(seconds);return Math.floor(rounded/60)+':'+String(rounded%60).padStart(2,'0');};
const numberText=(value,digits=0)=>Number(value).toLocaleString(undefined,{maximumFractionDigits:digits});
function change(current,previous,comparison,noun){
  if(!comparison)return '';
  if(!previous)return current?'Your '+noun+' in this period':'No '+noun+' recorded in this period';
  const diff=(current-previous)/previous*100;
  return (diff>=0?'↗ ':'↘ ')+Math.round(Math.abs(diff))+'% vs. '+comparison;
}
function paceNote(current,previous,comparison){
  if(current==null)return 'No measured distance in this period';
  if(!comparison||previous==null)return 'From runs with a recorded distance';
  const diff=(current-previous)/previous*100;
  return Math.round(Math.abs(diff))+'% '+(diff<0?'faster':diff>0?'slower':'the same')+' vs. '+comparison;
}
function card(label,icon,value,note){
  return `<article class="stat"><div><span>${esc(label)}</span><span class="stat-icon" aria-hidden="true">${icon}</span></div><h3>${value}</h3><p>${esc(note)}</p></article>`;
}
function bucketLabel(bucket,grouping){
  if(grouping==='monthly')return bucket.date.toLocaleDateString(undefined,{month:'short'});
  if(grouping==='daily')return bucket.date.toLocaleDateString(undefined,{weekday:'short'});
  return bucket.date.toLocaleDateString(undefined,{month:'short',day:'numeric'});
}
export function trainingDashboardMarkup(scope,{mode}){
  const running=mode==='run',comparison=scope.range.comparison,previous=scope.previous;
  const distanceNote=[change(scope.totals.distance,previous?.distance,comparison,'distance'),scope.unmeasured?(scope.unmeasured===1?'1 run without recorded distance':scope.unmeasured+' runs without recorded distance'):''].filter(Boolean).join(' · ');
  const cards=running?[
    card('RUNS','↗',esc(scope.rows.length),change(scope.rows.length,previous?previous.count:0,comparison,'runs')||'Runs in view'),
    card('DISTANCE','↔',numberText(miles(scope.totals.distance),1)+' <small>mi</small>',distanceNote||'Measured distance'),
    card('RECORDED TIME','◷',esc(formatRidingTime(scope.totals.duration)),change(scope.totals.duration,previous?.duration,comparison,'time')||'Includes runs without distance'),
    card('AVERAGE PACE','⏱',scope.pace==null?'—':paceText(scope.pace)+' <small>/mi</small>',paceNote(scope.pace,previous?.pace,comparison))
  ]:[
    card('RECORDED TIME','◷',esc(formatRidingTime(scope.totals.duration)),change(scope.totals.duration,previous?.duration,comparison,'time')||'Time in view'),
    card('ACTIVE DAYS','▦',esc(scope.activeDays),change(scope.activeDays,previous?.activeDays,comparison,'active days')||'Days with a workout'),
    card('ACTIVITIES','◎',esc(scope.rows.length),change(scope.rows.length,previous?previous.count:0,comparison,'activities')||'Sessions in view'),
    card('ACTIVITY TYPES','＋',esc(scope.typeCount),scope.typeCount?(scope.typeCount===1?'1 sport in this view':scope.typeCount+' sports in this view'):'No sports in this view')
  ];
  const displayed=running?scope.buckets.map(bucket=>({...bucket,value:miles(bucket.value*1000)})):scope.buckets;
  const unit=running?'mi':'min';
  const chart=trendSvg(displayed,{unit,formatValue:value=>numberText(value,running?1:0),formatLabel:bucket=>bucketLabel(bucket,scope.range.grouping)});
  const grouping=scope.range.grouping[0].toUpperCase()+scope.range.grouping.slice(1);
  const aside=running?`<article class="card"><div class="card-head"><div><h2>Run records</h2><p>From the ${esc(scope.range.label.toLowerCase())} selection.</p></div></div><div class="record-list">${recordButton('Longest run',scope.records.longestDistance,scope.records.longestDistance?numberText(miles(scope.records.longestDistance.distance_m),2)+' mi':'')}${recordButton('Longest recorded time',scope.records.longestTime,scope.records.longestTime?formatRidingTime(scope.records.longestTime.duration_s):'')}</div></article>`
    :`<article class="card"><div class="card-head"><div><h2>Time by sport</h2><p>Ranked by recorded time in this selection.</p></div></div>${scope.sports.length?`<ol class="sport-rank">${scope.sports.map(entry=>`<li><span>${esc(sportName(entry.sport))}</span><strong>${esc(formatRidingTime(entry.duration))}</strong><small>${esc(entry.count)} ${entry.count===1?'session':'sessions'}</small></li>`).join('')}</ol>`:'<p class="empty-state">No activities in this selection.</p>'}</article>`;
  return `<div class="stats">${cards.join('')}</div><div class="chart-grid"><article class="card progress-card"><div class="card-head"><div><h2>${running?'Distance':'Recorded time'}</h2><p>${esc(running?'Distance':'Recorded time')} · ${esc(scope.range.label.toLowerCase())}</p></div><span class="pill">${esc(grouping)} · ${unit}</span></div><div class="chart" role="img" aria-label="${esc(scope.range.label+'. '+chart.label)}">${chart.svg}</div><div class="chart-footer"><span><i></i> ${esc(grouping)} ${running?'distance':'time'}</span><span>${running?'Runs without distance stay out of this chart.':'Each sport in the current filter is included.'}</span></div></article>${aside}</div>`;
}
function recordButton(label,row,value){
  if(!row)return `<p class="record-empty">${esc('No '+label.toLowerCase()+' in this selection.')}</p>`;
  return `<button type="button" class="record-link" data-workout="${esc(row.id)}"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(row.name)}</small></button>`;
}
