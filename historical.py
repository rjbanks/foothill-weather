"""Public daily summaries. Calendar boundaries are Pacific time, and incomplete
rainfall is never represented as a complete total. No source stitching."""
import datetime as dt
import statistics
from collections import defaultdict
import math
from zoneinfo import ZoneInfo
PT=ZoneInfo("America/Los_Angeles")
UTC=dt.timezone.utc
H=dt.timedelta(hours=1)
DAY=dt.timedelta(days=1)
METRICS=("temperature","humidity","wind","gust")
NORMALS=[4.51,5.16,3.03,1.11,.48,.21,.06,.03,.22,.84,1.10,3.33]
NORMAL_SOURCE="https://www.ncei.noaa.gov/access/services/data/v1?dataset=normals-monthly-1991-2020&format=pdf&stations=USC00046719"
def stamp(s):
    try:
        t=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
        return t.astimezone(UTC) if t.tzinfo else None
    except (ValueError,AttributeError,TypeError):return None
def number(v):return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
def start(day):return dt.datetime.combine(day,dt.time(),PT).astimezone(UTC)
def dates(a,z):
    for i in range(max(0,(z-a).days+1)):yield a+i*DAY
def weather_days(rows,at):
    by=defaultdict(list);seen=set()
    for r in rows:
        t=stamp(r.get("time"))
        if not t or t>at or t in seen:continue
        seen.add(t);by[t.astimezone(PT).date()].append((t,r))
    out=[]
    for d,pts in sorted(by.items()):
        fields={}
        for k in METRICS:
            values=[(t,r[k]) for t,r in pts if number(r.get(k))]
            if not values:continue
            fields[k]={"min":round(min(v for _,v in values),2),"max":round(max(v for _,v in values),2),"median":round(statistics.median(v for _,v in values),2),"count":len(values),"hours":len({t.replace(minute=0,second=0,microsecond=0) for t,_ in values})}
        if fields:out.append({"date":d.isoformat(),"hours":int((start(d+DAY)-start(d))/H),"fields":fields})
    return out
def rain_days(rows,at,first,last):
    # Gauge timestamps mark the END of each one-hour accumulation. Require the
    # exact expected UTC hours, including repeated/skipped DST local hours.
    pts={}
    for r in rows:
        t=stamp(r.get("time"));v=r.get("hourly",r.get("precipitation"))
        if t and t<=at and number(v) and 0<=v<=30:pts[t]=v
    result=[]
    for d in dates(first,last):
        a,z=start(d),start(d+DAY);expected=int((z-a)/H)
        values=[pts[a+i*H] for i in range(1,expected+1) if a+i*H in pts]
        result.append({"date":d.isoformat(),"count":len(values),"expected":expected,"subtotal":round(sum(values),3) if values else None,"total":round(sum(values),3) if len(values)==expected else None})
    return result
def rain_summary(rows,at):
    today=at.astimezone(PT).date();last=today-DAY;first=today-dt.timedelta(days=365)
    yr=dt.date(today.year if today.month>=10 else today.year-1,10,1)
    all_days=rain_days(rows,at,min(first,yr),last)
    bymonth=defaultdict(list)
    for d in all_days:bymonth[d["date"][:7]].append(d)
    months=[]
    for m,days in sorted(bymonth.items()):
        y,n=map(int,m.split("-"));a=dt.date(y,n,1);z=(a.replace(day=28)+dt.timedelta(days=4)).replace(day=1)
        expected=(z-a).days
        count=sum(x["total"] is not None for x in days);total=round(sum(x["total"] for x in days),2) if count==expected and len(days)==expected else None
        sub=[x["subtotal"] for x in days if x["subtotal"] is not None]
        months.append({"month":m,"days":count,"expected_days":expected,"observed":round(sum(sub),2) if sub else None,"total":total,"normal":NORMALS[n-1],"difference":round(total-NORMALS[n-1],2) if total is not None else None})
    water=[x for x in all_days if x["date"]>=yr.isoformat()];cnt=sum(x["total"] is not None for x in water)
    sub=[x["subtotal"] for x in water if x["subtotal"] is not None]
    dry=0;known=False
    for x in reversed(all_days):
        if x["total"] is None:break
        if x["total"]>=.01:known=True;break
        dry+=1
    # If yesterday is missing, no confirmed run; never call missing "dry".
    return {"days":all_days,"months":months,"water_year":{"start":yr.isoformat(),"through":last.isoformat(),"complete_days":cnt,"days":len(water),"observed":round(sum(sub),2) if sub else None,"total":round(sum(sub),2) if water and cnt==len(water) else None},"dry_days":{"count":dry if dry or known else None,"known_start":known,"through":last.isoformat()},"normal":{"station":"Pasadena, CA (USC00046719)","period":"1991–2020","source":NORMAL_SOURCE,"monthly":NORMALS}}
def make(at,sources,rain):
    return {"as_of":at.isoformat(),"stations":{k:{"name":v["name"],"source":v["source"],"days":weather_days(v["rows"],at)} for k,v in sources.items()},"rain":rain_summary(rain,at)}
def from_archive(archive):
    import public_archive as pa
    sources={}
    for sid,name in (("SE597","Alta Vista"),("SE605","North Lima Street")):
        key=pa.sce_key(sid)
        if archive.allow_sce:sources[sid]={"name":name,"source":pa.SPECS[key][1],"rows":archive.recent(key,366)}
    for key,sid,name in (("weather/mount-wilson","KMWS","Mount Wilson"),("weather/upper-foothills","RWPC1","Upper foothills")):
        sources[sid]={"name":name,"source":pa.SPECS[key][1],"rows":archive.recent(key,366)}
    return make(archive.at,sources,archive.recent("rainfall/sierra-madre",366))
def from_live(at,data):
    sources={}
    for k,name,d in ((data.get("station"),"North Lima Street" if data.get("station")=="SE605" else "Alta Vista",data),("KMWS","Mount Wilson",data.get("mountain") or {}),("RWPC1","Upper foothills",data.get("hill") or {})):
        if k:sources[k]={"name":name,"source":"Station observations","rows":d.get("history",[])}
    gauge=next((x for x in data.get("rain",{}).get("gauges",[]) if x.get("id")=="SIRC1"),{})
    return make(at,sources,gauge.get("hours",[]))

def save_derived(archive,history):
    import csv,io,json
    dest=archive.root/"summaries";dest.mkdir(parents=True,exist_ok=True)
    archive.write_if_changed(dest/"history.json",json.dumps(history,allow_nan=False,separators=(",",":"))+"\n")
    buf=io.StringIO();writer=csv.writer(buf,lineterminator="\n")
    writer.writerow(["station","source","date","metric","minimum","maximum","median","reading_count","reported_hours","calendar_hours"])
    for sid,s in history["stations"].items():
        for day in s["days"]:
            for metric,f in day["fields"].items():writer.writerow([sid,s["source"],day["date"],metric,f["min"],f["max"],f["median"],f["count"],f["hours"],day["hours"]])
    archive.write_if_changed(dest/"weather-daily.csv",buf.getvalue())
    for name,rows,fields in [("rainfall-daily",history["rain"]["days"],["date","count","expected","subtotal","total"]),("rainfall-monthly",history["rain"]["months"],["month","days","expected_days","observed","total","normal","difference"])]:
        buf=io.StringIO();writer=csv.DictWriter(buf,fieldnames=fields,lineterminator="\n");writer.writeheader();writer.writerows(rows)
        archive.write_if_changed(dest/(name+".csv"),buf.getvalue())
