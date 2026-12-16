"""Official FEMS Copy Data Link CSVs (public, no credentials).
Named fuel model Y is the explicit public feed selection, not a locally validated catalog.
"""
import csv, datetime as dt, io, math, urllib.request, urllib.parse
UTC=dt.timezone.utc
BASE='https://fems.fs2c.usda.gov/api/ext-climatology/'
IDS={'45439':('HNGC1','Henninger Flats'),'45405':('CEKC1','Clear Creek'),'45436':('CHOC1','Chilao')}
MODEL='Y'
HOURLY=BASE+'download-nfdr?stationIds=45439,45405,45436&presetDate=-5Days7Days&dataFormat=csv&dataset=all&fuelModels=Y&dateTimeFormat=UTC'
DAILY=BASE+'download-nfdr-daily-summary/?dataset=all&presetDate=-5Days7Days&dataFormat=csv&stationIds=45439,45405,45436&fuelModels=Y'
H={'mc1':'oneHR_TL_FuelMoisture','mc10':'tenHR_TL_FuelMoisture','mc100':'hundredHR_TL_FuelMoisture','mc1000':'thousandHR_TL_FuelMoisture','wood':'woodyLFI_fuelMoisture','herb':'herbaceousLFI_fuelMoisture','erc':'energyReleaseComponent','bi':'burningIndex','sc':'spreadComponent','ic':'ignitionComponent','kbdi':'kbdi','gsi':'gsi'}
D={'mc1':'1HrFM','mc10':'10HrFM','mc100':'100HrFM','mc1000':'1000HrFM','wood':'WoodyFM','herb':'HerbFM','erc':'ERC','bi':'BI','sc':'SC','ic':'IC','kbdi':'KBDI','gsi':'GSI'}
def iso(t):return t.astimezone(UTC).isoformat().replace('+00:00','Z')
def value(v,key):
    try:
        x=float(v);maxv=300 if key in ('mc1','mc10','mc100','mc1000','wood','herb') else 800 if key=='kbdi' else 1 if key=='gsi' else 100000
        return round(x,2) if math.isfinite(x) and 0<=x<=maxv else None
    except (TypeError,ValueError):return None

def parse(text,at,daily=False):
    reader=csv.DictReader(io.StringIO(text));fields=D if daily else H
    sid,name,when,model=('StationId','StationName','ObservationTime','FuelModel') if daily else ('stationId','stationName','observationTime','fuelModelType')
    req={sid,name,when,model,'NFDRType','NFDRQAFlag',*fields.values()}
    if not req.issubset(reader.fieldnames or []):raise ValueError('Unexpected FEMS CSV columns')
    result={s[0]:{} for s in IDS.values()}
    for r in reader:
        station=IDS.get(r[sid]);kind=r['NFDRType']
        if not station or r[name].strip().casefold()!=station[1].casefold() or r[model]!=MODEL or kind not in ('O','F'):continue
        try:
            if daily:
                d=dt.date.fromisoformat(r[when]);today=at.astimezone(dt.timezone(dt.timedelta(hours=-8))).date()
                if d<today-dt.timedelta(days=7) or d>today+dt.timedelta(days=7):continue
                if kind=='O' and d>=today or kind=='F' and d<today:continue
                timestamp=d.isoformat()
            else:
                t=dt.datetime.fromisoformat(r[when].replace('Z','+00:00'))
                if t.tzinfo is None or not at-dt.timedelta(days=7)<=t<=at+dt.timedelta(days=7):continue
                if t.minute or t.second or (kind=='O' and t>at) or (kind=='F' and t<=at):continue
                timestamp=iso(t)
        except (ValueError,TypeError,AttributeError):continue
        values={k:value(r.get(v),k) for k,v in fields.items()}
        if not any(v is not None for v in values.values()):continue
        result[station[0]][(timestamp,kind)]={'time':timestamp,'kind':kind,'quality':r['NFDRQAFlag'],**values}
    return {s:sorted(records.values(),key=lambda r:r['time']) for s,records in result.items()}

def download(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'FoothillWeather/1.7.1','Accept':'text/plain,text/csv'}),timeout=25) as res:raw=res.read(2_000_001)
    if len(raw)>2_000_000:raise ValueError('FEMS response too large')
    return raw.decode('utf-8-sig')

def observed_urls(at):
    # Official FEMS TechNote 2025-09: date range, observation-only datasets.
    start=at-dt.timedelta(days=7)
    common={'stationIds':','.join(IDS),'dataFormat':'csv','dataset':'observation','fuelModels':MODEL}
    hourly=BASE+'download-nfdr?'+urllib.parse.urlencode({**common,'startDate':iso(start.replace(microsecond=0)),'endDate':iso(at.replace(microsecond=0)),'dateTimeFormat':'UTC'},safe=',:')
    today=at.astimezone(dt.timezone(dt.timedelta(hours=-8))).date()
    daily=BASE+'download-nfdr-daily-summary/?'+urllib.parse.urlencode({**common,'startDate':today-dt.timedelta(days=7),'endDate':today},safe=',:')
    return hourly,daily

def fetch(at,backfill=False):
    hourly={s[0]:[] for s in IDS.values()};daily={};daily_state='unavailable'
    try:hourly=parse(download(HOURLY),at)
    except Exception:pass
    try:daily=parse(download(DAILY),at,True);daily_state='ok' if any(daily.values()) else 'unavailable'
    except Exception:pass
    if backfill:
        for url,is_daily in zip(observed_urls(at),(False,True)):
            try:
                extra=parse(download(url),at,is_daily)
                target=daily if is_daily else hourly
                for sid,rows in extra.items():
                    combined={(r['time'],r['kind']):r for r in target.get(sid,[])}
                    combined.update({(r['time'],r['kind']):r for r in rows if r['kind']=='O'})
                    target[sid]=sorted(combined.values(),key=lambda r:r['time'])
                if is_daily and any(daily.values()):daily_state='ok'
            except Exception:pass
    return {'state':'ok' if any(hourly.values()) else 'unavailable','checked':iso(at),'model':MODEL,'source':'FEMS Copy Data Link','dailyState':daily_state,'stations':{s:{'station':name,'rows':[r for r in hourly[s] if r['kind']=='O'],'forecast':[r for r in hourly[s] if r['kind']=='F'],'daily':daily.get(s,[])} for s,name in IDS.values()}}
