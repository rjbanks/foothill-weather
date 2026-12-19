// Allowlist of already-public, read-only Foothill Weather snapshots. No
// credentials and no user-controlled upstream host, path or query parameters.
const ORIGIN = "https://rjbanks.github.io/foothill-weather/data/";
const FILES = new Set(["weather.json", "fire-weather.json", "history.json"]);
function failure(message, status, reason) {
  return new Response(JSON.stringify({ error: message, ...(reason ? { reason } : {}) }), {
    status, headers: { "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}
export async function onRequestGet({ params }) {
  const name = params.name;
  if (typeof name !== "string" || !FILES.has(name)) return failure("Not found", 404);
  try {
    // Avoid platform-specific cache overrides; preserve the upstream JSON.
    const upstream = await fetch(ORIGIN + name, {
      redirect: "manual",
      headers: { Accept: "application/json" },
      ...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(10000) } : {})
    });
    if (!upstream.ok)
      return failure("Weather snapshot temporarily unavailable", 503, "Upstream HTTP " + upstream.status);
    if (!upstream.body)
      return failure("Weather snapshot temporarily unavailable", 503, "Empty upstream response");
    if (!/^application\/json(?:\s*;|$)/i.test(upstream.headers.get("content-type") || ""))
      return failure("Weather snapshot temporarily unavailable", 503, "Unexpected upstream media type");
    // Stream the original public JSON; no rewriting or synthetic readings.
    return new Response(upstream.body, {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
    });
  } catch {
    return failure("Weather snapshot temporarily unavailable", 503, "Upstream request failed");
  }
}
