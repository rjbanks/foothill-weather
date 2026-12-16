"""Read-only fire-weather reporting. No warning decisions and no public modeling inputs."""
import base64,csv,datetime as dt,io,json,math,os,pathlib,re,threading,urllib.request,urllib.parse
from concurrent.futures import ThreadPoolExecutor
import supplemental,history_store,forecast,fems_public,fems_field
UTC=dt.timezone.utc
ROOT=pathlib.Path(__file__).resolve().parent
STATIONS={
 "HNGC1":{"name":"Henninger Flats","point":"34.195,-118.093333","elevation":2800},
 "CEKC1":{"name":"Clear Creek","point":"34.271111,-118.1525","elevation":3832},
 "CHOC1":{"name":"Chilao","point":"34.333333,-118.033611","elevation":5295}}
POINTS={"Canyon":"34.17,-118.05",**{v["name"]:v["point"] for v in STATIONS.values()},"Mount Wilson":"34.225,-118.057"}
LOCK=threading.Lock()
def now():return dt.datetime.now(UTC)
def iso(t):return t.astimezone(UTC).isoformat().replace("+00:00","Z")
def stamp(t):
    try:
        v=dt.datetime.fromisoformat(t.replace("Z","+00:00"))
        return v.astimezone(UTC) if v.tzinfo else None
    except (ValueError,AttributeError,TypeError):return None
def num(v,a,b):
    try:
        if isinstance(v,bool):return None
        v=float(v)
        return round(v,2) if math.isfinite(v) and a<=v<=b else None
    except (ValueError,TypeError):return None
def parse_raws(text,at):
    reader=csv.DictReader(io.StringIO(text))
    required={"station","utc_valid","TAIRGZZ","XRIRGZZ","USIRGZZ"}
    if not required.issubset(reader.fieldnames or []):raise ValueError("Unexpected RAWS data columns")
    result={}
    for r in reader:
        sid=r.get("station");t=supplemental.timeparse(r.get("utc_valid"))
        if sid not in STATIONS or not t or not at-dt.timedelta(days=7)<=t<=at:continue
        # HADS SHEF English units: MM wood moisture percent, UP peak wind mph, XR humidity.
        fields={"temperature":("TAIRGZZ",-100,160),"humidity":("XRIRGZZ",0,100),
                "wind":("USIRGZZ",0,200),"gust":("UPHRGZZ",0,200),"direction":("UDIRGZZ",0,360),
                "fuel":("MMIRGZZ",0,300),"rain":("PPHRGZZ",0,30)}
        item={k:num(r.get(col),lo,hi) for k,(col,lo,hi) in fields.items()}
        if not any(item[k] is not None for k in ("temperature","humidity","wind","fuel")):continue
        result[(sid,iso(t))]={"id":sid,"time":iso(t),**item}
    return sorted(result.values(),key=lambda r:r["time"])
def fetch_raws(at):
    q=urllib.parse.urlencode({"stations":",".join(STATIONS),"network":"CA_DCP","sts":iso(at-dt.timedelta(days=7)),"ets":iso(at),"what":"txt","delim":"comma"})
    return parse_raws(supplemental.payload(supplemental.HADS+"?"+q,"text/csv"),at)
RAWS={"rows":history_store.load("raws-fire"),"state":"waiting","checked":None}
ALERTS={"state":"waiting","checked":None,"alerts":[],"checkedPoints":[]}
FORECASTS={}
FEMS={"state":"waiting","rows":[],"stations":{},"checked":None}
def refresh_raws():
    at=now()
    try:
        rows=fetch_raws(at)
        with LOCK:
            merged=history_store.merge(RAWS["rows"],rows,at,"id")
            RAWS.update(rows=merged,state="ok" if rows else "unavailable",checked=iso(at))
        history_store.save("raws-fire",merged)
    except Exception:
        with LOCK:RAWS.update(state="unavailable",checked=iso(at))
def parse_alerts(payload,at):
    if not isinstance(payload.get("features"),list):raise ValueError("Invalid alert response")
    out=[]
    for f in payload["features"]:
        p=f.get("properties",{});event=p.get("event")
        if event not in ("Red Flag Warning","Fire Weather Watch","Extreme Fire Danger","Fire Warning"):continue
        if p.get("status")!="Actual" or p.get("messageType")=="Cancel":continue
        end=stamp(p.get("expires"));start=stamp(p.get("effective"))
        if not end or end<=at or not start:continue
        ident=p.get("id") or f.get("id")
        if not isinstance(ident,str):continue
        out.append({"id":ident,"event":event,"headline":str(p.get("headline") or event),"areas":str(p.get("areaDesc") or ""),
              "effective":iso(start),"expires":iso(end),"description":str(p.get("description") or ""),"instruction":str(p.get("instruction") or ""),
              "sender":str(p.get("senderName") or "National Weather Service")})
    return out
