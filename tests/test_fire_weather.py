import datetime as dt, json, pathlib, unittest, tempfile
from unittest.mock import patch
import fire_weather as f
from engine import model
AT=dt.datetime(2026,12,15,20,tzinfo=dt.timezone.utc)
class FireTests(unittest.TestCase):
    def test_raws_units_missing_and_station_identity(self):
        csv="station,utc_valid,TAIRGZZ,XRIRGZZ,USIRGZZ,UPHRGZZ,UDIRGZZ,MMIRGZZ,PPHRGZZ,URHRGZZ\nHNGC1,2026-12-15 19:58:00,68,15,7,21,45,8,0,270\nCEKC1,2026-12-15 19:54:00,50,91,3,,360,,0,90\nBAD,2026-12-15 19:00:00,90,10,55,80,0,2,0,0\nHNGC1,2026-12-15 20:58:00,50,2,3,8,45,7,0,0\n"
        a=f.parse_raws(csv,AT);self.assertEqual(len(a),2)
        self.assertEqual(a[-1]["humidity"],15);self.assertEqual(a[-1]["gust"],21);self.assertEqual(a[-1]["fuel"],8)
        self.assertIsNone(a[0]["fuel"]);self.assertIsNone(a[0]["gust"])
    def test_alert_expiry_and_no_all_clear(self):
        a={"properties":{"id":"x","event":"Red Flag Warning","status":"Actual","effective":f.iso(AT-dt.timedelta(hours=1)),"expires":f.iso(AT+dt.timedelta(hours=1)),"instruction":"Official text"}}
        self.assertEqual(f.parse_alerts({"features":[a]},AT)[0]["instruction"],"Official text")
        self.assertEqual(f.parse_alerts({"features":[a]},AT+dt.timedelta(hours=2)),[])
        with self.assertRaises(ValueError):f.parse_alerts({},AT)
    def test_alert_partial_queries(self):
        def request(url):
            if "34.17" in url:raise OSError()
            return {"features":[]}
        with patch.object(f,"ALERTS",{}),patch.object(f,"now",return_value=AT):
            f.refresh_alerts(request);self.assertEqual(f.ALERTS["state"],"partial");self.assertEqual(len(f.ALERTS["checkedPoints"]),4)
    def test_rain30_requires_all_hours(self):
        head="station,utc_valid,PPHRGZZ\n"
        rows=[f"SIRC1,{f.iso(AT-dt.timedelta(hours=i))},0" for i in range(720)]
        full=f.parse_rain30(head+"\n".join(rows),AT)
        self.assertEqual(full["total"],0);self.assertEqual(full["count"],720)
        self.assertIsNone(f.parse_rain30(head+"\n".join(rows[:-1]),AT)["total"])
    def test_bulletin_identity_and_age(self):
        d={"productCode":"FWF","issuingOffice":"KLOX","issuanceTime":f.iso(AT),"productText":"Official bulletin"}
        self.assertEqual(f.parse_bulletin(d,AT)["text"],"Official bulletin")
        with self.assertRaises(ValueError):f.parse_bulletin({**d,"issuingOffice":"KSGX"},AT)
    def test_model_rejects_missing_and_gaps(self):
        base=dict(time=f.iso(AT),temperature=65,humidity=22,wind=8,solar=500,precipitation=0,snow=0)
        with self.assertRaises(ValueError):model.strict_rows([base])
        with self.assertRaises(ValueError):model.strict_rows([base,{**base,"time":f.iso(AT+dt.timedelta(hours=2))}])
        with self.assertRaises(ValueError):model.strict_rows([{**base,"solar":float("nan")}])
    def test_sample_is_offline_engine_output(self):
        d=json.loads((pathlib.Path(f.ROOT)/"public/fire-model-sample.json").read_text())
        self.assertEqual(d["kind"],"synthetic");self.assertEqual(len(d["rows"]),168)
        self.assertTrue(any(len({r[k] for k in ("mc1","mc10","mc100","mc1000")})>1 for r in d["rows"]))
    def test_fems_wrong_station_and_missing_timezone_rejected(self):
        r={"station_id":"123456","fuel_model":"X","nfdr_type":"OBS","observation_time":f.iso(AT),"ten_hr_tl_fuel_moisture":8}
        body={"data":{"nfdrsObs":{"data":[r,{**r,"station_id":"111111"},{**r,"observation_time":"2026-12-15T17:00:00"}]}}}
        d=f.parse_fems(body,"123456","X","OBS",AT)
        self.assertEqual(len(d),1);self.assertEqual(d[0]["mc10"],8);self.assertIsNone(d[0]["mc1"])
    def test_live_samples_from_known_official_sources(self):
        with tempfile.TemporaryDirectory() as d,patch.object(f,"ROOT",pathlib.Path(d)):
            p=pathlib.Path(d)/"data";p.mkdir();r={"site":"Sample test","species":"Chamise","time":f.iso(AT),"moisture":66,"source":"https://fire.lacounty.gov/"}
            (p/"official-live-fuel.json").write_text(json.dumps([r,{**r,"source":"https://example.com"}]))
            self.assertEqual(len(f.field_samples(AT)),1)
if __name__=="__main__":unittest.main()
