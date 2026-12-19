// Allowlist of already-public, read-only Foothill Weather snapshots. No
// credentials and no user-controlled upstream host, path or query parameters.
const ORIGIN = "https://rjbanks.github.io/foothill-weather/data/";
const FILES = new Set(["weather.json", "fire-weather.json", "history.json"]);
function failure(message, status) {
  return new Response(JSON.stringify({ error: message }), {
    status, headers: { "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}
export async function onRequestGet({ params }) {
  const name = params.name;
  if (typeof name !== "string" || !FILES.has(name)) return failure("Not found", 404);
  try {
    // Short best-effort edge cache. This does not change observation or
    // collection timestamps, and errors never become successful snapshots.
    const upstream = await fetch(ORIGIN + name, {
      redirect: "error",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
      cf: { cacheEverything: true, cacheTtlByStatus: {
        "200-299": 60, "300-399": 0, "400-499": 0, "500-599": 0
      }}
    });
    if (!upstream.ok || !upstream.body ||
        !/^application\/json(?:\s*;|$)/i.test(upstream.headers.get("content-type") || ""))
      return failure("Weather snapshot temporarily unavailable", 503);
    // Stream the original public JSON; no rewriting or synthetic readings.
    return new Response(upstream.body, {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
    });
  } catch {
    return failure("Weather snapshot temporarily unavailable", 503);
  }
}
