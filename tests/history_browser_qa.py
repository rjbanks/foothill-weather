"""Real archive snapshot QA at the static preview project root."""
import os, pathlib, http.server, threading
from functools import partial
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(http.server.SimpleHTTPRequestHandler,directory=str(root/'dist')))
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_port}'
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
  pg=b.new_page(viewport={'width':1440,'height':1000});errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(url+'/');pg.wait_for_function("document.querySelector('#refreshState').textContent.includes('Data collected')")
  assert pg.locator('#daylightJourney circle, #daylightJourney path').count()>2
  pg.locator("[data-metric='wind']").click();assert pg.locator('#windPattern svg').count()==1
  pg.locator("[data-range='168']").click();pg.locator('#fingerprint summary').click();assert pg.locator('#fingerprintPlot svg').count()==1
  pg.locator('#fingerprintPlot svg').focus();pg.keyboard.press('ArrowLeft');assert 'median' in pg.locator('#fingerprintReading').inner_text()
  pg.locator('nav a[href="history.html"]').click();pg.wait_for_function("document.querySelector('#archiveStatus').textContent.includes('Archive updated') || document.querySelector('#archiveStatus').textContent.includes('Last available')")
  assert pg.locator('#archivePlot svg').count()==1
  assert pg.locator('#rainCalendar button').count()>=28
  assert pg.locator('.almanac-card').count()==4
  pg.locator('#rainCalendar button:not([disabled])').first.click()
  assert 'hourly reports' in pg.locator('#calendarReading').inner_text() or 'No archived day' in pg.locator('#calendarReading').inner_text()
  pg.locator('#verificationDetail summary').click();assert pg.locator('#verificationPlot svg').count()==1
  pg.locator('#verificationDetail summary').click()
  for days in [90,365,30]:
   pg.locator(f"[data-days='{days}']").click();assert pg.locator('#archiveMetrics').inner_text().find(' / '+str(days))>=0
  pg.locator('#archiveStation').select_option('both');assert 'Mount Wilson' in pg.locator('#archiveLegend').inner_text()
  pg.locator('#archivePlot svg').focus();pg.keyboard.press('End');assert 'Mount Wilson' in pg.locator('#archiveReading').inner_text()
  pg.locator('.archive-detail summary').click();assert pg.locator('#normalPlot svg').count()==1
  pg.locator('#normalPlot svg').focus();pg.keyboard.press('End');assert 'Pasadena normal' in pg.locator('#normalReading').inner_text()
  pg.screenshot(path='/tmp/fw20-history.png',full_page=True)
  for width in [390,320]:
   pg.set_viewport_size({'width':width,'height':844});pg.wait_for_timeout(250);assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
  pg.screenshot(path='/tmp/fw20-history-mobile.png',full_page=True)
  pg.set_viewport_size({'width':1440,'height':1000});pg.goto(url+'/fire.html');pg.wait_for_function("document.querySelector('#fuelSource').textContent.includes('USFS FEMS')")
  pg.locator('#firePatterns summary').click();assert pg.locator('#recoveryPlot svg').count()==1;assert pg.locator('#persistencePlot svg').count()==1
  pg.locator('#firePatterns').screenshot(path='/tmp/fw20-firepatterns.png')
  pg.goto(url+'/');pg.wait_for_function("document.querySelector('#refreshState').textContent.includes('Data collected')")
  pg.locator('.daylight-card').screenshot(path='/tmp/fw20-daylight.png')
  pg.locator("[data-metric='wind']").click();pg.locator('#windPattern').screenshot(path='/tmp/fw20-wind.png')
  assert not errors,errors
  b.close()
  print('V2.0 QA passed: daylight, wind compass, fingerprint, three archive ranges, regional comparison, fire observations, mobile, pointer/keyboard.')
finally:srv.shutdown()
