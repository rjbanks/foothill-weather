/* D3 7.9.0 local bundle. Station points only: no interpolation across missing/gapped readings. */
"use strict";
const CanyonCharts=(()=>{
 const $=id=>document.getElementById(id);
 const specs={temperature:{label:"Temperature",unit:"°F",color:"#9f5b27",light:"#ecc28a"},wind:{label:"Wind speed",unit:"mph",color:"#387366",light:"#83aea0"},gust:{label:"Gusts",unit:"mph",color:"#a1583d",light:"#e0ab91"},humidity:{label:"Humidity",unit:"%",color:"#3d7294",light:"#91b5cc"}};
 const finite=x=>typeof x==="number"&&Number.isFinite(x);
 const HOUR=3600000, GAP=45*60000;
 let previousKey="",currentMetric="",currentStation="",selectedTime=null;
 function segments(rows,field,gap=GAP){
  const out=[];let group=[],prior=null;
  for(const r of rows){
   if(!finite(r[field])){if(group.length)out.push(group);group=[];prior=null;continue;}
   if(prior!==null&&r.t-prior>gap){if(group.length)out.push(group);group=[];}
   group.push(r);prior=r.t;
  }
  if(group.length)out.push(group);
  return out;
 }
 function normalized(d,hours=24){
  const end=Date.parse(d?.as_of||new Date().toISOString()),start=end-hours*HOUR;
  const rows=(d?.history||[]).map(r=>({...r,t:Date.parse(r.time)})).filter(r=>Number.isFinite(r.t)&&r.t>=start&&r.t<=end).sort((a,b)=>a.t-b.t);
  return {rows,start,end};
 }
 function value(v,field){return finite(v)?Math.round(v)+(field==="temperature"?"°F":field==="humidity"?"%":" mph"):"Not reported";}
 function linePaths(g,groups,x,y,field,color,width,dash){
  const line=d3.line().x(r=>x(r.t)).y(r=>y(r[field]));
  g.selectAll("path").data(groups.filter(g=>g.length>1)).join("path")
    .attr("d",line).attr("fill","none").attr("stroke",color).attr("stroke-width",width).attr("stroke-linecap","round").attr("stroke-linejoin","round").attr("stroke-dasharray",dash||null);
  const points=groups.flatMap(group=>group.length===1?group:[]);
  g.selectAll("circle").data(points).join("circle").attr("cx",r=>x(r.t)).attr("cy",r=>y(r[field])).attr("r",Math.max(1.7,width)).attr("fill",color);
 }
 function spark(id,field,rows,start,end,hero=false,gap=GAP,color=null){
  const el=$(id);if(!el)return;
  const parent=el.parentElement,pts=rows.filter(r=>finite(r[field]));
  parent.classList.toggle("spark-unavailable",!pts.length);
  // SVG has its own fixed viewbox; CSS gives it a responsive size.
  const svg=d3.select(el).attr("viewBox","0 0 150 52").attr("preserveAspectRatio","none");
  svg.selectAll("*").remove();
  if(!pts.length)return;
  const col=color||(hero?"#9f5b27":specs[field].color),x=d3.scaleUtc([new Date(start),new Date(end)],[3,147]),extent=d3.extent(pts,r=>r[field]),pad=Math.max(1,(extent[1]-extent[0])*.12),y=d3.scaleLinear([extent[0]-pad,extent[1]+pad],[48,4]);
  // Keep sparkline subtle; no baseline fill or line from unrelated observations.
  linePaths(svg.append("g"),segments(rows,field,gap),x,y,field,col,2.4);
  const last=pts.at(-1);svg.append("circle").attr("cx",x(last.t)).attr("cy",y(last[field])).attr("r",3.1).attr("fill",col);
 }
 function elevation(){
  const svg=d3.select("#elevationProfile");if(svg.selectAll("*").size())return;
  // Graphic schematic, deliberately not topographic: tiers are directly labelled beside it.
  const profile=[[0,256],[0,218],[15,187],[26,159],[36,178],[56,110],[68,126],[86,46],[102,8],[124,38],[124,256]];
  svg.append("path").attr("d",d3.line()(profile)+"Z").attr("fill","#73979a").attr("opacity",.8);
  svg.append("path").attr("d","M0 256V232L22 193L39 206L62 131L79 157L104 114L124 137V256Z").attr("fill","#48776f");
  svg.append("path").attr("d","M0 256V241L20 219L36 235L60 194L80 213L103 188L124 203V256Z").attr("fill","#305c50");
  svg.append("path").attr("d","M102 8L112 24L105 22L99 30L93 26L86 46Z").attr("fill","#e7d6b2");
  const points=[{x:102,y:31,c:"#f2ca86"},{x:67,y:119,c:"#e3ba76"},{x:29,y:211,c:"#f2d6a4"}];
  svg.selectAll(".elevation-guide").data(points).join("path").attr("class","elevation-guide").attr("d",d=>"M"+d.x+","+d.y+"H124").attr("stroke","#e3e9df").attr("stroke-width",1.1).attr("stroke-dasharray","3 3");
  svg.selectAll(".elevation-point").data(points).join("circle").attr("class","elevation-point").attr("cx",d=>d.x).attr("cy",d=>d.y).attr("r",4.4).attr("stroke","#284852").attr("stroke-width",1.6).attr("fill",d=>d.c);
 }
 function shade(svg,x,start,end,top,bottom){
  const bands=FoothillSolar.bands(start,end);
  const g=svg.append("g").attr("aria-hidden","true");
  g.selectAll("rect").data(bands).join("rect").attr("class",b=>b.day?"chart-day":"chart-night").attr("x",b=>x(b.start)).attr("y",top).attr("width",b=>Math.max(0,x(b.end)-x(b.start))).attr("height",bottom-top);
  g.selectAll("text").data(bands.filter(b=>x(b.end)-x(b.start)>60)).join("text").attr("class","chart-band-label").attr("x",b=>(x(b.start)+x(b.end))/2).attr("y",top-10).attr("text-anchor","middle").text(b=>end-start>48*HOUR?(b.day?"☀":""):(b.day?"Daylight":"Night"));
 }
 function endLabels(svg,series,x,y,right,top,bottom,metric){
  const labels=series.filter(s=>s.row).map(s=>({...s,px:x(s.row.t),py:y(s.row[s.field])})).sort((a,b)=>a.py-b.py);
  // Reserve right-hand space; connect to the actual point even for old observations.
  let last=top-14;
  for(const l of labels){l.labelY=Math.max(top+5,l.py,last+15);last=l.labelY}
  if(labels.length&&last>bottom-3){const shift=last-bottom+3;for(const l of labels)l.labelY-=shift}
  const g=svg.append("g").attr("aria-hidden","true");
  for(const l of labels){
   // Label near the actual observation; do not extend lines across unreported periods.
   const near=Math.min(right+5,l.px+7),anchor=near>right-10?"start":null;
   g.append("circle").attr("cx",l.px).attr("cy",l.py).attr("r",3).attr("fill",l.color).attr("stroke","#fff9ea");
   g.append("text").attr("class","chart-end-label").attr("x",near).attr("y",l.labelY+3).attr("text-anchor",anchor||"start").attr("fill",l.color).text(value(l.row[l.field],l.field));
  }
 }
 function renderRain(options){
  const gauge=options.rain||{},end=Date.parse(gauge.end),start=end-24*HOUR,rows=(gauge.hours||[]).map(r=>({...r,t:Date.parse(r.time)})).filter(r=>Number.isFinite(r.t)&&r.t>start&&r.t<=end).sort((a,b)=>a.t-b.t);
  const frame=$("chartFrame"),width=Math.round(frame.clientWidth),height=Math.round(frame.clientHeight),available=rows.filter(r=>finite(r.precipitation));
  const key=JSON.stringify(["rain",options.demo,gauge,width,height]);if(previousKey===key)return;previousKey=key;
  if(currentMetric!=="rain"){selectedTime=null;currentMetric="rain";currentStation="rain";}
  $("chartEmpty").hidden=rows.length>0;$("chartEmpty").textContent="No hourly rainfall readings available yet.";
  $("chartInspector").hidden=!rows.length;$("chartHelp").hidden=!rows.length;
  $("chartSummary").textContent=finite(gauge.total)?gauge.total.toFixed(2)+" in · 24 reported hours":rows.length?available.length+" of 24 hourly readings · total unavailable":"No hourly rain history available";
  $("chartLegend").replaceChildren();$("tableStation").hidden=true;$("tableGust").hidden=true;$("tableMetric").textContent="Rainfall (in)";
  const rainValue=v=>finite(v)?v.toFixed(2)+" in":"Not reported";
  const body=$("readingsBody");body.replaceChildren();
  for(const r of rows.slice().reverse()){const tr=document.createElement("tr");for(const v of [options.stamp(r.time),rainValue(r.precipitation)]){const td=document.createElement("td");td.textContent=v;tr.append(td)}body.append(tr)}
  const svg=d3.select("#chart");svg.selectAll("*").remove();svg.on(".chart",null);
  svg.attr("viewBox","0 0 "+width+" "+height).attr("tabindex",rows.length?"0":null).attr("aria-label","Hourly rainfall. Empty outlined bars mean no report. Use arrow keys to explore readings.");
  if(!rows.length||width<100||height<100)return;
  const mobile=width<520,left=mobile?42:53,right=width-22,top=30,bottom=height-34;
  const x=d3.scaleUtc([new Date(start),new Date(end)],[left,right]),max=Math.max(.05,d3.max(available,r=>r.precipitation)||0),y=d3.scaleLinear([0,max*1.15],[bottom,top]).nice();
  shade(svg,x,start,end,top,bottom);
  svg.append("g").attr("class","chart-grid").attr("transform","translate("+left+",0)").call(d3.axisLeft(y).ticks(4).tickSize(-(right-left)).tickFormat(""));
  svg.append("g").attr("class","chart-axis").attr("transform","translate("+left+",0)").call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(8).tickFormat(v=>v.toFixed(2)));
  const ticks=[new Date(start),...d3.utcHour.every(mobile?8:4).range(new Date(start+2*HOUR),new Date(end-2*HOUR)),new Date(end)];
  svg.append("g").attr("class","chart-axis chart-time-axis").attr("transform","translate(0,"+bottom+")").call(d3.axisBottom(x).tickValues(ticks).tickSize(0).tickPadding(13).tickFormat(t=>options.fmtDate(t,{hour:"numeric"})));
  const w=(right-left)/24,bar=svg.append("g").selectAll("rect").data(rows).join("rect").attr("class",r=>!finite(r.precipitation)?"rain-missing":r.precipitation===0?"rain-zero":"rain-bar").attr("x",r=>x(r.t-HOUR)+w*.15).attr("width",w*.7).attr("y",r=>finite(r.precipitation)?Math.min(bottom-3,y(r.precipitation)):bottom-11).attr("height",r=>finite(r.precipitation)?Math.max(3,bottom-y(r.precipitation)):11).attr("fill",r=>finite(r.precipitation)?"#4b829d":"none").attr("stroke",r=>finite(r.precipitation)?"none":"#81949b").attr("stroke-dasharray",r=>finite(r.precipitation)?null:"2 2");
  const highlight=svg.append("rect").attr("y",top).attr("width",w).attr("height",bottom-top).attr("fill","#32596a").attr("fill-opacity",.09).attr("stroke","none").attr("pointer-events","none");
  let idx=selectedTime===null?rows.length-1:d3.bisector(r=>r.t).center(rows,selectedTime);
  function inspect(i,user=false){idx=Math.max(0,Math.min(rows.length-1,i));const r=rows[idx];if(user)selectedTime=r.t;highlight.attr("x",x(r.t-HOUR));$("chartTime").textContent="Hour ending "+options.stamp(r.time);$("chartReading").textContent="Rainfall "+rainValue(r.precipitation)}
  inspect(idx);
  function pointer(e){const [mx]=d3.pointer(e,svg.node());inspect(d3.bisector(r=>r.t).center(rows,+x.invert(mx)+HOUR/2),true)}
  svg.append("rect").attr("class","chart-hit").attr("x",left).attr("y",top).attr("width",right-left).attr("height",bottom-top).attr("fill","transparent").style("cursor","crosshair").on("pointermove.chart",e=>{if(e.pointerType!=="touch"||e.buttons===1)pointer(e)}).on("pointerdown.chart",pointer);
  svg.on("keydown.chart",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();inspect(e.key==="Home"?0:e.key==="End"?rows.length-1:idx+(e.key==="ArrowLeft"?-1:1),true)}});
 }
 // A 7-day view of actual reported values grouped in Pacific civil hours.
 const pacificHour=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"});
 function hourKey(t){const p=Object.fromEntries(pacificHour.formatToParts(new Date(t)).map(v=>[v.type,v.value]));return p.year+"-"+p.month+"-"+p.day+"T"+p.hour}
 let rhythmKey="";
 function renderRhythm(d,metric,options,local,mount){
  const el=$("rhythm");if(!el)return;
  el.hidden=options.rangeHours!==168||metric==="rain";if(el.hidden){rhythmKey="";return}
  const layers=options.location==="both"?[{name:options.localName,window:local},{name:"Mount Wilson",window:mount}]:[{name:options.location==="mountain"?"Mount Wilson":options.location==="hill"?"Upper foothills":options.localName,window:normalized(d,168)}];
  const start=layers[0].window.start,end=layers[0].window.end,keys=new Set();
  for(let t=Math.floor(start/HOUR)*HOUR;t<=end;t+=HOUR)keys.add(hourKey(t));
  const days=[...new Set([...keys].map(k=>k.slice(0,10)))],grid=days.flatMap(day=>Array.from({length:24},(_,h)=>({day,h,key:day+"T"+String(h).padStart(2,"0")})));
  for(const layer of layers){
   const grouped=d3.group(layer.window.rows.filter(r=>finite(r[metric])&&r.t>=start&&r.t<=end),r=>hourKey(r.t));
   layer.cells=grid.map(c=>{const rows=grouped.get(c.key)||[];return {...c,inRange:keys.has(c.key),count:rows.length,v:d3.median(rows,r=>r[metric])}});
  }
  const signature=JSON.stringify([metric,layers.map(l=>[l.name,l.cells]),el.clientWidth]);if(signature===rhythmKey)return;rhythmKey=signature;
  const vals=layers.flatMap(l=>l.cells.filter(c=>finite(c.v)).map(c=>c.v)),extent=d3.extent(vals),m=specs[metric];
  const palette=metric==="temperature"?["#536f8a","#e8dbb0","#a34e2c"]:metric==="humidity"?["#e4c48e","#9bb6b1","#315b7d"]:["#e8e1c8","#82a993","#24594d"];
  const color=d3.scaleLinear().domain([extent[0]??0,((extent[0]??0)+(extent[1]??1))/2,extent[1]??1]).range(palette).clamp(true);
  const root=$("rhythmGrid");root.replaceChildren();root.classList.toggle("rhythm-compare",layers.length===2);
  $("rhythmScale").textContent=vals.length?value(extent[0],metric)+"  —  "+value(extent[1],metric):"No hourly values";
  $("rhythmRamp").style.background="linear-gradient(90deg,"+palette.join(",")+")";
  const clock=h=>h===0?"12 AM":h===12?"12 PM":h<12?h+" AM":(h-12)+" PM";
  const dateLabel=day=>new Intl.DateTimeFormat("en-US",{weekday:"short",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"))+" "+Number(day.slice(-2));
  function describe(layer,c){return layer.name+" · "+dateLabel(c.day)+", "+clock(c.h)+" · "+(finite(c.v)?value(c.v,metric)+" median · "+c.count+" "+(c.count===1?"reading":"readings"):c.inRange?"No reading":"Outside selected window")}
  for(const [i,layer] of layers.entries()){
   const panel=document.createElement("div");panel.className="rhythm-plot";const heading=document.createElement("h4");heading.textContent=layer.name;panel.append(heading);root.append(panel);
   const width=Math.max(266,Math.floor(panel.clientWidth||el.clientWidth)),left=43,right=5,top=20,cw=(width-left-right)/24,ch=width<450?22:24,height=top+days.length*ch+5;
   const svg=d3.select(panel).append("svg").attr("viewBox","0 0 "+width+" "+height).attr("role","img").attr("tabindex","0").attr("aria-label",layer.name+" hourly "+m.label.toLowerCase()+" heatmap. Arrow keys select a cell.");
   const pattern=svg.append("defs").append("pattern").attr("id","rhythm-missing-"+i).attr("width",5).attr("height",5).attr("patternUnits","userSpaceOnUse");pattern.append("path").attr("d","M0 5L5 0").attr("stroke","#c8c3b4").attr("stroke-width",.8);
   svg.selectAll(".rhythm-hour").data(width<540?[0,6,12,18]:[0,3,6,9,12,15,18,21]).join("text").attr("class","rhythm-hour").attr("x",h=>left+h*cw).attr("y",12).text(h=>clock(h).replace(" ",""));
   svg.selectAll(".rhythm-date").data(days).join("text").attr("class","rhythm-date").attr("x",0).attr("y",(d,j)=>top+j*ch+ch*.65).text(dateLabel);
   const cells=svg.selectAll(".rhythm-cell").data(layer.cells).join("rect").attr("class",c=>"rhythm-cell "+(finite(c.v)?"reported":c.inRange?"missing":"outside")).attr("x",c=>left+c.h*cw).attr("y",c=>top+days.indexOf(c.day)*ch).attr("width",Math.max(1,cw-1.5)).attr("height",ch-2).attr("rx",2).attr("fill",c=>finite(c.v)?extent[0]===extent[1]?palette[1]:color(c.v):c.inRange?"url(#rhythm-missing-"+i+")":"transparent").attr("stroke",c=>c.inRange?"none":"#e7e1d1").attr("stroke-width",.5);
   cells.append("title").text(c=>describe(layer,c));
   let index=layer.cells.findLastIndex(c=>finite(c.v));if(index<0)index=layer.cells.findIndex(c=>c.inRange);if(index<0)index=0;
   const outline=svg.append("rect").attr("width",Math.max(1,cw-1.5)).attr("height",ch-2).attr("rx",2).attr("fill","none").attr("stroke","#203930").attr("stroke-width",1.7).attr("visibility","hidden").attr("pointer-events","none");
   function inspect(j){index=Math.min(layer.cells.length-1,Math.max(0,j));const c=layer.cells[index];outline.attr("x",left+c.h*cw).attr("y",top+days.indexOf(c.day)*ch).attr("visibility","visible");$("rhythmReading").textContent=describe(layer,c)}
   cells.on("pointerenter",(_,c)=>inspect(layer.cells.indexOf(c))).on("pointerdown",(_,c)=>inspect(layer.cells.indexOf(c)));
   svg.on("focus",()=>inspect(index)).on("keydown",e=>{const n={ArrowLeft:-1,ArrowRight:1,ArrowUp:-24,ArrowDown:24}[e.key];if(n!==undefined||e.key==="Home"||e.key==="End"){e.preventDefault();inspect(e.key==="Home"?0:e.key==="End"?layer.cells.length-1:index+n)}});
  }
  $("rhythmReading").textContent="Select an hour to see its median reading.";
 }
 function render(d,metric,options){
  if(typeof d3==="undefined"){$("chartEmpty").hidden=false;$("chartEmpty").textContent="Charts could not load. Current readings remain available.";return;}
  const range=options.rangeHours||24,local24=normalized(options.local),mount24=normalized(options.mountain);
  const local=normalized(options.local,range),mount=normalized(options.mountain,range);
  for(const field of ["temperature","wind","gust","humidity"])spark("spark-"+field,field,local24.rows,local24.start,local24.end,field==="temperature");
  spark("spark-mountain","temperature",mount24.rows,mount24.start,mount24.end,false,100*60000,"#f0d394");
  renderRhythm(d,metric,options,local,mount);
  if(metric==="rain"){renderRain(options);return;}
  if(options.location==="both"){renderComparison(metric,options,local,mount);return;}
  $("tableStation").hidden=true;
  const {rows,start,end}=normalized(d,range),fields=metric==="wind"?["wind","gust"]:[metric],m=specs[metric],gap=options.location==="mountain"?100*60000:options.location==="hill"?GAP:GAP;
  const relevant=rows.filter(r=>fields.some(f=>finite(r[f]))),primary=rows.filter(r=>finite(r[metric])),allValues=relevant.flatMap(r=>fields.filter(f=>finite(r[f])).map(f=>r[f]));
  const stationKey=(options.demo?"sample:":"live:")+(d?.station||"none")+":"+options.location;
  if(currentMetric!==metric||stationKey!==currentStation){selectedTime=null;currentMetric=metric;currentStation=stationKey;}
  const frame=$("chartFrame"),width=Math.round(frame.clientWidth),height=Math.round(frame.clientHeight);
  const key=JSON.stringify([metric,stationKey,start,end,rows,width,height,options.mode]);
  if(previousKey===key)return;previousKey=key;
  const empty=$("chartEmpty"),inspector=$("chartInspector"),help=$("chartHelp"),legend=$("chartLegend");
  empty.hidden=!!relevant.length;empty.textContent="No station readings available yet.";
  inspector.hidden=!relevant.length;help.hidden=!relevant.length;
  const summary=$("chartSummary");summary.replaceChildren();
  if(primary.length){
   const vals=primary.map(r=>r[metric]),strong=document.createElement("strong");
   strong.textContent=metric==="wind"?"Wind "+value(d3.min(vals),"wind")+" – "+value(d3.max(vals),"wind"):value(d3.min(vals),metric)+" – "+value(d3.max(vals),metric);
   summary.append(strong,document.createTextNode(" observed range"));
  }else summary.textContent=metric==="wind"&&relevant.length?"Wind speed not reported":"No "+m.label.toLowerCase()+" history available";
  legend.replaceChildren();
  if(relevant.length)for(const f of fields){
   const lbl=document.createElement("span"),swatch=document.createElement("i");swatch.style.background=specs[f].color;swatch.className=f==="gust"?"legend-line gust-line":"legend-line";if(!relevant.some(r=>finite(r[f])))continue;
   lbl.append(swatch,document.createTextNode(specs[f].label));legend.append(lbl);
  }
  $("tableMetric").textContent=m.label+" ("+m.unit+")";$("tableGust").hidden=metric!=="wind";
  const body=$("readingsBody");body.replaceChildren();
  // Full reading table remains accessible for all observations in the displayed window.
  for(const r of relevant.slice().reverse()){
   const tr=document.createElement("tr");for(const v of [options.stamp(r.time),value(r[metric],metric),...(metric==="wind"?[value(r.gust,"gust")]:[])]){const td=document.createElement("td");td.textContent=v;tr.append(td);}body.append(tr);
  }
  const svg=d3.select("#chart");svg.selectAll("*").remove();svg.on(".chart",null);
  svg.attr("viewBox","0 0 "+width+" "+height).attr("tabindex",relevant.length?"0":null)
    .attr("aria-label",m.label+" over the selected history window. Use left and right arrow keys to explore reported readings. A data table is available below.");
  if(!relevant.length||width<100||height<100)return;
  const mobile=width<520, margin={left:mobile?38:48,right:mobile?48:55,top:32,bottom:34},left=margin.left,right=width-margin.right,top=margin.top,bottom=height-margin.bottom;
  const x=d3.scaleUtc([new Date(start),new Date(end)],[left,right]);
  const ext=d3.extent(allValues);let pad=Math.max(metric==="temperature"?3:5,(ext[1]-ext[0])*.18),
    lo=metric==="wind"||metric==="humidity"?0:Math.floor((ext[0]-pad)/5)*5,
    hi=metric==="humidity"?100:Math.ceil((ext[1]+pad)/5)*5;
  if(hi<=lo)hi=lo+10;
  const y=d3.scaleLinear([lo,hi],[bottom,top]);
  shade(svg,x,start,end,top,bottom);
  const yFmt=v=>metric==="temperature"?Math.round(v)+"°":metric==="humidity"?Math.round(v)+"%":Math.round(v);
  svg.append("g").attr("class","chart-grid").attr("transform","translate("+left+",0)").call(d3.axisLeft(y).ticks(5).tickSize(-(right-left)).tickFormat(""));
  svg.append("g").attr("class","chart-axis").attr("transform","translate("+left+",0)").call(d3.axisLeft(y).ticks(5).tickSize(0).tickPadding(10).tickFormat(yFmt));
  const spacing=range>48?(mobile?48:24):range>24?(mobile?12:8):(mobile?8:4),edge=(spacing*.45)*HOUR;
  const timeTicks=[new Date(start),...d3.utcHour.every(spacing).range(new Date(start+edge),new Date(end-edge)),new Date(end)];
  svg.append("g").attr("class","chart-axis chart-time-axis").attr("transform","translate(0,"+bottom+")").call(d3.axisBottom(x).tickValues(timeTicks).tickSize(0).tickPadding(13).tickFormat((t,i)=>i===0?(range===168?"7d ago":range+"h ago"):i===timeTicks.length-1?"Now":options.fmtDate(t,range>48?{weekday:"short"}:range>24?{weekday:"short",hour:"numeric"}:{hour:"numeric"})));
  const defs=svg.append("defs"),grad=defs.append("linearGradient").attr("id","chart-fill").attr("x1","0").attr("x2","0").attr("y1","0").attr("y2","1");
  grad.append("stop").attr("offset","0%").attr("stop-color",m.light).attr("stop-opacity",.32);grad.append("stop").attr("offset","100%").attr("stop-color",m.light).attr("stop-opacity",.025);
  defs.append("clipPath").attr("id","plot-clip").append("rect").attr("x",left-4).attr("y",top-4).attr("width",right-left+8).attr("height",bottom-top+8);
  const plot=svg.append("g").attr("clip-path","url(#plot-clip)");
  const area=d3.area().x(r=>x(r.t)).y0(bottom).y1(r=>y(r[metric]));
  plot.append("g").selectAll("path").data(segments(rows,metric,gap).filter(s=>s.length>1)).join("path").attr("d",area).attr("fill","url(#chart-fill)");
  for(const f of fields)linePaths(plot.append("g").attr("class","series-"+f),segments(rows,f,gap),x,y,f,specs[f].color,f==="gust"?2.1:3,f==="gust"?"5 4":null);
  endLabels(svg,fields.map(field=>({field,row:rows.filter(r=>finite(r[field])).at(-1),color:specs[field].color})),x,y,right,top,bottom,metric);
  // A real high/low, never a smoothed or inferred value. Label only one if equal.
  const mark=[];
  if(metric==="wind"){
   const gustPts=relevant.filter(r=>finite(r.gust));if(gustPts.length)mark.push({row:d3.greatest(gustPts,r=>r.gust),field:"gust",label:"Peak gust",above:true});
  }else if(primary.length){
   const hiRow=d3.greatest(primary,r=>r[metric]),loRow=d3.least(primary,r=>r[metric]);
   mark.push({row:hiRow,field:metric,label:"High",above:true});
   if(hiRow[metric]!==loRow[metric])mark.push({row:loRow,field:metric,label:"Low",above:false});
  }
  for(const a of mark){
   const px=x(a.row.t),py=y(a.row[a.field]),color=specs[a.field].color;
   const label=a.label+" "+value(a.row[a.field],a.field);
   const tx=Math.min(right-4,Math.max(left+4,px));
   const group=svg.append("g").attr("class","chart-extreme").attr("aria-hidden","true");
   group.append("circle").attr("cx",px).attr("cy",py).attr("r",4.2).attr("stroke",color).attr("stroke-width",2).attr("fill","white");
   group.append("text").attr("x",Math.max(left+4,Math.min(right-4,tx))).attr("y",a.above?Math.max(13,py-12):Math.min(bottom+2,py+17)).attr("text-anchor",px<left+(mobile?60:90)?"start":px>right-(mobile?60:90)?"end":"middle").attr("fill",color).text(label);
  }
  const focus=svg.append("g").attr("class","chart-focus").style("pointer-events","none");
  const cross=focus.append("line").attr("class","chart-crosshair").attr("y1",top).attr("y2",bottom).attr("stroke","#7d9286").attr("stroke-dasharray","3 3");
  const points=focus.append("g");
  function inspect(index,userSelected=false){
   const r=relevant[Math.max(0,Math.min(relevant.length-1,index))];if(userSelected)selectedTime=r.t;
   const cx=x(r.t);cross.attr("x1",cx).attr("x2",cx);
   points.selectAll("circle").data(fields.filter(f=>finite(r[f]))).join("circle").attr("cx",cx).attr("cy",f=>y(r[f])).attr("r",5).attr("fill",f=>specs[f].color).attr("stroke","white").attr("stroke-width",2);
   $("chartTime").textContent=options.stamp(r.time);$("chartReading").textContent=fields.map(f=>specs[f].label+" "+value(r[f],f)).join(" · ");
  }
  const bisect=d3.bisector(r=>r.t).center;let idx=selectedTime===null?relevant.length-1:bisect(relevant,selectedTime);
  inspect(idx);
  const overlay=svg.append("rect").attr("class","chart-hit").attr("x",left).attr("y",top).attr("width",right-left).attr("height",bottom-top).attr("fill","transparent").style("cursor","crosshair");
  function fromPointer(event){const [mx]=d3.pointer(event,svg.node());idx=bisect(relevant,+x.invert(Math.min(right,Math.max(left,mx))));inspect(idx,true);}
  overlay.on("pointermove.chart",e=>{if(e.pointerType!=="touch"||e.buttons===1)fromPointer(e);}).on("pointerdown.chart",fromPointer);
  svg.on("keydown.chart",event=>{
   const delta={ArrowLeft:-1,ArrowRight:1}[event.key];
   if(delta!==undefined){event.preventDefault();idx=Math.max(0,Math.min(relevant.length-1,idx+delta));inspect(idx,true);}
   else if(event.key==="Home"||event.key==="End"){event.preventDefault();idx=event.key==="Home"?0:relevant.length-1;inspect(idx,true);}
  });
 }

 function renderComparison(metric,options,local,mount){
   const frame=$("chartFrame"),width=Math.round(frame.clientWidth),height=Math.round(frame.clientHeight);
   const start=local.start,end=local.end,m=specs[metric],sources=[
     {name:options.localName,label:"Canyon · "+options.localName,color:"#9f5b27",gap:GAP,rows:local.rows,id:"canyon"},
     {name:"Mount Wilson",label:"Mount Wilson",color:"#3d7294",gap:100*60000,rows:mount.rows,id:"mountain"}
   ];
   // Sources retain separate timestamps. Only measured values are plotted; no joining or interpolation.
   const all=sources.flatMap(src=>src.rows.filter(r=>finite(r[metric])).map(r=>({...r,src}))).sort((a,b)=>a.t-b.t);
   const key=JSON.stringify(["both",metric,options.demo,start,end,width,height,sources.map(s=>[s.name,s.rows])]);
   if(key===previousKey)return;
   previousKey=key;if(currentMetric!==metric||currentStation!=="compare:"+options.demo){selectedTime=null;currentMetric=metric;currentStation="compare:"+options.demo}
   $("chartEmpty").hidden=!!all.length;$("chartEmpty").textContent="No observations for this metric.";
   $("chartInspector").hidden=!all.length;$("chartHelp").hidden=!all.length;$("tableStation").hidden=false;$("tableGust").hidden=true;
   $("tableMetric").textContent=(metric==="wind"?"Wind speed":m.label)+" ("+m.unit+")";
   const summary=$("chartSummary");summary.replaceChildren();
   const strong=document.createElement("strong");strong.textContent=metric==="wind"?"Wind speed":m.label;summary.append(strong,document.createTextNode(" · Compare observed readings"));
   const legend=$("chartLegend");legend.replaceChildren();
   // Include unavailable series in legend with text rather than imply zero.
   for(const src of sources){const l=document.createElement("span"),sw=document.createElement("i");sw.className="legend-line"+(src.id==="mountain"?" mountain-dash":"");sw.style.background=src.id==="mountain"?"repeating-linear-gradient(90deg,"+src.color+" 0 5px,transparent 5px 8px)":src.color;l.append(sw,document.createTextNode(src.label+(src.rows.some(r=>finite(r[metric]))?" · "+value(d3.min(src.rows,r=>finite(r[metric])?r[metric]:undefined),metric)+"–"+value(d3.max(src.rows,r=>finite(r[metric])?r[metric]:undefined),metric):" (no data)")));legend.append(l);}
   const body=$("readingsBody");body.replaceChildren();
   for(const r of all.slice().reverse()){const tr=document.createElement("tr");for(const v of [options.stamp(r.time),r.src.name,value(r[metric],metric)]){const td=document.createElement("td");td.textContent=v;tr.append(td)}body.append(tr)}
   const svg=d3.select("#chart");svg.selectAll("*").remove();svg.on(".chart",null);
   svg.attr("viewBox","0 0 "+width+" "+height).attr("tabindex",all.length?"0":null).attr("aria-label",m.label+" comparison of canyon and Mount Wilson observations. Use arrow keys or the readings table.");
   if(!all.length||width<100||height<100)return;
   const mobile=width<520,left=mobile?38:48,right=width-(mobile?48:55),top=30,bottom=height-34;
   const x=d3.scaleUtc([new Date(start),new Date(end)],[left,right]),ext=d3.extent(all,r=>r[metric]),pad=Math.max(4,(ext[1]-ext[0])*.18);
   let lo=metric==="temperature"?Math.floor((ext[0]-pad)/5)*5:0,hi=metric==="humidity"?100:Math.ceil((ext[1]+pad)/5)*5;if(hi<=lo)hi=lo+10;
   const y=d3.scaleLinear([lo,hi],[bottom,top]),yFmt=v=>Math.round(v)+(metric==="temperature"?"°":metric==="humidity"?"%":"");
   shade(svg,x,start,end,top,bottom);
   svg.append("g").attr("class","chart-grid").attr("transform","translate("+left+",0)").call(d3.axisLeft(y).ticks(5).tickSize(-(right-left)).tickFormat(""));
   svg.append("g").attr("class","chart-axis").attr("transform","translate("+left+",0)").call(d3.axisLeft(y).ticks(5).tickSize(0).tickPadding(10).tickFormat(yFmt));
   const range=options.rangeHours||24,step=range>48?(mobile?48:24):range>24?(mobile?12:8):(mobile?8:4),edge=step*.45*HOUR,ticks=[new Date(start),...d3.utcHour.every(step).range(new Date(start+edge),new Date(end-edge)),new Date(end)];
   svg.append("g").attr("class","chart-axis chart-time-axis").attr("transform","translate(0,"+bottom+")").call(d3.axisBottom(x).tickValues(ticks).tickSize(0).tickPadding(13).tickFormat((t,i)=>i===0?(range===168?"7d ago":range+"h ago"):i===ticks.length-1?"Now":options.fmtDate(t,range>48?{weekday:"short"}:range>24?{weekday:"short",hour:"numeric"}:{hour:"numeric"})));
   svg.append("defs").append("clipPath").attr("id","compare-clip").append("rect").attr("x",left-3).attr("y",top-3).attr("width",right-left+6).attr("height",bottom-top+6);
   const plot=svg.append("g").attr("clip-path","url(#compare-clip)");
   for(const src of sources){
    const groups=segments(src.rows,metric,src.gap);
    const grad=svg.select("defs").append("linearGradient").attr("id","compare-fill-"+src.id).attr("x1","0").attr("x2","0").attr("y1","0").attr("y2","1");
    grad.append("stop").attr("offset","0%").attr("stop-color",src.color).attr("stop-opacity",.19);grad.append("stop").attr("offset","100%").attr("stop-color",src.color).attr("stop-opacity",.015);
    plot.append("g").selectAll("path").data(groups.filter(g=>g.length>1)).join("path").attr("d",d3.area().x(r=>x(r.t)).y0(bottom).y1(r=>y(r[metric]))).attr("fill","url(#compare-fill-"+src.id+")");
    linePaths(plot.append("g").attr("class","series-"+src.id),groups,x,y,metric,src.color,3,src.id==="mountain"?"6 3":null);
   }
   endLabels(svg,sources.map(src=>({field:metric,row:src.rows.filter(r=>finite(r[metric])).at(-1),color:src.color})),x,y,right,top,bottom,metric);
   if(metric==="wind"){
    const gustRows=local.rows.filter(r=>finite(r.gust));if(gustRows.length){const peak=d3.greatest(gustRows,r=>r.gust);const px=x(peak.t),py=top+6;
     const g=svg.append("g").attr("class","chart-gust-note");g.append("line").attr("x1",px).attr("x2",px).attr("y1",top+18).attr("y2",bottom).attr("stroke","#a1583d").attr("stroke-dasharray","3 5").attr("opacity",.5);
     g.append("text").attr("x",Math.min(right-4,Math.max(left+4,px))).attr("y",py).attr("fill","#a1583d").attr("text-anchor",px>right-110?"end":px<left+110?"start":"middle").text("Peak canyon gust "+value(peak.gust,"gust"));
    }
   }
   if(metric==="temperature"&&!mobile){
    const pts=local.rows.filter(r=>finite(r.temperature));
    if(pts.length){const high=d3.greatest(pts,r=>r.temperature),low=d3.least(pts,r=>r.temperature);
     for(const a of [{r:high,name:"Canyon high",dy:-14},...(low.temperature!==high.temperature?[{r:low,name:"Canyon low",dy:17}]:[])]){
      const px=x(a.r.t),py=y(a.r.temperature),g=svg.append("g").attr("class","chart-extreme");
      g.append("circle").attr("cx",px).attr("cy",py).attr("r",4).attr("fill","#fff9ea").attr("stroke","#9f5b27").attr("stroke-width",2);
      g.append("text").attr("x",px).attr("y",py+a.dy).attr("text-anchor",px<left+100?"start":px>right-100?"end":"middle").attr("fill","#9f5b27").text(a.name+" "+value(a.r.temperature,"temperature"));
     }
    }
   }
   const focus=svg.append("g").style("pointer-events","none"),cross=focus.append("line").attr("y1",top).attr("y2",bottom).attr("stroke","#7d9286").attr("stroke-dasharray","3 3"),dot=focus.append("circle").attr("r",5).attr("stroke","white").attr("stroke-width",2);
   let idx=selectedTime===null?all.length-1:d3.bisector(r=>r.t).center(all,selectedTime);
   function inspect(i,user=false){idx=Math.min(all.length-1,Math.max(0,i));const r=all[idx],px=x(r.t);if(user)selectedTime=r.t;cross.attr("x1",px).attr("x2",px);dot.attr("cx",px).attr("cy",y(r[metric])).attr("fill",r.src.color);$("chartTime").textContent=options.stamp(r.time);$("chartReading").textContent=r.src.name+" · "+value(r[metric],metric)}
   function pointer(e){const [mx]=d3.pointer(e,svg.node());inspect(d3.bisector(r=>r.t).center(all,+x.invert(Math.min(right,Math.max(left,mx)))),true)}
   inspect(idx);
   svg.append("rect").attr("class","chart-hit").attr("x",left).attr("y",top).attr("width",right-left).attr("height",bottom-top).attr("fill","transparent").style("cursor","crosshair").on("pointermove.chart",e=>{if(e.pointerType!=="touch"||e.buttons===1)pointer(e)}).on("pointerdown.chart",pointer);
   svg.on("keydown.chart",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();inspect(e.key==="Home"?0:e.key==="End"?all.length-1:idx+(e.key==="ArrowLeft"?-1:1),true)}});
 }
 return {render,segments,normalized,elevation};
})();
