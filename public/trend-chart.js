const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function trendSvg(buckets,{formatValue,formatLabel,unit}){
  if(!buckets.length)return {svg:'',label:'No periods to chart.'};
  const peak=Math.max(0,...buckets.map(bucket=>bucket.value));
  const max=Math.max(10,Math.ceil(peak/10)*10),height=178,spacing=590/buckets.length,width=Math.min(38,spacing*.65),labelStep=Math.max(1,Math.ceil(buckets.length/8));
  let svg='<svg viewBox="0 0 650 235" aria-hidden="true">';
  for(let i=0;i<5;i++){
    const y=15+i*height/4;
    svg+='<line x1="42" x2="639" y1="'+y+'" y2="'+y+'"/><text x="30" y="'+(y+4)+'" text-anchor="end">'+esc(formatValue(max*(1-i/4)))+'</text>';
  }
  buckets.forEach((bucket,index)=>{
    const bar=bucket.value/max*height,x=48+index*spacing+(spacing-width)/2;
    const title=formatLabel(bucket)+': '+formatValue(bucket.value)+' '+unit;
    svg+='<rect class="bar '+(index===buckets.length-1?'current':'')+'" x="'+x+'" y="'+(193-bar)+'" width="'+width+'" height="'+Math.max(bucket.value?1:0,bar)+'" rx="4"><title>'+esc(title)+'</title></rect>';
    if(index%labelStep===0||index===buckets.length-1)svg+='<text x="'+(x+width/2)+'" y="219" text-anchor="middle">'+esc(formatLabel(bucket))+'</text>';
  });
  return {svg:svg+'</svg>',label:buckets.map(bucket=>formatLabel(bucket)+': '+formatValue(bucket.value)+' '+unit).join('; ')};
}
