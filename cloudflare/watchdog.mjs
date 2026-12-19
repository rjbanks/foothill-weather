// Cloudflare Worker (module syntax). Independent free-tier watchdog.
// Only the named public weather repository, workflow and main branch are
// eligible. Token is a server-side Cloudflare secret; there is no public trigger.
const BASE = "https://api.github.com/repos/rjbanks/foothill-weather/actions/workflows/pages.yml";
const BRANCH = "main";
const MAX_AGE = 40 * 60 * 1000;
const RETRY_COOLDOWN = 20 * 60 * 1000;
const ACTIVE = new Set(["queued", "in_progress", "waiting", "requested", "pending"]);
const TIMEOUT = 10000;
function log(state, extra = {}) {
  console.log(JSON.stringify({ component: "foothill-weather-watchdog", state, ...extra }));
}
function headers(token) {
  return { Authorization: "Bearer " + token, Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "FoothillWeatherWatchdog/1.0" };
}
// Older Workers compatibility dates do not support redirect:"error".
// "manual" preserves the same credential protection: never follow a redirect.
async function githubRequest(stage, url, options) {
  try {
    return await fetch(url, { ...options, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new Error("GitHub workflow " + stage + " network or runtime error");
  }
}
async function check(env, now) {
  const token = env.GITHUB_ACTIONS_TOKEN;
  if (typeof token !== "string" || !token.trim()) throw new Error("GITHUB_ACTIONS_TOKEN not configured");
  const baseHeaders = headers(token);
  const list = await githubRequest("status", BASE + "/runs?branch=main&per_page=5", {
    headers: { ...baseHeaders, "Cache-Control": "no-cache" }
  });
  if (!list.ok) throw new Error("GitHub workflow status HTTP " + list.status);
  let data;
  try { data = await list.json(); } catch { throw new Error("Unexpected GitHub workflow status"); }
  const runs = data?.workflow_runs;
  // Fail closed if the API cannot provide usable state. No blind dispatch.
  if (!Array.isArray(runs) || !runs.length || runs.some(r =>
      r?.head_branch !== BRANCH || !Number.isFinite(Date.parse(r.created_at)) ||
      !Number.isFinite(Date.parse(r.updated_at)) || typeof r.status !== "string" ||
      (r.status !== "completed" && !ACTIVE.has(r.status))))
    throw new Error("Unexpected GitHub workflow status");
  if (runs.some(r => ACTIVE.has(r.status))) {
    log("running-or-queued"); return;
  }
  const successes = runs.filter(r => r.status === "completed" && r.conclusion === "success");
  const last = Math.max(...successes.map(r => Date.parse(r.updated_at)));
  const newest = Math.max(...runs.map(r => Date.parse(r.created_at)));
  if (last > now + 300000 || newest > now + 300000)
    throw new Error("Workflow timestamps ahead of scheduler");
  const ageMin = Number.isFinite(last) ? Math.round((now - last) / 60000) : null;
  if (last >= now - MAX_AGE) {
    log("healthy", { lastSuccessAgeMinutes: ageMin }); return;
  }
  // An immediately preceding failed attempt, manual dispatch, or cron event
  // should not trigger a new run on every watchdog check.
  if (newest >= now - RETRY_COOLDOWN) {
    log("retry-cooldown", { lastSuccessAgeMinutes: ageMin }); return;
  }
  const dispatch = await githubRequest("dispatch", BASE + "/dispatches", {
    method: "POST",
    headers: { ...baseHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ ref: BRANCH })
  });
  if (!dispatch.ok) throw new Error("GitHub workflow dispatch HTTP " + dispatch.status);
  // A dispatch is a request, not a completed collection. The next scheduled
  // check confirms the workflow status; the existing workflow serializes runs.
  log("dispatch-requested", { lastSuccessAgeMinutes: ageMin });
}
export default {
  async scheduled(_controller, env, _ctx) {
    try { await check(env, Date.now()); }
    catch (error) {
      // Never log the token, headers, upstream response body, or raw network error.
      const safe = /^(GITHUB_ACTIONS_TOKEN not configured|GitHub workflow (?:status|dispatch) (?:HTTP \d+|network or runtime error)|Unexpected GitHub workflow status|Workflow timestamps ahead of scheduler)$/;
      const reason = safe.test(error?.message || "") ? error.message : "Network or runtime error";
      log("failed", { reason });
      throw new Error(reason);
    }
  },
  fetch() {
    // No HTTP route can initiate collection.
    return new Response("Not found", { status: 404 });
  }
};
