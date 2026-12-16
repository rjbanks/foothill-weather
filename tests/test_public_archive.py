import csv
import datetime as dt
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch
import public_archive as a
import fems_public as f
import fire_weather
import supplemental

AT=dt.datetime(2026,12,15,20,tzinfo=dt.timezone.utc)
KEY="weather/mount-wilson"

class ArchiveTests(unittest.TestCase):
    def test_monthly_csv_json_dedup_no_loss(self):
        with tempfile.TemporaryDirectory() as d:
            archive=a.Archive(d,AT)
            old={"time":"2026-11-30T19:00:00Z","temperature":55}
            current={"time":"2026-12-15T19:00:00Z","temperature":65}
            archive.add(KEY,[old,current])
            archive.add(KEY,[{**current,"temperature":64}])
            p=archive.path(KEY,"2026-12")
            rows=json.loads(p.read_text())
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0]["temperature"],64)
            with p.with_suffix(".csv").open() as stream:
                csvrows=list(csv.DictReader(stream))
            self.assertEqual(csvrows[0]["temperature"],"64")
            self.assertEqual(csvrows[0]["station"],"KMWS")
            self.assertEqual(len(archive.load_month(KEY,"2026-11")),1)
            self.assertEqual(len(archive.recent(KEY,7)),1)
            # Empty retrieval must not erase files.
            archive.add(KEY,[])
            self.assertEqual(json.loads(p.read_text()),rows)
    def test_no_forecasts_or_restricted_or_wrong_station(self):
        self.assertIsNone(a.clean(KEY,{"time":"2026-12-16T19:00:00Z","temperature":50},AT))
        self.assertIsNone(a.clean(KEY,{"time":"2026-12-15T19:00:00Z","station":"SE597","temperature":50},AT))
        self.assertIsNone(a.clean(KEY,{"time":"2026-12-15T19:00:00Z","source":"private","temperature":50},AT))
        model="fire-modeling/henninger-flats/hourly"
        row={"time":"2026-12-15T19:00:00Z","kind":"F","mc10":8}
        self.assertIsNone(a.clean(model,row,AT))
        self.assertEqual(a.clean(model,{**row,"kind":"O"},AT)["mc10"],8)
        self.assertIsNone(a.clean("fire-modeling/henninger-flats/daily",{"time":"2026-12-15","kind":"O","mc10":8},AT))
        with tempfile.TemporaryDirectory() as d:
            k="weather/alta-vista/nws"
            a.Archive(d,AT).add(k,[{"time":"2026-12-15T19:00:00Z","temperature":65}])
            self.assertFalse(a.Archive(d,AT).path(k,"2026-12").exists())
            archive=a.Archive(d,AT,allow_sce=True)
            archive.add(k,[{"time":"2026-12-15T19:00:00Z","temperature":65}])
            self.assertEqual(len(archive.load_month(k,"2026-12")),1)
            self.assertEqual(archive.load_month(k,"2026-12")[0]["station"],"SE597")
    def test_numeric_zero_and_missing(self):
        k="rainfall/sierra-madre"
        row={"time":"2026-12-15T19:00:00Z","hourly":0,"api_token":"secret"}
        result=a.clean(k,row,AT)
        self.assertEqual(result["hourly"],0)
        self.assertNotIn("api_token",result)
        self.assertIsNone(a.clean(k,{**row,"hourly":None},AT))
        self.assertIsNone(a.clean(k,{**row,"hourly":"0"},AT))
    def test_field_sample_identity_and_utc_date(self):
        k="fuel-moisture/glendora-ridge"
        row={"time":"2026-12-08T00:00:00Z","sample_date":"2026-12-08","sample_id":"123","site":"Glendora Ridge","species":"Chamise","moisture":75.2}
        self.assertEqual(a.clean(k,row,AT)["sample_id"],"123")
        self.assertIsNone(a.clean(k,{**row,"sample_date":"2026-12-07"},AT))
        self.assertIsNone(a.clean(k,{**row,"site":"private"},AT))
    def test_backfill_urls_are_observed_only(self):
        hourly,daily=f.observed_urls(AT)
        self.assertIn("dataset=observation",hourly)
        self.assertIn("2026-12-08T20:00:00Z",hourly)
        self.assertIn("dataset=observation",daily)
    def test_longer_source_parser_window(self):
        old={"icaoId":"KMWS","reportTime":"2026-12-10T20:20:00Z","temp":13}
        self.assertFalse(supplemental.parse_metar([old],AT))
        self.assertEqual(len(supplemental.parse_metar([old],AT,168)),1)
        text="station,utc_valid,PPHRGZZ,TAIRRZZ\nSIRC1,2026-11-20 20:00:00,0,\n"
        self.assertFalse(supplemental.parse_hads(text,AT))
        self.assertEqual(len(supplemental.parse_hads(text,AT,744)),1)
    def test_hydro_720_hour_summary(self):
        end=AT.replace(minute=0)
        rows=[{"id":"SIRC1","time":a.iso(end-dt.timedelta(hours=i)),"hourly":0.01} for i in range(720)]
        with patch.object(supplemental,"HYDRO",{"rows":rows}),patch.object(fire_weather,"RAIN30",{}):
            fire_weather.rain30_from_hydro(AT)
            self.assertEqual(fire_weather.RAIN30["count"],720)
            self.assertEqual(fire_weather.RAIN30["total"],7.2)
if __name__=="__main__":unittest.main()
