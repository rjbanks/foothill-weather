"""Public-source only monthly archive. Historical values are distinct from forecasts.
The archive is a dedicated Git branch checkout; no local configuration, tokens,
private imports or local-only station data are read into it.
"""
import csv
import datetime as dt
import io
import json
import math
import os
import pathlib
import re
from collections import defaultdict
from zoneinfo import ZoneInfo

import fems_public
import fems_field
import fire_weather
import supplemental
import server

UTC = dt.timezone.utc
PT = ZoneInfo("America/Los_Angeles")
# Known source/station identity, schema and output directory; never take paths
# or source URLs from external response records.
MET = ("temperature", "humidity", "wind", "gust", "direction")
FIRE = (*fems_public.H, "kind", "quality")
SPECS = {
    "weather/mount-wilson": ("KMWS", "NOAA Aviation Weather Center", (*MET, "condition"), "timestamp"),
    "weather/mount-wilson-atmosphere": ("KMWS", "NOAA Aviation Weather Center", ("dewpoint","altimeter","visibility","visibilityBound","ceiling"), "timestamp"),
    "weather/upper-foothills": ("RWPC1", "NOAA HADS via Iowa Environmental Mesonet", ("temperature",), "timestamp"),
    "rainfall/sierra-madre": ("SIRC1", "NOAA HADS via Iowa Environmental Mesonet", ("hourly",), "timestamp"),
    "rainfall/upper-foothills": ("RWPC1", "NOAA HADS via Iowa Environmental Mesonet", ("hourly",), "timestamp"),
    "fuel-moisture/glendora-ridge": ("497", "LA County field samples via USFS FEMS", ("sample_id", "sample_date", "site", "species", "moisture"), "sample"),
    "fuel-moisture/la-tuna-canyon": ("676", "LA County field samples via USFS FEMS", ("sample_id", "sample_date", "site", "species", "moisture"), "sample"),
}
for sid, name in fire_weather.STATIONS.items():
    slug=name["name"].lower().replace(" ", "-")
    SPECS[f"fire-weather/{slug}"] = (sid, "NOAA HADS via Iowa Environmental Mesonet", (*MET, "fuel", "rain"), "timestamp")
    SPECS[f"fire-modeling/{slug}/hourly"] = (sid, "USFS FEMS NFDRS model Y", FIRE, "timestamp")
    SPECS[f"fire-modeling/{slug}/daily"] = (sid, "USFS FEMS NFDRS model Y", FIRE, "daily")

SCE_STATIONS={"SE597":"alta-vista","SE605":"north-lima"}
for sid,slug in SCE_STATIONS.items():
    for provider,label in (("nws","NOAA National Weather Service"),("synoptic","Synoptic Data")):
        SPECS[f"weather/{slug}/{provider}"]=(sid,label,MET,"timestamp")

def sce_key(sid):return "weather/"+SCE_STATIONS[sid]+("/synoptic" if server.TOKEN else "/nws")

NUM_BOUNDS={"temperature":(-100,160), "dewpoint":(-148,140), "altimeter":(25,35), "visibility":(0,100), "visibilityBound":(-1,1), "ceiling":(0,60000), "humidity":(0,100), "wind":(0,200), "gust":(0,200), "direction":(0,360), "fuel":(0,300), "rain":(0,30), "hourly":(0,30), "moisture":(0,float("inf")), "gsi":(0,1), "kbdi":(0,800)}

def iso(t):return t.astimezone(UTC).isoformat().replace("+00:00","Z")