def refresh_alerts(request):
    at=now();checked=[];found={}
    def task(name,coords):
        return parse_alerts(request("https://api.weather.gov/alerts/active?"+urllib.parse.urlencode({"point":coords})),at)
    with ThreadPoolExecutor(max_workers=5) as pool:
        pending={n:pool.submit(task,n,p) for n,p in POINTS.items()}
        for n,f in pending.items():
            try:
                alerts=f.result();checked.append(n)
                for a in alerts:
                    found.setdefault(a["id"],{**a,"points":[]})["points"].append(n)
            except Exception:pass
    with LOCK:ALERTS.update(state="ok" if len(checked)==len(POINTS) else "partial" if checked else "unavailable",
                            checked=iso(at),alerts=list(found.values()),checkedPoints=checked)
def forecast_point(request,coords,at):
    p=request("https://api.weather.gov/points/"+coords)["properties"]
    url=p["forecastHourly"];u=urllib.parse.urlsplit(url)
    if u.scheme!="https" or u.netloc!="api.weather.gov" or not re.fullmatch(r"/gridpoints/[A-Z]{3}/\d+,\d+/forecast/hourly",u.path) or u.query or u.fragment:raise ValueError("Unexpected forecast URL")
    data=request(url);base=forecast.parse(data,at)
    d={r["start"]:r for r in base["periods"]}
    for row in data["properties"]["periods"]:
        t=stamp(row.get("startTime"));r=d.get(iso(t)) if t else None
        if not r:continue
        rh=row.get("relativeHumidity") or {};r["humidity"]=num(rh.get("value"),0,100) if isinstance(rh,dict) and rh.get("unitCode") in ("wmoUnit:percent","unit:percent") else None
        wind=row.get("windSpeed");m=re.fullmatch(r"(\d+) mph",wind or "") if isinstance(wind,str) else None
        r["wind"]=num(m[1],0,200) if m else None # textual ranges are not converted to a point estimate
        span=re.fullmatch(r"(\d+) to (\d+) mph",wind or "") if isinstance(wind,str) else None
        lo,hi=(num(span[1],0,200),num(span[2],0,200)) if span else (r["wind"],r["wind"])
        r["windLow"],r["windHigh"]=(lo,hi) if lo is not None and hi is not None and lo<=hi else (None,None)
        r["windText"]=wind if isinstance(wind,str) else None
    return {**base,"state":"ok","checked":iso(at)}
def refresh_forecasts(request):
    at=now();points={sid:s["point"] for sid,s in STATIONS.items()}
    with ThreadPoolExecutor(max_workers=3) as pool:
        pending={sid:pool.submit(forecast_point,request,coords,at) for sid,coords in points.items()}
        for sid,f in pending.items():
            try:d=f.result()
            except Exception:
                with LOCK:d={**FORECASTS.get(sid,{"periods":[],"issued":None}),"state":"unavailable","checked":iso(at)}
            with LOCK:FORECASTS[sid]=d
# The 2026 FEMS Read-Only API guide requires API/Admin role and Basic authorization.
FEMS_URL="https://fems.fs2c.usda.gov/api/ext-climatology/graphql"
FEMS_FIELDS={"one_hr_tl_fuel_moisture":"mc1","ten_hr_tl_fuel_moisture":"mc10","hun_hr_tl_fuel_moisture":"mc100","thou_hr_tl_fuel_moisture":"mc1000",
             "woody_lfi_fuel_moisture":"wood","herbaceous_lfi_fuel_moisture":"herb","energy_release_component":"erc","burning_index":"bi","spread_component":"sc","ignition_component":"ic"}
def parse_fems(body,station_id,model,kind,at):
    if body.get("errors"):raise ValueError("FEMS query failed")
    rows=body["data"]["nfdrsObs"]["data"];out=[]
    for r in rows:
        if str(r.get("station_id"))!=station_id or r.get("fuel_model")!=model or r.get("nfdr_type")!=kind:continue
        # UTC query requested; only accept explicitly time-zoned stamps.
        t=stamp(r.get("observation_time"))
        if not t or not at-dt.timedelta(days=7)<=t<=at:continue
        values={short:num(r.get(key),0,100000 if short in ("erc","bi","sc","ic") else 300) for key,short in FEMS_FIELDS.items()}
        if any(v is not None for v in values.values()):
            out.append({"time":iso(t),**values,"quality":str(r.get("quality_code") or "not supplied")})
    return sorted({r["time"]:r for r in out}.values(),key=lambda r:r["time"])
