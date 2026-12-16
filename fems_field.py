"""Dated LA County shrub moisture samples through FEMS's public Copy Data Link.
Source-generated site IDs and Submitted-only CSV query, with a rolling year.
No imputation, moisture thresholds, or conversion to current readings.
"""
import csv
import datetime as dt
import io
import math
from zoneinfo import ZoneInfo
from urllib.parse import urlencode

from fems_public import download

BASE = "https://fems.fs2c.usda.gov/fuelmodel/sample/download"
SITES = {
    "497": ("Glendora Ridge, Glendora", "Glendora Ridge", {"Chamise": "Chamise", "Ceanothus, Hoaryleaf": "Hoaryleaf ceanothus"}),
    "676": ("La Tuna Canyon, Tujunga", "La Tuna Canyon", {"Chamise": "Chamise", "Sage, Black": "Black sage"}),
}
DATE_COLUMN = "Date-Time (ex. 2024-01-26T00:00:00+00:00)"


def date_window(at):
    today = at.astimezone(ZoneInfo("America/Los_Angeles")).date()
    return today - dt.timedelta(days=365), today


def link(at):
    start, end = date_window(at)
    return BASE + "?" + urlencode({
        "returnAll": "", "responseFormat": "csv", "siteId": ",".join(SITES),
        "sampleId": "", "startDate": f"{start}T00:00:00.000Z",
        "endDate": f"{end}T23:00:00.000Z", "filterByFuelId": "",
        "filterByStatus": "Submitted", "filterByCategory": "All",
        "filterBySubCategory": "All", "filterByMethod": "All",
        "sortBy": "fuel_type", "sortOrder": "asc",
    }, safe=",:")


def parse(text, at):
    reader = csv.DictReader(io.StringIO(text))
    required = {"Sample Id", DATE_COLUMN, "Site Name", "SiteId", "Fuel Type",
                "Category", "Sample Avg Value", "Sample Status"}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("Unexpected FEMS field sample CSV columns")
    start, end = date_window(at)
    result = {}
    for row in reader:
        site = SITES.get(row["SiteId"])
        if (not site or row["Site Name"] != site[0] or row["Fuel Type"] not in site[2]
                or row["Category"] != "Shrub" or row["Sample Status"] != "Submitted"
                or not row["Sample Id"]):
            continue
        try:
            t = dt.datetime.fromisoformat(row[DATE_COLUMN].replace("Z", "+00:00"))
            if t.tzinfo is None:
                continue
            day = t.astimezone(dt.timezone.utc).date()
            value = float(row["Sample Avg Value"])
        except (ValueError, TypeError, AttributeError):
            continue
        if not start <= day <= end or not math.isfinite(value) or value < 0:
            continue
        # FEMS's date-only samples are encoded as UTC midnight. Preserve that
        # reported calendar date instead of rendering the previous Pacific day.
        result[row["Sample Id"]] = {
            "time": day.isoformat() + "T00:00:00Z", "sample_date": day.isoformat(), "sample_id": row["Sample Id"],
            "site": site[1], "species": site[2][row["Fuel Type"]],
            "moisture": round(value, 2), "source": link(at),
        }
    return sorted(result.values(), key=lambda r: (r["time"], r["site"], r["species"]))


def fetch(at):
    return parse(download(link(at)), at)
