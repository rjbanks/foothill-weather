"""Foothill Weather: local, read-only observations for two designated stations."""
import argparse
import datetime as dt
import json
import math
import os
import pathlib
import re
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
import supplemental
import forecast
import history_store
import fire_weather
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
STATIONS = {"SE597": "Alta Vista", "SE605": "North Lima Street"}
PRIMARY, BACKUP = STATIONS
FIELDS = {"temperature": "air_temp", "humidity": "relative_humidity", "wind": "wind_speed",
          "gust": "wind_gust", "direction": "wind_direction"}
FRESH_SECONDS = 45 * 60
HISTORY_SECONDS = 24 * 3600
DEFAULT = json.loads((ROOT / "config.example.json").read_text())
CONFIG = {**DEFAULT, **(json.loads((ROOT / "config.json").read_text()) if (ROOT / "config.json").exists() else {})}
TOKEN = os.environ.get("SYNOPTIC_TOKEN", CONFIG.get("synoptic_token", "")).strip()
INTERVAL = max(300, int(CONFIG["refresh_seconds"]))
PROVIDER = "Synoptic Data" if TOKEN else "National Weather Service"
UTC = dt.timezone.utc

def utcnow():
    return dt.datetime.now(UTC)

def iso(t):
    return t.astimezone(UTC).isoformat().replace("+00:00", "Z")

def parse_time(value):
    try:
        t = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        return t if t.tzinfo else None
    except (TypeError, ValueError, AttributeError):
        return None

def number(v):
    if isinstance(v, bool) or v is None:
        return None
    try:
        v = float(v)
        return v if math.isfinite(v) else None
    except (ValueError, TypeError):
        return None

def convert(field, value, unit):
    """Strict units and range checks. Unknown unit/value stays absent."""
    v = number(value)
    if v is None:
        return None
    u = str(unit).lower().replace("wmoUnit:".lower(), "").replace("unit:", "").strip()
    if field in ("temperature", "dewpoint"):
        if u in ("degc", "c", "celsius", "°c"): v = v * 9/5 + 32
        elif u in ("degf", "f", "fahrenheit", "°f"): pass
        elif u in ("k", "kelvin"): v = (v - 273.15) * 9/5 + 32
        else: return None
        if not -100 <= v <= 160: return None
    elif field in ("wind", "gust"):
        if u in ("km_h-1", "km/h", "kph", "kilometers/hour"): v /= 1.609344
        elif u in ("m_s-1", "m/s", "mps", "meters/second"): v *= 2.2369362921
        elif u in ("kt", "kts", "knots"): v *= 1.150779448
        elif u not in ("mph", "mi/h", "miles/hour", "mi_h-1"): return None
        if not 0 <= v <= 200: return None
    elif field == "humidity":
        if u not in ("percent", "%", "pct"): return None
        if not 0 <= v <= 100: return None
    elif field == "direction":
        if u not in ("degree_(angle)", "degrees", "degree", "deg", "°"): return None
        if not 0 <= v <= 360: return None
        v %= 360
    return round(v, 2)

def request_json(url, accept="application/json"):
    ua = "FoothillWeather/1.6 local community weather" 
    if CONFIG.get("nws_contact"): ua += " (" + CONFIG["nws_contact"] + ")"
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": accept})
    with urllib.request.urlopen(req, timeout=15) as res:
        content = res.read(8_000_001)
    if len(content) > 8_000_000: raise ValueError("Response too large")
    parsed = json.loads(content)
    if not isinstance(parsed, dict): raise ValueError("Not an object")
    return parsed

def normalize(rows, at, hours=24):
    """One row per observation time; no fill from another time or station."""
    out = {}
    for row in rows:
        t = parse_time(row.get("time"))
        if not t or t > at + dt.timedelta(minutes=2) or t < at - dt.timedelta(hours=hours):
            continue
        if any(row.get(k) is not None for k in FIELDS):
            out[iso(t)] = {**{k: row.get(k) for k in FIELDS}, "time": iso(t)}
    return sorted(out.values(), key=lambda x: x["time"])

def parse_synoptic(payload, at, hours=24):
    if payload.get("SUMMARY", {}).get("RESPONSE_CODE") != 1:
        raise ValueError("Provider did not return observations")
    stations = {}
    units = payload.get("UNITS", {})
    for st in payload.get("STATION", []):
        sid = str(st.get("STID", "")).upper()
        if sid not in STATIONS: continue
        # Restricted data must not be displayed by this community prototype.
        if st.get("RESTRICTED") in (True, "true", "True", 1):
            continue
        obs = st.get("OBSERVATIONS", {})
        arrays = {}
        for field, key in FIELDS.items():
            # One deterministic sensor per variable; prefer the non-derived set 1.
            choices = sorted((k for k,v in obs.items() if re.fullmatch(re.escape(key)+r"_set_\d+(?:d)?",k) and isinstance(v,list)), key=lambda k:(k.endswith("d"), int(re.search(r"_set_(\d+)", k)[1])))
            if choices: arrays[field] = obs[choices[0]]
        rows = []
        for i, stamp in enumerate(obs.get("date_time", [])):
            row = {"time":stamp}
            for field,key in FIELDS.items():
                values = arrays.get(field, [])
                row[field] = convert(field, values[i] if i < len(values) else None, units.get(key))
            rows.append(row)
        stations[sid] = normalize(rows, at, hours)
    return stations

