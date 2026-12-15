"use strict";
const CACHE="foothill-static-v1.6.1";
const assets=["/","/index.html","/style.css","/app.js?v=161","/charts.js","/solar.js","/forecast-ui.js","/manifest.webmanifest","/canyon-mark.png","/icon-192.png","/icon-512.png","/weather-icons.svg","/vendor/d3.v7.min.js","/fonts/Inter-Regular.ttf","/fonts/Inter-Bold.ttf","/canyon-landscape.webp",...["partly-cloudy","overcast","rain","fog","night","snow","season-spring","season-autumn","season-winter"].map(a=>"/art/"+a+".webp")];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("foothill-static-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
 const url=new URL(e.request.url);if(e.request.method!=="GET"||url.origin!==self.location.origin||url.pathname==="/api/weather")return;
 if(e.request.mode==="navigate"){e.respondWith(fetch(e.request).catch(()=>caches.match("/")));return;}
 if(assets.includes(url.pathname+url.search))e.respondWith(caches.match(url.pathname).then(r=>r||fetch(e.request)));
});
