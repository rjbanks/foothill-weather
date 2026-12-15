# Foothill Weather — v1.6.1 Everyday foothill weather

Canyon Fire Ready's independent community weather companion for Sierra Madre and the San Gabriel foothills. This is a separate, deliberately small application; Canyon Watch v0.9.2, Canyon Weather v1.2, Foothill Weather v1.3, v1.4 WPA and v1.5 and v1.6 are unchanged. No maps, incident feeds, hazard layers, evacuation database, cameras, accounts, push alerts, radar or public hosting.

## v1.6.1 public layout cleanup

The full public footer, install prompt, sample-weather control, expandable source explanations and decorative illustration caption are removed. Source details remain here in the documentation and the local API diagnostics. The live station timestamps, stale/unavailable notices, official forecast attribution, and sample-mode banner remain. Browser-native installation and the offline shell still work. The site is not an emergency warning service.

## What's new in v1.6

- Plain-language summary generated deterministically from the most recent usable local report, with same-station approximately three-hour changes and comparison with yesterday at approximately the same Pacific clock time. Comparisons only appear with a genuine matching observation within 45 minutes. No stale reading is summarized as current.
- Today's Outlook: separate NWS hourly grid forecast at the same public reference (34.17, -118.05), fetched through the official points lookup, every 30 minutes. One representative remaining hourly period per morning, afternoon and evening; the exact hour is printed. Past periods are not filled using forecasts or past actuals. If a request fails, still-valid cached periods are labelled last available; forecast issue times older than 12 hours are never displayed. Precipitation chance is shown only if reported. NWS API: https://www.weather.gov/documentation/services-web-api . The builder's NWS requests returned HTTP 403; live forecast and both SCE observations must be verified on the Mac. Use sample mode to review the interface without data. Sample forecast is a fictional full-day illustration.
- 24h, 48h, seven-day temperature/wind/humidity history. Archive builds from actually received reports (initial provider request stays 24h). Longer views show partial coverage where appropriate, preserving station separation and blank gaps. 24-hour local high/low/sparklines stay 24-hour. Rain remains a 24-hour gauge view to preserve its exact hourly presentation; no inferred historical rainfall. Cache stored in local data/ as atomic JSON, bounded to seven days, one namespace per provider and station. No sample data enters the archive. Delete data/ to clear local history.
- Yesterday's temperature comparison and strongest reported canyon gust marker. Touch chart inspection and keyboard focus retained.
- Spring, autumn and winter decorative versions of the original artwork, with the original summer image retained. Explicit recent summit weather graphics and night take precedence over seasonal daylight artwork. Calculated lunar phase/illumination is approximate (mean 29.53-day synodic cycle, not an ephemeris).
- Installable PWA manifest, local icon assets and service worker cache. Last successful real observation response is saved in browser local storage for offline use with a last-available warning, never a live claim. No accounts or tracking. Localhost is a secure context for browser PWA testing; phone access to the laptop is not provided by the loopback-only server, so actual phone installation awaits HTTPS hosting. Safari/iOS installation depends on browser/OS; use your browser’s own Install or Add to Home Screen menu.

## Run on your Mac

Extract the ZIP. Stop the former Canyon Watch process if it uses localhost port 8765. In Finder double-click `Start-Foothill-Weather.command` (or use Terminal if macOS blocks the downloaded script):

```bash
cd ~/Downloads/Foothill-Weather-v1.6.1
python3 server.py
```

Open http://127.0.0.1:8765 if the browser doesn't open automatically. Python 3.10+ is the only runtime requirement. An alternate local port can be set with `python3 server.py --port 8766`. Stop with Ctrl+C. The page checks the local server every 15 seconds; separate local and supplemental collectors poll upstream every five minutes. On-demand requests do not generate additional upstream calls. The computer must stay awake and online. No data is collected when the process is stopped.

## Illustrated weather experience (v1.5)

