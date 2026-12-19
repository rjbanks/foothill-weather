import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runInNewContext } from "node:vm";
import worker from "../cloudflare/watchdog.mjs";
import { onRequestGet } from "../functions/data/[name].js";
import { buildPreview } from "../cloudflare/build-preview.mjs";

const NOW = Date.parse("2026-12-18T20:00:00Z");
const TOKEN = "synthetic-test-token-not-real";
const age = n => new Date(NOW - n*60000).toISOString();
const run = (minutes, status="completed", conclusion="success") => ({
  head_branch:"main", created_at:age(minutes+1), updated_at:age(minutes), status, conclusion
});
const base = "https://api.github.com/repos/rjbanks/foothill-weather/actions/workflows/pages.yml";
function setup(t, runs, listStatus=200, dispatchStatus=204) {
  t.mock.method(Date, "now", () => NOW);
  const calls=[], logs=[];
  t.mock.method(console, "log", message => logs.push(message));
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    calls.push({url,options});
    return calls.length===1 ? new Response(JSON.stringify({workflow_runs:runs}),{
      status:listStatus,headers:{"content-type":"application/json"}
    }) : new Response(null,{status:dispatchStatus});
  });
  return {calls, logs};
}
test("healthy workflow skips dispatch", async t=>{
  const {calls,logs}=setup(t,[run(10)]);
  await worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN}, {});
  assert.equal(calls.length,1);assert.match(logs[0],/healthy/);
  assert.equal(calls[0].url,base+"/runs?branch=main&per_page=5");
  assert.equal(calls[0].options.redirect,"manual");
  assert.equal(calls[0].options.headers["Cache-Control"],"no-cache");
});
test("overdue collection dispatches main exactly once without disclosing token",async t=>{
  const {calls,logs}=setup(t,[run(101)]);
  await worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN}, {});
  assert.equal(calls.length,2);assert.equal(calls[1].url,base+"/dispatches");
  assert.equal(calls[1].options.method,"POST");
  assert.equal(calls[1].options.redirect,"manual");
  assert.deepEqual(JSON.parse(calls[1].options.body),{ref:"main"});
  assert.match(logs[0],/dispatch-requested/);assert.ok(!logs.join("").includes(TOKEN));
});
test("queued and active runs suppress duplicate dispatches",async t=>{
  const {calls,logs}=setup(t,[run(3,"queued",null),run(85)]);
  await worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{});
  assert.equal(calls.length,1);assert.match(logs[0],/running-or-queued/);
});
test("recent failed attempts are given a cooldown",async t=>{
  const {calls,logs}=setup(t,[run(5,"completed","failure"),run(85)]);
  await worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{});
  assert.equal(calls.length,1);assert.match(logs[0],/retry-cooldown/);
});
test("old failure without success can be retried",async t=>{
  const {calls}=setup(t,[run(75,"completed","failure")]);
  await worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{});
  assert.equal(calls.length,2);
});
test("unauthorized list request fails closed",async t=>{
  const {calls,logs}=setup(t,[],403);
  await assert.rejects(worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{}),/HTTP 403/);
  assert.equal(calls.length,1);assert.ok(!logs.join("").includes(TOKEN));
});
test("status redirect is refused without following it", async t=>{
  const {calls}=setup(t,[],302);
  await assert.rejects(worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{}),/status HTTP 302/);
  assert.equal(calls.length,1);
});
test("network diagnostics identify stage without leaking raw error", async t=>{
  const {logs}=setup(t,[run(80)]);
  t.mock.method(globalThis,"fetch", async()=>{throw Error("raw-secret-"+TOKEN)});
  await assert.rejects(worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{}),/status network or runtime error/);
  assert.ok(!logs.join("").includes(TOKEN));
});
test("bad workflow state fails closed",async t=>{
  const {calls}=setup(t,[{...run(80),head_branch:"weather-data"}]);
  await assert.rejects(worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{}),/Unexpected/);
  assert.equal(calls.length,1);
});
test("invalid timestamp fails closed", async t=>{
  const {calls}=setup(t,[{...run(60),updated_at:"bad"}]);
  await assert.rejects(worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{}),/Unexpected/);
  assert.equal(calls.length,1);
});
test("missing secret never calls GitHub",async t=>{
  const {calls}=setup(t,[run(80)]);
  await assert.rejects(worker.scheduled({}, {},{}),/not configured/);
  assert.equal(calls.length,0);
});
test("failed dispatch is not reported as success",async t=>{
  const {calls,logs}=setup(t,[run(80)],200,500);
  await assert.rejects(worker.scheduled({}, {GITHUB_ACTIONS_TOKEN:TOKEN},{}),/HTTP 500/);
  assert.equal(calls.length,2);assert.match(logs[0],/failed/);
});
test("HTTP access cannot trigger collection",async t=>{
  const {calls}=setup(t,[run(80)]);
  assert.equal(worker.fetch().status,404);assert.equal(calls.length,0);
});
test("snapshot proxy streams original JSON without rewriting timestamps",async t=>{
  const calls=[], fixture='{"as_of":"2026-12-18T18:30:00Z","history":[],"stations":[]}';
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    calls.push({url,opts});return new Response(fixture,{headers:{"content-type":"application/json; charset=utf-8"}});
  });
  for(const name of ["weather.json","fire-weather.json","history.json"]){
    const r=await onRequestGet({params:{name}});
    assert.equal(r.status,200);assert.equal(await r.text(),fixture);
    assert.equal(r.headers.get("cache-control"),"no-store");
  }
  assert.deepEqual(calls.map(x=>x.url),["weather.json","fire-weather.json","history.json"].map(f=>"https://rjbanks.github.io/foothill-weather/data/"+f));
  assert.ok(calls.every(x=>!x.opts.headers.Authorization && x.opts.redirect==="manual"));
});
test("proxy denies unrecognized files and external hosts",async t=>{
  let count=0;t.mock.method(globalThis,"fetch",async()=>{count++;throw Error()});
  for(const name of ["../config.json","https://bad.example/", "private.json", "weather.json?x=1", ["weather.json"]])
    assert.equal((await onRequestGet({params:{name}})).status,404);
  assert.equal(count,0);
});
test("proxy rejects HTML errors and does not fabricate data",async t=>{
  t.mock.method(globalThis,"fetch",async()=>new Response("<html>Not found</html>",{headers:{"content-type":"text/html"}}));
  assert.equal((await onRequestGet({params:{name:"weather.json"}})).status,503);
});
test("proxy network failure returns unavailable",async t=>{
  t.mock.method(globalThis,"fetch",async()=>{throw Error("simulated network failure")});
  assert.equal((await onRequestGet({params:{name:"history.json"}})).status,503);
});
test("build emits only public assets and three data routes", async ()=>{
  const dir=await mkdtemp(join(tmpdir(),"foothill-build-"));
  try {
    await mkdir(join(dir,"public"));
    await writeFile(join(dir,"public","index.html"),"<h1>Weather</h1>");
    await writeFile(join(dir,"private-config.json"),"secret");
    const output=await buildPreview(dir);
    assert.equal(await readFile(join(output,"index.html"),"utf8"),"<h1>Weather</h1>");
    assert.match(await readFile(join(output,"deployment.js"),"utf8"),/FOOTHILL_STATIC=true/);
    const client=await readFile(join(output,"deployment.js"),"utf8");
    assert.match(client,/FOOTHILL_POLL_MS=180000/);
    const calls=[], win={};
    let failDirect=false;
    runInNewContext(client,{window:win,AbortSignal,fetch:async(url,options)=>{
      calls.push({url,options});
      if(failDirect && url.startsWith("https:"))throw Error("simulated CORS error");
      return new Response("{}",{status:200});
    }});
    await win.FOOTHILL_FETCH_SNAPSHOT("weather.json");
    assert.deepEqual(calls.map(c=>c.url),["https://rjbanks.github.io/foothill-weather/data/weather.json"]);
    assert.equal(calls[0].options.credentials,"omit");
    failDirect=true;
    await win.FOOTHILL_FETCH_SNAPSHOT("history.json");
    assert.deepEqual(calls.slice(1).map(c=>c.url),["https://rjbanks.github.io/foothill-weather/data/history.json","data/history.json"]);
    await assert.rejects(win.FOOTHILL_FETCH_SNAPSHOT("../config.json"),/Unrecognized/);
    assert.equal(calls.length,3);
    const routes=JSON.parse(await readFile(join(output,"_routes.json"),"utf8"));
    assert.deepEqual(routes.include, ["/data/weather.json","/data/fire-weather.json","/data/history.json"]);
    await assert.rejects(readFile(join(output,"private-config.json"),"utf8"),/ENOENT/);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
