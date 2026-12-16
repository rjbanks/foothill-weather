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
 function rain(){const r=data.rain||{},w=r.water_year||{},d=r.dry_days||{},m=(r.months||[]).find(x=>x.month===day(data.as_of).slice(0,7)),el=$("rainMetrics");el.replaceChildren();
 card(el,"Since October 1",inch(w.total??w.observed),has(w.total)?"Complete water-year record through yesterday":(has(w.observed)?"Recorded subtotal · ":"No recorded rain · ")+(w.complete_days??0)+"/"+(w.days??0)+" complete days");
 card(el,"This month",inch(m?.total??m?.observed),has(m?.total)?"Complete calendar month":has(m?.observed)?"Reported subtotal, incomplete":"No recorded values");
 card(el,"Verified dry days",has(d.count)?(d.known_start?"":"≥")+d.count:"—","Complete days below 0.01 in, through yesterday");
 monthly("monthPlot","monthReading");if(document.querySelector(".archive-detail").open)monthly("normalPlot","normalReading",true);
 }
 function render(){if(!data)return;weather();rain();$("archiveStatus").textContent=(problem?"Last available · ":"Archive updated ")+new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(data.as_of))+" PT";$("archiveStatus").classList.toggle("problem",problem)}
 async function refresh(){if(busy)return;busy=true;try{const res=await fetch(staticPreview?"data/history.json":"api/history",{cache:"no-store",signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error();const next=await res.json();if(!next.as_of||!next.stations||!next.rain)throw Error();data=next;problem=Date.now()-Date.parse(data.as_of)>3600000;render()}catch{problem=true;if(data)render();else $("archiveStatus").textContent="History temporarily unavailable"}finally{busy=false}}
 $("archiveStation").onchange=()=>data&&weather();
 document.querySelectorAll("[data-days]").forEach(b=>b.onclick=()=>{range=+b.dataset.days;document.querySelectorAll("[data-days]").forEach(a=>a.setAttribute("aria-pressed",String(a===b)));if(data)weather()});
 document.querySelectorAll("[data-field]").forEach(b=>b.onclick=()=>{field=b.dataset.field;document.querySelectorAll("[data-field]").forEach(a=>a.setAttribute("aria-pressed",String(a===b)));if(data)weather()});
 document.querySelector(".archive-detail").addEventListener("toggle",()=>{if(data&&document.querySelector(".archive-detail").open)monthly("normalPlot","normalReading",true)});
 let resize;window.addEventListener("resize",()=>{clearTimeout(resize);resize=setTimeout(()=>data&&render(),120)});refresh();setInterval(refresh,60000);
})();
