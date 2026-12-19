# Foothill Weather — v2.1.1
A local community weather and wildfire-conditions observatory for Sierra Madre and the nearby San Gabriel foothills. This is an **independent, read-only prototype**, not an emergency alerting service or a prediction of ignition, fire spread, arrival time, or evacuation needs. The v1.6.1 everyday-weather design is preserved; this version adds a separate Fire Modeling page. No maps, public modeling controls, user accounts or analytics. A separate static GitHub Pages review build is supported. Canyon Fire Ready is untouched.

## Try it on your Mac
Extract the ZIP into a separate folder. Keep v1.6.1 intact. Stop the old server or use another port.
- Double-click `Start-Foothill-Weather.command`, or open Terminal in the extracted folder and run `python3 server.py` (Python 3.10+).
- Open http://127.0.0.1:8765/ for everyday weather; choose **Fire Modeling** in the navigation.
- Private visual preview with fictional weather: http://127.0.0.1:8765/fire.html?sample=1. The synthetic preview includes output produced by a real compiled NFDRS4 engine. It never feeds the live API or archive.
- Different local port: `python3 server.py --port 8766`. Stop with Ctrl+C. The server binds only to localhost. The local server remains loopback-only. The independent static review build is described below.
- If you already have a local `config.json` with an Synoptic token, copy it privately into the new folder or set `SYNOPTIC_TOKEN`. Never include it in Git or shared archives. No extra public controls or accounts.

## Fire Modeling experience
- Official NWS current alert checks at **five selected points** (Sierra Madre reference, Henninger Flats, Clear Creek, Chilao, Mount Wilson), not blanket 20-mile coverage. Partial/failed/stale retrieval is explicitly labeled. Official alert instructions are preserved, not rewritten. A regional LOX fire weather bulletin appears inline if available. Follow official emergency instructions.
- Henninger Flats HNGC1, Clear Creek CEKC1 and Chilao CHOC1 are independent RAWS measurements (NOAA HADS, Iowa Environmental Mesonet). The 7-day query was successfully tested against 504 observation rows. The wood moisture sensor is not treated as live plant moisture. SHEF fields: TAIRGZZ (°F), XRIRGZZ (%), USIRGZZ (mph), UPHRGZZ (peak mph), UDIRGZZ (degrees), MMIRGZZ (wood moisture %), PPHRGZZ (hourly rain inches). UR is peak wind direction, not humidity. No data from different stations is merged.
- Selected station's timeline: observations, NWS point forecasts separated by a shaded future interval, past 24h or seven days, keyboard/pointer inspection. Wind speeds are sustained reported values; peak gusts are shown separately. Textual forecast ranges are shown as ranges, not converted to estimated point values. Missing readings and gaps are never filled. Historical replay is observational only, not a fire progression model.
- Wood moisture cards and trend; additional fuel classes appear when official public FEMS model outputs are present. The sample mode shows all four fuel categories calculated by the official core on synthetic weather. The live page shows measured wood moisture without misleading placeholder model values when FEMS is unavailable.
- Wind roses use a common radial frequency scale, direction from which wind originates, grouped speeds, explicit sample counts and calm conditions. They compare reported observations, not an interpolated terrain wind field. Mountain profile is a conceptual illustration, not a map or calibrated elevation transect.
- Actual dated LA County field samples are retrieved from the public FEMS Copy Data Link (Glendora Ridge and La Tuna Canyon; rolling 365 days). Seasonal samples are shown as points, never fabricated monthly averages. Current 24-hour and independently retrieved 30-day Sierra Madre gauge totals require all 24 or 720 hourly intervals; missing values remain unavailable. 30-day gauge refresh runs every six hours.
- D3.js 7.9.0 and artwork/fonts are bundled; no external client scripts. Page checks local server every 15 seconds; source refresh is five minutes for RAWS/alerts, 30 minutes for forecasts/FEMS and regional bulletin. Existing weather collection rates remain unchanged.

## Source access and verification
**Verified during build:** source code retrieved at the exact commit identified below, compiled on Linux and executed; real IEM/HADS RAWS download for all three stations; frontend fixture tests at desktop/tablet/phone widths. NWS point forecast and alert requests returned HTTP 403 in the build environment; verify on your Mac. If unavailable, the page never presents a false all-clear or substitutes synthetic data. The existing Synoptic credentials and live NWS data must be checked on your computer. Public FEMS download links have since been verified without credentials.

