/* Pure deterministic presentation of observations, forecast periods and calendar art. */
(function(root){
 const H=3600000,finite=v=>typeof v==="number"&&Number.isFinite(v);
 const pf=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",hour:"numeric",hourCycle:"h23"});
 function parts(t){return Object.fromEntries(pf.formatToParts(new Date(t)).map(p=>[p.type,p.value]))}
 function day(t){let p=parts(t);return p.year+"-"+p.month+"-"+p.day}
 function season(t){const m=+parts(t).month;return m>=3&&m<=5?"spring":m>=6&&m<=8?"summer":m>=9&&m<=11?"autumn":"winter"}
 function nearest(rows,target,field,tolerance=45*60000){
  return (rows||[]).filter(r=>finite(r[field])&&Math.abs(Date.parse(r.time)-target)<=tolerance).sort((a,b)=>Math.abs(Date.parse(a.time)-target)-Math.abs(Date.parse(b.time)-target))[0]||null;
 }
 function change(d,field,hours){
  const r=d?.current;if(!r||!finite(r[field]))return null;
  const target=Date.parse(r.time)-hours*H,p=nearest(d.history,target,field);
  return p?{delta:Math.round(r[field]-p[field]),time:p.time,value:p[field]}:null;
 }
 function yesterday(d){
  const r=d?.current;if(!r||!finite(r.temperature))return null;
  // Match prior local calendar date and clock time, within 45 minutes. Handles DST.
  const p=parts(r.time),date=new Date(Date.UTC(+p.year,+p.month-1,+p.day)-24*H),prevDay=date.toISOString().slice(0,10);
  const localMinutes=t=>{const d=new Date(t);const z=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",minute:"numeric",hourCycle:"h23"}).formatToParts(d);return 60*+z.find(x=>x.type==="hour").value+ +z.find(x=>x.type==="minute").value};
  const target=localMinutes(r.time);
  const a=(d.history||[]).filter(x=>finite(x.temperature)&&day(x.time)===prevDay&&Math.abs(localMinutes(x.time)-target)<=45).sort((a,b)=>Math.abs(localMinutes(a.time)-target)-Math.abs(localMinutes(b.time)-target))[0];
  return a?{delta:Math.round(r.temperature-a.temperature),time:a.time,value:a.temperature}:null;
 }
 function summary(d,mode){
  if(!["primary","backup"].includes(mode)||!d?.current)return {headline:"Waiting for a recent canyon reading",detail:"Weather trends will appear when a station reports. Older readings are labelled below.",temperature:null,wind:null,humidity:null,yesterday:null};
  const r=d.current,t=change(d,"temperature",3),w=change(d,"wind",3),h=change(d,"humidity",3),y=yesterday(d);
  const headline=finite(r.temperature)?(r.temperature<45?"A cool spell":r.temperature<60?"Cool conditions":r.temperature<75?"Mild conditions":r.temperature<90?"Warm conditions":"Hot conditions")+(mode==="backup"?" at North Lima Street":" in the canyon"):"Latest canyon observations";
  const phrases=[];
  if(t)phrases.push(t.delta>=2?"Temperatures have risen "+t.delta+"°F in about 3 hours":t.delta<=-2?"Temperatures have fallen "+Math.abs(t.delta)+"°F in about 3 hours":"Temperatures have been fairly steady");
  if(finite(r.wind))phrases.push(r.wind===0?"winds were calm at the last report":"wind was "+Math.round(r.wind)+" mph"+(w&&Math.abs(w.delta)>=2?(w.delta>0?", stronger than earlier":", lighter than earlier"):""));
  // Only describe recorded six-hour range when all six hourly bins have reports.
  const anchor=Math.floor(Date.parse(r.time)/H)*H,recent=(d.history||[]).filter(x=>finite(x.wind)&&Date.parse(x.time)>=anchor-6*H&&Date.parse(x.time)<anchor);
  const bins=new Set(recent.map(x=>Math.floor(Date.parse(x.time)/H)));
  const windIndex=phrases.findIndex(p=>p.startsWith("wind"));if(windIndex>=0&&bins.size===6&&recent.every(x=>x.wind<10))phrases[windIndex]="all reported winds in the past six completed hours were below 10 mph";
  if(h&&Math.abs(h.delta)>=3)phrases.push("humidity "+(h.delta>0?"rose ":"fell ")+Math.abs(h.delta)+" percentage points");
  const body=phrases.length?phrases.join("; ")+".":"Only the reported values below are available.";
  return {headline,detail:body[0].toUpperCase()+body.slice(1),temperature:t,wind:w,humidity:h,yesterday:y};
 }
 function outlook(f,now){
  const groups=[{name:"Morning",min:6,max:12,target:9},{name:"Afternoon",min:12,max:18,target:15},{name:"Evening",min:18,max:24,target:20}];
  const today=day(now),age=now-Date.parse(f?.issued);
  const valid=f?.periods&&Number.isFinite(age)&&age<=12*H&&age>=-300000;
  const periods=valid?f.periods.filter(r=>Date.parse(r.end)>now&&day(r.start)===today):[];
  return groups.map(g=>{
   const rows=periods.filter(r=>+parts(r.start).hour>=g.min&&+parts(r.start).hour<g.max).sort((a,b)=>Math.abs(+parts(a.start).hour-g.target)-Math.abs(+parts(b.start).hour-g.target));
   return {...g,period:rows[0]||null,past:+parts(now).hour>=g.max};
  });
 }
 function icon(desc,at){
  const s=String(desc).toLowerCase();
  if(/thunder/.test(s))return "storm";if(/snow|sleet|ice/.test(s))return "snow";if(/rain|shower|drizzle/.test(s))return "rain";if(/fog|haze/.test(s))return "fog";if(/cloud|overcast/.test(s))return /partly|mostly sunny/.test(s)?"partial":"cloud";
  if(/sunny|clear/.test(s))return +parts(at).hour>=18||+parts(at).hour<6?"moon":"sun";
  return "unknown";
 }
 function moon(now){
  const age=(((now-Date.UTC(2000,0,6,18,14))/86400000)%29.530588853+29.530588853)%29.530588853;
  const fraction=age/29.530588853,index=Math.round(fraction*8)%8;
  return {label:["New moon","Waxing crescent","First quarter","Waxing gibbous","Full moon","Waning gibbous","Last quarter","Waning crescent"][index],illumination:Math.round(50*(1-Math.cos(2*Math.PI*fraction))),waxing:fraction<.5};
 }
 root.FoothillExperience={season,summary,yesterday,change,outlook,icon,moon,parts,day};
})(globalThis);
