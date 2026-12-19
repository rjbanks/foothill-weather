# Foothill Weather — Free Cloudflare Parallel Preview

## What this release does

This is a **separate test branch**, `cloudflare-preview`, of the existing
`rjbanks/foothill-weather` repository. It is based on the current v2.1.1
source. **Do not merge into main, change DNS, touch Canyon Fire Ready, move the
weather-data archive, or disable the current GitHub Pages project.**

We use two separate services:
- **Cloudflare Pages** serves the existing Weather, History, Fire Modeling and About pages.
  The static build only runs when preview code changes. The browser first reads
  the existing public GitHub Pages JSON snapshots directly; three narrowly scoped
  Pages Functions routes provide fallback access when direct reads fail. There
  is no new archive, API key, or weather provider. Data and collection timestamps
  are unchanged; the browser checks for data every 3 minutes. Static asset
  requests do not invoke a Function.
- **Cloudflare Worker** watches the existing GitHub workflow every 10 minutes.
  It requests a workflow dispatch only when no successful collection/deployment
  occurred in the last 40 minutes, no workflow is queued or running, and no
  attempt was started in the last 20 minutes. The workflow already serializes
  archive updates. The Worker cannot be triggered through its public HTTP route.
- GitHub continues to run the existing authorized Python collectors, maintain
  the weather-data branch, and publish the three public snapshots plus the
  original weather website. Cloudflare is a separate scheduler and frontend;
  this is **not yet an independent replacement of the GitHub data pipeline**.
  If the weather station is not reporting, neither hosting provider can produce
  fresh observations. A successful workflow does not ensure every source
  reported. Existing stale labels and missing readings remain.

## 1 — Deploy the scheduler (fix the immediate collection problem)

Keep Workers Free. No paid upgrade, no DNS, no custom domain.

### Create the restricted GitHub token (manual step)

1. Open https://github.com/settings/personal-access-tokens/new while logged into
   the owner account. This is GitHub Settings > Developer settings > Personal
   access tokens > Fine-grained tokens > Generate new token.
2. Name: `Foothill Weather Cloudflare Watchdog`.
3. Expiration: choose a reasonable term (for example, 90 days); set a reminder
   to rotate it before expiration.
4. Resource owner: `rjbanks`. Repository access: **Only select repositories**,
   then select **foothill-weather** only.
5. Repository permissions: **Actions: Read and write**. Metadata read is
   automatically required. Do not grant Contents write, administration, access
   to the Canyon Fire Ready repository, or any other permissions.
6. Generate and copy the secret directly into Cloudflare as described below.
   Do not put it in this repository, a configuration file, chat, screenshot,
   public site, or the Pages project. The GitHub permission can run Actions in
   the selected repo, so keep the token private and revoke if exposed.

### Create the dedicated Worker

1. Open https://dash.cloudflare.com/ and choose the account where you use
   Cloudflare. Navigate to **Workers & Pages**.
2. Select **Create application** > **Create Worker** (or Start with Hello World).
   Name it `foothill-weather-watchdog`; leave Workers on the Free plan.
3. Deploy the initial Worker, then select **Edit code**. Replace the example
   code using the entire contents of
   [watchdog.mjs](../cloudflare/watchdog.mjs). Save and deploy as a module Worker.
   No secret is in the code. Its HTTP handler always returns 404.
4. In the Worker's **Settings > Variables and Secrets**, add a **Secret** called
   `GITHUB_ACTIONS_TOKEN`. Paste the fine-grained token and save/deploy. Never
   select normal plaintext variable.
5. In this Worker only, go to **Settings > Triggers > Cron Triggers** (or
   Settings > Domains & Routes > Triggers in some dashboard versions).
   Add the cron expression `*/10 * * * *` (UTC; 144 checks/day). Save.
6. If the dashboard allows it, disable the public workers.dev route and
   preview URLs; Cron Triggers do not require an HTTP route.

No credential is needed for the Pages project. Keep the original GitHub
schedule enabled as a second trigger. Do not make changes to it.

### Check the scheduler

- Allow time for the Cron Trigger to become active. It may take several minutes
  for the first invocation, and trigger changes may take up to 15 minutes.
- Open the Worker's Observability/Logs. Expected events:
  `healthy`, `running-or-queued`, `retry-cooldown`, `dispatch-requested`,
  or `failed`. A dispatch request does **not** prove completion.
- Open https://github.com/rjbanks/foothill-weather/actions and check for an
  additional successful manual-dispatch run if the collection is overdue.
  Check the newly published data timestamps, in Pacific time, on the existing website.
- A 401/403 means the token or permission is wrong or expired. Replace the
  Cloudflare secret with a valid token; do not grant additional permissions.
- Fail closed on GitHub outages, malformed status, and authentication errors.
  No blind dispatch, no retries in the same invocation, no raw errors or token
  logging. If a queued workflow is stuck, inspect GitHub Actions.

## 2 — Deploy the parallel Pages site

