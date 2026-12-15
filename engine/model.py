"""Local-only adapter to the unmodified USFS core, never exposed as a web input."""
import argparse, csv, datetime as dt, json, math, pathlib, subprocess, io
ROOT=pathlib.Path(__file__).resolve().parent
UTC=dt.timezone.utc
FIELDS=("temperature","humidity","precipitation","solar","wind","snow")
OUT=("mc1","mc10","mc100","mc1000","herb","wood","erc","bi","sc","ic")
# Not an agency-defined warmup rule: require a conservative 90 days of uninterrupted input
# for this research adapter. Actual station calibration and historical validation still required.
MIN_HOURS=90*24
def strict_rows(rows):
    result=[]; previous=None
    for r in rows:
        t=dt.datetime.fromisoformat(r["time"].replace("Z","+00:00"))
        if t.tzinfo is None: raise ValueError("Timezone is required")
        t=t.astimezone(UTC)
        if t.minute or t.second or t.microsecond or (previous and t-previous!=dt.timedelta(hours=1)):
            raise ValueError("Require uninterrupted one-hour timestamps on the hour")
        v=[float(r[k]) for k in FIELDS]
        if any(not math.isfinite(x) or not a<=x<=b for x,(a,b) in zip(v,[(-100,150),(1,100),(0,20),(0,1600),(0,150),(0,1)])) or v[-1] not in (0,1):
            raise ValueError("Invalid or incomplete weather inputs")
        previous=t;result.append((t,v))
    if len(result)<MIN_HOURS:raise ValueError("At least 90 days of complete hourly inputs required")
    if len(result)>366*24*3:raise ValueError("Limit to three years per run")
    return result
def run(rows, config):
    records=strict_rows(rows)
    lat=float(config["latitude"]);annual=float(config["annual_precip_inches"]);slope=int(config["slope_class"]);model=config["fuel_model"]
    if not (math.isfinite(lat) and -90<=lat<=90 and math.isfinite(annual) and 0<annual<=200 and slope in range(1,6) and model in "VWXYZ" and len(model)==1):
        raise ValueError("Invalid station parameters")
    offset=int(config["standard_utc_offset"])
    if not -12<=offset<=14:raise ValueError("Invalid local standard time offset")
    lines=[]
    for t,v in records:
        local=t.astimezone(dt.timezone(dt.timedelta(hours=offset)))
        lines.append(" ".join(map(str,[t.isoformat(),local.year,local.month,local.day,local.hour,*v[:-1],int(v[-1])])))
    proc=subprocess.run([str(ROOT/"build/nfdrs4"),str(lat),model,str(annual),str(slope)],input="\n".join(lines)+"\n",text=True,capture_output=True,check=True,timeout=180,env={**__import__("os").environ,"TZ":"UTC"})
    result=[]
    for r in csv.DictReader(io.StringIO(proc.stdout)):
        if not r.get("time"):raise ValueError("Unexpected NFDRS output")
        vals={k:float(r[k]) for k in OUT}
        if not all(math.isfinite(v) and v>=0 for v in vals.values()):raise ValueError("Invalid model output")
        result.append({"time":r["time"],**{k:round(v,2) for k,v in vals.items()}})
    if len(result)!=len(records):raise ValueError("NFDRS output length mismatch")
    return result
def sample():
    at=dt.datetime(2026,1,1,tzinfo=UTC)
    rows=[]
    for i in range(100*24):
        t=at+dt.timedelta(hours=i);h=(t.hour-8)%24; heat=math.cos((h-15)*math.pi/12)
        # Synthetic illustrative scenario only; not an observed station.
        dry=max(0,(i-92*24)/(8*24))
        rows.append(dict(time=t.isoformat(),temperature=62+13*heat+7*dry,humidity=45-19*heat-12*dry,
          precipitation=.09 if i%168 in (6,7,8) and i<92*24 else 0,solar=max(0,800*math.sin((h-6)*math.pi/12)),wind=4+5*max(0,heat)+8*dry,snow=0))
    cfg=dict(latitude=34.195,annual_precip_inches=20,slope_class=2,fuel_model="X",standard_utc_offset=-8)
    result=run(rows,cfg)
    return [{**{k:r[k] for k in OUT},"offsetHours":i-len(result)+1} for i,r in enumerate(result) if i>=len(result)-7*24]
if __name__=="__main__":
    p=argparse.ArgumentParser(description="Local research NFDRS4 runner (no public inputs)")
    p.add_argument("--sample",action="store_true");p.add_argument("--input");p.add_argument("--parameters");p.add_argument("--output",required=True)
    a=p.parse_args()
    if a.sample:out={"kind":"synthetic","revision":"b0e72b6f4b5d0fb7fc83e01e25405cd8165a2552","rows":sample()}
    else:
        if not a.input or not a.parameters:p.error("Provide both input CSV and parameters JSON")
        with open(a.input) as f:rows=list(csv.DictReader(f))
        config=json.loads(pathlib.Path(a.parameters).read_text())
        out={"kind":"unvalidated_research","parameters":config,"rows":run(rows,config)}
    pathlib.Path(a.output).write_text(json.dumps(out,allow_nan=False))
