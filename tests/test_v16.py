import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch
import datetime as dt
import forecast
import history_store
import server
AT=dt.datetime(2026,12,15,20,tzinfo=dt.timezone.utc)
def row(hours,temp):
    return {"time":server.iso(AT-dt.timedelta(hours=hours)),"temperature":temp}
class V16Tests(unittest.TestCase):
    def test_archive_deduplicates_and_bounds(self):
        merged=history_store.merge([row(170,44),row(72,44),row(2,55),row(-1,68)],[row(2,56),row(1,57)],AT)
        self.assertEqual([r["temperature"] for r in merged],[44,56,57])
        with tempfile.TemporaryDirectory() as path,patch.object(history_store,"ROOT",Path(path)):
            history_store.save("test",merged)
            self.assertEqual(history_store.load("test"),merged)
    def test_hydro_keeps_station_identity(self):
        r=row(1,50)
        self.assertEqual(len(history_store.merge([{**r,"id":"A"}],[{**r,"id":"B"}],AT,"id")),2)
    def test_forecast_validates_times_and_missing_probability(self):
        p={"properties":{"updateTime":server.iso(AT-dt.timedelta(hours=1)),"periods":[{"startTime":server.iso(AT),"endTime":server.iso(AT+dt.timedelta(hours=1)),"temperature":20,"temperatureUnit":"C","shortForecast":"Sunny","probabilityOfPrecipitation":{"value":None}},{"startTime":server.iso(AT-dt.timedelta(hours=2)),"endTime":server.iso(AT-dt.timedelta(hours=1)),"temperature":64,"temperatureUnit":"F","shortForecast":"Clear"}]}}
        d=forecast.parse(p,AT)
        self.assertEqual(len(d["periods"]),1)
        self.assertEqual(d["periods"][0]["temperature"],68)
        self.assertIsNone(d["periods"][0]["rainChance"])
    def test_forecast_stale_and_expired(self):
        d={"state":"ok","issued":server.iso(AT-dt.timedelta(hours=4)),"periods":[{"end":server.iso(AT+dt.timedelta(hours=4))}]}
        with patch.object(forecast,"STATE",d):
            self.assertEqual(forecast.snapshot(AT)["state"],"cached")
            self.assertEqual(forecast.snapshot(AT+dt.timedelta(hours=6))["periods"],[])
    def test_forecast_url_not_arbitrary(self):
        with patch.object(forecast,"STATE",{"state":"waiting","periods":[],"issued":None,"checked":None}):
            forecast.refresh(lambda url:{"properties":{"forecastHourly":"https://example.com/"}})
            self.assertEqual(forecast.STATE["state"],"unavailable")
if __name__=="__main__":unittest.main()
