"use strict";
const $=id=>document.getElementById(id),demo=new URLSearchParams(location.search).get("sample")==="1",hour=3600000;
const colors={wind:"#a45e36",humidity:"#42748d",fuel:"#74864e",grid:"#d9cdb3",ink:"#314c3e"};
const fmt=(t,opts={month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",...opts}).format(new Date(t));
const fieldDate=r=>fmt(r.time,{month:"short",day:"numeric",year:"numeric",...(r.sample_date?{timeZone:"UTC"}:{})});
const iso=t=>new Date(t).toISOString(),has=v=>typeof v==="number"&&Number.isFinite(v),val=(v,u="")=>has(v)?Math.round(v)+u:"—",ts=r=>Date.parse(r.time),txt=(id,s)=>$(id).textContent=s;
const stationNames={HNGC1:"Henninger Flats",CEKC1:"Clear Creek",CHOC1:"Chilao",KMWS:"Mount Wilson"};
const staticPreview=window.FOOTHILL_STATIC===true;
let data=null,range=48,selectedTime=null,modelSample=[],busy=false,interrupted=false;
function makeSample(){
 const n=Date.now(),end=Math.floor(n/hour)*hour,stations={},forecasts={};
 for(const [i,sid] of Object.keys(stationNames).slice(0,3).entries()){
  const history=Array.from({length:168},(_,j)=>{const t=end-(167-j)*hour,h=(j%24)/24*Math.PI*2,dr=3*Math.sin(j/16),w=5+i*3+Math.max(0,8*Math.sin(h))+j/50;return{time:iso(t),temperature:58-i*6+11*Math.sin(h),humidity:Math.max(8,40-14*Math.sin(h)-j/20+i*4),wind:w,gust:w+4+2*Math.sin(h),direction:(15+i*35+40*Math.sin(j/6)+360)%360,fuel:Math.max(5,15+dr-i-j/35),rain:0}});
  stations[sid]={name:stationNames[sid],elevation:[2800,3832,5295][i],current:history.at(-1),history,state:"reporting"};
  forecasts[sid]={state:"ok",issued:iso(end-hour),periods:Array.from({length:48},(_,j)=>({start:iso(end+(j+1)*hour),end:iso(end+(j+2)*hour),wind:10+i*2+12*Math.sin(j/8)**2,humidity:Math.max(8,29-18*Math.sin(j/13)),temperature:66-i*4,rainChance:0}))};
 }
 const summit=stations.CHOC1.history.map((r,i)=>({...r,temperature:r.temperature-7,wind:r.wind+3,gust:r.gust+5,direction:(r.direction+15)%360}));
 const local=stations.HNGC1.history.map(r=>({...r,temperature:r.temperature+7,wind:r.wind*.65,gust:r.gust*.65,direction:(r.direction+20)%360}));
 const y=new Date(n).getUTCFullYear();
 const live_fuel=[96,110,119,112,90,77,71,65,61,59,65,79].map((v,i)=>({time:iso(Date.UTC(y-1,i,15,18)),site:"Illustrative foothill site",species:"Chamise",moisture:v,source:null}));
 return {as_of:iso(n),stations,forecasts,rain30:{total:0.57,count:720,end:iso(end),state:"ok"},alerts:{state:"sample",alerts:[],checked:iso(n),checkedPoints:[]},fems:{state:"sample",rows:[]},live_fuel,
 weather:{mode:"primary",station:"SE597",current:local.at(-1),history:local,mountain:{current:summit.at(-1),history:summit,mode:"primary"},hill:{current:{time:iso(end-hour),temperature:54},mode:"primary"},rain:{gauges:[{total:.12,status:"reporting",end:iso(end),hours:Array.from({length:24},(_,i)=>({time:iso(end-(23-i)*hour),precipitation:i===5?.05:i===6?.07:0}))}]}}};
}
function node(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x}
function stamp(r){return r?.time?fmt(r.time)+" PT":"Not reported"}
function stateText(s){return demo?"Sample":s==="reporting"||s==="primary"||s==="backup"||s==="ok"?"Reported":s==="stale"||s==="cached"?"Last available":"Unavailable"}
function renderAlerts(){
 const a={...(data?.alerts||{})},out=$("alerts");out.replaceChildren();if(!demo&&(!a.checked||Date.now()-Date.parse(a.checked)>15*60000))a.state="unavailable";a.alerts=(a.alerts||[]).filter(r=>Date.parse(r.expires)>Date.now());$("official").classList.toggle("warning",!demo&&!interrupted&&a.alerts?.length>0);
 $("bulletin").hidden=true;$("santaAna").hidden=true;$("santaAnaExcerpt").hidden=true;
 if(demo){txt("alertText","Sample preview · official alerts are not checked in sample mode.");txt("alertScope","");return}
 if(interrupted||a.state==="unavailable"||!a.state){txt("alertText","NWS alert status is unavailable. Check official alerts directly.");}
 else if(a.state==="waiting"){txt("alertText","Checking National Weather Service…")}
 else if(a.alerts.length){txt("alertText",a.alerts.length+" official "+(a.alerts.length===1?"alert":"alerts")+" returned for monitored locations.")}
 else if(a.state==="ok"){txt("alertText","No matching fire weather alerts returned for the checked locations.")}
 else{txt("alertText","Only some locations could be checked; regional alert status is incomplete.")}
 for(const r of (a.alerts||[])){
  const el=node("details"),sum=node("summary",null,r.event+" · "+r.points.join(", "));el.append(sum);
  for(const text of [r.headline,r.areas,"Expires "+fmt(r.expires)+" PT",r.description,r.instruction].filter(Boolean))el.append(node("p",null,text));
  if(interrupted||a.state==="unavailable")el.prepend(node("p","subtle","Last available alert; current status unverified."));
  out.append(el)
 }
 const bulletin=data?.bulletin;
 if(bulletin?.text&&bulletin.issued&&Date.now()-Date.parse(bulletin.issued)<=48*hour&&!interrupted){
  const paras=bulletin.text.split(/\n\s*\n/),relevant=paras.filter(p=>/santa ana/i.test(p));
  $("santaAna").hidden=false;
  const excerpt=relevant.find(p=>p.trim().length<=1100);if(excerpt){$("santaAnaExcerpt").hidden=false;txt("santaAnaQuote",excerpt.trim())}
  txt("santaAnaText",relevant.length?"NWS Los Angeles/Oxnard regional discussion · "+fmt(bulletin.issued)+" PT. Santa Ana winds are mentioned in the issued bulletin below. Read the complete discussion for context.":"The issued NWS regional bulletin does not specifically mention Santa Ana winds. This is not an all-clear.");
 }else {$("santaAna").hidden=false;txt("santaAnaText","No current NWS regional bulletin available for this summary. See the official outlook for agency reporting.");}
 if(bulletin?.text){$("bulletin").hidden=false;txt("bulletinTime",(bulletin.state==="ok"&&!interrupted?"Issued ":"Last available · issued ")+fmt(bulletin.issued)+" PT · Los Angeles/Oxnard regional bulletin");txt("bulletinText",bulletin.text)}
 txt("alertScope",a.checked?"Checked "+fmt(a.checked)+" PT · "+(a.checkedPoints||[]).length+" of 5 point locations · "+(a.state==="ok"&&!interrupted?"Not a regional all-clear.":"Coverage incomplete."):"Point checks cover selected station locations, not the full 20-mile area.");
}
function vegetation(target,type){
 const s=d3.select(target).append("svg").attr("viewBox","0 0 90 58").attr("aria-hidden","true");
 if(type==="grass"){
  for(let i=0;i<10;i++){let x=19+i*5,y=7+(i%4)*5;s.append("path").attr("d",`M45 55 Q${x-4} ${23+i%3*5} ${x} ${y}`).attr("fill","none").attr("stroke",i%2?"#9b793e":"#c09a53").attr("stroke-width",1.5);s.append("ellipse").attr("cx",x).attr("cy",y+2).attr("rx",2).attr("ry",5).attr("fill","#b88e4c").attr("transform",`rotate(${(i-5)*8} ${x} ${y})`)}
 }else if(type==="twig"){
  for(const p of ["M14 49L73 12M30 39L22 15M50 28L69 34M42 31L49 10","M19 45L55 8M33 30L13 22"]){s.append("path").attr("d",p).attr("stroke","#87683d").attr("stroke-width",3).attr("fill","none").attr("stroke-linecap","round")}
 }else if(type==="branch"){
  s.append("path").attr("d","M13 44L70 14L81 24L25 55Z").attr("fill","#a67c49");s.append("path").attr("d","M45 27L38 5L47 3L57 23").attr("fill","#927246");s.append("ellipse").attr("cx",19).attr("cy",49).attr("rx",7).attr("ry",9).attr("fill","#d6b980").attr("transform","rotate(-35 19 49)");s.append("path").attr("d","M25 43L73 19M30 48L77 24").attr("stroke","#6e5235").attr("stroke-width",1.5)
 }else{
  s.append("path").attr("d","M25 7L76 13Q88 29 75 48L25 52Z").attr("fill","#86643e");s.append("ellipse").attr("cx",25).attr("cy",29).attr("rx",20).attr("ry",23).attr("fill","#c3a368").attr("stroke","#86643e").attr("stroke-width",3);for(let r=4;r<=16;r+=4)s.append("ellipse").attr("cx",25).attr("cy",29).attr("rx",r).attr("ry",r+2).attr("stroke","#94713f").attr("fill","none");s.append("path").attr("d","M46 15L76 19M47 29L81 31M45 44L76 43").attr("fill","none").attr("stroke","#563e28").attr("stroke-width",2)
 }
}
function widthOf(id){return Math.max(300,Math.floor($(id).getBoundingClientRect().width||600))}
function split(rows,key,maxGap=100*60000){
 let all=[],group=[],prev=null;
 for(const r of rows){let t=ts(r);if(!has(r[key])||!Number.isFinite(t)){if(group.length)all.push(group);group=[];prev=null;continue}
  if(prev!==null&&t-prev>maxGap){all.push(group);group=[]}group.push(r);prev=t}
 if(group.length)all.push(group);return all;
}
function drawSeries(g,rows,key,x,y,color,dash=false,gap=100*60000){
 for(const group of split(rows,key,gap)){
  if(group.length===1)g.append("circle").attr("cx",x(new Date(group[0].time))).attr("cy",y(group[0][key])).attr("r",3).attr("fill",color);
  else g.append("path").datum(group).attr("d",d3.line().x(r=>x(new Date(r.time))).y(r=>y(r[key]))).attr("fill","none").attr("stroke",color).attr("stroke-width",2.2).attr("stroke-linejoin","round").attr("stroke-dasharray",dash?"5 4":null);
 }
}
function timeline(){
 const sid=$("station").value,station=data?.stations?.[sid]||{},n=Date.parse(data?.as_of)||Date.now(),start=n-(range===48?24:range)*hour,end=n+(range===48?24*hour:0);
 const actual=(station.history||[]).filter(r=>ts(r)>=start&&ts(r)<=n),fc=data?.forecasts?.[sid]||{},forecastRows=range===48&&!interrupted&&["ok","cached"].includes(fc.state)?(fc.periods||[]).map(r=>({...r,time:r.start})).filter(r=>ts(r)>=n&&ts(r)<=end):[];
 const el=$("timeline");el.replaceChildren();
 const w=widthOf("timeline"),left=w<450?44:58,right=14,rowH=110,top=25,h=rowH*3+54;
 const svg=d3.select(el).append("svg").attr("viewBox",`0 0 ${w} ${h}`).attr("role","img").attr("aria-label","Hourly chart of wind, humidity and measured wood moisture");
 const x=d3.scaleTime().domain([new Date(start),new Date(end)]).range([left,w-right]);
 const scales={};
 const series=[["wind","Wind speed","mph",colors.wind],["humidity","Humidity","%",colors.humidity],["fuel","Wood moisture","%",colors.fuel]];
 if(range===48){svg.append("text").attr("x",left).attr("y",13).attr("font-size",10).attr("font-weight",700).attr("fill","#416759").text("OBSERVATIONS");svg.append("rect").attr("x",x(new Date(n))).attr("y",top).attr("width",w-right-x(new Date(n))).attr("height",rowH*3).attr("fill","#e8d9bb").attr("opacity",.45);
 svg.append("text").attr("x",x(new Date(n))+5).attr("y",13).attr("font-size",10).attr("font-weight",700).attr("fill","#746548").text(forecastRows.length?"NWS FORECAST":w<450?"NO FORECAST":"FORECAST UNAVAILABLE");}
 series.forEach(([key,label,unit,color],i)=>{
  const y0=top+i*rowH,rows=actual.concat(forecastRows),max=key==="humidity"?100:Math.max(key==="fuel"?20:15,d3.max(rows,r=>key==="wind"&&has(r.windHigh)?r.windHigh:has(r[key])?r[key]:0)||0);
  const y=d3.scaleLinear().domain([0,max]).nice().range([y0+rowH-16,y0+30]);scales[key]=y;
  svg.append("rect").attr("x",left).attr("y",y0+25).attr("width",w-left-right).attr("height",rowH-39).attr("rx",4).attr("fill",color).attr("fill-opacity",.035);
  svg.append("text").attr("x",left).attr("y",y0+14).attr("font-size",12).attr("font-weight",700).attr("fill",color).text(label+" ("+unit+")");
  const axis=d3.axisLeft(y).ticks(3).tickSize(-(w-left-right)).tickFormat(d3.format("~g"));
  const ag=svg.append("g").attr("transform",`translate(${left},0)`).call(axis);ag.select(".domain").remove();ag.selectAll("line").attr("stroke",colors.grid).attr("stroke-dasharray","2 3");ag.selectAll("text").attr("fill","#697469").attr("font-size",10);
  // Filled area never bridges a gap in measured observations.
  for(const g of split(actual,key).filter(g=>g.length>1))svg.append("path").datum(g).attr("d",d3.area().x(r=>x(new Date(r.time))).y0(y(0)).y1(r=>y(r[key]))).attr("fill",color).attr("fill-opacity",.13);
  drawSeries(svg,actual,key,x,y,color);
  if(key==="wind"){
   const ranges=forecastRows.filter(r=>has(r.windLow)&&has(r.windHigh)&&r.windLow!==r.windHigh);
   for(const group of split(ranges,"windLow",65*60000)){
    if(group.length===1){const r=group[0];svg.append("line").attr("x1",x(new Date(r.time))).attr("x2",x(new Date(r.time))).attr("y1",y(r.windLow)).attr("y2",y(r.windHigh)).attr("stroke",color).attr("stroke-width",4).attr("opacity",.5)}
    else svg.append("path").datum(group).attr("d",d3.area().x(r=>x(new Date(r.time))).y0(r=>y(r.windLow)).y1(r=>y(r.windHigh))).attr("fill",color).attr("opacity",.23);
   }
  }
  if(key!=="fuel")drawSeries(svg,forecastRows,key,x,y,color,true,65*60000);
  if(!rows.some(r=>has(r[key])||key==="wind"&&has(r.windHigh)))svg.append("text").attr("x",(left+w-right)/2).attr("y",y0+48).attr("font-size",12).attr("text-anchor","middle").attr("fill","#6e7768").text("No reported values");
 });
 const tick=d3.axisBottom(x).ticks(w<450?4:7).tickFormat(t=>fmt(t,range===168?{month:"short",day:"numeric"}:{hour:"numeric"}));
 const ag=svg.append("g").attr("transform",`translate(0,${top+rowH*3})`).call(tick);ag.select(".domain").attr("stroke","#b5a98e");ag.selectAll("text").attr("fill","#637064").attr("font-size",10);ag.selectAll("line").attr("stroke","#b5a98e");
 const cursor=svg.append("line").attr("y1",top).attr("y2",top+rowH*3).attr("stroke","#28483a").attr("stroke-width",1).attr("stroke-dasharray","3 3").attr("visibility","hidden");
 const focus=svg.append("g").attr("pointer-events","none");
 const nearest=(rows,t)=>rows.reduce((best,r)=>!best||Math.abs(ts(r)-t)<Math.abs(ts(best)-t)?r:best,null);
 function inspect(t){selectedTime=Math.max(start,Math.min(end,t));let isForecast=selectedTime>n,r=nearest(isForecast?forecastRows:actual,selectedTime);cursor.attr("x1",x(new Date(selectedTime))).attr("x2",x(new Date(selectedTime))).attr("visibility","visible");
   focus.selectAll("*").remove();
   if(!r||Math.abs(ts(r)-selectedTime)>65*60000){txt("chartReading",fmt(selectedTime)+" PT · no report near selected time");return}
   cursor.attr("x1",x(new Date(r.time))).attr("x2",x(new Date(r.time)));
   for(const [key,label,unit,color] of series){if(has(r[key]))focus.append("circle").attr("cx",x(new Date(r.time))).attr("cy",scales[key](r[key])).attr("r",4.5).attr("fill",color).attr("stroke","#fff9e9").attr("stroke-width",2);}
   txt("chartReading",fmt(r.time)+" PT · "+(demo?"Sample":isForecast?"NWS forecast":"Observation")+" · Wind "+(isForecast&&r.windText?r.windText:val(r.wind," mph"))+" · Humidity "+val(r.humidity,"%")+" · Wood moisture "+val(r.fuel,"%"));
 }
 svg.append("rect").attr("x",left).attr("y",top).attr("width",w-left-right).attr("height",rowH*3).attr("fill","transparent").on("pointermove click",e=>inspect(+x.invert(d3.pointer(e,svg.node())[0])));
 el.onkeydown=e=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();inspect(e.key==="Home"?start:e.key==="End"?end:(selectedTime??n)+(e.key==="ArrowLeft"?-hour:hour))};
 if(selectedTime!==null&&selectedTime>=start&&selectedTime<=end)inspect(selectedTime);else if(actual.length)inspect(ts(actual.at(-1)));else txt("chartReading","No observations available in this time range.");
 let note="Wood moisture remains measured only. Wind forecast and observations may have different exposure and averaging periods. Shaded wind bands, when present, show the published speed range.";
 if(fc.state==="cached"&&!interrupted)note+=" Forecast last available; issued "+fmt(fc.issued)+" PT.";
 txt("timelineNote",note);
}
function lineChart(id,rows,series,options={}){
 const el=$(id);el.replaceChildren();const valid=rows.filter(r=>Number.isFinite(ts(r))&&series.some(s=>has(r[s.key])));
 if(!valid.length){el.append(node("div","chart-empty",options.empty||"No reported values available"));return}
 const w=widthOf(id),h=options.height||135,l=38,r=12,top=10,b=28;
 let [min,max]=d3.extent(valid,ts);if(min===max){min-=hour;max+=hour}
 const x=(options.months?d3.scaleUtc():d3.scaleTime()).domain([new Date(min),new Date(max)]).range([l,w-r]),y=d3.scaleLinear().domain([0,Math.max(options.minimum||10,d3.max(valid,r=>d3.max(series,s=>has(r[s.key])?r[s.key]:0))||0)]).nice().range([h-b,top]);
 const svg=d3.select(el).append("svg").attr("viewBox",`0 0 ${w} ${h}`).attr("role","img").attr("aria-label",options.label||"Moisture history");
 if(options.months){for(const d of d3.utcMonth.range(d3.utcMonth.floor(new Date(min)),new Date(max))){const m=d.getUTCMonth(),a=Math.max(min,+d),z=Math.min(max,+d3.utcMonth.offset(d,1)),c=m===11||m<2?"#d9e2e3":m<5?"#dbe4c9":m<8?"#ead8ae":"#ecd1b4";svg.append("rect").attr("x",x(new Date(a))).attr("y",top).attr("width",Math.max(0,x(new Date(z))-x(new Date(a)))).attr("height",h-b-top).attr("fill",c).attr("opacity",.55)}}
 const ax=svg.append("g").attr("transform",`translate(${l},0)`).call(d3.axisLeft(y).ticks(3).tickSize(-(w-l-r)));ax.select(".domain").remove();ax.selectAll("line").attr("stroke",colors.grid);ax.selectAll("text").attr("fill","#637064");
 const bx=svg.append("g").attr("transform",`translate(0,${h-b})`).call(d3.axisBottom(x).ticks(w<400?3:5).tickFormat(t=>fmt(t,options.months?{month:"short",timeZone:"UTC"}:{month:"short",day:"numeric"})));bx.selectAll("text").attr("fill","#637064");bx.selectAll("line,path").attr("stroke",colors.grid);
 for(const s of series){if(options.points){
  const samples=valid.filter(r=>has(r[s.key])),detail=node("p","chart-note season-inspector","Select a dot to explore a dated measurement.");el.append(detail);
  const points=svg.selectAll("none").data(samples).enter().append("circle").attr("cx",r=>x(new Date(r.time))).attr("cy",r=>y(r[s.key])).attr("r",5.5).attr("fill",s.color).attr("stroke","#fff9ea").attr("stroke-width",1.4).style("cursor","pointer");
  points.append("title").text(r=>fieldDate(r)+" · "+r[s.key]+"%");
  let index=samples.length-1;function inspect(i){index=Math.min(samples.length-1,Math.max(0,i));const r=samples[index];points.attr("stroke",(_,j)=>j===index?"#314c3e":"#fff9ea").attr("stroke-width",(_,j)=>j===index?2.5:1.4);detail.textContent=fieldDate(r)+" · "+r.moisture+"% · "+r.species}
  points.on("pointerenter pointerdown",(_,r)=>inspect(samples.indexOf(r)));
  svg.attr("tabindex","0").on("focus",()=>inspect(index)).on("keydown",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();inspect(e.key==="Home"?0:e.key==="End"?samples.length-1:index+(e.key==="ArrowLeft"?-1:1))}});
 }else drawSeries(svg,rows,s.key,x,y,s.color,false,options.gap||100*60000);}
}
function renderFuel(station){
 const cards=$("fuelCards");cards.replaceChildren();
 const feed=data?.fems||{},fm=feed.stations?.[$("station").value]||{},latest=demo?modelSample.at(-1):fm.rows?.at(-1),official=!demo&&latest&&fm.state!=="unavailable",observed=station?.current?.fuel;
 let types=[["grass","Grass & fine fuels","1-hour","mc1"],["twig","Twigs & small branches","10-hour","mc10"],["branch","Larger branches","100-hour","mc100"],["log","Logs & heavy fuels","1,000-hour","mc1000"]];
 if(!demo&&!official)types=[["twig","Dead wood moisture","RAWS wood sensor","mc10"]];
 cards.classList.toggle("single-fuel",types.length===1);
 for(const [type,name,label,key] of types){const card=node("div","fuel-card"+(!demo&&!official&&key==="mc10"&&has(observed)?" measured":""));vegetation(card,type);card.append(node("h3",null,name));let v=latest?.[key];
   if(!demo&&!official&&key==="mc10")v=observed;card.append(node("strong",null,val(v,"%")));
   card.append(node("small",null,key==="mc10"&&!official&&!demo&&has(observed)?"RAWS wood sensor":label+(latest?" modeled":" · not available")));cards.append(card)}
 const rows=demo?modelSample:(official?fm.rows:(station?.history||[]));
 const series=demo||official?[{key:"mc1",color:"#b57d42"},{key:"mc10",color:"#6e854d"},{key:"mc100",color:"#50879b"},{key:"mc1000",color:"#524f72"}]:[{key:"fuel",color:colors.fuel}];
 const future=official&&!interrupted&&feed.state==="ok"&&Date.now()-Date.parse(feed.checked)<3*hour?(fm.forecast||[]).filter(r=>ts(r)>Date.now()):[];
 if(official||demo){renderFuelOutlook(rows,future)}else lineChart("fuelTrend",rows,series,{height:115,minimum:20,label:"Fuel moisture history (%)"});
 $("fuelChange").hidden=true;
 if((official||demo)&&latest&&has(latest.mc10)){
  const then=rows.filter(r=>has(r.mc10)&&Math.abs(ts(r)-(ts(latest)-24*hour))<=65*60000).sort((a,b)=>Math.abs(ts(a)-(ts(latest)-24*hour))-Math.abs(ts(b)-(ts(latest)-24*hour)))[0];
  if(then){const delta=+(latest.mc10-then.mc10).toFixed(1);$("fuelChange").hidden=false;txt("fuelChange",(demo?"Sample · ":"Official model · ")+"10-hour fuel moisture "+(delta===0?"unchanged":Math.abs(delta)+" percentage points "+(delta<0?"lower":"higher"))+" than about 24 hours earlier.")}
 }
 const legend=$("fuelLegend");legend.replaceChildren();if(official){legend.append(node("span",null,"Solid: historical model · Dashed: official forecast"))}else if(demo){for(const [i,s] of series.entries()){const l=node("span"),mark=node("i");mark.style.background=s.color;l.append(mark,document.createTextNode(["1h","10h","100h","1,000h"][i]));legend.append(l)}}else {legend.append(node("span",null,"Measured wood moisture · %"))}
 txt("fuelSource",demo?"NFDRS4 engine · synthetic inputs, example parameters":official?"USFS FEMS · "+fm.station+" · fuel model "+feed.model:"RAWS wood moisture · "+(station?.name||stationNames[$("station").value]));
 txt("fuelNote",demo?"Calculated by the bundled USFS engine using fictional weather. Not a station observation.":official?"FEMS report "+stamp(latest)+" · "+stateText(interrupted||Date.now()-ts(latest)>3*hour?"cached":fm.state)+". Agency quality code: "+(latest.quality||"not supplied")+". Modeled, not measured. Model Y is the feed selection, not locally calibrated.":"The wood sensor reports an estimate of dead vegetation moisture. Other fuel sizes require official model data; unavailable values stay blank."+ (has(observed)?" Last report: "+stamp(station.current)+".":""));
 const advanced=$("officialIndices"),summary=$("indexValues");advanced.hidden=!official;summary.replaceChildren();
 if(official){const previous=(fm.daily||[]).filter(r=>r.kind==="O").at(-1);if(previous){for(const [key,label] of [["erc","Energy Release Component"],["bi","Burning Index"],["ic","Ignition Component"],["sc","Spread Component"],["kbdi","Drought Index"]]){const item=node("div","index-item");item.append(node("span",null,label),node("strong",null,has(previous[key])?previous[key].toFixed(1):"—"));summary.append(item)}txt("indexDate","Official daily summary · "+previous.time+" · model "+feed.model+". Daily maximum indices; not a local risk rating.")}else txt("indexDate","Official daily summary unavailable.")}
}
function renderFuelOutlook(rows,future){
 const el=$("fuelTrend");el.replaceChildren();
 const series=[["mc1","1-hour","#a67137"],["mc10","10-hour","#66834e"],["mc100","100-hour","#487e91"],["mc1000","1,000-hour","#76628d"]];
 const all=rows.concat(future).filter(r=>series.some(([k])=>has(r[k]))&&Number.isFinite(ts(r))).sort((a,b)=>ts(a)-ts(b));if(!all.length){el.append(node("div","chart-empty","No model values available"));return}
 const w=widthOf("fuelTrend"),l=38,right=12,top=20,rowH=65,b=28,h=top+rowH*4+b;let [a,z]=d3.extent(all,ts);if(a===z){a-=hour;z+=hour}
 const x=d3.scaleTime().domain([new Date(a),new Date(z)]).range([l,w-right]),max=Math.max(20,Math.ceil(d3.max(all,r=>d3.max(series,([k])=>has(r[k])?r[k]:0))/5)*5);
 const svg=d3.select(el).append("svg").attr("viewBox",`0 0 ${w} ${h}`).attr("role","img").attr("tabindex","0").attr("aria-label","Four modeled fuel moisture types, common percent scale. Solid historical, dashed forecast. Arrow keys inspect model reports.");
 const fx=future.length?x(new Date(ts(future[0]))):null,ys={};
 if(fx!==null){svg.append("rect").attr("x",fx).attr("y",top).attr("width",Math.max(0,w-right-fx)).attr("height",rowH*4).attr("fill","#ebdfc1").attr("opacity",.6);svg.append("text").attr("x",Math.min(fx+5,w-75)).attr("y",13).attr("font-size",10).attr("fill","#775e39").text("FORECAST")}
 series.forEach(([key,label,color],i)=>{
  const yy=top+i*rowH,y=d3.scaleLinear([0,max],[yy+rowH-7,yy+17]);ys[key]=y;
  svg.append("rect").attr("x",l).attr("y",yy+16).attr("width",w-l-right).attr("height",rowH-22).attr("rx",3).attr("fill",color).attr("fill-opacity",.045);
  svg.append("text").attr("x",l).attr("y",yy+10).attr("fill",color).attr("font-size",11).attr("font-weight",700).text(label);
  const ay=svg.append("g").attr("transform",`translate(${l},0)`).call(d3.axisLeft(y).tickValues([0,max]).tickSize(-(w-l-right)).tickFormat(v=>Math.round(v)+"%"));ay.select(".domain").remove();ay.selectAll("line").attr("stroke",colors.grid).attr("stroke-dasharray","2 3");ay.selectAll("text").attr("fill","#637064").attr("font-size",9);
  for(const group of split(rows,key,65*60000).filter(g=>g.length>1))svg.append("path").datum(group).attr("d",d3.area().x(r=>x(new Date(r.time))).y0(y(0)).y1(r=>y(r[key]))).attr("fill",color).attr("fill-opacity",.13);
  drawSeries(svg,rows,key,x,y,color,false,65*60000);drawSeries(svg,future,key,x,y,color,true,65*60000);
 });
 const axis=svg.append("g").attr("transform",`translate(0,${h-b})`).call(d3.axisBottom(x).ticks(w<400?3:5).tickFormat(t=>fmt(t,{month:"short",day:"numeric"})));axis.selectAll("text").attr("fill","#637064");axis.selectAll("line,path").attr("stroke",colors.grid);
 const cursor=svg.append("line").attr("y1",top).attr("y2",h-b).attr("stroke","#546f61").attr("stroke-dasharray","3 3").attr("visibility","hidden"),dots=svg.append("g").attr("pointer-events","none");
 let idx=Math.max(0,all.findLastIndex(r=>rows.includes(r)));
 const detail=node("p","chart-note fuel-inspector","Select a time to explore the modeled moisture.");el.append(detail);
 function inspect(j){idx=Math.max(0,Math.min(all.length-1,j));const r=all[idx],px=x(new Date(r.time));cursor.attr("x1",px).attr("x2",px).attr("visibility","visible");dots.selectAll("circle").data(series.filter(([k])=>has(r[k]))).join("circle").attr("cx",px).attr("cy",([k])=>ys[k](r[k])).attr("r",3.6).attr("fill",([k,l,c])=>c).attr("stroke","#fff9ea").attr("stroke-width",1.5);detail.textContent=fmt(r.time)+" PT · "+(demo?"Sample":future.includes(r)?"Forecast":"Historical model")+" · "+series.map(([k,l])=>l+" "+val(r[k],"%")).join(" · ")}
 svg.append("rect").attr("x",l).attr("y",top).attr("width",w-l-right).attr("height",rowH*4).attr("fill","transparent").style("cursor","crosshair").on("pointermove pointerdown",e=>inspect(d3.bisector(ts).center(all,+x.invert(d3.pointer(e,svg.node())[0]))));
 svg.on("focus",()=>inspect(idx)).on("keydown",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();inspect(e.key==="Home"?0:e.key==="End"?all.length-1:idx+(e.key==="ArrowLeft"?-1:1))}});
}
function roseStats(rows,n){
 const records=rows.filter(r=>ts(r)>=n-24*hour&&ts(r)<=n&&has(r.wind)),valid=records.filter(r=>r.wind>0&&has(r.direction)),bins=Array.from({length:8},()=>[0,0,0]),calm=records.filter(r=>r.wind===0).length;
 for(const r of valid){const i=((Math.round(r.direction/45)%8)+8)%8,j=r.wind<10?0:r.wind<20?1:2;bins[i][j]++}
 return {bins,total:valid.length,calm,peak:d3.max(records,r=>r.gust),max:valid.length?d3.max(bins,b=>d3.sum(b))/valid.length:0}
}
function rose(id,stats,max,detailsId){
 const el=$(id);el.replaceChildren();const {bins,total,calm,peak}=stats,names=["N","NE","E","SE","S","SW","W","NW"],palette=["#7ea294","#c39b52","#a95d39"];
 const svg=d3.select(el).append("svg").attr("viewBox","0 0 250 250").attr("role","img").attr("tabindex","0").attr("aria-label","Wind direction and speed frequency. Use arrow keys to inspect directions.");const g=svg.append("g").attr("transform","translate(125,125)");
 const inner=21,outer=90,rad=f=>Math.sqrt(inner*inner+(outer*outer-inner*inner)*f/max);
 const dominant=d3.max(bins,b=>d3.sum(b)),leaders=bins.map((b,i)=>({i,n:d3.sum(b)})).filter(b=>b.n===dominant);
 const background=(total&&leaders.length===1?"Most often from "+names[leaders[0].i]+" ("+Math.round(100*dominant/total)+"%) · ":"")+total+" directional readings · "+calm+" calm"+(has(peak)?" · peak gust "+val(peak," mph"):"");
 for(const f of [max/2,max]){g.append("circle").attr("r",rad(f)).attr("fill","none").attr("stroke","#cfc4ad").attr("stroke-dasharray","2 3");g.append("text").attr("x",rad(f)*.73+2).attr("y",-rad(f)*.73+2).attr("font-size",9).attr("fill","#536253").attr("paint-order","stroke").attr("stroke","#fff9ea").attr("stroke-width",3).text(Math.round(f*100)+"%")}
 let index=0;const hits=[];
 function inspect(i){index=(i+8)%8;const b=bins[index],n=d3.sum(b);txt(detailsId,names[index]+" · "+(total?(100*n/total).toFixed(0)+"% of directional readings":"No directions")+" · "+n+" reading"+(n===1?"":"s"));hits.forEach((h,j)=>h.attr("stroke",j===index?"#4d6656":"none"))}
 for(let i=0;i<8;i++){const a=i*Math.PI/4;g.append("line").attr("x1",Math.sin(a)*inner).attr("y1",-Math.cos(a)*inner).attr("x2",Math.sin(a)*outer).attr("y2",-Math.cos(a)*outer).attr("stroke","#ddd1b9");
  g.append("text").attr("x",Math.sin(a)*108).attr("y",-Math.cos(a)*108+4).attr("text-anchor","middle").attr("font-size",12).attr("fill","#36574a").attr("font-weight",700).text(names[i]);
  let base=0;bins[i].forEach((v,k)=>{if(v&&total){g.append("path").attr("d",d3.arc()({innerRadius:rad(base/total),outerRadius:rad((base+v)/total),startAngle:a-.29,endAngle:a+.29})).attr("fill",palette[k]).attr("stroke","#fff9ea").attr("stroke-width",.8).append("title").text(names[i]+" · "+v+" readings · "+Math.round(v/total*100)+"%");base+=v}});
  hits.push(g.append("path").attr("d",d3.arc()({innerRadius:inner,outerRadius:outer,startAngle:a-.37,endAngle:a+.37})).attr("fill","transparent").attr("stroke-width",1.1).style("cursor","pointer").on("pointerenter pointerdown",()=>inspect(i)));
 }
 g.append("circle").attr("r",inner-2).attr("fill","#f1e6ce").attr("stroke","#d9cbb0");g.append("text").attr("y",1).attr("text-anchor","middle").attr("font-weight",700).attr("font-size",13).attr("fill","#36574a").text(total);g.append("text").attr("y",12).attr("text-anchor","middle").attr("font-size",8).attr("fill","#667368").text("readings");
 svg.on("focus",()=>inspect(index)).on("pointerleave",()=>{txt(detailsId,background);hits.forEach(h=>h.attr("stroke","none"))}).on("keydown",e=>{if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();inspect(index+(e.key==="ArrowLeft"||e.key==="ArrowUp"?-1:1))}});
 return background;
}
function compareStation(id){if(id==="KMWS")return {...data.weather?.mountain,name:"Mount Wilson",elevation:5725,state:data.weather?.mountain?.mode};if(id==="LOCAL")return {name:data.weather?.station==="SE605"?"North Lima St":"Alta Vista",elevation:data.weather?.station==="SE605"?972:990,history:data.weather?.history||[],current:data.weather?.current,state:data.weather?.mode};return data.stations?.[id]||{}}
function renderProfile(){
 const el=$("profile");el.replaceChildren();const svg=d3.select(el).append("svg").attr("viewBox","0 0 360 250").attr("preserveAspectRatio","xMidYMid slice");
 svg.append("rect").attr("width",360).attr("height",250).attr("fill","#eadcb7");svg.append("circle").attr("cx",286).attr("cy",53).attr("r",25).attr("fill","#d6a952");
 const mountains=[["M0 173L54 89L105 132L177 48L233 101L285 47L360 128V250H0Z","#9cae93"],["M0 200L62 125L116 178L192 98L251 151L301 105L360 156V250H0Z","#698772"],["M0 226L78 181L130 204L201 158L254 192L309 155L360 200V250H0Z","#4c705d"],["M0 238Q80 208 158 235T360 213V250H0Z","#315648"]];
 mountains.forEach(([d,c])=>svg.append("path").attr("d",d).attr("fill",c));svg.append("text").attr("x",15).attr("y",22).attr("font-size",11).attr("font-weight",700).attr("fill","#416455").text("ELEVATION CONTEXT");
 const list=$("stationRows");list.replaceChildren();
 const rows=[compareStation("KMWS"),{name:"Upper foothills",elevation:4019,current:data.weather?.hill?.current,state:data.weather?.hill?.mode},...Object.keys(data.stations||{}).map(compareStation),compareStation("LOCAL")];
 rows.sort((a,b)=>(b.elevation||0)-(a.elevation||0));
 const scale=d3.scaleLinear().domain([0,6000]).range([235,32]);
 for(const tick of [1000,3000,5000]){let y=scale(tick);svg.append("line").attr("x1",16).attr("x2",344).attr("y1",y).attr("y2",y).attr("stroke","#f7e8ca").attr("stroke-opacity",.62).attr("stroke-dasharray","3 4");svg.append("text").attr("x",15).attr("y",y-4).attr("fill","#25483b").attr("stroke","#f4e5c2").attr("stroke-width",2.3).attr("paint-order","stroke").attr("font-size",10).text(tick.toLocaleString()+" ft")}
 rows.forEach((s,i)=>{if(s.elevation){let x=72+(i%3)*106,y=scale(s.elevation);svg.append("circle").attr("cx",x).attr("cy",y).attr("r",5).attr("fill","#dcae5b").attr("stroke","#fff4d6").attr("stroke-width",2)}});
 for(const s of rows){const r=s.current||{},row=node("div","station-row"),label=node("div");label.append(node("strong",null,(s.name||"Station")+(s.elevation?" · "+s.elevation.toLocaleString()+" ft":"")),node("small",null,stateText(interrupted||!demo&&Date.now()-ts(r)>2*hour?"stale":s.state)+" · "+stamp(r)));row.append(label);
 for(const [k,u,l] of [["temperature","°F","Temp."],["humidity","%","Humidity"],["wind"," mph","Wind"]]){const v=node("div","station-value",val(r[k],u));v.append(node("small",null,l));row.append(v)}list.append(row)}
}
function season(){
 const select=$("sampleSite"),prior=select.value,groups=d3.group(data?.live_fuel||[],r=>r.site+" · "+r.species),preferred="Glendora Ridge · Chamise";select.replaceChildren();
 if(!groups.size)select.append(new Option("No samples available",""));else for(const key of [...groups.keys()].sort((a,b)=>a===preferred?-1:b===preferred?1:a.localeCompare(b)))select.append(new Option(key,key));
 if(groups.has(prior))select.value=prior;
 const rows=groups.get(select.value)||[],feed=data?.field_feed||{};lineChart("seasonChart",rows,[{key:"moisture",color:"#6b854e"}],{points:true,months:true,minimum:100,height:145,empty:feed.state==="empty"?"No dated samples returned for these sites.":"Field samples temporarily unavailable.",label:"Seasonal field sample moisture percent"});
 const latest=rows.at(-1);txt("seasonNote",latest?(demo?"Illustrative chamise samples, not agency reports.":"Latest sample: "+fieldDate(latest)+" · "+latest.moisture+"%. "+(feed.state==="cached"||interrupted?"Last available data. ":"")+"Each dot is a dated field measurement."):"No measurements to display.");
 if(latest&&!demo&&latest.source){const a=node("a",null," Official data ↗");a.href=latest.source;a.target="_blank";a.rel="noopener";$("seasonNote").append(a)}
 const rain=data.weather?.rain?.gauges?.[0];txt("rain24",has(rain?.total)?rain.total.toFixed(2)+" in":"—");txt("rainNote",rain?.end?(demo?"Sample":rain.status==="reporting"&&!interrupted?"Reported":"Last available")+" 24h · "+fmt(rain.end)+" PT":"Complete 24-hour gauge record required");
 const month=data.rain30||{};txt("rain30",has(month.total)?month.total.toFixed(2)+" in":"—");txt("rain30Note",month.end?(has(month.total)?(demo?"Sample":month.state==="ok"&&!interrupted?"Reported":"Last available")+" · through "+fmt(month.end,{month:"short",day:"numeric",hour:"numeric"})+" PT":month.count+" of 720 hourly reports · incomplete"):"Complete 720-hour gauge record required");
 const el=$("rainPlot");el.replaceChildren();const hours=rain?.hours||[];if(hours.length){const svg=d3.select(el).append("svg").attr("viewBox","0 0 200 56").attr("role","img").attr("aria-label","Hourly rainfall reading bars");let y=d3.scaleLinear().domain([0,Math.max(.05,d3.max(hours,r=>r.precipitation)||0)]).range([48,3]);svg.selectAll("rect").data(hours).join("rect").attr("x",(r,i)=>i*8.2+1).attr("width",6).attr("y",r=>has(r.precipitation)?Math.min(46,y(r.precipitation)):3).attr("height",r=>has(r.precipitation)?Math.max(2,48-y(r.precipitation)):45).attr("fill",r=>has(r.precipitation)?"#5d90a6":"none").attr("stroke",r=>has(r.precipitation)?"none":"#cbbd9b").append("title").text(r=>fmt(r.time)+": "+(has(r.precipitation)?r.precipitation+" in":"Missing"));}
}
function firePatterns(){
 if(!$("firePatterns").open||!data)return;
 const station=data.stations?.[$("station").value]||{},n=Date.parse(data.as_of),rows=(station.history||[]).filter(r=>Number.isFinite(ts(r))&&ts(r)<=n);
 const nights=FoothillSolar.bands(n-7*24*hour,n).filter(b=>!b.day&&b.start>n-7*24*hour&&b.end<n);
 const points=nights.map(b=>{const reports=rows.filter(r=>ts(r)>=b.start&&ts(r)<b.end&&has(r.humidity)),expected=Math.max(1,Math.ceil((b.end-b.start)/hour)),coverage=new Set(reports.map(r=>Math.floor(ts(r)/hour))).size;return {...b,peak:d3.max(reports,r=>r.humidity),coverage,expected,complete:coverage>=expected-1}});const last=points.at(-1);
 txt("recoverySummary",last&&has(last.peak)?val(last.peak,"%")+" highest reported · last completed night"+(last.complete?"":" · partial coverage"):"No completed-night humidity readings available.");
 const recover=$("recoveryPlot");recover.replaceChildren();const w=widthOf("recoveryPlot"),h=139,l=36,r=w-7,b=h-24,top=10;
 const rx=d3.scaleBand(points.map((d,i)=>i),[l,r]).padding(.3),y=d3.scaleLinear([0,100],[b,top]);
 const svg=d3.select(recover).append("svg").attr("viewBox",`0 0 ${w} ${h}`).attr("role","img").attr("aria-label","Highest reported humidity each recent completed night");
 const ax=svg.append("g").attr("transform",`translate(${l},0)`).call(d3.axisLeft(y).ticks(2).tickFormat(v=>v+"%").tickSize(-(r-l)));ax.select(".domain").remove();ax.selectAll("line").attr("stroke",colors.grid).attr("stroke-dasharray","2 3");ax.selectAll("text").attr("fill","#536b5b");
 const bars=svg.selectAll("rect").data(points).join("rect").attr("x",(d,i)=>rx(i)).attr("width",rx.bandwidth()).attr("y",d=>has(d.peak)?Math.min(b-1,y(d.peak)):b-8).attr("height",d=>has(d.peak)?Math.max(1,b-y(d.peak)):8).attr("fill",d=>has(d.peak)?d.complete?"#558899":"#adbdba":"none").attr("stroke",d=>!has(d.peak)||!d.complete?"#91a59d":"none").attr("stroke-dasharray",d=>!d.complete?"2 2":null).attr("rx",2);
 bars.append("title").text(d=>fmt(d.end,{month:"short",day:"numeric"})+" · "+val(d.peak,"%")+" · "+d.coverage+" reported hours");
 svg.selectAll(".night-label").data(points).join("text").attr("class","night-label").attr("x",(d,i)=>rx(i)+rx.bandwidth()/2).attr("y",h-6).attr("text-anchor","middle").attr("font-size",10).attr("fill","#536b5b").text(d=>fmt(d.end,{day:"numeric"}));
 const grid=$("persistencePlot");grid.replaceChildren();const end=Math.floor(n/hour)*hour,actual=rows.filter(r=>has(r.wind)&&ts(r)>=end-24*hour&&ts(r)<end),by=d3.group(actual,r=>Math.floor(ts(r)/hour)*hour),bins=Array.from({length:24},(_,i)=>{const t=end-(24-i)*hour,v=by.get(t)||[];return{t,count:v.length,speed:d3.median(v,r=>r.wind)}});
 let run=0,max=0;for(const v of bins){run=has(v.speed)&&v.speed>=10?run+1:0;max=Math.max(max,run)}
 const count=bins.filter(d=>has(d.speed)).length;txt("persistenceSummary",count?max+" consecutive "+(max===1?"hour":"hours")+" with median reported wind ≥10 mph · "+count+"/24 hours reported":"No wind readings in the last 24 completed hours.");
 const pw=widthOf("persistencePlot"),ps=d3.select(grid).append("svg").attr("viewBox",`0 0 ${pw} 139`).attr("role","img").attr("tabindex","0").attr("aria-label","Last 24 completed hours of observed wind, arrow keys inspect");
 const px=d3.scaleBand(bins.map((d,i)=>i),[4,pw-4]).padding(.12),wmax=Math.max(15,d3.max(bins,d=>d.speed)||0),py=d3.scaleLinear([0,wmax],[110,12]);
 const tiles=ps.selectAll("rect").data(bins).join("rect").attr("x",(d,i)=>px(i)).attr("y",d=>has(d.speed)?Math.min(108,py(d.speed)):96).attr("width",px.bandwidth()).attr("height",d=>has(d.speed)?Math.max(2,110-py(d.speed)):14).attr("fill",d=>!has(d.speed)?"none":d.speed>=10?"#a67137":"#7fa295").attr("stroke",d=>has(d.speed)?"none":"#c7bba2").attr("stroke-dasharray",d=>has(d.speed)?null:"2 2").attr("rx",2);tiles.append("title").text(d=>fmt(d.t)+" PT · "+val(d.speed," mph")+" · "+d.count+" readings");
 ps.selectAll(".wind-time").data(bins.filter((d,i)=>i%6===0)).join("text").attr("class","wind-time").attr("x",d=>px(bins.indexOf(d))).attr("y",129).attr("font-size",10).attr("fill","#546b5d").text(d=>fmt(d.t,{hour:"numeric"}));
 let j=23;function pick(i){j=Math.max(0,Math.min(23,i));const d=bins[j];tiles.attr("stroke-width",(d,k)=>k===j?2:1).attr("stroke",(d,k)=>k===j?"#345548":has(d.speed)?"none":"#c7bba2");txt("persistenceSummary",fmt(d.t)+" PT · "+val(d.speed," mph")+" median · "+d.count+" reports")};
 tiles.on("pointerenter pointerdown",(_,d)=>pick(bins.indexOf(d)));ps.on("focus",()=>pick(j)).on("keydown",e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();pick(e.key==="Home"?0:e.key==="End"?23:j+(e.key==="ArrowLeft"?-1:1))}});
}
function render(){
 if(!data)return;
 const n=demo?Date.parse(data.as_of):Date.now(),sid=$("station").value,s=data.stations?.[sid]||{},r=s.current||{},fc=data.forecasts?.[sid]||{};
 txt("update",demo?"Sample preview · not live":interrupted?"Connection interrupted · last available":(staticPreview?"Data collected ":"Page checked ")+fmt(data.as_of)+" PT");$("update").classList.toggle("problem",interrupted||(!demo&&!data.raws_checked));
 renderAlerts();
 for(const [id,key,unit] of [["metricWind","gust"," mph"],["metricRh","humidity","%"],["metricFuel","fuel","%"]]){txt(id,val(r[key],unit));txt(id+"Time",has(r[key])?stateText(interrupted||!demo&&Date.now()-ts(r)>2*hour?"stale":s.state)+" · "+stamp(r):"Not reported")}
 let next=(fc.periods||[]).filter(p=>Date.parse(p.start)<n+24*hour&&Date.parse(p.end)>n),rh=d3.min(next,r=>r.humidity),wind=d3.max(next,r=>has(r.windHigh)?r.windHigh:r.wind);
 txt("forecastSummary",!interrupted&&["ok","cached"].includes(fc.state)&&next.length? (demo?"Illustrative outlook":(fc.state==="cached"?"Last available NWS point forecast":"NWS point forecast"))+" · next 24h"+(has(rh)?" · lowest humidity "+val(rh,"%"):"")+(has(wind)?" · upper forecast wind speed "+val(wind," mph"):""):"NWS point forecast unavailable · showing reported station conditions.");
 timeline();renderFuel(s);txt("roseTitle",s.name||stationNames[sid]);let c=compareStation($("compare").value);txt("compareTitle",c.name||"Comparison station");
 const rs=roseStats(s.history||[],n),rc=roseStats(c.history||[],n),roseMax=Math.max(.25,Math.ceil(Math.max(rs.max,rc.max)*4)/4);
 txt("roseScale","Past 24 hours · incoming wind direction · outer ring = "+Math.round(roseMax*100)+"% of directional readings");
 txt("windRoseDetails",rose("windRose",rs,roseMax,"windRoseDetails"));txt("windRoseCompareDetails",rose("windRoseCompare",rc,roseMax,"windRoseCompareDetails"));renderProfile();season();firePatterns()
}
async function refresh(){
 if(demo||busy)return;busy=true;
 try{const res=await (window.FOOTHILL_FETCH_SNAPSHOT?window.FOOTHILL_FETCH_SNAPSHOT("fire-weather.json"):fetch(staticPreview?"data/fire-weather.json":"api/fire-weather",{cache:"no-store",signal:AbortSignal.timeout(12000)}));if(!res.ok)throw new Error();data=await res.json();if(!data.as_of||!data.stations)throw new Error();interrupted=staticPreview&&Date.now()-Date.parse(data.as_of)>60*60000;render()}
 catch(e){interrupted=true;if(!data)data={as_of:iso(Date.now()),stations:{},weather:{},alerts:{state:"unavailable"},forecasts:{},fems:{rows:[]},live_fuel:[]};render()}
 finally{busy=false}
}
$("station").addEventListener("change",()=>{selectedTime=null;render()});$("compare").addEventListener("change",render);$("sampleSite").addEventListener("change",season);
document.querySelectorAll("[data-range]").forEach(b=>b.addEventListener("click",()=>{range=+b.dataset.range;selectedTime=null;document.querySelectorAll("[data-range]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));render()}));
vegetation($("woodIcon"),"twig");
$("firePatterns").addEventListener("toggle",firePatterns);
let resize;window.addEventListener("resize",()=>{clearTimeout(resize);resize=setTimeout(()=>{if(data){timeline();renderFuel(data.stations?.[$("station").value]);season();firePatterns()}},160)});
if(demo){$("sampleBanner").hidden=false;$("weatherNav").href="./?sample=1";$("brandNav").href="./?sample=1";data=makeSample();
 fetch("fire-model-sample.json").then(r=>r.json()).then(d=>{if(d.kind==="synthetic")modelSample=d.rows.map(r=>({...r,time:iso(Math.floor(Date.now()/hour)*hour+r.offsetHours*hour)}));render()}).catch(()=>render());render();
}else{refresh();setInterval(refresh,staticPreview?(window.FOOTHILL_POLL_MS||60000):15000)}
