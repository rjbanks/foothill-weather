#!/usr/bin/env python3
"""Build static review site from supported public feeds, never publish local config or archives."""
import argparse, concurrent.futures, json, pathlib, shutil
import server, supplemental, forecast, fire_weather
ROOT=pathlib.Path(__file__).resolve().parent

def build(out):
    # Run independent source requests in parallel; each reports failure independently.
    tasks=[server.refresh,supplemental.refresh,lambda:forecast.refresh(server.request_json),fire_weather.refresh_raws,lambda:fire_weather.refresh_alerts(server.request_json),lambda:fire_weather.refresh_forecasts(server.request_json),lambda:fire_weather.refresh_fems(),fire_weather.refresh_rain30,fire_weather.refresh_fields,lambda:fire_weather.refresh_bulletin(server.request_json)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(tasks)) as pool:
        for f in [pool.submit(fn) for fn in tasks]:
            try:f.result()
            except Exception:pass
    out.mkdir(parents=True,exist_ok=True)
    shutil.copytree(ROOT/'public',out,dirs_exist_ok=True)
    (out/'deployment.js').write_text('window.FOOTHILL_STATIC=true;\n')
    (out/'.nojekyll').touch();(out/'robots.txt').write_text('User-agent: *\nDisallow: /\n')
    at=server.utcnow();weather=server.snapshot(at);fire={**fire_weather.snapshot(at,include_private_field_samples=False),'weather':weather}
    # Only supported public field samples; private local imports are excluded.
    (out/'data').mkdir(exist_ok=True)
    for name,d in [('weather',weather),('fire-weather',fire)]:
        (out/'data'/f'{name}.json').write_text(json.dumps(d,allow_nan=False,separators=(',',':')))
    print('Static review output:',out,'FEMS:',fire['fems']['state'],'field samples:',fire['field_feed']['state'],len(fire['live_fuel']),'weather:',weather['mode'],'alerts:',fire['alerts']['state'])

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',default='dist');a=p.parse_args();out=pathlib.Path(a.output).resolve()
    if out==ROOT or ROOT in out.parents and out.name!='dist':raise SystemExit('Use a separate output directory or dist')
    build(out)
