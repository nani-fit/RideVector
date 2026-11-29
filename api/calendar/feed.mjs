import {route,method} from '../../lib/server.mjs';
import {authorizeCalendar,calendarData} from '../../lib/calendar.mjs';
import {buildCalendarICS} from '../../lib/calendar-ics.mjs';
export default route(async(req,res)=>{
 method(req,['GET','HEAD']);const {id,includeWorkouts}=await authorizeCalendar(req.query);
 const ics=buildCalendarICS(await calendarData(id,includeWorkouts));
 res.setHeader('Content-Type','text/calendar; charset=utf-8');res.setHeader('Content-Disposition','inline; filename="ridevector.ics"');res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');
 res.status(200).send(req.method==='HEAD'?'':ics);
});
