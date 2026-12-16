"""Browser QA: independent server snapshot fixtures, never real weather."""
import datetime as dt
import json
import os
import pathlib
import sys
import threading
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import server as s
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer
srv=ThreadingHTTPServer(("127.0.0.1",0),s.Handler)
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{srv.server_port}"
n=s.utcnow()
sample={"as_of":s.iso(n),"provider":"Synthetic test fixture","station":"SE597","mode":"primary","current":{"temperature":68,"wind":0,"gust":12,"humidity":37,"direction":0,"dewpoint":40,"time":s.iso(n)},"history":[],"stations":[],"configured_synoptic":False}
for i in range(96):
    sample["history"].append({"time":s.iso(n-dt.timedelta(minutes=(95-i)*15)),"temperature":54+(i%38)*.5,"wind":i%12,"humidity":33+i%25,"gust":11,"direction":0,"dewpoint":40})
sample["mountain"]={"station":"KMWS","mode":"primary","as_of":s.iso(n),"current":{**sample["current"],"temperature":48,"wind":8,"humidity":42,"direction":315},"history":[{**r,"temperature":r["temperature"]-15} for i,r in enumerate(sample["history"]) if i%4==0]}
sample["hill"]={"station":"RWPC1","mode":"stale","as_of":s.iso(n),"current":{"temperature":51,"time":s.iso(n-dt.timedelta(hours=8))},"history":[]}
sample["rain"]={"gauges":[{"id":"SIRC1","total":0.0,"count":24,"status":"reporting","end":s.iso(n),"hours":[{"time":s.iso(n-dt.timedelta(hours=i)),"precipitation":0} for i in reversed(range(24))]}]}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),args=["--no-sandbox","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1440,"height":1000},device_scale_factor=1)
    page.set_default_timeout(5000)
    errors=[]; page.on("pageerror",lambda e:errors.append(str(e)))
    page.route("**/api/weather",lambda r:r.fulfill(json=sample))
    print("Opening weather fixture",flush=True)
    page.goto(url,timeout=10000)
    page.wait_for_function("document.querySelector('#temp').textContent==='68'")
    assert page.locator("#direction").inner_text()=="Calm"
    assert page.locator("#windCompass").is_hidden()
    assert page.locator("#windSymbol").is_visible()
    assert page.request.get(url+"/weather-icons.svg").ok
    assert page.request.get(url+"/canyon-landscape.webp").ok
    assert page.locator("#statusBadge").inner_text()=="Reporting"
    assert page.locator("footer,#demoToggle,#trySample,#installApp,#installHelp,#dataDetails,#artCaption").count()==0
    assert page.locator("#demoBanner").is_hidden()
    assert page.locator("#summaryHeadline").inner_text()=="Mild conditions in the canyon"
    assert page.locator("#moonLabel").inner_text()
    assert page.request.get(url+"/manifest.webmanifest").ok
    assert page.request.get(url+"/sw.js").ok
    assert page.request.get(url+"/art/season-winter.webp").ok
    print('Checking range controls',flush=True)
    page.locator("[data-range='48']").click()
    assert page.locator("#historyTitle").inner_text()=="The Last 48 Hours"
    assert page.locator("#historyCoverage").is_visible()
    page.locator("[data-range='24']").click()
    assert page.locator("#stationName").inner_text()=="Alta Vista"
    page.evaluate("document.fonts.ready")
    assert page.evaluate("typeof d3 === 'object' && d3.version === '7.9.0'")
    assert page.locator("#mountTemp").inner_text()=="48"
    assert page.locator("#hillStatus").inner_text()=="Last available"
    assert page.locator("#rainTotal").inner_text()=="0.00"
    assert "AM" in page.locator("#sunrise").inner_text()
    assert "PM" in page.locator("#sunset").inner_text()
    assert page.locator("#chart .chart-day").count()>0
    assert page.locator("#chart .chart-night").count()>0
    assert page.locator("#elevationProfile .elevation-point").count()==3
    for art in ("partly-cloudy","overcast","rain","fog","night","snow"):
        assert page.request.get(url+"/art/"+art+".webp").ok
    page.locator("[data-metric=rain]").click()
    assert page.locator("#chart .rain-zero").count()==24
    assert page.locator("#chartLocation").is_disabled()
    assert page.locator("#tableMetric").text_content()=="Rainfall (in)"
    page.locator("#chart").focus()
    page.keyboard.press("Home")
    assert page.locator("#chartReading").inner_text()=="Rainfall 0.00 in"
    page.locator("[data-metric=temperature]").click()
    assert page.locator("#chartLocation").is_enabled()
    assert page.locator("#chart .series-canyon path").count()>0
    assert page.locator("#chart .series-mountain path").count()>0
    assert not page.locator("#tableStation").evaluate("(el)=>el.hidden")
    page.locator("#chartLocation").select_option("local")
    assert page.locator("#chart .series-temperature path").count()>0
    assert page.locator("#spark-temperature path").count()>0
    assert page.locator("#chart .chart-extreme").count()==2
    page.locator("#chart").focus()
    page.keyboard.press("Home")
    home=page.locator("#chartTime").inner_text()
    page.keyboard.press("ArrowRight")
    assert page.locator("#chartTime").inner_text()!=home
    page.keyboard.press("End")
    assert "Temperature" in page.locator("#chartReading").inner_text()
    page.locator("[data-metric=wind]").click()
    assert page.locator("#chart .series-wind path").count()>0
    assert page.locator("#chart .series-gust path").count()>0
    assert "Gusts" in page.locator("#chartReading").inner_text()
    assert page.locator("#tableGust").is_visible() if page.locator(".readings-details").get_attribute("open") is not None else not page.locator("#tableGust").evaluate("(e)=>e.hidden")
    page.screenshot(path="/tmp/foothill-weather-wind.png",full_page=True)
    page.locator("[data-metric=humidity]").click()
    assert page.locator("#chart .series-humidity path").count()>0
    page.locator("#chart .chart-hit").hover(position={"x":40,"y":25})
    assert "%" in page.locator("#chartReading").inner_text()
    assert "Humidity" in page.locator("#tableMetric").text_content()
    page.locator("[data-metric=temperature]").click()
    print("Checking sample forecast and history",flush=True)
    page.goto(url+"/?sample=1");page.wait_for_function("document.querySelector('#statusBadge').textContent==='Sample'")
    page.locator("#chartLocation").select_option("local")
    assert page.locator("#demoBanner").is_visible()
    assert page.locator("#weekState").inner_text()=="Sample forecast"
    assert page.locator(".week-day").count()==7
    assert page.locator("#weekSelectedPeriods").is_visible()
    page.locator("#hourlyDetail summary").click()
    assert page.locator("#hourlyForecastPlot svg").count()==1
    page.locator("#hourlyDetail summary").click()
    page.locator(".week-day").nth(2).click()
    assert page.locator(".week-day").nth(2).get_attribute("aria-pressed")=="true"
    page.locator(".week-day").first.click()
    page.locator("#weekGrid").screenshot(path="/tmp/fw21-week.png")
    assert page.locator(".outlook-period strong").all_inner_texts()==["54°F","68°F","55°F"]
    assert page.locator("#yesterdayComparison").is_visible()
    page.locator("[data-range='168']").click()
    assert page.locator("#historyTitle").inner_text()=="The Last 7 Days"
    assert page.locator("#chart .series-temperature path").count()>0
    page.locator("[data-range='24']").click()
    assert page.locator("#statusBadge").inner_text()=="Sample"
    assert page.locator("#direction").inner_text()=="From northeast"
    assert page.locator("#windCompass").is_visible()
    assert page.locator("#windSymbol").is_hidden()
    assert page.locator("#windNeedle").get_attribute("transform")=="rotate(45 24 24)"
    page.locator("#chartLocation").select_option("both")
    page.screenshot(path="/tmp/foothill-weather-desktop.png",full_page=True)
    page.locator("[data-metric=rain]").click()
    assert page.locator("#chart .rain-bar").count()==2
    assert page.locator("#chart .rain-zero").count()==22
    page.screenshot(path="/tmp/foothill-weather-rain.png",full_page=True)
    page.locator("[data-metric=temperature]").click()
    print("Checking phone and fallback states",flush=True)
    for width in (1024,820,768):
        page.set_viewport_size({"width":width,"height":850});page.wait_for_timeout(70)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
    page.set_viewport_size({"width":390,"height":844});page.wait_for_timeout(150)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.screenshot(path="/tmp/foothill-weather-phone.png",full_page=True)
    page.locator("#exitDemo").click()
    page.wait_for_function("document.querySelector('#temp').textContent==='68'")
    assert "sample=1" not in page.url
    sample["rain"]["gauges"][0]["total"]=None
    sample["rain"]["gauges"][0]["count"]=23
    sample["rain"]["gauges"][0]["hours"][5]["precipitation"]=None
    sample.update(station="SE605",mode="backup")
    page.reload();page.wait_for_function("document.querySelector('#stationName').textContent==='North Lima Street'")
    assert "Backup station" in page.locator("#statusBadge").inner_text()
    assert "may differ" in page.locator("#dataNotice").inner_text()
    assert page.locator("#rainTotal").inner_text()=="—"
    page.locator("[data-metric=rain]").click()
    assert page.locator("#chart .rain-missing").count()==1
    assert page.locator("#chart .rain-zero").count()==23
    page.locator("[data-metric=temperature]").click()
    sample.update(station="SE597",mode="stale")
    page.reload();page.wait_for_function("document.querySelector('#statusBadge').textContent==='Last available'")
    assert "not current conditions" in page.locator("#dataNotice").inner_text()
    sample.update(station=None,mode="unavailable",current=None,history=[])
    page.reload();page.wait_for_function("document.querySelector('#statusBadge').textContent==='Unavailable'")
    assert page.locator("#temp").inner_text()=="—"
    assert page.locator("#windCompass").is_hidden()
    assert page.locator("#mountTemp").inner_text()=="48"
    page.locator("#chartLocation").select_option("local")
    assert page.locator("#chartEmpty").is_visible()
    assert page.locator("#chart path").count()==0
    assert page.locator("#chartInspector").is_hidden()
    page.set_viewport_size({"width":320,"height":720});assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert page.locator("iframe,#map, .leaflet-container").count()==0
    # Verify a gap is not joined in any line.
    assert page.evaluate("""()=> {
      const rows=[{t:0,wind:2},{t:300000,wind:3},{t:3600000,wind:5},{t:3900000,wind:null},{t:4200000,wind:4}];
      return CanyonCharts.segments(rows,'wind').map(x=>x.length).join(',')==='2,1,1';
    }""")
    print("Checking installed offline shell and cached reading",flush=True)
    sample.update(station="SE597",mode="primary",current={"temperature":68,"wind":0,"gust":12,"humidity":37,"direction":0,"time":s.iso(n)})
    page.reload();page.wait_for_function("document.querySelector('#temp').textContent==='68'")
    page.wait_for_function("navigator.serviceWorker.controller !== null",timeout=15000)
    assert page.evaluate("caches.has('foothill-static-v2.1.1')")
    page.unroute("**/api/weather")
    page.context.set_offline(True)
    page.reload(timeout=15000)
    page.wait_for_function("document.querySelector('#statusBadge').textContent==='Last available'")
    assert page.locator("#temp").inner_text()=="68"
    assert "last available" in page.locator("#dataNotice").inner_text().lower()
    assert page.locator("#summaryHeadline").inner_text()=="Waiting for a recent canyon reading"
    page.context.set_offline(False)
    assert not errors,errors
    b.close()
srv.shutdown()
print("Chromium QA passed: responsive 1440/390/320 layouts, current/backup/stale/unavailable/demo, trend tabs, calm wind, no maps or exceptions.")
