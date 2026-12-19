"use strict";
const $=id=>document.getElementById(id),staticPreview=window.FOOTHILL_STATIC===true;
const names={SE597:"Alta Vista",SE605:"North Lima Street"};
const metrics={temperature:{label:"Temperature",unit:"°F",color:"#a77532"},wind:{label:"Wind speed",unit:"mph",color:"#48786f"},humidity:{label:"Humidity",unit:"%",color:"#507690"}};
const fmtDate=(t,opts={})=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",...opts}).format(new Date(t));
const stamp=t=>t?fmtDate(t,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}):"Not reported";
const timeOnly=t=>fmtDate(t,{hour:"numeric",minute:"2-digit"});
const has=value=>typeof value==="number"&&Number.isFinite(value);
const rounded=v=>has(v)?Math.round(v).toString():"—";
let live=null, demo=false, sample=null, metric="temperature", locationMode="both", interrupted=false, inFlight=false, rangeHours=24;
function direction(v){return ["north","north-northeast","northeast","east-northeast","east","east-southeast","southeast","south-southeast","south","south-southwest","southwest","west-southwest","west","west-northwest","northwest","north-northwest"][Math.round(v/22.5)%16]}
function makeSample(){
 const n=Date.now(),history=[];
 for(let i=0;i<=672;i++){const t=n-(672-i)*900000,a=new Date(t),h=Number(fmtDate(a,{hour:"numeric",hourCycle:"h23"})),temp=59+9*Math.cos((h-14)*Math.PI/12)+1.2*Math.sin(i/4);
 history.push({time:a.toISOString(),temperature:temp,humidity:44-11*Math.cos((h-14)*Math.PI/12)+3*Math.cos(i/6),wind:4+3*Math.sin(i/8)+.6*Math.cos(i),gust:10+4*Math.sin(i/8),direction:45})}
 const summit=history.filter((r,i)=>i%4===0).map((r,i)=>({...r,temperature:r.temperature-16+2*Math.sin(i/4),wind:Math.max(0,r.wind+6),gust:r.gust+8,humidity:Math.max(5,r.humidity-12)}));
 summit.at(-1).condition="clear";
 const hill=[{time:new Date(n-8*3600000).toISOString(),temperature:51,wind:null,gust:null,humidity:null,direction:null}];
 const forecastDay=FoothillExperience.day(n),hours=[];
 for(let t=Math.floor((n-24*3600000)/3600000)*3600000;t<n+48*3600000;t+=3600000){if(FoothillExperience.day(t)!==forecastDay)continue;const h=+FoothillExperience.parts(t).hour;const profile=h<12?[54,"Partly Cloudy",10]:h<18?[68,"Sunny",5]:[55,"Clear",0];hours.push({start:new Date(t).toISOString(),end:new Date(t+3600000).toISOString(),temperature:profile[0],description:profile[1],rainChance:profile[2]})}
 const ref=Date.parse(hours[0].start),weekly=[];
 for(let j=0;j<7;j++){const start=new Date(ref+j*86400000);for(const daytime of [true,false]){const t=+start+(daytime?9:21)*3600000;weekly.push({start:new Date(t).toISOString(),end:new Date(t+12*3600000).toISOString(),temperature:daytime?68+j%3*3:50+j%4,description:j===3?"Rain Likely":daytime?"Sunny":"Clear",rainChance:j===3?60:0,windLow:5,windHigh:10,windDirection:"NW",daytime})}}
 return {forecast:{state:"sample",issued:new Date(ref).toISOString(),periods:hours,daily:{state:"sample",issued:new Date(ref).toISOString(),periods:weekly}},forecastDemoAt:ref,as_of:new Date(n).toISOString(),provider:"Fictional test data",station:"SE597",mode:"primary",current:history.at(-1),history,stations:[],
  mountain:{station:"KMWS",mode:"primary",current:summit.at(-1),history:summit,as_of:new Date(n).toISOString()},
  hill:{station:"RWPC1",mode:"stale",current:hill[0],history:hill,as_of:new Date(n).toISOString()},
  rain:{gauges:[{id:"SIRC1",total:.12,end:new Date(Math.floor(n/3600000)*3600000).toISOString(),count:24,status:"reporting",hours:Array.from({length:24},(_,i)=>({time:new Date(Math.floor(n/3600000)*3600000-(23-i)*3600000).toISOString(),precipitation:i===10?.05:i===11?.07:0}))}]}};
}
function setText(id,t){$(id).textContent=t}
function data(){return demo?sample:live}
function displayMode(d){
 if(!d)return "waiting";
 if(!demo&&interrupted)return d.current?"stale":"unavailable";
 if(!demo&&d.current&&(Date.now()-Date.parse(d.current.time)>45*60000))return "stale";
 return d.mode;
}
function render(){
 const d=data(),mode=displayMode(d),r=d?.current||{};
 setText("localDate",fmtDate(new Date(),{weekday:"long",month:"long",day:"numeric"})+" · Sierra Madre · San Gabriel Mountains");
 setText("stationName",d?.station?names[d.station]:"Alta Vista");setText("localMetricStation",d?.station?names[d.station]:"Alta Vista");
 setText("stationText",d?.station==="SE605"?"Backup weather station":"Local weather station");
 const badge=$("statusBadge");badge.className="status-badge "+(demo?"demo":mode);badge.textContent=demo?"Sample":{primary:"Reporting",backup:"Backup station",stale:"Last available",waiting:"Connecting",unavailable:"Unavailable"}[mode]||"Unavailable";
 setText("refreshState",demo?"Sample data":interrupted?"Connection interrupted":d?(staticPreview?"Data collected ":"Page checked ")+timeOnly(d.as_of)+" PT":"Connecting…");$("refreshState").classList.toggle("problem",interrupted||mode==="stale"||mode==="unavailable");
 for(const f of ["temp","wind","gust","humidity"])setText(f,rounded(r[f==="temp"?"temperature":f]));
 setText("observationTime",r.time?(demo?"Sample observation":mode==="stale"?"Last observation":"Observed")+" "+stamp(r.time):mode==="waiting"?"Waiting for station data":"No recent station reading available");
 const window24=(d?.history||[]).filter(x=>Date.parse(x.time)>=Date.parse(d?.as_of)-24*3600000);
 const temp=window24.filter(x=>has(x.temperature)).map(x=>x.temperature);
 setText("high",temp.length?rounded(Math.max(...temp))+"°":"—");setText("low",temp.length?rounded(Math.min(...temp))+"°":"—");
 const min=temp.length?Math.min(...temp):null,max=temp.length?Math.max(...temp):null;
 const showMarker=has(r.temperature)&&has(min)&&has(max)&&r.temperature>=min&&r.temperature<=max;
 $("tempMarker").hidden=!showMarker;if(showMarker)$("tempMarker").style.left=(max===min?50:100*(r.temperature-min)/(max-min))+"%";
 const fill=$("humidityFill"),validHumidity=has(r.humidity)&&r.humidity>=0&&r.humidity<=100;fill.setAttribute("y",validHumidity?46-41*r.humidity/100:46);fill.setAttribute("height",validHumidity?41*r.humidity/100:0);
 const calm=has(r.wind)&&r.wind===0;
 const compass=has(r.wind)&&r.wind>0&&has(r.direction)&&r.direction>=0&&r.direction<=360;
 setText("direction",calm?"Calm":compass?"From "+direction(r.direction):"Direction not reported");
 $("windCompass").toggleAttribute("hidden",!compass);$("windSymbol").toggleAttribute("hidden",compass);
 if(compass)$("windNeedle").setAttribute("transform","rotate("+r.direction+" 24 24)");
 const gusts=window24.filter(x=>has(x.gust)).map(x=>x.gust);
 setText("gustNote",gusts.length?"24h peak: "+rounded(Math.max(...gusts))+" mph":has(r.gust)?"Latest reported gust":"Gust not reported");
 const experience=FoothillExperience.summary(d,mode);
 setText("summaryHeadline",experience.headline);setText("summaryDetail",experience.detail);
 const y=experience.yesterday;
 $("yesterdayComparison").hidden=!y;
 if(y)setText("yesterdayComparison",(y.delta===0?"Same temperature as yesterday":Math.abs(y.delta)+"°F "+(y.delta>0?"warmer":"cooler")+" than yesterday")+" · compared with "+timeOnly(y.time)+" PT");
 for(const [id,result,unit] of [["windTrend",experience.wind," mph"],["humidityTrend",experience.humidity," pts"]]){
  $(id).hidden=!result||Math.abs(result.delta)<2;if(result)setText(id,(result.delta>0?"↑ ":"↓ ")+Math.abs(result.delta)+unit+" / ~3h");
 }
 const note=$("dataNotice");let msg="";
 if(demo)msg="";
 else if(interrupted)msg="The local connection was interrupted. Any values shown are last available, not confirmed current.";
 else if(mode==="backup")msg="Alta Vista is not reporting a recent usable reading. Showing North Lima Street instead; conditions may differ from the canyon.";
 else if(mode==="stale")msg="Recent station data is unavailable. These are last available readings, not current conditions.";
 else if(mode==="unavailable")msg="Station readings are temporarily unavailable. We will keep checking.";
 note.hidden=!msg;setText("dataNoticeText",msg);
 const m=d?.mountain||{},mr=m.current||{},mm=extraMode(m,120);
 setText("mountTemp",rounded(mr.temperature));
 setText("mountWind",has(mr.wind)?rounded(mr.wind)+" mph":"—");
 setText("mountHumidity",has(mr.humidity)?rounded(mr.humidity)+"%":"—");
 $("mountStatus").className="status-badge "+(demo?"demo":mm);
 setText("mountStatus",demo?"Sample":({primary:"Reporting",stale:"Last available",waiting:"Connecting",unavailable:"Unavailable"}[mm]||"Unavailable"));
 setText("mountTime",mr.time?(demo?"Sample observation":mm==="stale"?"Last observation":"Observed")+" "+stamp(mr.time):"No recent mountain reading");
 const h=d?.hill||{},hr=h.current||{},hm=extraMode(h,180);
 setText("hillTemp",rounded(hr.temperature));
 setText("hillStatus",demo?"Sample · old":({primary:"Reported temperature",stale:"Last available",waiting:"Connecting",unavailable:"Unavailable"}[hm]||"Unavailable"));
 setText("hillTime",hr.time?(demo?"Sample observation":hm==="stale"?"Last observation":"Observed")+" "+stamp(hr.time):"No recent upper foothill report");
 setText("localCompareName",d?.station?names[d.station]:"Alta Vista");setText("localCompareElevation",d?.station==="SE605"?"~972 ft":"~990 ft");
 setText("localCompareTemp",rounded(r.temperature));setText("localCompareStatus",badge.textContent);$("localCompareStatus").className=badge.className;
 setText("localCompareTime",r.time?(demo?"Sample observation":mode==="stale"?"Last observation":"Observed")+" "+stamp(r.time):"No recent local reading");
 const now=Date.now(),solar=FoothillSolar.times(now),day=now>=solar.rise&&now<solar.set;
 setText("sunrise",timeOnly(solar.rise));setText("sunset",timeOnly(solar.set));$("sunPosition").hidden=!day;if(day)$("sunPosition").style.left=(100*(now-solar.rise)/(solar.set-solar.rise))+"%";
 if(typeof FoothillVisuals!=="undefined")FoothillVisuals.daylight(now,solar);
 const conditions={"clear":"Clear","partly-cloudy":"Partly cloudy","overcast":"Overcast","rain":"Rain","fog":"Fog","snow":"Snow"};
 const condition=day&&mm==="primary"&&Object.hasOwn(conditions,mr.condition)?mr.condition:null;
 const season=FoothillExperience.season(now),seasonArt=season==="summer"?"canyon-landscape.webp":"art/season-"+season+".webp";
 const art=condition&&condition!=="clear"?"art/"+condition+".webp":!day?"art/night.webp":seasonArt;
 $("weatherArt").parentElement.dataset.motion=!day?"night":condition==="rain"?"rain":condition==="partly-cloudy"||condition==="overcast"?"cloud":"calm";
 if($("weatherArt").getAttribute("src")!==art)$("weatherArt").setAttribute("src",art);
 const moon=FoothillExperience.moon(now);setText("moonLabel",moon.label);setText("moonPercent","~"+moon.illumination+"% illuminated");
 const rr=14,ellipse=Math.abs(2*moon.illumination/100-1)*rr;
 $("moonLit").setAttribute("d",moon.illumination===0?"":moon.illumination===100?"M18 4 A14 14 0 1 1 17.99 4 Z":`M18 4 A14 14 0 0 ${moon.waxing?1:0} 18 32 A${ellipse.toFixed(3)} 14 0 0 ${(moon.illumination>=50)===moon.waxing?1:0} 18 4Z`);
 renderOutlook(d?.forecast,demo?d.forecastDemoAt:now);
 if(typeof FoothillWeek!=="undefined"){FoothillWeek.render(d?.forecast,demo?d.forecastDemoAt:now,demo,interrupted);FoothillWeek.mountain(d,mode,mm,demo);$("forecastFallback").hidden=!$("weekGrid").hidden;}

 const g=d?.rain?.gauges?.[0];
 setText("rainTotal",has(g?.total)?g.total.toFixed(2):"—");
 const gaugeMax=has(g?.total)?[1,2,5,10,20,50,100,200,500,1000].find(n=>n>=g.total)||Math.ceil(g.total/1000)*1000:null;
 const gaugeFrac=gaugeMax?g.total/gaugeMax:0;$("rainGaugeFill").setAttribute("y",39-32*gaugeFrac);$("rainGaugeFill").setAttribute("height",32*gaugeFrac);
 setText("rainScale",gaugeMax?"24h total · gauge 0–"+gaugeMax+" in":"Last 24 reported hours");
 const rainOld=g?.status==="stale"||(!demo&&interrupted)||(g?.end&&Date.now()-Date.parse(g.end)>3*3600000);
 setText("rainStatus",has(g?.total)?(demo?"Sample · ":rainOld?"Last available · ":"")+"24 hourly readings through "+stamp(g.end):g?.end?"Incomplete hourly reports ("+g.count+"/24)":"Waiting for complete gauge data");
 const chartName=locationMode==="both"?"Canyon & Mount Wilson":locationMode==="mountain"?"Mount Wilson":locationMode==="hill"?"Upper foothills":(d?.station?names[d.station]:"Canyon");
 setText("historySubtitle",(metric==="rain"?"Sierra Madre rain gauge · hourly readings":chartName)+(demo?" · Sample observations":""));
 $("chartLocation").disabled=metric==="rain";
 document.querySelectorAll("[data-range]").forEach(b=>{b.disabled=metric==="rain"&&b.dataset.range!=="24";b.setAttribute("aria-pressed",String(+b.dataset.range===(metric==="rain"?24:rangeHours)))});
 const selectedRange=metric==="rain"?24:rangeHours;
 setText("historyTitle",selectedRange===168?"The Last 7 Days":"The Last "+selectedRange+" Hours");
 const source=locationMode==="mountain"?d?.mountain:locationMode==="hill"?d?.hill:d;
 const times=(source?.history||[]).map(r=>Date.parse(r.time)).filter(Number.isFinite);
 const mountTimes=locationMode==="both"?(d?.mountain?.history||[]).map(r=>Date.parse(r.time)).filter(Number.isFinite):[];
 const oldest=times.length?Math.min(...times):Infinity,oldestSummit=mountTimes.length?Math.min(...mountTimes):Infinity;
 const cutoff=Date.parse(d?.as_of)-selectedRange*3600000;
 const partial=selectedRange>24&&(oldest>cutoff+3600000||(locationMode==="both"&&oldestSummit>cutoff+3600000));
 $("historyCoverage").hidden=!partial;setText("historyCoverage","Partial history · Only recorded readings are shown. Blank periods are missing reports.");

 setText("chartNote",metric==="rain"?(g?.end?"24 hourly intervals through "+stamp(g.end):"Awaiting hourly gauge reports")+" · Outlined hours are missing":locationMode==="both"&&metric==="wind"?"Compare wind speed only · Pacific time":locationMode==="both"&&metric==="humidity"?"Mount Wilson humidity calculated from temperature and dew point · Pacific time":"Pacific time · Station observations, not a forecast · Shading shows day/night");
 $("demoBanner").hidden=!demo;
 document.querySelectorAll("[data-metric]").forEach(b=>{b.setAttribute("aria-pressed",String(b.dataset.metric===metric));b.disabled=locationMode==="hill"&& !["temperature","rain"].includes(b.dataset.metric);});
 draw();
}
function extraMode(d,maxMinutes){
 if(!d?.mode)return "waiting";
 if(d.current&&!demo&&(interrupted||Date.now()-Date.parse(d.current.time)>maxMinutes*60000))return "stale";
 return d.mode;
}
function draw(){
 if(typeof CanyonCharts==="undefined"){
  $("chartEmpty").hidden=false;$("chartEmpty").textContent="Charts could not load. Current station readings remain available.";return;
 }
 const d=data(),chosen=locationMode==="mountain"?d?.mountain:locationMode==="hill"?d?.hill:d;
 CanyonCharts.elevation();
 CanyonCharts.render(chosen,metric,{demo,mode:displayMode(d),stamp,rounded,metrics,fmtDate,local:d,location:locationMode,mountain:d?.mountain,rain:d?.rain?.gauges?.[0],rangeHours,localName:d?.station?names[d.station]:"Canyon"});
 if(typeof FoothillVisuals!=="undefined"){FoothillVisuals.wind(d,metric,{location:locationMode,rangeHours});FoothillVisuals.fingerprint(d,metric,{location:locationMode,rangeHours});}
}
async function poll(){
 if(inFlight)return;inFlight=true;
 try{const res=await (window.FOOTHILL_FETCH_SNAPSHOT?window.FOOTHILL_FETCH_SNAPSHOT("weather.json"):fetch(staticPreview?"data/weather.json":"api/weather",{cache:"no-store",signal:AbortSignal.timeout(12000)}));if(!res.ok)throw Error("Connection");const next=await res.json();if(!next.as_of||!Array.isArray(next.history)||!Array.isArray(next.stations))throw Error("Data");live=next;interrupted=staticPreview&&Date.now()-Date.parse(next.as_of)>60*60000;try{localStorage.setItem("foothill-last-v16",JSON.stringify(next))}catch{}}
 catch{interrupted=true}finally{inFlight=false;if(!demo)render()}
}
function renderOutlook(f,now){
 const grid=$("outlookGrid");grid.replaceChildren();
 const slots=FoothillExperience.outlook(f,now),any=slots.some(s=>s.period),cached=interrupted||f?.state==="cached"||now-Date.parse(f?.issued)>3*3600000;
 setText("forecastState",demo?"Sample forecast":any?cached?"Last available forecast":"NWS forecast":f?.state==="waiting"?"Checking forecast":"Forecast unavailable");
 setText("forecastNote",any?(demo?"Illustrative forecast, not live":(cached?"Last available · ":"")+"Issued "+stamp(f.issued))+" · Forecast, not station measurements.": "No remaining valid forecast hours for today. Check the official NWS forecast.");
 const paths={sun:'<circle cx="24" cy="24" r="10" fill="#e3ba65" stroke="currentColor" stroke-width="2"/><path d="M24 3v7m0 28v7M3 24h7m28 0h7M9 9l5 5m20 20 5 5M39 9l-5 5M9 39l5-5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',moon:'<path d="M35 34A18 18 0 0 1 17 7a17 17 0 1 0 18 27Z" fill="#ddc276" stroke="currentColor" stroke-width="2"/>',cloud:'<path d="M13 35a10 10 0 1 1 0-20 12 12 0 0 1 23 4 8 8 0 0 1 0 16Z" fill="#dce4df" stroke="#6e8887" stroke-width="2"/>',partial:'<circle cx="17" cy="15" r="9" fill="#e3ba65" stroke="currentColor" stroke-width="2"/><path d="M16 35a8 8 0 1 1 0-16 10 10 0 0 1 19 3 7 7 0 0 1 0 13Z" fill="#f0e9d5" stroke="#6e8887" stroke-width="2"/>',rain:'<path d="M12 29a8 8 0 1 1 0-16 11 11 0 0 1 22 4 6 6 0 0 1 0 12Z" fill="#dce4df" stroke="#6e8887" stroke-width="2"/><path d="m15 33-3 7m12-7-3 7m12-7-3 7" stroke="#467c95" stroke-width="3" stroke-linecap="round"/>',storm:'<path d="M12 29a8 8 0 1 1 0-16 11 11 0 0 1 22 4 6 6 0 0 1 0 12Z" fill="#99a9a5" stroke="#50737a" stroke-width="2"/><path d="m25 27-7 10h7l-3 8 12-13h-8l3-5Z" fill="#d5a048"/>',snow:'<path d="M24 5v38M8 14l32 20M8 34l32-20M18 8l6 6 6-6M18 40l6-6 6 6" stroke="#597d94" stroke-width="2.5" fill="none" stroke-linecap="round"/>',fog:'<path d="M8 15h32M4 24h40M10 33h28" stroke="#839997" stroke-width="3" stroke-linecap="round"/>',unknown:'<path d="M12 24h24" stroke="#9c9d8c" stroke-width="3" stroke-linecap="round"/>'};
 for(const slot of slots){const p=slot.period,el=document.createElement("article");el.className="outlook-period";const ico=p?FoothillExperience.icon(p.description,p.start):"unknown";const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 48 48");svg.setAttribute("aria-hidden","true");svg.innerHTML=paths[ico];const block=document.createElement("div");const name=document.createElement("h3"),temp=document.createElement("strong"),desc=document.createElement("p"),time=document.createElement("p");name.textContent=slot.name;temp.textContent=p?rounded(p.temperature)+"°F":"—";desc.textContent=p?p.description:slot.past?"Period ended":"Not available";time.className="forecast-time";time.textContent=p?timeOnly(p.start)+(has(p.rainChance)?" · "+p.rainChance+"% rain chance":""):"";block.append(name,temp,desc,time);el.append(svg,block);grid.append(el);}
}
// Sample data is opt-in via a local developer URL, never offered on the public dashboard.
$("exitDemo").onclick=()=>{const url=new URL(location.href);url.searchParams.delete("sample");history.replaceState(null,"",url);demo=false;render();poll()};
document.querySelectorAll("[data-metric]").forEach(b=>b.onclick=()=>{metric=b.dataset.metric;render()});
 document.querySelectorAll("[data-range]").forEach(b=>b.onclick=()=>{rangeHours=+b.dataset.range;render()});
 $("chartLocation").onchange=()=>{locationMode=$("chartLocation").value;if(locationMode==="hill")metric="temperature";render()};
 
$("fingerprint").addEventListener("toggle",()=>{if($("fingerprint").open)draw()});
window.addEventListener("resize",()=>{draw()});document.addEventListener("visibilitychange",()=>{if(!document.hidden)poll()});
try{const cached=JSON.parse(localStorage.getItem("foothill-last-v16")||"null");if(cached?.as_of&&Array.isArray(cached.history)&&Array.isArray(cached.stations)&&Date.now()-Date.parse(cached.as_of)<7*86400000){live=cached;interrupted=true}}catch{}
 if(!staticPreview&&"serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
 if(new URLSearchParams(location.search).get("sample")==="1"){demo=true;sample=makeSample()}
 render();poll();setInterval(poll,staticPreview?(window.FOOTHILL_POLL_MS||60000):15000);

if(new URLSearchParams(location.search).get("sample")==="1")document.getElementById("fireNav").href="fire.html?sample=1";
