import datetime as dt
import json,tempfile,unittest
from pathlib import Path
import forecast,forecast_archive as fa,public_archive as pa,supplemental
UTC=dt.timezone.utc
AT=dt.datetime(2026,12,15,20,tzinfo=UTC)
V=AT+dt.timedelta(hours=24)
def iso(t):return forecast.iso(t)
def feed(at=AT,temp=60):
 return {"state":"ok","checked":iso(at),"issued":iso(at-dt.timedelta(hours=1)),"periods":[{"start":iso(V),"end":iso(V+dt.timedelta(hours=1)),"temperature":temp,"windLow":5,"windHigh":10,"rainChance":0}]}
class TestV21(unittest.TestCase):
 def test_periods(self):
  base={"startTime":iso(V),"endTime":iso(V+dt.timedelta(hours=12)),"temperature":60,"temperatureUnit":"F","isDaytime":True,"shortForecast":"Sunny","windSpeed":"5 to 10 mph","windDirection":"N","probabilityOfPrecipitation":{"value":0}}
  data={"properties":{"updateTime":iso(AT),"periods":[base]}}
  row=forecast.parse(data,AT,daily=True)["periods"][0]
  self.assertEqual((row["daytime"],row["windLow"],row["windHigh"],row["rainChance"]),(True,5,10,0))
  with self.assertRaises(ValueError):forecast.parse(data,AT)
  base["endTime"]=iso(V+dt.timedelta(hours=1))
  self.assertEqual(len(forecast.parse(data,AT)["periods"]),1)
  self.assertEqual(forecast.wind_range("10 kt"),(None,None))
 def test_mountain(self):
  r=supplemental.atmosphere({"rawOb":"KMWS 152000Z 1 1/2SM BKN012 OVC020 A3012 RMK A2900"},0)
  self.assertEqual((r["dewpoint"],r["altimeter"],r["visibility"],r["visibilityBound"],r["ceiling"]),(32,30.12,1.5,0,1200))
  self.assertEqual(supplemental.atmosphere({"rawOb":"KMWS P6SM VV///"},None)["visibilityBound"],1)
  self.assertIsNone(supplemental.atmosphere({"rawOb":"KMWS P6SM VV///"},None)["ceiling"])
 def test_prospective_archive(self):
  with tempfile.TemporaryDirectory() as tmp:
   a=pa.Archive(Path(tmp),AT-dt.timedelta(hours=2),allow_sce=True)
   self.assertEqual(fa.capture(a,feed(a.at,59)),1)
   a.at=AT
   self.assertEqual(fa.capture(a,feed(AT,60)),1)
   a.at=AT+dt.timedelta(hours=1)
   self.assertEqual(fa.capture(a,feed(a.at,55)),0)
   a.at=V+dt.timedelta(hours=2)
   self.assertEqual(fa.capture(a,feed(a.at,99)),0)
   a.add(pa.sce_key("SE605"),[{"time":iso(V),"temperature":66,"wind":7}])
   self.assertEqual(fa.summarize(a)["matched_count"],0)
   a.add(pa.sce_key("SE597"),[{"time":iso(V+dt.timedelta(minutes=5)),"temperature":62,"wind":7}])
   result=fa.summarize(a)
   self.assertEqual(result["matched_count"],1)
   self.assertEqual(result["pairs"][0]["error"],2)
   self.assertIsNone(result["mae"])
   self.assertTrue((a.root/"forecast/nws-foothills/2026-12.csv").exists())
if __name__=="__main__":unittest.main()