def parse_nws(payload, sid, at, hours=24):
    fields = {"temperature":"temperature","humidity":"relativeHumidity","wind":"windSpeed","gust":"windGust","direction":"windDirection"}
    if not isinstance(payload.get("features"), list): raise ValueError("No observations response")
    rows = []
    for f in payload["features"]:
        p = f.get("properties", {})
        station = str(p.get("station", "")).rstrip("/").split("/")[-1].upper()
        if station != sid: continue
        row = {"time": p.get("timestamp")}
        for field,key in fields.items():
            q = p.get(key) or {}
            row[field] = convert(field, q.get("value"), q.get("unitCode")) if isinstance(q,dict) else None
        rows.append(row)
    return normalize(rows, at, hours)

def fetch_nws(sid, at, hours=24):
    endpoint = "/stations/" + sid + "/observations"
    url = "https://api.weather.gov" + endpoint + "?" + urllib.parse.urlencode({"start":iso(at-dt.timedelta(hours=hours)), "end":iso(at), "limit":500})
    rows=[];seen=set()
    # Follow only the official same-station NWS pagination URLs, never arbitrary links.
    for _ in range(10):
        if url in seen:break
        seen.add(url)
        try:data=request_json(url, "application/geo+json")
        except Exception:
            if rows:break
            raise
        rows.extend(parse_nws(data,sid,at,hours))
        nxt=data.get("pagination",{}).get("next")
        if not isinstance(nxt,str):break
        u=urllib.parse.urlsplit(nxt)
        if u.scheme!="https" or u.netloc!="api.weather.gov" or u.path!=endpoint or u.fragment:break
        url=nxt
    return normalize(rows,at,hours)

def fetch_synoptic(at,hours=24):
    q = {"stid":",".join(STATIONS),"recent":hours*60,"token":TOKEN,
         "vars":",".join(FIELDS.values()),"units":"english,speed|mph","qc":"on","qc_checks":"sl_range_check","qc_remove_data":"on","obtimezone":"utc"}
    return parse_synoptic(request_json("https://api.synopticdata.com/v2/stations/timeseries?"+urllib.parse.urlencode(q)), at,hours)

def choose(stations, at):
    """Fallback is the whole station, only when primary has no fresh usable report."""
    def latest(s):
        return next((r for r in reversed(s["rows"]) if r.get("temperature") is not None), None)
    def fresh(s, r):
        t = parse_time(r.get("time")) if r else None
        return s["state"] == "ok" and t and (at-t).total_seconds() <= FRESH_SECONDS
    p, b = (stations[x] for x in STATIONS)
    for sid, s in zip(STATIONS,(p,b)):
        r = latest(s)
        if fresh(s,r): return (sid,"primary" if sid==PRIMARY else "backup",r)
    for sid,s in zip(STATIONS,(p,b)):
        r=latest(s)
        if r: return (sid,"stale",r)
    return (None,"unavailable" if all(s["state"]!="waiting" for s in (p,b)) else "waiting",None)

LOCK = threading.Lock()
def archive_key(sid):return ("synoptic-" if TOKEN else "nws-")+sid
def load_state(sid):
    rows=history_store.merge([],history_store.load(archive_key(sid)),utcnow())
    return {"rows":rows,"state":"cached" if rows else "waiting","checked":None}
STATES = {s:load_state(s) for s in STATIONS}

def refresh(history_hours=24):
    at = utcnow()
    results = {}
    if TOKEN:
        try:
            found = fetch_synoptic(at,history_hours)
            results = {sid:("ok",found.get(sid,[])) for sid in STATIONS}
        except Exception:
            results = {sid:("error",None) for sid in STATIONS}
    else:
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending = {sid:pool.submit(fetch_nws,sid,at,history_hours) for sid in STATIONS}
            for sid,f in pending.items():
                try: results[sid]=("ok", f.result())
                except Exception: results[sid]=("error",None)
    with LOCK:
        for sid,(state,rows) in results.items():
            old = STATES[sid]
            STATES[sid] = {"state":state, "checked":iso(utcnow()), "rows":history_store.merge(old["rows"],rows or [],at)}
            history_store.save(archive_key(sid),STATES[sid]["rows"])
            if (not rows) and STATES[sid]["rows"]: STATES[sid]["state"]="cached"

def collector():
    while True:
        try: refresh()
        except Exception: pass
        time.sleep(INTERVAL)

def extra_collector():
    while True:
        supplemental.refresh()
        time.sleep(INTERVAL)

