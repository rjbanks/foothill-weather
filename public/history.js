"use strict";
(()=>{
 const $=id=>document.getElementById(id),has=x=>typeof x==="number"&&Number.isFinite(x),staticPreview=window.FOOTHILL_STATIC===true;
 const names={SE597:"Alta Vista",SE605:"North Lima Street",KMWS:"Mount Wilson",RWPC1:"Upper foothills"},specs={temperature:{label:"Temperature",unit:"°F",color:"#a56535"},humidity:{label:"Humidity",unit:"%",color:"#4c8497"},wind:{label:"Wind speed",unit:" mph",color:"#547e68"},gust:{label:"Wind gust",unit:" mph",color:"#a56a45"}};
 const date=x=>new Date(x+"T12:00:00Z"),pretty=x=>new Intl.DateTimeFormat("en-US",{timeZone:"UTC",month:"short",day:"numeric",year:"numeric"}).format(date(x)),pt=x=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(x)).reduce((a,b)=>(a[b.type]=b.value,a),{});
 const day=x=>{const p=pt(x);return p.year+"-"+p.month+"-"+p.day},daysAgo=(s,n)=>new Date(+date(s)-n*86400000).toISOString().slice(0,10);
 const value=(n,k)=>has(n)?Math.round(n)+specs[k].unit:"—",inch=n=>has(n)?n.toFixed(2)+" in":"—";
 let data=null,range=30,field="temperature",busy=false,problem=false;
 function card(el,title,value,desc){const div=document.createElement("div");div.className="archive-metric";for(const [tag,text] of [["h3",title],["strong",value],["small",desc]]){let e=document.createElement(tag);e.textContent=text;div.append(e)}el.append(div)}
 function box(id,h=250){const el=$(id),w=Math.max(260,el.clientWidth||600);el.replaceChildren();return {el,w,h,svg:d3.select(el).append("svg").attr("viewBox",`0 0 ${w} ${h}`).attr("role","img").attr("tabindex","0")}}
 function axis(svg,y,x,l,r,b,label,fmt){const a=svg.append("g").attr("transform",`translate(${l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(r-l)).tickFormat(label));a.select(".domain").remove();a.selectAll("line").attr("stroke","#d5cbb5").attr("stroke-dasharray","2 4");const bx=svg.append("g").attr("transform",`translate(0,${b})`).call(d3.axisBottom(x).ticks(r-l<500?4:7).tickSize(0).tickPadding(9).tickFormat(fmt));bx.select(".domain").remove()}
 function inspect(svg,items,onSelect){let i=items.length-1;function select(j){i=Math.max(0,Math.min(items.length-1,j));onSelect(items[i],i)}svg.on("focus",()=>select(i)).on("keydown",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();select(e.key==="Home"?0:e.key==="End"?items.length-1:i+(e.key==="ArrowLeft"?-1:1))}});return select}
 function weather(){
  const end=day(data.as_of),start=daysAgo(end,range-1),sid=$("archiveStation").value,sources=(sid==="both"?["SE597","KMWS"]:[sid]).map((k,i)=>({id:k,name:names[k],color:sid==="both"?(i?"#4c8497":"#a56535"):specs[field].color,days:(data.stations[k]?.days||[]).filter(d=>d.date>=start&&d.date<=end)}));
  const primary=sources[0],valid=primary.days.filter(d=>d.fields[field]),rows=sources.flatMap(s=>s.days.filter(d=>d.fields[field]).map(d=>({...d,src:s})));
  const summary=$("archiveMetrics");summary.replaceChildren();
  card(summary,"Lowest reported",value(d3.min(valid,d=>d.fields[field].min),field),primary.name+" · selected period");
  card(summary,"Highest reported",value(d3.max(valid,d=>d.fields[field].max),field),primary.name+" · selected period");
  card(summary,"Days with readings",valid.length+" / "+range,"At least one reading per day");
  $("archiveCoverage").textContent=primary.name+" · "+valid.length+" of "+range+" days with "+specs[field].label.toLowerCase()+" readings";
  $("archiveMetricTitle").textContent="Daily "+specs[field].label+" Range";const legend=$("archiveLegend");legend.replaceChildren();for(const s of sources){let span=document.createElement("span"),swatch=document.createElement("i");swatch.style.background=s.color;span.append(swatch,document.createTextNode(s.name));legend.append(span)}
  const {svg,w,h}=box("archivePlot",275),l=46,r=w-13,top=16,b=h-31,allDates=Array.from({length:range},(_,i)=>daysAgo(end,range-1-i));
  const x=d3.scaleUtc([new Date(+date(start)-43200000),new Date(+date(end)+43200000)],[l,r]),vals=rows.flatMap(d=>[d.fields[field].min,d.fields[field].max]),low=d3.min(vals),high=d3.max(vals);
  const y=d3.scaleLinear([field==="temperature"?(has(low)?Math.floor((low-3)/5)*5:30):0,field==="humidity"?100:has(high)?Math.max(field==="temperature"?((low??0)+10):10,Math.ceil((high+3)/5)*5):field==="temperature"?90:30],[b,top]).nice();
  svg.attr("aria-label","Observed daily "+specs[field].label+" range, with medians. Arrow keys explore days.");axis(svg,y,x,l,r,b,v=>v+(field==="temperature"?"°":field==="humidity"?"%":""),d3.utcFormat(range===365?"%b":"%b %d"));
  const colW=(r-l)/range;
  for(const [i,s] of sources.entries()){
   const points=s.days.filter(d=>d.fields[field]);const offset=sources.length>1?(i===0?-.19:.19)*colW:0;
   svg.append("g").selectAll("line").data(points).join("line").attr("x1",d=>x(date(d.date))+offset).attr("x2",d=>x(date(d.date))+offset).attr("y1",d=>y(d.fields[field].min)).attr("y2",d=>y(d.fields[field].max)).attr("stroke",s.color).attr("stroke-width",Math.min(8,Math.max(1.1,colW/(sources.length+1)))).attr("stroke-opacity",d=>d.fields[field].hours===d.hours?.9:.52).attr("stroke-linecap","round");
   svg.append("g").selectAll("circle").data(points).join("circle").attr("cx",d=>x(date(d.date))+offset).attr("cy",d=>y(d.fields[field].median)).attr("r",Math.max(1.4,Math.min(3.6,colW/4))).attr("fill",s.color);
  }
  if(!rows.length)svg.append("text").attr("x",(l+r)/2).attr("y",h/2).attr("text-anchor","middle").text("No archived readings for this selection");
  const cursor=svg.append("line").attr("y1",top).attr("y2",b).attr("stroke","#36594a").attr("stroke-dasharray","3 3").attr("visibility","hidden");
  const select=inspect(svg,allDates,d=>{cursor.attr("x1",x(date(d))).attr("x2",x(date(d))).attr("visibility","visible");$("archiveReading").textContent=pretty(d)+" · "+sources.map(s=>{const rec=s.days.find(v=>v.date===d),f=rec?.fields[field];return s.name+": "+(f?value(f.min,field)+" – "+value(f.max,field)+" · median "+value(f.median,field)+" · "+f.count+" readings in "+f.hours+"/"+rec.hours+" hours":"no reading")}).join(" | ")});
  svg.append("rect").attr("x",l).attr("y",top).attr("width",r-l).attr("height",b-top).attr("fill","transparent").style("cursor","crosshair").on("pointermove pointerdown",e=>select(Math.round((d3.pointer(e,svg.node())[0]-l)/colW-.5)));
  $("archiveReading").textContent="Select a date to see the reported range and coverage.";
 }
 function monthly(id,reading,comparison=false){
  const ms=(data.rain?.months||[]).slice(-12),{w,h,svg}=box(id,240),l=42,r=w-10,b=h-30,top=14;
  if(!ms.length){svg.append("text").attr("x",w/2).attr("y",h/2).attr("text-anchor","middle").text("No recorded monthly rain yet");return}
  svg.attr("aria-label",comparison?"Monthly local rain and Pasadena regional normals. Arrow keys explore months.":"Monthly reported rainfall, incomplete records are hatched. Arrow keys explore months.");
  const x=d3.scaleBand(ms.map(d=>d.month),[l,r]).padding(.25),max=Math.max(.1,d3.max(ms,d=>Math.max(d.observed??0,comparison?d.normal:0))),y=d3.scaleLinear([0,max*1.12],[b,top]).nice();
  const a=svg.append("g").attr("transform",`translate(${l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(r-l)).tickFormat(d=>d+" in"));a.select(".domain").remove();a.selectAll("line").attr("stroke","#d5cbb5").attr("stroke-dasharray","2 4");
  const bx=svg.append("g").attr("transform",`translate(0,${b})`).call(d3.axisBottom(x).tickValues(ms.filter((d,i)=>w>=440||i%2===0).map(d=>d.month)).tickSize(0).tickPadding(8).tickFormat(m=>d3.utcFormat("%b")(date(m+"-01"))));bx.select(".domain").remove();
  const pattern=svg.append("defs").append("pattern").attr("id",id+"-hatch").attr("width",5).attr("height",5).attr("patternUnits","userSpaceOnUse");pattern.append("rect").attr("width",5).attr("height",5).attr("fill","#d7e2db");pattern.append("path").attr("d","M0 5L5 0").attr("stroke","#72968e");
  for(const d of ms){
   const ww=x.bandwidth(),bw=comparison?ww/2:ww;const px=x(d.month);
   if(comparison)svg.append("rect").attr("x",px+ww/2).attr("width",ww/2-1).attr("y",y(d.normal)).attr("height",b-y(d.normal)).attr("fill","#c3ac7b").attr("opacity",.7).attr("rx",1);
   if(has(d.observed))svg.append("rect").attr("x",px).attr("width",Math.max(1,bw-1)).attr("y",Math.min(b-2,y(d.observed))).attr("height",Math.max(2,b-y(d.observed))).attr("fill",has(d.total)?"#497e94":"url(#"+id+"-hatch)").attr("rx",1);
   else svg.append("rect").attr("x",px).attr("width",Math.max(1,bw-1)).attr("y",b-8).attr("height",8).attr("fill","none").attr("stroke","#c0b7a4").attr("stroke-dasharray","2 2");
  }
  const cursor=svg.append("rect").attr("y",top).attr("height",b-top).attr("width",x.bandwidth()).attr("fill","none").attr("stroke","#476957").attr("visibility","hidden").attr("pointer-events","none");
  const select=inspect(svg,ms,d=>{cursor.attr("x",x(d.month)).attr("visibility","visible");$(reading).textContent=d3.utcFormat("%B %Y")(date(d.month+"-01"))+" · "+(has(d.total)?inch(d.total)+" measured":has(d.observed)?inch(d.observed)+" recorded subtotal, incomplete":"No readings")+" · "+d.days+"/"+d.expected_days+" complete days"+(comparison?" · Pasadena normal "+inch(d.normal)+(has(d.difference)?" · "+inch(Math.abs(d.difference))+(d.difference<0?" below":" above")+" reference":" · difference unavailable"):"")});
  svg.append("rect").attr("x",l).attr("y",top).attr("width",r-l).attr("height",b-top).attr("fill","transparent").style("cursor","crosshair").on("pointermove pointerdown",e=>{const px=d3.pointer(e,svg.node())[0];select(d3.leastIndex(ms,d=>Math.abs(x(d.month)+x.bandwidth()/2-px)))});
  $(reading).textContent=comparison?"Blue: recorded local rainfall · Sand: Pasadena long-term normal.":"Select a month to see its coverage.";
 }
 let calendarMonth="",calSelected="";
 function calendar(){
  const today=day(data.as_of),current=today.slice(0,7),entries=data.rain?.days||[],monthSelect=$("rainMonth");
  const months=[...new Set(entries.map(r=>r.date.slice(0,7)).concat(current))].sort();
  if(!months.includes(calendarMonth))calendarMonth=current;
  if(monthSelect.options.length!==months.length||monthSelect.options[0]?.value!==current){monthSelect.replaceChildren();for(const m of months.slice().reverse()){const o=document.createElement("option");o.value=m;o.textContent=d3.utcFormat("%B %Y")(date(m+"-01"));monthSelect.append(o)}}
  monthSelect.value=calendarMonth;const pos=months.indexOf(calendarMonth);$("rainPrev").disabled=pos<=0;$("rainNext").disabled=pos>=months.length-1;
  $("rainPrev").onclick=()=>{calendarMonth=months[pos-1];calSelected="";calendar()};$("rainNext").onclick=()=>{calendarMonth=months[pos+1];calSelected="";calendar()};monthSelect.onchange=()=>{calendarMonth=monthSelect.value;calSelected="";calendar()};
  const first=date(calendarMonth+"-01"),year=first.getUTCFullYear(),month=first.getUTCMonth(),length=new Date(Date.UTC(year,month+1,0)).getUTCDate(),start=first.getUTCDay(),rows=new Map(entries.map(d=>[d.date,d]));
  const daily=Array.from({length},(_,i)=>{const day=calendarMonth+"-"+String(i+1).padStart(2,"0");return {day,num:i+1,r:rows.get(day),future:day>=today}});
  const max=Math.max(.1,d3.max(daily,d=>d.r?.total??0)),scale=d3.scaleLinear([0,max],["#bed6d5","#346b8a"]).clamp(true);
  const host=d3.select("#rainCalendar");host.selectAll("*").remove();
  host.selectAll(".cal-weekday").data(["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]).join("span").attr("class","cal-weekday").text(d=>d);
  host.selectAll(".cal-blank").data(Array.from({length:start})).join("span").attr("aria-hidden","true").attr("class","cal-blank");
  const cells=host.selectAll(".cal-day").data(daily).join("button").attr("type","button").attr("class",d=>"cal-day "+(d.future?"cal-future":!d.r?.count?"cal-missing":!has(d.r.total)?"cal-partial":d.r.total<.01?"cal-dry":"cal-rain")).attr("disabled",d=>d.future?true:null)
   .style("background",d=>has(d.r?.total)&&d.r.total>=.01?scale(d.r.total):null)
   .style("color",d=>has(d.r?.total)&&d.r.total>=.01&&d.r.total/max>.55?"#fff9e9":null)
   .attr("aria-label",d=>pretty(d.day)+": "+(d.future?"Day not complete":has(d.r?.total)?inch(d.r.total)+" measured":has(d.r?.subtotal)?"Incomplete, "+inch(d.r.subtotal)+" recorded":"No report"))
   .attr("aria-pressed",d=>String(d.day===calSelected)).attr("tabindex",d=>d.day===calSelected||(!calSelected&&d.num===1&&!d.future)?"0":"-1");
  cells.append("strong").text(d=>d.num);cells.append("span").text(d=>d.future?"":!d.r?.count?"—":!has(d.r.total)?"Partial":d.r.total===0?"Dry":d.r.total<.01?"Trace":d.r.total.toFixed(2)+"″");
  function select(d,focus=false){if(d.future)return;calSelected=d.day;cells.attr("aria-pressed",x=>String(x.day===calSelected)).attr("tabindex",x=>x.day===calSelected?"0":"-1");const r=d.r;$("calendarReading").textContent=pretty(d.day)+" · "+(has(r?.total)?(r.total>0&&r.total<.01?"Trace (<0.01 in)":inch(r.total))+" measured":has(r?.subtotal)?inch(r.subtotal)+" recorded subtotal (incomplete)":"No readings")+" · "+(r?r.count+"/"+r.expected+" hourly reports":"No archived day");if(focus)cells.filter(x=>x.day===calSelected).node()?.focus({preventScroll:true})}
  cells.on("click",(_,d)=>select(d,true)).on("keydown",(e,d)=>{const offs={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};if(offs[e.key]!==undefined){e.preventDefault();const a=daily[Math.min(length-1,Math.max(0,d.num-1+offs[e.key]))];if(!a.future)select(a,true)}});
  const prior=daily.find(d=>d.day===calSelected&&!d.future);if(prior)select(prior);else {calSelected="";$("calendarReading").textContent="Select a completed day to see rainfall and reporting coverage."}
 }
 function almanac(){
  const today=day(data.as_of),at=date(today),m=at.getUTCMonth(),year=at.getUTCFullYear(),currentStart=m===11?new Date(Date.UTC(year,11,1)):m<2?new Date(Date.UTC(year-1,11,1)):new Date(Date.UTC(year,Math.floor((m+1)/3)*3-1,1));
  const seasons=Array.from({length:4},(_,i)=>{const a=new Date(Date.UTC(currentStart.getUTCFullYear(),currentStart.getUTCMonth()-i*3,1)),z=new Date(Date.UTC(a.getUTCFullYear(),a.getUTCMonth()+3,1)),s=a.getUTCMonth(),name=s===11?"Winter":s===2?"Spring":s===5?"Summer":"Autumn";return {a:a.toISOString().slice(0,10),z:z.toISOString().slice(0,10),name,year:a.getUTCFullYear(),image:name==="Summer"?"canyon-landscape.webp":"art/season-"+name.toLowerCase()+".webp"}});
  const root=$("almanacCards");root.replaceChildren();
  const local=data.stations?.SE597?.days||[],rain=data.rain?.days||[];
  for(const s of seasons){
   const card=document.createElement("article");card.className="almanac-card";
   const pic=document.createElement("img");pic.src=s.image;pic.alt="";pic.loading="lazy";card.append(pic);
   const body=document.createElement("div"),title=document.createElement("h3"),coverage=document.createElement("p");title.textContent=s.name+" "+s.year+(s.name==="Winter"?"–"+String(s.year+1).slice(-2):"");
   const temp=local.filter(d=>d.date>=s.a&&d.date<s.z&&d.fields.temperature),rd=rain.filter(d=>d.date>=s.a&&d.date<s.z),validRain=rd.filter(d=>has(d.subtotal)),complete=rd.filter(d=>has(d.total));
   const a=date(s.a),z=date(s.z),through=Math.min(+z,+date(today)),expected=Math.round(Math.max(0,through-+a)/86400000);
   coverage.textContent=temp.length?temp.length+" days with Alta Vista temperature records":"No Alta Vista temperature records";
   const grid=document.createElement("div");grid.className="almanac-values";
   for(const [label,v] of [["Recorded low / high",temp.length?Math.round(d3.min(temp,d=>d.fields.temperature.min))+"° / "+Math.round(d3.max(temp,d=>d.fields.temperature.max))+"°F":"—"],["Rainfall recorded",validRain.length?inch(d3.sum(validRain,d=>d.subtotal)):"—"]]){const el=document.createElement("div"),l=document.createElement("span"),vEl=document.createElement("strong");l.textContent=label;vEl.textContent=v;el.append(l,vEl);grid.append(el)}
   const foot=document.createElement("small");foot.textContent=complete.length+"/"+expected+" completed days with full rain coverage"+(complete.length!==expected?" · subtotal only":"");
   body.append(title,coverage,grid,foot);card.append(body);root.append(card)
  }
 }
 function verification(){
  const v=data.verification,detail=$("verificationDetail"),rows=v?.pairs||[];
  $("verificationState").textContent=v?v.matched_count+" matched hourly observations · "+v.captured_count+" forecasts archived":"Forecast archive is not connected to this local preview.";
  if(!detail.open)return;const metrics=$("verificationMetrics");metrics.replaceChildren();
  card(metrics,"Matched hours",String(v?.matched_count??0),"Last 30 days · Alta Vista only");
  card(metrics,"Average absolute error",has(v?.mae)?v.mae.toFixed(1)+"°F":"—","Requires at least 24 matched hours");
  card(metrics,"Average observed difference",has(v?.bias)?(v.bias>0?"+":"")+v.bias.toFixed(1)+"°F":"—","Observed minus forecast");
  $("verificationWind").textContent=has(v?.wind_in_range)?v.wind_in_range+"% of "+v.wind_count+" matching wind readings fell within the published speed range. Station and forecast wind averaging can differ.":"Wind range comparison requires at least 24 matched wind reports. No gust or fire-warning score is calculated.";
  const {svg,w,h}=box("verificationPlot",260),l=44,r=w-12,b=h-29,top=15;
  if(!rows.length){svg.attr("tabindex",null).append("text").attr("x",w/2).attr("y",h/2).attr("text-anchor","middle").text("Awaiting matched forecast and observation pairs");$("verificationReading").textContent="New pairs appear after their validity time and an actual matching reading.";return}
  const lo=Math.floor((d3.min(rows,d=>Math.min(d.forecast,d.observed))-2)/5)*5,hi=Math.ceil((d3.max(rows,d=>Math.max(d.forecast,d.observed))+2)/5)*5,x=d3.scaleLinear([lo,hi],[l,r]),y=d3.scaleLinear([lo,hi],[b,top]);
  const ay=svg.append("g").attr("transform","translate("+l+",0)").call(d3.axisLeft(y).ticks(5).tickSize(-(r-l)).tickFormat(d=>d+"°"));ay.select(".domain").remove();ay.selectAll("line").attr("stroke","#d6cbb4").attr("stroke-dasharray","2 3");svg.append("g").attr("transform","translate(0,"+b+")").call(d3.axisBottom(x).ticks(w<400?4:8).tickFormat(d=>d+"°").tickSize(0).tickPadding(8)).select(".domain").remove();svg.append("line").attr("x1",x(lo)).attr("x2",x(hi)).attr("y1",y(lo)).attr("y2",y(hi)).attr("stroke","#9ca893").attr("stroke-dasharray","5 3");
  svg.attr("aria-label","Paired forecast and measured temperatures. Horizontal forecast, vertical observed. Diagonal means exactly matched. Arrow keys inspect pairs.");
  svg.append("text").attr("x",l).attr("y",10).attr("font-weight","bold").text("Observed temperature");svg.append("text").attr("x",r).attr("y",h-2).attr("text-anchor","end").text("Forecast temperature");
  const dots=svg.selectAll("circle").data(rows).join("circle").attr("cx",d=>x(d.forecast)).attr("cy",d=>y(d.observed)).attr("r",4).attr("fill",d=>d.error>0?"#b07a42":"#58899c").attr("fill-opacity",.65).attr("stroke","#fff9e7");
  const localTime=t=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(t));
  const select=inspect(svg,rows,(d,i)=>{dots.attr("r",(_,j)=>j===i?6:4).attr("stroke",(_,j)=>j===i?"#284e42":"#fff9e7");$("verificationReading").textContent=localTime(d.valid)+" PT · forecast "+d.forecast+"°F · Alta Vista "+d.observed.toFixed(1)+"°F at "+localTime(d.observed_time)+" · captured "+localTime(d.captured)+" PT"});
  dots.on("pointerenter pointerdown",(_,d)=>select(rows.indexOf(d)));$("verificationReading").textContent="Each dot is an actual forecast/observation pair. Points above the dashed match line were warmer than forecast.";
 }
 function rain(){const r=data.rain||{},w=r.water_year||{},d=r.dry_days||{},m=(r.months||[]).find(x=>x.month===day(data.as_of).slice(0,7)),el=$("rainMetrics");el.replaceChildren();
 card(el,"Since October 1",inch(w.total??w.observed),has(w.total)?"Complete water-year record through yesterday":(has(w.observed)?"Recorded subtotal · ":"No recorded rain · ")+(w.complete_days??0)+"/"+(w.days??0)+" complete days");
 card(el,"This month",inch(m?.total??m?.observed),has(m?.total)?"Complete calendar month":has(m?.observed)?"Reported subtotal, incomplete":"No recorded values");
 card(el,"Verified dry days",has(d.count)?(d.known_start?"":"≥")+d.count:"—","Complete days below 0.01 in, through yesterday");
 monthly("monthPlot","monthReading");calendar();if(document.querySelector(".archive-detail").open)monthly("normalPlot","normalReading",true);
 }
 function render(){if(!data)return;weather();rain();almanac();verification();$("archiveStatus").textContent=(problem?"Last available · ":"Archive updated ")+new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(data.as_of))+" PT";$("archiveStatus").classList.toggle("problem",problem)}
 async function refresh(){if(busy)return;busy=true;try{const res=await (window.FOOTHILL_FETCH_SNAPSHOT?window.FOOTHILL_FETCH_SNAPSHOT("history.json"):fetch(staticPreview?"data/history.json":"api/history",{cache:"no-store",signal:AbortSignal.timeout(12000)}));if(!res.ok)throw Error();const next=await res.json();if(!next.as_of||!next.stations||!next.rain)throw Error();data=next;problem=Date.now()-Date.parse(data.as_of)>3600000;render()}catch{problem=true;if(data)render();else $("archiveStatus").textContent="History temporarily unavailable"}finally{busy=false}}
 $("archiveStation").onchange=()=>data&&weather();
 document.querySelectorAll("[data-days]").forEach(b=>b.onclick=()=>{range=+b.dataset.days;document.querySelectorAll("[data-days]").forEach(a=>a.setAttribute("aria-pressed",String(a===b)));if(data)weather()});
 document.querySelectorAll("[data-field]").forEach(b=>b.onclick=()=>{field=b.dataset.field;document.querySelectorAll("[data-field]").forEach(a=>a.setAttribute("aria-pressed",String(a===b)));if(data)weather()});
 document.querySelector(".archive-detail").addEventListener("toggle",()=>{if(data&&document.querySelector(".archive-detail").open)monthly("normalPlot","normalReading",true)});
 $("verificationDetail").addEventListener("toggle",()=>{if(data)verification()});
 let resize;window.addEventListener("resize",()=>{clearTimeout(resize);resize=setTimeout(()=>data&&render(),120)});refresh();setInterval(refresh,staticPreview?(window.FOOTHILL_POLL_MS||60000):60000);
})();
