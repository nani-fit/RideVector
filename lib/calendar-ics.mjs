import {calendarEntries} from './calendar-entries.mjs';

const clean=x=>String(x??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'');
export const icsText=x=>clean(x).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
export function foldICS(line){
 const output=[];let current='',bytes=0;
 for(const char of line){const size=Buffer.byteLength(char);if(bytes+size>75){output.push(current);current=' ';bytes=1;}current+=char;bytes+=size;}output.push(current);return output.join('\r\n');
}
const stamp=d=>new Date(d).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
const day=d=>d.replaceAll('-','');
export function buildCalendarICS({now=new Date(),...data}){
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//RideVector//Training Calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:RideVector training','REFRESH-INTERVAL;VALUE=DURATION:PT1H','X-PUBLISHED-TTL:PT1H'];
 for(const {kind,id,title,start,end,description,allDay} of calendarEntries(data)){
  const dateProperty=allDay?';VALUE=DATE':'',format=allDay?day:stamp;
  lines.push('BEGIN:VEVENT','UID:'+icsText(kind+'-'+id)+'@ridevector.app','DTSTAMP:'+stamp(now),'DTSTART'+dateProperty+':'+format(start),'DTEND'+dateProperty+':'+format(end),'SUMMARY:'+icsText(title),'DESCRIPTION:'+icsText(description),'CLASS:PRIVATE','TRANSP:TRANSPARENT','END:VEVENT');
 }
 lines.push('END:VCALENDAR');return lines.map(foldICS).join('\r\n')+'\r\n';
}
