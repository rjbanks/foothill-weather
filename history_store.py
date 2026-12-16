"""Atomic, bounded, local observation archive. Never serves configuration or keys."""
import pathlib
import json
import datetime as dt
import os
import tempfile
ROOT=pathlib.Path(__file__).resolve().parent / "data"
DAYS=7
UTC=dt.timezone.utc
def stamp(s):
    try:
        t=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
        return t.astimezone(UTC) if t.tzinfo else None
    except (AttributeError,TypeError,ValueError):return None
def merge(old,new,at,group=None,days=DAYS):
    unique={}
    for r in [*old,*new]:
        if not isinstance(r,dict):continue
        t=stamp(r.get("time"))
        if t is None or not at-dt.timedelta(days=days)<=t<=at:continue
        key=(r.get(group) if group else "",t)
        unique[key]=r
    return sorted(unique.values(),key=lambda r:r["time"])
def load(name):
    try:
        p=ROOT/(name+".json")
        if p.stat().st_size>20_000_000:return []
        d=json.loads(p.read_text())
        return d if isinstance(d,list) else []
    except (OSError,ValueError):return []
def save(name,rows):
    tmp=None
    try:
        ROOT.mkdir(exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=ROOT,mode="w",delete=False) as f:
            tmp=f.name
            json.dump(rows,f,allow_nan=False,separators=(",",":"))
        os.replace(tmp,ROOT/(name+".json"))
    except (OSError,ValueError,TypeError):
        if tmp:
            try:os.unlink(tmp)
            except OSError:pass
