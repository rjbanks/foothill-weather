// Isolated Foothill Weather live-collection trial. Public NWS data only.
// This Worker never writes GitHub, changes the existing sites, or dispatches
// Actions. Every external collection is initiated ONLY by its cron trigger.
const STATIONS = Object.freeze([{id:"SE597",name:"Alta Vista"},{id:"SE605",name:"North Lima"}]);
const FIELDS = Object.freeze({temperature:"temperature",humidity:"relativeHumidity",wind:"windSpeed",gust:"windGust",direction:"windDirection"});
const KEY = "snapshot-v1";
const LIMIT = 8, MAX_ROWS = 12, DAY = 86400000, FRESH = 45*60000;
const ORIGIN = "https://api.weather.gov/stations/";
const SOURCE = "National Weather Service";
const headers = {"X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"};

function stamp(ms) { return new Date(ms).toISOString(); }
function convert(field,q) {
  if (!q || typeof q.value !== "number" || !Number.isFinite(q.value)) return null;
  let v=q.value; const u=String(q.unitCode||"").toLowerCase().replace(/^(wmounit:|unit:)/,"");
  if(field==="temperature"){
    if(["degc","c","celsius","°c"].includes(u))v=v*9/5+32;
    else if(["k","kelvin"].includes(u))v=(v-273.15)*9/5+32;
    else if(!["degf","f","fahrenheit","°f"].includes(u))return null;
    if(v< -100 || v>160)return null;
  } else if(field==="wind"||field==="gust"){
    if(["km_h-1","km/h","kph","kilometers/hour"].includes(u))v/=1.609344;
    else if(["m_s-1","m/s","mps","meters/second"].includes(u))v*=2.2369362921;
    else if(["kt","kts","knots"].includes(u))v*=1.150779448;
    else if(!["mph","mi/h","miles/hour","mi_h-1"].includes(u))return null;
    if(v<0||v>200)return null;
  } else if(field==="humidity"){
    if(!["percent","%","pct"].includes(u)||v<0||v>100)return null;
  } else if(field==="direction"){
    if(!["degree_(angle)","degrees","degree","deg","°"].includes(u)||v<0||v>360)return null;
    v%=360;
  } else return null;
  return Math.round(v*100)/100;
}
export function parseRows(payload,id,now){
  if(!Array.isArray(payload?.features))throw Error("invalid-response");
  const found=new Map();
  for(const feature of payload.features.slice(0, LIMIT)){
    const p=feature?.properties;
    if(!p||p.station!==ORIGIN+id||typeof p.timestamp!=="string"||!/(?:Z|[+-]\d\d:\d\d)$/.test(p.timestamp))continue;
    const t=Date.parse(p.timestamp);
    if(!Number.isFinite(t)||t>now+120000||t<now-DAY)continue;
    const row={time:stamp(t)};
    for(const [field,nws] of Object.entries(FIELDS))row[field]=convert(field,p[nws]);
    // Keep even all-null same-time reports during merging so a QC withdrawal
    // replaces any old value. The public result later omits all-null rows.
    found.set(row.time,row);
  }
  return [...found.values()].sort((a,b)=>a.time.localeCompare(b.time));
}
function merge(old,rows,now){
  const merged=new Map();
  for(const row of [...(Array.isArray(old)?old:[]),...rows]){
    const t=Date.parse(row?.time);
    if(Number.isFinite(t)&&t>=now-DAY&&t<=now+120000)merged.set(row.time,row);
  }
  return [...merged.values()].filter(r=>Object.keys(FIELDS).some(k=>Number.isFinite(r[k])))
    .sort((a,b)=>a.time.localeCompare(b.time)).slice(-MAX_ROWS);
}
const recentTemp=rows=>[...rows].reverse().find(r=>Number.isFinite(r.temperature))||null;
async function stationRequest(station,old,now){
  let rows=[],status="error",reason=null;
  try{
    const response=await fetch(ORIGIN+station.id+"/observations?limit="+LIMIT,{
      redirect:"manual",headers:{Accept:"application/geo+json","User-Agent":"FoothillWeatherCollectorTest/1.0","Cache-Control":"no-cache"},
      signal:AbortSignal.timeout(9000)
    });
    if(!response.ok)throw Error("HTTP "+response.status);
    if(Number(response.headers.get("content-length"))>500000)throw Error("response-too-large");
    const body=await response.text();
    if(body.length>500000)throw Error("response-too-large");
    rows=parseRows(JSON.parse(body),station.id,now);
    status=rows.some(r=>Object.keys(FIELDS).some(k=>Number.isFinite(r[k])))?"ok":"empty";
    if(status==="empty")reason="No usable observations returned";
  }catch(e){
    const m=String(e?.message||"");
    reason=/^(HTTP \d{3}|invalid-response|response-too-large)$/.test(m)?m:"Network or invalid response";
  }
  const history=merge(old?.history,rows,now);
  return {id:station.id,name:station.name,state:status,reason,
    checked_at:stamp(now),last_success:status==="ok"?stamp(now):old?.last_success||null,
    latest:history.at(-1)||null,current:recentTemp(history),history};
}
export function choose(stations,now){
  for(const s of stations){
    if(s.state==="ok"&&s.current&&now-Date.parse(s.current.time)<=FRESH)return {station:s.id,mode:s.id==="SE597"?"primary":"backup",current:s.current};
  }
  for(const s of stations)if(s.current)return {station:s.id,mode:"stale",current:s.current};
  return {station:null,mode:"unavailable",current:null};
}
export async function collect(env,now=Date.now()){
  if(!env?.WEATHER_TEST)throw Error("Isolated KV binding WEATHER_TEST is missing");
  const prev=await env.WEATHER_TEST.get(KEY,"json");
  // Guard against duplicate/overlapping scheduled executions, and retain one
  // compact snapshot. No request handler can call this function.
  if(prev?.as_of&&now-Date.parse(prev.as_of)<5*60000)return {skipped:true};
  const stations=await Promise.all(STATIONS.map(s=>stationRequest(s,prev?.stations?.find(x=>x.id===s.id),now)));
  const selected=choose(stations,now);
  const snapshot={schema:1,experiment:true,provider:SOURCE,as_of:stamp(now),...selected,
    stations,history:stations.find(s=>s.id===selected.station)?.history||[],
    checks:Math.min(2147483647,(Number.isSafeInteger(prev?.checks)?prev.checks:0)+1)};
  await env.WEATHER_TEST.put(KEY,JSON.stringify(snapshot));
  console.log(JSON.stringify({component:"foothill-live-test",state:"saved",checked:snapshot.as_of,
    checks:snapshot.checks,stations:stations.map(s=>({id:s.id,state:s.state,reason:s.reason,latest:s.latest?.time||null,temperature:s.current?.time||null}))}));
  return snapshot;
}
function json(data,status=200){
  return new Response(JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8","Cache-Control":status===200?"public, max-age=60":"no-store","Access-Control-Allow-Origin":"*"}});
}
// Test UI only: no change to the deployed weather website. All values displayed
// from one real report, with newer partial observations distinguished.
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Foothill Weather · Collection Test</title>
<style>
:root{color-scheme:light;font-family:system-ui,-apple-system,sans-serif;color:#1d382f;background:#f7f3e9}*{box-sizing:border-box}body{margin:0}header{background:#233c32;color:#fff;padding:18px max(22px,calc((100% - 980px)/2));font-weight:750;letter-spacing:.06em}main{max-width:980px;margin:0 auto;padding:32px 22px 60px}h1{font-size:clamp(32px,6vw,56px);line-height:1.06;letter-spacing:-.045em;margin:0 0 10px}p{line-height:1.5;color:#4e6258;margin:6px 0}h2{font-size:20px;margin:0 0 10px}section{background:#fffdf6;border:1px solid #ddd9cc;border-radius:16px;padding:22px;margin:16px 0;box-shadow:0 2px 6px #20372c09}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:16px}.grid section{margin:0}.big{font-size:54px;line-height:1.1;font-weight:750;letter-spacing:-.06em}.label{font-size:13px;color:#52655a;font-weight:650}.muted{font-size:14px}.status{font-weight:700;color:#315b47} .warn{color:#925323}.row{display:flex;justify-content:space-between;align-items:center;gap:12px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:16px 0}.metric{padding:12px 8px;border-top:1px solid #e3ded0}.metric strong{display:block;font-size:20px}a{color:#1c5744;text-decoration-thickness:1px;text-underline-offset:3px}#state{padding:12px 14px;border-radius:12px;background:#e8ebdd;font-weight:650}#state.warn{background:#f3e0c6}.footer{margin-top:24px}code{font-size:.9em}
</style></head><body><header>FOOTHILL WEATHER</header><main><h1>Live collection test</h1><p>Alta Vista and North Lima · Independent National Weather Service collector.</p><p>Test deployment only. The existing weather site and historical archive are unchanged.</p>
<section aria-live="polite"><div class="row"><h2>Collector status</h2><a href="/data/weather.json">View JSON</a></div><p id="state" role="status">Waiting for the first scheduled collection…</p><p id="check" class="muted"></p><p id="count" class="muted"></p></section>
<div class="grid" id="stations" aria-live="polite"></div>
<section><h2>How to read the test</h2><p>“Checked” is when the collector contacted the source. “Temperature observed” is when the station actually measured temperature. A newer partial report may contain wind only. This test does not treat older readings as current, mix timestamps or invent missing values.</p></section>
<p class="footer"><a href="https://foothill-weather-preview.pages.dev/">Existing Foothill Weather</a> · <a href="https://rjbanks.github.io/foothill-weather/">GitHub weather site</a></p></main>
<script>
const $=id=>document.getElementById(id), time=t=>t?new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(t)):'Not available';
const value=(n,u)=>Number.isFinite(n)?Math.round(n)+' '+u:'—';
function el(type,txt,cls){const e=document.createElement(type);e.textContent=txt;if(cls)e.className=cls;return e}
function stationCard(s){
 const c=el('section',''), r=s.current, latest=s.latest, age=r?Math.max(0,Math.floor((Date.now()-Date.parse(r.time))/60000)):null;
 c.append(el('h2',s.name),el('p',s.state==='ok'&&age!==null&&age<=45?'Recent report': 'Last available / waiting',s.state==='ok'&&age!==null&&age<=45?'status':'status warn'));
 c.append(el('div',value(r?.temperature,'°F'),'big'),el('p','Temperature observed: '+time(r?.time)));
 if(age!==null)c.append(el('p',age+' minutes old','muted'));
 const m=el('div','','metrics'); for(const [label,v] of [['Humidity',value(r?.humidity,'%')],['Wind',value(r?.wind,'mph')],['Gust',value(r?.gust,'mph')]]){const k=el('div','','metric');k.append(el('span',label,'label'),el('strong',v));m.append(k)}c.append(m);
 c.append(el('p','Newest report: '+time(latest?.time),'muted'),el('p','Source status: '+(s.state==='ok'?'Responded':s.reason||'Unavailable'),'muted'));
 if(latest&&latest.time!==r?.time)c.append(el('p','Newest report may contain only some measurements.','muted'));
 return c
}
async function refresh(){if(document.hidden)return;try{
 const res=await fetch('/data/weather.json');if(!res.ok)throw Error('Waiting for a saved observation snapshot');
 const d=await res.json(), age=Math.max(0,Math.floor((Date.now()-Date.parse(d.as_of))/60000));
 const good=age<=25&&d.stations.some(s=>s.state==='ok');$('state').textContent=good?'Automatic collector responding':'Collection delayed or source unavailable';$('state').className=good?'':'warn';
 $('check').textContent='Last collection check: '+time(d.as_of)+' ('+age+' min ago)';
 $('count').textContent='Saved automatic checks: '+d.checks+' · Scheduled every 10 minutes';
 $('stations').replaceChildren(...d.stations.map(stationCard));
 }catch(e){$('state').textContent='Waiting for data or connection unavailable';$('state').className='warn';$('check').textContent='Previously displayed observations, if any, are last available.'}}
refresh();setInterval(refresh,180000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
</script></body></html>`;
export default {
  async scheduled(controller,env){await collect(env,Date.now())},
  async fetch(request,env){
    // Explicit allowlist; GET only. No visitor can trigger collection or writes.
    const u=new URL(request.url);
    if(request.method!=="GET")return new Response("Method not allowed",{status:405,headers:{...headers,Allow:"GET"}});
    if(u.search||!["/","/data/weather.json"].includes(u.pathname))return new Response("Not found",{status:404,headers});
    if(u.pathname==="/")return new Response(PAGE,{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Cache-Control":"public, max-age=300","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"}});
    try{
      const raw=await env.WEATHER_TEST.get(KEY);
      if(!raw)return json({error:"Waiting for first scheduled collection"},503);
      // Serve stored snapshot without reparsing or altering observation times.
      return new Response(raw,{headers:{...headers,"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=60","Access-Control-Allow-Origin":"*"}});
    }catch{return json({error:"Test storage temporarily unavailable"},503)}
  }
};
