# Foothill Weather — isolated Cloudflare collection trial

A standalone proof of concept that fetches Alta Vista (SE597) and North Lima (SE605) from the public National Weather Service observations API; it does not touch the existing website, Canyon Fire Ready, the existing watchdog, the GitHub history collector, or DNS.

## Test deployment

- Read-only dashboard: https://foothill-weather-live-test.rj1banks.workers.dev/
- Read-only JSON: https://foothill-weather-live-test.rj1banks.workers.dev/data/weather.json
- Worker name: `foothill-weather-live-test`
- KV namespace: `foothill-weather-live-test`; binding `WEATHER_TEST`.
- Cron: `*/10 * * * *` (UTC). A duplicate within five minutes is skipped.
- No token, GitHub write access, custom domain, paid features, public collection route or manual public trigger.
- Public reads serve a single stored snapshot. The endpoint returns 503 before the first saved collection. The dashboard refreshes every three minutes when visible.
- The collector independently tracks fetch time, newest observation and temperature-bearing observation. It does not manufacture temperature from a newer wind-only report. Source errors and stale observations are explicit; fresh backup readings may be selected instead of stale/unavailable Alta Vista.
- KV holds only the latest compact snapshot with up to 12 observations per station, not the full historical archive. The existing archive and workflows remain unchanged.

## Free-tier budget

144 scheduled runs/day, at most 288 upstream NWS requests/day and approximately 144 KV reads and writes per day for collection. Public endpoint requests consume Worker requests and KV reads; the HTML route does not read KV. Workers Free and KV Free quotas are account-wide. No paid upgrade was made. If free limits are exhausted, requests can fail. Check actual usage and CPU time in the Cloudflare dashboard. No retention growth: repeated writes replace one key. The test should remain isolated and have limited readership.

## Test

`node --test cloudflare/live-test/collector.test.mjs`

Tests cover parsing, timestamp handling, units, wind-only reports, quality-control withdrawals, backup selection, stale/error behavior, deduplication and read-only routes. 11 tests pass; the existing preview's 68 tests also passed with no code changes.

A Cloudflare editor scheduled-event test on December 20, 2026 at 10:38 AM PST returned valid observations for both stations and stored the snapshot; the public dashboard displayed it. The ten-minute cron was saved separately. This first manual event does not prove the subsequent recurring schedule or sustained data freshness.

## Rollback / promotion

This branch is a source backup only and should not be merged or deployed into the existing Pages project yet. To stop the isolated test without affecting the live sites, remove its cron trigger in the Worker settings; after saving, disable/delete only this Worker if desired. Its dedicated KV data can be retained or removed independently.

Before promotion, observe multiple automatic runs for at least 24–48 hours, compare real observation times against the existing site, inspect Cloudflare errors/usage, and verify the archive bridge on a separate preview. Do not replace the production collector, adjust DNS, or modify Canyon Fire Ready without a deliberate separate cutover. The NWS source may itself be delayed; a faster collector cannot force the weather station to publish new observations.
