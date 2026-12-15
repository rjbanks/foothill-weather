"""NWS hourly point forecast, separately identified from station readings."""
import datetime as dt
import re
import threading
from urllib.parse import urlsplit
UTC=dt.timezone.utc
POINT="https://api.weather.gov/points/34.17,-118.05"
LOCK=threading.Lock()
STATE={"state":"waiting","periods":[],"issued":None,"checked":None}
def parse_time(s):
    try:
        t=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
        return t if t.tzinfo else None
    except (ValueError,TypeError,AttributeError):return None
def iso(t):return t.astimezone(UTC).isoformat().replace("+00:00","Z")
def parse(data,at):
    p=data.get("properties",{})
    issued=parse_time(p.get("updateTime") or p.get("generatedAt"))
    if not issued or issued>at+dt.timedelta(minutes=5):raise ValueError("Invalid forecast issuance")
    if not isinstance(p.get("periods"),list):raise ValueError("Invalid periods")
    out=[]
    for r in p["periods"]:
        if not isinstance(r,dict):continue
        start,end=parse_time(r.get("startTime")),parse_time(r.get("endTime"))
        temp=r.get("temperature")
        if not start or not end or end<=at or not start<end or start>at+dt.timedelta(days=2):continue
        if isinstance(temp,bool) or not isinstance(temp,(int,float)) or not -100<=temp<=160 or r.get("temperatureUnit") not in ("F","C"):continue
        if r["temperatureUnit"]=="C":temp=temp*1.8+32
        desc=r.get("shortForecast")
        if not isinstance(desc,str) or not desc.strip():continue
        prob=(r.get("probabilityOfPrecipitation") or {}).get("value")
        if isinstance(prob,bool) or not isinstance(prob,(int,float)) or not 0<=prob<=100:prob=None
        out.append({"start":iso(start),"end":iso(end),"temperature":round(temp),"description":desc[:100],"rainChance":prob})
    if not out:raise ValueError("No future forecast periods")
    return {"issued":iso(issued),"periods":sorted(out,key=lambda r:r["start"])}
def refresh(request_json):
    at=dt.datetime.now(UTC)
    try:
        p=request_json(POINT)["properties"]
        url=p["forecastHourly"]; u=urlsplit(url)
        if u.scheme!="https" or u.netloc!="api.weather.gov" or not re.fullmatch(r"/gridpoints/[A-Z]{3}/\d+,\d+/forecast/hourly",u.path) or u.query or u.fragment:
            raise ValueError("Unexpected forecast endpoint")
        data=parse(request_json(url),at)
        with LOCK:STATE.update(data,state="ok",checked=iso(at))
    except Exception:
        with LOCK:STATE.update(state="cached" if STATE["periods"] else "unavailable",checked=iso(at))
def snapshot(at):
    with LOCK:d={**STATE,"periods":list(STATE["periods"])}
    age=(at-parse_time(d["issued"])).total_seconds() if d["issued"] else float("inf")
    d["periods"]=[r for r in d["periods"] if parse_time(r["end"])>at]
    if not d["periods"] or age>12*3600:
        d["periods"]=[];d["state"]="waiting" if d["state"]=="waiting" else "unavailable"
    elif age>3*3600:d["state"]="cached"
    return d