This is a separate version of the v1.4 WPA editorial design, retaining its visual identity and source/quality rules. The page stays deliberately focused: one canyon conditions panel, one illustrated elevation comparison, one compact rainfall/daylight row and one interactive D3 chart.

- Locally bundled original WPA-inspired landscape variants: clear/daylight (existing parent-site art), partly cloudy, overcast, rain, fog, snow and night. The daytime variants are selected only from a recent explicit Mount Wilson METAR weather/sky code, captioned as a **summit report**. Mixed, ambiguous, unsupported or missing codes choose neutral daylight artwork; nighttime artwork is selected by the calculated local sun times. No temperature/humidity-derived sky conditions or camera imagery. Sample reports are labelled sample. See ARTWORK.md.
- The elevation comparison is a stylized schematic, not a map, terrain profile or to-scale graphic. Three independent temperatures, station names, elevations, actual timestamps and report states appear together. Local station backup continues to be clearly identified. A distant/summit reading never substitutes for the local canyon.
- SVG instruments: incoming wind compass (N/E/S/W), proportional humidity drop, measured temperature range with current-position marker, adaptive-scale 24-hour rain gauge. Missing values do not become zeros.
- Sunrise, sunset and daylight progress are calculated locally from approximate NOAA solar equations for the fixed Sierra Madre foothill reference (34.17 N, 118.05 W). No key, extra requests, fee, GPS, or internet connection is needed for this calculation. Times follow the Pacific calendar and daylight saving time. The standard apparent horizon differs from the actual obstructed canyon horizon; these are approximations, not exact times at individual homes.
- The shared 24-hour D3 chart uses daylight/night backgrounds, actual endpoint values, measured high/low labels and a fourth Rain tab. Rain shows the independent Sierra Madre gauge's hourly reported precipitation, with outlined blank hours for missing readings; a complete total still needs all 24 readings. The selected window ends at the actual last gauge report, not the present if the source is delayed. No interpolation or filled-in measurements. 
- The desktop, tablet and mobile layouts remain responsive. No maps, fire incident feeds, forecasts, alerts, additional sensors, or hosting have been added. The API and polling schedule stay the same.

## Canyon design (v1.2 foundation)

