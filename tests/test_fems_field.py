import datetime as dt
import unittest
from unittest.mock import patch

import fems_field as f
import fire_weather as fw

AT=dt.datetime(2026,12,16,0,10,tzinfo=dt.timezone.utc)
HEADER='"Sample Id","Date-Time (ex. 2024-01-26T00:00:00+00:00)","Site Name","SiteId","Fuel Type","Category","Sub-Category","Method","Sample Avg Value","Sample Status"\n'
def row(i=1,date="2026-12-08T00:00Z",site="Glendora Ridge, Glendora",sid="497",species="Chamise",value="75.175",status="Submitted"):
    return f'{i},{date},"{site}",{sid},"{species}",Shrub,,,{value},{status}\n'

class FieldTests(unittest.TestCase):
    def test_valid_dates_sites_species_and_units(self):
        data=HEADER+row()+row(2,site="La Tuna Canyon, Tujunga",sid="676",species="Sage, Black",value="238.5")
        result=f.parse(data,AT)
        self.assertEqual(len(result),2)
        self.assertEqual(result[0]["sample_date"],"2026-12-08")
        self.assertEqual(result[0]["site"],"Glendora Ridge")
        self.assertAlmostEqual(result[0]["moisture"],75.17,places=2)
        self.assertEqual(result[1]["species"],"Black sage")
        self.assertEqual(result[1]["moisture"],238.5)
        self.assertIn("2026-12-15T23:00:00.000Z",result[0]["source"])
    def test_rejects_bad_records(self):
        data=HEADER+row()+row(2,status="Draft")+row(3,sid="676")+row(4,species="Agave")+row(5,date="2026-12-16T00:00Z")+row(6,date="2026-01-01T00:00")+row(7,value="NaN")+row(8,value="-1")+row(9,date="2025-12-14T00:00Z")
        self.assertEqual(len(f.parse(data,AT)),1)
        with self.assertRaises(ValueError):f.parse("<html>error</html>",AT)
    def test_public_snapshot_excludes_private_imports(self):
        records=f.parse(HEADER+row(),AT)
        with patch.object(fw,"PUBLIC_FIELDS",{"state":"ok","rows":records,"checked":fw.iso(AT)}),patch.object(fw,"field_samples",return_value=[{"time":"2026-12-08T00:00Z","site":"private"}]) as private:
            d=fw.snapshot(AT,include_private_field_samples=False)
            self.assertEqual(d["live_fuel"],records)
            self.assertEqual(d["field_feed"]["state"],"ok")
            private.assert_not_called()
    def test_failed_refresh_keeps_dated_records(self):
        with patch.object(fw,"PUBLIC_FIELDS",{"state":"ok","rows":[{"time":"2026-12-08T00:00Z"}],"checked":None}),patch.object(fw.fems_field,"fetch",side_effect=OSError),patch.object(fw,"now",return_value=AT):
            fw.refresh_fields()
            self.assertEqual(fw.public_fields()["state"],"cached")
            self.assertEqual(len(fw.public_fields()["rows"]),1)
if __name__=="__main__":unittest.main()