def clean(key, row, at):
    """Canonical row with explicit station/source, or None. Fail closed."""
    if not isinstance(row,dict):return None
    sid,source,fields,typ=SPECS[key]
    if row.get("station",sid)!=sid or row.get("source",source)!=source:return None
    try:
        if typ=="daily":
            date=dt.date.fromisoformat(row["time"])
            if date>=at.astimezone(dt.timezone(dt.timedelta(hours=-8))).date():return None
            when=date.isoformat()
        else:
            t=fire_weather.stamp(row["time"])
            if not t or t>at:return None
            when=iso(t)
        if key.startswith("fire-modeling/") and row.get("kind")!="O":return None
        if typ=="sample":
            if not re.fullmatch(r"\d+",str(row.get("sample_id",""))):return None
            station=fems_field.SITES[sid]
            if (row.get("site")!=station[1] or row.get("species") not in station[2].values()
                or row.get("sample_date")!=when[:10]):return None
    except (TypeError,ValueError,KeyError):return None
    out={"time":when,"station":sid,"source":source}
    numbers=0
    for f in fields:
        v=row.get(f)
        if f in ("kind","quality","condition","sample_id","sample_date","site","species"):
            if f=="quality":v=str(v)[:20] if v is not None and re.fullmatch(r"[A-Za-z0-9 ._-]{1,20}",str(v)) else None
            if f=="condition" and v not in ("clear","partly-cloudy","overcast","rain","fog","snow"):v=None
            if f=="sample_id":v=str(v)
        else:
            lo,hi=NUM_BOUNDS.get(f,(0,300 if f.startswith("mc") or f in ("wood","herb") else 100000))
            if isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) or not lo<=v<=hi:v=None
            if v is not None:numbers+=1
        out[f]=v
    return out if numbers and (typ!="sample" or out["moisture"] is not None) else None

def identity(key,r):
    return r["sample_id"] if SPECS[key][3]=="sample" else r["time"]

def dump_json(rows):return json.dumps(rows,allow_nan=False,ensure_ascii=False,separators=(",",":"))+"\n"

class Archive:
    def __init__(self,root,at,allow_sce=False):
        self.allow_sce=allow_sce
        self.root=pathlib.Path(root)/"data"
        self.at=at
    def path(self,key,month):
        if key not in SPECS or not re.fullmatch(r"\d{4}-\d{2}",month):raise ValueError("Unknown archive path")
        return self.root/key/(month+".json")
    def load_month(self,key,month):
        p=self.path(key,month)
        if not p.exists():return []
        if p.stat().st_size>20_000_000:raise ValueError("Archive file too large")
        data=json.loads(p.read_text())
        if not isinstance(data,list):raise ValueError("Invalid archive file")
        clean_rows=[clean(key,row,self.at) for row in data]
        if any(r is None or r["time"][:7]!=month for r in clean_rows):raise ValueError("Invalid archive record")
        return clean_rows
    def recent(self,key,days):
        typ=SPECS[key][3]
        day=self.at.astimezone(dt.timezone(dt.timedelta(hours=-8)) if typ=="daily" else PT).date() if typ in ("daily","sample") else self.at.date()
        start=day-dt.timedelta(days=days)
        months={(start+dt.timedelta(days=i)).isoformat()[:7] for i in range((day-start).days+1)}
        rows=[r for m in sorted(months) for r in self.load_month(key,m)]
        if typ in ("daily","sample"):rows=[r for r in rows if r["time"][:10]>=start.isoformat()]
        else:rows=[r for r in rows if fire_weather.stamp(r["time"])>=self.at-dt.timedelta(days=days)]
        return sorted(rows,key=lambda r:r["time"])
    def add(self,key,rows):
        if SPECS[key][0] in SCE_STATIONS and not self.allow_sce:return
        months=defaultdict(list)
        for row in rows:
            r=clean(key,row,self.at)
            if r is not None:months[r["time"][:7]].append(r)
        for month,new in months.items():
            existing=self.load_month(key,month)
            by_id={identity(key,r):r for r in existing}
            by_id.update({identity(key,r):r for r in new})
            records=sorted(by_id.values(),key=lambda r:(r["time"],identity(key,r)))
            p=self.path(key,month);p.parent.mkdir(parents=True,exist_ok=True)
            self.write_if_changed(p,dump_json(records))
            buff=io.StringIO(newline="")
            writer=csv.DictWriter(buff,fieldnames=["time","station","source",*SPECS[key][2]],lineterminator="\n")
            writer.writeheader();writer.writerows(records)
            self.write_if_changed(p.with_suffix(".csv"),buff.getvalue())
    @staticmethod
    def write_if_changed(path,content):
        if path.exists() and path.read_text()==content:return
        tmp=path.with_suffix(path.suffix+".tmp")
        tmp.write_text(content,encoding="utf-8");tmp.replace(path)

