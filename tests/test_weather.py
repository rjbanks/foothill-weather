import datetime as dt
import unittest
from unittest.mock import patch
import server as s

AT=dt.datetime(2026,12,15,20,tzinfo=dt.timezone.utc)
def row(minutes=10,**fields):
    return {"time":s.iso(AT-dt.timedelta(minutes=minutes)), "temperature":65, "wind":0, **fields}
def st(rows,state="ok"): return {"rows":rows,"state":state}
class WeatherTests(unittest.TestCase):
    def test_prefer_primary(self):
        self.assertEqual(s.choose({s.PRIMARY:st([row(30)]),s.BACKUP:st([row(2)])},AT)[0:2],(s.PRIMARY,"primary"))
    def test_backup_when_primary_old(self):
        self.assertEqual(s.choose({s.PRIMARY:st([row(50)]),s.BACKUP:st([row(2)])},AT)[0:2],(s.BACKUP,"backup"))
    def test_backup_when_primary_failed(self):
        self.assertEqual(s.choose({s.PRIMARY:st([row(2)],"cached"),s.BACKUP:st([row(30)])},AT)[0:2],(s.BACKUP,"backup"))
    def test_stale_when_both_old(self):
        self.assertEqual(s.choose({s.PRIMARY:st([row(90)]),s.BACKUP:st([row(55)])},AT)[0:2],(s.PRIMARY,"stale"))
    def test_no_temp(self):
        self.assertEqual(s.choose({s.PRIMARY:st([row(3,temperature=None)]),s.BACKUP:st([])},AT)[1],"unavailable")
    def test_missing_data(self):
        self.assertEqual(s.choose({s.PRIMARY:st([],"error"),s.BACKUP:st([],"error")},AT)[0:2],(None,"unavailable"))
    def test_unit_conversions(self):
        self.assertEqual(s.convert("temperature",0,"wmoUnit:degC"),32)
        self.assertEqual(s.convert("wind",16.09344,"wmoUnit:km_h-1"),10)
        self.assertEqual(s.convert("gust",0,"Miles/hour"),0)
        self.assertIsNone(s.convert("wind",0,"unknown"))
        self.assertIsNone(s.convert("humidity",101,"Percent"))
        self.assertIsNone(s.convert("wind",False,"mph"))
        self.assertIsNone(s.convert("temperature","nan","Fahrenheit"))
    def test_timestamp_filtering(self):
        self.assertEqual(len(s.normalize([row(1),row(1441),row(-10)],AT)),1)
    def test_synoptic_station_and_units(self):
        p={"SUMMARY":{"RESPONSE_CODE":1},"UNITS":{"air_temp":"Fahrenheit","wind_speed":"Miles/hour","relative_humidity":"%","wind_direction":"Degrees"},"STATION":[{"STID":"SE597","OBSERVATIONS":{"date_time":[s.iso(AT-dt.timedelta(minutes=15)),s.iso(AT)],"air_temp_set_1":[62,64],"wind_speed_set_1":[1,0],"relative_humidity_set_1":[44,42],"wind_direction_set_1":[45,90]}},{"STID":"OTHER","OBSERVATIONS":{"date_time":[s.iso(AT)],"air_temp_set_1":[90]}},{"STID":"SE605","RESTRICTED":True,"OBSERVATIONS":{"date_time":[s.iso(AT)],"air_temp_set_1":[61]}}]}
        out=s.parse_synoptic(p,AT)
        self.assertEqual(list(out),["SE597"])
        self.assertEqual(out["SE597"][-1]["wind"],0)
        self.assertIsNone(out["SE597"][-1]["gust"])
    def test_nws_week_pagination_and_no_external_redirect(self):
        def item(hour):
            return {"properties":{"station":"https://api.weather.gov/stations/SE597","timestamp":s.iso(AT-dt.timedelta(hours=hour)),"temperature":{"value":20,"unitCode":"wmoUnit:degC"}}}
        responses=[{"features":[item(1)],"pagination":{"next":"https://api.weather.gov/stations/SE597/observations?cursor=2"}},{"features":[item(100)],"pagination":{"next":"https://example.com/stations/SE597/observations"}}]
        with patch.object(s,"request_json",side_effect=responses) as request:
            result=s.fetch_nws("SE597",AT,168)
        self.assertEqual(len(result),2)
        self.assertEqual(request.call_count,2)
        self.assertEqual(result[0]["time"],s.iso(AT-dt.timedelta(hours=100)))
    def test_nws_reject_wrong_station(self):
        def obs(sid):return {"properties":{"station":"https://api.weather.gov/stations/"+sid,"timestamp":s.iso(AT),"temperature":{"value":20,"unitCode":"wmoUnit:degC"},"windSpeed":{"value":0,"unitCode":"wmoUnit:km_h-1"}}}
        rows=s.parse_nws({"features":[obs("SE597"),obs("SE605")]},s.PRIMARY,AT)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["temperature"],68)
        self.assertEqual(rows[0]["wind"],0)
        self.assertIsNone(rows[0]["humidity"])
if __name__=="__main__":unittest.main()