The site uses the existing Canyon Fire Ready mountain mark, original canyon landscape artwork (from the parent site's `assets/illustration-88346f48d30b.webp`), warm cream, pine, and ochre. The original SVG icon family uses gold for temperature, sage/teal for wind, terracotta for gusts, and slate blue for humidity; the D3 series use corresponding hues. Colors identify metrics, not danger levels. Wind direction is an incoming-direction compass when an actual positive wind reading and direction are available; otherwise the wind icon appears. A rain icon identifies the independently sourced SIRC1 gauge. The decorative canyon art is not a live view of weather.

## D3 visualizations (v1.1 onward)

D3.js 7.9.0 is bundled locally under `public/vendor/` with its ISC license; there is no CDN or additional runtime dependency. The current-condition panel has compact 24-hour sparklines, and one responsive interactive 24-hour chart switches between temperature, wind speed + gusts, humidity, and hourly rainfall. Hover/tap to view the exact reported sample; keyboard focus supports arrow keys and Home/End. An expandable table lists the observed samples. The chart annotates actual observed extremes and leaves missing/over-45-minute intervals unconnected; no forecast or imputation. Local station, fallback and stale-state logic are unchanged. On small screens the mini trends are suppressed when necessary to preserve readability.

## Local and mountain observations

The existing two-station fallback applies only to **Canyon Conditions**. The additional sensors do not replace the local stations. Foothill Weather uses the open NOAA Aviation Weather Center documented JSON METAR feed for Mount Wilson (KMWS, 1,745m / 5,725 ft) and Iowa Environmental Mesonet's documented HADS data-download API for SIRC1 and RWPC1. Live access to both services was tested during development:
 
- Mount Wilson: temperature, dew point-derived relative humidity, wind speed/direction and gusts when present. Reported hourly or irregularly, with a 2-hour current threshold. Numeric wind speed converted from knots to mph; temperature Celsius to Fahrenheit. No wind gust is inferred from sustained speed.
- Sierra Madre #3374 (SIRC1): rain gauge. Uses only the explicit PPHRGZZ hourly precipitation values (inches), never the cumulative PC counter. A 24-hour total requires 24 distinct consecutive hourly samples through the last reported hour. Missing intervals yield unavailable rather than zero. Label provisional last available if end is over 3 hours old or cached after a failure.
- Sierra Madre 2N – Eaton Fire (RWPC1, ~4,019 ft): observed temperature via HADS TAIRRZZ. In test it reported at long intervals; after 3 hours reading is marked last available. No fabricated rain or other metrics from sparse observations. 
 
The D3 chart compares the two primary locations by color and line style. It plots observations at their individual times with explicit gaps: 45 minutes for local, 100 minutes for typically hourly Mount Wilson, and isolated points for the sparse upper foothills station. A station selector also supports individual views; comparing wind shows wind speed only, while local or summit wind charts include gusts when available. The rainfall gauge is displayed separately and its hourly bars are available within the same chart; it is not conflated with the SCE station. All sample data is fictional.

JPL and CHARA weather pages are useful human-viewable resources, but no supported current machine-readable feed has been confirmed. HPWREN live imagery is not retrieved or embedded without its required license. Additional NWS rain gauge reports (Mount Wilson, Sierra Madre Maintenance Yard, Santa Anita Dam, Inspiration Point) are not yet connected because the direct feed was inaccessible during verification. The source section links the official/public source pages; all downstream reuse permissions and reliability should be confirmed before hosting. The site is not an emergency warning service.

## Local station selection

Only two SCE weather stations are requested for the local view:
- **SCE Alta Vista Drive (SE597)** — primary (MesoWest lists elevation about 990 feet).
- **SCE North Lima Street (SE605)** — backup (about 972 feet, about 1.1 miles from Alta Vista according to Windfinder's nearby list; similar elevation, not guaranteed to reflect all canyon microclimates).

The site uses a whole observation row from one station. A successfully retrieved temperature observation no more than 45 minutes old qualifies a station for the current view. Alta Vista is preferred; the fallback is used only when the primary lacks a usable recent reading or the source fails. If both are unavailable, the last available reading is marked outdated or a blank unavailable state is displayed. Missing measurements stay blank, never zero. Every reading includes observation time in Pacific time, distinct from the page-check timestamp. There is no invented observed weather condition, precipitation estimate, danger rating or all-clear. Forecasts are separated and attributed to NWS.

Single-station history is for the selected station only, up to seven days accumulated locally; 24-hour summary values remain limited to the latest 24 hours; high/low and peak gust are values from available samples, not a continuous instrument maximum/minimum. Isolated observations are dots; a gap over 45 minutes is not connected. The four trend tabs represent temperature, wind speed plus gusts, humidity and independent gauge rainfall. Observations, not forecasts.

## Connect the actual SCE data

The verified station identifiers are published by MesoWest. Synoptic Data provides the documented timeseries API requiring an authorized token. The app attempts the documented public NWS station observations API for those same two IDs when no token is set. The NWS endpoint could not be verified for either station in the build environment (HTTP 403). It might not expose these station records. No alternative airport, model, scraped site, or extra station is used. The build does not claim live readings until verified.

For the more direct Synoptic connection:

1. Visit https://customer.synopticdata.com/ and create or sign into your account. Verify the account includes the two SCE stations and the intended use is permitted. See https://synopticdata.com/data-disclaimer/. Open Access account availability does not guarantee the stations or redistribution rights.
2. Create an application API token using the account interface.
3. Copy `config.example.json` to `config.json` within Foothill-Weather-v1.6.1. Put the token in `synoptic_token`, or set the `SYNOPTIC_TOKEN` environment variable for the server. Never put it in frontend JavaScript, public Git, or a shared ZIP.
4. Restart the server. The frontend automatically refreshes. Use the source diagnostics at http://127.0.0.1:8765/api/weather to see the selected provider and last station timestamps.
5. Compare both station reports against the official provider viewer. If either returns no recent reading, check station rights and access. Confirm public redistribution rights before hosting.

The Synoptic adapter uses the documented station timeseries endpoint, explicit °F/mph units and range-check filtering. It requests only SE597 and SE605 and declines restricted station records. No status of either station is guaranteed until the user tests actual access. No proprietary endpoints or shared tokens are used.

## Review the design before live setup

For a private local preview, open **http://127.0.0.1:8765/?sample=1**. There is no public sample button. Sample weather is explicitly fictional and isolated from the real feed; the yellow banner and Sample label remain visible. Click Return to station data when finished. It does not feed into any real readings or cache.

## Source references

- NOAA solar calculations: https://gml.noaa.gov/grad/solcalc/calcdetails.html
- NOAA Aviation Weather Center API: https://aviationweather.gov/data/api/
- Mount Wilson report viewer: https://aviationweather.gov/data/metar/?ids=KMWS&hours=24
- IEM HADS documentation: https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py?help
- IEM SIRC1: https://mesonet.agron.iastate.edu/sites/site.php?station=SIRC1&network=CA_DCP
- IEM RWPC1: https://mesonet.agron.iastate.edu/sites/site.php?station=RWPC1&network=CA_DCP
- NWS HADS network: https://hads.ncep.noaa.gov/
- NWS rainfall report: https://www.weather.gov/lox/LAXRRMLOS
- Mount Wilson observing resources: https://www.mtwilson.edu/current-conditions/
- NASA/JPL CLARS weather: https://tmf.jpl.nasa.gov/clarsweather/
- CHARA weather: https://chara.gsu.edu/observers/weather
- HPWREN data use: https://www.hpwren.ucsd.edu/cc.html


- University of Utah MesoWest nearby station directory: https://mesowest.utah.edu/cgi-bin/droman/nearby_stns.cgi?lat=34.16700&lon=-118.05383&stn=AU952
- Alta Vista station: https://mesowest.utah.edu/cgi-bin/droman/meso_base_dyn.cgi?stn=SE597
- North Lima station: https://mesowest.utah.edu/cgi-bin/droman/meso_base_dyn.cgi?stn=SE605
- Windfinder station proximity (reference only; not ingested): https://www.windfinder.com/report/sce_alta_vista_dr_california_united_states
- Synoptic time series documentation: https://docs.synopticdata.com/services/time-series
- NWS public API documentation: https://www.weather.gov/documentation/services-web-api
- SCE viewer (reference only): https://www.sce.com/outages-safety/wildfire-safety/weather-and-fire-detection

## Developer notes

Local server binds to loopback. Token and configuration never served. Station observations held in memory, no personal information stored. No production deployment. Fonts are original Inter files with OFL license in public/fonts. The D3 library is pinned at 7.9.0 and licensed in public/vendor/D3-LICENSE.txt. Use the existing owned Canyon Fire Ready mark.

Tests: `python3 -m unittest discover -s tests -v`, `node tests/test_experience.js`, `node tests/test_solar.js` and `node tests/test_solar.js`; syntax checks: `node --check public/app.js`, `node --check public/charts.js`, `node --check public/solar.js`. Optional browser QA: `CHROMIUM_PATH=/path/to/chromium python tests/browser_qa.py` with Playwright installed for testing. Browser tests use synthetic fixtures at desktop and phone widths; NOAA KMWS and IEM HADS supplemental live requests succeeded in the builder; SCE live access remains unverified. Keep future features out until the owner chooses them. No maps or automatic imports from the retired Watch project.
