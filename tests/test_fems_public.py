import datetime as dt, csv, io, unittest
import fems_public as f
class PublicFemsTests(unittest.TestCase):
    def test_identity_forecast_and_missing(self):
        at=dt.datetime(2026,12,15,20,tzinfo=dt.timezone.utc);buf=io.StringIO();cols=['stationId','stationName','observationTime','fuelModelType','NFDRType','NFDRQAFlag',*f.H.values()];w=csv.DictWriter(buf,fieldnames=cols);w.writeheader()
        base=dict(stationId='45439',stationName='HENNINGER FLATS',observationTime='2026-12-15T19:00:00Z',fuelModelType='Y',NFDRType='O',NFDRQAFlag='0',tenHR_TL_FuelMoisture='7.3')
        for r in [base,{**base,'NFDRType':'F','observationTime':'2026-12-16T01:00:00Z'},{**base,'stationId':'45405'},{**base,'fuelModelType':'X'},{**base,'NFDRType':'F'},{**base,'observationTime':'2026-12-15T21:00:00Z'}]:w.writerow(r)
        result=f.parse(buf.getvalue(),at);self.assertEqual(len(result['HNGC1']),2);self.assertEqual(result['HNGC1'][0]['mc10'],7.3);self.assertEqual(result['HNGC1'][1]['kind'],'F');self.assertIsNone(result['HNGC1'][0]['mc1']);self.assertFalse(result['CEKC1'])
    def test_bad_schema(self):
        with self.assertRaises(ValueError):f.parse('error,message\n403,forbidden',dt.datetime.now(dt.timezone.utc))
