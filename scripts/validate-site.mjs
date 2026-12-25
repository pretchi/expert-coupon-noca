import fs from "node:fs";
import vm from "node:vm";

let total = 0;
for (const file of ["index.html", "calendar.html", "live.html", "analysis.html", "status.html", "local-ai.html"]) {
  const html = fs.readFileSync(file, "utf8");
  if (/data\/(?:archive\/|archive-research\.json|archive-study\.json|archive-intelligence\.json|match-knowledge\.json)/i.test(html)) {
    throw new Error("Public page references an internal archive or knowledge store: " + file);
  }
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  let checked = 0;
  for (const [, attributes, source] of scripts) {
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(attributes)) continue;
    if (!source.trim()) continue;
    new vm.Script(source, { filename: file + ":inline-script-" + (checked + 1) });
    checked++;
  }
  if (!checked) throw new Error("No inline JavaScript was found to validate in " + file);
  total += checked;
  console.log("Validated", checked, "inline JavaScript block(s) in", file + ".");
}
const status = JSON.parse(fs.readFileSync("data/system-status.json", "utf8"));
if (status.schema_version !== 1 || !Array.isArray(status.agents) || !Array.isArray(status.issues)) {
  throw new Error("data/system-status.json has an invalid schema.");
}
console.log("Validated general system status:", status.overall_status, "-", status.agents.length, "agents.");