def stripped(rows):
    return [{k:v for k,v in r.items() if k not in ("station","source")} for r in rows]

def hydrate(archive):
    """Seed the rolling charts from only the explicitly approved public archive."""
    at=archive.at
    # Explicitly authorized SCE only; credential is accepted solely from the
    # workflow's repository secret, never a private local config file.
    server.TOKEN=os.environ.get("SYNOPTIC_TOKEN","").strip() if archive.allow_sce else ""
    server.PROVIDER="Synoptic Data" if server.TOKEN else "National Weather Service"
    for sid in server.STATIONS:
        rows=stripped(archive.recent(sce_key(sid),7)) if archive.allow_sce else []
        server.STATES[sid]={"rows":rows,"state":"cached" if rows else "waiting","checked":None}
    mountain=stripped(archive.recent("weather/mount-wilson",7))
    extra={r["time"]:r for r in stripped(archive.recent("weather/mount-wilson-atmosphere",7))}
    mountain=[{**r,**extra.get(r["time"],{})} for r in mountain]
    supplemental.MOUNTAIN.update(rows=mountain,state="cached" if mountain else "waiting",checked=None)
    hydro={}
    for key in ("weather/upper-foothills","rainfall/sierra-madre","rainfall/upper-foothills"):
        for r in archive.recent(key,31):
            ident=(r["station"],r["time"])
            d=hydro.setdefault(ident,{"id":r["station"],"time":r["time"],"hourly":None,"temperature":None})
            for f in ("hourly","temperature"):
                if f in r:d[f]=r[f]
    supplemental.HYDRO.update(rows=sorted(hydro.values(),key=lambda r:r["time"]),state="cached" if hydro else "waiting",checked=None)
    raws=[];stations={}
    for sid,meta in fire_weather.STATIONS.items():
        slug=meta["name"].lower().replace(" ","-")
        raws.extend({"id":sid,**r} for r in stripped(archive.recent("fire-weather/"+slug,7)))
        rows=stripped(archive.recent("fire-modeling/"+slug+"/hourly",7))
        daily=stripped(archive.recent("fire-modeling/"+slug+"/daily",7))
        stations[sid]={"station":meta["name"],"rows":rows,"daily":daily,"forecast":[]}
    fire_weather.RAWS.update(rows=sorted(raws,key=lambda r:r["time"]),state="cached" if raws else "waiting",checked=None)
    fire_weather.FEMS.update(stations=stations,model="Y",state="cached" if any(s["rows"] for s in stations.values()) else "waiting",dailyState="cached",checked=None)
    samples=[]
    for key in ("fuel-moisture/glendora-ridge","fuel-moisture/la-tuna-canyon"):
        samples.extend({**r,"source":fems_field.link(at)} for r in stripped(archive.recent(key,365)))
    fire_weather.PUBLIC_FIELDS.update(rows=sorted(samples,key=lambda r:r["time"]),state="cached" if samples else "waiting",checked=None)

