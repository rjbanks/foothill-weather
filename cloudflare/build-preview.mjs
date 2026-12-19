// Static-only Cloudflare Pages build: existing public assets, no data
// collection, no private files, no dependency install, no secrets.
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export async function buildPreview(projectRoot = root) {
  const output = join(projectRoot, "cloudflare-dist");
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  await cp(join(projectRoot, "public"), output, { recursive: true });
  // Never call the local-only /api routes. The three public snapshots are
  // served by Pages Functions independently from this static deployment.
  await writeFile(join(output, "deployment.js"),
    "window.FOOTHILL_STATIC=true;\nwindow.FOOTHILL_POLL_MS=180000;\n");
  // Only data calls count against the Workers/Pages Functions request quota.
  await writeFile(join(output, "_routes.json"), JSON.stringify({
    version: 1,
    include: ["/data/weather.json", "/data/fire-weather.json", "/data/history.json"],
    exclude: []
  }, null, 2) + "\n");
  await writeFile(join(output, "robots.txt"), "User-agent: *\nDisallow: /\n");
  console.log("Static Cloudflare preview ready:", output);
  return output;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  await buildPreview();
