// Run after deploying the parallel Cloudflare Pages project.
// This checks public URLs only; no secret or account access is required.
const raw = process.argv[2];
if (!raw) throw new Error("Usage: node cloudflare/check-preview.mjs https://YOUR-PROJECT.pages.dev");
const site = new URL(raw);
if (site.protocol !== "https:" || !site.hostname.endsWith(".pages.dev") ||
    site.username || site.password || site.port || site.pathname !== "/" || site.search || site.hash)
  throw new Error("Supply the HTTPS root URL of the Cloudflare Pages preview");
async function get(path) {
  const r = await fetch(new URL(path,site),{signal:AbortSignal.timeout(12000),cache:"no-store"});
  if(!r.ok) throw new Error(path+" returned HTTP "+r.status);
  return r;
}
const config=await (await get("/deployment.js")).text();
if(!config.includes("FOOTHILL_STATIC=true"))throw new Error("Not a static Cloudflare build");
for(const p of ["/","/history.html","/fire.html","/about.html"]){
  await get(p);console.log("Page available:",p);
}
for(const [name,keys] of [
  ["weather.json",["history","stations"]],
  ["fire-weather.json",["stations","weather"]],
  ["history.json",["stations","rain"]]
]){
  const r=await get("/data/"+name);
  const d=await r.json();
  if(!Number.isFinite(Date.parse(d.as_of))||keys.some(k=>!(k in d)))
    throw new Error("Unexpected snapshot: "+name);
  const age=Math.round((Date.now()-Date.parse(d.as_of))/60000);
  console.log(name+": collected "+d.as_of+" ("+age+" minutes ago)"+(age>60?" — LAST AVAILABLE":""));
  if (name==="weather.json")console.log("  Latest local temperature observation:",d.current?.time||"unavailable");
}
console.log("Cloudflare Pages deployment responds with valid snapshots. Confirm scheduler logs and archive updates separately.");
