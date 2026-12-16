"""Verify the static build from a GitHub Pages-style project subpath."""
import pathlib, threading, os, http.server
from functools import partial
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self,path):
        if path.startswith('/foothill-weather/'):
            path='/dist/'+path[len('/foothill-weather/'):]
        return super().translate_path(path)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(ROOT)))
threading.Thread(target=srv.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        page=b.new_page(viewport={'width':1280,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{srv.server_port}/foothill-weather/')
        page.wait_for_function("document.querySelector('#refreshState').textContent.includes('Data collected')")
        assert "SCE" not in page.locator('#stationText').inner_text()
        assert page.locator('#stationName').inner_text() in ("Alta Vista","North Lima Street")
        page.locator('#chartLocation').select_option("mountain")
        page.locator("[data-range='168']").click()
        assert page.locator('#historyTitle').inner_text()=="The Last 7 Days"
        assert page.locator('#readingsBody tr').count()>100
        assert page.locator('#rhythm').is_visible()
        assert page.locator('#rhythmGrid .rhythm-plot').count()==1
        assert page.locator('#rhythmGrid .reported').count()>70
        page.locator('#rhythmGrid svg').focus();page.keyboard.press('Home')
        assert 'Mount Wilson' in page.locator('#rhythmReading').inner_text()
        page.locator('#chartLocation').select_option("both")
        assert page.locator('#rhythmGrid .rhythm-plot').count()==2
        page.locator('#chartLocation').select_option("mountain")
        page.locator("[data-range='24']").click()
        assert page.locator('#rhythm').is_hidden()
        page.locator('#fireNav').click()
        page.wait_for_function("document.querySelector('#fuelSource').textContent.includes('USFS FEMS')")
        assert page.locator('#fuelCards .fuel-card').count()==4
        assert page.locator('#fuelTrend svg').count()==1
        assert page.locator('#fuelTrend svg').get_attribute('tabindex')=='0'
        assert '%' in page.locator('#roseScale').inner_text()
        for sid,name in [('CEKC1','Clear Creek'),('CHOC1','Chilao')]:
            page.locator('#station').select_option(sid);assert name in page.locator('#fuelSource').inner_text()
        assert page.locator('#sampleSite option').count()==4
        assert page.locator('#sampleSite').input_value()=='Glendora Ridge · Chamise'
        assert page.locator('#seasonChart circle').count()>1
        assert 'Latest sample:' in page.locator('#seasonNote').inner_text()
        page.locator('#sampleSite').select_option(label='La Tuna Canyon · Black sage')
        assert page.locator('#seasonChart circle').count()>1
        assert 'Latest sample:' in page.locator('#seasonNote').inner_text()
        page.locator('#officialIndices summary').click();assert page.locator('#indexValues .index-item').count()==5
        page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(250);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors
        print('Static review QA passed: subpath navigation, real model data for all stations, forecast chart, daily indices, mobile layout.')
        b.close()
finally:srv.shutdown()
