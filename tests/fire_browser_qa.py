import os,pathlib,sys,threading,datetime as dt
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import server as s
# Explicitly isolate the no-upstream-data fixture from a local observation cache.
s.fire_weather.RAWS.update(rows=[],state="waiting",checked=None)
s.fire_weather.FEMS.update(stations={},state="waiting",checked=None)
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
srv=ThreadingHTTPServer(("127.0.0.1",0),s.Handler);threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{srv.server_port}"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),args=["--no-sandbox","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1440,"height":1000},device_scale_factor=1)
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(url+"/fire.html?sample=1")
    page.wait_for_function("document.querySelector('#fuelSource').textContent.includes('NFDRS4 engine') && document.querySelectorAll('#fuelCards strong')[0]?.textContent!=='—'")
    page.evaluate("document.fonts.ready")
    assert page.locator("#sampleBanner").is_visible()
    assert page.locator("#timeline svg").count()==1
    assert page.locator("#windRose svg").count()==1
    assert page.locator("#fuelCards .fuel-card").count()==4
    assert page.locator("#seasonChart circle").count()==12
    assert page.locator("input[type=range],input[type=number],iframe,#map").count()==0
    page.screenshot(path="/tmp/fire-desktop.png",full_page=True)
    page.locator("#station").select_option("CHOC1")
    assert page.locator("#roseTitle").inner_text()=="Chilao"
    page.locator("#compare").select_option("LOCAL")
    assert page.locator("#compareTitle").inner_text()=="Alta Vista"
    page.locator("[data-range='168']").click()
    assert page.locator("[data-range='168']").get_attribute("aria-pressed")=="true"
    page.locator("#timeline").focus();page.keyboard.press("Home")
    assert "PT" in page.locator("#chartReading").inner_text()
    page.locator("#station").select_option("HNGC1")
    page.locator("#compare").select_option("KMWS")
    page.locator("[data-range='48']").click()
    for width in (1024,820,768,390,320):
        page.set_viewport_size({"width":width,"height":844});page.wait_for_timeout(260)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        if width==390: page.screenshot(path="/tmp/fire-mobile.png",full_page=True)
    assert not errors,errors
    page.locator("#weatherNav").click()
    page.wait_for_function("document.querySelector('#statusBadge').textContent==='Sample'")
    page.locator("#fireNav").click()
    page.wait_for_function("document.querySelector('#sampleBanner').hidden===false")
    # No upstream data is available in this test server. Never show sample values in live mode.
    page.goto(url+"/fire.html")
    page.wait_for_function("document.querySelector('#metricFuelTime').textContent==='Not reported'")
    assert page.locator("#sampleBanner").is_hidden()
    assert page.locator("#metricFuel").inner_text()=="—"
    assert "NFDRS4 engine" not in page.locator("#fuelSource").inner_text()
    assert "unavailable" in page.locator("#alertText").inner_text().lower() or "checking" in page.locator("#alertText").inner_text().lower()
    assert page.request.get(url+"/config.json").status==404
    assert page.request.get(url+"/engine/run_nfdrs.cpp").status==404
    assert not errors,errors
    print("Fire page QA passed: desktop, tablet, phone, navigation, sample isolation, missing data, read-only controls, keyboard timeline, privacy.",flush=True)
    b.close()
srv.shutdown()