def forecast_collector():
    while True:
        forecast.refresh(request_json)
        time.sleep(1800)

def fire_collector():
    while True:
        try:fire_weather.refresh_raws()
        except Exception:pass
        time.sleep(INTERVAL)
def fire_alert_collector():
    while True:
        try:fire_weather.refresh_alerts(request_json)
        except Exception:pass
        time.sleep(INTERVAL)
def fire_rain_collector():
    while True:
        try:fire_weather.refresh_rain30()
        except Exception:pass
        time.sleep(6*3600)
def fire_forecast_collector():
    while True:
        try:
            fire_weather.refresh_forecasts(request_json)
            fire_weather.refresh_fems(CONFIG)
            fire_weather.refresh_bulletin(request_json)
        except Exception:pass
        try:fire_weather.refresh_fields()
        except Exception:pass
        time.sleep(1800)

def snapshot(at=None):
    at = at or utcnow()
    with LOCK:
        data = {sid:{**v,"rows":history_store.merge([],v["rows"],at)} for sid,v in STATES.items()}
    sid, mode, current = choose(data,at)
    return {"as_of":iso(at),"provider":PROVIDER,"station":sid,"mode":mode,"current":current,
            "history":data[sid]["rows"] if sid else [],"configured_synoptic":bool(TOKEN),
            **supplemental.snapshot(at), "forecast":forecast.snapshot(at),
            "stations":[{"id":s,"name":STATIONS[s],"state":data[s]["state"],"checked":data[s]["checked"],
                         "reported":next((r["time"] for r in reversed(data[s]["rows"]) if r["temperature"] is not None),None)} for s in STATIONS]}

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):
        super().__init__(*a,directory=str(PUBLIC),**kw)
    def guess_type(self,path):
        return "application/manifest+json" if str(path).endswith(".webmanifest") else super().guess_type(path)
    def end_headers(self):
        if self.path=="/sw.js":self.send_header("Cache-Control","no-cache")
        super().end_headers()
    def do_GET(self):
        if urllib.parse.urlsplit(self.path).path == "/api/fire-weather":
            body=json.dumps({**fire_weather.snapshot(utcnow()),"weather":snapshot()},allow_nan=False).encode()
            self.send_response(200)
            self.send_header("Content-Type","application/json; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif urllib.parse.urlsplit(self.path).path == "/api/history":
            import historical
            # Local history is limited to actually available local station reports.
            at=utcnow()
            body=json.dumps(historical.from_live(at,snapshot(at)),allow_nan=False).encode()
            self.send_response(200)
            self.send_header("Content-Type","application/json; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif urllib.parse.urlsplit(self.path).path == "/api/weather":
            body=json.dumps(snapshot(),allow_nan=False).encode()
            self.send_response(200)
            self.send_header("Content-Type","application/json; charset=utf-8")
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif urllib.parse.urlsplit(self.path).path in ("/","/index.html","/fire.html","/history.html","/about.html","/about.css","/history.js","/history.css","/visuals.js","/week.js","/fire.css","/fire.js","/deployment.js","/fire-model-sample.json","/style.css","/app.js","/charts.js","/solar.js","/forecast-ui.js","/manifest.webmanifest","/sw.js","/icon-192.png","/icon-512.png","/art/season-spring.webp","/art/season-autumn.webp","/art/season-winter.webp","/art/partly-cloudy.webp","/art/overcast.webp","/art/rain.webp","/art/fog.webp","/art/night.webp","/art/snow.webp","/vendor/d3.v7.min.js","/vendor/D3-LICENSE.txt","/canyon-mark.png","/canyon-landscape.webp","/weather-icons.svg","/fonts/Inter-Regular.ttf","/fonts/Inter-Bold.ttf","/fonts/Inter-OFL.txt"):
            super().do_GET()
        else:
            self.send_error(404)
    def log_message(self,fmt,*args): pass

def main():
    p=argparse.ArgumentParser(description="Foothill Weather (localhost only)")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--no-browser", action="store_true")
    args=p.parse_args()
    srv=ThreadingHTTPServer(("127.0.0.1",args.port),Handler)
    threading.Thread(target=collector,daemon=True).start()
    threading.Thread(target=extra_collector,daemon=True).start()
    threading.Thread(target=forecast_collector,daemon=True).start()
    threading.Thread(target=fire_collector,daemon=True).start()
    threading.Thread(target=fire_alert_collector,daemon=True).start()
    threading.Thread(target=fire_forecast_collector,daemon=True).start()
    threading.Thread(target=fire_rain_collector,daemon=True).start()
    url=f"http://127.0.0.1:{srv.server_port}"
    print(f"Foothill Weather: {url}\nProvider: {PROVIDER}. Ctrl+C to stop.",flush=True)
    if not args.no_browser: threading.Timer(.5,webbrowser.open,args=[url]).start()
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
    finally: srv.server_close()

if __name__=="__main__": main()
