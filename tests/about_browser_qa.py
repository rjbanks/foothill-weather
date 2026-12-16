"""Check public About navigation and content at phone and desktop widths."""
import os,pathlib,sys,threading
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import server as s
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
srv=ThreadingHTTPServer(("127.0.0.1",0),s.Handler)
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{srv.server_port}"
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),args=["--no-sandbox"])
  pg=b.new_page(viewport={"width":1440,"height":1000})
  errors=[];pg.on("pageerror",lambda e:errors.append(str(e)))
  for path in ["/","/history.html","/fire.html"]:
   pg.goto(url+path)
   pg.locator('nav a[href="about.html"]').click()
   assert pg.locator("h1").inner_text()=="About Fire Modeling"
   assert pg.locator('nav a[aria-current="page"]').inner_text()=="About"
   assert pg.locator(".about-limits").is_visible()
   assert "not a fire detector or early-warning system" in pg.locator(".about-limits").inner_text()
   assert pg.locator(".about-fuels article").count()==4
  pg.locator(".about-details summary").click()
  assert pg.locator(".about-details dd").count()==5
  pg.locator(".about-details summary").click()
  pg.screenshot(path="/tmp/fw211-about.png",full_page=True)
  for width in [768,390,320]:
   pg.set_viewport_size({"width":width,"height":844})
   assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
   assert pg.locator('nav a[href="about.html"]').is_visible()
  pg.locator(".about-details summary").click()
  assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
  pg.locator(".about-details summary").click()
  pg.screenshot(path="/tmp/fw211-about-mobile.png",full_page=True)
  assert not errors,errors
  b.close()
  print("About QA passed: all navigation, limitations, details, responsive 1440/768/390/320.")
finally:srv.shutdown()