def refresh_fems(config=None,backfill=False):
    at=now()
    try:
        data=fems_public.fetch(at,backfill=backfill)
        if data["state"]!="ok":raise ValueError("No FEMS records")
        with LOCK:FEMS.clear();FEMS.update(data)
    except Exception:
        with LOCK:FEMS.update(state="cached" if FEMS.get("stations") else "unavailable",checked=iso(at))
PUBLIC_FIELDS={"state":"waiting","rows":[],"checked":None}
def refresh_fields():
    at=now()
    try:
        rows=fems_field.fetch(at)
        with LOCK:PUBLIC_FIELDS.update(rows=rows,state="ok" if rows else "empty",checked=iso(at))
    except Exception:
        with LOCK:PUBLIC_FIELDS.update(state="cached" if PUBLIC_FIELDS["rows"] else "unavailable",checked=iso(at))
def public_fields():
    with LOCK:return {**PUBLIC_FIELDS,"rows":list(PUBLIC_FIELDS["rows"])}
def field_samples(at):
    # Admin-only transcription/import of actual dated official field sample reports.
    path=ROOT/"data"/"official-live-fuel.json"
    try:
        data=json.loads(path.read_text());out=[]
        for r in data:
            t=stamp(r.get("time"));v=num(r.get("moisture"),0,300);source=r.get("source","")
            if not t or t>at or v is None or not r.get("site") or not r.get("species") or not isinstance(source,str):continue
            u=urllib.parse.urlsplit(source)
            if u.scheme!="https" or u.hostname not in ("fire.lacounty.gov","www.fire.lacounty.gov","fems.fs2c.usda.gov"):continue
            out.append({"time":iso(t),"moisture":v,"site":str(r["site"]),"species":str(r["species"]),"source":source})
        return sorted(out,key=lambda r:r["time"])[-2000:]
    except (OSError,ValueError,TypeError,KeyError,AttributeError):return []
def snapshot(at,include_private_field_samples=True):
    with LOCK:
        raws={**RAWS,"rows":list(RAWS["rows"])};alerts={**ALERTS,"alerts":list(ALERTS["alerts"])}
        forecasts={k:{**v} for k,v in FORECASTS.items()};fems={**FEMS,"stations":{k:{**v} for k,v in FEMS.get("stations",{}).items()}};rain30=dict(RAIN30);bulletin=dict(BULLETIN)
    stations={}
    for sid,meta in STATIONS.items():
        rows=[r for r in raws["rows"] if r["id"]==sid and stamp(r["time"]) and at-dt.timedelta(days=7)<=stamp(r["time"])<=at]
        current=rows[-1] if rows else None
        state="reporting" if current and raws["state"]=="ok" and at-stamp(current["time"])<=dt.timedelta(hours=2) else "stale" if current else "unavailable"
        stations[sid]={**meta,"current":current,"history":rows,"state":state}
    alerts["alerts"]=[r for r in alerts["alerts"] if stamp(r["expires"]) and stamp(r["expires"])>at]
    if not alerts["checked"] or at-stamp(alerts["checked"])>dt.timedelta(minutes=15):alerts["state"]="unavailable"
    for sid,d in forecasts.items():
        if not d.get("issued") or at-stamp(d["issued"])>dt.timedelta(hours=12):d.update(state="unavailable",periods=[])
        else:
            d["periods"]=[r for r in d["periods"] if stamp(r["end"])>at]
            if at-stamp(d["issued"])>dt.timedelta(hours=3):d["state"]="cached"
    if bulletin.get("issued") and at-stamp(bulletin["issued"])>dt.timedelta(hours=48):bulletin.update(state="unavailable",text=None)
    if rain30.get("end") and at-stamp(rain30["end"])>dt.timedelta(hours=6) and rain30["state"]=="ok":rain30["state"]="cached"
    for sid,d in fems.get("stations",{}).items():
        d["rows"]=[r for r in d.get("rows",[]) if stamp(r["time"]) and at-dt.timedelta(days=7)<=stamp(r["time"])<=at]
        d["forecast"]=[r for r in d.get("forecast",[]) if stamp(r["time"]) and at<stamp(r["time"])<=at+dt.timedelta(days=7)]
        last=stamp(d["rows"][-1]["time"]) if d["rows"] else None
        d["state"]="ok" if last and at-last<=dt.timedelta(hours=3) and fems["state"]=="ok" else "cached" if last else "unavailable"
        if fems["state"]!="ok" or not fems.get("checked") or at-stamp(fems["checked"])>dt.timedelta(hours=3):d["forecast"]=[]
    fields=public_fields()
    live=fields.pop("rows")
    if include_private_field_samples:live=sorted(live+field_samples(at),key=lambda r:r["time"])
    return {"as_of":iso(at),"raws_checked":raws["checked"],"stations":stations,"alerts":alerts,"forecasts":forecasts,"fems":fems,"live_fuel":live,"field_feed":fields,"rain30":rain30,"bulletin":bulletin,
            "model":{"revision":"b0e72b6f4b5d0fb7fc83e01e25405cd8165a2552","state":"research_only"}}

