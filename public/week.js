/* Forecast-only visualizations. NWS 12-hour high and following-night low
   remain official period values; unavailable periods are never fabricated. */
"use strict";
const FoothillWeek=(()=>{
 const $=id=>document.getElementById(id),has=n=>typeof n==="number"&&Number.isFinite(n),H=3600000;
 const pt=(t,opts)=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",...opts}).format(new Date(t));
 const calendar=t=>FoothillExperience.day(t),dayDate=s=>new Date(s+"T12:00:00Z"),add=(s,n)=>new Date(+dayDate(s)+n*86400000).toISOString().slice(0,10);
 const dayLabel=s=>new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric"}).format(dayDate(s));
 const weekday=s=>new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short"}).format(dayDate(s));
 let selected=null,last=null,key="";
 const wind=p=>has(p?.windLow)&&has(p?.windHigh)?(p.windLow===p.windHigh?p.windLow:p.windLow+"–"+p.windHigh)+" mph"+(p.windDirection&&p.windDirection!=="VRB"?" from "+p.windDirection:""):"Wind not reported";
 const rain=p=>has(p?.rainChance)?Math.round(p.rainChance)+"% rain chance":"Rain chance not reported";
 const temp=p=>has(p?.temperature)?Math.round(p.temperature)+"°":"—";
 function available(f,now){const age=now-Date.parse(f?.issued);return Array.isArray(f?.periods)&&f.periods.length&&age>=-300000&&age<=12*H&&!["waiting","unavailable"].includes(f.state)}
 function icon(desc,period){
  const kind=desc?FoothillExperience.icon(desc,period?.start||Date.now()):"unknown",svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 48 48");svg.setAttribute("aria-hidden","true");svg.classList.add("week-icon");
  const sun='<circle cx="24" cy="24" r="10" fill="#e0b04d" stroke="#a77a36" stroke-width="1.5"/><path d="M24 3v7m0 28v7M3 24h7m28 0h7M9 9l5 5m20 20 5 5M39 9l-5 5M9 39l5-5" stroke="#ba8a3c" stroke-width="2.1" stroke-linecap="round"/>';
  const cloud='<path d="M11 34a8 8 0 1 1 1-15 11 11 0 0 1 22 3 7 7 0 0 1 3 12Z" fill="#adc2c2" stroke="#618184" stroke-width="1.6"/>';
  const moon='<path d="M35 35A17 17 0 0 1 18 7a17 17 0 1 0 17 28Z" fill="#d6b76e" stroke="#a88945" stroke-width="1.5"/>';
  const smallCloud='<path d="M14 36a8 8 0 1 1 1-15 10 10 0 0 1 17 4 6 6 0 0 1 5 11Z" fill="#e9e8d6" stroke="#768e89" stroke-width="1.6"/>';
  svg.innerHTML=kind==="sun"?sun:kind==="moon"?moon:kind==="partial"?'<circle cx="16" cy="16" r="9" fill="#d9ad53" stroke="#b58c3e"/>'+smallCloud:kind==="cloud"?cloud:kind==="rain"?cloud+'<path d="m15 37-3 7m12-7-3 7m12-7-3 7" stroke="#4a849b" stroke-width="2.5" stroke-linecap="round"/>':kind==="storm"?cloud+'<path d="m26 29-9 12h7l-3 6 14-12h-8l2-6Z" fill="#c9a145"/>':kind==="snow"?cloud+'<path d="M18 36v9m-4-7 8 5m-8 0 8-5m12-2v9m-4-7 8 5m-8 0 8-5" fill="none" stroke="#628897" stroke-width="1.8"/>':kind==="fog"?'<path d="M7 14h34M3 24h42M8 34h32" stroke="#799796" stroke-width="3.5" stroke-linecap="round"/>':'<path d="M14 24h20" stroke="#aeb3a3" stroke-width="3" stroke-linecap="round"/>';
  return svg;
 }
 function render(f,now,demo,interrupted){
  const root=$("weekGrid");if(!root)return;
  last={f,now,demo,interrupted};const daily=f?.daily,good=available(daily,now),hourGood=available(f,now),today=calendar(now);
  const days=Array.from({length:7},(_,i)=>({date:add(today,i),day:null,night:null}));
  if(good)for(const p of daily.periods){
   if(Date.parse(p.end)<=now||typeof p.daytime!=="boolean")continue;
   let d=calendar(p.start);if(!p.daytime&&+FoothillExperience.parts(p.start).hour<6)d=add(d,-1);
   const target=days.find(x=>x.date===d);if(target)target[p.daytime?"day":"night"]=p;
  }
  const any=days.some(x=>x.day||x.night),first=days.find(x=>x.day||x.night);
  if(!selected||!days.some(x=>x.date===selected&&(x.day||x.night)))selected=first?.date||today;
  const valid=days.flatMap(d=>[d.day,d.night].filter(Boolean).map(p=>p.temperature)).filter(has),min=d3.min(valid)??40,max=d3.max(valid)??80;
  const scale=d3.scaleLinear([min-3,max+3],[100,0]);const signature=JSON.stringify([days,selected,demo,interrupted,daily?.state]);
  $("weekUnavailable").hidden=any;
  $("weekUnavailable").textContent="The seven-day forecast is temporarily unavailable. "+(hourGood?"Today's available hourly outlook is shown below.":"Check the official NWS forecast.");
  $("weekDetail").hidden=!any;
  $("weekGrid").hidden=!any;
  $("outlookGrid").hidden=any; // legacy three-period outlook is a graceful fallback.
  if(!any){root.replaceChildren();key="";$("weekState").textContent="Forecast unavailable";return}
  if(signature!==key){
   key=signature;root.replaceChildren();
   for(const [i,d] of days.entries()){
    const b=document.createElement("button");b.type="button";b.className="week-day";b.dataset.date=d.date;b.setAttribute("aria-pressed",String(d.date===selected));
    const label=document.createElement("strong");label.className="week-day-name";label.textContent=i===0?"Today":weekday(d.date);
    const sub=document.createElement("span");sub.className="week-date";sub.textContent=Number(d.date.slice(-2));
    const p=d.day||d.night,desc=document.createElement("span");desc.className="week-description";desc.textContent=p?p.description:"No period";
    b.append(label,sub,icon(p?.description,p),desc);
    const range=document.createElement("div");range.className="week-range";
    const high=document.createElement("span"),low=document.createElement("span");high.className="week-hi";low.className="week-lo";high.textContent=temp(d.day);low.textContent=temp(d.night);
    high.setAttribute("aria-label","Daytime "+temp(d.day));low.setAttribute("aria-label","Following night "+temp(d.night));
    const track=document.createElement("div");track.className="week-range-track";
    const line=document.createElement("i");
    if(d.day&&d.night&&has(d.day.temperature)&&has(d.night.temperature)){const a=scale(d.day.temperature),z=scale(d.night.temperature);line.style.top=Math.min(a,z)+"%";line.style.height=Math.max(3,Math.abs(z-a))+"%";}
    else if(has(p?.temperature)){line.style.top=scale(p.temperature)+"%";line.style.height="4px";line.className="single-value"}
    else line.hidden=true;track.append(line);range.append(high,track,low);b.append(range);
    const pop=document.createElement("span");pop.className="week-pop";pop.textContent=has(p?.rainChance)?Math.round(p.rainChance)+"% rain":"—";b.append(pop);
    b.setAttribute("aria-label",dayLabel(d.date)+": "+(p?p.description:"No forecast")+", daytime "+temp(d.day)+", following night "+temp(d.night)+", "+rain(p));
    b.disabled=!p;b.onclick=()=>{selected=d.date;key="";render(f,now,demo,interrupted);$("weekGrid").querySelector('[data-date="'+selected+'"]')?.focus({preventScroll:true})};root.append(b)
   }
  }
  const active=days.find(d=>d.date===selected),p=active?.day||active?.night;
  $("weekSelectedTitle").textContent=dayLabel(selected);
  const details=$("weekSelectedPeriods");details.replaceChildren();
  for(const [label,period] of [["Daytime",active?.day],["Following night",active?.night]]){
   const line=document.createElement("div");line.className="week-period-detail";let title=document.createElement("strong"),text=document.createElement("span");title.textContent=label+(period?" · "+temp(period)+"F":"");text.textContent=period?period.description+" · "+rain(period)+" · "+wind(period):"Forecast period unavailable";line.append(title,text);details.append(line)
  }
  $("weekState").textContent=demo?"Sample forecast":interrupted||daily.state==="cached"||now-Date.parse(daily.issued)>3*H?"Last available":"NWS forecast";
  $("weekIssued").textContent=(demo?"Illustrative forecast":("Issued "+pt(daily.issued,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+" PT"))+" · Daytime high / following-night low · °F";
  $("hourlyDetail").hidden=!hourGood;
  if($("hourlyDetail").open)hourly();
 }
 function hourly(){
  if(!last||!$("hourlyDetail").open)return;
  const {f,now,demo,interrupted}=last,root=$("hourlyForecastPlot");root.replaceChildren();
  const rows=available(f,now)?f.periods.filter(p=>calendar(p.start)===selected&&Date.parse(p.end)>now&&has(p.temperature)).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)):[];
  if(!rows.length){$("hourlyForecastReading").textContent="No remaining hourly forecast periods for that date.";return}
  const w=Math.max(270,root.clientWidth),h=185,l=38,r=w-12,top=15,b=h-32;
  const t=p=>Date.parse(p.start),a=t(rows[0]),z=t(rows.at(-1)),x=d3.scaleUtc([new Date(a),new Date(z===a?a+H:z)],[l,r]),lo=d3.min(rows,p=>p.temperature),hi=d3.max(rows,p=>p.temperature),y=d3.scaleLinear([lo-3,hi+3],[b,top]).nice();
  const svg=d3.select(root).append("svg").attr("viewBox",`0 0 ${w} ${h}`).attr("role","img").attr("tabindex",0).attr("aria-label","Hourly NWS temperature forecast, use arrows to inspect period");
  const ax=svg.append("g").attr("transform",`translate(${l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(r-l)).tickFormat(v=>v+"°"));ax.select(".domain").remove();ax.selectAll("line").attr("stroke","#d8cbb3").attr("stroke-dasharray","2 4");
  svg.append("g").attr("transform",`translate(0,${b})`).call(d3.axisBottom(x).ticks(w<450?4:8).tickFormat(d=>pt(d,{hour:"numeric"})).tickSize(0).tickPadding(8)).select(".domain").remove();
  const segments=[];let curr=[];for(const p of rows){if(curr.length&&t(p)-t(curr.at(-1))>H){segments.push(curr);curr=[]}curr.push(p)}if(curr.length)segments.push(curr);
  for(const group of segments.filter(g=>g.length>1)){svg.append("path").datum(group).attr("d",d3.area().x(p=>x(t(p))).y0(b).y1(p=>y(p.temperature))).attr("fill","#c8a56c").attr("opacity",.18);svg.append("path").datum(group).attr("d",d3.line().x(p=>x(t(p))).y(p=>y(p.temperature))).attr("stroke","#ae7338").attr("stroke-width",2.2).attr("stroke-dasharray","5 3").attr("fill","none")}
  const dots=svg.selectAll("circle").data(rows).join("circle").attr("cx",p=>x(t(p))).attr("cy",p=>y(p.temperature)).attr("r",3).attr("fill","#a56535").attr("stroke","#fff8e6");
  const cursor=svg.append("line").attr("y1",top).attr("y2",b).attr("stroke","#597264").attr("stroke-dasharray","3 3").attr("pointer-events","none");let i=0;
  function inspect(j){i=Math.max(0,Math.min(rows.length-1,j));const p=rows[i];cursor.attr("x1",x(t(p))).attr("x2",x(t(p)));dots.attr("r",(_,k)=>k===i?5:3);$("hourlyForecastReading").textContent=pt(p.start,{hour:"numeric",minute:"2-digit"})+" PT · "+temp(p)+"F · "+p.description+" · "+rain(p)+" · "+wind(p)}
  svg.append("rect").attr("x",l).attr("y",top).attr("width",r-l).attr("height",b-top).attr("fill","transparent").on("pointermove pointerdown",e=>inspect(d3.bisector(t).center(rows,+x.invert(d3.pointer(e,svg.node())[0]))));svg.on("focus",()=>inspect(i)).on("keydown",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();inspect(e.key==="Home"?0:e.key==="End"?rows.length-1:i+(e.key==="ArrowLeft"?-1:1))}});inspect(0);
  $("hourlyIssued").textContent=(demo?"Sample":interrupted||f.state==="cached"?"Last available NWS hourly forecast":"NWS hourly forecast")+" · "+pt(f.issued,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+" PT";
 }
 function mountain(d,localMode,mountMode,demo){
  const r=d?.mountain?.current||{},root=$("mountainExtraValues");if(!root)return;root.replaceChildren();
  const items=[["Dew point",has(r.dewpoint)?Math.round(r.dewpoint)+"°F":"—"],["Altimeter setting",has(r.altimeter)?r.altimeter.toFixed(2)+" inHg":"—"],["Visibility",has(r.visibility)?(r.visibilityBound===1?">":r.visibilityBound===-1?"<":"")+r.visibility+" mi":"—"],["Cloud ceiling",has(r.ceiling)?r.ceiling.toLocaleString()+" ft above station":"—"]];
  for(const [l,v] of items){const el=document.createElement("div"),label=document.createElement("span"),value=document.createElement("strong");label.textContent=l;value.textContent=v;el.append(label,value);root.append(el)}
  $("mountainExtraTime").textContent=r.time?(demo?"Sample":mountMode==="primary"?"Mount Wilson observation":"Last available Mount Wilson observation")+" · "+pt(r.time,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+" PT":"No summit report available";
  const current=d?.current;
  $("elevationDifference").hidden=true;
  if(current&&has(current.temperature)&&has(r.temperature)&&["primary","backup"].includes(localMode)&&mountMode==="primary"&&Math.abs(Date.parse(r.time)-Date.parse(current.time))<=45*60000){
   const delta=Math.round(r.temperature-current.temperature);$("elevationDifference").hidden=false;$("elevationDifference").textContent=delta===0?"Summit and local station reported the same temperature.":"Mount Wilson is "+Math.abs(delta)+"°F "+(delta>0?"warmer":"cooler")+" than "+(d.station==="SE605"?"North Lima Street":"Alta Vista")+" · reports within 45 minutes.";
  }
  const old=(d?.mountain?.history||[]).filter(x=>has(x.altimeter)&&Math.abs(Date.parse(x.time)-(Date.parse(r.time)-3*H))<=45*60000).sort((a,b)=>Math.abs(Date.parse(a.time)-(Date.parse(r.time)-3*H))-Math.abs(Date.parse(b.time)-(Date.parse(r.time)-3*H)))[0];
  $("mountainPressureTrend").hidden=!(has(r.altimeter)&&old);if(has(r.altimeter)&&old){const delta=+(r.altimeter-old.altimeter).toFixed(2);$("mountainPressureTrend").textContent="Altimeter setting "+(delta===0?"unchanged":(delta>0?"up ":"down ")+Math.abs(delta).toFixed(2)+" inHg")+" since about three hours earlier."}
 }
 $("hourlyDetail")?.addEventListener("toggle",hourly);
 window.addEventListener("resize",()=>{if($("hourlyDetail")?.open)hourly()});
 return {render,mountain};
})();
