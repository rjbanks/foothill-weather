"""Independent public mountain and hydrology sources; never fabricate missing observations."""
import csv
import history_store
import datetime as dt
import io
import json
import math
import re
import threading
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
UTC=dt.timezone.utc
AWC="https://aviationweather.gov/api/data/metar"
HADS="https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py"
RAIN_REPORT="https://www.weather.gov/lox/LAXRRMLOS"
FIELDS=("temperature","wind","gust","humidity","direction")
RAIN_GAUGES={"SIRC1":"Sierra Madre","RWPC1":"Upper foothills"}
MOUNTAIN_ID="KMWS"
LOCK=threading.Lock()
def load_state(key):
    rows=history_store.load(key)
    return {"rows":rows,"state":"cached" if rows else "waiting","checked":None}
MOUNTAIN=load_state("noaa-kmws")
HYDRO=load_state("hads-foothills")
def utcnow(): return dt.datetime.now(UTC)
def iso(t): return t.astimezone(UTC).isoformat().replace("+00:00","Z")
def timeparse(t):
    try:
        return dt.datetime.fromisoformat(t.replace("Z","+00:00")).replace(tzinfo=UTC) if "+" not in t and not t.endswith("Z") else dt.datetime.fromisoformat(t.replace("Z","+00:00"))
    except (ValueError,TypeError,AttributeError): return None
def num(v,lo,hi):
    try:
        v=float(v) if not isinstance(v,bool) else float("nan")
        return round(v,3) if math.isfinite(v) and lo<=v<=hi else None
    except (TypeError,ValueError): return None
def payload(url,accept,timeout=12):
    req=urllib.request.Request(url,headers={"User-Agent":"FoothillWeather/1.6 local community prototype","Accept":accept})
    with urllib.request.urlopen(req,timeout=timeout) as res:
        b=res.read(2_000_001)
    if len(b)>2_000_000: raise ValueError("Response too large")
    return b.decode("utf-8-sig")
def rh(t,d):
    # Magnus approximation from same report's measured Celsius values, not a new observation.
    if t is None or d is None or d>t+0.5: return None
    return num(min(100,100*math.exp(17.625*d/(243.04+d)-17.625*t/(243.04+t))),0,100)
def metar_condition(r):
    """Only unambiguous explicit report codes; never infer sky from humidity or temperature."""
    wx=r.get("wxString")
    if isinstance(wx,str) and wx.strip():
        tokens=wx.upper().split()
        matches=[]
        for token in tokens:
            m=re.fullmatch(r"[-+]?(?:SH|FZ|MI|BC|PR)?(RA|DZ|SN|FG)",token)
            if not m:return None
            matches.append({"RA":"rain","DZ":"rain","SN":"snow","FG":"fog"}[m.group(1)])
        return matches[0] if matches and len(set(matches))==1 else None
    clouds=r.get("clouds")
    if not isinstance(clouds,list):return None
    covers=[c.get("cover") for c in clouds if isinstance(c,dict)]
    if not covers or any(c not in {"SKC","CLR","FEW","SCT","BKN","OVC","VV"} for c in covers):return None
    if "VV" in covers:return None
    if "OVC" in covers:return "overcast"
    if "BKN" in covers:return None
    if any(c in {"FEW","SCT"} for c in covers):return "partly-cloudy"
    if all(c in {"SKC","CLR"} for c in covers):return "clear"
    return None

def atmosphere(r,dew):
    # Decode the explicit METAR altimeter, visibility and ceiling groups.
    # Ignore remarks, use units from the reported code, never infer visibility.
    raw=r.get("rawOb")
    text=raw.split(" RMK")[0] if isinstance(raw,str) else ""
    alt=re.search(r"(?:^| )A(\d{4})(?: |$)",text)
    altimeter=num(int(alt[1])/100,25,35) if alt else None
    # P6SM / M1/4SM are bounds, not exact values. Preserve the bound.
    vis=re.search(r"(?:^| )([PM]?)(?:(\d+) )?(\d+)(?:/(\d+))?SM(?: |$)",text)
    vv=None;bound=None
    if vis:
        try:
            v=(int(vis[2]) if vis[2] else 0)+int(vis[3])/(int(vis[4]) if vis[4] else 1)
            vv=num(v,0,100);bound=1 if vis[1]=="P" else -1 if vis[1]=="M" else 0
        except (ValueError,ZeroDivisionError):pass
    if vv is None:bound=None
    # AWC provides parsed cloud cover, but raw exact coded AGL hundreds avoids
    # ambiguity about missing or below-station layers.
    # use lookahead to retain adjacent cloud groups
    layers=re.findall(r"(?:^| )(?:BKN|OVC|VV)(\d{3}|///)(?= |$)",text)
    ceiling=min(int(x)*100 for x in layers) if layers and all(x.isdigit() for x in layers) else None
    return {"dewpoint":round(dew*1.8+32,2) if dew is not None else None,"altimeter":altimeter,"visibility":vv,"visibilityBound":bound,"ceiling":ceiling}

def parse_metar(data,now,hours=24):
    if not isinstance(data,list): raise ValueError("No METAR array")
    out={}
    for r in data:
        if not isinstance(r,dict) or r.get("icaoId")!=MOUNTAIN_ID: continue
        t=timeparse(r.get("reportTime"))
        if t is None or t>now+dt.timedelta(minutes=2) or t<now-dt.timedelta(hours=hours):continue
        c=num(r.get("temp"),-70,60); dew=num(r.get("dewp"),-100,60)
        speed=num(r.get("wspd"),0,170); gust=num(r.get("wgst"),0,170)
        row={"time":iso(t),"temperature":round(c*1.8+32,2) if c is not None else None,
             "humidity":rh(c,dew),"wind":round(speed*1.150779448,2) if speed is not None else None,
             "gust":round(gust*1.150779448,2) if gust is not None else None,"direction":num(r.get("wdir"),0,360)}
        row["condition"]=metar_condition(r)
        row.update(atmosphere(r,dew))
        if any(row[f] is not None for f in FIELDS):out[iso(t)]=row
    return sorted(out.values(),key=lambda x:x["time"])