1. In Cloudflare **Workers & Pages**, create a **Pages** project from the Git
   integration (import an existing Git repository). Do not modify the existing
   Canyon Fire Ready project.
2. Connect GitHub if needed. Grant access only to `rjbanks/foothill-weather`;
   if already connected, choose that repository.
3. Set the following configuration:

| Field | Setting |
|---|---|
| Project name | `foothill-weather-preview` (or an available similar name) |
| Production branch | `cloudflare-preview` (NOT main or weather-data) |
| Framework preset | None |
| Build command | `node cloudflare/build-preview.mjs` |
| Build output directory | `cloudflare-dist` |
| Root directory | repository root (blank/default) |
| Environment variables | none |

4. Before deploying if available, disable all preview branch deployments.
   Otherwise, immediately after first successful build, select this Pages
   project > **Settings > Build > Branch control** and set **Preview branch:
   None**. Keep automatic production branch deployment for `cloudflare-preview`
   available. This is important: the `weather-data` archive branch changes
   every collection and must NOT cause Cloudflare Pages builds.
5. Deploy. Use the actual free `*.pages.dev` URL Cloudflare assigns. Do not
   add a custom domain, redirect the GitHub Pages URL, change the Canyon Fire
   Ready project, or enable a paid plan.

### Acceptance checks

At the assigned pages.dev address:

- Open Weather, History, Fire Modeling, and About using the navigation.
- Inspect weather and fire collection times. Check the provider/station labels and
  the numeric observation timestamp rather than just the page refresh clock.
- Open `/data/weather.json`, `/data/fire-weather.json`, and `/data/history.json`.
  Successful fallback responses return JSON with the original `as_of` timestamp.
  If one returns 503, ensure the website can still read the fixed public GitHub
  Pages source directly. Neither path rewrites values or timestamps. If the original snapshot is old, the site
  must show last available. If the upstream is unavailable the Function returns
  503 and existing client-side fallback behavior applies.
- Optional terminal test from a checkout of the branch:
  `node cloudflare/check-preview.mjs https://YOUR-PROJECT.pages.dev`.
- Test phone and desktop layouts. The public UI is unchanged, with a three-minute
  poll instead of one minute on the preview to reduce Functions invocations.
- Allow the scheduler to run a day or two without manual intervention. Review
  both GitHub runs and archive data. Aim for normal half-hour collection;
  watchdog recovery should request a run at roughly 40–50 minutes of overdue
  completion, but neither GitHub nor Cloudflare guarantees exact timing.
  Distinguish missing station readings from missed collection runs.

## Cost guardrails

- Use only Workers Free, Pages Free, and the current public GitHub repository
  with standard GitHub-hosted runners. Do not add a paid subscription or
  larger runner. Check the actual account's shared plan quotas and current
  allowance before deployment.
- One cron invocation every 10 minutes = 144 checks/day. It performs one short
  status API request and one conditional dispatch, with lightweight JSON
  parsing. Network waiting is not CPU time, but Workers Free CPU per cron
  invocation is limited; inspect actual CPU metrics on deployment.
- Cloudflare Pages Functions draw from the Workers free request limit. The
  build's `_routes.json` allows exactly three data endpoints. One continuously
  open data page polls about 480 times/day; load and free request quota are
  shared across the account. Static pages/artwork are not Function invocations.
  Direct browser reads of the public snapshots avoid Functions invocations;
  only fallback requests count. There is no token in the frontend.
- Cloudflare Pages Free has a monthly build limit. Static builds happen only on
  code changes to `cloudflare-preview`; disabling preview branch builds avoids
  collecting a build for every archive commit. No KV, R2, database, paid
  API, extra domain, or storage is introduced.
- Free services may throttle, stop, or fail at quota boundaries. Do not
  upgrade automatically. This is a $0 target within free allowances, not
  a service-level guarantee.

## Rollback

- Disable/remove the **watchdog's Cron Trigger only** (then optionally disable
  or delete the dedicated Worker and revoke its fine-grained token).
- Disconnect or remove only the new **Foothill Weather preview Pages project**
  if needed. Do not change Canyon Fire Ready.
- Nothing must be restored in main or weather-data: both are preserved.
  Existing https://rjbanks.github.io/foothill-weather/ remains available.

## Local validation

```sh
node --test tests/test_cloudflare.mjs
node cloudflare/build-preview.mjs
python -m unittest discover -s tests -q
node tests/test_experience.js
node tests/test_solar.js
```

The new tests mock external GitHub and Pages calls; they never trigger a real
workflow. The live Cloudflare Worker and Pages deployment must still be
verified after deployment using the acceptance checks above.

Official documentation:
- https://developers.cloudflare.com/pages/get-started/git-integration/
- https://developers.cloudflare.com/pages/configuration/branch-build-controls/
- https://developers.cloudflare.com/pages/functions/routing/
- https://developers.cloudflare.com/workers/configuration/cron-triggers/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/pages/platform/limits/
- https://docs.github.com/en/rest/actions/workflows
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
