"""As-captured forecasts. Kept independent of observation archives.
One forecast per valid UTC hour, captured 18-30 h ahead, closest to 24 h.
Frozen once valid; no hindcasts or backup-station verification.
"""
import datetime as dt
import csv,io,json,statistics,math
from collections import defaultdict
from historical import stamp,number
H=dt.timedelta(hours=1)
FIELDS=["valid","issued","captured","temperature","windLow","windHigh","rainChance"]
def valid_row(r):
    v=stamp(r.get("valid"));i=stamp(r.get("issued"));c=stamp(r.get("captured"))
    if not v or not i or not c or i>c or c-i>12*H or not 18*H<=v-c<=30*H or not number(r.get("temperature")) or not -100<=r["temperature"]<=160:return None
    if v.minute or v.second or v.microsecond:return None
    out={k:r.get(k) for k in FIELDS}
    for key,lo,hi in (("windLow",0,200),("windHigh",0,200),("rainChance",0,100)):
        x=out[key];out[key]=x if number(x) and lo<=x<=hi else None
    if out["windLow"] is None or out["windHigh"] is None or out["windLow"]>out["windHigh"]:out["windLow"]=out["windHigh"]=None
    return out
def load_month(root,m):
    p=root/(m+".json")
    if not p.exists():return []
    vals=json.loads(p.read_text())
    if not isinstance(vals,list) or len(vals)>800:raise ValueError("Invalid forecast archive")
    rows=[valid_row(r) for r in vals]
    if any(r is None or r["valid"][:7]!=m for r in rows):raise ValueError("Invalid forecast record")
    if len({r["valid"] for r in rows})!=len(rows):raise ValueError("Duplicate forecast hour")
    return rows
def capture(archive,feed):
    root=archive.root/"forecast/nws-foothills";root.mkdir(parents=True,exist_ok=True)
    if feed.get("state")!="ok":return 0
    cap=stamp(feed.get("checked"));issued=stamp(feed.get("issued"))
    if not cap or not issued or cap>archive.at or archive.at-cap>H or issued>cap:return 0
    groups=defaultdict(list)
    for p in feed.get("periods",[]):
        v=stamp(p.get("start"));e=stamp(p.get("end"))
        if not v or not e or e-v!=H:continue
        r=valid_row({"valid":p["start"],"issued":feed["issued"],"captured":feed["checked"],**{k:p.get(k) for k in FIELDS[3:]}})
        if r:groups[r["valid"][:7]].append(r)
    count=0
    for m,rows in groups.items():
        old={r["valid"]:r for r in load_month(root,m)}
        for r in rows:
            v=stamp(r["valid"]);p=old.get(r["valid"])
            if v<=archive.at:continue
            if p and abs(v-stamp(p["captured"])-24*H)<=abs(v-stamp(r["captured"])-24*H):continue
            old[r["valid"]]=r;count+=1
        vals=sorted(old.values(),key=lambda r:r["valid"])
        archive.write_if_changed(root/(m+".json"),json.dumps(vals,separators=(",",":"),allow_nan=False)+"\n")
        buf=io.StringIO();w=csv.DictWriter(buf,fieldnames=FIELDS,lineterminator="\n");w.writeheader();w.writerows(vals);archive.write_if_changed(root/(m+".csv"),buf.getvalue())
    return count
def summarize(archive):
    import public_archive as pa
    root=archive.root/"forecast/nws-foothills"
    day=archive.at.date();months={(day+dt.timedelta(days=i)).isoformat()[:7] for i in range(-31,3)}
    forecasts=sorted([r for m in sorted(months) for r in load_month(root,m)],key=lambda r:r["valid"])
    # Same exact source only; never substitute North Lima or merge providers.
    key=pa.sce_key("SE597");source=pa.SPECS[key][1]
    obs=archive.recent(key,31) if archive.allow_sce else []
    bucket=defaultdict(list)
    for r in obs:
        t=stamp(r["time"])
        if t and number(r.get("temperature")):bucket[t.replace(minute=0,second=0,microsecond=0)].append(r)
    results=[]
    # Valid hour start; nearest actual (within 20 minutes). Wait one hour
    # after validity to let measurements arrive; only one pair per unique hour.
    for f in forecasts:
        v=stamp(f["valid"])
        if v<archive.at-30*24*H or v+H>archive.at:continue
        candidates=bucket[v-H]+bucket[v]
        candidates=[r for r in candidates if abs(stamp(r["time"])-v)<=dt.timedelta(minutes=20)]
        if not candidates:continue
        r=min(candidates,key=lambda r:abs(stamp(r["time"])-v))
        results.append({"valid":f["valid"],"issued":f["issued"],"captured":f["captured"],"observed_time":r["time"],"forecast":f["temperature"],"observed":r["temperature"],"error":round(r["temperature"]-f["temperature"],2),"windForecastLow":f["windLow"],"windForecastHigh":f["windHigh"],"windObserved":r.get("wind") if number(r.get("wind")) else None})
    errors=[r["error"] for r in results]
    winds=[r for r in results if all(number(r[k]) for k in ("windForecastLow","windForecastHigh","windObserved"))]
    # Descriptive only. Wait for 24 matched hours before summarizing accuracy.
    out={"source":"NOAA National Weather Service","station":"Alta Vista","observation_source":source,"window_days":30,"captured_count":len(forecasts),"matched_count":len(results),"mae":round(statistics.mean(abs(e) for e in errors),2) if len(errors)>=24 else None,"bias":round(statistics.mean(errors),2) if len(errors)>=24 else None,"wind_count":len(winds),"wind_in_range":round(100*sum(r["windForecastLow"]<=r["windObserved"]<=r["windForecastHigh"] for r in winds)) if len(winds)>=24 else None,"pairs":results}
    dest=archive.root/"summaries";dest.mkdir(parents=True,exist_ok=True)
    archive.write_if_changed(dest/"forecast-verification.json",json.dumps(out,allow_nan=False,separators=(",",":"))+"\n")
    buf=io.StringIO();fields=["valid","issued","captured","observed_time","forecast","observed","error","windForecastLow","windForecastHigh","windObserved"];w=csv.DictWriter(buf,fieldnames=fields,lineterminator="\n");w.writeheader();w.writerows(results);archive.write_if_changed(dest/"forecast-verification.csv",buf.getvalue())
    return out
