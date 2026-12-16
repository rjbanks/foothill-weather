# Foothill Weather — historical data

This is the data-only branch of Foothill Weather, an independent community weather and wildfire-conditions observatory for Sierra Madre and the San Gabriel foothills. The scheduled GitHub Actions workflow in the main branch updates these files approximately twice an hour when new valid data is available. It retains completed monthly files. No manual uploads or local configuration are necessary. This is not an emergency alerting system.

## Files

Each dataset has a monthly `YYYY-MM.csv` and matching `YYYY-MM.json` array. CSV empty fields and JSON nulls represent missing values, not zeros. Station, provider, date and measurement type are kept separate. No forecasts, synthetic values, credentials, or private records are archived. Sources may revise their data; the latest valid report for the same observation identity replaces its predecessor.

| Directory | Source and measurements |
| --- | --- |
| `data/weather/alta-vista/`, `data/weather/north-lima/` | Station IDs SE597 and SE605. Distinct NOAA NWS and Synoptic subdirectories, populated as authorized data become available. |
| `data/weather/mount-wilson/` | NOAA Aviation Weather Center METAR KMWS; relative humidity derived from reported temperature and dew point, when both are present. |
| `data/weather/upper-foothills/` | NOAA HADS via Iowa Environmental Mesonet, RWPC1 temperature. |
| `data/fire-weather/` | NOAA HADS via Iowa Environmental Mesonet for Henninger Flats HNGC1, Clear Creek CEKC1 and Chilao CHOC1; observed meteorology and wood moisture estimate. |
| `data/fire-modeling/` | USFS FEMS published NFDRS fuel model Y, official observation-based hourly outputs and daily summaries; modeled fire indices, not actual field measurements or a locally calibrated fire danger rating. |
| `data/rainfall/` | NOAA HADS via Iowa Environmental Mesonet, Sierra Madre SIRC1 and upper foothills RWPC1 when hourly precipitation is reported. |
| `data/fuel-moisture/` | Submitted LA County vegetation samples via USFS FEMS, Glendora Ridge and La Tuna Canyon; dated field measurements by species. |

## Fields and units

Time is UTC ISO 8601; FEMS daily output uses the agency's local-standard calendar date, and field sample dates are preserved as calendar dates. Temperature is °F; humidity, wood moisture and modeled fuel moisture are percent; wind and gust are mph; direction is degrees; hourly rainfall and rain are inches. FEMS `mc1`, `mc10`, `mc100`, `mc1000`, `wood`, `herb` are published modeled fuel moisture percentages; `erc`, `bi`, `ic`, `sc`, `kbdi`, `gsi` and `quality` retain the agency's indices or quality code. `kind=O` identifies observation-based official model output, not a forecast. Field `moisture` is sampled living vegetation moisture as a percentage of dry mass, which can exceed 100%; the sample ID is the agency's public observation identifier.

Source references: [NWS API](https://www.weather.gov/documentation/services-web-api), [NOAA Aviation Weather Center](https://aviationweather.gov/data/api/), [IEM HADS](https://mesonet.agron.iastate.edu/request/dcp/fe.phtml), [FEMS data connections](https://www.wildfire.gov/page/data-connections), [FEMS public access](https://www.wildfire.gov/page/access), [Synoptic Data disclaimer](https://synopticdata.com/data-disclaimer).

Use the [weather site](https://rjbanks.github.io/foothill-weather/) for charts. Follow official weather and emergency alerts for safety decisions. Archive availability, source coverage and GitHub scheduling are not guaranteed.
