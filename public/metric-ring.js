// A visible value and label accompany the decorative arc. Missing scores have no meter semantics.
export function metricRing({label,value,max=100,unit='%',color,displayValue}){
 const chart=document.createElement('div');
 chart.className='metric-ring'+(color?' metric-ring--'+color:'');
 const scored=Number.isFinite(value);
 const display=scored?(displayValue??Math.round(value*10)/10+unit):'—';
 if(scored){
  const position=Math.min(max,Math.max(0,value));
  chart.style.setProperty('--metric-progress',position/max*100+'%');
  chart.setAttribute('role','meter');
  chart.setAttribute('aria-label',label);
  chart.setAttribute('aria-valuemin','0');
  chart.setAttribute('aria-valuemax',String(max));
  chart.setAttribute('aria-valuenow',String(position));
  chart.setAttribute('aria-valuetext',unit?display:(Math.round(value*10)/10)+' out of '+max);
 }
 const face=document.createElement('div');
 face.className='metric-ring-face';
 if(scored)face.setAttribute('aria-hidden','true');
 const number=document.createElement('strong'),caption=document.createElement('span');
 number.textContent=display;
 caption.textContent=scored?label:label+' pending';
 face.append(number,caption);
 chart.append(face);
 return chart;
}