def finish(archive):
    """Merge official model history and archive all approved, normalized datasets."""
    at=archive.at
    if archive.allow_sce:
        for sid in server.STATIONS:archive.add(sce_key(sid),server.STATES[sid]["rows"])
    archive.add("weather/mount-wilson",supplemental.MOUNTAIN["rows"])
    archive.add("weather/mount-wilson-atmosphere",supplemental.MOUNTAIN["rows"])
    for key,sid,field in (("weather/upper-foothills","RWPC1","temperature"),("rainfall/sierra-madre","SIRC1","hourly"),("rainfall/upper-foothills","RWPC1","hourly")):
        archive.add(key,[{"time":r["time"],field:r.get(field)} for r in supplemental.HYDRO["rows"] if r["id"]==sid])
    for sid,meta in fire_weather.STATIONS.items():
        slug=meta["name"].lower().replace(" ","-")
        archive.add("fire-weather/"+slug,[r for r in fire_weather.RAWS["rows"] if r["id"]==sid])
        model=fire_weather.FEMS.get("stations",{}).setdefault(sid,{"station":meta["name"],"forecast":[]})
        for interval,field in (("hourly","rows"),("daily","daily")):
            key="fire-modeling/"+slug+"/"+interval
            archive.add(key,model.get(field,[]))
            past=stripped(archive.recent(key,7))
            if interval=="hourly":
                past=[r for r in past if fire_weather.stamp(r["time"]) and at-dt.timedelta(days=7)<=fire_weather.stamp(r["time"])<=at]
            # Preserve separately identified current agency forecasts.
            future=[r for r in model.get(field,[]) if r.get("kind")=="F"] if interval=="daily" else []
            model[field]=sorted(past+future,key=lambda r:r["time"])
    samples=[]
    for key,site in (("fuel-moisture/glendora-ridge","Glendora Ridge"),("fuel-moisture/la-tuna-canyon","La Tuna Canyon")):
        archive.add(key,[{k:v for k,v in r.items() if k!="source"} for r in fire_weather.PUBLIC_FIELDS["rows"] if r.get("site")==site])
        samples.extend({**r,"source":fems_field.link(at)} for r in stripped(archive.recent(key,365)))
    fire_weather.PUBLIC_FIELDS["rows"]=sorted(samples,key=lambda r:r["time"])
    fire_weather.rain30_from_hydro(at)
    return {key:len(archive.recent(key,365 if SPECS[key][3]=="sample" else 31 if key.startswith("rainfall/") else 7)) for key in SPECS}

def audit(archive):
    """Fail closed on schema, duplicates, mismatched paired files; log source
    freshness/coverage, without exposing configuration. Check recent months on
    each collector run; git's archive branch preserves previous versions."""
    result={}
    for key,(sid,source,fields,typ) in SPECS.items():
        if sid in SCE_STATIONS and not archive.allow_sce:continue
        rows=archive.recent(key,31)
        if len({identity(key,r) for r in rows})!=len(rows):raise ValueError("Duplicate archive records: "+key)
        for m in sorted({r["time"][:7] for r in rows}):
            json_rows=archive.load_month(key,m)
            csv_path=archive.path(key,m).with_suffix(".csv")
            if not csv_path.exists():raise ValueError("Missing paired CSV: "+key)
            with csv_path.open() as f:
                reader=csv.DictReader(f);csv_rows=list(reader)
            if reader.fieldnames!=["time","station","source",*fields] or len(csv_rows)!=len(json_rows):
                raise ValueError("CSV/JSON mismatch: "+key)
            for j,c in zip(json_rows,csv_rows):
                if any(c.get(k)!=("" if v is None else str(v)) for k,v in j.items()):raise ValueError("CSV/JSON content mismatch: "+key)
        latest=rows[-1]["time"] if rows else None
        # Timestamp and observed hourly coverage (rather than made-up uptime SLA).
        if typ=="timestamp":
            timestamps=[fire_weather.stamp(r["time"]) for r in rows]
            hours=len({t.replace(minute=0,second=0,microsecond=0) for t in timestamps if t>=archive.at-dt.timedelta(hours=24)})
        else:hours=None
        result[key]={"records_31d":len(rows),"latest":latest,"reporting_hours_24h":hours}
    return result
