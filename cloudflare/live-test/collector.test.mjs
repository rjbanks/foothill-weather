import test from "node:test";
import assert from "node:assert/strict";
import worker,{collect,parseRows,choose} from "./collector.mjs";
const now=Date.parse("2026-12-20T18:30:00Z");
const mins=n=>new Date(now-n*60000).toISOString();
const q=(value,unitCode)=>({value,unitCode});
const feature=(id,age,overrides={})=>({properties:{station:"https://api.weather.gov/stations/"+id,timestamp:mins(age),temperature:q(20,"wmoUnit:degC"),relativeHumidity:q(42,"wmoUnit:percent"),windSpeed:q(8,"wmoUnit:km_h-1"),windGust:q(10,"wmoUnit:km_h-1"),windDirection:q(90,"wmoUnit:degree_(angle)"),...overrides}});
function env(initial=null){
 let raw=initial===null?null:JSON.stringify(initial),reads=0,writes=0;
 return {WEATHER_TEST:{async get(key,type){assert.equal(key,"snapshot-v1");reads++;return type==="json"?(raw&&JSON.parse(raw)):raw},async put(key,v){assert.equal(key,"snapshot-v1");writes++;raw=v}}, stats:()=>({reads,writes,raw})};
}
function mock(t,primary,backup){
 const calls=[];t.mock.method(globalThis,"fetch",async(url,options)=>{
  calls.push({url,options});const id=url.includes("SE597")?"SE597":"SE605",v=id==="SE597"?primary:backup;
  if(v instanceof Error)throw v;if(typeof v==="number")return new Response("",{status:v});
  return new Response(JSON.stringify({features:v}));
 });return calls;
}
test("correct units, zero preserved, invalid units not fabricated",()=>{
 const rows=parseRows({features:[feature("SE597",10,{windSpeed:q(0,"wmoUnit:km_h-1"),windGust:q(5,"invalid")})]},"SE597",now);
 assert.equal(rows[0].temperature,68);assert.equal(rows[0].wind,0);assert.equal(rows[0].gust,null);assert.equal(rows[0].humidity,42);assert.equal(rows[0].direction,90);
});
test("wrong station, future, invalid timestamp and unknown values rejected",()=>{
 const fs=[feature("SE605",2),feature("SE597",-3),feature("SE597",1500),feature("SE597",1,{timestamp:"2026-12-20T18:29:00"})];
 assert.deepEqual(parseRows({features:fs},"SE597",now),[]);
});
test("two allowlisted upstream requests, one compact KV write, primary temperature chosen even when wind-only report newer",async t=>{
 const e=env(),calls=mock(t,[feature("SE597",10,{temperature:q(null,"wmoUnit:degC"),relativeHumidity:null,windSpeed:null,windDirection:null}),feature("SE597",20)],[feature("SE605",10)]);
 const d=await collect(e,now);assert.equal(d.mode,"primary");assert.equal(d.current.time,mins(20));assert.equal(d.stations[0].latest.time,mins(10));assert.equal(d.stations[0].latest.temperature,null);
 assert.equal(calls.length,2);assert.deepEqual(calls.map(c=>c.url),["https://api.weather.gov/stations/SE597/observations?limit=8","https://api.weather.gov/stations/SE605/observations?limit=8"]);
 assert.ok(calls.every(c=>c.options.redirect==="manual"));assert.equal(e.stats().reads,1);assert.equal(e.stats().writes,1);assert.equal(d.checks,1);
});
test("fallback to backup only if primary stale",async t=>{
 const e=env();mock(t,[feature("SE597",70)],[feature("SE605",20)]);
 const d=await collect(e,now);assert.equal(d.station,"SE605");assert.equal(d.mode,"backup");
});
test("failed source cannot masquerade as fresh even if cached measurement is young",async t=>{
 const e=env({as_of:mins(15),stations:[{id:"SE597",history:parseRows({features:[feature("SE597",20)]},"SE597",now),last_success:mins(15)}]});
 mock(t,503,[feature("SE605",100)]);
 const d=await collect(e,now);assert.equal(d.mode,"stale");assert.equal(d.stations[0].state,"error");assert.equal(d.stations[0].reason,"HTTP 503");assert.equal(d.current.time,mins(20));assert.equal(d.stations[0].last_success,mins(15));
});
test("same-time QC withdrawal replaces old temperature, no mixing of times",async t=>{
 const e=env({as_of:mins(15),stations:[{id:"SE597",history:parseRows({features:[feature("SE597",20)]},"SE597",now)}]});
 mock(t,[feature("SE597",20,{temperature:null,relativeHumidity:null,windSpeed:null,windGust:null,windDirection:null})],[feature("SE605",15)]);
 const d=await collect(e,now);assert.equal(d.stations[0].current,null);assert.equal(d.station,"SE605");
});
test("duplicate check is skipped before upstream requests or KV write",async t=>{
 const e=env({as_of:mins(2),checks:7});const calls=mock(t,[],[]);
 assert.deepEqual(await collect(e,now),{skipped:true});assert.equal(calls.length,0);assert.equal(e.stats().writes,0);
});
test("visitor can only read snapshot or test page; no write or network calls",async t=>{
 const e=env({schema:1,as_of:mins(10)});const calls=mock(t,[],[]);
 for(const path of ["/debug","/collect","/data/weather.json?force=1"])assert.equal((await worker.fetch(new Request("https://example.test"+path),e)).status,404);
 assert.equal((await worker.fetch(new Request("https://example.test/data/weather.json",{method:"POST"}),e)).status,405);
 const page=await worker.fetch(new Request("https://example.test/"),e);assert.equal(page.status,200);assert.match(await page.text(),/Live collection test/);
 const json=await worker.fetch(new Request("https://example.test/data/weather.json"),e);assert.equal(json.status,200);assert.equal((await json.json()).as_of,mins(10));assert.equal(calls.length,0);assert.equal(e.stats().writes,0);
});
test("before first collection, response explicitly unavailable",async()=>{
 const r=await worker.fetch(new Request("https://example.test/data/weather.json"),env());assert.equal(r.status,503);
});
test("HTTP redirect and network error fail closed without following another host",async t=>{
 const e=env();const calls=mock(t,302,Error("raw upstream failure"));
 const d=await collect(e,now);assert.equal(calls.length,2);assert.equal(d.mode,"unavailable");assert.equal(d.stations[0].reason,"HTTP 302");assert.equal(d.stations[1].reason,"Network or invalid response");
});
test("45-minute freshness boundary separate from collector checked time",()=>{
 const stations=[{id:"SE597",state:"ok",current:{time:mins(45),temperature:62}},{id:"SE605",state:"ok",current:{time:mins(10),temperature:58}}];
 assert.equal(choose(stations,now).mode,"primary");assert.equal(choose(stations,now+1).mode,"backup");
});
