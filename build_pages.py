#!/usr/bin/env python3
"""Build static review site from supported public feeds, never publish local config or archives."""
import argparse, concurrent.futures, json, os, pathlib, shutil
import server, supplemental, forecast, fire_weather, public_archive, historical, forecast_archive
ROOT=pathlib.Path(__file__).resolve().parent

def build(out,archive_root=None):
    archive=public_archive.Archive(archive_root,server.utcnow(),allow_sce=os.environ.get("FOOTHILL_SCE_ARCHIVE")=="1") if archive_root else None
    if archive:public_archive.hydrate(archive)
    # Run independent source requests in parallel; each reports failure independently.
    tasks=[lambda:server.refresh(history_hours=168 if archive and archive.allow_sce else 24),(lambda:supplemental.refresh(mountain_hours=168,hydro_hours=744)) if archive else supplemental.refresh,lambda:forecast.refresh(server.request_json),fire_weather.refresh_raws,lambda:fire_weather.refresh_alerts(server.request_json),lambda:fire_weather.refresh_forecasts(server.request_json),lambda:fire_weather.refresh_fems(backfill=bool(archive)),fire_weather.refresh_fields,lambda:fire_weather.refresh_bulletin(server.request_json)]
    if not archive:tasks.append(fire_weather.refresh_rain30)
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(tasks)) as pool:
        for f in [pool.submit(fn) for fn in tasks]:
            try:f.result()
            except Exception:pass
    if archive:
        archive.at=server.utcnow()
        counts=public_archive.finish(archive)
        print("Public archive record counts:",json.dumps(counts,sort_keys=True))
        print("Public archive integrity:",json.dumps(public_archive.audit(archive),sort_keys=True))
    out.mkdir(parents=True,exist_ok=True)
    shutil.copytree(ROOT/'public',out,dirs_exist_ok=True)
    (out/'deployment.js').write_text('window.FOOTHILL_STATIC=true;\n')
    (out/'.nojekyll').touch();(out/'robots.txt').write_text('User-agent: *\nDisallow: /\n')
    at=server.utcnow();weather=server.snapshot(at);fire={**fire_weather.snapshot(at,include_private_field_samples=False),'weather':weather}
    # Only supported public field samples; private local imports are excluded.
    (out/'data').mkdir(exist_ok=True)
    history=historical.from_archive(archive) if archive else historical.from_live(at,weather)
    if archive:
        print("Forecast records captured:",forecast_archive.capture(archive,forecast.STATE))
        history["verification"]=forecast_archive.summarize(archive)
        historical.save_derived(archive,history)
    for name,d in [('weather',weather),('fire-weather',fire),('history',history)]:
        (out/'data'/f'{name}.json').write_text(json.dumps(d,allow_nan=False,separators=(',',':')))
    print('Static review output:',out,'FEMS:',fire['fems']['state'],'field samples:',fire['field_feed']['state'],len(fire['live_fuel']),'weather:',weather['mode'],'alerts:',fire['alerts']['state'])

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',default='dist');p.add_argument('--archive-root',type=pathlib.Path,help='Dedicated public data branch checkout');a=p.parse_args();out=pathlib.Path(a.output).resolve()
    if out==ROOT or ROOT in out.parents and out.name!='dist':raise SystemExit('Use a separate output directory or dist')
    if a.archive_root and (a.archive_root.resolve()==ROOT or a.archive_root.resolve()==out or out in a.archive_root.resolve().parents):raise SystemExit("Use a separate archive checkout")
    build(out,a.archive_root)
