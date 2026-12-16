/* Actual readings and calculated daylight; local D3 only. */
"use strict";
const FoothillVisuals=(()=>{
 const $=id=>document.getElementById(id),H=3600000,has=v=>typeof v==="number"&&Number.isFinite(v),time=r=>Date.parse(r.time);
 const ptHour=t=>+new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",hourCycle:"h23"}).format(new Date(t));
 const nameOf=s=>s==="SE605"?"North Lima Street":"Alta Vista";
 const dir=["N","NE","E","SE","S","SW","W","NW"],long=["north","northeast","east","southeast","south","southwest","west","northwest"];
 function svgAt(id,box,label){const el=$(id);if(!el)return null;return d3.select(el).attr("viewBox",box).attr("role","img").attr("aria-label",label)}
 function daylight(now,solar){
  const svg=svgAt("daylightJourney","0 0 420 102","Calculated daylight path for today");if(!svg)return;svg.selectAll("*").remove();
  const day=now>=solar.rise&&now<solar.set,p=Math.max(0,Math.min(1,(now-solar.rise)/(solar.set-solar.rise)));
  const defs=svg.append("defs"),g=defs.append("linearGradient").attr("id","daylight-sky").attr("x1","0").attr("x2","1");
  [["0%","#c68755"],["45%","#edd79a"],["100%","#b87a62"]].forEach(([o,c])=>g.append("stop").attr("offset",o).attr("stop-color",c));
  svg.append("rect").attr("x",7).attr("y",1).attr("width",406).attr("height",89).attr("rx",7).attr("fill",day?"#f2e8cd":"#dbe3df");
  svg.append("path").attr("d","M15 76 Q210 -59 405 76").attr("fill","none").attr("stroke","url(#daylight-sky)").attr("stroke-dasharray","3 4").attr("stroke-width",1.8);
  if(day){const x=15+390*p,y=76-270*p*(1-p);svg.append("path").attr("d","M15 76 Q210 -59 405 76 L405 76Z").attr("fill","#edcf7d").attr("opacity",.15);svg.append("circle").attr("cx",x).attr("cy",y).attr("r",12).attr("fill","#e0a83c").attr("stroke","#fff4c4").attr("stroke-width",2)}
  else {svg.append("path").attr("d","M220 16a11 11 0 1 0 13 16 12 12 0 0 1 -13-16").attr("fill","#809a9b");for(const [x,y] of [[60,10],[90,29],[322,19],[365,31]])svg.append("circle").attr("cx",x).attr("cy",y).attr("r",1.6).attr("fill","#819b96")}
  svg.append("path").attr("d","M7 84L7 72 42 58 69 65 110 43 145 68 196 50 245 68 290 47 334 69 373 56 413 72V89H7Z").attr("fill","#a2b29a").attr("opacity",.92).attr("pointer-events","none");
  svg.append("path").attr("d","M7 89V81L52 70 106 81 151 70 211 84 257 65 304 79 360 68 413 81V89Z").attr("fill","#618875");
  svg.append("path").attr("d","M7 89Q68 79 131 88T260 84T413 86V90H7Z").attr("fill","#395f50");
  if(day){const x=15+390*p,y=76-270*p*(1-p);svg.append("circle").attr("cx",x).attr("cy",y).attr("r",9).attr("fill","#e0a83c").attr("stroke","#fff4c4").attr("stroke-width",1.8)}
  const left=Math.max(0,Math.round((solar.set-now)/60000)),len=Math.round((solar.set-solar.rise)/60000);
  $("daylightRemaining").textContent=day?Math.floor(left/60)+"h "+left%60+"m of daylight left":now<solar.rise?"Before sunrise":"After sunset";
  $("daylightLength").textContent=Math.floor(len/60)+"h "+len%60+"m of daylight today";
  svg.attr("aria-label",$("daylightRemaining").textContent+"; "+$("daylightLength").textContent+". Standard-horizon calculation, not terrain-adjusted.");
 }
 function wind(d,metric,options){
  const host=$("windPattern");if(!host)return;host.hidden=metric!=="wind";if(host.hidden)return;
  const root=$("windPatternPlot");root.replaceChildren();
  const source=options.location==="mountain"?d?.mountain:d,rows=source?.history||[],end=Date.parse(d?.as_of),valid=rows.filter(r=>time(r)>end-24*H&&time(r)<=end&&has(r.wind)&&r.wind>0&&has(r.direction)&&r.direction>=0&&r.direction<=360);
  const count=Array.from({length:8},()=>[0,0,0]);for(const r of valid)count[Math.round(r.direction/45)%8][r.wind<10?0:r.wind<20?1:2]++;
  const name=options.location==="mountain"?"Mount Wilson":nameOf(d?.station);$("windPatternStation").textContent=name+" · past 24 hours";
  const svg=d3.select(root).append("svg").attr("viewBox","0 0 300 220").attr("role","img").attr("tabindex",0).attr("aria-label",name+" incoming wind direction. Use arrow keys to inspect.");
  const g=svg.append("g").attr("transform","translate(150,105)"),max=valid.length?Math.max(.25,Math.ceil(d3.max(count,b=>d3.sum(b))/valid.length*4)/4):1,rad=d3.scaleSqrt([0,max],[0,78]),colors=["#709e8d","#c39b52","#a65d38"];
  for(const f of [max/2,max])g.append("circle").attr("r",rad(f)).attr("fill","none").attr("stroke","#d3c8b0").attr("stroke-dasharray","2 3");
  let idx=0,hits=[];
  function inspect(i){idx=(i+8)%8;const n=d3.sum(count[idx]);$("windPatternReading").textContent=long[idx][0].toUpperCase()+long[idx].slice(1)+" · "+(valid.length?Math.round(n/valid.length*100)+"% of directional readings":"No directional readings")+" · "+n+" reports";hits.forEach((h,j)=>h.attr("stroke",j===idx?"#345849":"none"))}
  for(let i=0;i<8;i++){const a=i*Math.PI/4;g.append("text").attr("x",Math.sin(a)*96).attr("y",-Math.cos(a)*96+4).attr("text-anchor","middle").attr("font-weight",700).attr("font-size",12).attr("fill","#365749").text(dir[i]);g.append("line").attr("x2",Math.sin(a)*78).attr("y2",-Math.cos(a)*78).attr("stroke","#ded4bc");let base=0;count[i].forEach((n,j)=>{if(n){g.append("path").attr("d",d3.arc()({innerRadius:rad(base/valid.length),outerRadius:rad((base+n)/valid.length),startAngle:a-.30,endAngle:a+.30})).attr("fill",colors[j]).attr("stroke","#fff8ea").attr("stroke-width",.7);base+=n}});hits.push(g.append("path").attr("d",d3.arc()({innerRadius:0,outerRadius:82,startAngle:a-.37,endAngle:a+.37})).attr("fill","transparent").on("pointerenter pointerdown",()=>inspect(i)))}
  g.append("circle").attr("r",19).attr("fill","#f0e5ce");g.append("text").attr("y",2).attr("text-anchor","middle").attr("font-weight",700).attr("font-size",13).attr("fill","#365749").text(valid.length);g.append("text").attr("y",12).attr("text-anchor","middle").attr("font-size",8).attr("fill","#365749").text("reports");
  const leaders=count.map((b,i)=>({i,n:d3.sum(b)})).sort((a,b)=>b.n-a.n),dominant=leaders[0];
  $("windPatternReading").textContent=valid.length?(dominant.n>leaders[1].n?"Most often from "+long[dominant.i]+" ("+Math.round(dominant.n/valid.length*100)+"%). ":"")+valid.length+" incoming-direction reports. Outer ring: "+Math.round(max*100)+"%.":"No moving-wind direction reports in this window.";
  svg.on("focus",()=>inspect(idx)).on("keydown",e=>{if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();inspect(idx+(e.key==="ArrowLeft"||e.key==="ArrowUp"?-1:1))}});
 }
 function fingerprint(d,metric,options){
  const el=$("fingerprint");if(!el)return;el.hidden=options.rangeHours!==168||metric==="rain";if(el.hidden||!el.open)return;
  const chosen=options.location==="mountain"?d?.mountain:options.location==="hill"?d?.hill:d;
  const ss=options.location==="both"?[{d,name:nameOf(d?.station),c:"#a56535"},{d:d?.mountain,name:"Mount Wilson",c:"#4c8497"}]:[{d:chosen,name:options.location==="mountain"?"Mount Wilson":options.location==="hill"?"Upper foothills":nameOf(d?.station),c:"#547e68"}];
  const end=Date.parse(d?.as_of);const s=ss.map(src=>{let g=d3.group((src.d?.history||[]).filter(r=>has(r[metric])&&time(r)>end-168*H&&time(r)<=end),r=>ptHour(time(r)));return {...src,hours:Array.from({length:24},(_,h)=>{const rows=g.get(h)||[];return {h,count:rows.length,median:d3.median(rows,r=>r[metric]),min:d3.min(rows,r=>r[metric]),max:d3.max(rows,r=>r[metric])}})}});
  const root=$("fingerprintPlot");root.replaceChildren();const w=Math.max(270,root.clientWidth),h=190,l=42,r=w-14,b=h-30,top=12;
  const vals=s.flatMap(src=>src.hours.filter(x=>has(x.median)).flatMap(x=>[x.min,x.max])),lo=d3.min(vals),hi=d3.max(vals),x=d3.scaleLinear([0,23],[l,r]),y=d3.scaleLinear([metric==="temperature"?(lo??30)-3:0,metric==="humidity"?100:(hi??80)+3],[b,top]).nice();
  const svg=d3.select(root).append("svg").attr("viewBox",`0 0 ${w} ${h}`).attr("role","img").attr("tabindex","0").attr("aria-label","Observed hour-of-day medians and ranges over seven days. Arrow keys inspect hour.");
  const ag=svg.append("g").attr("transform",`translate(${l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(r-l)).tickFormat(v=>Math.round(v)+(metric==="temperature"?"°":metric==="humidity"?"%":"")));ag.select(".domain").remove();ag.selectAll("line").attr("stroke","#d8cdb5").attr("stroke-dasharray","2 3");
  const label=h=>h===0?"12 AM":h===12?"12 PM":h<12?h+" AM":h-12+" PM";svg.append("g").attr("transform",`translate(0,${b})`).call(d3.axisBottom(x).tickValues([0,6,12,18,23]).tickFormat(label).tickSize(0).tickPadding(8)).select(".domain").remove();
  for(const src of s){svg.append("path").datum(src.hours).attr("d",d3.area().defined(d=>has(d.median)).x(d=>x(d.h)).y0(d=>y(d.min)).y1(d=>y(d.max))).attr("fill",src.c).attr("fill-opacity",.12);svg.append("path").datum(src.hours).attr("d",d3.line().defined(d=>has(d.median)).x(d=>x(d.h)).y(d=>y(d.median))).attr("stroke",src.c).attr("stroke-width",2.4).attr("fill","none");svg.selectAll(null).data(src.hours.filter(d=>has(d.median))).join("circle").attr("cx",d=>x(d.h)).attr("cy",d=>y(d.median)).attr("r",3).attr("fill",src.c)}
  const pointer=svg.append("line").attr("y1",top).attr("y2",b).attr("stroke","#31594a").attr("stroke-dasharray","3 3").attr("visibility","hidden");let index=12;
  const unit=metric==="temperature"?"°F":metric==="humidity"?"%":" mph";
  function inspect(i){index=Math.min(23,Math.max(0,i));pointer.attr("x1",x(index)).attr("x2",x(index)).attr("visibility","visible");$("fingerprintReading").textContent=label(index)+" · "+s.map(src=>src.name+": "+(has(src.hours[index].median)?Math.round(src.hours[index].median)+unit+" median ("+src.hours[index].count+" reports)":"no readings")).join(" | ")}
  svg.append("rect").attr("x",l).attr("y",top).attr("width",r-l).attr("height",b-top).attr("fill","transparent").on("pointermove pointerdown",e=>inspect(Math.round(x.invert(d3.pointer(e,svg.node())[0]))));svg.on("focus",()=>inspect(index)).on("keydown",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();inspect(e.key==="Home"?0:e.key==="End"?23:index+(e.key==="ArrowLeft"?-1:1))}});
  $("fingerprintReading").textContent=s.map(src=>src.name).join(" · ")+" · Lines: measured hourly medians; bands: observed min–max.";
 }
 return {daylight,wind,fingerprint};
})();
