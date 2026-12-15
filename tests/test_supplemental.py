import datetime as dt
import unittest
import supplemental as s
AT=dt.datetime(2026,12,15,20,45,tzinfo=dt.timezone.utc)
class SupplementalTests(unittest.TestCase):
    def test_metar(self):
        obs={"icaoId":"KMWS","reportTime":"2026-12-15T20:20:00Z","temp":13,"dewp":0,"wspd":1,"wdir":320}
        rows=s.parse_metar([obs,{**obs,"icaoId":"KLAX","temp":45}],AT)
        self.assertEqual(len(rows),1)
        self.assertAlmostEqual(rows[0]["temperature"],55.4)
        self.assertAlmostEqual(rows[0]["wind"],1.15)
        self.assertAlmostEqual(rows[0]["humidity"],40.866)
        self.assertIsNone(rows[0]["gust"])
    def test_explicit_weather_condition(self):
        self.assertIsNone(s.metar_condition({"temp":13,"dewp":13}))
        self.assertEqual(s.metar_condition({"wxString":"-RA"}),"rain")
        self.assertEqual(s.metar_condition({"wxString":"FG"}),"fog")
        self.assertEqual(s.metar_condition({"wxString":"SN"}),"snow")
        self.assertIsNone(s.metar_condition({"wxString":"TSRA"}))
        self.assertIsNone(s.metar_condition({"wxString":"RA SN"}))
        self.assertEqual(s.metar_condition({"clouds":[{"cover":"CLR"}]}),"clear")
        self.assertEqual(s.metar_condition({"clouds":[{"cover":"SCT"}]}),"partly-cloudy")
        self.assertEqual(s.metar_condition({"clouds":[{"cover":"OVC"}]}),"overcast")
        self.assertIsNone(s.metar_condition({"clouds":[{"cover":"BKN"}]}))
    def test_no_inferred_humidity(self):
        self.assertIsNone(s.rh(10,None))
        self.assertIsNone(s.rh(10,20))
    def test_hads_24_complete(self):
        pts=[]
        for i in range(24):
            t=AT.replace(minute=0)-dt.timedelta(hours=i)
            pts.append({"id":"SIRC1","time":s.iso(t),"hourly":.01})
        result=s.rainfall(pts,"SIRC1",AT,"ok")
        self.assertEqual(result["total"],.24)
        self.assertEqual(len(result["hours"]),24)
        missing=s.rainfall(pts[:5]+pts[6:],"SIRC1",AT,"ok")
        self.assertIsNone(missing["total"])
        self.assertEqual(sum(h["precipitation"] is None for h in missing["hours"]),1)
        self.assertEqual(result["status"],"reporting")
        self.assertIsNone(s.rainfall(pts[:-1],"SIRC1",AT,"ok")["total"])
        self.assertEqual(s.rainfall(pts,"SIRC1",AT,"cached")["status"],"stale")
    def test_cumulative_not_hourly(self):
        csv="station,utc_valid,PCIRGZZ,PPHRGZZ,TAIRRZZ\nSIRC1,2026-12-15 20:00:00,4.62,0.0,\nRWPC1,2026-12-15 12:00:00,60.9,,48"
        rows=s.parse_hads(csv,AT)
        self.assertEqual(rows[0]["temperature"],48)
        self.assertIsNone(rows[0]["hourly"])
        self.assertEqual(rows[1]["hourly"],0)
if __name__=="__main__":unittest.main()