**Public official FEMS NFDRS data:** v1.7.1 retrieves official hourly observations-based model outputs and forecasts plus daily summaries, with the documented [Copy Data Link](https://www.wildfire.gov/page/data-connections) feature. No API key is required for these particular generated CSV links. The selected station IDs are Henninger Flats 45439, Clear Creek 45405 and Chilao 45436; fuel model Y is the explicit FEMS download selection, not a verified local station-specific calibration. Hourly timestamps are UTC; daily dates use local standard time. Historical model output and forecast are separate, and missing/failed/stale results are not replaced with examples. The direct endpoints were tested without authentication (HTTP 200, 864 hourly rows and 36 daily rows on December 15, 2026). The more extensive GraphQL read-only API still requires an authorized account and key; it is not used by the public feed. FEMS announced potential observation gaps December 15–17, 2026.

**Optional actual live fuel samples:** place `data/official-live-fuel.json` in the private local folder as a JSON array of verified official sample records. Each record has `site`, `species`, `time` (ISO 8601 with timezone), `moisture` (percent dry-weight basis), and `source` (specific HTTPS LA County Fire or FEMS report URL). Use actual sampling dates and source links; do not interpolate or treat the last sample as a current reading. v1.7.2 also retrieves submitted shrub samples from the officially generated public FEMS CSV link (site IDs 497 and 676). The sampling date, site and species remain separate. This is refreshed with the public snapshots; it does not imply that field samples are collected every 30 minutes. No SAWTI automated feed has been verified; link to its official product only, no locally recreated agency rating. Baselines require same-site/species historical data across years.

## Official modeling engine
The actual USFS **NFDRS4** core is included as unchanged source at upstream commit
`b0e72b6f4b5d0fb7fc83e01e25405cd8165a2552` (https://github.com/firelab/NFDRS4). See `engine/UPSTREAM.md` and the upstream license notices. The adapter runs the same published C++ model, not a reimplementation. The supplied sample is precomputed using the engine and fictional complete weather inputs with example parameters.

For a private research run, install the normal C/C++ compiler tools (on macOS, Xcode Command Line Tools) and run:
```sh
./engine/build.sh
python3 engine/model.py --sample --output /tmp/nfdrs-sample.json
```
Mac compilation has not been tested in this environment. Nothing needs compiling just to preview the site. The native build uses the bundled source (not a downloaded executable).

To use verified hourly observations, prepare an explicit CSV with columns `time,temperature,humidity,precipitation,solar,wind,snow` (UTC ISO zoned on-hour timestamps; °F, %, inches preceding hour, W/m², mph at required exposure, 0/1), and a separate JSON parameters file with `latitude,annual_precip_inches,slope_class,fuel_model,standard_utc_offset`. The adapter rejects missing fields, gaps, unsupported conditions and less than a conservative 90-day continuous warmup; that warmup is a prototype validation constraint, not an official agency requirement. Site-specific GSI, fuel/stick, annual precip, slope, initialization, wind-height and season parameters must be validated before any operational comparison. Its current parameters are explicit upstream-example defaults, not a calibrated local catalog. It writes private **unvalidated research output**, never served automatically to residents:
```sh
python3 engine/model.py --input data/verified_hourly.csv --parameters data/research_parameters.json --output data/research_results.json
```
The model needs solar radiation, precipitation, snow state and consistent hourly inputs in addition to temperature, RH and wind. The currently verified HADS RAWS feed lacks the full required variables (notably solar radiation). Neither unrelated gauges nor synthetic radiation are spliced into a current live model. Running NFDRS4 does not make local results official. Obtain complete station-specific datasets/catalogs and compare against FEMS and historical observations before deciding whether independently modeled outputs should be published. Public simulation controls are deliberately absent.

## Source registry
- [USFS NFDRS4](https://github.com/firelab/NFDRS4)
- [NWCG NFDRS hourly weather requirements](https://www.nwcg.gov/committee/fire-danger-subcommittee/nfdrs/weather)
- [FEMS API guide](https://www.wildfire.gov/page/fems-api)
- [FEMS user access](https://www.wildfire.gov/page/access)
- [NWS API](https://www.weather.gov/documentation/services-web-api)
- [NWS alerts API](https://www.weather.gov/documentation/services-web-alerts)
- [NWS Los Angeles/Oxnard fire weather](https://www.weather.gov/lox/fire)
- [NWS fire weather station observations](https://www.weather.gov/lox/snooper)
- [HADS/IEM](https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py?help)
- [SHEF documentation](https://dcs2.noaa.gov/documents/SHEF_CodeManual_2012.pdf)
- [LA County Fire fuel moisture](https://fire.lacounty.gov/fireweather-rawsdata-vegetationmanagement-2/)
- [Official Santa Ana outlook](https://fsapps.nwcg.gov/psp/sawti/)
- Prior weather sources, provenance and setup: `docs/README-v1.6.1.md`. Validate station access and redistribution rights before hosting.

## Tests
`python3 -m unittest discover -s tests -v`; `node tests/test_experience.js`; `node tests/test_solar.js`; syntax checks with `node --check`. Optional Playwright browser fixtures: `CHROMIUM_PATH=/path/to/chromium python tests/browser_qa.py` and `CHROMIUM_PATH=/path/to/chromium python tests/fire_browser_qa.py`. All preview values are synthetic. Never commit private configuration, data archive, keys, or generated native binaries.

## GitHub Pages review build

`python3 build_pages.py --output dist` collects a timestamped snapshot from supported public data sources and copies only the public frontend and sanitized JSON snapshots into `dist`. The Pages workflow builds on main pushes, manually, and twice hourly on a best-effort schedule; GitHub Actions can be delayed. Pages cannot run a Python server. The frontend checks the snapshot each minute and marks older information as last available; official NWS alert checks expire after 15 minutes. It is not an emergency monitoring or alerting service. No credentials, raw archives, local config, or private field sample records are published. Only submitted official public field sample records for the two selected sites are included. The local weather stations may not return data without a separately authorized Synoptic service credential and redistribution rights; this review build does not use or assume any private token. It remains unavailable rather than using another station.

To deploy, set Settings → Pages → Source to GitHub Actions, then run the Foothill Weather review site workflow. No custom domain or DNS changes are needed. Only the public frontend is deployed, not the Python engine or project source files. The repository itself is intended to contain public-safe code and documentation. The release preview is not indexed by design (`robots.txt`), but it is publicly accessible.


## Public historical data archive (v1.8)

The [`weather-data` branch](https://github.com/rjbanks/foothill-weather/tree/weather-data/data) is an independent data-only checkout. The existing Pages workflow runs twice hourly, loads its validated public records, fetches the supported source windows again to recover delayed/missing reports, and commits changes only to that branch. The same build deploys updated chart snapshots; no developer laptop is required. Retain completed monthly files rather than truncating the permanent archive. No new menus or maps are added.

Monthly JSON arrays and matching CSV files use UTC timestamps, except official FEMS daily summaries (local standard date). Source, station, measurement units, and field types are described in the archive branch README. The source-specific files retain actual observations; for example, [Alta Vista CSV](https://github.com/rjbanks/foothill-weather/blob/weather-data/data/weather/alta-vista/nws/2026-12.csv) and [Alta Vista JSON](https://github.com/rjbanks/foothill-weather/blob/weather-data/data/weather/alta-vista/nws/2026-12.json). The first public backfill successfully retrieved both local station datasets through NWS without a secret. The initial HADS RAWS downloads were independently verified locally and seeded into the archive after a temporary GitHub runner retrieval failure. Subsequent builds hydrate the public charts from those dated records if a source fails. The files retain actual observations; no forecast rows (including forecast NFDRS outputs), synthetic records, private field sample imports, configuration or tokens are archived. Only SE597 and SE605 are eligible for the owner-authorized local station archive; report providers stay separate. Missing records remain missing; a failed retrieval uses dated cached public records and does not claim a successful new observation. The owner confirmed redistribution permission for the local stations. The two local weather stations use seven-day NWS observations or, if a separately authorized Synoptic credential is configured, Synoptic data. Restricted-flagged stations remain excluded. Supply a GitHub Actions repository secret named `SYNOPTIC_TOKEN` only if needed, never commit a credential. Local deployments retain their existing private seven-day local station archive.

Initial/rolling backfill requests: authorized local station seven days; NOAA AWC Mount Wilson 168 hours, HADS RAWS seven days, HADS gauges 31 days, official FEMS observation-only hourly/daily seven days with the existing separately identified forecast feed, FEMS submitted field samples rolling year. Actual coverage depends on reporting. The [USFS FEMS data connection documentation](https://www.wildfire.gov/page/data-connections) supports date-range CSV requests without credentials. [NOAA AWC](https://aviationweather.gov/data/api/) and [IEM HADS](https://mesonet.agron.iastate.edu/request/dcp/fe.phtml) support historical requests.

For local testing of the public collector without writing to GitHub: `python build_pages.py --output dist --archive-root /tmp/foothill-public-archive`. This deliberately does not use a local Synoptic credential. To enable the authorized local station archive in a local test set `FOOTHILL_SCE_ARCHIVE=1`; the optional Synoptic token must be supplied as an environment variable, not a file. The archive is not automatically copied into the public site; chart snapshots are published in the normal Pages data folder. GitHub Actions may be delayed or disabled; it is not an emergency service.

## v1.9 — Chart design
- Seven-day hourly median heatmaps in Pacific time for temperature, humidity and wind. Shared color scale when comparing stations; hatched cells are missing observations, blank outlined cells are outside the time window.
- Redesigned station comparison, coordinated wind/humidity/wood moisture timeline, four common-scale FEMS modeled fuel-moisture plots, comparable wind-direction roses, and seasonal field sample dots.
- Pointer and keyboard inspection uses reported values; no infilling of missing data, fire danger rating, or public model inputs.

## v2.0 — Foothill weather intelligence
- Weather: illustrated daylight journey, subtle condition-led motion (reduced motion supported), incoming-wind compass and optional observed hour-of-day profiles. Use the existing seven-day range to reveal the latter.
- History: dedicated read-only 30-day, 90-day and 365-day daily observation-range explorer. Station and provider series remain distinct. Daily metrics describe recorded values only, not full-day estimates. Sierra Madre gauge totals use Pacific calendar days with exact hourly coverage including DST; incomplete months and water years show only recorded subtotals. A dry-day count covers consecutive completed days with less than 0.01 inch.
- Regional rainfall reference: NOAA NCEI Pasadena (USC00046719) 1991–2020 standard monthly precipitation normals, optional context only, not a local normal or a current-year record. Differences are available only for fully reported local months.
- Fire: actual overnight peak humidity and wind-hour persistence, and reported 24-hour model fuel-moisture change. The 10 mph chart threshold is only a descriptive display threshold, never a fire danger rating. Santa Ana context points to the official regional NWS bulletin and SAWTi outlook; no independent threat score.
- Every Pages run checks the recent public JSON/CSV archive pairs and duplicate identities and logs last-report timestamps and report-hour coverage. Existing public collector backfill windows close recent gaps where reports become available. The independent weather-data branch retains Git history as recovery points and auto-updated derived summary files under data/summaries (history.json, weather-daily.csv, rainfall-daily.csv, rainfall-monthly.csv). No multi-year historical observations are synthesized.
- Future community stations must use an explicitly authorized, allowlisted station/source and independently validated units/timestamps, and must not be silently substituted for Alta Vista or North Lima Street. No uninstalled sensor is represented as live data.

## v2.1 — The Week Ahead and seasonal almanac
- Official NWS 12-hour periods for the seven-day view, separate official hourly periods for selectable day details. Daytime high and following-night low do not imply a civil-day minimum. Expired/missing periods remain blank; no inferred forecasts.
- Interactive daily rainfall calendar, including distinct missing/partial/complete cells, trace amounts and Pacific-time calendar boundaries.
- Illustrated latest four chronological meteorological seasons, with actual reported Alta Vista temperatures and Sierra Madre rain gauge subtotals, not invented climatology.
- Optional Mount Wilson METAR extension: dew point, explicitly coded altimeter setting, reported visibility (including bounds), cloud ceiling above the station, and reported altimeter change. Extra fields have their own allowlisted archive dataset; old weather schema remains unchanged. Near-contemporaneous temperature differences are descriptive, not a confirmed atmospheric inversion or snow level.
- Forecast verification: each UTC hour retains the NWS forecast captured closest to 24 hours ahead within 18–30 hours; frozen at validity. Independent archive data/forecast/nws-foothills with JSON/CSV and data/summaries/forecast-verification files; pairs use only Alta Vista matched within 20 minutes, active source kept separate. 30-day error and wind-range comparisons require at least 24 matching reports. No retrospective forecast reconstruction. Temperature scatter compares actual pairs, not interpolated observations.
- Future community stations must follow the existing explicit source/station allowlist, timestamp/unit validation, source-separated public archives and documented permission. No unconnected sensor appears in public reporting.
- Official endpoint documentation: https://www.weather.gov/documentation/services-web-api and https://aviationweather.gov/help/data/.

## v2.1.1 — About
A standalone, public-facing guide explains fire modeling, measured versus modeled and forecast data, fuel moisture response classes, official indices and the limits of the site. No changes to observation sources, models, archives or the scheduled collection workflow.

## Cloudflare Free parallel preview

The separate `cloudflare-preview` branch adds a static-only build, three
read-only Pages Functions fallback endpoints for existing public snapshots
(with direct, credential-free browser reads preferred), and an
independent Cron Trigger watchdog for the current GitHub workflow. Deploy
only this branch as a new Cloudflare Pages project. No custom domain, private
data, paid plan, or changes to Canyon Fire Ready. See
[the Cloudflare deployment checklist](docs/cloudflare-deployment.md).