def fetch_mountain(now,hours=24):
    return parse_metar(json.loads(payload(AWC+"?ids=KMWS&format=json&hours="+str(hours),"application/json")),now,hours)
def parse_hads(text,now,hours=32):
    reader=csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or not {"station","utc_valid"}.issubset(reader.fieldnames):raise ValueError("Unexpected HADS CSV")
    out=[]
    for row in reader:
        sid=row.get("station");t=timeparse(row.get("utc_valid"))
        if sid not in RAIN_GAUGES or t is None or t>now+dt.timedelta(minutes=2) or t<now-dt.timedelta(hours=hours):continue
        # PPH = precipitation for preceding hour, inch. PC is cumulative and is not treated as hourly rain.
        out.append({"id":sid,"time":iso(t),"hourly":num(row.get("PPHRGZZ"),0,30),
                    "temperature":num(row.get("TAIRRZZ"),-100,160)})
    return sorted(out,key=lambda r:r["time"])
def fetch_hydro(now,hours=32):
    q=urllib.parse.urlencode({"stations":",".join(RAIN_GAUGES),"network":"CA_DCP",
        "sts":iso(now-dt.timedelta(hours=hours)),"ets":iso(now),"what":"txt","delim":"comma"})
    return parse_hads(payload(HADS+"?"+q,"text/csv",timeout=35 if hours>32 else 12),now,hours)
def rainfall(rows,sid,now,state):
    # Require a complete sequence of 24 discrete, reported hourly intervals ending at last report.
    pts={r["time"]:r["hourly"] for r in rows if r["id"]==sid and r["hourly"] is not None and timeparse(r["time"])<=now}
    stamps=sorted(pts)
    end=timeparse(stamps[-1]) if stamps else None
    if end:
        required=[iso(end-dt.timedelta(hours=i)) for i in reversed(range(24))]
        vals=[pts[k] for k in required if k in pts]
        total=round(sum(vals),2) if len(vals)==24 else None
        status=("reporting" if state=="ok" and (now-end).total_seconds()<=3*3600 else "stale") if total is not None else "unavailable"
        return {"id":sid,"name":RAIN_GAUGES[sid],"total":total,"end":iso(end),"count":len(vals),"status":status,"hours":[{"time":k,"precipitation":pts.get(k)} for k in required]}
    return {"id":sid,"name":RAIN_GAUGES[sid],"total":None,"end":None,"count":0,"hours":[],"status":"waiting" if state=="waiting" else "unavailable"}
def refresh(mountain_hours=24,hydro_hours=32):
    now=utcnow()
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[(MOUNTAIN,"noaa-kmws",None,pool.submit(fetch_mountain,now,mountain_hours)),(HYDRO,"hads-foothills","id",pool.submit(fetch_hydro,now,hydro_hours))]
        for target,key,group,f in futures:
            try:
                rows=f.result()
                with LOCK:
                    target.update(rows=history_store.merge(target["rows"],rows,now,group,days=max(7,hydro_hours/24) if group else 7),state="ok" if rows else "cached" if target["rows"] else "unavailable",checked=iso(utcnow()))
                    history_store.save(key,target["rows"])
            except Exception:
                with LOCK:target.update(state="cached" if target["rows"] else "error",checked=iso(utcnow()))
def snapshot(now):
    with LOCK:
        mountain={**MOUNTAIN,"rows":list(MOUNTAIN["rows"])}; hydro={**HYDRO,"rows":list(HYDRO["rows"])}
    rows=[r for r in mountain["rows"] if now-dt.timedelta(days=7)<=timeparse(r["time"])<=now]
    last=next((r for r in reversed(rows) if r["temperature"] is not None),None)
    mode=("primary" if mountain["state"]=="ok" and (now-timeparse(last["time"])).total_seconds()<=2*3600 else "stale") if last else "waiting" if mountain["state"]=="waiting" else "unavailable"
    hill_rows=[{"time":r["time"],"temperature":r["temperature"],"wind":None,"gust":None,"humidity":None,"direction":None} for r in hydro["rows"] if r["id"]=="RWPC1" and r["temperature"] is not None and now-dt.timedelta(days=7)<=timeparse(r["time"])<=now]
    hill_last=hill_rows[-1] if hill_rows else None
    hill_mode=("primary" if hydro["state"]=="ok" and (now-timeparse(hill_last["time"])).total_seconds()<=3*3600 else "stale") if hill_last else "waiting" if hydro["state"]=="waiting" else "unavailable"
    return {"mountain":{"station":MOUNTAIN_ID,"provider":"NOAA Aviation Weather Center","current":last,"history":rows,"mode":mode,"checked":mountain["checked"],"as_of":iso(now)},
            "hill":{"station":"RWPC1","provider":"NOAA HADS via Iowa Environmental Mesonet","current":hill_last,"history":hill_rows,"mode":hill_mode,"as_of":iso(now),"checked":hydro["checked"]},
            "rain":{"gauges":[rainfall(hydro["rows"],"SIRC1",now,hydro["state"])],"checked":hydro["checked"]}}
