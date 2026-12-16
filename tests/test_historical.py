import datetime as dt
import unittest
import historical as h
class Historical(unittest.TestCase):
    def test_dst_days_and_missing(self):
        for date,expected in [(dt.date(2026,3,8),23),(dt.date(2026,11,1),25),(dt.date(2026,12,1),24)]:
            t=h.start(date);at=h.start(date+dt.timedelta(days=1));rows=[{"time":(t+(i+1)*h.H).isoformat(),"hourly":0} for i in range(expected)]
            day=h.rain_days(rows,at,date,date)[0]
            self.assertEqual(day["expected"],expected);self.assertEqual(day["total"],0)
            day=h.rain_days(rows[:-1],at,date,date)[0]
            self.assertEqual(day["count"],expected-1);self.assertEqual(day["subtotal"],0);self.assertIsNone(day["total"])
    def test_source_daily_fields(self):
        date=dt.date(2026,12,1);t=h.start(date)
        day=h.weather_days([{"time":(t+h.H).isoformat(),"wind":0,"temperature":50},{"time":(t+2*h.H).isoformat(),"wind":5,"temperature":70}],t+3*h.H)[0]
        self.assertEqual(day["fields"]["temperature"]["median"],60)
        self.assertEqual(day["fields"]["wind"]["min"],0)
        self.assertEqual(day["fields"]["wind"]["hours"],2)
    def test_no_rain_false_total(self):
        at=dt.datetime(2026,12,15,20,tzinfo=h.UTC)
        r=h.rain_summary([],at)
        self.assertIsNone(r["water_year"]["total"]);self.assertIsNone(r["water_year"]["observed"]);self.assertIsNone(r["dry_days"]["count"])
        self.assertTrue(all(m["difference"] is None for m in r["months"]))
    def test_complete_month_reference(self):
        a=dt.date(2026,11,1);z=dt.date(2026,12,1);start=h.start(a);end=h.start(z)
        rows=[{"time":(start+i*h.H).isoformat(),"hourly":0} for i in range(1,int((end-start)/h.H)+1)]
        r=h.rain_summary(rows,end)
        m=next(m for m in r["months"] if m["month"]=="2026-11")
        self.assertEqual(m["total"],0);self.assertEqual(m["difference"],-1.10);self.assertEqual(r["dry_days"]["count"],30)
        self.assertIsNone(r["water_year"]["total"])
if __name__=="__main__":unittest.main()