# Independent longest-window gauge record. No cumulative counter; every hour is required.
RAIN30={"state":"waiting","total":None,"count":0,"end":None,"checked":None}
def parse_rain30(text,at):
    reader=csv.DictReader(io.StringIO(text))
    if not {"station","utc_valid","PPHRGZZ"}.issubset(reader.fieldnames or []):raise ValueError("Unexpected gauge response")
    pts={}
    for row in reader:
        if row.get("station")!="SIRC1":continue
        t=supplemental.timeparse(row.get("utc_valid"));v=num(row.get("PPHRGZZ"),0,30)
        if t and t<=at and v is not None:pts[t]=v
    if not pts:return {"total":None,"count":0,"end":None,"state":"unavailable"}
    end=max(pts)
    vals=[pts.get(end-dt.timedelta(hours=i)) for i in range(720)]
    count=sum(v is not None for v in vals)
    return {"total":round(sum(vals),2) if count==720 else None,"count":count,"end":iso(end),"state":"ok" if count==720 and at-end<=dt.timedelta(hours=3) else "partial" if count<720 else "cached"}
def rain30_from_hydro(at):
    with supplemental.LOCK:rows=list(supplemental.HYDRO["rows"]);state=supplemental.HYDRO.get("state")
    pts={r["time"]:r["hourly"] for r in rows if r["id"]=="SIRC1" and r["hourly"] is not None and stamp(r["time"]) and stamp(r["time"])<=at}
    # Reuse the exact 720-hour completeness checks.
    buf=io.StringIO()
    writer=csv.DictWriter(buf,fieldnames=["station","utc_valid","PPHRGZZ"]);writer.writeheader()
    writer.writerows({"station":"SIRC1","utc_valid":t,"PPHRGZZ":v} for t,v in pts.items())
    out=parse_rain30(buf.getvalue(),at)
    if state!="ok" and out["state"]=="ok":out["state"]="cached"
    with LOCK:RAIN30.update(out,checked=iso(at))

def refresh_rain30():
    at=now()
    try:
        q=urllib.parse.urlencode({"stations":"SIRC1","network":"CA_DCP","sts":iso(at-dt.timedelta(days=31)),"ets":iso(at),"what":"txt","delim":"comma"})
        out=parse_rain30(supplemental.payload(supplemental.HADS+"?"+q,"text/csv"),at)
        with LOCK:RAIN30.update(out,checked=iso(at))
    except Exception:
        with LOCK:RAIN30.update(state="unavailable",checked=iso(at))

BULLETIN={"state":"waiting","issued":None,"text":None,"checked":None}
def parse_bulletin(d,at):
    text=d.get("productText");t=stamp(d.get("issuanceTime"))
    if d.get("productCode")!="FWF" or d.get("issuingOffice")!="KLOX" or not t or t>at+dt.timedelta(minutes=5) or at-t>dt.timedelta(hours=48) or not isinstance(text,str) or not text.strip() or len(text)>100000:
        raise ValueError("Invalid or old LOX fire weather bulletin")
    return {"state":"ok","issued":iso(t),"text":text}
def refresh_bulletin(request):
    at=now()
    try:
        d=parse_bulletin(request("https://api.weather.gov/products/types/FWF/locations/LOX/latest"),at)
        with LOCK:BULLETIN.update(d,checked=iso(at))
    except Exception:
        with LOCK:BULLETIN.update(state="unavailable",checked=iso(at))
