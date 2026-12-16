"""NWS point forecasts. Hourly and agency day/night periods stay independent."""
import datetime as dt
import math
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
UTC=dt.timezone.utc
POINT="https://api.weather.gov/points/34.17,-118.05"
LOCK=threading.Lock()
def empty():return {"state":"waiting","periods":[],"issued":None,"checked":None}
STATE=empty()
DAILY=empty()
def parse_time(s):
    try:
        t=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
        return t if t.tzinfo else None
    except (ValueError,TypeError,AttributeError):return None
def iso(t):return t.astimezone(UTC).isoformat().replace("+00:00","Z")
def number(n,lo,hi):return isinstance(n,(int,float)) and not isinstance(n,bool) and math.isfinite(n) and lo<=n<=hi
def wind_range(s):
    # NWS human-readable speed/range in mph; reject ambiguous/unknown units.
    if not isinstance(s,str):return None,None
    if s.strip().lower()=="calm":return 0,0
    m=re.fullmatch(r"\s*(\d{1,3})(?:\s+(?:to|-)\s+(\d{1,3}))?\s+mph\s*",s,re.I)
    if not m:return None,None
    lo,hi=int(m[1]),int(m[2] or m[1])
    return (lo,hi) if 0<=lo<=hi<=200 else (None,None)
def parse(data,at,daily=False):
    p=data.get("properties",{})
    issued=parse_time(p.get("updateTime") or p.get("generatedAt"))
    if not issued or issued>at+dt.timedelta(minutes=5) or issued<at-dt.timedelta(hours=12):raise ValueError("Invalid forecast issuance")
    if not isinstance(p.get("periods"),list):raise ValueError("Invalid periods")
    out={}
    for r in p["periods"]:
        if not isinstance(r,dict):continue
        start,end=parse_time(r.get("startTime")),parse_time(r.get("endTime"))
        temp=r.get("temperature")
        if not start or not end or end<=at or not start<end or start>at+dt.timedelta(days=7):continue
        if not number(temp,-100,160) or r.get("temperatureUnit") not in ("F","C"):continue
        if r["temperatureUnit"]=="C":temp=temp*1.8+32
        if not number(temp,-100,160):continue
        desc=r.get("shortForecast")
        if not isinstance(desc,str) or not desc.strip():continue
        prob=(r.get("probabilityOfPrecipitation") or {}).get("value") if isinstance(r.get("probabilityOfPrecipitation"),dict) else None
        if not number(prob,0,100):prob=None
        lo,hi=wind_range(r.get("windSpeed"));direction=r.get("windDirection")
        if direction not in ("N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW","VRB"):direction=None
        row={"start":iso(start),"end":iso(end),"temperature":round(temp),"description":desc[:100],"rainChance":prob,"windLow":lo,"windHigh":hi,"windDirection":direction}
        if daily:
            if not isinstance(r.get("isDaytime"),bool):continue
            row["daytime"]=r["isDaytime"];row["name"]=str(r.get("name") or "")[:40]
        elif end-start!=dt.timedelta(hours=1):continue
        out[row["start"]]=row
    if not out:raise ValueError("No future forecast periods")
    return {"issued":iso(issued),"periods":sorted(out.values(),key=lambda r:r["start"])}
def endpoint(p,key,daily):
    url=p[key];u=urlsplit(url)
    pat=r"/gridpoints/[A-Z]{3}/\d+,\d+/forecast"+("" if daily else "/hourly")
    if u.scheme!="https" or u.netloc!="api.weather.gov" or not re.fullmatch(pat,u.path) or u.query or u.fragment:raise ValueError("Unexpected forecast endpoint")
    return url
def refresh(request_json):
    at=dt.datetime.now(UTC)
    def fetch(p,key,daily,state):
        try:
            data=parse(request_json(endpoint(p,key,daily)),at,daily)
            with LOCK:state.update(data,state="ok",checked=iso(dt.datetime.now(UTC)))
        except Exception:
            with LOCK:state.update(state="cached" if state["periods"] else "unavailable",checked=iso(at))
    try:p=request_json(POINT)["properties"]
    except Exception:
        with LOCK:
            for state in (STATE,DAILY):state.update(state="cached" if state["periods"] else "unavailable",checked=iso(at))
        return
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[pool.submit(fetch,p,"forecastHourly",False,STATE),pool.submit(fetch,p,"forecast",True,DAILY)]
        for f in futures:f.result()
def validated(d,at):
    age=(at-parse_time(d["issued"])).total_seconds() if d["issued"] else float("inf")
    d["periods"]=[r for r in d["periods"] if parse_time(r["end"])>at]
    if not d["periods"] or age>12*3600:
        d["periods"]=[];d["state"]="waiting" if d["state"]=="waiting" else "unavailable"
    elif age>3*3600:d["state"]="cached"
    return d
def snapshot(at):
    with LOCK:d={**STATE,"periods":list(STATE["periods"])};daily={**DAILY,"periods":list(DAILY["periods"])}
    return {**validated(d,at),"daily":validated(daily,at)}
